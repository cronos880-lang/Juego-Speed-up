import * as THREE from 'three/webgpu';
import { attribute, luminance, mix, texture, uv, vec3, vertexColor } from 'three/tsl';
import { pesos } from '../ambiente/zonas';
import { foto } from '../nucleo/fotos';
import { crearRuido, limitar } from '../nucleo/util';
import { COSTA } from '../trazado/trazado';
import { DELANTE, DETRAS } from './fila';
import sueloBosque from '../recursos/decorado/suelo-bosque.webp?url';

/** Las ondas del terreno se repiten un número entero de veces por vuelta: no hay costura al volver a empezar. */
const PERIODO = COSTA.largo / 26;
const TROZOS = 30;
const LARGO_TROZO = COSTA.largo / TROZOS;
const PASOS = 74;
const DERECHA = [12, 13, 14, 15.5, 17.5, 20, 23, 27, 32, 38, 45, 54, 65, 80, 100, 130, 170, 220];
const IZQUIERDA = DERECHA.map((x) => -x).reverse();
/** Hasta dónde llega el suelo llano de la ciudad. */
const LLANO = 150;

const suave = (t: number) => { const u = limitar(t, 0, 1); return u * u * (3 - 2 * u); };

/** Altura del terreno a los lados, según el ambiente. A la izquierda de la costa solo hay acantilado. */
export function alturaTerreno(x: number, s: number): number {
  const p = pesos(s);
  const a = -(s / PERIODO) * Math.PI * 2;
  const l = Math.abs(x);
  const d = Math.max(0, l - 15);
  const onda = Math.sin(a * 2 + x * 0.05) * 0.5 + Math.sin(a * 5 + x * 0.11) * 0.28 + Math.sin(a * 9 - x * 0.17) * 0.16;
  let y = 0;
  if (p.costa) y += p.costa * (x > 0 ? -0.12 + d * 0.13 + onda * Math.min(d * 0.16, 9) : -0.12 - Math.min(Math.max(0, l - 13.9) * 1.42, 60));
  if (p.ciudad) y += p.ciudad * (-0.12 + 0.2 * suave((l - 16) / 2) + Math.max(0, l - LLANO) * 0.2);
  if (p.bosque) {
    // A un lado sube la montaña; al otro baja una vaguada y detrás vuelve a subir: el mar no se ve.
    y += p.bosque * (x > 0
      ? -0.12 + Math.min(d * 0.36, 26 + d * 0.12) + onda * Math.min(d * 0.2, 9)
      : -0.12 - 6 * suave(d / 26) + 44 * suave((d - 34) / 120) + onda * Math.min(d * 0.13, 7));
  }
  return y;
}

const ruido = crearRuido(9);
const TONOS = Object.fromEntries(Object.entries({
  seca: 0xa08a55, verde: 0x66703c, tierra: 0x85603f, agujas: 0x9b9c80, musgo: 0x8aa26e, umbria: 0x6f6e62, monte: 0x3c4a2e, cemento: 0x5c5a60,
  arcenCosta: 0xa5835f, arcenBosque: 0x96917f, arcenCiudad: 0xa09a92,
}).map(([k, v]) => [k, new THREE.Color(v)])) as Record<string, THREE.Color>;

