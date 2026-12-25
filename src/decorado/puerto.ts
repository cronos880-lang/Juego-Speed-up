import * as THREE from 'three/webgpu';
import { attribute, mix, texture, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enTunel, pesos } from '../ambiente/zonas';

import { foto } from '../nucleo/fotos';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar, modulo } from '../nucleo/util';
import { VIA } from '../trazado/rutas';
import { BROTES, FRONDOSO, materialArboles, siluetaBrote, siluetaFrondoso } from './arboles';
import { siembra, verde } from './bosque';
import { type Anadir, type Colocar, DELANTE, Fila, quitar } from './fila';
import { MAR } from './mar';
import { alturaTerreno } from './terreno';
import { abierto, agreste, bultos, MUELLE, puente, PUENTE } from './relieve';
import chapaUrl from '../recursos/decorado/chapa-nave.webp?url';
import contenedoresUrl from '../recursos/decorado/contenedores.webp?url';
import ladrilloUrl from '../recursos/decorado/ladrillo-nave.webp?url';

const dentro = (s: number) => modulo(s, VIA.largo);
/** Explanada del puerto: ni túnel, ni puente, ni cabo. */
const enMuelle = (s: number, margen: number) => pesos(s).puerto === 1 && !enTunel(s, margen) && dentro(s) < PUENTE[0] - margen + 40 && puente(s) === 0;
/** Altura del agua junto al muelle, medida desde la calzada. */
const AGUA = MAR - VIA.altura(3400);

/** Metros de la vuelta en los que hay cada cosa. */
const BARCOS = [2780, 3386, 3882] as const;
/** Lejos del puente de mando de cada barco, que está 56 m por detrás de su centro. */
const GRUAS = [2745, 2815, 3355, 3400, 3445, 3855, 3900, 3950] as const;
const NAVES = [2735, 3530, 3600, 3670, 3740] as const;
const DEPOSITOS = [3010, 3040, 3070, 3560, 3595, 3630, 4040, 4075, 4110] as const;
const TORRES = [4490, 4950] as const;

/** Coloca algo solo en unos sitios contados. `adelanto`: metros entre el punto de la geometría que manda y el sitio; así lo largo no desaparece al pasar su centro. */
const PASO = 5;
const enSitios = (sitios: readonly number[], adelanto: number, poner?: (k: number, m: THREE.Matrix4, tinte: THREE.Color, datos: THREE.Vector2) => void): Colocar => {
  const donde = new Map(sitios.map((s, k) => [Math.round((s + adelanto) / PASO), k]));
  return (i, m, _, tinte, datos) => {
    const k = donde.get(modulo(i, VIA.largo / PASO));
    if (k === undefined) return quitar(m);
    poner?.(k, m, tinte, datos);
  };
};
/** Lo que sobresale por delante de su punto de apoyo se coloca antes de que se vea su principio. */
const alcance = (largo: number) => DELANTE + 60 + largo;

// --- Contenedores ---
const [LARGO, ALTO, ANCHO] = [12.19, 2.59, 2.44];
/** Pinturas de naviera, algo comidas por el sol. */
const PINTURAS = [0x8a2a1e, 0x1f4a7a, 0x2c6b4a, 0xb8641e, 0x6e7a84, 0x14324f, 0xc4b8a0, 0x7a1f2c, 0x2f7f8c, 0xd0a12a].map((c) => { const t = new THREE.Color(c); return t.lerp(new THREE.Color().setScalar((t.r + t.g + t.b) / 3), 0.22); });

/** Un contenedor con sus fotos: costados a ±X, puertas a ±Z y techo. `datos` lleva el rótulo y el color. */
function contenedor(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(ANCHO, ALTO, LARGO).translate(0, ALTO / 2, 0);
  const t = g.getAttribute('uv');
  const costado = new Float32Array(t.count);
  for (let i = 0; i < t.count; i++) {
    const cara = Math.floor(i / 4);
    const [a, b] = [0.004 + t.getX(i) * 0.992, 0.008 + t.getY(i) * 0.984];
    if (cara < 2) { t.setXY(i, a, 1 - ((1 - b) * 220) / 1024); costado[i] = 1; }
    else if (cara < 4) t.setXY(i, 0.25 + b * 0.75, 1 - (660 + a * 272) / 1024);
    else t.setXY(i, a * 0.25, 1 - (660 + (1 - b) * 272) / 1024);
  }
  g.setAttribute('costado', new THREE.BufferAttribute(costado, 1));
  return g;
}

