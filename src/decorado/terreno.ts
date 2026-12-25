import * as THREE from 'three/webgpu';
import { attribute, luminance, mix, smoothstep, texture, uv, vec2, vec3, vertexColor } from 'three/tsl';
import { conTunel } from '../ambiente/entorno';
import { pesos } from '../ambiente/zonas';
import { arrimar, CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { foto } from '../nucleo/fotos';
import { crearRuido, limitar } from '../nucleo/util';
import { hay, NOMBRE_RUTA, VIA } from '../trazado/rutas';
import { DELANTE, DETRAS, LEJOS_TUNELES } from './fila';
import { crearEspuma, MAR, materialEspuma } from './mar';
import { abierto, agreste, alturaAlta, alturaDesierto, alturaNieve, alturaPinar, alturaPuerto, bultos, canon, claro, hundido, suave } from './relieve';
import barroUrl from '../recursos/decorado/barro-desierto.webp?url';
import hormigonUrl from '../recursos/decorado/hormigon-muelle.webp?url';
import hierbaUrl from '../recursos/decorado/hierba-costa.webp?url';
import rocaUrl from '../recursos/decorado/roca-costa.webp?url';
import canonUrl from '../recursos/decorado/roca-canon.webp?url';
import nieveUrl from '../recursos/decorado/nieve.webp?url';
import gravaUrl from '../recursos/decorado/grava-sierra.webp?url';
import pradoUrl from '../recursos/decorado/prado-sierra.webp?url';
import nieveHierba from '../recursos/decorado/nieve-hierba.webp?url';
import tierraUrl from '../recursos/decorado/tierra-costa.webp?url';
import tierraDesierto from '../recursos/decorado/tierra-desierto.webp?url';
import sueloBosque from '../recursos/decorado/suelo-bosque.webp?url';

/** Las ondas del terreno se repiten un número entero de veces por vuelta: no hay costura al volver a empezar. */
const PERIODO = VIA.largo / 26;
const TROZOS = 30;
const LARGO_TROZO = VIA.largo / TROZOS;
const PASOS = 74;
const DERECHA = hay('puerto') ? [12, 12.6, 13.4, 15, 16.5, 18.5, 21, 23.6, 24.1, 27, 31, 36, 42, 50, 60, 73, 90, 110, 135, 170, 220] : NOMBRE_RUTA !== 'costa' ? [12, 13, 14, 15.5, 17, 18.5, 20, 21, 22, 23.2, 24.6, 26.4, 28.5, 31, 34, 38, 43, 50, 60, 73, 90, 110, 135, 170, 220] : [12, 13, 14, 15.5, 17.5, 20, 23, 27, 32, 38, 45, 54, 65, 78, 92, 107, 122, 138, 156, 180, 220];
const IZQUIERDA = DERECHA.map((x) => -x).reverse();
/** En el aire limpio del desierto, un trozo que aparece a la distancia normal se nota: se pone antes, más velado. */
const VISTA = NOMBRE_RUTA === 'costa' ? DELANTE : UN_CARRIL ? LEJOS_TUNELES : 640;
/** Hasta dónde llega el suelo llano de la ciudad. */
const LLANO = 150;

/** Lo que solo depende del avance. Se guardan los últimos cortes: cada uno se consulta muchas veces seguidas. */
interface Corte { libre: number; borde: number; roca: number; alto: number; entra: number; ancho: number }
const cortes = new Map<number, Corte>();
function corteEn(s: number): Corte {
  let c = cortes.get(s);
  if (c) return c;
  const m = ((s % VIA.largo) + VIA.largo) % VIA.largo;
  const libre = abierto(s);
  // Donde se junta con el bosque, la costa todavía no se ha abierto al mar.
  const zona = m > 3000 ? suave((m - 5840) / 120) : 1;
  c = {
    libre,
    borde: Math.max(0, bultos(0, s, 74, 2, 5) - 0.36) * 34 * libre * zona,
    // Corte de roca que se hizo al abrir la carretera: en unos sitios alto, en otros no hay.
    roca: suave((bultos(0, s, 120, 2, 9) - 0.46) * 6) * libre,
    alto: 3 + 5 * bultos(0, s, 26, 2, 2), entra: 16.5 + 5 * bultos(0, s, 17, 2, 3), ancho: 4 + 2.5 * bultos(0, s, 9, 1, 4),
  };
  if (cortes.size > 64) cortes.clear();
  cortes.set(s, c);
  return c;
}
/** Metros de tierra firme que quedan entre el quitamiedos y el borde del acantilado. */
export const borde = (s: number) => corteEn(s).borde;

function ladera(x: number, s: number): number {
  const d = Math.max(0, x - 15);
  const { libre, roca, alto, entra, ancho } = corteEn(s);
  const talud = roca * alto * suave((x - entra) / ancho);
  const loma = bultos(x, s, 78, 3);
  const cima = 58 * (0.45 + loma);
  // Pasada la cresta baja por detrás: el corte del terreno no se ve contra el cielo.
  const sube = d * 0.1 + cima * (suave((d + 6) / 150) - suave(6 / 150)) - 75 * suave((d - 135) / 75);
  const carcavas = (bultos(x, s, 21, 3, 7) - 0.5) * Math.min(d * 0.22, 7);
  return -0.12 + d * 0.13 * (1 - libre) + (sube + carcavas) * libre + talud;
}

/** Pared que cae al mar. `d`: metros desde el borde. */
function acantilado(d: number, s: number): number {
  if (d <= 0) return 0;
  const { libre } = corteEn(s);
  const escalon = (bultos(d, s, 19, 3, 11) - 0.5) * Math.min(d, 9) * libre;
  return -Math.min(d * (1.42 + 0.75 * libre) + escalon, 62);
}

/** Altura del terreno a los lados, según el ambiente. A la izquierda de la costa está el acantilado. */
export function alturaTerreno(x: number, s: number): number {
  const p = pesos(s);
  const a = -(s / PERIODO) * Math.PI * 2;
  const l = Math.abs(x);
  const d = Math.max(0, l - 15);
  const onda = Math.sin(a * 2 + x * 0.05) * 0.5 + Math.sin(a * 5 + x * 0.11) * 0.28 + Math.sin(a * 9 - x * 0.17) * 0.16;
  let y = 0;
  if (p.costa) y += p.costa * (x > 0 ? ladera(x, s) : -0.12 + acantilado(l - 14.1 - borde(s), s));
  const urbano = p.ciudad + p.centro;
  if (urbano) y += urbano * (-0.12 + 0.2 * suave((l - 16) / 2) + Math.max(0, l - LLANO) * 0.2);
  if (p.bosque) {
    // A un lado sube la montaña; al otro baja una vaguada y detrás vuelve a subir: el mar no se ve.
    y += p.bosque * (x > 0
      ? -0.12 + Math.min(d * 0.36, 26 + d * 0.12) + onda * Math.min(d * 0.2, 9)
      : -0.12 - 6 * suave(d / 26) + 44 * suave((d - 34) / 120) + onda * Math.min(d * 0.13, 7));
  }
  if (p.desierto) y += p.desierto * alturaDesierto(x, s);
  if (p.nieve) y += p.nieve * alturaNieve(x, s);
  if (p.puerto) y += p.puerto * alturaPuerto(x, s);
  if (p.pinar) y += p.pinar * alturaPinar(x, s);
  if (p.alta) y += p.alta * alturaAlta(x, s);
  if (NOMBRE_RUTA !== 'costa') { const k = hundido(x, s); return y * (1 - k) - 5 * k; }
  // Bajo la montaña del primer túnel el suelo cae al mar: si no, el llano de la ciudad asomaría sobre el agua.
  const m = ((s % VIA.largo) + VIA.largo) % VIA.largo;
  const [a0, b0] = VIA.tuneles[0]!;
  if (x < -20 && m > a0 - 40 && m < b0) {
    const k = suave((m - a0 + 40) / 110) * suave((b0 - 6 - m) / 90);
    y += (Math.min(y, Math.max(acantilado(l - 14.1, s), -30) - 3) - y) * k;
  }
  return y;
}

const ruido = crearRuido(9);
const TONOS = Object.fromEntries(Object.entries({
  seca: 0xf6ecd2, verde: 0xb9b88c, quemada: 0xc8ae88, agujas: 0x9b9c80, musgo: 0x8aa26e, umbria: 0x6f6e62, monte: 0x3c4a2e, cemento: 0x5c5a60,
  arcilla: 0xf2e2d2, rojiza: 0xe2b89c, palida: 0xfff4e2, nevado: 0xffffff, azulada: 0xd4e2f6,
  monteBajo: 0xaebc98, prado: 0xffffff, pradoSeco: 0xfff0cf, arcenAlta: 0xe8e4dc, arcenPinar: 0xb4ad98, arcenPuerto: 0xf2f2f2, arcenDesierto: 0xffe9d6, arcenNieve: 0xeef4ff, arcenCosta: 0xd8cfc2, arcenBosque: 0x96917f, arcenCiudad: 0xa09a92,
}).map(([k, v]) => [k, new THREE.Color(v)])) as Record<string, THREE.Color>;

/** Los datos de una malla de suelo, punto a punto. */
class Suelo {
  private readonly p: number[] = [];
  private readonly n: number[] = [];
  private readonly c: number[] = [];
  private readonly uv: number[] = [];
  private readonly monte: number[] = [];
  private readonly costa: number[] = [];
  readonly indices: number[] = [];

  /** `tierra` y `roca`: cuánto hay de cada una sobre la hierba seca. `pared`: altura de la foto de la roca. */
  punto(x: number, y: number, s: number, inicio: number, normal: THREE.Vector3, tono: THREE.Color, q: ReturnType<typeof pesos>, tierra: number, roca: number, pared: number) {
    const vuelta = (metros: number) => (s / VIA.largo) * Math.round(VIA.largo / metros);
    this.p.push(arrimar(x), y, inicio - s);
    this.n.push(normal.x, normal.y, normal.z);
    this.c.push(tono.r, tono.g, tono.b);
    this.uv.push(x / 5.5, vuelta(5.5));
    // Cada ruta mezcla dos suelos: aquí va cuánto hay del segundo. El hormigón del puerto tiene losas de 5 m.
    const foto = hay('puerto') ? 20 : 4.5;
    this.monte.push(hay('puerto') ? q.puerto * agreste(s) : q.bosque + q.nieve + q.pinar * (1 - claro(x, s)), x / foto, vuelta(foto), q.ciudad);
    // En el barranco las paredes miran a lo largo: también ahí tiene que avanzar la foto.
    this.costa.push(tierra, roca, vuelta(11) + (hay('pinar') ? x / 13 : 0), pared / 11);
  }

  malla(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [k, v, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.uv, 2], ['monte', this.monte, 4], ['costa', this.costa, 4]] as const) {
      g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    }
    g.setIndex(this.indices);
    return g;
  }
}

