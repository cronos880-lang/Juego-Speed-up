import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, floor, Fn, fract, If, mod, normalWorld, reflect, smoothstep, texture, uniform, uv, vec2, vec3, vertexColor } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hastaOjo, luzReflejada, lugar, pisado } from '../ambiente/entorno';
import { enTunel, pesos } from '../ambiente/zonas';
import { CARRETERA } from '../datos/ajustes';
import { foto } from '../nucleo/fotos';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar, modulo } from '../nucleo/util';
import { recto } from '../trazado/doblar';
import { hay, NOMBRE_RUTA, VIA } from '../trazado/rutas';
import { VistaTrafico } from '../trafico/modelos';
import type { Modelo } from '../trafico/trafico';
import { type Anadir, Fila, quitar } from './fila';
import comerciosUrl from '../recursos/decorado/comercios.webp?url';
import ventanasUrl from '../recursos/decorado/fachada-023-luz.webp?url';
import aceraUrl from '../recursos/decorado/acera.webp?url';

/** Altura de los comercios: a partir de ahí empieza la fachada. */
export const BAJOS = 4.4;
/** Metros de calle que ocupa un edificio. */
export const MANZANA = 30;
/** Distancia del eje de la calzada a los escaparates. */
export const FACHADA = 17.6;
/** Entre la valla de la carrera y el bordillo aparcan los coches. */
const BORDILLO = 14.5;
/** Media anchura de las calles que cruzan. */
const CRUCE = 9;
/** Manzanas ocupadas por una calle que cruza, contadas desde el principio del trazado. */
const CRUCES = new Set({
  costa: [79, 85, 90, 95, 100, 105, 110, 116], desierto: [], sierra: [],
  urbe: [6, 11, 17, 23, 28, 46, 51, 56, 62, 67, 72, 197, 204, 209, 214, 220, 226, 232, 237],
}[NOMBRE_RUTA] as number[]);

const urbano = (s: number) => { const p = pesos(s); return p.ciudad + p.centro; };
export const enCiudad = (s: number, margen: number) => urbano(s) > 0.5 && !enTunel(s, margen);
/** `s` del centro del cruce más cercano que esté a menos de `margen` metros. */
export function cruceCercano(s: number, margen: number): number | null {
  const m = modulo(s, VIA.largo);
  const k = Math.round(m / MANZANA);
  for (const j of [k, k - 1, k + 1]) if (CRUCES.has(j) && Math.abs(j * MANZANA - m) < margen) return j * MANZANA + s - m;
  return null;
}
const esCruce = (i: number) => cruceCercano(i * MANZANA, 1) !== null;

const ROTULOS: readonly [texto: string, fondo: string, tinta: string, letra: string][] = [
  ['BAR CENTRAL', '#1a0f0c', '#ffb35c', '700 46px "Barlow Condensed"'], ['Pizzería', '#5c1512', '#fff0d8', 'italic 700 46px Georgia, serif'],
  ['FARMACIA', '#0d3a26', '#d9ffe8', '600 44px "Barlow Condensed"'], ['Librería', '#1d2430', '#f3e6c8', '46px Georgia, serif'],
  ['CAFÉ', '#2a1a12', '#ffe0ae', '700 46px Georgia, serif'], ['FLORES', '#23301f', '#ffd9e6', 'italic 44px Georgia, serif'],
  ['DELICATESSEN', '#7a1a14', '#fff', '700 42px "Barlow Condensed"'], ['RELOJERÍA', '#101114', '#d8c08a', '40px Georgia, serif'],
  ['MODA', '#e9e6df', '#17171a', '600 48px "Barlow Condensed"'], ['Restaurante', '#14100f', '#ffcf8a', 'italic 44px Georgia, serif'],
  ['MERCADO 24 H', '#103a5c', '#fff', '700 42px "Barlow Condensed"'], ['Peluquería', '#33283a', '#f6e9ff', '42px Georgia, serif'],
  ['MÚSICA', '#17171a', '#ff6a55', '700 46px "Barlow Condensed"'], ['GALERÍA', '#dcd8d0', '#222', '40px Georgia, serif'],
  ['TINTORERÍA', '#12424a', '#eafcff', '600 42px "Barlow Condensed"'], ['Panadería', '#4a2f1a', '#ffe9c4', '700 42px Georgia, serif'],
];