function materialContenedor(): THREE.Material {
  const m = new THREE.MeshLambertNodeMaterial();
  const cual = attribute<'vec2'>('datos', 'vec2');
  const paleta = uniformArray(PINTURAS.map((c) => new THREE.Vector3(c.r, c.g, c.b)), 'vec3');
  const pintura = varying(vec3(paleta.element(cual.y.add(0.5).toInt()) as unknown as THREE.Node<'vec3'>));
  const donde = varying(uv().sub(vec2(0, attribute<'float'>('costado', 'float').mul(cual.x).mul(220 / 1024))));
  const t = texture(foto(contenedoresUrl, { nitidez: 8 }), donde);
  m.colorNode = t.rgb.mul(mix(vec3(1), pintura.mul(1.7), t.a));
  return m;
}

const alAzar = (azar: () => number, datos: THREE.Vector2) => datos.set(Math.floor(azar() * 3), Math.floor(azar() * PINTURAS.length));

/** Patio de contenedores: calles de pilas con pasillos entre ellas. `x0`: la primera fila. */
function patio(lado: 1 | -1, x0: number, filas: number, pisos: number, sal: number, hay: (s: number) => boolean): Colocar {
  const n = filas * pisos;
  const paso = 13;
  const sep = paso / n;
  return (i, m, azar, _, datos) => {
    const [bahia, k] = [Math.floor(i / n), modulo(i, n)];
    const [fila, piso] = [Math.floor(k / pisos), k % pisos];
    const s = bahia * paso;
    // Cada cinco pilas, un pasillo para los camiones.
    const alto = 1 + Math.floor(Math.min(0.999, Math.max(0, bultos(fila * 9 + x0, s, 31, 2, sal) * 1.9 - 0.42)) * pisos);
    if (modulo(bahia + sal, 6) === 0 || piso >= alto || !hay(s)) return quitar(m);
    const [dx, dz] = [azar() * 0.12, (azar() - 0.5) * 0.25];
    if (azar() < 0.5) m.makeRotationY(Math.PI);
    m.setPosition(lado * (x0 + fila * (ANCHO + 0.25) + dx), piso * ALTO - 0.05, i * sep - s + dz);
    alAzar(azar, datos);
  };
}

