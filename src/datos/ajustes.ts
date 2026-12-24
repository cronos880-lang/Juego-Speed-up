/** Valores ajustables del juego. Distancias en metros, tiempos en segundos. */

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

/** Cuánto se notan las cuestas: en la velocidad punta y en el empuje del peso. */
export const CUESTA = { punta: 0.8, peso: 0.7 } as const;

/**
 * Parte de la curva que nota el coche: el resto lo pone el peralte. Las amplias se toman a velocidad
 * punta; en las cerradas (radio menor de unos 110 m) casi no hay ayuda y hay que frenar.
 */
export const PERALTE = { amplia: 0.45, cerrada: 0.85, desde: 1 / 200, hasta: 1 / 110 } as const;

/** Entrar pasado en una curva: el coche se cruza, frota las ruedas y se abre. */
export const PATINAZO = {
  /** Exceso de velocidad lateral con el que empieza, y lo que falta para que sea completo. */
  margen: 0.06, recorrido: 0.35,
  angulo: 0.36, freno: 14, entrada: 7, salida: 3,
} as const;

export const COCHE = {
  masa: 1350,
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
  /** Aceleración lateral que limita el giro. Al correr, el aire aprieta el coche contra el suelo y agarra más. */
  agarreGiro: 15,
  agarreAlto: 22,
  /** Velocidades entre las que pasa de uno a otro: las curvas cerradas quedan por debajo y siguen pidiendo freno. */
  carga: [38, 72],
  giroMaximo: 1.5,
  /** Velocidad lateral máxima, normal y derrapando. */
  lateralMaxima: 13,
  lateralAlta: 17,
  lateralDerrape: 19,
  velocidadMinimaDerrape: 13,
  /** Aceleración máxima que transmiten los neumáticos, y con la que corrigen el ángulo. */
  fuerzaNeumatico: 60,
  fuerzaGiro: 45,
} as const;

export const DERRAPE = {
  /** Ángulo con el volante recto y lo que añade o quita girar. */
  anguloConMano: [0.36, 0.26],
  anguloSinMano: [0.2, 0.26],
  entrada: 5.5,
  salida: 4.2,
  frenoConMano: 5.5,
  frenoSinMano: 2.5,
  /** Frenar girando descarga la zaga y la suelta. En recta hay que girar del todo y más rato que en una curva. */
  anguloFrenando: [0.14, 0.3],
  esperaCurva: 0.09, esperaRecta: 0.3,
  velocidadFrenando: 17,
  /** Parte de la frenada que queda con el coche cruzado. */
  frenadaCruzado: 0.75,
  /** Frenando, las ruedas de delante muerden: cuánto más gira y con qué rapidez le sigue el coche. Al dar gas queda una parte. */
  agarre: [1.6, 2.15], seguimiento: [3.5, 10], mordidaConGas: 0.55,
  /**
   * Pasado de velocidad en una curva, girar suelta la zaga a partir de este patinazo. A fondo, el motor no empuja y las
   * ruedas de delante apenas muerden: de aquí a aquí, según lo pasado que va.
   */
  sueltaPasado: 0.12, mordidaPasado: [0.1, 0.2], empujePasado: 0,
  /**
   * Lo que frenan entonces las ruedas de lado (m/s²), y lo que añaden si ya se pisa el freno: nunca es mucho más que
   * frenar a fondo. Llega entero con este exceso y este ángulo.
   */
  rocePasado: 22, roceFrenando: 7, excesoCompleto: 0.25, anguloCompleto: 0.32,
  /** Lo más que puede perder el coche en un derrape así, sumando arcén o tierra (m/s²). */
  frenadaTotal: 28,
  /** Cuánto muerden de más las ruedas de delante cuanto más pasado, en partes de su agarre. */
  agarrePasado: 1,
  /** Cuánto se cruza justo en el límite y muy pasado: así se endereza solo al ir perdiendo velocidad. */
  cruce: [0.5, 1.15], excesoCruce: 0.7,
  /** Segundos de contravolante para pasar el derrape al otro lado. */
  tiempoCambioLado: 0.3,
} as const;

/** Muelle y amortiguador van divididos por la masa del coche. */
export const SUSPENSION = {
  ruedas: [[-0.885, -1.38], [0.885, -1.38], [-0.89, 1.36], [0.89, 1.36]],
  muelle: 45,
  amortiguador: 3.4,
  caida: 0.11,
  tope: 0.09,
  /** Altura del centro de gravedad y cuánto se notan las inercias. */
  centro: 0.42,
  cabeceo: 1.5,
  balanceo: 1.15,
} as const;

export const MOTOR = {
  ralenti: 900,
  corte: 7800,
  /** Velocidad de cada marcha al corte, en m/s. La sexta llega hasta la velocidad con nitro. */
  topes: [15, 25, 36, 48, 61, 91],
  tiempoCambio: 0.16,
  fuerzaAlCambiar: 0.25,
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
  duracionChoque: 1.9,
  /** Velocidad del tiempo durante la escena del choque. */
  camaraLenta: 0.45,
  inmunidad: 2.2,
  velocidadReaparicion: 28,
} as const;

/** Carrera hasta la meta contra uno o varios rivales. */
export const DUELO = {
  meta: 6000,
  /** Segundos para llegar después de que gane otro. */
  margenFinal: 30,
  /** Últimos metros, en los que el rival ya no se reserva. */
  sprint: 1200,
  /** Metros entre filas de la parrilla de salida. */
  fila: 10,
} as const;

/** Cómo corre el rival en cada dificultad. */
export interface Nivel {
  nombre: string;
  /** Parte de la velocidad máxima: igualado, escapado y descolgado. */
  ritmo: number;
  ritmoEscapado: number;
  ritmoDescolgado: number;
  nitroPorSegundo: number;
  /** Cada cuánto se despista y durante cuánto tiempo, en segundos. */
  entreDespistes: readonly [number, number];
  despiste: readonly [number, number];
  /** De 0 a 1: ganas de embestir y de cerrar el paso. */
  agresividad: number;
  /** Cuánto apura las curvas: 1 es lo prudente. */
  curvas: number;
}
export const NIVELES = {
  normal: { nombre: 'Normal', ritmo: 1, ritmoEscapado: 0.78, ritmoDescolgado: 1.1, nitroPorSegundo: 0.06, entreDespistes: [9, 20], despiste: [0.6, 1.4], agresividad: 0.45, curvas: 0.95 },
  dificil: { nombre: 'Difícil', ritmo: 1.05, ritmoEscapado: 0.83, ritmoDescolgado: 1.2, nitroPorSegundo: 0.08, entreDespistes: [12, 26], despiste: [0.5, 1.1], agresividad: 0.8, curvas: 1 },
  experto: { nombre: 'Experto', ritmo: 1.09, ritmoEscapado: 0.88, ritmoDescolgado: 1.25, nitroPorSegundo: 0.1, entreDespistes: [18, 36], despiste: [0.4, 0.8], agresividad: 1, curvas: 1.02 },
} as const satisfies Record<string, Nivel>;
export type NombreNivel = keyof typeof NIVELES;

/** Tiempo extra al pasar el control número n (1, 2, 3…): cada vez un poco menos. */
export function tiempoPorControl(n: number): number {
  return Math.max(12, 25 - 0.9 * (n - 1));
}
