import { describe, expect, it } from 'vitest';
import { Tirones } from '../src/nucleo/tirones';

describe('registro de tirones', () => {
  it('calla si todo va bien y dice dónde y por qué si no', () => {
    const t = new Tirones();
    for (let s = 0; s < 500; s++) t.apuntar(s, 16.7, 9, false);
    expect(t.resumen).toBe('');
    t.apuntar(2150, 180, 9, false);
    t.apuntar(2160, 420, 12, false);
    t.apuntar(3000, 90, 80, false);
    t.apuntar(4000, 70, 10, true);
    expect(t.resumen).toBe('Tirones: 3 · km 2,15: 420 ms ×2 (tarjeta, 12) · km 3,00: 90 ms (cálculo, 80) · km 4,00: 70 ms (nitidez, 10)');
    t.reiniciar();
    expect(t.resumen).toBe('');
  });
});
