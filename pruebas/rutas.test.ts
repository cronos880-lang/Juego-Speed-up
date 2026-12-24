import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Partida } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { CARRETERA, DUELO, PASO_FISICA as DT } from '../src/datos/ajustes';
import { prepararFisica } from '../src/fisica/mundo';
import { esRuta, NOMBRE_RUTA, RUTAS } from '../src/trazado/rutas';
import { conducir } from './conductor';

await prepararFisica();

const { trazado, cambios, sitios } = RUTAS.desierto;
/** Los mismos módulos, cargados como si el jugador hubiera elegido el desierto. */
let otra: typeof import('../src/ambiente/zonas') & typeof import('../src/decorado/terreno') & typeof import('../src/decorado/relieve');
beforeAll(async () => {
  vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ruta: 'desierto' }) });
  otra = { ...await import('../src/ambiente/zonas'), ...await import('../src/decorado/terreno'), ...await import('../src/decorado/relieve') };
  vi.unstubAllGlobals();
});

it('la ruta se lee de lo guardado, y la de la dirección manda si el navegador no deja guardar', async () => {
  const con = async (guardado: string | null, direccion = '') => {
    vi.resetModules();
    vi.stubGlobal('localStorage', { getItem: () => { if (guardado === null) throw new Error('bloqueado'); return guardado; } });
    vi.stubGlobal('location', { search: direccion });
    const { NOMBRE_RUTA: r } = await import('../src/trazado/rutas');
    vi.unstubAllGlobals();
    return r;
  };
  expect(await con('{"ruta":"desierto"}')).toBe('desierto');
  expect(await con('{"ruta":"toString"}')).toBe('costa');
  expect(await con('esto no es JSON')).toBe('costa');
  expect(await con(null)).toBe('costa');
  expect(await con(null, '?ruta=desierto')).toBe('desierto');
});

it('sin nada elegido, o con algo raro, se corre por la costa', () => {
  expect(NOMBRE_RUTA).toBe('costa');
  expect(esRuta('desierto')).toBe(true);
  for (const x of ['toString', '', null, 3]) expect(esRuta(x)).toBe(false);
});

describe('desierto y nieve', () => {
  it('la vuelta se cierra: mismo rumbo y altura, sin curvas ni cuestas imposibles', () => {
    expect(trazado.rumbo(trazado.largo - 1e-6)).toBeCloseTo(0, 3);
    expect(trazado.altura(trazado.largo + 10)).toBeCloseTo(trazado.altura(10), 5);
    let [cuesta, cerrada] = [0, 0];
    for (let s = 0; s < trazado.largo; s++) {
      cuesta = Math.max(cuesta, Math.abs(trazado.pendiente(s)));
      cerrada = Math.max(cerrada, Math.abs(trazado.curvatura(s)));
    }
    expect(cuesta).toBeLessThan(0.1);
    expect(1 / cerrada).toBeGreaterThan(60);
    expect(trazado.largo).toBeGreaterThan(DUELO.meta + 400);
    // Salida y meta, en recta.
    for (const s of [0, 200, DUELO.meta]) expect(Math.abs(trazado.curvatura(s))).toBeLessThan(1 / 500);
    // Cada curva cerrada cae en un tramo de los que arriman la ladera.
    for (const c of trazado.cerradas) expect(trazado.puerto(c.inicio + 60)).toBeGreaterThan(0.9);
  });

  it('se pasa de la arena a la nieve dentro de los túneles, donde no se ve', () => {
    for (const [a, b] of cambios) expect(trazado.tuneles.some(([x, y]) => a > x + 60 && b < y - 60)).toBe(true);
    for (let s = -5; s < trazado.largo + 5; s++) {
      const p = otra.pesos(s);
      expect(p.desierto + p.nieve).toBeCloseTo(1, 9);
      expect(p.costa + p.ciudad + p.bosque).toBe(0);
    }
    expect(otra.pesos(1000).desierto).toBe(1);
    expect(otra.pesos(5000).nieve).toBe(1);
    expect(sitios.map(([, s]) => otra.zonaEn(s))).toEqual(['desierto', 'desierto', 'nieve']);
  });

  it('el terreno nunca tapa la calzada, y la vuelta casa consigo misma', () => {
    for (let s = 0; s < trazado.largo; s += 5) {
      for (const x of [-13, -12, 12, 13]) expect(otra.alturaTerreno(x, s)).toBeLessThanOrEqual(0.15);
      // Bajo la montaña del túnel no asoma nada.
      if (trazado.cubierto(s) === 1) for (const x of [-15, 15]) expect(otra.alturaTerreno(x, s)).toBeLessThan(1.5);
    }
    for (const x of [-60, 30, 120]) expect(otra.alturaTerreno(x, trazado.largo)).toBeCloseTo(otra.alturaTerreno(x, 0), 6);
  });

  it('el cañón tiene paredes altas a los dos lados y no invade el arcén', () => {
    for (let s = 2150; s < 3100; s += 10) for (const l of [-1, 1]) {
      expect(otra.canon(s)).toBe(1);
      expect(otra.alturaTerreno(l * 45, s)).toBeGreaterThan(7);
      expect(otra.alturaTerreno(l * 15, s)).toBeLessThan(1.5);
    }
    expect(otra.canon(1000)).toBe(0);
  });
});

it.each([1, 2])('una carrera entera por el desierto y la nieve llega a la meta, con todos en la carretera (%i)', (semilla) => {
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
