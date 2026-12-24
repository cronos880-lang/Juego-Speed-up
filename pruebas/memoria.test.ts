import { afterEach, expect, test, vi } from 'vitest';
import { cargar } from '../src/nucleo/memoria';

const con = (d: unknown) => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('localStorage', { getItem: () => (d === null ? null : JSON.stringify(d)) });
  return cargar();
};
afterEach(() => vi.unstubAllGlobals());

test('las opciones de la primera versión pasan a Media y conservan el récord', () => {
  expect(con({ record: 500, calidad: 'baja', efectos: false })).toEqual({ record: 500, calidad: 'media', efectos: false, fresco: false, volumen: 0.7, modo: 'carrera', coche: 'f458', rivales: 5, motor: 'deportivo', nivel: 'dificil', mejorTiempo: 0, mandos: {}, version: 2 });
});

test('se respeta la calidad elegida ahora', () => {
  expect(con({ record: 0, calidad: 'baja', efectos: true, version: 2 }).calidad).toBe('baja');
  expect(con({ record: 0, calidad: 'alta', efectos: true, version: 2 }).calidad).toBe('alta');
  expect(con(null).calidad).toBe('media');
});

test('modo, motor y mejor tiempo se recuerdan, y un valor raro no estorba', () => {
  expect(con({ version: 2, modo: 'tiempo', motor: 'moto', nivel: 'experto', mejorTiempo: 81.5, coche: 'p911', rivales: 3 })).toMatchObject({ coche: 'p911', rivales: 3, modo: 'tiempo', motor: 'moto', nivel: 'experto', mejorTiempo: 81.5 });
  expect(con({ version: 2, modo: 'x', motor: 'toString', nivel: 'toString', mejorTiempo: 'a', coche: 'toString', rivales: 99 })).toMatchObject({ coche: 'f458', rivales: 5, modo: 'carrera', motor: 'deportivo', nivel: 'dificil', mejorTiempo: 0 });
});

test('si el motor guardado ya no existe, se usa el de siempre', () => {
  expect(con({ version: 2, motor: 'custom' }).motor).toBe('deportivo');
});
