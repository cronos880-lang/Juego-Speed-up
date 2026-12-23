import { afterEach, expect, test, vi } from 'vitest';
import { cargar } from '../src/nucleo/memoria';

const con = (d: unknown) => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('localStorage', { getItem: () => (d === null ? null : JSON.stringify(d)) });
  return cargar();
};
afterEach(() => vi.unstubAllGlobals());

test('las opciones de la primera versión pasan a Media y conservan el récord', () => {
  expect(con({ record: 500, calidad: 'baja', efectos: false })).toEqual({ record: 500, calidad: 'media', efectos: false, volumen: 0.7, version: 2 });
});

test('se respeta la calidad elegida ahora', () => {
  expect(con({ record: 0, calidad: 'baja', efectos: true, version: 2 }).calidad).toBe('baja');
  expect(con({ record: 0, calidad: 'alta', efectos: true, version: 2 }).calidad).toBe('alta');
  expect(con(null).calidad).toBe('media');
});
