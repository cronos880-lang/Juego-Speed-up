import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, floor, fract, luminance, max, mix, normalWorld, normalWorldGeometry, positionWorld, reflect, smoothstep, texture, uv, vec2, vec3, vertexColor } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CARRETERA } from '../datos/ajustes';
import { foto } from '../nucleo/fotos';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar, mezclar, modulo } from '../nucleo/util';
import { cartel } from '../trazado/doblar';
import { cieloFoto } from '../ambiente/cielo-reflejado';
import { anotarAlturas } from '../ambiente/sombra-calle';
import { hay, VIA } from '../trazado/rutas';
import { FRONDOSO, materialArboles, PIE, siluetaFrondoso } from './arboles';
import { BAJOS, comercios, crearCalle, cruceCercano, enCiudad, escaleraIncendios, FACHADA, MANZANA, materialesComercio } from './calle';
import { type Anadir, Fila, quitar } from './fila';
import d018 from '../recursos/decorado/fachada-018-dia.webp?url';
import d020 from '../recursos/decorado/fachada-020-dia.webp?url';
import d021 from '../recursos/decorado/fachada-021-dia.webp?url';
import d022 from '../recursos/decorado/fachada-022-dia.webp?url';
import d023 from '../recursos/decorado/fachada-023-dia.webp?url';
import d025 from '../recursos/decorado/fachada-025-dia.webp?url';
import r018 from '../recursos/decorado/fachada-018-relieve.webp?url';
import r020 from '../recursos/decorado/fachada-020-relieve.webp?url';
import r021 from '../recursos/decorado/fachada-021-relieve.webp?url';
import r022 from '../recursos/decorado/fachada-022-relieve.webp?url';
import r023 from '../recursos/decorado/fachada-023-relieve.webp?url';
import r025 from '../recursos/decorado/fachada-025-relieve.webp?url';
import f020 from '../recursos/decorado/fachada-020.webp?url';
import f021 from '../recursos/decorado/fachada-021.webp?url';
import f022 from '../recursos/decorado/fachada-022.webp?url';
import f023 from '../recursos/decorado/fachada-023.webp?url';
import f018 from '../recursos/decorado/fachada-018.webp?url';
import f009 from '../recursos/decorado/fachada-009.webp?url';
import f025 from '../recursos/decorado/fachada-025.webp?url';
import l020 from '../recursos/decorado/fachada-020-luz.webp?url';
import l021 from '../recursos/decorado/fachada-021-luz.webp?url';
import l022 from '../recursos/decorado/fachada-022-luz.webp?url';
import l023 from '../recursos/decorado/fachada-023-luz.webp?url';
import l018 from '../recursos/decorado/fachada-018-luz.webp?url';
import l009 from '../recursos/decorado/fachada-009-luz.webp?url';
import l025 from '../recursos/decorado/fachada-025-luz.webp?url';

/** En esta ruta la ciudad se ve a pleno día. */
const DIA = hay('centro');
/** De día la bruma tapa mucho menos: los edificios tienen que aparecer más lejos. */
const VISTA = DIA ? 720 : undefined;
const VISTA_TORRES = DIA ? 720 : 460;

/** Separación entre edificios contando los dos lados de la calle. */
const PARCELA = MANZANA / 2;
/** Partes en que se divide cada pared a lo largo de la calle. */
const CORTES = 4;

/**
 * Fachadas fotografiadas. `lado`: metros que abarca la foto. `ventanas` y `pisos`: cuántos hay en ella.
 * `desde`: por dónde se empieza a contar para no partir un piso.
 */
