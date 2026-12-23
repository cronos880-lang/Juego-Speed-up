import { expect, test } from 'vitest';
import { direccionNueva } from '../src/nucleo/version';

const BASE = 'https://ejemplo.test/juego/';
test('abre la versión publicada solo si es distinta', () => {
  expect(direccionNueva('aaa', 'aaa', BASE)).toBeNull();
  expect(direccionNueva('aaa', undefined, BASE)).toBeNull();
  expect(direccionNueva('aaa', 'bbb', `${BASE}?webgl`)).toMatch(/\?webgl=?&v=bbb$/);
  expect(direccionNueva('bbb', 'ccc', `${BASE}?v=bbb`)).toBe(`${BASE}?v=ccc`);
});
test('no entra en un bucle de recargas', () => {
  expect(direccionNueva('aaa', 'bbb', `${BASE}?v=bbb`)).toBeNull();
});
