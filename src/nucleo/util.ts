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

/** Ruido suave en dos dimensiones, entre 0 y 1. `periodo` hace que se repita sin costura. */
export function crearRuido(semilla: number) {
  const azar = crearAzar(semilla);
  const tabla = Float32Array.from({ length: 4096 }, () => azar());
  const valor = (x: number, y: number) => tabla[(Math.imul(x, 73) + Math.imul(y, 1259)) & 4095]!;
  const punto = (x: number, y: number, periodo = 0) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const p = (n: number) => (periodo ? modulo(n, periodo) : n);
    const [a, b, c, d] = [p(xi), p(xi + 1), p(yi), p(yi + 1)];
    return mezclar(mezclar(valor(a, c), valor(b, c), u), mezclar(valor(a, d), valor(b, d), u), v);
  };
  const fractal = (x: number, y: number, octavas: number, periodo = 0) => {
    let suma = 0;
    let peso = 0.5;
    let total = 0;
    for (let i = 0; i < octavas; i++) {
      const f = 2 ** i;
      suma += punto(x * f, y * f, periodo * f) * peso;
      total += peso;
      peso *= 0.5;
    }
    return suma / total;
  };
  return { punto, fractal };
}
