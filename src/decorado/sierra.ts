import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { luminance, mix, normalWorld, smoothstep, texture, uv, vec3, vertexColor } from 'three/tsl';
import { conTunel } from '../ambiente/entorno';
import { enTunel, pesos } from '../ambiente/zonas';
import { sobreTunel } from '../carretera/tunel';
import { arrimar, CARRETERA } from '../datos/ajustes';
import { foto } from '../nucleo/fotos';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar, modulo } from '../nucleo/util';
import { VIA } from '../trazado/rutas';
import { ABETOS, BROTES, materialArboles, siluetaAbeto, siluetaBrote } from './arboles';
import { verde } from './bosque';
import { crearRoca } from './costa';
import { type Anadir, Fila, LEJOS_TUNELES, quitar } from './fila';
import { CASAS, lena, metroLena, PASO_LENA, umbral } from './parcelas';
import { claro, viaducto } from './relieve';
import { alturaTerreno } from './terreno';
import cortezaUrl from '../recursos/decorado/corteza-sierra.webp?url';
import muroUrl from '../recursos/decorado/muro-sierra.webp?url';
import rocaUrl from '../recursos/decorado/roca-costa.webp?url';
import tablasUrl from '../recursos/decorado/tablas-sierra.webp?url';

/** En la alta montaña, en vez de quitamiedos, la carretera lleva un pretil de piedra. */
export const conPretil = (s: number) => pesos(s).alta > 0.5 && !enTunel(s, -8);

/** Reparte la foto por metros según hacia dónde mira cada cara: `metros` es lo que abarca a lo ancho y a lo alto. */
function forrar(g: THREE.BufferGeometry, ancho: number, alto = ancho): THREE.BufferGeometry {
  const h = g.index ? g.toNonIndexed() : g;
  const [p, n, t] = [h.getAttribute('position'), h.getAttribute('normal'), h.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    if (y > x && y > z) t.setXY(i, p.getZ(i) / ancho, p.getX(i) / alto);
    else t.setXY(i, (x > z ? p.getZ(i) : p.getX(i)) / ancho, p.getY(i) / alto);
  }
  return h;
}
const juntar = (piezas: THREE.BufferGeometry[]) => mergeGeometries(piezas.map((g) => (g.index ? g.toNonIndexed() : g)))!;

const conFoto = (url: string, nitidez = 4) => {
  const m = conTunel(new THREE.MeshLambertNodeMaterial());
  m.colorNode = texture(foto(url, { repetir: true, nitidez }), uv()).rgb.mul(vertexColor().rgb);
  return m;
};

/** Ocho metros de pretil a cada lado: muro de mampostería, losas encima y un pilar. */
function pretil(): THREE.BufferGeometry {
  const v = CARRETERA.valla;
  return juntar([-1, 1].flatMap((l) => [
    pintar(forrar(caja(0.42, 1.15, 8, l * (v + 0.26), 0.17, -4), 3, 1.5), 0xffffff),
    ...[0, 1, 2, 3, 4].map((k) => pintar(forrar(caja(0.54, 0.1, 1.575, l * (v + 0.27), 0.79, -0.8 - k * 1.6), 9), k % 2 ? 0xe4e2dc : 0xf6f3ea, 1.15)),
    pintar(forrar(caja(0.56, 1.35, 0.7, l * (v + 0.3), 0.27, -4), 3, 1.5), 0xf2f0ea),
    pintar(forrar(caja(0.68, 0.12, 0.82, l * (v + 0.3), 1, -4), 9), 0xf6f3ea, 1.15),
  ]));
}

/** Corte de un tronco: anillos y grietas. */
function dibujarCorte(): THREE.CanvasTexture {
  const ctx = lienzo(128, 128);
  const azar = crearAzar(5);
  ctx.fillStyle = '#c79a63';
  ctx.fillRect(0, 0, 128, 128);
  for (let r = 60; r > 2; r -= 2 + azar() * 2.5) {
    ctx.strokeStyle = `rgba(${90 + azar() * 40},${55 + azar() * 25},25,${0.25 + azar() * 0.35})`;
    ctx.lineWidth = 0.6 + azar() * 1.4;
    ctx.beginPath(); ctx.ellipse(64 + azar() * 2, 64 + azar() * 2, r, r * 0.97, 0, 0, 7); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(50,28,12,.6)';
  for (let k = 0; k < 4; k++) { const a = azar() * 6.3; ctx.lineWidth = 1 + azar(); ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); ctx.stroke(); }
  ctx.strokeStyle = '#3d2a1c'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(64, 64, 61, 0, 7); ctx.stroke();
  return textura(ctx);
}