/** Una lámina con todos los rótulos, dos por fila. */
function dibujarRotulos(): THREE.CanvasTexture {
  const ctx = lienzo(1024, 512);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ROTULOS.forEach(([texto, fondo, tinta, letra], i) => {
    const [x, y] = [(i % 2) * 512, Math.floor(i / 2) * 64];
    ctx.fillStyle = fondo;
    ctx.fillRect(x, y, 512, 64);
    ctx.font = letra;
    ctx.fillStyle = tinta;
    ctx.fillText(texto, x + 256, y + 34);
  });
  const t = textura(ctx);
  t.anisotropy = 8;
  return t;
}

let laminaComercios: THREE.Texture | undefined;
const fotoComercios = () => (laminaComercios ??= foto(comerciosUrl, { nitidez: 8, repetir: true }));

/** Metros recorridos, para que los reflejos queden quietos en la calle. */
const recorrido = uniform(0);
/** Cada cuántos metros se repiten a la vez escaparates (28 m) y ventanas (31 m). */
export const avanzarReflejos = (s: number) => { recorrido.value = modulo(s, 28 * 31); };

/**
 * Lo que se refleja en el asfalto mojado. No se dibuja la calle dos veces: se sigue el rayo reflejado hasta el plano
 * de las fachadas y se mira qué foto hay allí, borrosa. `liso`, de 0 a 1: rodadas y charcos brillan más.
 */
export const reflejosCalle = (humedad: THREE.Node<'float'>, liso: THREE.Node<'float'>) => Fn(() => {
  const luz = vec3(0).toVar();
  If(humedad.greaterThan(0.01), () => {
    const p = vec3(recto as unknown as THREE.Node<'vec3'>);
    const d = p.sub(cameraPosition).normalize().toVar();
    const lado = d.x.sign();
    const t = lado.mul(FACHADA).sub(p.x).div(d.x.abs().max(0.004).mul(lado)).toVar();
    const y = d.y.negate().mul(t).toVar();
    const s = p.z.add(d.z.mul(t)).negate().add(recorrido).toVar();
    const tienda = texture(fotoComercios(), vec2(s.div(28), y.div(3.6).clamp(0.05, 0.95).div(LAMINA[1]))).level(float(5.2)).rgb.mul(smoothstep(3.4, 4.4, y).oneMinus()).mul(1.5);
    const ventanas = texture(foto(ventanasUrl, { repetir: true }), vec2(s.div(31), y.div(31))).level(float(4.4)).rgb.mul(smoothstep(4.4, 6, y)).mul(smoothstep(40, 90, y).oneMinus()).mul(1.3);
    const rasante = d.y.abs().oneMinus().pow(5).mul(0.34).add(0.02);
    luz.assign(tienda.add(ventanas).mul(rasante).mul(liso).mul(t.div(-90).exp()).mul(humedad));
  });
  return luz;
})();

/** Cuántas fotos de comercios hay en la lámina, a lo ancho y a lo alto. */
const LAMINA = [4, 3] as const;
/** Escaparate y rótulo que tocan a cada hueco: dependen del hueco y del edificio. */
const sorteo = (n: number) => floor(fract(attribute<'float'>('hueco', 'float').mul(0.6180339).add(attribute<'vec2'>('datos', 'vec2').x.mul(0.7548777)).add(0.013)).mul(n));

export function materialesComercio(): { escaparate: THREE.Material; rotulo: THREE.Material } {
  const escaparate = new THREE.MeshBasicNodeMaterial();
  const celda = sorteo(LAMINA[0] * LAMINA[1]);
  const interior = texture(fotoComercios(), vec2(mod(celda, LAMINA[0]).add(uv().x), floor(celda.div(LAMINA[0])).add(uv().y)).div(vec2(...LAMINA))).rgb;
  // De día el interior queda en penumbra y en el cristal se ve la acera de enfrente.
  escaparate.colorNode = hay('centro') ? interior.mul(0.5).add(luzReflejada(reflect(hastaOjo.negate(), normalWorld), lugar, 0).mul(hastaOjo.dot(normalWorld).abs().oneMinus().pow(3).mul(0.6).add(0.12))) : interior.mul(1.45);
  const rotulo = new THREE.MeshBasicNodeMaterial();
  const cual = sorteo(ROTULOS.length);
  rotulo.colorNode = texture(dibujarRotulos(), vec2(mod(cual, 2).add(uv().x).div(2), floor(cual.div(2)).add(uv().y).div(8))).rgb.mul(hay('centro') ? 0.62 : 1.05);
  return { escaparate, rotulo };
}

