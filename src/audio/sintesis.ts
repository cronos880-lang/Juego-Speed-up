import { crearAzar, limitar } from '../nucleo/util';

/**
 * Sonidos de ambiente fabricados por cálculo: funciones puras, sin Web Audio y sin archivos.
 * El motor y los golpes son grabaciones reales (grabaciones.ts).
 * Los bucles se tratan como anillos: cada filtro empieza con una vuelta previa sobre el final
 * del propio bucle, así el último instante enlaza con el primero sin costura.
 */

/** Frecuencia propia de los sonidos; el navegador la adapta a la de la tarjeta. */
export const MUESTREO = 48000;
export const RPM_MIN = 900;
export const RPM_MAX = 7800;

const VUELTA_PREVIA = Math.round(MUESTREO * 0.12);
const DOS_PI = Math.PI * 2;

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

const vacio = (segundos: number) => new Float32Array(Math.round(segundos * MUESTREO));

const PASO_TABLA = 8;

/** Golpe de presión corto: subida rápida, caída y succión posterior. */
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

// ------------------------------------------------------------- Mezcla y espacio

/** Ganancias de los dos regímenes vecinos: la suma de sus cuadrados es siempre 1. */
export function gananciasBanco(rpm: number, regimenes: readonly number[], salida: Float32Array) {
  salida.fill(0);
  const r = limitar(rpm, regimenes[0]!, regimenes[regimenes.length - 1]!);
  let i = 0;
  while (i < regimenes.length - 2 && r >= regimenes[i + 1]!) i++;
  const t = Math.log(r / regimenes[i]!) / Math.log(regimenes[i + 1]! / regimenes[i]!);
  salida[i] = Math.cos((t * Math.PI) / 2);
  salida[i + 1] = Math.sin((t * Math.PI) / 2);
  return salida;
}

/** Eco de un sitio abierto: rebotes sueltos y una cola difusa que se apaga; uno distinto por oído. */
export function renderizarEco(oido: 0 | 1) {
  const x = vacio(1.1);
  const ruido = ruidoBlanco(x.length, 301 + oido);
  for (let i = 0; i < x.length; i++) {
    const t = i / MUESTREO;
    x[i] = ruido[i]! * Math.min(t / 0.03, 1) * Math.exp(-t * 6.5) * 0.35;
  }
  for (const [t, g] of [[0.017, 0.5], [0.031, 0.4], [0.052, 0.3], [0.083, 0.22]] as const) x[Math.round((t + oido * 0.0043) * MUESTREO)]! += g * 12;
  filtrar(x, bicuad('bajo', 2600), false);
  filtrar(x, bicuad('alto', 120), false);
  let energia = 0;
  for (const v of x) energia += v * v;
  return escalar(x, 1 / Math.sqrt(energia));
}

/**
 * Eco de los golpes: lo que devuelven el suelo y las laderas, difuso, apagado y corto.
 * Sin rebotes sueltos: repetido cada pocos milisegundos, un golpe seco suena a tubo de metal.
 */
export function renderizarEcoGolpe(oido: 0 | 1) {
  const x = ruidoBlanco(Math.round(MUESTREO * 0.6), 311 + oido);
  for (let i = 0; i < x.length; i++) {
    const t = i / MUESTREO;
    x[i]! *= limitar((t - 0.012) / 0.05, 0, 1) * Math.exp(-t * 11) * Math.min((0.6 - t) / 0.1, 1);
  }
  filtrar(x, bicuad('bajo', 1500, 0.6), false);
  filtrar(x, bicuad('alto', 140), false);
  let energia = 0;
  for (const v of x) energia += v * v;
  return escalar(x, 1 / Math.sqrt(energia));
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

/** Baja a cero los últimos instantes para que ningún sonido suelto termine con un chasquido. */
function rematar(x: Float32Array, pico: number) {
  const n = x.length;
  const cola = Math.round(n * 0.25);
  const entrada = 24;
  for (let i = 0; i < cola; i++) x[n - 1 - i]! *= (i / cola) ** 1.5;
  for (let i = 0; i < entrada; i++) x[i]! *= i / entrada;
  return nivelarPico(x, pico);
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
  ruido: Float32Array;
  tierra: Float32Array;
  chirrido: Float32Array;
  pasadas: Float32Array[];
  encendido: Float32Array;
  alivio: Float32Array;
  eco: [Float32Array, Float32Array];
  ecoGolpe: [Float32Array, Float32Array];
}

/** Fabrica todo por trozos cortos: quien lo llama decide cuándo sigue, sin parar la imagen. */
export function* renderizarTodo(): PorPartes<BancoSonidos> {
  const ruido = renderizarRuido();
  yield;
  const tierra = renderizarTierra();
  yield;
  const chirrido = yield* renderizarChirrido();
  yield;
  const pasadas = [0, 1].map(renderizarPasada);
  yield;
  const encendido = renderizarEncendido();
  const alivio = renderizarAlivio();
  yield;
  const eco: [Float32Array, Float32Array] = [renderizarEco(0), renderizarEco(1)];
  const ecoGolpe: [Float32Array, Float32Array] = [renderizarEcoGolpe(0), renderizarEcoGolpe(1)];
  return { ruido, tierra, chirrido, pasadas, encendido, alivio, eco, ecoGolpe };
}