// --- Grúas de muelle ---
/** Pórtico que cruza la carretera, con la pluma tendida sobre el barco. */
function grua(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [];
  const [BLANCO, GRIS, OSCURO] = [0xffffff, 0xb9bdc2, 0x3a3e44];
  const viga = (w: number, h: number, l: number, x: number, y: number, z: number, c = BLANCO) => p.push(pintar(caja(w, h, l, x, y, z), c));
  /** Barra entre dos puntos. */
  const barra = (a: THREE.Vector3Tuple, b: THREE.Vector3Tuple, g: number, c = BLANCO) => {
    const [u, v] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const d = v.clone().sub(u);
    const giro = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    p.push(pintar(new THREE.BoxGeometry(g, d.length(), g).applyQuaternion(giro).translate(...u.add(v).multiplyScalar(0.5).toArray()), c));
  };
  const [X, Z, T] = [19, 8.5, 36];
  for (const x of [-X, X]) {
    for (const z of [-Z, Z]) {
      viga(1.3, T, 1.3, x, T / 2, z);
      viga(1.5, 1.1, 5.4, x, 0.95, z, OSCURO);
      for (const d of [-1.9, -0.65, 0.65, 1.9]) p.push(pintar(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 10).rotateZ(Math.PI / 2).translate(x, 0.42, z + d), 0x1b1b1d));
    }
    viga(1.1, 1.5, Z * 2, x, 3, 0);
    viga(1, 1.6, Z * 2, x, 13.5, 0);
    viga(1, 1.4, Z * 2, x, T - 0.8, 0);
    barra([x, 14, -Z], [x, T - 1.5, Z], 0.6);
  }
  for (const z of [-Z, Z]) {
    viga(X * 2, 1.9, 1.2, 0, 13.6, z);
    viga(X * 2, 1.5, 1.1, 0, T - 0.6, z);
    barra([-X, 14.4, z], [0, T - 1.2, z], 0.55);
    barra([X, 14.4, z], [0, T - 1.2, z], 0.55);
  }
  // Pluma sobre el agua y contrapluma hacia tierra.
  for (const z of [-2.7, 2.7]) {
    viga(104, 2.2, 0.9, -16, T + 1.6, z);
    viga(104, 0.12, 0.9, -16, T + 3.6, z + Math.sign(z) * 1.2, GRIS);
  }
  for (let x = -66; x <= 34; x += 10) viga(0.5, 0.5, 5.4, x, T + 1.7, 0);
  for (const z of [-3.4, 3.4]) {
    barra([-X, T, z], [-X + 3, T + 21, z * 0.5], 0.9);
    barra([X - 6, T, z], [-X + 3, T + 21, z * 0.5], 0.6);
    for (const x of [-64, -42]) barra([-X + 3, T + 20.6, z * 0.5], [x, T + 2.6, z * 0.8], 0.26, GRIS);
    barra([-X + 3, T + 20.6, z * 0.5], [33, T + 2.6, z * 0.8], 0.26, GRIS);
  }
  viga(1.2, 1.2, 4, -X + 3, T + 21, 0);
  // Sala de máquinas, cabina y carro con su contenedor colgado.
  viga(15, 5.4, 7.4, 22, T + 5.4, 0, 0xe6e6e2);
  viga(15.4, 0.4, 7.8, 22, T + 8.3, 0, GRIS);
  viga(6, 1.2, 6.4, -40, T + 0.1, 0, OSCURO);
  viga(2.6, 2.7, 2.6, -36.6, T - 2.2, 1.8, 0xe6e6e2);
  viga(2.7, 1.2, 2.2, -36.6, T - 2.1, 1.8, 0x1c2a36);
  for (const [x, z] of [[-41, -3], [-39, -3], [-41, 3], [-39, 3]] as const) viga(0.09, 8.8, 0.09, x, T - 4.8, z, OSCURO);
  viga(2.5, 0.5, 12, -40, T - 9.2, 0, 0xd8b21c);
  // Escaleras en zigzag por una pata.
  for (let k = 0; k < 7; k++) {
    const y = 3 + k * 4.6;
    viga(1.7, 0.12, 1.3, X + 1.4, y, k % 2 ? Z - 0.6 : -Z + 0.6, GRIS);
    if (k < 6) barra([X + 1.4, y, k % 2 ? Z - 1 : -Z + 1], [X + 1.4, y + 4.6, k % 2 ? -Z + 1 : Z - 1], 0.42, GRIS);
  }
  return unir(p);
}