/** Lámina mirando hacia -X, con el número de hueco guardado en cada punto. */
function hoja(largo: number, alto: number, x: number, y: number, z: number, hueco: number, margen = 0.012): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(largo, alto).rotateY(-Math.PI / 2).translate(x, y, z);
  const t = g.getAttribute('uv');
  for (let i = 0; i < t.count; i++) t.setXY(i, margen + t.getX(i) * (1 - margen * 2), margen + t.getY(i) * (1 - margen * 2));
  g.setAttribute('hueco', new THREE.Float32BufferAttribute(Array(t.count).fill(hueco), 1));
  return g;
}

const TOLDOS = [0x5a1717, 0x1b3a2c, 0x1d2a44, 0x3a3430, 0x6b4a1e];

/**
 * Bajos de un edificio de frente `l`: escaparates hundidos entre pilastras, con zócalo, rótulo y algún toldo.
 * El hueco es de verdad: al pasar se nota que el interior queda detrás.
 */
export function comercios(w: number, l: number, z0: number, semilla: number, piedra: number): { solido: THREE.BufferGeometry[]; escaparates: THREE.BufferGeometry[]; rotulos: THREE.BufferGeometry[] } {
  const azar = crearAzar(semilla);
  const cara = -w / 2;
  const n = Math.max(1, Math.round(l / 7));
  const paso = l / n;
  const [solido, escaparates, rotulos]: THREE.BufferGeometry[][] = [[], [], []];
  // El fondo se mete medio metro; delante quedan pilastras, zócalo y dintel.
  solido.push(pintar(caja(w - 0.9, BAJOS, l, 0.45, BAJOS / 2, z0), 0x1b1a1b));
  solido.push(pintar(caja(0.75, 1.25, l, cara + 0.2, BAJOS - 0.5, z0), piedra));
  solido.push(pintar(caja(0.3, 0.16, l + 0.2, cara - 0.25, BAJOS + 0.1, z0), piedra, 1.25));
  for (let k = 0; k <= n; k++) solido.push(pintar(caja(0.7, BAJOS, 0.55, cara + 0.2, BAJOS / 2, z0 - l / 2 + Math.min(Math.max(k * paso, 0.28), l - 0.28)), piedra, 0.9));
  for (let k = 0; k < n; k++) {
    const z = z0 - l / 2 + (k + 0.5) * paso;
    const hueco = k + semilla * 5;
    solido.push(pintar(caja(0.35, 0.38, paso - 0.5, cara + 0.2, 0.19, z), piedra, 0.6));
    escaparates.push(hoja(paso - 0.5, 3.0, cara + 0.42, 1.85, z, hueco));
    rotulos.push(hoja(Math.min(paso - 1.1, 5), 0.62, cara - 0.2, BAJOS - 0.52, z, hueco, 0));
    if (azar() < 0.45) {
      const toldo = new THREE.PlaneGeometry(paso - 0.7, 1.35).rotateY(-Math.PI / 2).rotateZ(-1.05).translate(cara - 0.75, BAJOS - 1.45, z);
      solido.push(pintar(toldo, TOLDOS[Math.floor(azar() * TOLDOS.length)]!, 1.5));
      solido.push(pintar(toldo.clone().scale(1, 1, 1).translate(0, -0.01, 0), 0x1a1614));
    }
  }
  // En las esquinas con otra calle también hay escaparates.
  for (const l1 of [-1, 1]) {
    const z = z0 + l1 * (l / 2 + 0.02);
    solido.push(pintar(caja(w, 0.9, 0.3, 0, BAJOS - 0.45, z), piedra));
    solido.push(pintar(caja(w, 0.45, 0.24, 0, 0.22, z), piedra, 0.6));
    for (let k = 0; k <= 3; k++) solido.push(pintar(caja(0.6, BAJOS, 0.34, cara + 0.3 + (k * (w - 0.6)) / 3, BAJOS / 2, z), piedra, 0.9));
    for (let k = 0; k < 3; k++) escaparates.push(hoja((w - 0.6) / 3 - 0.6, 3.05, 0, 1.97, 0, k + semilla * 7 + (l1 > 0 ? 3 : 0)).rotateY((l1 * Math.PI) / 2).translate(cara + 0.3 + ((k + 0.5) * (w - 0.6)) / 3, 0, z + l1 * 0.02));
  }
  return { solido, escaparates, rotulos };
}