const FOTOS = {
  ladrillo: { color: f020, luz: l020, lado: 22, ventanas: 6, pisos: 6, desde: [0, 1 / 12], brillo: 1.1 },
  marmol: { color: f021, luz: l021, lado: 42, ventanas: 13, pisos: 12, desde: [0, 0], brillo: 2 },
  pilares: { color: f022, luz: l022, lado: 42, ventanas: 12, pisos: 12, desde: [0, 0], brillo: 2.2 },
  oficinas: { color: f023, luz: l023, lado: 31, ventanas: 8, pisos: 8, desde: [0, 0], brillo: 1.8 },
  cristal: { color: f009, luz: l009, lado: 58, ventanas: 16, pisos: 16, desde: [0, 0], brillo: 1.5 },
  viviendas: { color: f018, luz: l018, lado: 21, ventanas: 6, pisos: 6, desde: [0, 1 / 12], brillo: 1.2 },
  piedra: { color: f025, luz: l025, lado: 42, ventanas: 12, pisos: 12, desde: [0, 0], brillo: 2.2 },
} as const;
type Estilo = keyof typeof FOTOS;
/** Las mismas fachadas de día, con su relieve. El rascacielos de cristal es liso. */
const DE_DIA: Partial<Record<Estilo, readonly [color: string, relieve: string]>> = {
  ladrillo: [d020, r020], marmol: [d021, r021], pilares: [d022, r022], oficinas: [d023, r023], viviendas: [d018, r018], piedra: [d025, r025],
};

/** La misma pared a la luz del día: los huecos de las ventanas se dan sombra y los cristales reflejan el cielo de verdad. */
function fachadaDeDia(estilo: Estilo): THREE.Material {
  const f = FOTOS[estilo];
  const m = new THREE.MeshLambertNodeMaterial();
  const n = attribute<'vec2'>('datos', 'vec2').x;
  const salto = vec2(floor(fract(n.mul(0.6180339)).mul(f.ventanas)).div(f.ventanas), floor(fract(n.mul(0.7548777)).mul(f.pisos)).div(f.pisos));
  const p = uv().add(salto);
  const [color, relieve] = DE_DIA[estilo] ?? [f.color];
  const base = texture(foto(color, { repetir: true, nitidez: 8 }), p).rgb;
  const pared = normalWorldGeometry;
  if (relieve) {
    const r = texture(foto(relieve, { color: false, repetir: true, nitidez: 4 }), p).rgb;
    const lado = vec3(0, 1, 0).cross(pared);
    const girada = pared.mul(0.9).add(lado.mul(r.x.sub(0.5).mul(1.7))).add(vec3(0, 1, 0).mul(r.y.sub(0.5).mul(1.7))).normalize();
    // Donde un hueco se hace sombra a sí mismo, la pared mira al suelo: así no le llega el sol, pero sí la luz del cielo.
    m.normalNode = cameraViewMatrix.transformDirection(mix(vec3(0, -1, 0).add(pared.mul(0.3)).normalize(), girada, smoothstep(0.25, 0.75, r.z)));
  }
  // El rascacielos de cristal tiene la foto casi negra: su color es el del vidrio.
  m.colorNode = (relieve ? base : base.mul(2.4)).mul(vertexColor().rgb);
  const vista = positionWorld.sub(cameraPosition).normalize();
  // Cada ventana está un poco girada respecto a las demás: el reflejo se rompe de una a otra.
  const hoja = p.mul(vec2(f.ventanas, f.pisos)).floor();
  const torcida = vec3(hoja.dot(vec2(12.9, 78.2)).sin().mul(43.7).fract().sub(0.5), hoja.dot(vec2(39.3, 11.1)).sin().mul(27.1).fract().sub(0.5).mul(0.6), 0).mul(0.05);
  const espejo = reflect(vista, pared.add(torcida).normalize());
  const rasante = vista.dot(pared).abs().oneMinus().pow(4).mul(0.55).add(relieve ? 0.16 : 0.3);
  const cristal = smoothstep(relieve ? 0.02 : 0.03, relieve ? 0.045 : 0.09, luminance(base)).oneMinus();
  m.emissiveNode = cieloFoto(espejo, 1).mul(vec3(0.86, 0.95, 1)).mul(rasante).mul(cristal);
  return m;
}

