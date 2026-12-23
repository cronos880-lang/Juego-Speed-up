import { crearAzar, limitar, mezclar } from '../nucleo/util';

/**
 * Síntesis de todos los sonidos del juego: funciones puras, sin Web Audio y sin archivos.
 * Los bucles se tratan como anillos: cada filtro empieza con una vuelta previa sobre el final
 * del propio bucle, así el último instante enlaza con el primero sin costura.
 */

/** Frecuencia propia de los sonidos; el navegador la adapta a la de la tarjeta. */
export const MUESTREO = 48000;
export const RPM_MIN = 900;
export const RPM_MAX = 7800;
/** Regímenes grabados: más juntos arriba, donde el oído distingue mejor el cambio de timbre. */
export const REGIMENES = [900, 1400, 2100, 3000, 4000, 5200, 6500, 7800] as const;
export const CILINDROS = 8;

const VUELTA_PREVIA = Math.round(MUESTREO * 0.12);
const DOS_PI = Math.PI * 2;

export interface BucleMotor { datos: Float32Array; rpm: number; ciclos: number }

/** Trabajo que se puede repartir en varios ratos cortos. */
type PorPartes<T> = Generator<void, T, void>;

/** Hace de un tirón un trabajo por partes. */
export function terminar<T>(trabajo: PorPartes<T>): T {
  for (;;) {
    const paso = trabajo.next();
    if (paso.done) return paso.value;
  }
}

// ---------------------------------------------------------------- Herramientas

export function medirRms(x: Float32Array) {
  let suma = 0;
  for (let i = 0; i < x.length; i++) suma += x[i]! * x[i]!;
  return Math.sqrt(suma / x.length);
}

export function medirPico(x: Float32Array) {
  let max = 0;
  let min = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    if (v > max) max = v;
    else if (v < min) min = v;
  }
  return Math.max(max, -min);
}

function quitarContinua(x: Float32Array) {
  let suma = 0;
  for (let i = 0; i < x.length; i++) suma += x[i]!;
  const media = suma / x.length;
  for (let i = 0; i < x.length; i++) x[i]! -= media;
  return x;
}

function escalar(x: Float32Array, k: number) {
  for (let i = 0; i < x.length; i++) x[i]! *= k;
  return x;
}

/** Deja el sonido con el nivel pedido sin que el pico pase de 0,95. */
function nivelar(x: Float32Array, rms: number) {
  quitarContinua(x);
  return escalar(x, Math.min(rms / (medirRms(x) || 1), 0.95 / (medirPico(x) || 1)));
}
const nivelarPico = (x: Float32Array, pico: number) => escalar(x, pico / (medirPico(x) || 1));

function sumar(x: Float32Array, y: Float32Array, k = 1) {
  for (let i = 0; i < x.length; i++) x[i]! += y[i]! * k;
  return x;
}

/** Ruido blanco entre -1 y 1 (generador rápido con semilla). */
function ruidoBlanco(n: number, semilla: number) {
  const x = new Float32Array(n);
  let a = (semilla * 2654435761) | 1;
  for (let i = 0; i < n; i++) {
    a ^= a << 13;
    a ^= a >>> 17;
    a ^= a << 5;
    x[i] = a / 2147483648;
  }
  return x;
}

type Bicuad = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

function bicuad(tipo: 'bajo' | 'alto' | 'banda' | 'pico', frecuencia: number, q = 0.707, db = 0): Bicuad {
  const w = DOS_PI * Math.min(frecuencia / MUESTREO, 0.49);
  const c = Math.cos(w);
  const alfa = Math.sin(w) / (2 * q);
  const g = 10 ** (db / 40);
  const a0 = tipo === 'pico' ? 1 + alfa / g : 1 + alfa;
  const a2 = tipo === 'pico' ? 1 - alfa / g : 1 - alfa;
  const b = tipo === 'bajo' ? [(1 - c) / 2, 1 - c, (1 - c) / 2]
    : tipo === 'alto' ? [(1 + c) / 2, -1 - c, (1 + c) / 2]
      : tipo === 'banda' ? [alfa, 0, -alfa]
        : [1 + alfa * g, -2 * c, 1 - alfa * g];
  return [b[0]! / a0, b[1]! / a0, b[2]! / a0, (-2 * c) / a0, a2 / a0];
}

