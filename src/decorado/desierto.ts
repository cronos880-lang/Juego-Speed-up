import * as THREE from 'three/webgpu';
import { vertexColor } from 'three/tsl';
import { pulido } from '../ambiente/entorno';
import { enTunel, pesos } from '../ambiente/zonas';
import { foto } from '../nucleo/fotos';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { modulo } from '../nucleo/util';
import { VIA } from '../trazado/rutas';
import { clasesDePlanta, silueta } from './arboles';
import { crearRoca } from './costa';
import { type Anadir, type Colocar, Fila, quitar } from './fila';
import { bultos, canon, pieCanon } from './relieve';
import { alturaTerreno } from './terreno';
import plantasUrl from '../recursos/decorado/plantas-desierto.webp?url';
import plantasRelieve from '../recursos/decorado/plantas-desierto-relieve.webp?url';
import rocaUrl from '../recursos/decorado/roca-canon.webp?url';

/** Hasta dónde llegan las señales, detrás del quitamiedos. */
const SENALES = 13.7;
/** Media anchura y altura, en metros: tres saguaros y un ocotillo; luego, dos árboles de Josué. */
const ALTAS = [[1.7, 9.8], [1.46, 7.6], [0.35, 5.6], [2.72, 3.99]] as const;
const JOSUES = [[2.68, 5.96], [2.35, 4.74]] as const;

/** Cuánto desierto llano hay: en el cañón no caben las plantas grandes. */
const llano = (s: number) => pesos(s).desierto * (1 - canon(s));
const tierra = (azar: () => number, tinte: THREE.Color, v0 = 0.8, v1 = 0.4) => {
  const v = v0 + azar() * v1;
  tinte.setRGB(v * 1.12, v, v * 0.92);
};

/** Lo que se ve en los carteles de carretera. Nombres inventados. */
const ANUNCIOS: readonly ((c: CanvasRenderingContext2D) => void)[] = [
  (c) => {
    c.fillStyle = '#0f4a56'; c.fillRect(0, 0, 768, 320);
    c.fillStyle = '#ffd37a'; c.beginPath(); c.arc(600, 170, 96, 0, 7); c.fill();
    c.fillStyle = '#0b2f3a'; c.beginPath(); c.moveTo(430, 320); c.lineTo(540, 170); c.lineTo(640, 260); c.lineTo(700, 200); c.lineTo(768, 290); c.lineTo(768, 320); c.fill();
    c.fillStyle = '#fff3dc'; c.font = 'italic 700 104px "Barlow Condensed"'; c.fillText('MOTEL COYOTE', 34, 130);
    c.font = '600 58px "Barlow Condensed"'; c.fillStyle = '#ff9a55'; c.fillText('PISCINA · AIRE · 5 km', 38, 228);
  },
  (c) => {
    c.fillStyle = '#f2e6cf'; c.fillRect(0, 0, 768, 320);
    c.fillStyle = '#c2301f'; c.fillRect(0, 0, 768, 96); c.fillRect(0, 288, 768, 32);
    c.fillStyle = '#fff'; c.font = '700 76px "Barlow Condensed"'; c.fillText('ÚLTIMA GASOLINA', 34, 74);
    c.fillStyle = '#1c1a1c'; c.font = '700 128px "Barlow Condensed"'; c.fillText('80 km SIN NADA', 34, 236);
  },
  (c) => {
    c.fillStyle = '#d8622a'; c.fillRect(0, 0, 768, 320);
    c.fillStyle = '#8e3417'; c.beginPath(); c.moveTo(0, 320); c.lineTo(0, 200); c.lineTo(120, 200); c.lineTo(150, 110); c.lineTo(290, 110); c.lineTo(320, 230); c.lineTo(520, 230); c.lineTo(545, 150); c.lineTo(660, 150); c.lineTo(690, 250); c.lineTo(768, 250); c.lineTo(768, 320); c.fill();
    c.fillStyle = '#fff1d6'; c.font = 'italic 700 112px "Barlow Condensed"'; c.fillText('CAÑÓN ROJO', 200, 100);
    c.font = '600 50px "Barlow Condensed"'; c.fillText('MIRADOR Y CAFÉ', 330, 300);
  },
];
const CADA_ANUNCIO = 480;