/** Pared fotografiada. Cada edificio empieza en otra ventana y otro piso: no hay dos iguales encendidos. */
function materialFachada(estilo: Estilo): THREE.Material {
  const f = FOTOS[estilo];
  const m = new THREE.MeshLambertNodeMaterial();
  const [color, luz] = [foto(f.color, { repetir: true, nitidez: 8 }), foto(f.luz, { repetir: true })];
  const n = attribute<'vec2'>('datos', 'vec2').x;
  const salto = vec2(floor(fract(n.mul(0.6180339)).mul(f.ventanas)).div(f.ventanas), floor(fract(n.mul(0.7548777)).mul(f.pisos)).div(f.pisos));
  const p = uv().add(salto);
  const base = texture(color, p).rgb;
  m.colorNode = base.mul(vertexColor().rgb);
  // Los cristales son lo oscuro de la foto: reflejan el cielo, más cuanto más de lado se miran.
  const vista = positionWorld.sub(cameraPosition).normalize();
  const rasante = vista.dot(normalWorld).abs().oneMinus().pow(4).mul(0.5).add(0.03);
  const cielo = mix(vec3(0.42, 0.27, 0.2), vec3(0.05, 0.075, 0.15), smoothstep(0, 0.35, vista.y));
  const cristal = smoothstep(0.02, 0.07, luminance(base)).oneMinus();
  m.emissiveNode = texture(luz, p).rgb.mul(float(f.brillo)).add(cielo.mul(rasante).mul(cristal));
  return m;
}

/** Letrero vertical luminoso, colgado de la fachada. */
function dibujarLetrero(texto: string, color: string): THREE.CanvasTexture {
  const ctx = lienzo(64, 384);
  ctx.fillStyle = '#0b0b0e';
  ctx.fillRect(0, 0, 64, 384);
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 5;
  ctx.font = '600 50px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const letras = [...texto];
  letras.forEach((l, i) => ctx.fillText(l, 32, 192 + (i - (letras.length - 1) / 2) * Math.min(60, 350 / letras.length)));
  return textura(ctx);
}

interface Bloque { w: number; h: number; l: number; x?: number; y?: number; z?: number }

/** Caja sin base con la foto a su tamaño real. La fachada mira hacia -X. */
function paredes({ w, h, l, x = 0, y = 0, z = 0 }: Bloque, estilo: Estilo, tono: THREE.Color): THREE.BufferGeometry {
  const { lado, ventanas, desde } = FOTOS[estilo];
  // El ancho se ajusta a ventanas enteras para que las esquinas no las corten.
  const enteras = (m: number) => Math.max(1, Math.round((m / lado) * ventanas)) / ventanas;
  const [a, b] = [enteras(l), enteras(w)];
  const [p, n, t, c]: number[][] = [[], [], [], []];
  const cara = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, ancho: number, vuelta: number) => {
    // Dividida a lo largo para que siga las curvas sin quedar recta.
    for (let i = 0; i < CORTES; i++) {
      const punto = (k: number, alto: number) => {
        p!.push(x + x0 + (x1 - x0) * k, y + alto * h, z + z0 + (z1 - z0) * k);
        n!.push(nx, 0, nz);
        t!.push(desde[0] + vuelta + k * ancho, desde[1] + (y + alto * h) / lado);
        // Las farolas y los comercios iluminan los pisos bajos.
        const f = DIA ? 1 : 1.05 + 0.9 * Math.exp(-(y + alto * h) / 14);
        c!.push(tono.r * f, tono.g * f, tono.b * f);
      };
      const [q, r] = [i / CORTES, (i + 1) / CORTES];
      // Un corte más a poca altura, para que esa luz se apague pronto.
      for (const [u, v] of [[0, Math.min(0.5, 12 / h)], [Math.min(0.5, 12 / h), 1]] as const) {
        punto(q, u); punto(r, u); punto(r, v); punto(q, u); punto(r, v); punto(q, v);
      }
    }
  };
  const [k, m] = [w / 2, l / 2];
  cara(-k, -m, -k, m, -1, 0, a, 0);
  cara(-k, m, k, m, 0, 1, b, 0.25);
  cara(k, m, k, -m, 1, 0, a, 0.5);
  cara(k, -m, -k, -m, 0, -1, b, 0.75);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t!, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c!, 3));
  return g;
}