/** Filtra en el sitio. Con `anillo` el sonido se trata como un bucle sin principio. */
function filtrar(x: Float32Array, [b0, b1, b2, a1, a2]: Bicuad, anillo = true) {
  const n = x.length;
  let z1 = 0;
  let z2 = 0;
  for (let i = anillo ? Math.max(n - VUELTA_PREVIA, 0) : n; i < n; i++) {
    const e = x[i]!;
    const s = b0 * e + z1;
    z1 = b1 * e - a1 * s + z2;
    z2 = b2 * e - a2 * s;
  }
  for (let i = 0; i < n; i++) {
    const e = x[i]!;
    const s = b0 * e + z1;
    z1 = b1 * e - a1 * s + z2;
    z2 = b2 * e - a2 * s;
    x[i] = s;
  }
  return x;
}

/** Tubo con un extremo abierto: la onda vuelve invertida y cada vez más apagada. */
function tubo(x: Float32Array, segundos: number, reflexion: number, apagado: number) {
  const n = x.length;
  const d = Math.round(segundos * MUESTREO);
  const linea = new Float32Array(d);
  let p = 0;
  let filtrada = 0;
  for (let i = n - VUELTA_PREVIA; i < 2 * n; i++) {
    const j = i < n ? i : i - n;
    filtrada += (linea[p]! - filtrada) * apagado;
    const s = x[j]! - reflexion * filtrada;
    linea[p] = s;
    p = p + 1 === d ? 0 : p + 1;
    if (i >= n) x[j] = s;
  }
  return x;
}

/** Onda lenta e irregular, entre -1 y 1, que se repite justo con el bucle. */
function vaiven(azar: () => number, ondas: number, primera = 1) {
  const o = Array.from({ length: ondas }, (_, i) => ({ k: (primera + i) * DOS_PI, fase: azar() * DOS_PI, a: 1 / Math.sqrt(1 + i) }));
  const total = Math.sqrt(o.reduce((s, { a }) => s + a * a, 0)) * 1.4;
  const tabla = Float32Array.from({ length: 2049 }, (_, i) => o.reduce((s, { k, fase, a }) => s + a * Math.sin((i / 2048) * k + fase), 0) / total);
  return (u: number) => {
    const t = (u - Math.floor(u)) * 2048;
    const i = Math.floor(t);
    return tabla[i]! + (tabla[i + 1]! - tabla[i]!) * (t - i);
  };
}

/** Resonancia que cambia de tono mientras suena (filtro de estado variable). */
function resonancia(x: Float32Array, salida: Float32Array, q: number, tono: (u: number) => number, nivel: (u: number) => number, anillo = true) {
  const n = x.length;
  const k = 1 / q;
  let s1 = 0;
  let s2 = 0;
  // Tono y nivel se recalculan cada 64 muestras; el nivel, además, avanza en rampa.
  const previa = anillo ? Math.ceil(VUELTA_PREVIA / 64) * 64 : 0;
  for (let b = -previa; b < n; b += 64) {
    const desde = b < 0 ? b + n : b;
    const hasta = Math.min(desde + 64, n);
    const g = Math.tan(Math.PI * Math.min(tono(desde / n) / MUESTREO, 0.45));
    const a1 = 1 / (1 + g * (g + k));
    let volumen = nivel(desde / n) * k;
    const paso = (nivel(hasta / n) * k - volumen) / 64;
    for (let j = desde; j < hasta; j++) {
      const v1 = a1 * (s1 + g * (x[j]! - s2));
      const v2 = s2 + g * v1;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      if (b >= 0) salida[j]! += v1 * volumen;
      volumen += paso;
    }
  }
}

// ---------------------------------------------------------------------- Motor