/** Escalera de incendios de hierro, colgada de una fachada de ladrillo. */
export function escaleraIncendios(w: number, alto: number, piso: number, z: number): THREE.BufferGeometry[] {
  const [hierro, x] = [0x221f20, -w / 2 - 0.62];
  const piezas: THREE.BufferGeometry[] = [];
  const pisos = Math.floor(alto / piso) - 1;
  for (let k = 0; k < pisos; k++) {
    const y = BAJOS + 0.55 + (k + 0.1) * piso;
    piezas.push(pintar(caja(1.15, 0.07, 5.2, x, y, z), hierro));
    for (const h of [0.5, 1]) piezas.push(pintar(caja(0.05, 0.05, 5.2, x - 0.55, y + h, z), hierro));
    for (const d of [-2.6, -1.3, 0, 1.3, 2.6]) piezas.push(pintar(caja(0.05, 1, 0.05, x - 0.55, y + 0.5, z + d), hierro));
    for (const d of [-2.6, 2.6]) piezas.push(pintar(caja(1.1, 0.05, 0.05, x, y + 1, z + d), hierro));
    if (k < pisos - 1) {
      const sube = k % 2 ? 1 : -1;
      const largo = Math.hypot(piso, 3.2);
      for (const d of [-0.28, 0.28]) piezas.push(pintar(new THREE.BoxGeometry(0.06, 0.14, largo).rotateX(-sube * Math.atan2(piso, 3.2)).translate(x + d, y + piso / 2, z), hierro));
    }
  }
  return piezas;
}