/** Caja cortada a lo largo, para que siga las curvas igual que las paredes. */
const cajaLarga = (w: number, h: number, l: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, l, 1, 1, CORTES).translate(x, y, z);

/** Cornisas, azotea, depósitos y antenas. */
function remates(bloques: readonly Bloque[], cornisa: number, semilla: number): THREE.BufferGeometry[] {
  const azar = crearAzar(semilla);
  const piezas: THREE.BufferGeometry[] = [];
  for (const { w, h, l, x = 0, y = 0, z = 0 } of bloques) {
    piezas.push(pintar(cajaLarga(w + 0.5, 0.7, l + 0.5, x, y + h + 0.1, z), cornisa));
    piezas.push(pintar(cajaLarga(w - 0.6, 0.12, l - 0.6, x, y + h + 0.5, z), 0x3a383d));
  }
  const { w, h, l, x = 0, y = 0, z = 0 } = bloques.at(-1)!;
  const techo = y + h + 0.5;
  for (let i = 0; i < 3; i++) piezas.push(pintar(caja(1.6 + azar() * 2, 1.2 + azar() * 1.4, 1.6 + azar() * 2, x + (azar() - 0.5) * (w - 5), techo + 0.8, z + (azar() - 0.5) * (l - 5)), 0x5d5b60));
  piezas.push(pintar(caja(3.4, 3, 4, x + w * 0.2, techo + 1.5, z), 0x4b484c));
  if (h < 34) {
    // Depósito de agua de madera, con patas.
    const [dx, dz] = [x - w * 0.22, z - l * 0.24];
    piezas.push(pintar(new THREE.CylinderGeometry(1.5, 1.5, 3, 10).translate(dx, techo + 3.9, dz), 0x5e4433));
    piezas.push(pintar(new THREE.ConeGeometry(1.75, 1.1, 10).translate(dx, techo + 5.9, dz), 0x3f322b));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) piezas.push(pintar(caja(0.14, 2.6, 0.14, dx + a, techo + 1.2, dz + b), 0x33302f));
  } else {
    piezas.push(pintar(new THREE.CylinderGeometry(0.06, 0.16, 11, 5).translate(x, techo + 6.5, z), 0x55545c));
  }
  return piezas;
}

