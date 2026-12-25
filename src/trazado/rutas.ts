import { COSTA, Trazado } from './trazado';

export type Zona = 'costa' | 'ciudad' | 'bosque' | 'desierto' | 'nieve' | 'centro' | 'puerto';

export interface Ruta {
  nombre: string;
  /** Qué se ve en ella, para el menú. */
  paisaje: string;
  trazado: Trazado;
  /** Ambiente con el que empieza la vuelta, y con el que acaba. */
  inicial: Zona;
  /** Dónde empieza y acaba cada cambio de ambiente. */
  cambios: readonly (readonly [inicio: number, fin: number, zona: Zona])[];
  /** Dónde está el sol: grados a la izquierda del frente y de altura. */
  sol: { giro: number; altura: number };
  /** De dónde viene la luz, si no es de la izquierda y algo más arriba que el sol. */
  luz?: { giro: number; altura: number };
  /** Lugares de la prueba de rendimiento. */
  sitios: readonly (readonly [nombre: string, s: number])[];
}

/**
 * Desierto y puerto nevado: 7,2 km. Llanura con curvas amplias, un cañón revirado y, tras el túnel, un puerto de montaña.
 * El segundo túnel devuelve al desierto. La vuelta acaba con el mismo rumbo y altura con los que empezó: el cielo no salta.
 */
const DESIERTO = new Trazado([
  [450, 0, 0], [380, 30, 4], [260, 0, 6], [420, -38, -6], [200, 0, 0], [340, 26, 8],
  [120, 0, 0], [150, -70, 6], [60, 0, 2], [130, 62, 5], [120, -58, 5], [80, 0, 2], [160, 66, 6], [100, -28, 3], [110, 0, 3],
  [220, 0, 6], [300, 24, 10], [160, 0, 6],
  [170, -78, 8], [70, 0, 3], [150, 72, 8], [60, 0, 2], [140, -64, 6], [130, 70, 5], [100, 0, 2], [170, -80, 6], [80, 0, 0],
  [320, 38, -6], [200, 0, -6], [340, -30, -12], [440, 0, -16], [270, 30, -14], [400, 28, -26], [400, 0, -26],
], [[3200, 3560], [6450, 6800]], [[2110, 3140], [3700, 4900]]);

/**
 * Ciudad de día y puerto: 7,26 km. Avenidas entre edificios, un túnel a los muelles, un puente colgado sobre la bahía y
 * otro túnel de vuelta al centro. El largo es múltiplo de 60 m: las manzanas y las farolas casan al volver a empezar.
 */
const URBE = new Trazado([
  [420, 0, 0], [300, 30, 3], [240, 0, 2], [140, -62, 0], [90, 0, 0], [140, 58, 0], [360, 0, -3], [320, -34, -4], [240, 0, -2],
  [300, 12, 0], [300, 0, 0], [160, 60, 0], [70, 0, 0], [170, -74, 0], [240, 0, 0], [300, -20, 0], [180, 0, 0],
  [300, 26, 2], [260, 0, 9], [340, -14, 5], [300, 0, -8], [260, 18, -4],
  [400, 0, -2], [600, 0, 1], [300, -28, 2], [300, 28, -1], [230, 0, 0],
], [[2300, 2630], [5480, 5810]], [[900, 1390], [2820, 3300]]);

export const RUTAS = {
  costa: {
    nombre: 'Costa', paisaje: 'Mar, ciudad y bosque', trazado: COSTA, inicial: 'costa',
    // Los dos primeros cambios ocurren dentro de un túnel, donde no se ven; el último, a cielo abierto, es más largo.
    cambios: [[2090, 2190, 'ciudad'], [3715, 3815, 'bosque'], [5300, 5640, 'costa']],
    sol: { giro: 9, altura: 5.5 }, sitios: [['Costa', 1000], ['Ciudad', 2640], ['Bosque', 4400]],
  },
  desierto: {
    nombre: 'Desierto y nieve', paisaje: 'Cañón y puerto nevado', trazado: DESIERTO, inicial: 'desierto',
    cambios: [[3330, 3430, 'nieve'], [6580, 6680, 'desierto']],
    sol: { giro: 9, altura: 40 }, sitios: [['Desierto', 1000], ['Cañón', 2500], ['Nieve', 4400]],
  },
  urbe: {
    nombre: 'Ciudad y puerto', paisaje: 'Avenidas, muelles y un gran puente', trazado: URBE, inicial: 'centro',
    cambios: [[2420, 2520, 'puerto'], [5595, 5695, 'centro']],
    // El sol queda atrás, a la izquierda: lo que se tiene delante está iluminado.
    sol: { giro: 140, altura: 48 }, luz: { giro: 140, altura: 56 }, sitios: [['Avenida', 600], ['Muelles', 3400], ['Puente', 4600]],
  },
} as const satisfies Record<string, Ruta>;
export type NombreRuta = keyof typeof RUTAS;
export const esRuta = (x: unknown): x is NombreRuta => typeof x === 'string' && Object.hasOwn(RUTAS, x);

/** Dónde guarda el navegador las opciones: ver `memoria.ts`. */
export const CLAVE = 'speed-up';

/**
 * La ruta se decide al abrir la página y no cambia hasta que se recarga. Así solo se cargan sus fotografías y sus
 * modelos: las de todas a la vez no cabrían en la memoria de una tarjeta modesta.
 */
function elegida(): NombreRuta {
  // Si el navegador no deja guardar, el menú la pone en la dirección.
  const pedida = new URLSearchParams(globalThis.location?.search).get('ruta');
  if (esRuta(pedida)) return pedida;
  try {
    const { ruta } = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as { ruta?: unknown };
    return esRuta(ruta) ? ruta : 'costa';
  } catch { return 'costa'; }
}
export const NOMBRE_RUTA = elegida();
export const RUTA: Ruta = RUTAS[NOMBRE_RUTA];
/** La carretera por la que se corre ahora. */
export const VIA = RUTA.trazado;
/** Ambientes de esta ruta, sin repetir. */
export const ZONAS: readonly Zona[] = [...new Set([RUTA.inicial, ...RUTA.cambios.map((c) => c[2])])];
/** Si esta ruta pasa por ese ambiente. */
export const hay = (z: Zona) => ZONAS.includes(z);
