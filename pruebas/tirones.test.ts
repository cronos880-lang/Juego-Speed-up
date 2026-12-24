import { describe, expect, it } from 'vitest';
import { Tirones } from '../src/nucleo/tirones';

describe('registro de tirones', () => {
  it('calla si todo va bien y dice dónde y por qué si no', () => {
    const t = new Tirones(() => 0.25);
    for (let s = 0; s < 500; s++) t.apuntar(s, 16.7, 9, 1, 6, false);
    expect(t.resumen).toBe('');
    t.apuntar(2150, 180, 9, 1, 6, false);
    t.apuntar(2160, 420, 12, 2, 8, false);
    t.apuntar(3000, 90, 80, 5, 70, false);
    t.apuntar(4000, 70, 10, 1, 7, true);
    expect(t.resumen).toBe('Tirones: 3 · km 2,15: 420 ms ×2 (tarjeta, cálculo 12, física 2, dibujo 8, procesador al 25 %)'
      + ' · km 3,00: 90 ms (cálculo 80, física 5, dibujo 70, procesador al 25 %) · km 4,00: 70 ms (nitidez, cálculo 10, física 1, dibujo 7, procesador al 25 %)');
    t.reiniciar();
    expect(t.resumen).toBe('');
  });
});