/** Llanura de saguaros y árboles de Josué, matorral seco, peñascos y la línea del teléfono. */
export function crearDesierto(anadir: Anadir) {
  const material = clasesDePlanta(plantasUrl, plantasRelieve);
  const alta = material(8, 2, 4, 0, 1, 0.4);
  const josue = material(4, 2, 2, 2, 1, 0.4);
  const monte = material(2, 4, 1, 0, 1, 0.4);
  const mata = material(4, 8, 2, 2, 3, 0.42);

  const plantas = (cuales: readonly (readonly [number, number])[], separacion: number, cerca: number, lejos: number, sal: number, talla: readonly [number, number], elige: (azar: () => number, s: number) => number, densidad: number): Colocar => (i, m, azar, tinte, datos) => {
    for (let k = 0; k < sal; k++) azar();
    const s = (i + azar()) * separacion;
    const lado = azar() < 0.5 ? -1 : 1;
    const cual = elige(azar, s);
    const [medio, alto] = cuales[cual]!;
    const e = talla[0] + azar() * (talla[1] - talla[0]);
    const x = lado * Math.max(cerca + azar() ** 1.5 * (lejos - cerca), SENALES + medio * e);
    if (azar() > (bultos(x, s, 130, 2, sal) - densidad) * 5 || azar() >= llano(s) || enTunel(s, 20)) return quitar(m);
    m.makeScale(1, alto * e * (0.92 + azar() * 0.16), 1).setPosition(x, alturaTerreno(x, s) - 0.3 * e, i * separacion - s);
    datos.set(medio * e * (azar() < 0.5 ? -1 : 1), cual);
    tierra(azar, tinte, 0.8, 0.35);
  };
  const recta = silueta([[0, 0.3], [0.28, 0.45], [0.36, 1], [0.8, 1], [1, 0.4]]);
  const saguaro = (azar: () => number) => { const a = azar(); return a < 0.34 ? 0 : a < 0.62 ? 1 : a < 0.86 ? 2 : 3; };
  anadir(new Fila(recta, alta, 7, plantas(ALTAS, 7, 16.5, 60, 1, [0.65, 1.15], saguaro, 0.36), undefined, { tenir: true, datos: true }), { sombra: true, orden: -3 });
  anadir(new Fila(recta, alta, 6, plantas(ALTAS, 6, 55, 190, 5, [0.7, 1.2], saguaro, 0.34), undefined, { tenir: true, datos: true }), { orden: -1 });
  const copa = silueta([[0, 0.14], [0.36, 0.2], [0.55, 0.75], [0.78, 1], [1, 0.8]]);
  anadir(new Fila(copa, josue, 11, plantas(JOSUES, 11, 17, 75, 3, [0.75, 1.3], (azar) => (azar() < 0.5 ? 0 : 1), 0.4), undefined, { tenir: true, datos: true }), { sombra: true, orden: -3 });

  /** Matorral de 5 m y matas de 2 m. En el cañón solo crecen al pie de la pared. */
  const bajas = (grande: boolean, separacion: number, cerca: number, lejos: number, sal: number, talla: readonly [number, number], densidad: number, alcance?: number) => new Fila(
    grande ? silueta([[0, 1], [0.45, 1], [0.85, 0.72], [1, 0.45]]) : silueta([[0, 0.96], [0.5, 0.96], [1, 0.6]]), grande ? monte : mata, separacion, (i, m, azar, tinte, datos) => {
      for (let k = 0; k < sal; k++) azar();
      const s = (i + azar()) * separacion;
      const lado = azar() < 0.5 ? -1 : 1;
      const e = talla[0] + azar() * (talla[1] - talla[0]);
      const medio = (grande ? 2.5 : 1) * e;
      let x = lado * Math.max(cerca + azar() ** 1.4 * (lejos - cerca), (grande ? SENALES : 12.9) + medio);
      if (canon(s) > 0.3) x = lado * Math.max(SENALES + medio * 0.7, Math.min(Math.abs(x), pieCanon(x, s) - 0.5));
      if (azar() > (bultos(x, s, grande ? 40 : 19, 2, sal + 2) - densidad) * 5 || azar() >= pesos(s).desierto || enTunel(s, 6)) return quitar(m);
      m.makeScale(1, (grande ? 2.5 : 1) * e * (0.85 + azar() * 0.3), 1).setPosition(x, alturaTerreno(x, s) - (grande ? 0.12 : 0.04), i * separacion - s);
      datos.set(medio * (azar() < 0.5 ? -1 : 1), Math.floor(azar() * (grande ? 2 : 8)));
      tierra(azar, tinte, 0.85, 0.4);
    }, alcance, { tenir: true, datos: true },
  );
  anadir(bajas(true, 2.6, 16, 52, 7, [0.45, 1], 0.42), { orden: -3 });
  anadir(bajas(true, 1.5, 45, 160, 9, [0.6, 1.3], 0.4), { orden: -2 });
  anadir(bajas(false, 0.55, 14, 24, 11, [0.6, 1.25], 0.4, 260), { orden: -4 });
  anadir(bajas(false, 0.45, 20, 60, 13, [0.7, 1.5], 0.4, 260), { desde: 'media', orden: -4 });

  const giro = new THREE.Matrix4();
  const piedra = new THREE.MeshLambertMaterial({ map: foto(rocaUrl, { repetir: true }), color: new THREE.Color(1.9, 2.6, 3.6) });
  const penas = (separacion: number, sal: number, talla: readonly [number, number], lejos: number, densidad: number): Colocar => (i, m, azar) => {
    for (let k = 0; k < sal; k++) azar();
    const s = (i + azar()) * separacion;
    const lado = azar() < 0.5 ? -1 : 1;
    const c = canon(s);
    const e = talla[0] + azar() ** 3 * (talla[1] - talla[0]);
    // En el cañón, caídas de la pared.
    const x = lado * (c > 0.5 ? Math.max(SENALES + e * 1.3, pieCanon(lado, s) - azar() * 3) : Math.max(SENALES + e * 1.6, 15 + azar() ** 1.5 * lejos));
    if (azar() > densidad + c * 0.6 || pesos(s).desierto < 1 || enTunel(s, 12)) return quitar(m);
    m.makeScale(e * (0.8 + azar() * 0.7), e, e).premultiply(giro.makeRotationY(azar() * 6.28)).setPosition(x, alturaTerreno(x, s) + e * 0.05, i * separacion - s);
  };
  const roca = crearRoca();
  anadir(new Fila(roca, piedra, 5, penas(5, 2, [0.25, 1.5], 45, 0.4), 380), { sombra: true });
  anadir(new Fila(roca, piedra, 24, penas(24, 4, [1.6, 5.5], 120, 0.5)));

  crearTelefono(anadir);
  crearAnuncios(anadir);
}

