import { limitar, modulo } from '../nucleo/util';
import { RUTA, VIA, type Zona } from '../trazado/rutas';

export type { Zona };
/** Cuánto hay de cada ambiente en un punto de la carretera. Suman 1. */
export type Pesos = Readonly<Record<Zona, number>>;

const suave = (t: number) => t * t * (3 - 2 * t);

export function pesos(s: number): Pesos {
  const m = modulo(s, VIA.largo);
  let [antes, ahora, t]: [Zona, Zona, number] = [RUTA.inicial, RUTA.inicial, 1];
  for (const [inicio, fin, zona] of RUTA.cambios) {
    if (m <= inicio) break;
    [antes, ahora, t] = [ahora, zona, suave(limitar((m - inicio) / (fin - inicio), 0, 1))];
  }
  const p = { costa: 0, ciudad: 0, bosque: 0, desierto: 0, nieve: 0, centro: 0, puerto: 0, pinar: 0, alta: 0 };
  p[antes] += 1 - t;
  p[ahora] += t;
  return p;
}

/** El ambiente que manda en un punto. */
export const zonaEn = (s: number): Zona => {
  const p = pesos(s);
  return (Object.keys(p) as Zona[]).reduce((a, b) => (p[b] > p[a] ? b : a));
};

/** Lo que hay entre las bocas de un túnel lo tapa la montaña. */
export const enTunel = (s: number, margen = 12) => {
  const m = modulo(s, VIA.largo);
  return VIA.tuneles.some(([a, b]) => m > a - margen && m < b + margen);
};