/** Tierra pelada, según la pendiente, la distancia a la carretera y manchas sueltas. */
const pelada = (x: number, s: number, pendiente: number) => limitar(
  pendiente * 0.55 + suave((17.5 - Math.abs(x)) / 3.5) + (bultos(x, s, 17, 3, 3) - 0.56) * 4.5, 0, 1,
);
const aireLibre = new THREE.Color();
/** Color general de la hierba: dorada, con vaguadas verdes y lomas quemadas. */
function tonoCosta(x: number, s: number, tono: THREE.Color): THREE.Color {
  const m = bultos(x, s, 60, 3, 1);
  tono.copy(TONOS.seca!).lerp(TONOS.verde!, limitar((m - 0.5) * 5, 0, 1)).lerp(TONOS.quemada!, limitar((0.44 - m) * 5, 0, 1));
  return tono.multiplyScalar(0.72 + bultos(x, s, 13, 2, 6) * 0.5);
}

/** Tierra del desierto: ocre, con manchas rojizas y claros blanquecinos. */
function tonoDesierto(x: number, s: number, tono: THREE.Color): THREE.Color {
  const m = bultos(x, s, 75, 3, 1);
  tono.copy(TONOS.arcilla!).lerp(TONOS.rojiza!, limitar((m - 0.48) * 5, 0, 1)).lerp(TONOS.palida!, limitar((0.42 - m) * 5, 0, 1));
  return tono.multiplyScalar(0.75 + bultos(x, s, 12, 2, 6) * 0.5);
}

