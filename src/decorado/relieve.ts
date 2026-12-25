import { crearRuido, limitar, modulo } from '../nucleo/util';
import { VIA } from '../trazado/rutas';

export const suave = (t: number) => { const u = limitar(t, 0, 1); return u * u * (3 - 2 * u); };

const relieve = crearRuido(21);
/** Ruido que da la vuelta entera sin costura: `metros` es el tamaño de sus bultos. */
export const bultos = (x: number, s: number, metros: number, octavas: number, sal = 0) => {
  const n = Math.round(VIA.largo / metros);
  return relieve.fractal(x / metros + n + sal, (s / VIA.largo) * n, octavas, n);
};

/** De 0 a 1: junto a las bocas de los túneles el terreno se allana hasta casar con la montaña. */
export function abierto(s: number): number {
  const m = modulo(s, VIA.largo);
  let n = 1;
  for (const [a, b] of VIA.tuneles) n = Math.min(n, suave((Math.max(a - m, m - b) - 4) / 60));
  return n;
}

/** El cañón: dónde se abre y dónde lo cierra la montaña del túnel. */
const CANON = [1960, 2090, 3215, 3290] as const;
/** De 0 a 1: cuánto se está en el cañón, dentro de la vuelta. */
export function canon(s: number): number {
  const m = modulo(s, VIA.largo);
  return suave((m - CANON[0]) / (CANON[1] - CANON[0])) * (1 - suave((m - CANON[2]) / (CANON[3] - CANON[2])));
}
/** Metros del eje al pie de la pared del cañón. */
export const pieCanon = (x: number, s: number) => 19 + 7 * suave((bultos(x > 0 ? 0 : 60, s, 58, 2, 12) - 0.42) * 4);

/** Pared del cañón: derrubios al pie, un cortado, un rellano y otro cortado más atrás. */
function paredCanon(x: number, s: number): number {
  const l = Math.abs(x);
  const lado = x > 0 ? 0 : 60;
  const d = l - pieCanon(x, s) + (bultos(lado, s, 9, 2, 3) - 0.5) * 2.4;
  // Cada lado tiene su altura: a ratos uno se abre y deja ver las mesetas.
  const alto = 0.34 + 0.9 * suave((bultos(lado, s, 150, 2, 9) - 0.3) * 2.6);
  const derrubio = 2.6 * suave((d + 4.5) / 6);
  // Por detrás vuelve a bajar: en las curvas se ve el otro lado de la pared, y no puede acabar en el aire.
  const espalda = suave((l - 52) / 95);
  const y = derrubio + alto * (17 * suave(d / 3.6) + 15 * suave((d - 8 - 5 * bultos(lado, s, 33, 2, 1)) / 4.5) + (bultos(x, s, 30, 3) - 0.4) * Math.min(Math.max(d, 0) * 0.35, 8));
  return y * (1 - espalda) - 8 * espalda;
}

export function alturaDesierto(x: number, s: number): number {
  const c = canon(s);
  if (c >= 1) return -0.12 + paredCanon(x, s);
  return llanura(x, s) * (1 - c) + (c ? c * (-0.12 + paredCanon(x, s)) : 0);
}

/** Dentro de un túnel el terreno se hunde bajo la montaña: si no, por encima de ella asomaría el ambiente del otro lado. */
export function hundido(x: number, s: number): number {
  const m = modulo(s, VIA.largo);
  let n = 0;
  for (const [a, b] of VIA.tuneles) n = Math.max(n, suave((Math.min(m - a, b - m) - 25) / 50));
  return n * suave((Math.abs(x) - 16) / 8);
}

/** Llanura: lomas bajas que se alzan poco a poco lejos de la carretera, y alguna duna. */
function llanura(x: number, s: number): number {
  const d = Math.max(0, Math.abs(x) - 15);
  const libre = abierto(s);
  const loma = (bultos(x, s, 90, 3) - 0.42) * Math.min(d * 0.16, 13);
  const duna = Math.max(0, bultos(x, s, 34, 2, 4) - 0.52) * 9 * suave(d / 14);
  // La montaña del túnel nace de la llanura, no de un escalón.
  return -0.12 + Math.max(loma + duna, -d * 0.05) * libre + d * 0.1 * (1 - libre);
}

/** Puerto nevado: a la derecha sube la montaña y a la izquierda cae a un valle, con la sierra al fondo. */
export function alturaNieve(x: number, s: number): number {
  const d = Math.max(0, Math.abs(x) - 15);
  const libre = abierto(s);
  const onda = (bultos(x, s, 62, 3, 6) - 0.5) * Math.min(d * 0.42, 17);
  const fina = (bultos(x, s, 12, 2, 2) - 0.5) * Math.min(d * 0.2, 1.8);
  // Lo que aparta la máquina quitanieves queda amontonado junto al quitamiedos.
  const l = Math.abs(x);
  const monton = Math.max(0, 1 - Math.abs(l - 16.4) / 2.6) * (0.3 + bultos(x > 0 ? 0 : 40, s, 14, 2, 8) * 1.1) * libre;
  const y = x > 0
    ? Math.min(d * 0.42, 30 + d * 0.16) - 80 * suave((d - 150) / 80)
    : -9 * suave((d - 3) / 45) + 11 * suave((d - 70) / 120);
  return -0.12 + (y + onda + fina) * (0.25 + 0.75 * libre) + monton;
}

/** El puente de la bahía: dónde deja el muelle y dónde llega al cabo del otro lado. */
export const PUENTE = [4230, 4270, 5215, 5260] as const;
/** De 0 a 1: cuánto se está sobre el puente. */
export function puente(s: number): number {
  const m = modulo(s, VIA.largo);
  return suave((m - PUENTE[0]) / (PUENTE[1] - PUENTE[0])) * (1 - suave((m - PUENTE[2]) / (PUENTE[3] - PUENTE[2])));
}
/** De 0 a 1: terreno sin construir. Son la falda de cada montaña y el cabo en el que acaba el puente. */
export const agreste = (s: number) => Math.max(1 - abierto(s), modulo(s, VIA.largo) > PUENTE[2] ? 1 : 0);
/** Metros del eje al borde del muelle. */
export const MUELLE = 24;

/** Puerto: explanada con el muelle a la izquierda, agua bajo el puente y, al otro lado, un cabo de monte bajo. */
export function alturaPuerto(x: number, s: number): number {
  const l = Math.abs(x);
  const d = Math.max(0, l - 15);
  const libre = abierto(s);
  const m = modulo(s, VIA.largo);
  const monte = (bultos(x, s, 34, 3, 4) - 0.42) * Math.min(d * 0.4, 13);
  const cabo = x > 0 ? d * 0.16 + monte - 60 * suave((d - 90) / 90) : -26 * suave((d - 3 - 6 * bultos(0, s, 30, 2, 8)) / 30);
  const llano = m > PUENTE[2] ? cabo : x < -MUELLE ? -FONDO : 0;
  const y = llano * libre + (d * 0.13 + monte * 0.4) * (1 - libre);
  const q = puente(s);
  return -0.12 + y * (1 - q) - (l > 12.4 ? FONDO * q : 0);
}
const FONDO = 24;

/** De 0 a 1: lo cerrado que es el bosque nevado a cada lado. Entre bosque y bosque quedan laderas de nieve limpia. */
export const espesura = (x: number, s: number) => suave((bultos(x > 0 ? 0 : 90, s, 230, 2, 14) - 0.4) * 7);