/** Pila de troncos cortados, a lo largo de la carretera. */
function troncosApilados(): { troncos: THREE.BufferGeometry; cortes: THREE.BufferGeometry } {
  const azar = crearAzar(12);
  const [troncos, cortes]: THREE.BufferGeometry[][] = [[], []];
  for (let f = 0; f < 5; f++) for (let k = 0; k < 7 - f; k++) {
    const r = 0.23 + azar() * 0.05;
    const largo = 5.6 + azar() * 0.7;
    const [x, y, z] = [(k - (6 - f) / 2) * 0.55 + (azar() - 0.5) * 0.05, 0.2 + f * 0.47, (azar() - 0.5) * 0.5];
    const g = new THREE.CylinderGeometry(r, r * 1.08, largo, 9, 1, true).rotateX(Math.PI / 2).rotateZ(azar() * 6).translate(x, y, z);
    const t = g.getAttribute('uv');
    for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) * 1.2 + k * 0.3, t.getY(i) * 5);
    troncos!.push(pintar(g, new THREE.Color().setScalar(0.8 + azar() * 0.5)));
    for (const l of [-1, 1]) cortes!.push(pintar(new THREE.CircleGeometry(r * 1.02, 10).rotateY(l > 0 ? 0 : Math.PI).translate(x, y, z + (l * largo) / 2), new THREE.Color().setScalar(0.75 + azar() * 0.4)));
  }
  return { troncos: juntar(troncos!), cortes: juntar(cortes!) };
}

/** Casa de montaña con el hastial hacia la carretera (−X): bajo de piedra, plantas de tablas, balcón y tejado a dos aguas. */
function cabana(): { piedra: THREE.BufferGeometry; madera: THREE.BufferGeometry; detalle: THREE.BufferGeometry } {
  const [F, A, B, T, C] = [4, 4.6, 2.7, 5.5, 8.2];
  const tablas = (g: THREE.BufferGeometry, color: number, fuerza = 1) => pintar(forrar(g, 2.4), color, fuerza);
  const MADERA = 0xffffff;
  const madera: THREE.BufferGeometry[] = [tablas(caja(F * 2, T - B, A * 2 - 0.1, 0, (B + T) / 2, 0), MADERA)];
  // Hastiales.
  for (const l of [-1, 1]) {
    const f = new THREE.Shape([new THREE.Vector2(-A + 0.05, 0), new THREE.Vector2(A - 0.05, 0), new THREE.Vector2(0, C - T)]);
    madera.push(tablas(new THREE.ShapeGeometry(f).rotateY(l * Math.PI / 2).translate(l * F, T, 0), MADERA, 0.95));
  }
  // Faldones con buen vuelo, y su canto.
  const caida = Math.atan2(C - T, A);
  const largo = (A + 1.25) / Math.cos(caida);
  for (const l of [-1, 1]) {
    madera.push(tablas(caja(F * 2 + 2.6, 0.2, largo, 0, 0.1, (l * largo) / 2).rotateX(l * caida).translate(0, C, 0), 0x8d8f94, 0.8));
    for (const x of [-F - 1.32, F + 1.32]) madera.push(tablas(caja(0.07, 0.34, largo, x, 0.02, (l * largo) / 2).rotateX(l * caida).translate(0, C, 0), 0xd0a070, 1.2));
  }
  // Balcón, con su barandilla de tablas.
  madera.push(tablas(caja(1.2, 0.14, A * 2 - 0.6, -F - 0.6, B + 0.02, 0), 0xc8a078), tablas(caja(0.06, 0.8, A * 2 - 0.6, -F - 1.17, B + 0.5, 0), 0xd8a878, 1.15), tablas(caja(0.14, 0.09, A * 2 - 0.5, -F - 1.17, B + 0.95, 0), 0xb08058));
  for (const z of [-A + 0.4, 0, A - 0.4]) madera.push(tablas(caja(0.14, C - B - 2, 0.14, -F - 1.15, (B + C - 2) / 2 - 0.2, z * 0.98), 0xb08058));
  const detalle: THREE.BufferGeometry[] = [];
  const ventana = (y: number, z: number, w = 1.05, h = 1.15) => {
    detalle.push(pintar(caja(0.06, h + 0.2, w + 0.2, -F - 0.03, y, z), 0xe8e2d4), pintar(caja(0.04, h, w, -F - 0.07, y, z), 0x1c262e), pintar(caja(0.05, h, 0.06, -F - 0.08, y, z), 0xe8e2d4), pintar(caja(0.05, 0.06, w, -F - 0.08, y + 0.1, z), 0xe8e2d4));
    for (const l of [-1, 1]) detalle.push(pintar(caja(0.05, h + 0.1, 0.5, -F - 0.06, y, z + l * (w / 2 + 0.36)), 0x3f5a3a));
  };
  for (const z of [-2.7, 2.7]) ventana(B + 1.45, z);
  ventana(1.45, 2.4); ventana(1.45, -2.6); ventana(T + 1, 0, 0.8, 0.9);
  // Flores en el balcón, puertas y chimenea.
  for (const z of [-2.7, 0, 2.7]) detalle.push(pintar(caja(0.22, 0.2, 1.6, -F - 1.3, B + 0.8, z), 0x5a3a24), pintar(caja(0.3, 0.2, 1.5, -F - 1.32, B + 0.97, z), 0xb5342e));
  detalle.push(pintar(caja(0.08, 2.1, 1.1, -F - 0.04, 1.05, 0), 0x4a2f1d), pintar(caja(0.08, 2.05, 0.95, -F - 0.03, B + 1.05, 0), 0x3a261a));
  const piedra = [pintar(forrar(caja(F * 2 + 0.1, B + 4, A * 2, 0, B / 2 - 2, 0), 4, 2), 0xffffff), pintar(forrar(caja(0.9, 2.6, 0.9, 1.6, C + 0.2, 1.7), 4, 2), 0xf0ece4)];
  return { piedra: juntar(piedra), madera: juntar(madera), detalle: unir(detalle) };
}