/** Metros entre dos postes del teléfono y distancia de la línea al eje. */
const POSTES = 48;
const LINEA = 17.4;
function crearTelefono(anadir: Anadir) {
  const madera = pulido({ color: vertexColor().rgb, barniz: 0.05, metal: 0, borroso: 1 });
  const hayPoste = (i: number) => pesos(i * POSTES).desierto === 1 && !enTunel(i * POSTES, 24);
  const poste: THREE.BufferGeometry[] = [pintar(new THREE.CylinderGeometry(0.11, 0.16, 9.6, 7).translate(0, 4.5, 0), 0x5c4a3b)];
  for (const [y, w] of [[8.7, 2.5], [7.9, 1.9]] as const) {
    poste.push(pintar(caja(w, 0.13, 0.11, 0, y, 0.1), 0x4d3d31));
    for (const x of [-w / 2 + 0.12, -w / 4, w / 4, w / 2 - 0.12]) poste.push(pintar(new THREE.CylinderGeometry(0.04, 0.055, 0.16, 6).translate(x, y + 0.14, 0.1), 0x8fb5a8));
  }
  anadir(new Fila(unir(poste), madera, POSTES, (i, m) => { if (hayPoste(i)) m.setPosition(-LINEA, 0, 0); else quitar(m); }), { sombra: true });

  // Los cables cuelgan de un poste al siguiente. Se ven de canto: dos tiras cruzadas muy finas.
  const cables: THREE.BufferGeometry[] = [];
  const TIROS = 8;
  for (const [y, x] of [[8.8, -1.13], [8.8, 1.13], [8, -0.83], [8, 0.83]] as const) for (let k = 0; k < TIROS; k++) {
    const en = (t: number) => y - 0.9 * 4 * t * (1 - t);
    const [a, b] = [k / TIROS, (k + 1) / TIROS];
    const largo = POSTES / TIROS;
    const inclina = Math.atan2(en(b) - en(a), largo);
    cables.push(pintar(new THREE.BoxGeometry(0.035, 0.035, Math.hypot(largo, en(b) - en(a))).rotateX(inclina).translate(x, (en(a) + en(b)) / 2, -(a + b) * POSTES / 2 + 0.1), 0x1c1a1a));
  }
  anadir(new Fila(unir(cables), new THREE.MeshBasicMaterial({ vertexColors: true }), POSTES, (i, m) => { if (hayPoste(i) && hayPoste(i + 1)) m.setPosition(-LINEA, 0, 0); else quitar(m); }, 300));
}