/** Diferencias fijas entre cilindros: dan las medias órdenes que distinguen un motor de un zumbido. */
const FUERZA_CILINDRO = [1, 0.72, 1.24, 0.8, 0.66, 1.3, 0.92, 1.36];
const DESFASE_CILINDRO = [0, 3.1, -2.4, 1.9, -3.6, 1.2, 2.7, -1.5]; // grados de cigüeñal
/** Eco de cada tubo hasta el colector: cada cilindro llega con su propio color. */
const ECO_CILINDRO = [0.62, 1.05, 0.44, 1.31, 0.83, 0.55, 1.18, 0.71]; // milisegundos

const PASO_TABLA = 8;

/** Golpe de presión al abrirse la válvula de escape: subida rápida, caída y succión posterior. */
function tablaPulso(subida: number, caida: number) {
  const n = Math.ceil(caida * 7 * MUESTREO) * PASO_TABLA;
  const tabla = new Float32Array(n + 2);
  for (let i = 0; i < n; i++) {
    const t = i / PASO_TABLA / MUESTREO;
    const abre = 1 - Math.exp(-t / subida);
    const succion = 1 - Math.exp(-t / (caida * 1.2));
    tabla[i] = (abre * abre * Math.exp(-t / caida) - 0.3 * succion * succion * Math.exp(-t / (caida * 1.6))) * (1 - i / n);
  }
  return tabla;
}

/** Suma un pulso en una posición con decimales; lo que sobra por el final entra por el principio. */
function ponerPulso(x: Float32Array, tabla: Float32Array, posicion: number, fuerza: number) {
  const n = x.length;
  const inicio = Math.ceil(posicion);
  const t = (inicio - posicion) * PASO_TABLA;
  const e = Math.floor(t);
  // Se avanza por la tabla de muestra en muestra: la parte decimal es la misma en todo el pulso.
  const despues = (t - e) * fuerza;
  const antes = fuerza - despues;
  const fin = tabla.length - 1;
  let j = ((inicio % n) + n) % n;
  for (let i = e; i < fin; i += PASO_TABLA) {
    x[j]! += tabla[i]! * antes + tabla[i + 1]! * despues;
    if (++j === n) j = 0;
  }
}

/** Nivel de cada régimen: casi igual, creciendo un poco con las vueltas. */
export const nivelMotor = (rpm: number) => mezclar(0.12, 0.17, limitar((rpm - RPM_MIN) / (RPM_MAX - RPM_MIN), 0, 1));

/**
 * Bucle de un V8 de cigüeñal plano a un régimen fijo: ocho explosiones por ciclo repartidas entre dos
 * escapes, tubos, silenciador, admisión y ruido mecánico. `conCarga` es a fondo; sin ella, reteniendo.
 */