// --- Barcos ---
const [ESLORA, MANGA] = [172, 31];
/** Buque portacontenedores amarrado, con la proa hacia delante. El origen queda en la proa: así se ve entero hasta que se rebasa. */
function casco(): THREE.BufferGeometry {
  const [p, c, indices]: number[][] = [[], [], []];
  const cortes = 34;
  /** Alturas sobre el agua con el color que empieza en cada una. */
  const niveles: readonly [number, number][] = [[-2, 0x6e1f1a], [1.3, 0x6e1f1a], [1.3, 0x18324f], [9.3, 0x18324f], [9.3, 0xe8e8e4], [10, 0xe8e8e4], [10, 0x18324f], [12, 0x18324f]];
  const tono = new THREE.Color();
  for (let i = 0; i <= cortes; i++) {
    const t = i / cortes;
    for (const [y, color] of niveles) {
      // La proa se afila abajo y se abre arriba; la popa se recoge un poco.
      const proa = Math.min(1, Math.max(0, t * ESLORA + (y / 12) * 10) / 34);
      const popa = Math.min(1, ((1 - t) * ESLORA + 12 + y * 1.5) / 24);
      const medio = (MANGA / 2) * Math.sin((proa * Math.PI) / 2) ** 0.75 * Math.sin((popa * Math.PI) / 2) ** 0.4;
      const alza = y > 10.5 ? 3 * Math.max(0, 1 - (t * ESLORA) / 26) ** 1.5 : 0;
      tono.set(color);
      for (const l of [-1, 1]) { p!.push(l * medio, AGUA + y + alza, t * ESLORA - (1 - t) * (y / 12) * 6); c!.push(tono.r, tono.g, tono.b); }
    }
  }
  const w = niveles.length * 2;
  for (let i = 0; i < cortes; i++) for (let j = 0; j < niveles.length - 1; j++) for (const l of [0, 1]) {
    const [a, b] = [i * w + j * 2 + l, (i + 1) * w + j * 2 + l];
    if (l) indices!.push(a, a + 2, b, a + 2, b + 2, b); else indices!.push(a, b, a + 2, a + 2, b, b + 2);
  }
  // Cubierta y espejo de popa.
  for (let i = 0; i < cortes; i++) { const [a, b] = [i * w + w - 2, (i + 1) * w + w - 2]; indices!.push(a, b, a + 1, a + 1, b, b + 1); }
  for (let j = 0; j < niveles.length - 1; j++) { const a = cortes * w + j * 2; indices!.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c!, 3));
  g.setIndex(indices!);
  const suelto = g.toNonIndexed();
  suelto.computeVertexNormals();
  const cubierta = AGUA + 12;
  const piezas: THREE.BufferGeometry[] = [suelto];
  const BLANCO = 0xeeeeea;
  const z = ESLORA - 30;
  piezas.push(pintar(caja(27, 22, 11, 0, cubierta + 11, z), BLANCO), pintar(caja(33, 2.8, 9, 0, cubierta + 23.4, z), BLANCO), pintar(caja(33.2, 1.3, 9.2, 0, cubierta + 23.6, z), 0x1a2733));
  for (let k = 0; k < 7; k++) for (const [w2, l2] of [[27.1, 8.4], [23, 11.1]] as const) piezas.push(pintar(caja(w2, 0.85, l2, 0, cubierta + 2 + k * 2.9, z), 0x26343f));
  piezas.push(pintar(caja(7, 13, 7, 0, cubierta + 14, z + 12), 0xc2401f), pintar(caja(7.1, 2.4, 7.1, 0, cubierta + 18.8, z + 12), 0x20242a));
  piezas.push(pintar(new THREE.CylinderGeometry(0.3, 0.5, 13, 8).translate(0, cubierta + 31, z), BLANCO), pintar(caja(6, 0.3, 0.3, 0, cubierta + 33, z), BLANCO));
  piezas.push(pintar(new THREE.CylinderGeometry(0.35, 0.6, 14, 8).translate(0, cubierta + 8, 13), 0xd8d2b8));
  return unir(piezas);
}

/** Carga de cubierta: bodegas de contenedores apilados, cada una a su altura. */
function carga(): THREE.BufferGeometry {
  const azar = crearAzar(907);
  const base = contenedor();
  const piezas: THREE.BufferGeometry[] = [];
  const A = 11;
  for (let z = 27; z < ESLORA - 40; z += LARGO + 1.3) {
    const media = 2 + Math.floor(azar() * 4);
    const altos = Array.from({ length: A }, () => Math.max(1, media - Math.floor(azar() * 1.6)));
    for (let k = 0; k < A; k++) for (let y = 0; y < altos[k]!; y++) {
      // Solo los que se ven: los de fuera y los de arriba.
      if (k > 0 && k < A - 1 && y < altos[k]! - 1 && y < altos[k - 1]! && y < altos[k + 1]! && azar() < 1) continue;
      const g = base.clone().translate((k - (A - 1) / 2) * (ANCHO + 0.06), AGUA + 12.4 + y * ALTO, z);
      const [r, c] = [Math.floor(azar() * 3), Math.floor(azar() * PINTURAS.length)];
      g.setAttribute('datos', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, () => [r, c]).flat(), 2));
      piezas.push(g);
    }
  }
  return mergeGeometries(piezas)!;
}

/** Nombre pintado en el costado. */
function nombre(): THREE.Material {
  const ctx = lienzo(1024, 128);
  ctx.fillStyle = '#18324f';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = '#f1f1ec';
  ctx.font = '700 124px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '26px';
  ctx.fillText('OCEÁNICA', 512, 68);
  const t = textura(ctx);
  t.anisotropy = 8;
  return new THREE.MeshLambertMaterial({ map: t });
}