function trozo(xs: readonly number[], inicio: number): THREE.BufferGeometry {
  const [p, n, c, uv, monte, indices]: number[][] = [[], [], [], [], [], []];
  const [normal, tono, parcial] = [new THREE.Vector3(), new THREE.Color(), new THREE.Color()];
  const vueltas = Math.round(COSTA.largo / 14);
  for (let i = 0; i <= PASOS; i++) {
    const s = inicio + (i / PASOS) * LARGO_TROZO;
    const q = pesos(s);
    for (const x of xs) {
      p!.push(x, alturaTerreno(x, s), inicio - s);
      normal.set(alturaTerreno(x - 0.5, s) - alturaTerreno(x + 0.5, s), 1, alturaTerreno(x, s + 0.5) - alturaTerreno(x, s - 0.5)).normalize();
      n!.push(normal.x, normal.y, normal.z);
      const m = ruido.fractal((x / PERIODO) * 16 + 64, (s / PERIODO) * 16, 3, 16);
      tono.setRGB(0, 0, 0);
      const pendiente = limitar((0.93 - normal.y) * 9, 0, 1);
      if (q.costa) {
        // Hierba en lo llano, tierra en las pendientes y junto a la carretera.
        parcial.copy(TONOS.seca!).lerp(TONOS.verde!, limitar((m - 0.42) * 4, 0, 1));
        parcial.lerp(TONOS.tierra!, pendiente * 0.8 + limitar((14.5 - Math.abs(x)) / 2.5, 0, 1) * 0.54);
        tono.add(parcial.multiplyScalar(q.costa));
      }
      if (q.bosque) {
        parcial.copy(TONOS.agujas!).lerp(TONOS.musgo!, limitar((m - 0.4) * 5, 0, 1)).lerp(TONOS.umbria!, pendiente * 0.5);
        // Ladera arriba, el color de un monte cubierto de árboles.
        parcial.lerp(TONOS.monte!, suave((Math.abs(x) - 34) / 50) * 0.9);
        tono.add(parcial.multiplyScalar(q.bosque));
      }
      if (q.ciudad) tono.add(parcial.copy(TONOS.cemento!).multiplyScalar(q.ciudad));
      c!.push(tono.r, tono.g, tono.b);
      uv!.push(x / 14, (s / COSTA.largo) * vueltas);
      monte!.push(q.bosque, x / 4.5, (s / COSTA.largo) * Math.round(COSTA.largo / 4.5), q.ciudad);
    }
  }
  const w = xs.length;
  for (let i = 0; i < PASOS; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      indices!.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  return montar(p!, n!, c!, uv!, monte!, indices!);
}

/** Franja entre el asfalto y el terreno: tierra, agujas de pino o cemento. */
function arcenes(inicio: number): THREE.BufferGeometry {
  const [p, n, c, uv, monte, indices]: number[][] = [[], [], [], [], [], []];
  const tono = new THREE.Color();
  for (let i = 0; i <= PASOS; i++) {
    const s = inicio + (i / PASOS) * LARGO_TROZO;
    const q = pesos(s);
    tono.setRGB(0, 0, 0);
    for (const [k, w] of [['arcenCosta', q.costa], ['arcenBosque', q.bosque], ['arcenCiudad', q.ciudad]] as const) {
      const t = TONOS[k]!;
      tono.r += t.r * w; tono.g += t.g * w; tono.b += t.b * w;
    }
    for (const [x, u] of [[-14, 0], [-9, 1], [9, 0], [14, 1]] as const) {
      p!.push(x, -0.03, inicio - s);
      n!.push(0, 1, 0);
      c!.push(tono.r, tono.g, tono.b);
      uv!.push(u, (s / COSTA.largo) * Math.round(COSTA.largo / 4));
      monte!.push(q.bosque, x / 4.5, (s / COSTA.largo) * Math.round(COSTA.largo / 4.5), q.ciudad);
    }
    if (i < PASOS) for (const a of [i * 4, i * 4 + 2]) indices!.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
  }
  return montar(p!, n!, c!, uv!, monte!, indices!);
}

function montar(p: number[], n: number[], c: number[], uv: number[], monte: number[], indices: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('monte', new THREE.Float32BufferAttribute(monte, 4));
  g.setIndex(indices);
  return g;
}

/** Suelo de toda la vuelta, en trozos fijos. Solo se dibujan los cercanos. */
export class Terreno {
  readonly grupo = new THREE.Group();
  private readonly trozos: { mallas: THREE.Mesh[]; inicio: number }[] = [];

  constructor(detalle: THREE.Texture) {
    const suelo = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    // Cuánto bosque hay y dónde cae su foto, que tiene otra escala.
    const monte = attribute<'vec4'>('monte', 'vec4');
    // En el bosque, la foto de un suelo de hojas y musgo; fuera, el color del terreno con su detalle.
    const hojas = texture(foto(sueloBosque, { repetir: true, nitidez: 8 }), monte.yz).rgb;
    const apagadas = mix(hojas, vec3(luminance(hojas)), 0.35);
    // En la ciudad, cemento liso.
    suelo.colorNode = mix(mix(texture(detalle, uv()).rgb, vec3(0.42), monte.w), apagadas, monte.x).mul(vertexColor().rgb);
    for (let i = 0; i < TROZOS; i++) {
      const inicio = i * LARGO_TROZO;
      const partes = [arcenes(inicio), trozo(DERECHA, inicio)];
      // En la costa, a la izquierda solo está el mar.
      if (Array.from({ length: PASOS + 1 }, (_, k) => pesos(inicio + (k / PASOS) * LARGO_TROZO).costa).some((q) => q < 1)) partes.push(trozo(IZQUIERDA, inicio));
      const mallas = partes.map((g) => {
        const m = new THREE.Mesh(g, suelo);
        m.receiveShadow = true;
        this.grupo.add(m);
        return m;
      });
      this.trozos.push({ mallas, inicio });
    }
  }

  actualizar(s: number) {
    for (const { mallas, inicio } of this.trozos) {
      const v = Math.ceil((s - DETRAS - inicio - LARGO_TROZO) / COSTA.largo) * COSTA.largo;
      const visible = inicio + v - s < DELANTE;
      for (const m of mallas) {
        m.visible = visible;
        m.position.z = s - inicio - v;
      }
    }
  }
}
