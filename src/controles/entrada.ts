/**
 * Lo que recibe el coche, venga de teclado, mando o volante.
 * Los tres primeros valores son graduales: así el volante no obliga a cambiar el coche.
 */
export interface Entrada {
  /** -1 izquierda, 1 derecha. */
  giro: number;
  gas: number;
  freno: number;
  nitro: boolean;
  frenoMano: boolean;
}

export const ENTRADA_NULA: Readonly<Entrada> = {
  giro: 0, gas: 0, freno: 0, nitro: false, frenoMano: false,
};