// --- Naves ---
const NAVE = { largo: 60, fondo: 27, alto: 9.5, cumbrera: 13 };
/** Nave de chapa con zócalo de ladrillo, portones y tejado a dos aguas. Las fotos van a su tamaño real. */
function nave(): { chapa: THREE.BufferGeometry; ladrillo: THREE.BufferGeometry; detalles: THREE.BufferGeometry } {
  const { largo, fondo, alto, cumbrera } = NAVE;
  const cara = (pts: readonly THREE.Vector3Tuple[], uvs: readonly (readonly [number, number])[], color: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
    g.setIndex(pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2, 0, 2, 3, 0, 3, 4]);
    g.computeVertexNormals();
    return pintar(g, color);
  };
  const [L, F, Z] = [largo / 2, fondo / 2, 1.3];
  const lateral = (y0: number, y1: number, e: number, color: number) => [
    // Partido a lo largo: así sigue las curvas.
    ...Array.from({ length: 6 }, (_, k) => {
      const [a, b] = [-L + (k * largo) / 6, -L + ((k + 1) * largo) / 6];
      return cara([[-F, y0, a], [-F, y0, b], [-F, y1, b], [-F, y1, a]], [[a / e, y0 / e], [b / e, y0 / e], [b / e, y1 / e], [a / e, y1 / e]], color);
    }),
  ];
  const chapa = [...lateral(Z, alto, 5, 0xffffff)];
  const ladrillo = [...lateral(0, Z, 2.4, 0xffffff)];
  for (const l of [-1, 1]) {
    const pared: THREE.Vector3Tuple[] = [[-F, Z, l * L], [F, Z, l * L], [F, alto, l * L], [0, cumbrera, l * L], [-F, alto, l * L]];
    const orden = l > 0 ? pared : [...pared].reverse();
    chapa.push(cara(orden, orden.map(([x, y]) => [x / 5, y / 5] as const), 0xffffff));
    const pie: THREE.Vector3Tuple[] = [[-F, 0, l * L], [F, 0, l * L], [F, Z, l * L], [-F, Z, l * L]];
    const bajo = l > 0 ? pie : [...pie].reverse();
    ladrillo.push(cara(bajo, bajo.map(([x, y]) => [x / 2.4, y / 2.4] as const), 0xffffff));
  }
  for (const l of [-1, 1]) for (let k = 0; k < 6; k++) {
    const [a, b] = [-L - 0.4 + (k * (largo + 0.8)) / 6, -L - 0.4 + ((k + 1) * (largo + 0.8)) / 6];
    const [e, y] = [l * (F + 0.7), alto - 0.25];
    const p: THREE.Vector3Tuple[] = l < 0 ? [[e, y, a], [e, y, b], [0, cumbrera + 0.1, b], [0, cumbrera + 0.1, a]] : [[e, y, b], [e, y, a], [0, cumbrera + 0.1, a], [0, cumbrera + 0.1, b]];
    chapa.push(cara(p, p.map(([x, , z]) => [z / 5, Math.abs(x) / 5] as const), 0x9a9a9a));
  }
  const d: THREE.BufferGeometry[] = [];
  for (const z of [-20, 0, 20]) {
    d.push(pintar(caja(0.3, 5.4, 6.4, -F - 0.02, 2.7, z), 0x4c5258), pintar(caja(0.5, 0.35, 7, -F - 0.1, 5.55, z), 0x2c3034));
    for (let y = 0.3; y < 5.2; y += 0.5) d.push(pintar(caja(0.34, 0.06, 5.9, -F - 0.03, y, z), 0x6b7278));
    d.push(pintar(caja(2.2, 0.16, 7.4, -F - 1.2, 6, z), 0xd2d2cc));
    for (const l of [-1, 1]) d.push(pintar(caja(0.24, 1.1, 0.24, -F - 0.7, 0.55, z + l * 3.6), 0xd8a818));
  }
  // Franja de ventanas altas, canalón y extractores de la cumbrera.
  for (let z = -27; z <= 27; z += 6) d.push(pintar(caja(0.2, 1.3, 5.2, -F - 0.02, 7.6, z), 0x33444f));
  d.push(pintar(caja(0.35, 0.3, largo, -F - 0.7, alto - 0.3, 0), 0x7c8186));
  for (const z of [-22, -11, 0, 11, 22]) d.push(pintar(new THREE.CylinderGeometry(0.55, 0.7, 1.4, 10).translate(0, cumbrera + 0.7, z), 0xb4b8bb));
  return { chapa: mergeGeometries(chapa)!, ladrillo: mergeGeometries(ladrillo)!, detalles: unir(d) };
}

