import * as THREE from 'three/webgpu';
import { attribute, luminance, mix, smoothstep, texture, uv, vec3, vertexColor } from 'three/tsl';
import { conTunel } from '../ambiente/entorno';
import { pesos } from '../ambiente/zonas';
import { foto } from '../nucleo/fotos';
import { crearRuido, limitar } from '../nucleo/util';
import { COSTA } from '../trazado/trazado';
import { DELANTE, DETRAS } from './fila';
import { crearEspuma, MAR, materialEspuma } from './mar';
import hierbaUrl from '../recursos/decorado/hierba-costa.webp?url';
import rocaUrl from '../recursos/decorado/roca-costa.webp?url';
import tierraUrl from '../recursos/decorado/tierra-costa.webp?url';
import sueloBosque from '../recursos/decorado/suelo-bosque.webp?url';

/** Las ondas del terreno se repiten un número entero de veces por vuelta: no hay costura al volver a empezar. */
const PERIODO = COSTA.largo / 26;
const TROZOS = 30;
const LARGO_TROZO = COSTA.largo / TROZOS;
const PASOS = 74;
const DERECHA = [12, 13, 14, 15.5, 17.5, 20, 23, 27, 32, 38, 45, 54, 65, 78, 92, 107, 122, 138, 156, 180, 220];
const IZQUIERDA = DERECHA.map((x) => -x).reverse();
/** Hasta dónde llega el suelo llano de la ciudad. */
const LLANO = 150;

const suave = (t: number) => { const u = limitar(t, 0, 1); return u * u * (3 - 2 * u); };

const relieve = crearRuido(21);
/** Ruido que da la vuelta entera sin costura: `metros` es el tamaño de sus bultos. */
const bultos = (x: number, s: number, metros: number, octavas: number, sal = 0) => {
  const n = Math.round(COSTA.largo / metros);
  return relieve.fractal(x / metros + n + sal, (s / COSTA.largo) * n, octavas, n);
};
/** De 0 a 1: junto a las bocas de los túneles el terreno se allana hasta casar con la montaña. */
function abierto(s: number): number {
  const m = ((s % COSTA.largo) + COSTA.largo) % COSTA.largo;
  let n = 1;
  for (const [a, b] of COSTA.tuneles) n = Math.min(n, suave((Math.max(a - m, m - b) - 4) / 60));
  return n;
}
/** Lo que solo depende del avance. Se guardan los últimos cortes: cada uno se consulta muchas veces seguidas. */
interface Corte { libre: number; borde: number; roca: number; alto: number; entra: number; ancho: number }
const cortes = new Map<number, Corte>();
function corteEn(s: number): Corte {
  let c = cortes.get(s);
  if (c) return c;
  const m = ((s % COSTA.largo) + COSTA.largo) % COSTA.largo;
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
  if (p.ciudad) y += p.ciudad * (-0.12 + 0.2 * suave((l - 16) / 2) + Math.max(0, l - LLANO) * 0.2);
  if (p.bosque) {
    // A un lado sube la montaña; al otro baja una vaguada y detrás vuelve a subir: el mar no se ve.
    y += p.bosque * (x > 0
      ? -0.12 + Math.min(d * 0.36, 26 + d * 0.12) + onda * Math.min(d * 0.2, 9)
      : -0.12 - 6 * suave(d / 26) + 44 * suave((d - 34) / 120) + onda * Math.min(d * 0.13, 7));
  }
  // Bajo la montaña del primer túnel el suelo cae al mar: si no, el llano de la ciudad asomaría sobre el agua.
  const m = ((s % COSTA.largo) + COSTA.largo) % COSTA.largo;
  const [a0, b0] = COSTA.tuneles[0]!;
  if (x < -20 && m > a0 - 40 && m < b0) {
    const k = suave((m - a0 + 40) / 110) * suave((b0 - 6 - m) / 90);
    y += (Math.min(y, Math.max(acantilado(l - 14.1, s), -30) - 3) - y) * k;
  }
  return y;
}

