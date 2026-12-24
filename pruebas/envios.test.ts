import { describe, expect, it } from 'vitest';
import { juntarEnvios } from '../src/nucleo/envios';

describe('envíos a la tarjeta gráfica', () => {
  it('junta los datos sueltos de un objeto sin dejarse ninguno', () => {
    const hechos: { start: number; count: number }[][] = [];
    const motor = { updateBinding: (e: { updateRanges: { start: number; count: number }[] }) => { hechos.push(e.updateRanges.map((r) => ({ ...r }))); } };
    juntarEnvios(motor as never);
    const propio = { start: 32, count: 4 };
    motor.updateBinding({ isUniformsGroup: true, updateRanges: [propio, { start: 0, count: 16 }, { start: 20, count: 9 }] } as never);
    motor.updateBinding({ isUniformsGroup: true, updateRanges: [] } as never);
    expect(hechos).toEqual([[{ start: 0, count: 36 }], []]);
    // Three reutiliza esos objetos: no se pueden tocar.
    expect(propio).toEqual({ start: 32, count: 4 });
  });
});
