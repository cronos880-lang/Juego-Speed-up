import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/** Todo se carga como si el jugador hubiera elegido esta ruta: de ella depende el ancho de la carretera. */
const cargar = async () => ({
  ...await import('../src/datos/ajustes'), ...await import('../src/trazado/rutas'), ...await import('../src/ambiente/zonas'), ...await import('../src/decorado/terreno'),
  ...await import('../src/decorado/relieve'), ...await import('../src/carrera/partida'), ...await import('../src/fisica/mundo'), ...await import('../src/trafico/trafico'),
  ...await import('../src/controles/entrada'), ...await import('./conductor'), ...await import('../src/nucleo/util'), ...await import('../src/decorado/parcelas'), ...await import('../src/rivales/rival'), ...await import('../src/rivales/pilotos'), ...await import('../src/camara/camara'), ...await import('../src/trazado/doblar'),
});
let j: Awaited<ReturnType<typeof cargar>>;
beforeAll(async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ruta: 'sierra' }) });
  j = await cargar();
  await j.prepararFisica();
});
afterAll(() => { vi.unstubAllGlobals(); });

describe('puerto de montaña', () => {
  it('la carretera es de un carril por sentido y la vuelta se cierra', () => {
    const { VIA, CARRETERA, DUELO } = j;
    expect(CARRETERA.valla).toBeLessThan(7);
    expect(VIA.rumbo(VIA.largo - 1e-6)).toBeCloseTo(0, 3);
    expect(VIA.altura(VIA.largo + 10)).toBeCloseTo(VIA.altura(10), 5);
    let [cuesta, cerrada] = [0, 0];
    for (let s = 0; s < VIA.largo; s++) {
      cuesta = Math.max(cuesta, Math.abs(VIA.pendiente(s)));
      cerrada = Math.max(cerrada, Math.abs(VIA.curvatura(s)));
    }
    expect(cuesta).toBeLessThan(0.1);
    expect(1 / cerrada).toBeGreaterThan(60);
    expect(VIA.largo).toBeGreaterThan(DUELO.meta + 400);
    for (const s of [0, 200, DUELO.meta]) expect(Math.abs(VIA.curvatura(s))).toBeLessThan(1 / 500);
    for (const c of VIA.cerradas) expect(VIA.puerto(c.inicio + 60)).toBeGreaterThan(0.9);
    expect(VIA.cerradas.length).toBeGreaterThanOrEqual(15);
    expect(VIA.tuneles.length).toBe(5);
    // Las lámparas de dos túneles seguidos van al mismo compás: el sombreado solo sabe uno.
    expect((VIA.tuneles[2]![0] - VIA.tuneles[1]![0]) % 14).toBe(0);
  });

  it('el paisaje cambia dentro de los túneles', () => {
    const { VIA, RUTA } = j;
    for (const [a, b] of RUTA.cambios) expect(VIA.tuneles.some(([x, y]) => a > x + 60 && b < y - 60)).toBe(true);
    expect(RUTA.sitios.map(([, s]) => j.zonaEn(s))).toEqual(['pinar', 'alta', 'alta']);
  });

  it('el terreno nunca tapa la calzada, y bajo el viaducto hay un barranco', () => {
    const { VIA } = j;
    for (let s = 0; s < VIA.largo; s += 5) {
      for (const x of [-13, -12, 12, 13]) expect(j.alturaTerreno(x, s)).toBeLessThanOrEqual(0.15);
      if (VIA.cubierto(s) === 1) for (const x of [-15, 15]) expect(j.alturaTerreno(x, s)).toBeLessThan(1.5);
    }
    for (const x of [-20, 20, 60]) expect(j.alturaTerreno(x, 3100)).toBeLessThan(-30);
    for (const x of [-60, 30, 120]) expect(j.alturaTerreno(x, VIA.largo)).toBeCloseTo(j.alturaTerreno(x, 0), 6);
  });

  it('aunque se crucen dos camiones, por el centro cabe un coche', () => {
    const { Trafico, MODELOS, COCHE, CARRETERA } = j;
    const ancho = Math.max(...Object.values(MODELOS).map((m) => m.semiAncho));
    const mundo = new j.Mundo(j.VIA);
    const t = new Trafico(j.crearAzar(3), mundo);
    const vistos = [0, 2000, 4000, 6000].flatMap((s) => { t.reiniciar(s); return t.vehiculos; });
    expect(vistos.length).toBeGreaterThan(12);
    for (const v of vistos) {
      expect(Math.abs(v.x) - ancho).toBeGreaterThan(COCHE.semiAncho + 0.3);
      expect(Math.abs(v.x) + ancho).toBeLessThan(CARRETERA.bordeAsfalto);
      expect(Math.sign(v.x)).toBe(v.sentido);
    }
    mundo.liberar();
  });

  it('ninguna casa queda enterrada ni en el aire, y la leña no estorba', () => {
    for (const [s, x, , e] of j.CASAS) {
      const y = j.umbral(s, x);
      for (const dx of [-4.6, -2, 0, 2, 4.6]) for (const ds of [-4, -2, 0, 2, 4]) {
        const h = (j.alturaTerreno(x + dx, s + ds) - y) / e;
        expect(h, `casa ${s}`).toBeLessThan(5.5);
        expect(h, `casa ${s}`).toBeGreaterThan(-3.5);
      }
      expect(j.ocupado(x, s)).toBe(true);
    }
    const pilas = Array.from({ length: 128 }, (_, i) => i).filter((i) => j.lena(i) !== null);
    expect(pilas.length).toBeGreaterThan(8);
    for (const i of pilas) {
      expect(j.claro(j.lena(i)!, j.metroLena(i))).toBe(0);
      expect(j.ocupado(j.lena(i)!, j.metroLena(i))).toBe(true);
    }
  });

  it('ir siempre por el centro no regala tiempo sin fin', () => {
    const p = new j.Partida(1, 'tiempo', 'dificil', j.VIA);
    let t = 0;
    for (; p.estado !== 'fin' && t < 450; t += j.PASO_FISICA) {
      const c = p.coche;
      const sobra = c.v - c.velocidadCurva;
      p.avanzar({ ...j.ENTRADA_NULA, giro: j.limitar((-c.x * 2.2 - c.vx) * 0.22 + c.giroCurva, -1, 1), gas: sobra > -0.5 ? 0 : 1, freno: sobra > 2 ? j.limitar(sobra / 6, 0.2, 1) : 0, nitro: true }, j.PASO_FISICA);
    }
    if (process.env.VER) console.log('centro', p.motivo, p.coche.s | 0, t | 0, p.roces);
    expect(p.estado).toBe('fin');
    p.liberar();
  }, 60_000);

  it('durante un choque la cámara no atraviesa la pared del túnel', () => {
    // En mitad del primer túnel, que es recto.
    j.actualizarTrazado(j.VIA, 1720);
    for (const vista of [0, 1]) for (const x of [-5, -2.4, 2.2, 5]) {
      const cam = new j.Camara();
      if (vista === 1) cam.cambiar();
      cam.colocar(x);
      for (let t = 0; t < 2; t += 1 / 60) {
        cam.actualizar({ x, y: 0, vx: 0, v: 40, rumbo: 0, derrape: 0, aceleracion: 0, cabeceo: 0, balanceo: 0, giro: 0, nitro: false, choque: Math.min(1, t / 1.9), dt: 1 / 60, tiempo: t });
        expect(Math.abs(cam.camara.position.x)).toBeLessThan(j.CARRETERA.valla + 0.9);
      }
    }
  });

  it('un coche averiado en medio no detiene a un rival', () => {
    for (const x of [0.3, 1, 1.4, 1.8, 2.6]) for (const cerca of [false, true]) {
      const mundo = new j.Mundo(j.VIA);
      const trafico = new j.Trafico(j.crearAzar(3), mundo);
      trafico.reiniciar(100);
      const t = trafico.vehiculos[0]!;
      trafico.vehiculos = [t];
      const r = new j.Rival(mundo, j.crearAzar(5), { s: 130, x: 2 }, j.NIVELES.dificil, j.PILOTOS[0]!);
      const lejos = new j.Rival(mundo, j.crearAzar(6), { s: 130, x: -4 }, j.NIVELES.dificil, j.PILOTOS[1]!);
      r.coche.colocar(7320, 2.2, cerca ? 25 : 50);
      if (cerca) r.inmunidad = j.CARRERA.inmunidad;
      Object.assign(t, { s: 7320 + (cerca ? 20 : 150), x, v: 0, sentido: 1 });
      const quieto = { ...t };
      let dt = 0;
      for (; r.coche.s < 7620 && dt < 40; dt += j.PASO_FISICA) {
        Object.assign(t, { s: quieto.s, x, v: 0 });
        lejos.coche.colocar(r.coche.s - 200, -4, 0);
        r.conducir(lejos.coche, true, trafico, j.PASO_FISICA);
        mundo.avanzar(j.PASO_FISICA);
        r.leer(trafico, j.PASO_FISICA);
      }
      if (process.env.VER) console.log('averiado', x, cerca, dt.toFixed(1), r.choques);
      expect(dt, `en ${x}`).toBeLessThan(10);
      mundo.liberar();
    }
  });
});