/** Grandes carteles junto a la carretera, sobre postes de hierro. */
function crearAnuncios(anadir: Anadir) {
  const [W, H, Y] = [10.8, 4.5, 5.4];
  const vuelta = VIA.largo / CADA_ANUNCIO;
  const colocar = (cual: number): Colocar => (i, m) => {
    const s = i * CADA_ANUNCIO + 60;
    if (modulo(Math.floor(modulo(i, vuelta)), ANUNCIOS.length) !== cual || llano(s) < 1 || enTunel(s, 90)) return quitar(m);
    // De cara a quien llega, un poco vuelto hacia la calzada.
    m.makeRotationY(-0.22).setPosition(23.5, alturaTerreno(23.5, s) + 0.2, -60);
  };
  const armazon = [-3.6, 0, 3.6].flatMap((x) => [pintar(caja(0.26, Y + H, 0.26, x, (Y + H) / 2 - 1, -0.35), 0x53433a), pintar(caja(0.14, 5.4, 0.14, x, 2.2, -1.5).rotateX(0.0), 0x53433a)]);
  armazon.push(pintar(caja(W + 0.4, H + 0.4, 0.16, 0, Y + H / 2 - 1, -0.14), 0x3d342f), pintar(caja(W + 0.8, 0.1, 0.9, 0, Y - 1.35, 0.3), 0x5b524a));
  const metal = pulido({ color: vertexColor().rgb, barniz: 0.1, metal: 0, borroso: 1 });
  ANUNCIOS.forEach((dibujar, k) => {
    const ctx = lienzo(768, 320);
    ctx.textBaseline = 'alphabetic';
    dibujar(ctx);
    const cara = new THREE.MeshLambertMaterial({ map: textura(ctx) });
    // El sol les da por detrás: sin algo de luz propia no se leerían.
    cara.emissiveMap = cara.map;
    cara.emissive.setScalar(0.42);
    anadir(new Fila(new THREE.PlaneGeometry(W, H).translate(0, Y + H / 2 - 1, 0), cara, CADA_ANUNCIO, colocar(k)));
    anadir(new Fila(unir(armazon.map((g) => g.clone())), metal, CADA_ANUNCIO, colocar(k)), { sombra: true });
  });
}