export function* renderizarMotor(rpm: number, conCarga: boolean): PorPartes<BucleMotor> {
  const alto = (rpm - RPM_MIN) / (RPM_MAX - RPM_MIN);
  const ciclos = Math.ceil((mezclar(1.7, 0.95, Math.sqrt(alto)) * rpm) / 120);
  const n = Math.round((ciclos * 120 * MUESTREO) / rpm);
  const porCiclo = n / ciclos;
  const azar = crearAzar(rpm * 2 + (conCarga ? 1 : 0));

  // Escapes de cada bancada, con el soplido turbulento que acompaña a cada explosión.
  const escapes = [new Float32Array(n), new Float32Array(n)];
  const soplido = new Float32Array(n);
  const ritmo = (3000 / rpm) ** 0.4;
  const pulso = tablaPulso(conCarga ? 0.00009 : 0.00022, (conCarga ? 0.0007 : 0.0012) * ritmo);
  const envolvente = tablaPulso(0.0004, 0.0012 * ritmo).map((v) => Math.max(v, 0));
  const irregular = (conCarga ? 0.05 : 0.13) + 0.07 * (1 - alto) ** 3;
  for (let c = 0; c < ciclos; c++) {
    for (let k = 0; k < CILINDROS; k++) {
      const grados = k * 90 + DESFASE_CILINDRO[k]! + (azar() - 0.5) * (conCarga ? 1.6 : 3) * (1.6 - alto);
      const fuerza = FUERZA_CILINDRO[k]! * (1 + (azar() - 0.5) * 2 * irregular);
      const lugar = (c + grados / 720) * porCiclo;
      ponerPulso(escapes[k & 1]!, pulso, lugar, fuerza);
      ponerPulso(escapes[k & 1]!, pulso, lugar + ECO_CILINDRO[k]! * 0.001 * MUESTREO, (k % 3 ? -0.4 : 0.35) * fuerza);
      ponerPulso(soplido, envolvente, lugar, fuerza);
    }
  }
  const ruido = ruidoBlanco(n, rpm + (conCarga ? 7 : 13));
  const turbulencia = conCarga ? 0.2 : 0.16;
  for (let i = 0; i < n; i++) {
    const r = ruido[i]! * soplido[i]! * turbulencia;
    escapes[0]![i]! += r;
    escapes[1]![i]! += r;
  }

  // Colectores de distinta longitud: por eso cada bancada suena un poco diferente.
  tubo(escapes[0]!, 0.0029, conCarga ? 0.5 : 0.52, 0.42);
  tubo(escapes[1]!, 0.0033, conCarga ? 0.5 : 0.52, 0.4);
  const x = sumar(escapes[0]!, escapes[1]!, conCarga ? 0.7 : 0.84);
  tubo(x, 0.0009, 0.3, 0.5);

  yield;

  // Admisión: aire pulsante resonando en la caja del filtro.
  const aire = ruidoBlanco(n, rpm + 29);
  const retraso = Math.round(porCiclo / 19);
  for (let i = 0; i < n; i++) aire[i] = soplido[i < retraso ? i - retraso + n : i - retraso]! * (0.7 + aire[i]! * 0.5);
  const agudo = filtrar(aire.slice(), bicuad('banda', 1700, 1.1));
  filtrar(aire, bicuad('banda', 370, 2.2));
  sumar(aire, agudo, 0.8);

  // Silenciador y carrocería: resonancias fijas que no se mueven con las vueltas.
  nivelar(x, 0.3);
  sumar(x, nivelar(aire, 0.3), conCarga ? 0.3 + 0.12 * alto : 0.1);
  filtrar(x, bicuad('alto', 42));
  filtrar(x, bicuad('pico', 150, 0.7, 4));
  filtrar(x, bicuad('pico', 285, 1.6, 3));
  filtrar(x, bicuad('pico', 640, 1.2, 2));
  filtrar(x, bicuad('pico', 1180, 1.6, conCarga ? 8 : 3));
  filtrar(x, bicuad('pico', 2450, 1.8, conCarga ? 9 : 2));
  const empuje = conCarga ? mezclar(1.2, 1.8, alto) : 0.7;
  nivelar(x, 0.35);
  for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i]! * 2 * empuje + 0.12);

  // Taqués y distribución: un repiqueteo agudo muy bajo, audible sobre todo al ralentí.
  const taques = ruidoBlanco(n, rpm + 41);
  for (let i = 0; i < n; i++) taques[i]! *= soplido[i]! * soplido[i]!;
  sumar(x, nivelar(filtrar(taques, bicuad('banda', 3600, 1.4)), 0.02), conCarga ? 0.9 : 1.2);

  filtrar(x, bicuad('bajo', conCarga ? mezclar(3600, 5200, alto) : 2800, 0.6));
  filtrar(x, bicuad('bajo', conCarga ? 6500 : 4200, 0.7));
  filtrar(x, bicuad('alto', 38));
  nivelar(x, nivelMotor(rpm));
  return { datos: x, rpm: (ciclos * 120 * MUESTREO) / n, ciclos };
}

