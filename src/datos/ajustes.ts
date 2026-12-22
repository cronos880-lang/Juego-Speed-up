/** Valores ajustables de la fase 1. Distancias en metros, tiempos en segundos. */

export const PASO_FISICA = 1 / 120;

export const CARRETERA = {
  anchoCarril: 3.6,
  /** Centros de carril. Positivo: nuestro sentido. Negativo: sentido contrario. */
  carrilesPropios: [1.8, 5.4],
  carrilesContrarios: [-1.8, -5.4],
  /** A partir de aquí se pisa el arcén: sirve para salvar un apuro, no para correr. */
  arcen: 7.3,
  /** Borde del asfalto, arcén incluido. */
  bordeAsfalto: 9,
  /** Cara interior del quitamiedos. */
  valla: 12.2,
} as const;

export const COCHE = {
  semiLargo: 2.2,
  semiAncho: 0.95,
  velocidadMaxima: 250 / 3.6,
  velocidadNitro: 320 / 3.6,
  velocidadArcen: 140 / 3.6,
  velocidadTierra: 100 / 3.6,
  marchaAtras: 10,
  aceleracion: 15,
  aceleracionNitro: 22,
  frenada: 24,
  rozamiento: 1.6,
  /** Aceleración lateral que limita el giro al ganar velocidad. */
  agarreGiro: 15,
  giroMaximo: 1.5,
  /** Velocidad lateral máxima, normal y derrapando. */
  lateralMaxima: 13,
  lateralDerrape: 19,
  anguloDerrape: 0.6,
  velocidadMinimaDerrape: 15,
} as const;

export const NITRO = {
  inicial: 0.5,
  duracion: 3.6,
  porRoce: 0.14,
  porRoceContrario: 0.2,
  derrapePorSegundo: 0.16,
  contrarioPorSegundo: 0.07,
  rebufoPorSegundo: 0.12,
} as const;

export const TRAFICO = {
  alcance: 520,
  detras: 90,
  /** Hueco mínimo entre coches del mismo sentido, estén en el carril que estén. */
  huecoMinimo: 30,
  zonaLibreSalida: 130,
} as const;

export const CARRERA = {
  tiempoInicial: 40,
  distanciaControl: 1200,
  reintentos: 5,
  /** Segundos que se ganan al pasar rozando un coche. */
  tiempoPorRoce: 0.3,
  tiempoPorRoceContrario: 0.6,
  cuentaAtras: 3,
  duracionChoque: 1.7,
  inmunidad: 2.2,
  velocidadReaparicion: 28,
} as const;

/** Tiempo extra al pasar el control número n (1, 2, 3…): cada vez un poco menos. */
export function tiempoPorControl(n: number): number {
  return Math.max(12, 25 - 0.9 * (n - 1));
}