const PASO_CASAS = 10;

export function crearSierra(anadir: Anadir) {
  const giro = new THREE.Matrix4();
  const muro = conFoto(muroUrl);
  anadir(new Fila(pretil(), muro, 8, (i, m) => { if (!conPretil(i * 8 + 4)) quitar(m); }, 460), { sombra: true });

  // Hitos blancos entre los árboles.
  const hito = unir([
    pintar(caja(0.13, 1.05, 0.07, 0, 0.52, 0), 0xe6e6e2), pintar(caja(0.135, 0.24, 0.075, 0, 0.86, 0), 0x16161a), pintar(caja(0.08, 0.15, 0.09, 0, 0.86, 0), 0xffb45a, 1.4),
  ]);
  const liso = conTunel(new THREE.MeshLambertNodeMaterial());
  liso.colorNode = vertexColor().rgb;
  for (const lado of [-1, 1]) anadir(new Fila(hito, liso, 32, (i, m) => { if (pesos(i * 32).pinar < 0.6 || enTunel(i * 32, 2)) quitar(m); else m.setPosition(lado * (CARRETERA.valla + 0.55), 0, 0); }, 300));

  // Peñascos, con musgo donde no da el sol.
  const piedra = conTunel(new THREE.MeshLambertNodeMaterial());
  const gris = vec3(luminance(texture(foto(rocaUrl, { repetir: true }), uv()).rgb)).mul(vec3(1.75, 1.72, 1.66)).toVar();
  piedra.colorNode = mix(gris, vec3(0.075, 0.1, 0.03), smoothstep(0.55, 0.9, normalWorld.y).mul(smoothstep(0.32, 0.1, luminance(gris))).mul(0.8));
  anadir(new Fila(crearRoca(), piedra, 7, (i, m, azar) => {
    const s = (i + azar()) * 7;
    const lado = azar() < 0.45 ? -1 : 1;
    const alta = pesos(s).alta;
    const e = 0.35 + azar() ** 3 * (alta > 0.5 ? 3 : 1.7);
    const x = lado * (14.6 + e * 1.3 + azar() ** 1.7 * 50);
    if (azar() > (alta > 0.5 ? 0.75 : 0.5) || viaducto(s) > 0 || enTunel(s, 14) || claro(x, s) > 0.4) return quitar(m);
    m.makeScale(e * (0.8 + azar() * 0.7), e, e).premultiply(giro.makeRotationY(azar() * 6.28)).setPosition(x, alturaTerreno(x, s) - e * 0.08, i * 7 - s);
  }, 420), { sombra: true });

  // El monte de encima de los túneles también es bosque.
  const { coniferas } = materialArboles(0, 150);
  // La forma de cada monte se calcula ahora: hacerlo al llegar a él daría un tirón.
  for (const [a] of VIA.tuneles) sobreTunel(0, a + 5);
  const encima = (g: THREE.BufferGeometry, plantas: readonly (readonly [number, number])[], celda: number, separacion: number, sal: number, lejos: number, enAlta: number) => anadir(new Fila(g, coniferas, separacion, (i, m, azar, tinte, datos) => {
    for (let k = 0; k < sal; k++) azar();
    const s = (i + azar()) * separacion;
    const x = (azar() * 2 - 1) * lejos;
    const cual = Math.floor(azar() * plantas.length);
    const [medio, alto] = plantas[cual]!;
    const e = 0.7 + azar() * 0.5;
    const y = azar() < pesos(s).pinar + pesos(s).alta * enAlta ? sobreTunel(arrimar(x), s) : null;
    if (y === null || y < 1) return quitar(m);
    m.makeScale(1, alto * e, 1).setPosition(x, y - 0.9, i * separacion - s);
    datos.set(medio * e * (azar() < 0.5 ? -1 : 1), celda + cual);
    verde(azar, tinte);
  }, LEJOS_TUNELES, { tenir: true, datos: true }), { orden: -2 });
  encima(siluetaAbeto(), ABETOS, 0, 0.45, 2, 70, 0);
  encima(siluetaBrote(), BROTES, 4, 0.32, 8, 60, 0.45);

  // Leña junto a la carretera, en el lado que baja.
  const { troncos, cortes } = troncosApilados();
  const pila = (i: number, m: THREE.Matrix4, azar: () => number) => {
    const x = lena(i);
    if (x === null) return quitar(m);
    m.makeRotationY((azar() - 0.5) * 0.12).setPosition(x, alturaTerreno(x, metroLena(i)) - 0.05, -40);
  };
  anadir(new Fila(troncos, conFoto(cortezaUrl), PASO_LENA, pila, 320), { sombra: true });
  const corte = conTunel(new THREE.MeshLambertNodeMaterial());
  corte.colorNode = texture(dibujarCorte(), uv()).rgb.mul(vertexColor().rgb);
  anadir(new Fila(cortes, corte, PASO_LENA, pila, 320));

  // Casas.
  const vuelta = VIA.largo / PASO_CASAS;
  const sitios = new Map(CASAS.map((c) => [c[0] / PASO_CASAS, c]));
  const casa = (i: number, m: THREE.Matrix4) => {
    const c = sitios.get(modulo(i, vuelta));
    if (!c) return quitar(m);
    const [s, x, a, e] = c;
    m.makeRotationY((x > 0 ? 0 : Math.PI) + a).scale(new THREE.Vector3(e, e, e)).setPosition(x, umbral(s, x), 0);
  };
  const { piedra: bajo, madera, detalle } = cabana();
  const tablas = conFoto(tablasUrl);
  anadir(new Fila(bajo, muro, PASO_CASAS, casa, 600), { sombra: true });
  anadir(new Fila(madera, tablas, PASO_CASAS, casa, 600), { sombra: true });
  anadir(new Fila(detalle, liso, PASO_CASAS, casa, 600));

  // Cercas de madera en los prados.
  const cerca = juntar([
    pintar(forrar(caja(0.13, 1.7, 0.13, 0, 0.25, 0), 1.5), 0xd8c8b0, 1.2),
    ...[0.45, 0.85].map((y) => pintar(forrar(caja(0.05, 0.13, 4.1, 0.08, y, -2), 1.5), 0xd8c8b0, 1.2)),
  ]);
  for (const lado of [-1, 1]) anadir(new Fila(cerca, tablas, 4, (i, m) => {
    const s = i * 4;
    const [y0, y1] = [alturaTerreno(lado * 16.4, s), alturaTerreno(lado * 16.4, s + 4)];
    if (claro(lado * 16.4, s) < 0.75 || Math.abs(y1 - y0) > 1.2) return quitar(m);
    m.makeRotationX(Math.atan2(y1 - y0, 4)).setPosition(lado * 16.4, y0, 0);
  }, 260), { desde: 'media' });
}