/** Ganancias de los regímenes vecinos: la suma de sus cuadrados es siempre 1. */
export function gananciasBanco(rpm: number, salida: Float32Array) {
  salida.fill(0);
  const r = limitar(rpm, REGIMENES[0], REGIMENES[REGIMENES.length - 1]!);
  let i = 0;
  while (i < REGIMENES.length - 2 && r >= REGIMENES[i + 1]!) i++;
  const t = Math.log(r / REGIMENES[i]!) / Math.log(REGIMENES[i + 1]! / REGIMENES[i]!);
  salida[i] = Math.cos((t * Math.PI) / 2);
  salida[i + 1] = Math.sin((t * Math.PI) / 2);
  return salida;
}

// ------------------------------------------------------------ Bucles de ambiente

/** Ruido rosado: base del viento, la rodadura y el chorro del nitro. */
export function renderizarRuido() {
  const x = ruidoBlanco(MUESTREO * 3, 3);
  const n = x.length;
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = n - VUELTA_PREVIA; i < 2 * n; i++) {
    const j = i % n;
    // Durante la vuelta previa se lee sin escribir: el bucle sigue intacto.
    const e = x[j]!;
    a = 0.99765 * a + e * 0.099046;
    b = 0.963 * b + e * 0.2965164;
    c = 0.57 * c + e * 1.0526913;
    if (i >= n) x[j] = a + b + c + e * 0.1848;
  }
  filtrar(x, bicuad('alto', 25));
  return nivelar(x, 0.2);
}

/** Tierra: retumbar grave con piedras sueltas golpeando los bajos. */
export function renderizarTierra() {
  const n = Math.round(MUESTREO * 1.8);
  const azar = crearAzar(51);
  const x = filtrar(filtrar(ruidoBlanco(n, 52), bicuad('bajo', 130, 0.9)), bicuad('alto', 35));
  const botes = vaiven(azar, 9, 9);
  for (let i = 0; i < n; i++) x[i]! *= 1 + 0.6 * botes(Math.floor(i / 16) * 16 / n);
  nivelar(x, 0.16);
  const grava = filtrar(ruidoBlanco(n, 53), bicuad('banda', 900, 0.6));
  const golpes = new Float32Array(n);
  for (const caida of [0.0012, 0.003]) {
    const tabla = tablaPulso(0.0002, caida).map((v) => Math.max(v, 0));
    for (let i = 0; i < 190; i++) ponerPulso(golpes, tabla, azar() * n, azar() ** 3);
  }
  for (let i = 0; i < n; i++) grava[i]! *= 0.12 + golpes[i]!;
  sumar(x, nivelar(filtrar(grava, bicuad('bajo', 3800)), 0.07));
  return nivelar(x, 0.17);
}

/** Chirrido: goma que agarra y suelta, con tonos imprecisos que nunca se quedan quietos. */
export function* renderizarChirrido(): PorPartes<Float32Array> {
  const n = Math.round(MUESTREO * 2.1);
  const azar = crearAzar(61);
  const x = new Float32Array(n);
  // Dos ruedas con su propia nota; cada una arrastra sus armónicos.
  for (const { f, q, rueda } of [{ f: 690, q: 13, rueda: 0 }, { f: 865, q: 15, rueda: 1 }]) {
    const deriva = vaiven(azar, 5);
    const temblor = vaiven(azar, 8, 23);
    const tono = (u: number) => f * (1 + 0.075 * deriva(u) + 0.028 * temblor(u));
    const fuerza = vaiven(azar, 7, 2);
    const nivel = (u: number) => 1 + 0.45 * fuerza(u);
    [1, 2, 3.02].forEach((k, i) => {
      resonancia(ruidoBlanco(n, 62 + rueda * 5 + i), x, q + i * 5, (u) => tono(u) * k, (u) => nivel(u) * [1, 0.7, 0.32][i]!);
    });
    yield;
  }
  nivelar(x, 0.16);
  // Roce ancho por debajo: evita que parezca un silbido.
  const roce = filtrar(filtrar(ruidoBlanco(n, 71), bicuad('banda', 1250, 0.5)), bicuad('bajo', 4200));
  sumar(x, nivelar(roce, 0.065));
  for (let i = 0; i < n; i++) x[i] = Math.tanh(x[i]! * 2.2);
  return nivelar(filtrar(x, bicuad('bajo', 6500)), 0.16);
}