/** Tiras de asfalto con las mismas fotos que la calzada. `a` y `b`: extremos; cada tira copia un carril sin líneas pintadas. */
function asfaltar(tiras: readonly { x0: number; x1: number; s0: number; s1: number; alLado?: boolean }[], y: number, largoFirme: number): THREE.BufferGeometry {
  const [p, n, t, indices]: number[][] = [[], [], [], []];
  const u = (m: number) => (m + CARRETERA.valla) / (CARRETERA.valla * 2);
  tiras.forEach(({ x0, x1, s0, s1, alLado }) => {
    const cortes = 4;
    for (let i = 0; i <= cortes; i++) {
      const k = i / cortes;
      for (const j of [0, 1]) {
        const [x, s] = alLado ? [x0 + (x1 - x0) * k, s0 + (s1 - s0) * j] : [x0 + (x1 - x0) * j, s0 + (s1 - s0) * k];
        p!.push(x, y, -s);
        n!.push(0, 1, 0);
        t!.push(u(0.45 + j * 2.85), (alLado ? Math.abs(x) : s) / largoFirme);
      }
      if (i) { const v = p!.length / 3 - 4; indices!.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t!, 2));
  // Se mire como se mire la tira, siempre queda boca arriba.
  for (let i = 0; i < indices!.length; i += 3) {
    const [a, b, c] = [indices![i]!, indices![i + 1]!, indices![i + 2]!];
    const area = (p![b * 3]! - p![a * 3]!) * (p![c * 3 + 2]! - p![a * 3 + 2]!) - (p![b * 3 + 2]! - p![a * 3 + 2]!) * (p![c * 3]! - p![a * 3]!);
    if (area > 0) { indices![i + 1] = c; indices![i + 2] = b; }
  }
  g.setIndex(indices!);
  return g;
}

/** Suelo de la calle: carril de aparcamiento, bordillos, aceras, vallas y cruces. */
export function crearCalle(anadir: Anadir, firme: THREE.Material, largoFirme: number, solido: THREE.Material, trafico: THREE.Group) {
  const v = CARRETERA.valla;
  // Trozos de 6 m que empiezan 3 m después de cada múltiplo: así un cruce quita exactamente tres.
  const T = 6;
  const tramo = (margen: number, cruce: boolean) => (i: number, m: THREE.Matrix4) => {
    const s = i * T + 3;
    if (!enCiudad(s, margen) || (cruce && cruceCercano(s + T / 2, CRUCE) !== null)) return quitar(m);
    return void m.setPosition(0, 0, -3);
  };
  anadir(new Fila(asfaltar([-1, 1].map((l) => ({ x0: l * 8.95, x1: l * (BORDILLO + 0.05), s0: 0, s1: T })), 0.03, largoFirme), firme, T, tramo(0, false)));

  const acera = mergeGeometries([-1, 1].map((l) => {
    const ancho = FACHADA + 0.6 - BORDILLO;
    const g = new THREE.PlaneGeometry(ancho, T).rotateX(-Math.PI / 2).translate(l * (BORDILLO + ancho / 2), 0.16, -T / 2);
    const t = g.getAttribute('uv');
    for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * 0.9, t.getY(i) * 1.5);
    return g;
  }))!;
  anadir(new Fila(acera, pisado(texture(foto(aceraUrl, { repetir: true, nitidez: 8 }), uv()).rgb.mul(vec3(0.5, 0.48, 0.45))), T, tramo(0, true)));

  const borde: THREE.BufferGeometry[] = [];
  for (const l of [-1, 1]) {
    borde.push(pintar(caja(0.3, 0.17, T - 0.02, l * (BORDILLO + 0.1), 0.085, -T / 2), 0x8d8a88));
    // Vallas de carrera: tubo de acero, con patas.
    for (const z of [-1.5, -4.5]) {
      for (const y of [0.22, 0.6, 1.02]) borde.push(pintar(caja(0.045, 0.045, 2.9, l * (v + 0.08), y, z), 0xa9acb3));
      for (const d of [-1.45, -0.72, 0, 0.72, 1.45]) borde.push(pintar(caja(0.035, 1.02, 0.035, l * (v + 0.08), 0.51, z + d), 0x9a9da5));
      borde.push(pintar(caja(0.5, 0.04, 0.06, l * (v + 0.1), 0.03, z), 0x6d6f76));
    }
  }
  // Las vallas siguen en los cruces: el mundo físico también acaba ahí.
  const bordillos = unir(borde.filter((_, i) => i % 19 === 0));
  const vallas = unir(borde.filter((_, i) => i % 19 !== 0));
  anadir(new Fila(bordillos, pisado(vertexColor().rgb.mul(0.8)), T, tramo(0, true)));
  anadir(new Fila(vallas, solido, T, tramo(0, false), 330));
  crearLonas(anadir, tramo);

  crearCruces(anadir, firme, largoFirme, solido);
  crearAparcados(anadir, trafico);
}

/** Lonas de la carrera, atadas a algunas vallas. */
function crearLonas(anadir: Anadir, tramo: (margen: number, cruce: boolean) => (i: number, m: THREE.Matrix4) => void) {
  const ctx = lienzo(512, 128);
  const fondo = ctx.createLinearGradient(0, 0, 512, 0);
  fondo.addColorStop(0, '#e0480f');
  fondo.addColorStop(0.3, '#17151b');
  fondo.addColorStop(1, '#17151b');
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#f5f1ea';
  ctx.font = 'italic 700 86px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('SPEED-UP', 300, 68);
  const poner = tramo(0, false);
  for (const l of [-1, 1]) {
    const lona = new THREE.PlaneGeometry(2.8, 0.76).rotateY(-l * Math.PI / 2).translate(l * (CARRETERA.valla + 0.04), 0.62, -1.5);
    anadir(new Fila(lona, new THREE.MeshLambertMaterial({ map: textura(ctx) }), 6, (i, m, azar) => {
      azar();
      if ((l < 0 ? azar() : 1 - azar()) > 0.22) return quitar(m);
      return poner(i, m);
    }, 260));
  }
}

function crearCruces(anadir: Anadir, firme: THREE.Material, largoFirme: number, solido: THREE.Material) {
  const poner = (i: number, m: THREE.Matrix4) => { if (!esCruce(i) || !enCiudad(i * MANZANA, 20)) quitar(m); };
  const carriles = [-1, 1].flatMap((l) => [-9, -6, -3, 0, 3, 6].map((s, k) => ({ x0: l * BORDILLO, x1: l * 96, s0: k % 2 ? s : s + 3, s1: k % 2 ? s + 3 : s, alLado: true })));
  anadir(new Fila(asfaltar(carriles, 0.05, largoFirme), firme, MANZANA, poner));

  // Pasos de peatones, líneas de detención y eje de la calle que cruza.
  const pintura: THREE.BufferGeometry[] = [];
  const raya = (w: number, l: number, x: number, z: number, color = 0x8f8b83) => pintura.push(pintar(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(x, 0.02, z), color));
  for (const l of [-1, 1]) {
    for (let x = -8.4; x <= 8.41; x += 1.2) raya(0.6, 3.2, x, l * 11);
    raya(8.4, 0.45, -l * 4.4, l * 14.2);
    for (let z = -8; z <= 8; z += 1.2) pintura.push(pintar(new THREE.PlaneGeometry(2.6, 0.6).rotateX(-Math.PI / 2).translate(l * 16, 0.07, z), 0x85817a));
    pintura.push(pintar(new THREE.PlaneGeometry(60, 0.16).rotateX(-Math.PI / 2).translate(l * 50, 0.07, 0), 0xb98a2a));
  }
  anadir(new Fila(unir(pintura), pisado(vertexColor().rgb.mul(vec3(1.05, 1, 0.92)), { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), MANZANA, poner));

  // Calle cortada: tableros a rayas con su luz ámbar.
  const cortes: THREE.BufferGeometry[] = [];
  const luces: THREE.BufferGeometry[] = [];
  for (const l of [-1, 1]) for (const z of [-6.6, -2.2, 2.2, 6.6]) {
    const x = l * 18.5;
    for (let k = 0; k < 8; k++) cortes.push(pintar(caja(0.05, 0.28, 0.44, x, 1, z - 1.54 + k * 0.44), k % 2 ? 0xc9c6c0 : 0xb3230f));
    for (const d of [-1.3, 1.3]) cortes.push(pintar(caja(0.5, 1.05, 0.07, x, 0.52, z + d), 0x55555a));
    luces.push(pintar(caja(0.16, 0.2, 0.2, x, 1.28, z + 1.3), 0xffa21f, 2.6));
  }
  // Semáforos de brazo, uno por sentido, al otro lado del cruce.
  const discos = (x: number, z: number, cara: number, encendido: number) => {
    for (const [k, color] of [0xff2a16, 0xffae1c, 0x22ff9a].entries()) {
      const g = new THREE.CircleGeometry(0.13, 12);
      if (cara < 0) g.rotateY(Math.PI);
      g.translate(x, 6.72 - k * 0.36, z + cara * 0.19);
      if (k === encendido) luces.push(pintar(g, color, 3)); else cortes.push(pintar(g, color, 0.06));
    }
  };
  for (const l of [-1, 1]) {
    const z = -l * 13;
    cortes.push(pintar(new THREE.CylinderGeometry(0.1, 0.16, 7, 8).translate(l * (CARRETERA.valla + 0.75), 3.5, z), 0x3c3f42));
    cortes.push(pintar(caja(9.6, 0.13, 0.13, l * (CARRETERA.valla - 4), 6.95, z), 0x3c3f42));
    for (const x of [3.6, 7.6]) {
      cortes.push(pintar(caja(0.42, 1.2, 0.3, l * x, 6.36, z), 0x17181a));
      discos(l * x, z, l, 2);
      discos(l * x, z, -l, 0);
    }
  }
  anadir(new Fila(unir(cortes), solido, MANZANA, poner));
  anadir(new Fila(unir(luces), new THREE.MeshBasicMaterial({ vertexColors: true }), MANZANA, poner));
}

/** Metros que ocupa cada plaza de aparcamiento. */
const PLAZA = 7.5;
const APARCADOS: readonly Modelo[] = ['mazda6', 'golf2', 'claseE', 'dmc', 'z280', 'sprinter', 'm3', 'deville'];
const PINTURAS = [0x8f9298, 0x23262c, 0x9a9c9e, 0x1f3354, 0x5a1a1c, 0xb9b7b0, 0x2f4438, 0x15161a].map((c) => new THREE.Color(c).multiplyScalar(1.5));

/** Coches aparcados tras las vallas, con los modelos ligeros del tráfico. */
function crearAparcados(anadir: Anadir, trafico: THREE.Group) {
  const n = APARCADOS.length;
  APARCADOS.forEach((modelo, k) => {
    const { geometria, material } = VistaTrafico.aparcado(trafico, modelo);
    anadir(new Fila(geometria, material, PLAZA * n / 2, (i, m, azar, tinte) => {
      // Cada modelo tiene sus plazas: dos vecinos nunca son iguales.
      const lado = (i + k) % 2 ? 1 : -1;
      const s = (i * n / 2 + (k * 3) % n / 2) * PLAZA;
      const farola = modulo(s + (lado > 0 ? 30 : 0), 60);
      if (azar() < 0.2 || !enCiudad(s, 14) || cruceCercano(s, 14) !== null || farola < 3.6 || farola > 56.4) return quitar(m);
      if (lado < 0) m.makeRotationY(Math.PI);
      tinte.copy(PINTURAS[Math.floor(azar() * PINTURAS.length)]!);
      return void m.setPosition(lado * (13.35 + azar() * 0.12), 0.01, i * PLAZA * n / 2 - s - azar() * 0.6);
    }, 200, { tenir: true }));
  });
}