function trozo(xs: readonly number[], inicio: number): THREE.BufferGeometry {
  const suelo = new Suelo();
  const [normal, tono, parcial] = [new THREE.Vector3(), new THREE.Color(), new THREE.Color()];
  for (let i = 0; i <= PASOS; i++) {
    const s = inicio + (i / PASOS) * LARGO_TROZO;
    const q = pesos(s);
    for (const x of xs) {
      const y = alturaTerreno(x, s);
      normal.set(alturaTerreno(x - 0.5, s) - alturaTerreno(x + 0.5, s), 1, alturaTerreno(x, s + 0.5) - alturaTerreno(x, s - 0.5)).normalize();
      const m = ruido.fractal((x / PERIODO) * 16 + 64, (s / PERIODO) * 16, 3, 16);
      tono.setRGB(0, 0, 0);
      const pendiente = limitar((0.93 - normal.y) * 9, 0, 1);
      if (q.costa) tono.add(tonoCosta(x, s, aireLibre).multiplyScalar(q.costa));
      const pradera = q.alta + (q.pinar && q.pinar * claro(x, s));
      const arbolado = q.bosque + q.pinar - pradera + q.alta;
      if (pradera) {
        const h = bultos(x, s, 60, 3, 1);
        tono.add(parcial.copy(TONOS.prado!).lerp(TONOS.pradoSeco!, limitar((h - 0.5) * 3, 0, 0.8)).multiplyScalar((0.7 + bultos(x, s, 13, 2, 6) * 0.55) * pradera));
      }
      if (arbolado > 1e-6) {
        parcial.copy(TONOS.agujas!).lerp(TONOS.musgo!, limitar((m - 0.4) * 5, 0, 1)).lerp(TONOS.umbria!, pendiente * 0.5);
        // Ladera arriba, el color de un monte cubierto de árboles.
        parcial.lerp(TONOS.monte!, suave((Math.abs(x) - 34) / 50) * 0.9);
        tono.add(parcial.multiplyScalar(arbolado));
      }
      if (q.desierto) tono.add(tonoDesierto(x, s, parcial).multiplyScalar(q.desierto));
      if (q.nieve) tono.add(parcial.copy(TONOS.nevado!).lerp(TONOS.azulada!, limitar((bultos(x, s, 26, 3, 5) - 0.4) * 3, 0, 1)).multiplyScalar(q.nieve));
      if (q.centro + q.puerto) {
        // Hormigón: la foto ya trae su color. En lo que no está construido, hierba y monte.
        const k = q.puerto * agreste(s);
        tono.add(parcial.setScalar(0.85 + bultos(x, s, 40, 2, 6) * 0.3).multiplyScalar(1 - k));
        if (k) tono.add(tonoCosta(x, s, aireLibre).multiply(TONOS.monteBajo!).multiplyScalar(k));
      }
      if (q.ciudad) tono.add(parcial.copy(TONOS.cemento!).multiplyScalar(q.ciudad));
      // En el cañón casi todo es piedra; la nieve, en cambio, solo resbala de lo más empinado.
      const firme = 0.86 + 0.09 * canon(s) * q.desierto - 0.16 * q.nieve;
      const roca = limitar((firme - normal.y) * 6 + (bultos(x, s, 15, 2, 8) - 0.55) * 1.6, 0, 1) * suave((Math.abs(x) - 14 - 5 * q.nieve) / 2);
      suelo.punto(x, y, s, inicio, normal, tono, q, pelada(x, s, q.alta ? pendiente * 0.15 : pendiente) * (1 - q.nieve) * (1 - 0.35 * q.alta) + q.nieve * limitar((bultos(x, s, 17, 3, 3) - 0.5) * 4.5, 0, 1), roca, y + Math.abs(x) * 0.45);
    }
  }
  coser(suelo.indices, xs.length);
  return suelo.malla();
}