/** Depósito de combustible con su escalera de caracol. */
function deposito(): THREE.BufferGeometry {
  const [R, H] = [11, 14];
  const p = [
    pintar(new THREE.CylinderGeometry(R, R, H, 40, 1, true).translate(0, H / 2, 0), 0xffffff),
    pintar(new THREE.ConeGeometry(R, 1.4, 40).translate(0, H + 0.7, 0), 0xe4e4e0),
  ];
  for (let y = 2.3; y < H; y += 2.3) p.push(pintar(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.12, 40, 1, true).translate(0, y, 0), 0xb8b8b4));
  p.push(pintar(new THREE.TorusGeometry(R, 0.09, 5, 40).rotateX(Math.PI / 2).translate(0, H + 1, 0), 0x9a9d9f));
  for (let k = 0; k < 44; k++) {
    const a = Math.PI + k * 0.045;
    p.push(pintar(caja(1, 0.1, 0.5, R + 0.5, (k / 44) * H + 0.2, 0).rotateY(a), 0x8d9194));
    if (k % 3 === 0) p.push(pintar(caja(0.07, 1.1, 0.07, R + 0.95, (k / 44) * H + 0.75, 0).rotateY(a), 0x8d9194));
  }
  return unir(p);
}

// --- Puente ---
/** Altura de los mástiles y tirantes a cada lado. */
const MASTIL = 72;
const TIRANTES = 12;
const VANO = 212;
/** Mástil en H que abraza la calzada y sus tirantes en abanico. El origen queda en el último tirante por delante. */
function mastil(): THREE.BufferGeometry {
  const X = 17;
  const [HORMIGON, BLANCO] = [0xd9d6cf, 0xf2f2ee];
  const p: THREE.BufferGeometry[] = [];
  for (const l of [-1, 1]) {
    p.push(pintar(new THREE.CylinderGeometry(1.9, 2.9, MASTIL + 32, 4, 1).rotateY(Math.PI / 4).translate(l * X, (MASTIL - 32) / 2, 0), HORMIGON));
    p.push(pintar(caja(3.4, 1, 3.4, l * X, MASTIL + 0.4, 0), 0xbab7b0));
    for (let k = 1; k <= TIRANTES; k++) for (const d of [-1, 1]) {
      const [z, arriba] = [d * (12 + (k * (VANO - 12)) / TIRANTES), 34 + (k * (MASTIL - 38)) / TIRANTES];
      const [a, b] = [new THREE.Vector3(l * (X - 0.6), arriba, 0), new THREE.Vector3(l * 14.7, 0.4, z)];
      const v = b.clone().sub(a);
      const giro = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize());
      // Partido en tramos: el tablero sube y gira, y el tirante tiene que acabar en él.
      p.push(pintar(new THREE.CylinderGeometry(0.13, 0.13, v.length(), 5, 1, true).applyQuaternion(giro).translate(...a.add(b).multiplyScalar(0.5).toArray()), BLANCO));
    }
  }
  p.push(pintar(caja(X * 2, 3.2, 3.2, 0, -3.4, 0), HORMIGON), pintar(caja(X * 2, 3, 2.6, 0, 30, 0), HORMIGON), pintar(caja(X * 2, 2.6, 2.4, 0, MASTIL - 5, 0), HORMIGON));
  return unir(p).translate(0, 0, VANO);
}

/** Canto del tablero, barandilla y pie de los tirantes, cada 8 m. */
function tablero(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [pintar(caja(29, 0.5, 8, 0, -2.2, -4), 0x8e8b86)];
  for (const l of [-1, 1]) {
    p.push(pintar(caja(1.1, 2.3, 8, l * 14.7, -0.95, -4), 0xc9c6bf));
    for (const y of [0.55, 0.85, 1.2]) p.push(pintar(caja(0.07, 0.07, 8, l * 14.35, y, -4), 0xe2e3e2));
    for (const z of [-1, -3, -5, -7]) p.push(pintar(caja(0.09, 1.05, 0.09, l * 14.35, 0.68, z), 0xe2e3e2));
  }
  return unir(p);
}

