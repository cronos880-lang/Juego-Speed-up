export const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const mezclar = (a: number, b: number, t: number) => a + (b - a) * t;
/** Acerca un valor a su objetivo de forma suave, sin depender de las imágenes por segundo. */
export const suavizar = (a: number, b: number, ritmo: number, dt: number) =>
  b + (a - b) * Math.exp(-ritmo * dt);
export const acercar = (a: number, b: number, maximo: number) =>
  a < b ? Math.min(b, a + maximo) : Math.max(b, a - maximo);
/** Resto siempre positivo. */
export const modulo = (a: number, n: number) => ((a % n) + n) % n;

/** Generador pseudoaleatorio con semilla: permite repetir una partida en las pruebas. */
export function crearAzar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
