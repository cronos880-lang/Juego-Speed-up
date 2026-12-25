import * as THREE from 'three/webgpu';
import { max, mx_noise_float, positionGeometry, smoothstep, vec2, vec3, vertexColor } from 'three/tsl';
import { ARRIMO, arrimar, CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { caja, pintar, unir } from '../nucleo/geometria';
import { foto } from '../nucleo/fotos';
import { crearRuido, limitar, modulo } from '../nucleo/util';
import rocaUrl from '../recursos/decorado/roca-costa.webp?url';
import { type Zona, zonaEn } from '../ambiente/zonas';
import { hay, NOMBRE_RUTA, VIA } from '../trazado/rutas';
import { ALTO_LAMPARAS, LADO_LAMPARAS, seguirCarretera } from '../trazado/doblar';
import type { Tunel } from '../trazado/trazado';

/** Mitad del ancho y altura de la bóveda: la valla queda dentro. */
const ANCHO = CARRETERA.valla + 1.1;
const ALTO = UN_CARRIL ? 7.6 : 8.2;
const MURO = 3;
/** Frontal de hormigón de las bocas. */
const FRENTE = { ancho: ANCHO + 3.5, alto: ALTO + 2.6 };
/** Cuánto asoma el tubo por delante de la montaña. */
const VUELO = 1.5;

const suave = (t: number) => THREE.MathUtils.smoothstep(t, 0, 1);

/** Contorno del interior, de izquierda a derecha: muros rectos y techo curvo. */
function contorno(): [number, number][] {
  const p: [number, number][] = [[-ANCHO, -0.3], [-ANCHO, 1.1], [-ANCHO, MURO]];
  for (let i = 1; i < 14; i++) {
    const a = Math.PI * (1 - i / 14);
    p.push([Math.cos(a) * ANCHO, MURO + Math.sin(a) * (ALTO - MURO)]);
  }
  p.push([ANCHO, MURO], [ANCHO, 1.1], [ANCHO, -0.3]);
  return p;
}

function interior(largo: number): THREE.BufferGeometry {
  const borde = contorno();
  const cortes = Math.round(largo / 4);
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const zocalo = new THREE.Color(0x35333a);
  const azulejo = new THREE.Color(0xd8cdb8);
  const techo = new THREE.Color(0x6d675f);
  for (let i = 0; i < cortes; i++) {
    const [z1, z2] = [-(i / cortes) * largo, -((i + 1) / cortes) * largo];
    for (let j = 0; j < borde.length - 1; j++) {
      const [a, b] = [borde[j]!, borde[j + 1]!];
      const alto = Math.max(a[1], b[1]);
      const tono = alto <= 1.1 ? zocalo : alto <= MURO ? azulejo : techo;
      // Una junta más oscura cada 8 m marca la velocidad en las paredes.
      const f = i % 2 ? 1 : 0.86;
      for (const [q, z] of [[a, z1], [a, z2], [b, z1], [b, z1], [a, z2], [b, z2]] as const) {
        p.push(q[0], q[1], z);
        const l = q[1] <= MURO ? [-Math.sign(q[0]), 0] : [-q[0] / ANCHO, -(q[1] - MURO) / (ALTO - MURO)];
        n.push(l[0]!, l[1]!, 0);
        c.push(tono.r * f, tono.g * f, tono.b * f);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

/** Boca de hormigón con el hueco del túnel. */
function boca(): THREE.BufferGeometry {
  const { ancho, alto } = FRENTE;
  const f = new THREE.Shape([[-ancho, -3], [ancho, -3], [ancho, alto - 1], [ancho - 2.5, alto], [-ancho + 2.5, alto], [-ancho, alto - 1]].map(([x, y]) => new THREE.Vector2(x, y)));
  f.holes.push(new THREE.Path(contorno().map(([x, y]) => new THREE.Vector2(x, y))));
  const muro = new THREE.ExtrudeGeometry(f, { depth: 1.2, bevelEnabled: false });
  const piezas = [pintar(muro, 0x9a8b7c), pintar(caja(ancho * 2 - 4, 0.45, 1.7, 0, alto + 0.1, 0.7), 0x7c6e62)];
  // Aro claro alrededor del hueco: la boca se distingue desde lejos.
  const borde = contorno();
  for (let i = 1; i < borde.length - 2; i++) {
    const [a, b] = [borde[i]!, borde[i + 1]!];
    const largo = Math.hypot(b[0] - a[0], b[1] - a[1]);
    piezas.push(pintar(caja(largo + 0.12, 0.34, 0.24, 0, 0.17, 0).rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1.3), 0xd9c9ae));
  }
  return unir(piezas);
}

/** Hormigón encofrado: juntas entre paneles, chorretones bajo la cornisa, pie sucio y luz cálida alrededor del hueco. */
function materialHormigon(): THREE.Material {
  const m = new THREE.MeshLambertNodeMaterial();
  m.userData.tunel = true;
  const p = positionGeometry;
  const junta = (v: THREE.Node<'float'>, paso: number) => smoothstep(0.012, 0.03, v.div(paso).fract().sub(0.5).abs().oneMinus().sub(0.5).abs());
  const paneles = junta(p.x.add(100), 3.1).mul(junta(p.y.add(100.7), 2.4)).mul(0.35).add(0.65);
  const manchas = mx_noise_float(p.mul(vec3(0.5, 0.35, 0.5))).mul(0.16).add(mx_noise_float(p.mul(vec3(3.2, 0.22, 1))).mul(0.3).mul(smoothstep(2, FRENTE.alto, p.y))).add(1);
  const pie = smoothstep(-0.5, 3, p.y).mul(0.4).add(0.6);
  m.colorNode = vertexColor().rgb.mul(paneles).mul(manchas).mul(pie).mul(1.7);
  // Distancia al arco: los focos de la boca bañan el muro.
  const arco = max(vec2(p.x.div(ANCHO), p.y.sub(MURO).max(0).div(ALTO - MURO)).length().sub(1), 0);
  m.emissiveNode = vertexColor().rgb.mul(paneles).mul(manchas).mul(vec3(1, 0.68, 0.38)).mul(arco.mul(-5).exp()).mul(0.42);
  return m;
}

/** Roca, roca en sombra y lo que crece o cuaja en los llanos. */
const COLORES: Partial<Record<Zona, readonly [number, number, number]>> = {
  desierto: [0xb0623c, 0x7a3d28, 0xb98a5c], nieve: [0x6d7788, 0x434b59, 0xe6f2ff],
  centro: [0x6e6a60, 0x47463f, 0x36461f], puerto: [0x6e6a60, 0x47463f, 0x36461f],
  pinar: [0x77766f, 0x45463f, 0x2c3a1c], alta: [0x85847f, 0x53534f, 0x4e5a2c],
};

const MAR = NOMBRE_RUTA === 'costa';
const pie = (x: number) => (x < 0 && MAR ? Math.min(-0.3, -(Math.abs(x) - 14) * 1.42) - 1 : hay('centro') ? -5 : Math.max(-1, (Math.abs(x) + ARRIMO - 15) * 0.13 - 1.5));

/** Altura de la montaña en un punto: `z`, metros desde su principio. Devuelve también el ruido fino, con el que se tuercen las filas. */
function alturaMontana(ruido: ReturnType<typeof crearRuido>, semilla: number, largo: number, x: number, z: number): [alto: number, fino: number] {
  const { ancho, alto } = FRENTE;
  const extremo = Math.min(z, largo - z);
  const r = ruido.fractal((x + 200) / 26, z / 26 + semilla, 4);
  const r2 = ruido.fractal((x + 200) / 8, z / 8 + semilla, 3);
  const l = Math.abs(x);
  const cima = x < 0 && MAR ? 34 - Math.max(0, -x - 6) * 1.05 : 34 + 10 * suave(l / 50) - 44 * suave((l - 70) / 110);
  const lejos = cima + (r - 0.5) * 34 + (r2 - 0.5) * 7;
  const centro = l <= ancho;
  // Sobre el frontal arranca a la altura del hormigón; a los lados sube desde el suelo.
  const cerca = centro ? alto - 0.5 : pie(x);
  const sube = suave(extremo / (centro ? 45 : 26));
  let y = THREE.MathUtils.lerp(cerca, Math.max(lejos, centro ? alto + 0.8 : pie(x)), sube);
  if (centro || l < 19 - ARRIMO) y = Math.max(y, extremo > 6 ? alto + 0.4 : y);
  return [y, r2];
}
/** Medidas de la montaña de cada túnel: por delante y por detrás, la boca asoma `VUELO`. */
const LARGO_MONTANA = (largo: number) => largo - VUELO * 2 + 2;
const SEMILLA = (i: number) => 61 + i * 7;

/** Columnas de la malla de la montaña y metros entre filas. */
const COLUMNAS = (() => {
  const { ancho } = FRENTE;
  const derecha = [18, 22, 27, 34, 43, 55, 70, 90, 115, 145, 180].map(arrimar);
  return [...(MAR ? [-115, -92, -72, -56, -44, -35, -28, -22.5, -18] : derecha.map((x) => -x).reverse()), -ancho + 0.3, -9, 0, 9, ancho - 0.3, ...derecha];
})();
const FILAS = (largo: number) => Math.round(largo / 7);

/** Altura del monte que hay sobre un túnel, para plantar árboles en él: la de su malla, no la del ruido, que entre punto y punto es otra. Fuera de los túneles, nulo. */
const montes = new Map<number, number[]>();
export function sobreTunel(x: number, s: number): number | null {
  const m = modulo(s, VIA.largo);
  const i = VIA.tuneles.findIndex(([a, b]) => m > a + 4 && m < b - 4);
  if (i < 0) return null;
  const [a, b] = VIA.tuneles[i]!;
  const largo = LARGO_MONTANA(b - a);
  const [n, w] = [FILAS(largo), COLUMNAS.length];
  let alturas = montes.get(i);
  if (!alturas) {
    const ruido = crearRuido(SEMILLA(i));
    alturas = Array.from({ length: (n + 1) * w }, (_, k) => alturaMontana(ruido, SEMILLA(i), largo, COLUMNAS[k % w]!, (Math.floor(k / w) / n) * largo)[0]);
    montes.set(i, alturas);
  }
  const f = limitar(((m - a - VUELO + 1) / largo) * n, 0, n - 0.001);
  const j = Math.max(0, Math.min(w - 2, COLUMNAS.findIndex((c) => c > x) - 1));
  const [fila, q] = [Math.floor(f), limitar((x - COLUMNAS[j]!) / (COLUMNAS[j + 1]! - COLUMNAS[j]!), 0, 1)];
  const en = (r: number) => alturas[r * w + j]! * (1 - q) + alturas[r * w + j + 1]! * q;
  return en(fila) * (1 - (f - fila)) + en(fila + 1) * (f - fila);
}

/** Montaña que atraviesa el túnel: en la costa baja hasta el mar por la izquierda; en lo demás se une a la ladera por los dos lados. `inicio`: metro en el que empieza. */
function montana(largo: number, semilla: number, inicio: number): THREE.BufferGeometry {
  const ruido = crearRuido(semilla);
  const { ancho } = FRENTE;
  const xs = COLUMNAS;
  const filas = FILAS(largo);
  const p: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= filas; i++) {
    const z = (i / filas) * largo;
    const extremo = Math.min(z, largo - z);
    for (const x of xs) {
      const [y, r2] = alturaMontana(ruido, semilla, largo, x, z);
      const centro = Math.abs(x) <= ancho;
      // Las filas se tuercen un poco para que no se vea la cuadrícula.
      p.push(x + (centro || extremo < 1 ? 0 : (r2 - 0.5) * 5), y, -z);
    }
  }
  const w = xs.length;
  for (let i = 0; i < filas; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      indices.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const paleta = (z: Zona) => (COLORES[z] ?? [0x7d5f4a, 0x553d36, 0x877a48] as const).map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color, THREE.Color];
  // A cada boca, los colores del ambiente al que da.
  const [aqui, alli] = [paleta(zonaEn(inicio)), paleta(zonaEn(inicio + largo))];
  const tono = new THREE.Color();
  const n = g.getAttribute('normal');
  const c: number[] = [];
  for (let i = 0; i < n.count; i++) {
    const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    const [roca, oscura, hierba] = -z < largo / 2 ? aqui : alli;
    tono.copy(oscura).lerp(roca, limitar(ruido.fractal((x + 200) / 9, (y + 80) / 5 - z / 13, 3) * 1.9 - 0.4, 0, 1));
    // La nieve cuaja en más pendiente que la hierba, y lo tapa todo.
    const nieve = hierba.b > 0.9;
    const verde = hierba.r < 0.05;
    tono.lerp(hierba, limitar((n.getY(i) - (nieve ? 0.5 : verde ? 0.36 : 0.62)) * 3.2, 0, 1) * 0.85);
    if (nieve) tono.multiplyScalar(1 + limitar((n.getY(i) - 0.5) * 3, 0, 1) * 1.6);
    c.push(tono.r, tono.g, tono.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: n.count }, (_, i) => [(p[i * 3 + 2]! + p[i * 3]! * 0.6) / 14, (p[i * 3 + 1]! + Math.abs(p[i * 3]!) * 0.3) / 14]).flat(), 2));
  return g;
}

/** Lámparas del techo y luces de guía a ras de suelo. */
function luces(largo: number, separacion: number): THREE.BufferGeometry {
  const piezas: THREE.BufferGeometry[] = [];
  for (let z = separacion / 2; z < largo; z += separacion) {
    for (const x of [-LADO_LAMPARAS, LADO_LAMPARAS]) piezas.push(pintar(caja(0.55, 0.12, 3.2, x, ALTO_LAMPARAS - 0.02, -z), 0xffcf8c, 3.4));
    for (const l of [-1, 1]) piezas.push(pintar(caja(0.08, 0.12, 0.5, l * (ANCHO - 0.06), 1.2, -z), l > 0 ? 0xffb040 : 0xff4a30, 2.2));
  }
  return unir(piezas);
}

/** Los túneles de una carretera. Solo se dibuja el que está cerca. */
export class Tuneles {
  readonly grupo = new THREE.Group();
  private readonly lista: { o: THREE.Group; inicio: number; fin: number }[] = [];

  constructor(tuneles: readonly Tunel[], separacion: number, private readonly vuelta: number) {
    const liso = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    // Roca fotografiada, teñida por zonas. A contraluz solo la ilumina el cielo: necesita ser clara.
    const piedra = new THREE.MeshLambertMaterial({ vertexColors: true, map: foto(rocaUrl, { repetir: true }), color: new THREE.Color(12, 12, 12) });
    const hormigon = materialHormigon();
    const brillo = new THREE.MeshBasicMaterial({ vertexColors: true });
    const frente = boca();
    tuneles.forEach(([inicio, fin], i) => {
      const largo = fin - inicio;
      const o = new THREE.Group();
      const entrada = new THREE.Mesh(frente, hormigon);
      const salida = new THREE.Mesh(frente, hormigon);
      salida.rotation.y = Math.PI;
      salida.position.z = -largo;
      const cerro = new THREE.Mesh(montana(LARGO_MONTANA(largo), SEMILLA(i), inicio), piedra);
      cerro.position.z = -VUELO + 1;
      o.add(new THREE.Mesh(interior(largo), liso), entrada, salida, cerro, new THREE.Mesh(luces(largo, separacion), brillo));
      // Tapa casi todo lo de detrás: se dibuja antes que el decorado para no pintarlo en balde.
      for (const m of o.children) m.renderOrder = -7;
      this.grupo.add(o);
      this.lista.push({ o, inicio, fin });
    });
    seguirCarretera(this.grupo);
  }

  actualizar(s: number, alcance: number) {
    for (const { o, inicio, fin } of this.lista) {
      // La ruta se repite: se busca la vuelta en la que está más cerca por delante.
      const v = Math.ceil((s - 60 - fin) / this.vuelta) * this.vuelta;
      o.visible = inicio + v - s < alcance;
      o.position.z = s - inicio - v;
    }
  }
}
