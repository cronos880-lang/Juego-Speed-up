import { afterEach, expect, test, vi } from 'vitest';
import { cargar } from '../src/nucleo/memoria';

const con = (d: unknown) => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('localStorage', { getItem: () => (d === null ? null : JSON.stringify(d)) });
  return cargar();
};
afterEach(() => vi.unstubAllGlobals());

test('las opciones de la primera versión pasan a Media y conservan el récord', () => {
  expect(con({ record: 500, calidad: 'baja', efectos: false })).toEqual({ ruta: 'costa', marcas: { costa: { record: 500, mejorTiempo: 0 }, desierto: { record: 0, mejorTiempo: 0 }, urbe: { record: 0, mejorTiempo: 0 }, sierra: { record: 0, mejorTiempo: 0 } }, calidad: 'media', efectos: false, fresco: false, volumen: 0.7, modo: 'carrera', coche: 'f458', rivales: 5, motor: 'deportivo', nivel: 'dificil', mandos: {}, version: 2 });
});

test('se respeta la calidad elegida ahora', () => {
  expect(con({ record: 0, calidad: 'baja', efectos: true, version: 2 }).calidad).toBe('baja');
  expect(con({ record: 0, calidad: 'alta', efectos: true, version: 2 }).calidad).toBe('alta');
  expect(con(null).calidad).toBe('media');
});

test('modo, motor y mejor tiempo se recuerdan, y un valor raro no estorba', () => {
  expect(con({ version: 2, modo: 'tiempo', motor: 'moto', nivel: 'experto', mejorTiempo: 81.5, coche: 'p911', rivales: 3 })).toMatchObject({ coche: 'p911', rivales: 3, modo: 'tiempo', motor: 'moto', nivel: 'experto', marcas: { costa: { mejorTiempo: 81.5 }, desierto: { mejorTiempo: 0 } } });
  expect(con({ version: 2, modo: 'x', motor: 'toString', nivel: 'toString', mejorTiempo: 'a', coche: 'toString', rivales: 99 })).toMatchObject({ coche: 'f458', rivales: 5, modo: 'carrera', motor: 'deportivo', nivel: 'dificil', marcas: { costa: { record: 0, mejorTiempo: 0 } } });
});

test('si el motor guardado ya no existe, se usa el de siempre', () => {
  expect(con({ version: 2, motor: 'custom' }).motor).toBe('deportivo');
});

test('cada ruta guarda sus propias marcas', () => {
  const d = con({ version: 2, ruta: 'desierto', marcas: { costa: { record: 9, mejorTiempo: 100 }, desierto: { record: 'x', mejorTiempo: 90 } } });
  expect(d).toMatchObject({ marcas: { costa: { record: 9, mejorTiempo: 100 }, desierto: { record: 0, mejorTiempo: 90 } } });
  expect(con({ version: 2, ruta: 'toString', marcas: 3 })).toMatchObject({ ruta: 'costa', marcas: { costa: { record: 0, mejorTiempo: 0 } } });
});
