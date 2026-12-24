import { describe, expect, it } from 'vitest';
import { Partida, type Suceso } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { CARRETERA, COCHE, DUELO, PASO_FISICA as DT } from '../src/datos/ajustes';
import { prepararFisica } from '../src/fisica/mundo';
import { PILOTOS } from '../src/rivales/pilotos';
import { COSTA } from '../src/trazado/trazado';
import { conducir } from './conductor';

await prepararFisica();

const crear = (semilla: number, n = PILOTOS.length) => new Partida(semilla, 'carrera', 'dificil', COSTA, n);
/** Ya empezada y sin tráfico. */
const empezada = (n = PILOTOS.length) => {
  const p = crear(4, n);
  while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, DT);
  for (const t of p.trafico.vehiculos) p.trafico.hacerSolido(t, false);
  p.trafico.mover = () => {};
  p.trafico.vehiculos = [];
  return p;
};

describe('carrera de varios rivales', () => {
  it.each([1, 3, 5])('la parrilla de %i rivales no amontona a nadie y deja al jugador detrás', (n) => {
    const p = crear(1, n);
    const todos = [p.coche, ...p.rivales.map((r) => r.coche)];
    expect(p.rivales).toHaveLength(n);
    for (const [i, a] of todos.entries()) for (const b of todos.slice(i + 1)) {
      expect(Math.abs(a.s - b.s) > COCHE.semiLargo * 2 + 1 || Math.abs(a.x - b.x) > COCHE.semiAncho * 2 + 0.5).toBe(true);
    }
    expect(Math.min(...todos.map((c) => c.s))).toBe(p.coche.s);
    expect(p.puesto).toBe(n);
    p.liberar();
  });

  it.each([1, 2])('una carrera entera cuadra: puestos, llegadas y nadie fuera de la carretera (%i)', (semilla) => {
    const p = crear(semilla);
    const sucesos: Suceso[] = [];
    let anterior = p.puesto;
    for (let t = 0; p.estado !== 'fin' && t < 300; t += DT) {
      p.avanzar(conducir(p), DT);
      sucesos.push(...p.recogerSucesos());
      expect(p.puesto).toBeGreaterThanOrEqual(1);
      expect(p.puesto).toBeLessThanOrEqual(6);
      if (p.tiempoJugado > 3 && p.puesto !== anterior && p.estado === 'corriendo') expect(sucesos.some((s) => s.tipo === 'puesto' && s.puesto === p.puesto) || p.rivales.some((r) => r.llegada !== null)).toBe(true);
      anterior = p.puesto;
      if (p.estado === 'corriendo') expect(p.clasificacion().findIndex((e) => !e.piloto) + 1).toBe(p.puesto);
      for (const r of p.rivales) expect(Math.abs(r.coche.x)).toBeLessThan(CARRETERA.valla);
    }
    expect(p.motivo).toBe('meta');
    // Los que faltan siguen llegando después, y más tarde que el jugador.
    for (let t = 0; t < 40 && p.rivales.some((r) => r.llegada === null); t += DT) p.avanzar(ENTRADA_NULA, DT);
    const lista = p.clasificacion();
    expect(lista.findIndex((e) => !e.piloto) + 1).toBe(p.puesto);
    expect(new Set(lista.map((e) => e.piloto?.nombre)).size).toBe(6);
    const tiempos = lista.map((e) => e.llegada ?? Infinity);
    expect(tiempos).toEqual([...tiempos].sort((a, b) => a - b));
    p.liberar();
  }, 60_000);

  it('la carrera se cierra un rato después de que gane otro, y conserva el puesto', () => {
    const p = empezada();
    for (const [i, r] of p.rivales.entries()) r.coche.colocar(DUELO.meta - 30 - i * 25, i % 2 ? 1.8 : 5.4, 60);
    p.coche.colocar(400, 5.4, 0);
    const s: Suceso[] = [];
    for (let t = 0; t < DUELO.margenFinal + 6 && p.estado !== 'fin'; t += DT) { p.avanzar(ENTRADA_NULA, DT); s.push(...p.recogerSucesos()); }
    expect([p.motivo, p.puesto]).toEqual(['perdida', 6]);
    const metas = s.flatMap((x) => (x.tipo === 'rivalMeta' ? [x.puesto] : []));
    expect(metas).toEqual([1, 2, 3, 4, 5]);
    p.liberar();
  });

  it('se sabe a quién se persigue y quién viene detrás', () => {
    const p = empezada(3);
    const [a, b, c] = p.rivales;
    p.coche.colocar(1000, 5.4, 50);
    a!.coche.colocar(1200, 1.8, 50);
    b!.coche.colocar(1060, 1.8, 50);
    c!.coche.colocar(960, 1.8, 50);
    p.avanzar(ENTRADA_NULA, DT);
    expect([p.puesto, p.siguiente?.rival]).toEqual([3, b]);
    a!.coche.colocar(900, 1.8, 50);
    b!.coche.colocar(940, 1.8, 50);
    p.avanzar(ENTRADA_NULA, DT);
    expect([p.puesto, p.siguiente?.rival]).toEqual([1, c]);
    expect(p.siguiente!.metros).toBeLessThan(0);
    p.liberar();
  });

  it('quien vuelve a la carretera no aparece dentro de otro coche ni sale despedido', () => {
    const p = empezada(3);
    const [a, b] = p.rivales;
    // El jugador, recién recolocado, encima de un rival parado; y otro rival inmune encima de un tercero.
    for (const r of p.rivales) r.conducir = ((f) => (...x: Parameters<typeof f>) => { f(...x); r.coche.v = 0; })(r.conducir.bind(r));
    a!.coche.colocar(1000, 5.4, 0);
    b!.coche.colocar(1040, 1.8, 0);
    p.rivales[2]!.coche.colocar(1040.5, 1.9, 0);
    p.rivales[2]!.inmunidad = 0.5;
    p.rivales[2]!.coche.hacerSolido(false);
    p.coche.colocar(1000.5, 5.3, 0);
    p.inmunidad = 0.5;
    for (let t = 0; t < 1.5; t += DT) {
      p.avanzar(ENTRADA_NULA, DT);
      expect(p.coche.pose.y).toBeLessThan(0.4);
      expect(Math.abs(p.coche.v)).toBeLessThan(4);
    }
    expect(p.recogerSucesos().map((s) => s.tipo)).not.toContain('toque');
    p.liberar();
  });

  it('solo uno cada vez va a por el jugador', () => {
    const p = crear(6);
    let varios = 0;
    let alguno = 0;
    for (let t = 0; p.estado !== 'fin' && t < 90; t += DT) {
      p.avanzar(conducir(p), DT);
      const n = p.rivales.filter((r) => r.acosando).length;
      if (n > 0) alguno += DT;
      if (n > 1) varios += DT;
    }
    expect(alguno).toBeGreaterThan(0.5);
    expect(varios).toBeLessThan(alguno * 0.1);
    p.liberar();
  }, 30_000);

  it('quien llega mientras el jugador cruza dando vueltas conserva su orden', () => {
    const p = empezada(3);
    const [a, b, c] = p.rivales;
    a!.coche.colocar(DUELO.meta - 40, 1.8, 60);
    b!.coche.colocar(DUELO.meta - 75, 1.8, 60);
    c!.coche.colocar(DUELO.meta - 200, 1.8, 60);
    p.coche.colocar(DUELO.meta - 10, 5.4, 60);
    (p as unknown as { chocar(t: object, lado: number, cierre: number): void }).chocar({}, 1, 40);
    expect(p.estado).toBe('choque');
    const orden: unknown[] = [];
    for (let t = 0; t < 12; t += DT) {
      p.avanzar(ENTRADA_NULA, DT);
      for (const r of p.rivales) if (r.llegada !== null && !orden.includes(r.piloto)) orden.push(r.piloto);
    }
    expect(p.clasificacion().map((e) => e.piloto)).toEqual([null, ...orden]);
    p.liberar();
  });

  it('en un final muy justo la tabla dice lo mismo que el puesto', () => {
    const p = empezada(3);
    p.rivales[0]!.coche.colocar(DUELO.meta - 0.4, 1.8, 69);
    p.coche.colocar(DUELO.meta - 0.3, 5.4, 60);
    for (let t = 0; t < 2; t += DT) p.avanzar(ENTRADA_NULA, DT);
    expect(p.puesto).toBe(1);
    expect(p.clasificacion()[0]!.piloto).toBeNull();
    p.liberar();
  });

  it.each([300, 1100])('los que terminan se paran cada uno en su sitio, con el jugador a %i m', (atras) => {
    const p = empezada();
    for (const [i, r] of p.rivales.entries()) r.coche.colocar(DUELO.meta - 20 - i * 60, i % 2 ? 1.8 : 5.4, 65);
    p.coche.colocar(DUELO.meta - atras, 5.4, 0);
    const golpes: string[] = [];
    for (let t = 0; t < 22; t += DT) { p.avanzar(ENTRADA_NULA, DT); golpes.push(...p.recogerSucesos().filter((s) => s.tipo === 'rivalChoque').map((s) => s.tipo)); }
    const sitios = p.rivales.map((r) => r.coche.s).sort((x, y) => x - y);
    for (const [i, s] of sitios.entries()) if (i) expect(s - sitios[i - 1]!).toBeGreaterThan(COCHE.semiLargo * 2 + 5);
    expect(p.rivales.every((r) => Math.abs(r.coche.v) < 1)).toBe(true);
    expect(golpes).toEqual([]);
    p.liberar();
  }, 20_000);
});