const ruido = crearRuido(9);
const TONOS = Object.fromEntries(Object.entries({
  seca: 0xf6ecd2, verde: 0xb9b88c, quemada: 0xc8ae88, agujas: 0x9b9c80, musgo: 0x8aa26e, umbria: 0x6f6e62, monte: 0x3c4a2e, cemento: 0x5c5a60,
  arcenCosta: 0xd8cfc2, arcenBosque: 0x96917f, arcenCiudad: 0xa09a92,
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
    const vuelta = (metros: number) => (s / COSTA.largo) * Math.round(COSTA.largo / metros);
    this.p.push(x, y, inicio - s);
    this.n.push(normal.x, normal.y, normal.z);
    this.c.push(tono.r, tono.g, tono.b);
    this.uv.push(x / 5.5, vuelta(5.5));
    this.monte.push(q.bosque, x / 4.5, vuelta(4.5), q.ciudad);
    this.costa.push(tierra, roca, vuelta(11), pared / 11);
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
      if (q.bosque) {
        parcial.copy(TONOS.agujas!).lerp(TONOS.musgo!, limitar((m - 0.4) * 5, 0, 1)).lerp(TONOS.umbria!, pendiente * 0.5);
        // Ladera arriba, el color de un monte cubierto de árboles.
        parcial.lerp(TONOS.monte!, suave((Math.abs(x) - 34) / 50) * 0.9);
        tono.add(parcial.multiplyScalar(q.bosque));
      }
      if (q.ciudad) tono.add(parcial.copy(TONOS.cemento!).multiplyScalar(q.ciudad));
      const roca = limitar((0.86 - normal.y) * 6 + (bultos(x, s, 15, 2, 8) - 0.55) * 1.6, 0, 1) * suave((Math.abs(x) - 14) / 2);
      suelo.punto(x, y, s, inicio, normal, tono, q, pelada(x, s, pendiente), roca, y + Math.abs(x) * 0.45);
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
    const agua = MAR - COSTA.altura(s);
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
    for (const [k, w] of [['arcenCosta', q.costa * (0.8 + bultos(0, s, 11, 2, 4) * 0.4)], ['arcenBosque', q.bosque], ['arcenCiudad', q.ciudad]] as const) {
      const t = TONOS[k]!;
      tono.r += t.r * w; tono.g += t.g * w; tono.b += t.b * w;
    }
    for (const x of [-14, -9, 9, 14]) suelo.punto(x, -0.03, s, inicio, arriba, tono, q, 1, 0, 0);
    if (i < PASOS) for (const a of [i * 4, i * 4 + 2]) suelo.indices.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
  }
  return suelo.malla();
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

/** Suelo de toda la vuelta, en trozos fijos. Solo se dibujan los cercanos. */
export class Terreno {
  readonly grupo = new THREE.Group();
  private readonly trozos: { mallas: THREE.Mesh[]; inicio: number; llano: THREE.Mesh | null }[] = [];

  constructor() {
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
    const rompiente = materialEspuma();
    for (let i = 0; i < TROZOS; i++) {
      const inicio = i * LARGO_TROZO;
      const costa = Array.from({ length: PASOS + 1 }, (_, k) => pesos(inicio + (k / PASOS) * LARGO_TROZO).costa);
      const [toda, nada] = [costa.every((q) => q === 1), costa.every((q) => q === 0)];
      const material = toda ? costero : nada ? suelo : mezcla;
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
    const m0 = ((s % COSTA.largo) + COSTA.largo) % COSTA.largo;
    for (const { mallas, inicio, llano } of this.trozos) {
      const v = Math.ceil((s - DETRAS - inicio - LARGO_TROZO) / COSTA.largo) * COSTA.largo;
      const visible = inicio + v - s < DELANTE;
      for (const m of mallas) {
        m.visible = visible;
        m.position.z = s - inicio - v;
      }
      // Desde la costa no se ve el llano de la ciudad, que asomaría por detrás del mar.
      if (llano && m0 < COSTA.tuneles[0]![0]) llano.visible = false;
    }
  }
}
