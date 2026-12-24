import { describe, expect, it } from 'vitest';
import { Partida, type Suceso } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { CARRERA, CARRETERA, COCHE, DUELO, NIVELES, PASO_FISICA as DT } from '../src/datos/ajustes';
import { prepararFisica } from '../src/fisica/mundo';
import { COSTA, RECTO } from '../src/trazado/trazado';
import { conducir } from './conductor';

await prepararFisica();

/** Una carrera entera; devuelve lo que ha pasado en ella. */
const correr = (semilla: number, conduce: (p: Partida) => Parameters<Partida['avanzar']>[0], vigilar?: (p: Partida) => void, trazado = RECTO) => {
  const p = new Partida(semilla, 'carrera', 'dificil', trazado);
  const sucesos: Suceso[] = [];
  let t = 0;
  while (p.estado !== 'fin' && t < 400) {
    p.avanzar(conduce(p), DT);
    sucesos.push(...p.recogerSucesos());
    vigilar?.(p);
    t += DT;
  }
  const r = {
    puesto: p.puesto, motivo: p.motivo, tiempo: p.tiempoJugado, llegada: p.rival!.llegada, choquesRival: p.rival!.choques, reintentos: p.reintentos,
    cambios: sucesos.filter((s) => s.tipo === 'puesto').length, choques: sucesos.filter((s) => s.tipo === 'choque').length, sucesos,
  };
  if (process.env.VER) console.log(semilla, r.puesto, r.motivo, r.tiempo.toFixed(1), 'rival', r.llegada?.toFixed(1), 'a', Math.round(p.coche.s - p.rival!.coche.s), 'cambios', r.cambios, 'choques', r.choques, '/', r.choquesRival);
  p.liberar();
  return r;
};