interface Edificio { estilo: Estilo; tono: number; cornisa: number; bloques: Bloque[] }
/** Edificios de primera línea: el fondo mide 20 m y la fachada, casi los 30 de su lado de la parcela. */
const EDIFICIOS: readonly Edificio[] = [
  { estilo: 'ladrillo', tono: 0xffffff, cornisa: 0x6d675f, bloques: [{ w: 20, h: 22, l: 29, y: BAJOS }] },
  { estilo: 'piedra', tono: 0xfff2dc, cornisa: 0x77706a, bloques: [{ w: 21, h: 28, l: 29, y: BAJOS }, { w: 15, h: 10.5, l: 18, x: 2, y: BAJOS + 28 }] },
  { estilo: 'oficinas', tono: 0xffffff, cornisa: 0x34363b, bloques: [{ w: 20, h: 38.7, l: 27, y: BAJOS }] },
  { estilo: 'marmol', tono: 0xffffff, cornisa: 0x5d564c, bloques: [{ w: 21, h: 14, l: 29, y: BAJOS }, { w: 17, h: 49, l: 22.6, x: 1.5, y: BAJOS + 14 }] },
  { estilo: 'viviendas', tono: 0xffe6d8, cornisa: 0x5e5750, bloques: [{ w: 19, h: 14.7, l: 16, y: BAJOS, z: 6.5 }, { w: 19, h: 25.7, l: 13, y: BAJOS, z: -8 }] },
  { estilo: 'pilares', tono: 0xffffff, cornisa: 0x5b5654, bloques: [{ w: 20, h: 45.5, l: 28, y: BAJOS }, { w: 13, h: 14, l: 14, x: 1, y: BAJOS + 45.5 }] },
];
/** Torres de segunda y tercera línea, que forman el perfil de la ciudad. */
const TORRES: readonly Edificio[] = [
  { estilo: 'oficinas', tono: 0xdfe8ff, cornisa: 0x2a303b, bloques: [{ w: 28, h: 85, l: 27 }, { w: 20, h: 34, l: 23, y: 85 }] },
  { estilo: 'cristal', tono: 0xffffff, cornisa: 0x2c3036, bloques: [{ w: 26, h: 108, l: 29 }] },
  { estilo: 'marmol', tono: 0xf0ece6, cornisa: 0x5d564c, bloques: [{ w: 30, h: 56, l: 32 }, { w: 21, h: 42, l: 22.6, y: 56 }, { w: 12, h: 21, l: 13, y: 98 }] },
];
/** Piedra de los bajos de cada edificio. */
const PIEDRA = [0x5a4438, 0x6d665c, 0x2f3236, 0x5e574c, 0x4a332a, 0x57524e];

const giro = new THREE.Matrix4();
const ancho = new THREE.Vector3();

/** Qué edificio hay en una parcela. Dos iguales seguidos cantarían mucho: se alternan los tres primeros con los tres últimos. */
function edificioDe(i: number, azar: () => number): number {
  const manzana = Math.floor(i / 2);
  return Math.floor(azar() * 3) + (modulo(manzana + (modulo(i, 2) ? 1 : 0), 2) ? 0 : 3);
}
/** De día las manzanas se repiten en cada vuelta: su sombra está calculada de antemano. */
const PARCELAS = VIA.largo / PARCELA;
const deLaVuelta = (i: number) => edificioDe(modulo(i, PARCELAS), crearAzar(modulo(i, PARCELAS) * 7919 + 13));

/** Altura de la fachada que da a la calle en un punto; cero en los cruces y fuera de la ciudad. */
function alturaFachada(lado: -1 | 1, s: number): number {
  const manzana = Math.round(s / MANZANA);
  const centro = manzana * MANZANA;
  if (!enCiudad(centro, 34) || cruceCercano(centro, 1) !== null) return 0;
  const z = (centro - s) * lado;
  return EDIFICIOS[deLaVuelta(manzana * 2 + (lado > 0 ? 1 : 0))]!.bloques.reduce((alto, b) => (Math.abs(z - (b.z ?? 0)) < b.l / 2 ? Math.max(alto, (b.y ?? 0) + b.h) : alto), 0);
}