/** Muelle comercial, puente colgado y cabo. */
export function crearPuerto(anadir: Anadir) {
  const solido = new THREE.MeshLambertMaterial({ vertexColors: true });
  const pintura = materialContenedor();
  const caja40 = contenedor();
  const vagon = { datos: true };

  const cerradas = (s: number) => { const m = dentro(s); return m > 2850 && m < 3275; };
  const cerca = (sitios: readonly number[], s: number, d: number) => sitios.some((q) => Math.abs(q - dentro(s)) < d);
  // Junto al túnel el suelo todavía es la falda de la montaña.
  const llano = (s: number) => enMuelle(s, 30) && abierto(s) === 1;
  const libre = (s: number) => llano(s) && !cerca(NAVES, s, 40);
  anadir(new Fila(caja40, pintura, 13 / 15, patio(1, 23.5, 3, 5, 3, libre), alcance(0), vagon), { sombra: true });
  anadir(new Fila(caja40, pintura, 13 / 15, patio(1, 52, 3, 5, 8, (s) => llano(s) && !cerca(DEPOSITOS, s, 26)), alcance(0), vagon));
  // En las curvas cerradas también los hay del lado del agua: se corre entre dos paredes.
  anadir(new Fila(caja40, pintura, 13 / 6, patio(-1, 17.4, 2, 3, 5, (s) => enMuelle(s, 24) && cerradas(s)), undefined, vagon), { sombra: true });

  const COLOR_GRUA = [0x3f6a8c, 0xa9402c, 0xdedcd4].map((c) => new THREE.Color(c));
  anadir(new Fila(grua(), solido, PASO, enSitios(GRUAS, 0, (k, _, tinte) => { tinte.copy(COLOR_GRUA[k < 2 ? 0 : k < 5 ? 1 : 2]!); }), alcance(150), { tenir: true }), { sombra: true });
  anadir(new Fila(caja40.clone().translate(-40, 24, 0), pintura, PASO, enSitios(GRUAS, 0, (k, _m, _t, datos) => { datos.set(k % 3, (k * 3) % PINTURAS.length); }), alcance(150), vagon));

  // El origen es la proa: el centro del barco queda media eslora más atrás.
  const x = -MUELLE - 2.2 - MANGA / 2;
  const enBarcos = enSitios(BARCOS.map((s) => Math.round(s / PASO) * PASO), Math.round(ESLORA / 2 / PASO) * PASO, (_, m) => { m.setPosition(x, 0, 0); });
  anadir(new Fila(casco(), solido, PASO, enBarcos, alcance(ESLORA)));
  anadir(new Fila(carga(), pintura, PASO, enBarcos, alcance(ESLORA)));
  anadir(new Fila(new THREE.PlaneGeometry(56, 5.6).rotateY(Math.PI / 2).translate(MANGA / 2 + 0.06, AGUA + 5.4, 84), nombre(), PASO, enBarcos, alcance(ESLORA)));

  const { chapa, ladrillo, detalles } = nave();
  const TONOS = [0x9fb4c0, 0xd6d2c4, 0x7c9a86, 0xb5553c, 0x8a97a4].map((c) => new THREE.Color(c));
  const enNaves = enSitios(NAVES, NAVE.largo / 2, (k, m, tinte) => { tinte.copy(TONOS[k]!); m.setPosition(24 + NAVE.fondo / 2, 0, NAVE.largo / 2); });
  const enNaves2 = enSitios(NAVES, NAVE.largo / 2, (_, m) => { m.setPosition(24 + NAVE.fondo / 2, 0, NAVE.largo / 2); });
  const pared = (url: string, fuerza: number) => new THREE.MeshLambertMaterial({ vertexColors: true, map: foto(url, { repetir: true, nitidez: 6 }), color: new THREE.Color().setScalar(fuerza) });
  anadir(new Fila(chapa, pared(chapaUrl, 1.35), PASO, enNaves, alcance(40), { tenir: true }), { sombra: true });
  anadir(new Fila(ladrillo, pared(ladrilloUrl, 1.2), PASO, enNaves2, alcance(40)));
  anadir(new Fila(detalles, solido, PASO, enNaves2, alcance(40)));
  anadir(new Fila(deposito(), solido, PASO, enSitios(DEPOSITOS, 0, (k, m, tinte) => { tinte.setScalar(k % 3 === 1 ? 0.86 : 0.98); m.setPosition(k > 2 && k < 6 ? 72 : 66, 0, 0); }), alcance(0), { tenir: true }));

  // Canto del muelle con sus norays, y los raíles de las grúas.
  const canto: THREE.BufferGeometry[] = [pintar(caja(0.7, 0.3, 8, -MUELLE + 0.3, 0.02, -4), 0xb9b5ab), pintar(caja(0.72, 0.31, 1.6, -MUELLE + 0.3, 0.02, -1), 0xd6a51a)];
  for (const l of [-19, 19]) canto.push(pintar(caja(0.16, 0.06, 8, l, -0.08, -4), 0x4e4a48));
  canto.push(pintar(new THREE.CylinderGeometry(0.2, 0.28, 0.6, 10).translate(-MUELLE + 1.1, 0.18, -5), 0x23262a), pintar(new THREE.CylinderGeometry(0.36, 0.3, 0.2, 10).translate(-MUELLE + 1.1, 0.55, -5), 0x23262a));
  anadir(new Fila(unir(canto), solido, 8, (i, m) => { if (!enMuelle(i * 8, 20) || !enMuelle(i * 8 + 8, 20)) quitar(m); }));

  // Torres de alumbrado.
  const torre: THREE.BufferGeometry[] = [pintar(new THREE.CylinderGeometry(0.22, 0.5, 30, 8).translate(0, 15, 0), 0x9ea3a7), pintar(caja(4.4, 0.3, 4.4, 0, 29.6, 0), 0x7d8286)];
  for (const a of [0, 1, 2, 3]) for (const d of [-1.3, 0, 1.3]) torre.push(pintar(caja(0.9, 0.7, 0.4, d, 30.3, 2.2).rotateY((a * Math.PI) / 2), 0xdfe3e6));
  anadir(new Fila(unir(torre), solido, 110, (i, m) => { const s = i * 110 + 20; if (llano(s)) m.setPosition(modulo(i, 2) || cerca(NAVES, s, 34) ? 21.4 : 49.5, 0, -20); else quitar(m); }, alcance(0)));

  const enPuente = (s: number) => puente(s) > 0.02;
  anadir(new Fila(tablero(), solido, 8, (i, m) => { if (!enPuente(i * 8) && !enPuente(i * 8 + 8)) quitar(m); }, alcance(0)));
  anadir(new Fila(mastil(), solido, PASO, enSitios(TORRES, Math.round(VANO / PASO) * PASO, (_, m) => { m.setPosition(0, 0, Math.round(VANO / PASO) * PASO - VANO); }), alcance(VANO * 2)), { sombra: true });

  crearVeleros(anadir, solido);

  // Pinos y arbustos del cabo y de las faldas de los túneles.
  const { coniferas, frondoso } = materialArboles();
  const monte = (cx: number, s: number) => (pesos(s).puerto === 1 && puente(s) === 0 && alturaTerreno(cx, s) > -1.5 ? agreste(s) ** 4 : 0);
  anadir(new Fila(siluetaBrote(), coniferas, 0.8, siembra({ separacion: 0.8, cerca: 17, lejos: 95, sal: 4, talla: [0.5, 1.15], plantas: BROTES, celda: 4, tenir: verde, hay: monte }), alcance(0), { tenir: true, datos: true }));
  anadir(new Fila(siluetaFrondoso(), frondoso, 0.6, siembra({ separacion: 0.6, cerca: 15.5, lejos: 80, sal: 7, talla: [0.4, 1.5], plantas: [FRONDOSO], tenir: verde, hay: monte }), alcance(0), { tenir: true, datos: true }));
}