it.each([1, 2, 3])('una carrera entera por la montaña llega a la meta, con todos en la carretera (%i)', (semilla) => {
  const p = new j.Partida(semilla, 'carrera', 'dificil', j.VIA, 5);
  let [choques, adelantado] = [0, 0];
  const antes = new Map(p.rivales.map((r) => [r, r.coche.s > p.coche.s]));
  for (let t = 0; p.estado !== 'fin' && t < 300; t += j.PASO_FISICA) {
    p.avanzar(j.conducir(p), j.PASO_FISICA);
    for (const x of p.recogerSucesos?.() ?? []) if (x.tipo === 'choque') choques++;
    for (const r of p.rivales) {
      expect(Math.abs(r.coche.x)).toBeLessThan(j.CARRETERA.valla);
      const d = r.coche.s > p.coche.s;
      if (d !== antes.get(r)) { adelantado++; antes.set(r, d); }
    }
  }
  if (process.env.VER) console.log(semilla, p.tiempoJugado, p.puesto, 'choques', choques, p.rivales.map((r) => r.choques), 'adelantamientos', adelantado, p.rivales.map((r) => r.coche.s | 0));
  expect(p.motivo).toBe('meta');
  for (let t = 0; t < 45 && p.rivales.some((r) => r.llegada === null); t += j.PASO_FISICA) p.avanzar(j.ENTRADA_NULA, j.PASO_FISICA);
  if (process.env.VER) console.log(p.rivales.map((r) => r.llegada));
  expect(p.rivales.filter((r) => r.llegada !== null).length).toBeGreaterThanOrEqual(4);
  expect(adelantado).toBeGreaterThan(3);
  p.liberar();
}, 60_000);