function coser(indices: number[], w: number) {
  for (let i = 0; i < PASOS; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      indices.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
}

/** Metros desde el borde del acantilado a los que hay puntos: del pie, mar adentro, hasta arriba. */
const CAIDA = [44, 34, 27, 21.5, 17, 13, 10, 7.6, 5.6, 4, 2.6, 1.5, 0.6, 0];
/** Lado del mar: rellano con hierba hasta el borde, que sigue su propio recorrido, y pared de roca hasta el agua. */
function ladoMar(inicio: number): { pared: THREE.BufferGeometry; espuma: THREE.BufferGeometry } {
  const suelo = new Suelo();
  const [normal, tono] = [new THREE.Vector3(), new THREE.Color()];
  const orilla: { x: number; y: number; s: number }[] = [];
  for (let i = 0; i <= PASOS; i++) {
    const s = inicio + (i / PASOS) * LARGO_TROZO;
    const q = pesos(s);
    const filo = 14.1 + borde(s);
    const agua = MAR - VIA.altura(s);
    const xs = [...CAIDA.map((d) => -filo - d), ...[0.75, 0.5, 0.25, 0].map((t) => -14 - (filo - 14) * t), -12];
    let corte = xs[0]!;
    for (const [j, x] of xs.entries()) {
      const y = alturaTerreno(x, s);
      const d = CAIDA[j] ?? 0;
      normal.set(alturaTerreno(x - 0.6, s) - alturaTerreno(x + 0.6, s), 1.2, alturaTerreno(x, s + 0.6) - alturaTerreno(x, s - 0.6)).normalize();
      if (y < agua) corte = x;
      tonoCosta(x, s, tono);
      // La roca se aclara y se oscurece por capas; junto al agua está mojada.
      if (d > 0.6) tono.setScalar(0.75 + bultos(y * 2.2, s, 24, 2, 12) * 0.75).multiplyScalar(0.45 + 0.55 * suave((y - agua - 0.5) / 4));
      suelo.punto(x, y, s, inicio, normal, tono, q, pelada(x, s, 0), suave(d / 1.6), y + Math.abs(x) * 0.25);
    }
    orilla.push({ x: corte, y: agua + 0.25, s });
  }
  coser(suelo.indices, CAIDA.length + 5);
  return { pared: suelo.malla(), espuma: crearEspuma(orilla, inicio) };
}

/** Franja entre el asfalto y el terreno: tierra, agujas de pino o cemento. */
function arcenes(inicio: number): THREE.BufferGeometry {
  const suelo = new Suelo();
  const [tono, arriba] = [new THREE.Color(), new THREE.Vector3(0, 1, 0)];
  for (let i = 0; i <= PASOS; i++) {
    const s = inicio + (i / PASOS) * LARGO_TROZO;
    const q = pesos(s);
    tono.setRGB(0, 0, 0);
    for (const [k, w] of [['arcenCosta', q.costa * (0.8 + bultos(0, s, 11, 2, 4) * 0.4)], ['arcenBosque', q.bosque], ['arcenDesierto', q.desierto * (0.75 + bultos(0, s, 11, 2, 4) * 0.4)], ['arcenNieve', q.nieve], ['arcenCiudad', q.ciudad], ['arcenPuerto', q.centro + q.puerto], ['arcenAlta', q.alta * (0.8 + bultos(0, s, 11, 2, 4) * 0.4)], ['arcenPinar', q.pinar * (0.75 + bultos(0, s, 11, 2, 4) * 0.5)]] as const) {
      const t = TONOS[k]!;
      tono.r += t.r * w; tono.g += t.g * w; tono.b += t.b * w;
    }
    for (const x of [-14, -CARRETERA.bordeAsfalto, CARRETERA.bordeAsfalto, 14]) suelo.punto(x, -0.03, s, inicio, arriba, tono, q, 1, 0, 0);
    if (i < PASOS) for (const a of [i * 4, i * 4 + 2]) suelo.indices.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
  }
  return suelo.malla();
}

/** Tierra pedregosa, barro cuarteado en las hoyas y arenisca donde hay pendiente. */
function colorDesierto(): THREE.Node<'vec3'> {
  // Un número entero de repeticiones por vuelta: en la salida no hay costura.
  const n = Math.round(VIA.largo / 5.5);
  const cuanto = attribute<'vec4'>('costa', 'vec4');
  const tierra = texture(foto(tierraDesierto, { repetir: true, nitidez: 6 }), uv()).rgb;
  const barro = texture(foto(barroUrl, { repetir: true, nitidez: 4 }), uv().mul(vec2(1.37, Math.round(n * 1.37) / n))).rgb;
  const roca = texture(foto(canonUrl, { repetir: true, nitidez: 2 }), cuanto.zw).rgb;
  const a = smoothstep(0.4, 0.75, cuanto.x.add(barro.g.sub(tierra.g).mul(1.2)));
  const b = smoothstep(0.4, 0.62, cuanto.y.add(roca.r.sub(0.25).mul(0.9)));
  const suelo = mix(tierra, barro, a);
  // Vetas claras y oscuras en la piedra, siempre a la misma altura.
  const vetas = cuanto.w.mul(11 * 1.15).add(tierra.g.mul(3)).sin().mul(0.5).add(cuanto.w.mul(11 * 0.43).sin().mul(0.5));
  const piedra = mix(roca, vec3(luminance(roca)).mul(vec3(1.25, 1.02, 0.85)), 0.42).mul(vetas.mul(0.24).add(1.75));
  return mix(mix(suelo, vec3(luminance(suelo)).mul(vec3(1.12, 1, 0.84)), 0.42), piedra, b).mul(vertexColor().rgb);
}

/** Nieve lisa, nieve por la que asoma la hierba y roca en lo más empinado. */
function colorNieve(): THREE.Node<'vec3'> {
  const cuanto = attribute<'vec4'>('costa', 'vec4');
  const lisa = texture(foto(nieveUrl, { repetir: true, nitidez: 6 }), uv()).rgb;
  const rala = texture(foto(nieveHierba, { repetir: true, nitidez: 6 }), uv().mul(0.83)).rgb;
  const roca = luminance(texture(foto(rocaUrl, { repetir: true, nitidez: 2 }), cuanto.zw).rgb);
  const a = smoothstep(0.62, 1, cuanto.x.add(rala.g.oneMinus().mul(0.35)));
  const b = smoothstep(0.55, 0.72, cuanto.y.add(roca.sub(0.1).mul(1.6)));
  return mix(mix(lisa, rala, a), vec3(roca).mul(vec3(1.5, 1.6, 1.8)), b).mul(vertexColor().rgb);
}

/** Hierba seca, tierra y roca fotografiadas. Se mezclan por el relieve de cada foto, no con un borde difuminado. */
function colorCosta(): THREE.Node<'vec3'> {
  const cuanto = attribute<'vec4'>('costa', 'vec4');
  const hierba = texture(foto(hierbaUrl, { repetir: true, nitidez: 4 }), uv()).rgb;
  const tierra = texture(foto(tierraUrl, { repetir: true, nitidez: 4 }), uv()).rgb;
  const roca = texture(foto(rocaUrl, { repetir: true, nitidez: 2 }), cuanto.zw).rgb;
  const a = smoothstep(0.32, 0.62, cuanto.x.add(tierra.g.sub(hierba.g.mul(0.62)).mul(1.6)));
  const b = smoothstep(0.34, 0.6, cuanto.y.add(roca.g.sub(0.1).mul(1.8)));
  return mix(mix(hierba, tierra, a), roca.mul(1.7), b).mul(vertexColor().rgb);
}

const suelto = (color: THREE.Node<'vec3'>) => {
  const m = conTunel(new THREE.MeshLambertNodeMaterial());
  m.colorNode = color;
  return m;
};

/** Cada ruta crea solo sus materiales: crear uno ya pide sus fotografías. */
function materialesCosta() {
  const costero = conTunel(new THREE.MeshLambertNodeMaterial());
  costero.colorNode = colorCosta();
  const suelo = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
  // Cuánto bosque hay y dónde cae su foto, que tiene otra escala.
  const monte = attribute<'vec4'>('monte', 'vec4');
  // En el bosque, la foto de un suelo de hojas y musgo; fuera, el color del terreno con su detalle.
  const hojas = texture(foto(sueloBosque, { repetir: true, nitidez: 8 }), monte.yz).rgb;
  const apagadas = mix(hojas, vec3(luminance(hojas)), 0.35);
  // En la ciudad, cemento liso.
  suelo.colorNode = mix(vec3(0.42), apagadas, monte.x).mul(vertexColor().rgb);
  // Donde un ambiente se convierte en otro hacen falta todas las fotos; en el resto, solo las suyas.
  const mezcla = conTunel(new THREE.MeshLambertNodeMaterial());
  mezcla.colorNode = mix(mix(colorCosta(), vec3(0.42).mul(vertexColor().rgb), monte.w), apagadas.mul(vertexColor().rgb), monte.x);
  return { costero, suelo, mezcla };
}
/** Hormigón en la ciudad y en los muelles; monte bajo y roca en el cabo y junto a los túneles. */
function materialUrbe() {
  const monte = attribute<'vec4'>('monte', 'vec4');
  const hormigon = texture(foto(hormigonUrl, { repetir: true, nitidez: 6 }), monte.yz).rgb;
  return suelto(mix(hormigon.mul(vertexColor().rgb), colorCosta(), smoothstep(0.35, 0.65, monte.x.add(luminance(hormigon).sub(0.2)))));
}
/** Prado de altura, grava y roca gris; bajo los árboles, hojas y musgo. */
function materialSierra() {
  const [cuanto, monte] = [attribute<'vec4'>('costa', 'vec4'), attribute<'vec4'>('monte', 'vec4')];
  const prado = texture(foto(pradoUrl, { repetir: true, nitidez: 6 }), uv()).rgb;
  // Repeticiones enteras en toda la vuelta: si no, en la salida se vería un corte.
  const n = Math.round(VIA.largo / 5.5);
  const grava = texture(foto(gravaUrl, { repetir: true, nitidez: 6 }), uv().mul(vec2(1.31, Math.round(n * 1.31) / n))).rgb;
  const roca = luminance(texture(foto(rocaUrl, { repetir: true, nitidez: 2 }), cuanto.zw).rgb);
  const hojas = texture(foto(sueloBosque, { repetir: true, nitidez: 8 }), monte.yz).rgb;
  const a = smoothstep(0.4, 0.72, cuanto.x.add(grava.g.sub(prado.g).mul(1.2)));
  const b = smoothstep(0.36, 0.62, cuanto.y.add(roca.sub(0.1).mul(1.8)));
  const suelo = mix(mix(prado, grava, a), mix(hojas, vec3(luminance(hojas)), 0.35), monte.x);
  return suelto(mix(suelo.mul(vertexColor().rgb), roca.mul(vec3(1.75, 1.72, 1.66)), b));
}
const materialesDesierto = () => ({
  desierto: suelto(colorDesierto()), nieve: suelto(colorNieve()), mezcla: suelto(mix(colorDesierto(), colorNieve(), attribute<'vec4'>('monte', 'vec4').x)),
});

/** Suelo de toda la vuelta, en trozos fijos. Solo se dibujan los cercanos. */
export class Terreno {
  readonly grupo = new THREE.Group();
  private readonly trozos: { mallas: THREE.Mesh[]; inicio: number; llano: THREE.Mesh | null }[] = [];

  constructor() {
    const dela = NOMBRE_RUTA === 'costa' ? materialesCosta() : null;
    const rompiente = materialEspuma();
    const unico = hay('centro') ? materialUrbe() : hay('pinar') ? materialSierra() : null;
    const suelos = dela || unico ? null : materialesDesierto();
    for (let i = 0; i < TROZOS; i++) {
      const inicio = i * LARGO_TROZO;
      const costa = Array.from({ length: PASOS + 1 }, (_, k) => pesos(inicio + (k / PASOS) * LARGO_TROZO).costa);
      const [toda, nada] = [costa.every((q) => q === 1), costa.every((q) => q === 0)];
      const nieve = Array.from({ length: PASOS + 1 }, (_, k) => pesos(inicio + (k / PASOS) * LARGO_TROZO).nieve);
      const material = unico ?? (dela ? (toda ? dela.costero : nada ? dela.suelo : dela.mezcla)
        : nieve.every((q) => q === 1) ? suelos!.nieve : nieve.every((q) => q === 0) ? suelos!.desierto : suelos!.mezcla);
      const partes = [arcenes(inicio), trozo(DERECHA, inicio)];
      const mallas: THREE.Mesh[] = [];
      if (toda) {
        const { pared, espuma } = ladoMar(inicio);
        partes.push(pared);
        const m = new THREE.Mesh(espuma, rompiente);
        m.renderOrder = 1;
        mallas.push(m);
      } else partes.push(trozo(IZQUIERDA, inicio));
      const ciudad = pesos(inicio + 1).ciudad === 1;
      for (const g of partes) {
        const m = new THREE.Mesh(g, material);
        m.receiveShadow = true;
        m.renderOrder = 2;
        mallas.push(m);
      }
      this.grupo.add(...mallas);
      this.trozos.push({ mallas, inicio, llano: ciudad ? mallas.at(-1)! : null });
    }
  }

  actualizar(s: number) {
    const m0 = ((s % VIA.largo) + VIA.largo) % VIA.largo;
    for (const { mallas, inicio, llano } of this.trozos) {
      const v = Math.ceil((s - DETRAS - inicio - LARGO_TROZO) / VIA.largo) * VIA.largo;
      const visible = inicio + v - s < VISTA;
      for (const m of mallas) {
        m.visible = visible;
        m.position.z = s - inicio - v;
      }
      // Desde la costa no se ve el llano de la ciudad, que asomaría por detrás del mar.
      if (llano && m0 < VIA.tuneles[0]![0]) llano.visible = false;
    }
  }
}
