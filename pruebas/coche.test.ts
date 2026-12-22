import { describe, expect, it } from 'vitest';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { giroProgresivo } from '../src/controles/teclado';
import { CARRETERA, COCHE, PASO_FISICA as DT } from '../src/datos/ajustes';
import { crearCoche, moverCoche } from '../src/vehiculo/coche';

const simular = (c: ReturnType<typeof crearCoche>, e: Partial<typeof ENTRADA_NULA>, segundos: number) => {
  for (let i = 0; i < segundos / DT; i++) moverCoche(c, { ...ENTRADA_NULA, ...e }, DT);
  return c;
};

describe('coche', () => {
  it('acelera hasta su velocidad máxima y no la supera', () => {
    const c = simular(crearCoche(), { gas: 1 }, 4);
    expect(c.v * 3.6).toBeGreaterThan(100);
    simular(c, { gas: 1 }, 30);
    expect(c.v).toBeGreaterThan(COCHE.velocidadMaxima * 0.97);
    expect(c.v).toBeLessThanOrEqual(COCHE.velocidadMaxima);
  });

  it('el nitro da más velocidad, se gasta y luego se vuelve a la normal', () => {
    const c = simular(crearCoche(), { gas: 1 }, 20);
    c.nitro = 1;
    simular(c, { gas: 1, nitro: true }, 3);
    expect(c.v).toBeGreaterThan(COCHE.velocidadMaxima * 1.1);
    simular(c, { gas: 1, nitro: true }, 6);
    expect(c.nitro).toBe(0);
    expect(c.nitroActivo).toBe(false);
    expect(c.v).toBeCloseTo(COCHE.velocidadMaxima, 0);
  });

  it('frena del todo y después da marcha atrás', () => {
    const c = simular(crearCoche(), { gas: 1 }, 10);
    simular(c, { freno: 1 }, 8);
    expect(c.v).toBeCloseTo(-COCHE.marchaAtras, 1);
    simular(c, { gas: 1 }, 2);
    expect(c.v).toBeGreaterThan(0);
  });

  it('gira hacia el lado pedido y se endereza al soltar', () => {
    const c = simular(crearCoche(0, 0), { gas: 1 }, 6);
    simular(c, { gas: 1, giro: 1 }, 0.5);
    expect(c.x).toBeGreaterThan(1);
    simular(c, { gas: 1 }, 2);
    expect(Math.abs(c.rumbo)).toBeLessThan(0.01);
    const x = c.x;
    simular(c, { gas: 1, giro: -1 }, 0.6);
    expect(c.x).toBeLessThan(x);
  });

  it('no gira en parado', () => {
    const c = simular(crearCoche(0, 0), { giro: 1 }, 2);
    expect(c.x).toBe(0);
    expect(c.rumbo).toBe(0);
  });

  it('nunca atraviesa el quitamiedos, ni con nitro ni derrapando', () => {
    for (const giro of [-1, 1]) {
      for (const frenoMano of [false, true]) {
        const c = crearCoche();
        for (let i = 0; i < 20 / DT; i++) {
          c.nitro = 1;
          moverCoche(c, { giro, gas: 1, freno: 0, nitro: true, frenoMano }, DT);
          expect(Math.abs(c.x)).toBeLessThanOrEqual(CARRETERA.valla - COCHE.semiAncho + 1e-9);
          expect(Number.isFinite(c.v + c.s + c.x)).toBe(true);
        }
      }
    }
  });

  it('el derrape cruza el coche y la salida es progresiva', () => {
    const c = simular(crearCoche(0, -4), { gas: 1 }, 8);
    simular(c, { gas: 1, giro: 1, frenoMano: true }, 0.5);
    expect(c.derrapando).toBe(true);
    expect(c.derrape).toBeGreaterThan(0.35);
    const vx = c.vx;
    simular(c, { gas: 1 }, DT * 3);
    expect(Math.abs(c.vx - vx)).toBeLessThan(3);
    simular(c, { gas: 1 }, 1.5);
    expect(Math.abs(c.derrape)).toBeLessThan(0.02);
  });

  it('la tierra frena', () => {
    const c = simular(crearCoche(), { gas: 1 }, 15);
    c.x = 10.5;
    simular(c, { gas: 1 }, 3);
    expect(c.v).toBeCloseTo(COCHE.velocidadTierra, 0);
  });
});

describe('teclado', () => {
  it('el giro es progresivo y vuelve al centro', () => {
    let g = giroProgresivo(0, 1, 0.1);
    expect(g).toBeGreaterThan(0.2);
    expect(g).toBeLessThan(0.6);
    for (let i = 0; i < 10; i++) g = giroProgresivo(g, 1, 0.1);
    expect(g).toBe(1);
    for (let i = 0; i < 3; i++) g = giroProgresivo(g, 0, 0.1);
    expect(g).toBe(0);
  });
});
