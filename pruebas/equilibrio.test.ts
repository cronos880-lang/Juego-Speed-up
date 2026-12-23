import { expect, it } from 'vitest';
import { prepararFisica } from '../src/fisica/mundo';
import { CARRERA } from '../src/datos/ajustes';
import { jugar } from './jugar';

await prepararFisica();

// Simula 18 partidas enteras: necesita más margen que el resto.
it('se puede jugar sin chocar, y usar bien el nitro llega más lejos', () => {
  const conNitro = jugar(true, false);
  const seguro = jugar(false, false);
  expect(seguro).toBeGreaterThan(CARRERA.distanciaControl * 2);
  expect(conNitro).toBeGreaterThan(seguro * 1.05);
}, 90_000);