/** `firme`: asfalto de la calzada, que abarca `largoFirme` metros. `trafico`: modelos para los coches aparcados. */
export function crearCiudad(anadir: Anadir, firme: THREE.Material, largoFirme: number, trafico: THREE.Group) {
  const solido = new THREE.MeshLambertMaterial({ vertexColors: true });
  const fachadas = Object.fromEntries((Object.keys(FOTOS) as Estilo[]).map((e) => [e, DIA ? fachadaDeDia(e) : materialFachada(e)])) as Record<Estilo, THREE.Material>;

  if (DIA) anotarAlturas(alturaFachada);
  // Cada manzana elige un edificio por acera.
  const enParcela = (variante: number) => (i: number, m: THREE.Matrix4, azar: () => number, tinte: THREE.Color, datos: THREE.Vector2) => {
    const manzana = Math.floor(i / 2);
    const s = manzana * MANZANA;
    const lado = modulo(i, 2) ? 1 : -1;
    const real = DIA ? deLaVuelta(i) : edificioDe(i, azar);
    if (real !== variante || !enCiudad(s, 34) || cruceCercano(s, 1) !== null) return quitar(m);
    if (lado < 0) m.copy(giro.makeRotationY(Math.PI));
    datos.set(modulo(i, 911), 0);
    if (DIA) { const [v, calor] = [0.82 + azar() * 0.4, azar() * 0.14 - 0.05]; tinte.setRGB(v * (1 + calor), v, v * (1 - calor)); }
    return void m.setPosition(lado * (FACHADA + EDIFICIOS[variante]!.bloques[0]!.w / 2), 0.05, i * PARCELA - s);
  };
  const { escaparate, rotulo } = materialesComercio();
  EDIFICIOS.forEach((e, k) => {
    const tono = new THREE.Color(e.tono);
    const colocar = enParcela(k);
    anadir(new Fila(mergeGeometries(e.bloques.map((b) => paredes(b, e.estilo, tono)))!, fachadas[e.estilo], PARCELA, colocar, VISTA, { datos: true, tenir: DIA }));
    const piezas = remates(e.bloques, e.cornisa, k + 5);
    const [vidrios, letras]: THREE.BufferGeometry[][] = [[], []];
    e.bloques.filter((b) => b.y === BAJOS).forEach(({ w, h, l, z = 0 }, j) => {
      const c = comercios(w, l, z, k * 3 + j + 1, PIEDRA[k]!);
      piezas.push(...c.solido);
      vidrios!.push(...c.escaparates);
      letras!.push(...c.rotulos);
      if (e.estilo === 'ladrillo' || e.estilo === 'viviendas') piezas.push(...escaleraIncendios(w, h, FOTOS[e.estilo].lado / 6, z + (j ? 0 : 2.4)));
    });
    anadir(new Fila(unir(piezas), solido, PARCELA, colocar));
    anadir(new Fila(mergeGeometries(vidrios!)!, escaparate, PARCELA, colocar, undefined, { datos: true }));
    anadir(new Fila(mergeGeometries(letras!)!, rotulo, PARCELA, colocar, 380, { datos: true }));
  });

  // A los lados de cada calle que cruza, dos torres más atrás; y una al fondo que cierra la vista.
  [...TORRES.keys()].forEach((k) => {
    const e = TORRES[k]!;
    for (const lado of [-1, 1]) for (const [ds, x] of [[-26, 56], [26, 56], [0, 118]] as const) {
      const colocar = (i: number, m: THREE.Matrix4, azar: () => number, _: THREE.Color, datos: THREE.Vector2) => {
        const s = i * MANZANA;
        if (cruceCercano(s, 1) === null || !enCiudad(s, 40) || modulo(i + (lado > 0 ? 1 : 0) + (ds > 0 ? 1 : ds < 0 ? 2 : 0), TORRES.length) !== k) return quitar(m);
        if (lado < 0) m.copy(giro.makeRotationY(Math.PI));
        datos.set(modulo(i * 5 + ds, 911), azar() * 0);
        return void m.setPosition(lado * x, 0, -ds);
      };
      anadir(new Fila(mergeGeometries(e.bloques.map((b) => paredes(b, e.estilo, new THREE.Color(e.tono))))!, fachadas[e.estilo], MANZANA, colocar, VISTA_TORRES, { datos: true }), { orden: 0 });
    }
  });

  TORRES.forEach((e, k) => {
    const tono = new THREE.Color(e.tono);
    const colocar = (i: number, m: THREE.Matrix4, azar: () => number, _: THREE.Color, datos: THREE.Vector2) => {
      const s = i * 21;
      if (Math.floor(azar() * TORRES.length) !== k || !enCiudad(s, 40) || cruceCercano(s, 26) !== null) return quitar(m);
      const lado = modulo(i, 2) ? 1 : -1;
      if (lado < 0) m.copy(giro.makeRotationY(Math.PI));
      datos.set(modulo(i * 3, 911), 0);
      // En las curvas cerradas lo lejano se encoge a lo ancho: allí las torres se acercan y se ensanchan.
      const q = VIA.puerto(s);
      return void m.scale(ancho.set(mezclar(1, 2.7, q), 1, 1)).setPosition(lado * mezclar(62 + azar() * 78, 82, q), -0.5, 0);
    };
    anadir(new Fila(mergeGeometries(e.bloques.map((b) => paredes(b, e.estilo, tono)))!, fachadas[e.estilo], 21, colocar, VISTA, { datos: true }), { orden: 0 });
    anadir(new Fila(unir(remates(e.bloques, e.cornisa, k + 31)), solido, 21, colocar, VISTA), { orden: 0 });
  });

  // Unos pocos letreros perpendiculares a la calle: se leen al llegar.
  ([['HOTEL', '#ff5a48'], ['CAFÉ', '#ffe2b8'], ['CINE', '#ffb24a']] as const).forEach(([texto, color], k) => {
    const cara = new THREE.MeshBasicMaterial({ map: dibujarLetrero(texto, color), color: new THREE.Color().setScalar(DIA ? 0.8 : 1.5) });
    anadir(new Fila(new THREE.PlaneGeometry(1.1, 6.6).translate(0, 9.6, 0), cara, PARCELA, (i, m, azar) => {
      azar();
      if (azar() > 0.3 || Math.floor(azar() * 3) !== k || !enCiudad(i * PARCELA, 34)) return quitar(m);
      return void m.setPosition((modulo(i, 2) ? 1 : -1) * (FACHADA - 0.8), 0, -(azar() - 0.5) * 8);
    }));
  });

  crearCalle(anadir, firme, largoFirme, solido, trafico);

  // Árboles de acera, entre farola y farola.
  anadir(new Fila(siluetaFrondoso(), materialArboles().frondoso, 15, (i, m, q, tinte, datos) => {
    const s = i * 15 + 7.5;
    if (!enCiudad(s, 22) || cruceCercano(s, 12) !== null) return quitar(m);
    const e = 1.25 + q() * 0.35;
    m.makeScale(1, FRONDOSO[1] * e, 1).setPosition((modulo(i, 2) ? 1 : -1) * 15.35, 0.16 - PIE * e, -7.5);
    datos.set(FRONDOSO[0] * e * (q() < 0.5 ? -1 : 1), 0);
    return void tinte.setRGB(0.95, 0.8 + q() * 0.2, 0.62);
  }, 420, { tenir: true, datos: true }), { desde: 'media' });

  if (!DIA) crearBrillos(anadir);
  crearPasarelas(anadir, solido);
}

