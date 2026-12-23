import { expect, it } from 'vitest';
import { prepararFisica } from '../src/fisica/mundo';
import { Partida } from '../src/carrera/partida';
import { PASO_FISICA as DT } from '../src/datos/ajustes';
import { limitar } from '../src/nucleo/util';

await prepararFisica();

it('sin esquivar no se llega lejos: ni por el arcén ni quieto en un carril', () => {
  for (const x of [7.6, 8.5, 5.4, 1.8]) {
    const distancias = [1, 2, 3, 4, 5].map((semilla) => {
      const p = new Partida(semilla);
      for (let t = 0; p.estado !== 'fin' && t < 400; t += DT) {
        p.avanzar({ giro: limitar((x - p.coche.x) * 0.4 - p.coche.vx * 0.1, -1, 1), gas: 1, freno: 0, nitro: true, frenoMano: false }, DT);
      }
      p.liberar();
      return p.distancia;
    }).sort((a, b) => a - b);
    expect(distancias[2]).toBeLessThan(6000);
  }
}, 90_000);
