import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Partida } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { CARRETERA, DUELO, PASO_FISICA as DT } from '../src/datos/ajustes';
import { prepararFisica } from '../src/fisica/mundo';
import { RUTAS } from '../src/trazado/rutas';
import { conducir } from './conductor';

await prepararFisica();

const { trazado, cambios, sitios } = RUTAS.urbe;
/** Los mismos módulos, cargados como si el jugador hubiera elegido esta ruta. */
let otra: typeof import('../src/ambiente/zonas') & typeof import('../src/decorado/terreno') & typeof import('../src/decorado/relieve') & typeof import('../src/decorado/calle');
beforeAll(async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ruta: 'urbe' }) });
  otra = { ...await import('../src/ambiente/zonas'), ...await import('../src/decorado/terreno'), ...await import('../src/decorado/relieve'), ...await import('../src/decorado/calle') };
  vi.unstubAllGlobals();
});

describe('ciudad de día y puerto', () => {
  it('la vuelta se cierra, y las manzanas casan con ella', () => {
    expect(trazado.rumbo(trazado.largo - 1e-6)).toBeCloseTo(0, 3);
    expect(trazado.altura(trazado.largo + 10)).toBeCloseTo(trazado.altura(10), 5);
    expect(trazado.largo % 60).toBe(0);
    let [cuesta, cerrada] = [0, 0];
    for (let s = 0; s < trazado.largo; s++) {
      cuesta = Math.max(cuesta, Math.abs(trazado.pendiente(s)));
      cerrada = Math.max(cerrada, Math.abs(trazado.curvatura(s)));
    }
    expect(cuesta).toBeLessThan(0.1);
    expect(1 / cerrada).toBeGreaterThan(60);
    expect(trazado.largo).toBeGreaterThan(DUELO.meta + 400);
    for (const s of [0, 200, DUELO.meta]) expect(Math.abs(trazado.curvatura(s))).toBeLessThan(1 / 500);
    for (const c of trazado.cerradas) expect(trazado.puerto(c.inicio + 60)).toBeGreaterThan(0.9);
  });

  it('se pasa de la ciudad al puerto dentro de los túneles', () => {
    for (const [a, b] of cambios) expect(trazado.tuneles.some(([x, y]) => a > x + 60 && b < y - 60)).toBe(true);
    for (let s = -5; s < trazado.largo + 5; s++) {
      const p = otra.pesos(s);
      expect(p.centro + p.puerto).toBeCloseTo(1, 9);
    }
    expect(sitios.map(([, s]) => otra.zonaEn(s))).toEqual(['centro', 'puerto', 'puerto']);
  });

  it('el terreno nunca tapa la calzada; en el muelle hay agua a la izquierda, y bajo el puente, a los dos lados', () => {
    for (let s = 0; s < trazado.largo; s += 5) {
      for (const x of [-13, -12, 12, 13]) expect(otra.alturaTerreno(x, s)).toBeLessThanOrEqual(0.15);
      if (trazado.cubierto(s) === 1) for (const x of [-15, 15]) expect(otra.alturaTerreno(x, s)).toBeLessThan(1.5);
    }
    for (const s of [3400, 3900]) { expect(otra.alturaTerreno(-26, s)).toBeLessThan(-10); expect(otra.alturaTerreno(40, s)).toBeCloseTo(-0.12, 2); }
    for (const x of [-16, 16, 60]) expect(otra.alturaTerreno(x, 4700)).toBeLessThan(-20);
    for (const x of [-60, 30, 120]) expect(otra.alturaTerreno(x, trazado.largo)).toBeCloseTo(otra.alturaTerreno(x, 0), 6);
  });

  it('hay cruces en la ciudad, en recta y nunca en el puerto', () => {
    let cruces = 0;
    for (let s = 0; s < trazado.largo; s += 30) {
      if (otra.cruceCercano(s, 1) === null) continue;
      cruces++;
      expect(otra.enCiudad(s, 20)).toBe(true);
      expect(Math.abs(trazado.curvatura(s))).toBeLessThan(1 / 150);
    }
    expect(cruces).toBeGreaterThan(10);
  });
});

it.each([1, 2])('una carrera entera por la ciudad y el puerto llega a la meta, con todos en la carretera (%i)', (semilla) => {
  const p = new Partida(semilla, 'carrera', 'dificil', trazado, 5);
  for (let t = 0; p.estado !== 'fin' && t < 300; t += DT) {
    p.avanzar(conducir(p), DT);
    for (const r of p.rivales) expect(Math.abs(r.coche.x)).toBeLessThan(CARRETERA.valla);
  }
  expect(p.motivo).toBe('meta');
  for (let t = 0; t < 45 && p.rivales.some((r) => r.llegada === null); t += DT) p.avanzar(ENTRADA_NULA, DT);
  expect(p.rivales.filter((r) => r.llegada !== null).length).toBeGreaterThanOrEqual(4);
  if (process.env.VER) console.log(p.tiempoJugado, p.puesto, p.rivales.map((r) => r.llegada));
  p.liberar();
}, 60_000);