/** Resplandor alrededor de cada farola. */
function crearBrillos(anadir: Anadir) {
  const v = CARRETERA.valla;
  const luz = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const halo = new THREE.MeshBasicNodeMaterial({ ...luz, side: THREE.DoubleSide });
  const d = uv().sub(0.5).length().mul(2).oneMinus();
  halo.colorNode = vec3(1, 0.74, 0.46).mul(max(d, 0).pow(3)).mul(0.55);
  halo.positionNode = cartel;
  halo.userData.propio = true;
  const disco = new THREE.BufferGeometry();
  disco.setAttribute('position', new THREE.Float32BufferAttribute([0, -1.7, 0, 0, -1.7, 0, 0, 1.7, 0, 0, 1.7, 0], 3));
  disco.setAttribute('ancho', new THREE.Float32BufferAttribute([-1.7, 1.7, -1.7, 1.7], 1));
  disco.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  disco.setIndex([0, 1, 2, 1, 3, 2]);
  anadir(new Fila(disco, halo, 30, (i, m, _a, _t, datos) => {
    if (!enCiudad(i * 30, 12) || cruceCercano(i * 30, 5) !== null) return quitar(m);
    datos.set(1, 0);
    return void m.setPosition((modulo(i, 2) ? 1 : -1) * (v + 1 - 2.9), 8.86, 0);
  }, 420, { datos: true }));
}