/** Chapa rozando el guardarraíl: ruido a tirones sobre modos metálicos sin relación armónica. */
export function renderizarRoce() {
  const n = Math.round(MUESTREO * 1.7);
  const azar = crearAzar(81);
  const x = ruidoBlanco(n, 82);
  const tirones = new Float32Array(n);
  const tabla = tablaPulso(0.0008, 0.006).map((v) => Math.max(v, 0));
  for (let i = 0; i < 95; i++) ponerPulso(tirones, tabla, azar() * n, 0.3 + azar());
  for (let i = 0; i < n; i++) x[i]! *= 0.25 + tirones[i]!;
  const salida = new Float32Array(n);
  for (const [f, q, g] of [[310, 7, 1], [545, 11, 0.9], [930, 16, 0.85], [1410, 18, 0.75], [2270, 22, 0.6], [3350, 22, 0.4], [4700, 20, 0.22]] as const) {
    const deriva = vaiven(azar, 4);
    const nivel = vaiven(azar, 9, 3);
    resonancia(x, salida, q, (u) => f * (1 + 0.02 * deriva(u)), (u) => g * (1 + 0.5 * nivel(u)));
  }
  sumar(salida, filtrar(x, bicuad('banda', 1500, 0.5)), 0.12);
  nivelar(salida, 0.2);
  for (let i = 0; i < n; i++) salida[i] = Math.tanh(salida[i]! * 2.5);
  return nivelar(filtrar(salida, bicuad('bajo', 6800)), 0.15);
}

// ------------------------------------------------------------- Sonidos sueltos

const vacio = (segundos: number) => new Float32Array(Math.round(segundos * MUESTREO));

/** Baja a cero los últimos instantes para que ningún sonido suelto termine con un chasquido. */
function rematar(x: Float32Array, pico: number) {
  const n = x.length;
  const cola = Math.round(n * 0.25);
  const entrada = 24;
  for (let i = 0; i < cola; i++) x[n - 1 - i]! *= (i / cola) ** 1.5;
  for (let i = 0; i < entrada; i++) x[i]! *= i / entrada;
  return nivelarPico(x, pico);
}

/** Petardeo del escape: explosión corta con cuerpo. */
export function renderizarPetardeo(variante: number) {
  const x = vacio(0.16);
  const azar = crearAzar(100 + variante);
  const ruido = ruidoBlanco(x.length, 101 + variante);
  const f = 95 + azar() * 50;
  for (let i = 0; i < x.length; i++) {
    const t = i / MUESTREO;
    x[i] = Math.sin(DOS_PI * f * t * (1 + 0.4 * Math.exp(-t * 60))) * Math.exp(-t * 38) * 0.8 + ruido[i]! * (1 - Math.exp(-t * 6000)) * Math.exp(-t * (95 + variante * 25));
  }
  filtrar(x, bicuad('pico', 420 + azar() * 160, 2.5, 9), false);
  filtrar(x, bicuad('pico', 1150 + azar() * 400, 2.5, 7), false);
  filtrar(x, bicuad('bajo', 3400), false);
  return rematar(x, 0.8);
}

/** Golpe grave: la masa del coche parándose. */
export function renderizarGolpeGrave() {
  const x = vacio(0.55);
  const ruido = filtrar(filtrar(ruidoBlanco(x.length, 111), bicuad('bajo', 240), false), bicuad('bajo', 420), false);
  let fase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / MUESTREO;
    fase += (DOS_PI * (46 + 85 * Math.exp(-t * 32))) / MUESTREO;
    x[i] = Math.tanh((Math.sin(fase) * Math.exp(-t * 11) + ruido[i]! * 3 * Math.exp(-t * 24)) * 1.7);
  }
  return rematar(filtrar(x, bicuad('bajo', 1500), false), 0.85);
}

