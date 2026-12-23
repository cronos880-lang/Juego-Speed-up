import { COSTA } from '../trazado/trazado';
import { limitar, modulo } from '../nucleo/util';

export type Zona = 'costa' | 'ciudad' | 'bosque';
/** Cuánto hay de cada ambiente en un punto de la carretera. Suman 1. */
export type Pesos = Readonly<Record<Zona, number>>;

/**
 * Cambios de ambiente: dónde empieza y acaba cada uno. Los dos primeros ocurren dentro de un túnel,
 * donde no se ven; el último, a cielo abierto, es más largo: el bosque se va aclarando hasta el mar.
 */
const CAMBIOS: readonly [inicio: number, fin: number, zona: Zona][] = [
  [2090, 2190, 'ciudad'],
  [3715, 3815, 'bosque'],
  [5300, 5640, 'costa'],
];

const suave = (t: number) => t * t * (3 - 2 * t);

export function pesos(s: number): Pesos {
  const m = modulo(s, COSTA.largo);
  let [antes, ahora, t]: [Zona, Zona, number] = ['costa', 'costa', 1];
  for (const [inicio, fin, zona] of CAMBIOS) {
    if (m <= inicio) break;
    [antes, ahora, t] = [ahora, zona, suave(limitar((m - inicio) / (fin - inicio), 0, 1))];
  }
  const p = { costa: 0, ciudad: 0, bosque: 0 };
  p[antes] += 1 - t;
  p[ahora] += t;
  return p;
}

/** Lo que hay entre las bocas de un túnel lo tapa la montaña. */
export const enTunel = (s: number, margen = 12) => {
  const m = modulo(s, COSTA.largo);
  return COSTA.tuneles.some(([a, b]) => m > a - margen && m < b + margen);
};