const PASARELA = 60;
/** Dónde hay un paso elevado o un cartel de dirección sobre la calzada, en múltiplos de 60 m. */
const PASOS = new Map(DIA ? [[4, 'pasarela'], [10, 'cartel'], [27, 'pasarela'], [35, 'cartel'], [101, 'cartel'], [108, 'pasarela'], [114, 'cartel']] : [[41, 'cartel'], [46, 'pasarela'], [51, 'cartel'], [54, 'pasarela'], [57, 'cartel']]);

function crearPasarelas(anadir: Anadir, solido: THREE.Material) {
  const v = CARRETERA.valla + 1.4;
  const en = (tipo: string) => (i: number, m: THREE.Matrix4) => { 
    if (PASOS.get(modulo(i, VIA.largo / PASARELA)) !== tipo) quitar(m);
    // Las farolas caen justo en los múltiplos de 60: la pasarela va entre dos.
    else if (tipo === 'pasarela') m.setPosition(0, 0, -15);
  };
  const pasarela: THREE.BufferGeometry[] = [
    pintar(caja(v * 2 + 4.4, 0.55, 3.4, 0, 7.4, 0), 0x6e6b70), pintar(caja(v * 2 + 4.4, 0.25, 3.8, 0, 7.05, 0), 0x47454b),
  ];
  for (const l of [-1, 1]) {
    pasarela.push(pintar(caja(0.9, 7.2, 1.6, l * v, 3.6, 0), 0x77747a));
    pasarela.push(pintar(caja(v * 2 + 4.4, 0.08, 0.08, 0, 8.75, l * 1.6), 0x9fa1a8));
    for (let x = -v - 2; x <= v + 2; x += 1.5) pasarela.push(pintar(caja(0.05, 1.1, 0.05, x, 8.2, l * 1.6), 0x85878f));
  }
  anadir(new Fila(unir(pasarela), solido, PASARELA, en('pasarela')), { sombra: true });
  if (!DIA) anadir(new Fila(pintar(caja(v * 2, 0.07, 0.1, 0, 6.9, 1.85), 0xff9a4a, 2.4), new THREE.MeshBasicMaterial({ vertexColors: true }), PASARELA, en('pasarela')));

  const poste = unir([
    ...[-1, 1].map((l) => pintar(caja(0.35, 8, 0.35, l * v, 4, 0), 0x6d7078)),
    pintar(caja(v * 2, 0.22, 0.22, 0, 7.9, 0), 0x6d7078), pintar(caja(v * 2, 0.22, 0.22, 0, 6.5, 0), 0x6d7078),
  ]);
  anadir(new Fila(poste, solido, PASARELA, en('cartel')));
  const ctx = lienzo(512, 192);
  ctx.fillStyle = '#0d5a3a';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = ctx.fillStyle = '#f3f6f0';
  ctx.lineWidth = 7;
  ctx.strokeRect(9, 9, 494, 174);
  ctx.font = '700 62px "Barlow Condensed", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(DIA ? 'PUERTO' : 'CENTRO', 34, 62);
  ctx.fillText(DIA ? 'BAHÍA' : 'SIERRA', 34, 134);
  ctx.textAlign = 'right';
  ctx.fillText(DIA ? '2 km' : '800 m', 400, 62);
  ctx.fillText('4 km', 400, 134);
  ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(452, 156); ctx.lineTo(452, 48); ctx.moveTo(424, 80); ctx.lineTo(452, 46); ctx.lineTo(480, 80); ctx.stroke();
  const mapa = textura(ctx);
  mapa.anisotropy = 8;
  anadir(new Fila(new THREE.PlaneGeometry(7.4, 2.75).translate(5, 7.2, 0.2), new THREE.MeshStandardMaterial({
    map: mapa, emissiveMap: mapa, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5,
  }), PASARELA, en('cartel')));
}
