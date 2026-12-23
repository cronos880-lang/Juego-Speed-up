import { expect } from 'vitest';
import { Partida } from '../src/carrera/partida';
import { CARRERA, COCHE, PASO_FISICA as DT } from '../src/datos/ajustes';
import { conducir } from './conductor';

/** Distancia mediana de nueve partidas completas con el conductor automático. */
export const jugar = (nitro: boolean, contrario: boolean) => {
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
    p.liberar();
  }
  return distancias.sort((a, b) => a - b)[4]!;
};