/** Veleros en la bahía. */
function crearVeleros(anadir: Anadir, solido: THREE.Material) {
  const vela = (pts: readonly THREE.Vector3Tuple[], color: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...pts, ...[...pts].reverse()].flat(), 3));
    g.computeVertexNormals();
    return pintar(g, color);
  };
  const barco = unir([
    pintar(new THREE.CylinderGeometry(1.6, 0.9, 1.3, 8).scale(0.8, 1, 3.4).translate(0, 0.5, 0), 0xf4f4f0),
    pintar(new THREE.CylinderGeometry(0.07, 0.09, 13, 5).translate(0, 7, 0.4), 0xcfd2d4),
    vela([[0, 1.9, 0.6], [0.9, 1.9, 5], [0, 13, 0.6]], 0xffffff), vela([[0, 1.6, -5], [0.5, 1.8, 0], [0, 11.4, 0.2]], 0xf6f2e8),
  ]);
  anadir(new Fila(barco, solido, 23, (i, m, azar) => {
    const s = i * 23;
    const x = (azar() < 0.6 ? -1 : 1) * (70 + azar() * 230);
    if (azar() < 0.45 || dentro(s) < PUENTE[0] + 60 || dentro(s) > PUENTE[2] - 90) return quitar(m);
    m.makeRotationY(azar() * 6.28).setPosition(x, MAR - VIA.altura(s), 0);
  }, alcance(0)));
}