/** Muchos trozos sonando a la vez, cada vez más separados: chapa, plásticos o cristales. */
function escombros(segundos: number, semilla: number, granos: number, tonos: readonly [number, number], vida: readonly [number, number], reparto: number, tono: number) {
  const x = vacio(segundos);
  const azar = crearAzar(semilla);
  const ruido = ruidoBlanco(4096, semilla + 1);
  for (let g = 0; g < granos; g++) {
    const inicio = Math.floor(azar() ** reparto * (x.length - 2400));
    const f = tonos[0] * (tonos[1] / tonos[0]) ** azar();
    const caida = 1 / (mezclar(vida[0], vida[1], azar() ** 2) * MUESTREO);
    const fuerza = (0.25 + azar() ** 2) * (1 - (0.75 * inicio) / x.length);
    const largo = Math.min(Math.ceil(5 / caida), x.length - inicio);
    // Oscilador recursivo: mucho más barato que calcular senos.
    const c = 2 * Math.cos((DOS_PI * f) / MUESTREO);
    const baja = Math.exp(-caida);
    let s1 = 0;
    let s2 = -Math.sin((DOS_PI * f) / MUESTREO);
    let e = fuerza;
    const desde = Math.floor(azar() * 4096);
    for (let i = 0; i < largo; i++) {
      const s = c * s1 - s2;
      s2 = s1;
      s1 = s;
      x[inicio + i]! += (s * tono + ruido[(desde + i) & 4095]! * (1 - tono)) * e * (i < 16 ? i / 16 : 1);
      e *= baja;
    }
  }
  return x;
}

/** Chapa que se arruga. */
export function renderizarCrujido(variante: number) {
  const x = escombros(0.75, 120 + variante, 95, [170, 2600], [0.004, 0.035], 2.6, 0.45);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i]! * 0.8);
  filtrar(x, bicuad('pico', 480, 1.2, 5), false);
  return rematar(filtrar(x, bicuad('bajo', 4200), false), 0.85);
}

/** Cristales y piezas pequeñas por el asfalto. */
export function renderizarCristales(variante: number) {
  const x = escombros(1.5, 140 + variante, 130, [1900, 7200], [0.003, 0.03], 1.9, 0.8);
  sumar(x, escombros(1.5, 160 + variante, 26, [420, 1500], [0.006, 0.03], 1.2, 0.6), 0.9);
  return rematar(filtrar(x, bicuad('bajo', 7000), false), 0.7);
}

/** Campanazo sordo del guardarraíl. */
export function renderizarValla() {
  const x = vacio(0.9);
  const ruido = ruidoBlanco(x.length, 171);
  for (let i = 0; i < x.length; i++) ruido[i]! *= Math.exp((-i / MUESTREO) * 180);
  for (const [f, q, g] of [[142, 14, 1], [263, 24, 1], [431, 40, 0.9], [688, 55, 0.7], [1093, 70, 0.5], [1740, 85, 0.35], [2610, 90, 0.2]] as const) {
    resonancia(ruido, x, q, () => f, () => g * q, false);
  }
  sumar(x, ruido, 0.5);
  for (let i = 0; i < x.length; i++) x[i]! *= Math.exp((-i / MUESTREO) * 3.5);
  return rematar(filtrar(x, bicuad('bajo', 4800), false), 0.8);
}

