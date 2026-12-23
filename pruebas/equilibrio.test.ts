import { describe, expect, it } from 'vitest';
import { Partida } from '../src/carrera/partida';
import { CARRERA, COCHE, PASO_FISICA as DT } from '../src/datos/ajustes';
import { limitar } from '../src/nucleo/util';
import { conducir } from './conductor';

describe('equilibrio', () => {
  const jugar = (nitro: boolean, contrario: boolean) => {
    const distancias: number[] = [];
    for (let semilla = 1; semilla <= 9; semilla++) {
      const p = new Partida(semilla);
      let t = 0;
      while (p.estado !== 'fin' && t < 1800) { p.avanzar(conducir(p, nitro, contrario), DT); t += DT; }
      expect(p.estado).toBe('fin');
      expect(p.velocidadPunta).toBeLessThanOrEqual(COCHE.velocidadNitro);
      if (!contrario && !nitro) expect(p.reintentos).toBe(CARRERA.reintentos);
      distancias.push(p.distancia);
      if (process.env.VER) console.log(nitro, semilla, Math.round(p.distancia), Math.round(t), p.motivo, p.reintentos, p.roces);
    }
    return distancias.sort((a, b) => a - b)[4]!;
  };

  it('se puede jugar sin chocar, y usar bien el nitro llega más lejos', () => {
    const conNitro = jugar(true, false);
    const seguro = jugar(false, false);
    jugar(true, true); // Incluso en sentido contrario, la partida acaba.
    expect(seguro).toBeGreaterThan(CARRERA.distanciaControl * 2);
    expect(conNitro).toBeGreaterThan(seguro * 1.05);
  }, 30_000); // Simula 27 partidas enteras: necesita más margen que el resto.

  it('sin esquivar no se llega lejos: ni por el arcén ni quieto en un carril', () => {
    for (const x of [7.6, 8.5, 5.4, 1.8]) {
      const distancias = [1, 2, 3, 4, 5].map((semilla) => {
        const p = new Partida(semilla);
        for (let t = 0; p.estado !== 'fin' && t < 400; t += DT) {
          p.avanzar({ giro: limitar((x - p.coche.x) * 0.4 - p.coche.vx * 0.1, -1, 1), gas: 1, freno: 0, nitro: true, frenoMano: false }, DT);
        }
        return p.distancia;
      }).sort((a, b) => a - b);
      expect(distancias[2]).toBeLessThan(6000);
    }
  });
});