describe('carrera contra el rival', () => {
  it('la carrera está igualada: se puede ganar y se puede perder', () => {
    const l = Array.from({ length: 10 }, (_, i) => correr(i + 1, (p) => {
      // Un buen jugador gana nitro arriesgando.
      if (!p.coche.nitroActivo) p.coche.nitro = Math.min(1, p.coche.nitro + 0.08 * DT);
      return conducir(p, true, false);
    }, (p) => {
      const { coche: r } = p.rival!;
      // El rival juega con las mismas reglas y no se sale del mundo.
      expect(r.v).toBeLessThanOrEqual(COCHE.velocidadNitro * NIVELES.dificil.ritmoDescolgado + 0.5);
      expect(Math.abs(r.x)).toBeLessThan(CARRETERA.valla);
      expect(r.pose.y).toBeGreaterThan(-0.6);
      expect(Number.isFinite(r.s + r.pose.qw)).toBe(true);
    }, COSTA));
    const ganadas = l.filter((r) => r.puesto === 1).length;
    expect(ganadas).toBeGreaterThanOrEqual(1);
    expect(ganadas).toBeLessThanOrEqual(8);
    for (const r of l) {
      expect(r.motivo).toBe('meta');
      expect(r.tiempo).toBeGreaterThan(60);
      expect(r.tiempo).toBeLessThan(150);
      expect(r.reintentos).toBe(CARRERA.reintentos);
    }
    // Conduce bien, pero no es perfecto.
    const golpes = l.reduce((s, r) => s + r.choquesRival, 0);
    expect(golpes).toBeGreaterThan(0);
    expect(golpes).toBeLessThan(20);
    expect(l.some((r) => r.cambios > 0)).toBe(true);
  }, 90_000);

  it('quien no se mueve pierde, y la carrera se cierra', () => {
    const r = correr(3, () => ENTRADA_NULA);
    expect([r.puesto, r.motivo]).toEqual([2, 'perdida']);
    expect(r.llegada).toBeGreaterThan(60);
    expect(r.tiempo).toBeCloseTo(r.llegada! + DUELO.margenFinal, 0);
    expect(r.sucesos.filter((s) => s.tipo === 'rivalMeta')).toHaveLength(1);
    expect(r.sucesos.filter((s) => s.tipo === 'fin')).toHaveLength(1);
  }, 30_000);

  it('chocar cuesta tiempo, pero se sigue donde se estaba', () => {
    const p = new Partida(5, 'carrera');
    while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, DT);
    p.coche.s = 900;
    p.coche.v = 65;
    p.trafico.reiniciar(900);
    const t = p.trafico.vehiculos.find((x) => x.sentido === 1)!;
    p.trafico.vehiculos = [t];
    t.s = t.sPrevia = 912;
    t.x = p.coche.x;
    while (p.estado === 'corriendo' && p.tiempoJugado < 3) p.avanzar(ENTRADA_NULA, DT);
    expect(p.estado).toBe('choque');
    const antes = p.tiempoJugado;
    while (p.estado === 'choque') p.avanzar(ENTRADA_NULA, DT);
    expect(p.estado).toBe('corriendo');
    expect(p.coche.s).toBeGreaterThan(895);
    expect(p.tiempoJugado).toBeGreaterThan(antes + 0.5);
    expect(p.reintentos).toBe(CARRERA.reintentos);
    p.liberar();
  });

  it('el rival no se queda atascado detrás de un camión averiado', () => {
    const p = new Partida(9, 'carrera');
    while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, DT);
    const r = p.rival!.coche;
    p.trafico.mover(p.coche, DT);
    const t = p.trafico.vehiculos.find((x) => x.sentido === 1)!;
    p.trafico.mover = () => {};
    p.trafico.vehiculos = [{ ...t, modelo: 'trailer', s: 32, sPrevia: 32, x: 3.6, semiAncho: 4, semiLargo: 7.5, v: 0, vDeseada: 0 }];
    r.colocar(22, 1.8, 0);
    for (let i = 0; i < 12 / DT; i++) p.avanzar(ENTRADA_NULA, DT);
    expect(r.s).toBeGreaterThan(80);
    p.liberar();
  });

  it('los dos coches chocan de verdad y ninguno atraviesa al otro', () => {
    const p = new Partida(7, 'carrera');
    while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, DT);
    const [c, r] = [p.coche, p.rival!];
    p.trafico.mover = () => {};
    p.trafico.vehiculos = [];
    // El rival, quieto delante; el jugador llega por detrás en su carril.
    r.conducir = (_j, _i, _t, dt) => r.coche.conducir({ ...ENTRADA_NULA, freno: r.coche.v > 0.5 ? 1 : 0 }, dt);
    r.coche.colocar(100, 1.8, 20);
    c.colocar(80, 1.8, 40);
    const s: Suceso[] = [];
    for (let i = 0; i < 2 / DT; i++) {
      p.avanzar(ENTRADA_NULA, DT);
      s.push(...p.recogerSucesos());
      if (Math.abs(c.x - r.coche.x) < 1.2) expect(c.s).toBeLessThan(r.coche.s - 3);
    }
    expect(s.map((x) => x.tipo)).toContain('toque');
    p.liberar();
  });

  /** Carrera ya empezada, sin tráfico salvo el que se pida. */
  const preparar = () => {
    const p = new Partida(3, 'carrera');
    while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, DT);
    p.trafico.mover(p.coche, DT);
    const t = p.trafico.vehiculos.find((x) => x.sentido === 1)!;
    for (const x of p.trafico.vehiculos) p.trafico.hacerSolido(x, false);
    p.trafico.vehiculos = [];
    return { p, c: p.coche, r: p.rival!, coche: (s: number, x: number, v: number) => ({ ...t, id: 9000 + s, modelo: 'mazda6' as const, s, sPrevia: s, x, v, vDeseada: v, semiLargo: 2.4, semiAncho: 0.92, fisico: undefined }) };
  };

  it('muy lejos avanza a la velocidad que marca y, al terminar, se queda quieto sobre la carretera', () => {
    const { p, r } = preparar();
    p.trafico.mover = () => {};
    r.coche.colocar(700, 1.8, 50);
    for (let i = 0; i < 1 / DT; i++) p.avanzar(ENTRADA_NULA, DT);
    const s = r.coche.s;
    for (let i = 0; i < 2 / DT; i++) p.avanzar(ENTRADA_NULA, DT);
    expect((r.coche.s - s) / 2 / r.coche.v).toBeCloseTo(1, 1);
    r.coche.colocar(DUELO.meta - 5, 1.8, 50);
    for (let i = 0; i < 12 / DT; i++) p.avanzar(ENTRADA_NULA, DT);
    expect(r.llegada).not.toBeNull();
    expect(r.coche.v).toBeLessThan(0.1);
    expect(r.coche.s).toBeLessThan(DUELO.meta + 200);
    expect(Math.abs(r.coche.pose.y)).toBeLessThan(0.1);
    p.liberar();
  });

  it('gana quien cruza antes la línea, aunque sea chocando', () => {
    const { p, c, r, coche } = preparar();
    c.colocar(5970, 5.4, 65);
    r.coche.colocar(5945, 1.8, 65);
    p.trafico.vehiculos = [coche(5990, 5.4, 22) as never];
    const estados = new Set<string>();
    const s: Suceso[] = [];
    for (let i = 0; i < 6 / DT; i++) {
      p.avanzar({ ...ENTRADA_NULA, gas: 1 }, DT);
      s.push(...p.recogerSucesos());
      estados.add(p.estado);
    }
    expect(estados).toContain('choque');
    expect([p.estado, p.motivo, p.puesto]).toEqual(['fin', 'meta', 1]);
    expect(p.final.ventaja).toBeGreaterThan(0);
    expect(p.margen).toBeNull();
    expect(p.tiempoJugado).toBe(p.llegada);
    expect(s.map((x) => x.tipo)).not.toContain('rivalMeta');
    p.liberar();
  });

  it('un accidente del rival no libra al jugador de sus propios choques', () => {
    const { p, c, r, coche } = preparar();
    c.colocar(920, 5.4, 65);
    r.coche.colocar(978, 1.8, 65);
    p.trafico.vehiculos = [coche(960, 5.4, 25), coche(985, 1.8, 25)] as never;
    const s: Suceso[] = [];
    for (let i = 0; i < 1.5 / DT; i++) {
      p.avanzar({ ...ENTRADA_NULA, gas: 1 }, DT);
      s.push(...p.recogerSucesos());
    }
    expect(s.map((x) => x.tipo)).toEqual(expect.arrayContaining(['rivalChoque', 'choque']));
    p.liberar();
  });

  it('embiste al jugador si van en paralelo, pero no si hay tráfico que llevarse por delante', () => {
    const probar = (conTrafico: boolean) => {
      const { p, c, r, coche } = preparar();
      c.colocar(900, 5.4, 55);
      r.coche.colocar(900, 1.8, 55);
      p.trafico.mover = () => {};
      if (conTrafico) (r as unknown as { hastaEmbestir: number }).hastaEmbestir = 0;
      if (conTrafico) p.trafico.vehiculos = [coche(960, 5.4, 0) as never];
      let toques = 0;
      let empujon = 0;
      for (let i = 0; i < (conTrafico ? 0.8 : 12) / DT; i++) {
        // El jugador mantiene la velocidad del rival.
        p.avanzar({ ...ENTRADA_NULA, gas: c.s < r.coche.s ? 1 : 0 }, DT);
        toques += p.recogerSucesos().filter((s) => s.tipo === 'toque').length;
        empujon = Math.max(empujon, c.x - 5.4);
        expect(Math.abs(c.x)).toBeLessThan(CARRETERA.valla);
      }
      p.liberar();
      return { toques, empujon };
    };
    const libre = probar(false);
    expect(libre.toques).toBeGreaterThan(0);
    expect(libre.empujon).toBeGreaterThan(0.3);
    expect(probar(true).toques).toBe(0);
  });

  it('no empuja al jugador hacia un coche que viene de frente', () => {
    for (const s of [980, 1040, 1080, 1100]) {
      const { p, c, r, coche } = preparar();
      c.colocar(900, 1.8, 60);
      r.coche.colocar(900, 5.4, 60);
      (r as unknown as { hastaEmbestir: number }).hastaEmbestir = 0;
      p.trafico.vehiculos = [{ ...(coche(s, -1.8, 25) as object), sentido: -1 }] as never;
      const vistos: string[] = [];
      for (let i = 0; i < 0.7 / DT; i++) {
        p.avanzar({ ...ENTRADA_NULA, gas: c.s < r.coche.s ? 1 : 0 }, DT);
        vistos.push(...p.recogerSucesos().map((x) => x.tipo));
      }
      expect(vistos, `coche a ${s - 900} m`).not.toContain('toque');
      p.liberar();
    }
  });

  it('no se queda esperando a un jugador al que no puede embestir', () => {
    for (const x of [-1.8, -5.4, 8.2]) {
      const { p, c, r } = preparar();
      p.trafico.mover = () => {};
      p.trafico.vehiculos = [];
      r.coche.colocar(912, 1.8, 58);
      (r as unknown as { hastaEmbestir: number }).hastaEmbestir = 0;
      let sinGas = 0;
      for (let i = 0; i < 30 / DT; i++) {
        c.colocar(900 + 55 * i * DT, x, 55);
        p.avanzar(ENTRADA_NULA, DT);
        if (r.entrada.gas === 0) sinGas += DT;
      }
      expect(sinGas, `jugador en ${x}`).toBeLessThan(7);
      p.liberar();
    }
  });

  it('cada dificultad corre más, falla menos y busca más pelea que la anterior', () => {
    const l = Object.values(NIVELES);
    l.slice(1).forEach((n, i) => {
      const a = l[i]!;
      expect(n.ritmo).toBeGreaterThan(a.ritmo);
      expect(n.nitroPorSegundo).toBeGreaterThan(a.nitroPorSegundo);
      expect(n.entreDespistes[0]).toBeGreaterThan(a.entreDespistes[0]);
      expect(n.agresividad).toBeGreaterThan(a.agresividad);
    });
  });
});