/** Coche que pasa rozando: el tono cae al cruzarse, como en la realidad. */
export function renderizarPasada(variante: number) {
  const x = vacio(0.8);
  const n = x.length;
  const cruce = 0.36;
  // Rapidez relativa frente a la distancia lateral: manda en lo brusco que es el cambio.
  const lado = (u: number) => (u - cruce) / 0.075;
  const doppler = (u: number) => { const d = lado(u); return 1 - 0.26 * (d / Math.sqrt(1 + d * d)); };
  const cerca = (u: number) => 1 / (1 + lado(u) ** 2 * 0.5);
  const base = 620 + variante * 90;
  resonancia(ruidoBlanco(n, 181 + variante), x, 0.9, (u) => base * doppler(u), cerca, false);
  resonancia(ruidoBlanco(n, 191 + variante), x, 1.1, (u) => base * 3.1 * doppler(u), (u) => 0.6 * cerca(u) ** 1.6, false);
  resonancia(ruidoBlanco(n, 201 + variante), x, 1.3, (u) => 150 * doppler(u), (u) => 1.5 * cerca(u), false);
  // Su motor, apenas insinuado.
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    fase += (DOS_PI * (128 + variante * 17) * doppler(u)) / MUESTREO;
    x[i]! += Math.tanh(2 * Math.sin(fase) + Math.sin(fase * 2 + 1)) * 0.1 * cerca(u);
  }
  return rematar(filtrar(x, bicuad('bajo', 5200), false), 0.75);
}

/** Encendido del nitro: golpe grave y llamarada. */
export function renderizarEncendido() {
  const x = vacio(0.7);
  const ruido = filtrar(ruidoBlanco(x.length, 211), bicuad('bajo', 2600), false);
  let fase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / MUESTREO;
    fase += (DOS_PI * (52 + 60 * Math.exp(-t * 18))) / MUESTREO;
    x[i] = Math.tanh(Math.sin(fase) * Math.exp(-t * 9) * 1.5 + ruido[i]! * 1.1 * (1 - Math.exp(-t * 90)) * Math.exp(-t * 8));
  }
  return rematar(filtrar(x, bicuad('bajo', 3600), false), 0.85);
}

/** Alivio de presión al soltar el nitro. */
export function renderizarAlivio() {
  const x = vacio(0.55);
  resonancia(ruidoBlanco(x.length, 221), x, 0.8, (u) => 3000 * Math.exp(-u * 1.5) + 500, (u) => Math.min(u * 60, 1) * Math.exp(-u * 5) * (1 + 0.35 * Math.sin(u * 95) * Math.exp(-u * 3)), false);
  return rematar(filtrar(x, bicuad('bajo', 5500), false), 0.6);
}

// ------------------------------------------------------------------ Conjunto

export interface BancoSonidos {
  conCarga: BucleMotor[];
  sinCarga: BucleMotor[];
  ruido: Float32Array;
  tierra: Float32Array;
  chirrido: Float32Array;
  roce: Float32Array;
  petardeos: Float32Array[];
  grave: Float32Array;
  crujidos: Float32Array[];
  cristales: Float32Array[];
  valla: Float32Array;
  pasadas: Float32Array[];
  encendido: Float32Array;
  alivio: Float32Array;
}

/** Fabrica todo por trozos cortos: quien lo llama decide cuándo sigue, sin parar la imagen. */
export function* renderizarTodo(): PorPartes<BancoSonidos> {
  const conCarga: BucleMotor[] = [];
  const sinCarga: BucleMotor[] = [];
  // De agudo a grave: los primeros bucles son los más cortos y compensan el arranque en frío del código.
  for (const rpm of [...REGIMENES].reverse()) {
    conCarga.unshift(yield* renderizarMotor(rpm, true));
    yield;
    sinCarga.unshift(yield* renderizarMotor(rpm, false));
    yield;
  }
  const ruido = renderizarRuido();
  yield;
  const tierra = renderizarTierra();
  yield;
  const chirrido = yield* renderizarChirrido();
  yield;
  const roce = renderizarRoce();
  yield;
  const petardeos = [0, 1, 2, 3].map(renderizarPetardeo);
  const grave = renderizarGolpeGrave();
  yield;
  const crujidos = [0, 1].map(renderizarCrujido);
  yield;
  const cristales = [0, 1].map(renderizarCristales);
  yield;
  const valla = renderizarValla();
  yield;
  const pasadas = [0, 1].map(renderizarPasada);
  yield;
  const encendido = renderizarEncendido();
  const alivio = renderizarAlivio();
  return { conCarga, sinCarga, ruido, tierra, chirrido, roce, petardeos, grave, crujidos, cristales, valla, pasadas, encendido, alivio };
}
