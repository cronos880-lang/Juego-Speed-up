import * as THREE from 'three/webgpu';
import { CARRETERA } from '../datos/ajustes';
import { caja, lienzo, mancha, pintar, textura, unir } from '../nucleo/geometria';
import type { Calidad } from '../nucleo/pantalla';
import { crearAzar, crearRuido, limitar, modulo } from '../nucleo/util';
import { LAMPARAS, seguirCarretera } from '../trazado/doblar';
import { Tuneles } from './tunel';
import { COSTA, type Trazado } from '../trazado/trazado';

const DETRAS = 40;
const DELANTE = 560;
const LARGO = DETRAS + DELANTE;
/** Periodo del dibujo del asfalto: la carretera se desplaza y vuelve a empezar sin que se note. */
const TRAMO = 24;
const TRAMO_TERRENO = 280;
/** Un corte cada 4 m: en las curvas no se ven esquinas. */
const CORTES = LARGO / 4;
/** Altura del mar respecto al punto más bajo de la carretera. */
const MAR = -7;

/** Asfalto: color, rugosidad (las rodadas brillan más) y grano fino. */
function dibujarAsfalto(): { color: THREE.CanvasTexture; rugosidad: THREE.CanvasTexture; grano: THREE.CanvasTexture } {
  const N = 2048;
  const ctx = lienzo(N, N);
  const rug = lienzo(512, 512);
  const azar = crearAzar(5);
  const ruido = crearRuido(17);
  const ancho = CARRETERA.bordeAsfalto * 2;
  const px = (m: number, n = N) => ((m + CARRETERA.bordeAsfalto) / ancho) * n;
  const py = (m: number, n = N) => (m / TRAMO) * n;
  // Manchas de desgaste, repetidas sin costura a lo largo.
  const base = lienzo(256, 256);
  const img = base.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const v = (ruido.fractal(x / 32, y / 32, 4, 8) - 0.5) * 34;
      const i = (y * 256 + x) * 4;
      img.data.set([54 + v, 52 + v, 58 + v, 255], i);
    }
  }
  base.putImageData(img, 0, 0);
  ctx.drawImage(base.canvas, 0, 0, N, N);
  rug.fillStyle = 'rgb(0,176,0)';
  rug.fillRect(0, 0, 512, 512);
  for (const c of [...CARRETERA.carrilesPropios, ...CARRETERA.carrilesContrarios]) {
    for (const d of [-0.8, 0.8]) {
      for (const [k, n, centro] of [[ctx, N, 'rgba(16,15,20,.45)'], [rug, 512, 'rgba(0,104,0,.85)']] as const) {
        const g = k.createLinearGradient(px(c + d - 0.55, n), 0, px(c + d + 0.55, n), 0);
        const borde = centro.replace(/[\d.]+\)$/, '0)');
        g.addColorStop(0, borde);
        g.addColorStop(0.5, centro);
        g.addColorStop(1, borde);
        k.fillStyle = g;
        k.fillRect(px(c + d - 0.55, n), 0, px(1.1, n) - px(0, n), n);
      }
    }
  }
  for (let i = 0; i < 130000; i++) {
    const v = azar() < 0.55 ? 0 : 205;
    ctx.fillStyle = `rgba(${v},${v},${v},${azar() * 0.14})`;
    ctx.fillRect(azar() * N, azar() * N, 1 + azar() * 2, 1 + azar() * 2);
  }
  // Parches de reparación y grietas selladas.
  const parches: [number, number, number, number][] = [[-7, 3, 2.6, 4.5], [4, 15.5, 2.8, 3.2], [-2.9, 9, 1.7, 2.4]];
  for (const [x, z, w, l] of parches) {
    ctx.fillStyle = 'rgba(22,21,27,.34)';
    ctx.fillRect(px(x), py(z), px(w) - px(0), py(l));
    ctx.strokeStyle = 'rgba(10,9,13,.6)';
    ctx.lineWidth = 5;
    ctx.strokeRect(px(x), py(z), px(w) - px(0), py(l));
  }
  ctx.strokeStyle = 'rgba(12,11,15,.62)';
  for (let i = 0; i < 13; i++) {
    let x = px((azar() - 0.5) * 16);
    let y = py(1 + azar() * 17);
    ctx.lineWidth = 2 + azar() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const transversal = azar() < 0.45;
    for (let k = 0; k < 14; k++) {
      x += transversal ? 24 + azar() * 14 : (azar() - 0.5) * 26;
      y += transversal ? (azar() - 0.5) * 22 : 12 + azar() * 20;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Líneas pintadas, con desgaste.
  const linea = (x: number, grosor: number, color: string, tramos: [number, number][]) => {
    for (const [a, b] of tramos) {
      const [x0, y0, w, h] = [px(x - grosor / 2), py(a), px(grosor) - px(0), py(b) - py(a)];
      ctx.fillStyle = color;
      ctx.fillRect(x0, y0, w, h);
      for (let i = 0; i < h / 3; i++) {
        ctx.fillStyle = `rgba(58,55,60,${azar() * 0.4})`;
        ctx.fillRect(x0 + azar() * w, y0 + azar() * (h - 6), 1 + azar() * 4, 1 + azar() * 5);
      }
    }
  };
  const todo: [number, number][] = [[0, TRAMO]];
  const discontinua: [number, number][] = [[2, 6], [14, 18]];
  const borde = CARRETERA.anchoCarril * 2;
  linea(-borde, 0.18, '#e4dfd3', todo);
  linea(borde, 0.18, '#e4dfd3', todo);
  linea(-CARRETERA.anchoCarril, 0.15, '#e4dfd3', discontinua);
  linea(CARRETERA.anchoCarril, 0.15, '#e4dfd3', discontinua);
  linea(-0.17, 0.14, '#eaae30', todo);
  linea(0.17, 0.14, '#eaae30', todo);

  const g = lienzo(256, 256);
  const gi = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) gi.data.set([...Array(3).fill(90 + azar() * 130), 255], i * 4);
  g.putImageData(gi, 0, 0);

  const [color, rugosidad, grano] = [textura(ctx), textura(rug, false), textura(g, false)];
  for (const t of [color, rugosidad, grano]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, LARGO / TRAMO);
    t.anisotropy = 16;
  }
  grano.repeat.set(9, LARGO / 2);
  return { color, rugosidad, grano };
}

/** Altura del terreno a la derecha; se repite cada TRAMO_TERRENO metros. */
function altura(x: number, z: number): number {
  const a = (z / TRAMO_TERRENO) * Math.PI * 2;
  const d = Math.max(0, x - 15);
  const onda = Math.sin(a * 2 + x * 0.05) * 0.5 + Math.sin(a * 5 + x * 0.11) * 0.28 + Math.sin(a * 9 - x * 0.17) * 0.16;
  return -0.12 + d * 0.13 + onda * Math.min(d * 0.16, 9);
}

function crearTerreno(): THREE.BufferGeometry {
  const xs = [12, 13, 14, 15.5, 17.5, 20, 23, 27, 32, 38, 45, 54, 65, 80, 100, 130, 170, 220];
  const pasos = 84;
  const p: number[] = [];
  const n: number[] = [];
  const c: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const ruido = crearRuido(9);
  const [seca, verde, tierra] = [0xa08a55, 0x66703c, 0x85603f].map((h) => new THREE.Color(h));
  const dz = TRAMO_TERRENO / pasos;
  const [normal, tono] = [new THREE.Vector3(), new THREE.Color()];
  for (let i = 0; i <= pasos; i++) {
    for (const x of xs) {
      const z = i * dz;
      p.push(x, altura(x, z), z);
      normal.set(altura(x - 0.5, z) - altura(x + 0.5, z), 1, altura(x, z - 0.5) - altura(x, z + 0.5)).normalize();
      n.push(normal.x, normal.y, normal.z);
      // Hierba en lo llano, tierra en las pendientes y junto a la carretera.
      const m = ruido.fractal((x / TRAMO_TERRENO) * 16, (z / TRAMO_TERRENO) * 16, 3, 16);
      tono.copy(seca!).lerp(verde!, limitar((m - 0.42) * 4, 0, 1));
      tono.lerp(tierra!, limitar((0.93 - normal.y) * 9, 0, 1) * 0.8 + limitar((14.5 - x) / 2.5, 0, 1) * 0.9 * 0.6);
      c.push(tono.r, tono.g, tono.b);
      uv.push(x / 14, z / 14);
    }
  }
  const w = xs.length;
  for (let i = 0; i < pasos; i++) {
    for (let j = 0; j < w - 1; j++) {
      const a = i * w + j;
      indices.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  return g;
}

/** Detalle de hierba y tierra que se multiplica por el color del terreno. */
function dibujarTierra(): THREE.CanvasTexture {
  const N = 512;
  const ctx = lienzo(N, N);
  const img = ctx.createImageData(N, N);
  const ruido = crearRuido(41);
  const azar = crearAzar(42);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const v = 120 + ruido.fractal(x / 32, y / 32, 5, 16) * 150 + (azar() - 0.5) * 34;
      img.data.set([v, v * 0.985, v * 0.95, 255], (y * N + x) * 4);
    }
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 2600; i++) {
    const claro = azar() < 0.5;
    ctx.strokeStyle = claro ? `rgba(255,248,215,${azar() * 0.35})` : `rgba(40,34,20,${azar() * 0.4})`;
    const [x, y] = [azar() * N, azar() * N];
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (azar() - 0.5) * 5, y - 3 - azar() * 6); ctx.stroke();
  }
  const t = textura(ctx);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Mata de hierba seca: hojas sueltas repartidas en un par de metros. */
function crearHierba(): THREE.BufferGeometry {
  const azar = crearAzar(77);
  const p: number[] = [];
  const c: number[] = [];
  const [pie, punta] = [new THREE.Color(0x4c4a28), new THREE.Color(0xc9ab66)];
  for (let i = 0; i < 46; i++) {
    const mata = i % 6;
    const cx = Math.cos(mata * 2.4) * 0.9 + (azar() - 0.5) * 0.35;
    const cz = Math.sin(mata * 2.4) * 1.3 + (azar() - 0.5) * 0.35;
    const a = azar() * 6.28;
    const h = 0.18 + azar() * 0.34;
    const [w, d] = [0.025 + azar() * 0.02, (azar() - 0.3) * 0.35];
    p.push(cx - Math.cos(a) * w, 0, cz - Math.sin(a) * w, cx + Math.cos(a) * w, 0, cz + Math.sin(a) * w, cx + Math.sin(a) * d, h, cz + Math.cos(a) * d);
    c.push(pie.r, pie.g, pie.b, pie.r, pie.g, pie.b, punta.r, punta.g, punta.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  // Normales hacia arriba: la hierba recibe la misma luz que el suelo.
  g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

function crearRoca(): THREE.BufferGeometry {
  const ruido = crearRuido(88);
  const g = new THREE.IcosahedronGeometry(1, 2);
  const q = g.getAttribute('position');
  for (let i = 0; i < q.count; i++) {
    const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)];
    const e = 0.65 + ruido.fractal(x * 1.3 + 9, y * 1.7 + z * 1.1 + 9, 3) * 0.7;
    q.setXYZ(i, x * e, y * e * 0.7, z * e);
  }
  g.computeVertexNormals();
  return unir([pintar(g, 0x8a7566)]);
}

/** Casas blancas de la ladera. Las ventanas encendidas van aparte. */
function crearCasas(): { muros: THREE.BufferGeometry; ventanas: THREE.BufferGeometry } {
  const muros: THREE.BufferGeometry[] = [];
  const ventanas: THREE.BufferGeometry[] = [];
  const azar = crearAzar(55);
  const casas = [[0, 0, 9, 5.6, 7], [9, 5, 7, 3.4, 6], [-8, 7, 6, 6.4, 6], [3, -10, 8, 3.6, 6.5]] as const;
  for (const [x, z, w, h, l] of casas) {
    // El cimiento baja bastante para no flotar en la pendiente.
    muros.push(pintar(caja(w, h + 8, l, x, h / 2 - 4, z), 0xdacdbd));
    muros.push(pintar(caja(w + 0.5, 0.3, l + 0.5, x, h + 0.15, z), 0x9c5238));
    muros.push(pintar(caja(w * 0.4, 1.3, l * 0.4, x + w * 0.15, h + 0.8, z), 0xcfc0ae));
    for (let y = 1.6; y < h; y += 2.6) {
      for (let k = -1; k <= 1; k++) {
        const encendida = azar() < 0.62;
        const lista = encendida ? ventanas : muros;
        const [c, f] = encendida ? [0xffb85c, 1.7] : [0x2a2a36, 1];
        lista.push(pintar(caja(0.06, 1.15, 0.95, x - w / 2 - 0.02, y, z + k * l * 0.3), c, f));
        if (azar() < 0.6) lista.push(pintar(caja(0.95, 1.15, 0.06, x + k * w * 0.3, y, z + l / 2 + 0.02), c, f));
      }
    }
  }
  return { muros: unir(muros), ventanas: unir(ventanas) };
}

function crearPalmera(): THREE.BufferGeometry {
  const piezas: THREE.BufferGeometry[] = [];
  const curva = (t: number) => t * t * 0.9;
  for (let i = 0; i < 5; i++) {
    const g = new THREE.CylinderGeometry(0.16 - i * 0.015, 0.2 - i * 0.015, 1.5, 6, 1, true);
    g.rotateZ(-(curva((i + 1) / 5) - curva(i / 5)) / 1.4).translate(curva((i + 0.5) / 5), 0.7 + i * 1.4, 0);
    piezas.push(pintar(g, i % 2 ? 0x5b4130 : 0x6a4c37));
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const caida = 0.5 + (i % 3) * 0.25;
    const p: number[] = [];
    // Bordes en sierra: parecen hojas sueltas.
    const q = (r: number, lado: number, diente = false): [number, number, number] => {
      const w = Math.sin(Math.min(r / 2.9, 1) * Math.PI * 0.9 + 0.2) * 0.5 * lado * (diente ? 1 : 0.35);
      return [0.9 + Math.cos(a) * r - Math.sin(a) * w, 7.05 + r * 0.32 - r * r * 0.17 * caida - Math.abs(lado) * 0.12, Math.sin(a) * r + Math.cos(a) * w];
    };
    for (let k = 0; k < 9; k++) {
      const [r1, r2] = [k * 0.34, (k + 1) * 0.34];
      for (const l of [-1, 1]) p.push(...q(r1, 0), ...q(r1, l), ...q(r2, l, true), ...q(r1, 0), ...q(r2, l, true), ...q(r2, 0));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    piezas.push(pintar(g, i % 2 ? 0x3d5a34 : 0x2f4a2c));
  }
  return unir(piezas);
}

function crearArbusto(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.scale(1, 0.65, 1);
  return unir([pintar(g, 0x4a5531), pintar(new THREE.IcosahedronGeometry(0.6, 0).translate(0.8, 0, 0.3), 0x586035)]);
}

/** Objetos repetidos a los lados, colocados siempre igual para cada posición de la carretera. */
class Fila {
  readonly malla: THREE.InstancedMesh;
  private base = Number.NaN;
  private readonly m = new THREE.Matrix4();

  constructor(
    geometria: THREE.BufferGeometry, material: THREE.Material, private readonly separacion: number,
    private readonly colocar: (indice: number, m: THREE.Matrix4, azar: () => number) => void, alcance = DELANTE,
  ) {
    this.malla = new THREE.InstancedMesh(geometria, material, Math.ceil((alcance + DETRAS) / separacion) + 1);
    this.malla.frustumCulled = false;
  }

  actualizar(s: number) {
    const base = Math.floor((s - DETRAS) / this.separacion);
    if (base !== this.base) {
      this.base = base;
      for (let i = 0; i < this.malla.count; i++) {
        const indice = base + i;
        this.colocar(indice, this.m.identity(), crearAzar(indice * 7919 + 13));
        this.m.elements[14]! -= i * this.separacion;
        this.malla.setMatrixAt(i, this.m);
      }
      this.malla.instanceMatrix.needsUpdate = true;
    }
    this.malla.position.z = s - base * this.separacion;
  }
}

/** Rótulos del arco: naranja para los controles y a cuadros para la meta. */
function crearCarteles() {
  const pintarCartel = (fondo: string, tinta: string, texto: string, cuadros: boolean) => {
    const ctx = lienzo(1024, 64);
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, 1024, 64);
    if (cuadros) {
      ctx.fillStyle = '#14141a';
      for (let x = 0; x < 64; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2) ctx.fillRect(x * 16, y * 16, 16, 16);
      ctx.fillRect(400, 0, 224, 64);
    }
    ctx.fillStyle = tinta;
    ctx.font = 'italic 700 50px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const x of cuadros ? [512] : [205, 512, 819]) ctx.fillText(texto, x, 34);
    return textura(ctx);
  };
  const control = pintarCartel('#ff5a1f', '#fff', 'CONTROL', false);
  return { control, meta: pintarCartel('#f4f4f4', '#fff', 'META', true), material: new THREE.MeshBasicMaterial({ map: control }) };
}

/** Lo que hay entre las bocas de un túnel lo tapa la montaña. */
const enTunel = (s: number, margen = 12) => COSTA.tuneles.some(([a, b]) => modulo(s, COSTA.largo) > a - margen && modulo(s, COSTA.largo) < b + margen);

const SEPARACION_PANELES = 18;
/** Flecha blanca sobre rojo que apunta hacia donde gira la curva. */
function dibujarPanel(sentido: number): THREE.CanvasTexture {
  const ctx = lienzo(128, 128);
  ctx.fillStyle = '#c8161d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 118, 118);
  ctx.lineWidth = 24;
  ctx.beginPath();
  for (const [i, [x, y]] of ([[-20, 28], [22, 64], [-20, 100]] as const).entries()) {
    if (i) ctx.lineTo(64 + x * sentido, y); else ctx.moveTo(64 + x * sentido, y);
  }
  ctx.stroke();
  return textura(ctx);
}

/** Metros antes de la curva cerrada a los que está su señal. */
const AVISO = 110;
/** Señal triangular de curva peligrosa. */
function dibujarPeligro(sentido: 1 | -1): THREE.CanvasTexture {
  const ctx = lienzo(256, 256);
  const triangulo = (r: number, color: string) => {
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 18;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const a of [-90, 30, 150]) ctx.lineTo(128 + Math.cos((a * Math.PI) / 180) * r, 150 + Math.sin((a * Math.PI) / 180) * r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  triangulo(126, '#c8161d');
  triangulo(82, '#fbf6e8');
  ctx.translate(128, 0);
  ctx.scale(sentido, 1);
  ctx.strokeStyle = ctx.fillStyle = '#15151a';
  ctx.lineWidth = 17;
  ctx.beginPath(); ctx.moveTo(-16, 196); ctx.lineTo(-16, 160); ctx.quadraticCurveTo(-14, 134, 12, 130); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, 106); ctx.lineTo(40, 128); ctx.lineTo(12, 152); ctx.fill();
  return textura(ctx);
}

export class Carretera {
  readonly grupo = new THREE.Group();
  private readonly asfalto: THREE.Mesh;
  private readonly terreno = new THREE.Group();
  /** El mar es plano y no sigue la carretera: va aparte. */
  readonly mar: THREE.Mesh;
  private readonly arcenes: THREE.Texture;
  private readonly navegado = new THREE.Vector2();
  private sPrevia = 0;
  private readonly filas: Fila[] = [];
  private readonly tuneles: Tuneles;
  private readonly arco: THREE.Group;
  private portico!: THREE.Mesh;
  private rotulo!: THREE.Mesh;
  private readonly cartel: { control: THREE.Texture; meta: THREE.Texture; material: THREE.MeshBasicMaterial };
  /** Decorado que solo se dibuja en Media y Alta, o solo en Alta. */
  private readonly extras: { fila: Fila; desde: Calidad }[] = [];

  constructor() {
    const asfalto = dibujarAsfalto();
    const g = new THREE.PlaneGeometry(CARRETERA.bordeAsfalto * 2, LARGO, 1, CORTES).rotateX(-Math.PI / 2);
    this.asfalto = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      map: asfalto.color, roughnessMap: asfalto.rugosidad, bumpMap: asfalto.grano, bumpScale: 0.6, metalness: 0.04,
    }));
    this.asfalto.receiveShadow = true;
    this.grupo.add(this.asfalto);

    // Arcenes de tierra, desde el asfalto hasta más allá de la valla.
    const detalle = dibujarTierra();
    const detalleArcen = detalle.clone();
    detalleArcen.repeat.set(1, LARGO / 4);
    const tierra = new THREE.MeshStandardMaterial({ color: 0xa5835f, map: detalleArcen, roughness: 1 });
    this.arcenes = detalleArcen;
    for (const lado of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5, LARGO, 1, CORTES).rotateX(-Math.PI / 2), tierra);
      m.position.set(lado * (CARRETERA.bordeAsfalto + 2.5), -0.03, -(DELANTE - DETRAS) / 2);
      m.receiveShadow = true;
      this.grupo.add(m);
    }

    const suelo = crearTerreno();
    const matSuelo = new THREE.MeshStandardMaterial({ vertexColors: true, map: detalle, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(suelo, matSuelo);
      m.position.z = -i * TRAMO_TERRENO;
      m.frustumCulled = false;
      m.receiveShadow = true;
      this.terreno.add(m);
    }
    this.grupo.add(this.terreno, this.crearAcantilado());
    this.mar = this.crearMar();
    this.crearFilas();
    this.crearExtras();
    this.cartel = crearCarteles();
    this.arco = this.crearArco();
    this.grupo.add(this.arco);
    this.tuneles = new Tuneles(COSTA.tuneles, LAMPARAS, COSTA.largo);
    seguirCarretera(this.grupo);
    this.grupo.add(this.tuneles.grupo);
  }

  private crearAcantilado(): THREE.Mesh {
    const g = new THREE.PlaneGeometry(90, LARGO, 1, CORTES).rotateX(-Math.PI / 2).rotateZ(0.95);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5a4238, roughness: 1 }));
    // Baja mucho más que el mar: la carretera sube y el acantilado tiene que llegar siempre al agua.
    m.position.set(-13.88 - 45 * Math.cos(0.95), -0.04 - 45 * Math.sin(0.95), -(DELANTE - DETRAS) / 2);
    return m;
  }

  private crearMar(): THREE.Mesh {
    const N = 256;
    const ctx = lienzo(N, N);
    const img = ctx.createImageData(N, N);
    const h = (x: number, y: number) => {
      const [u, v] = [(x / N) * 6.2832, (y / N) * 6.2832];
      return Math.sin(u * 3 + Math.sin(v * 2) * 1.4) + 0.6 * Math.sin(v * 7 + Math.sin(u * 4)) + 0.4 * Math.sin(u * 11 + v * 9) + 0.25 * Math.sin(v * 21 - u * 13);
    };
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = (y * N + x) * 4;
        img.data[i] = 128 + (h(x - 1, y) - h(x + 1, y)) * 90;
        img.data[i + 1] = 128 + (h(x, y - 1) - h(x, y + 1)) * 90;
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const normal = textura(ctx, false);
    normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
    normal.repeat.set(3800 / 40, 3800 / 40);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(3800, 3800).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x31405e, roughness: 0.2, metalness: 0.6, normalMap: normal, normalScale: new THREE.Vector2(0.55, 0.55), fog: false }),
    );
    return m;
  }

  private crearFilas() {
    const solido = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 });
    const anadir = (f: Fila, sombra = false) => {
      f.malla.castShadow = sombra;
      this.filas.push(f);
      this.grupo.add(f.malla);
    };
    const v = CARRETERA.valla;

    // Quitamiedos: un módulo de 8 m por instancia, con postes y captafaros.
    const modulos: THREE.BufferGeometry[] = [];
    for (const l of [-1, 1]) {
      modulos.push(pintar(caja(0.07, 0.13, 8, l * (v + 0.06), 0.72, -4), 0xb9bcc4));
      modulos.push(pintar(caja(0.04, 0.12, 8, l * (v + 0.12), 0.6, -4), 0x7d808a));
      modulos.push(pintar(caja(0.07, 0.13, 8, l * (v + 0.06), 0.48, -4), 0xb9bcc4));
      for (const z of [-2, -6]) modulos.push(pintar(caja(0.12, 0.85, 0.14, l * (v + 0.2), 0.35, z), 0x74767e));
    }
    anadir(new Fila(unir(modulos), metal, 8, () => {}, 440));
    const captafaros = unir([
      pintar(caja(0.05, 0.07, 0.06, v + 0.02, 0.84, -4), 0xffc25a, 1.6), pintar(caja(0.05, 0.07, 0.06, -v - 0.02, 0.84, -4), 0xff5a3c, 1.6),
    ]);
    anadir(new Fila(captafaros, new THREE.MeshBasicMaterial({ vertexColors: true }), 16, () => {}, 300));

    // Paneles de curva: en el lado de fuera y solo donde hay que tener cuidado.
    for (const sentido of [1, -1]) {
      const dibujo = dibujarPanel(sentido);
      const cara = new THREE.MeshStandardMaterial({ map: dibujo, emissiveMap: dibujo, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.6 });
      const colocar = (i: number, m: THREE.Matrix4) => {
        const k = COSTA.curvatura(i * SEPARACION_PANELES) * sentido;
        if (k < 1 / 420 || enTunel(i * SEPARACION_PANELES)) m.makeScale(0, 0, 0);
        else m.makeTranslation(-sentido * (v + 0.55), 0, 0);
      };
      anadir(new Fila(new THREE.PlaneGeometry(1.5, 1.5).translate(0, 1.75, 0), cara, SEPARACION_PANELES, colocar));
      anadir(new Fila(pintar(caja(0.09, 1.1, 0.09, 0, 0.55, -0.04), 0x74767e), metal, SEPARACION_PANELES, colocar));
    }

    // Señal de peligro a ambos lados antes de cada curva cerrada.
    for (const sentido of [1, -1] as const) {
      const sitios = new Set(COSTA.cerradas.filter((c) => c.sentido === sentido).map((c) => Math.round((c.inicio - AVISO) / 10)));
      const vuelta = COSTA.largo / 10;
      const dibujo = dibujarPeligro(sentido);
      const cara = new THREE.MeshStandardMaterial({ map: dibujo, emissiveMap: dibujo, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.6, alphaTest: 0.5 });
      for (const lado of [1, -1]) {
        const colocar = (i: number, m: THREE.Matrix4) => {
          if (sitios.has(modulo(i, vuelta))) m.makeTranslation(lado * (v + 0.6), 0, 0);
          else m.makeScale(0, 0, 0);
        };
        anadir(new Fila(new THREE.PlaneGeometry(1.7, 1.7).translate(0, 2.7, 0), cara, 10, colocar, 400));
        anadir(new Fila(pintar(caja(0.1, 2.6, 0.1, 0, 1.3, -0.06), 0x8a8d96), metal, 10, colocar, 400));
      }
    }

    // Farolas alternas, con su charco de luz en el asfalto.
    const farola = unir([
      pintar(new THREE.CylinderGeometry(0.07, 0.13, 9, 6).translate(0, 4.5, 0), 0x4a4c57),
      pintar(caja(3.2, 0.09, 0.12, -1.5, 9, 0), 0x4a4c57), pintar(caja(0.95, 0.12, 0.34, -2.9, 8.96, 0), 0x33353e),
    ]);
    const ladoFarola = (i: number, m: THREE.Matrix4) => {
      if (enTunel(i * 30)) m.makeScale(0, 0, 0);
      else if (modulo(i, 2)) m.makeTranslation(v + 1, 0, 0); else m.makeRotationY(Math.PI).setPosition(-v - 1, 0, 0);
    };
    anadir(new Fila(farola, metal, 30, ladoFarola));
    anadir(new Fila(
      pintar(caja(0.8, 0.05, 0.28, -2.9, 8.88, 0), 0xffd9a0, 3.2), new THREE.MeshBasicMaterial({ vertexColors: true }), 30, ladoFarola,
    ));
    const luz = new THREE.PlaneGeometry(13, 17, 1, 6).rotateX(-Math.PI / 2).translate(-4.4, 0.02, 0);
    anadir(new Fila(luz, new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,190,110,.34)', 'rgba(255,170,90,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), 30, ladoFarola, 260));

    const giro = new THREE.Matrix4();
    anadir(new Fila(crearPalmera(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 15, (i, m, azar) => {
      const izquierda = azar() < 0.4;
      const x = izquierda ? -v - 1.6 - azar() * 0.8 : 15.5 + azar() * 16;
      const e = enTunel(i * 15) ? 0 : 0.8 + azar() * 0.5;
      m.makeScale(e, e, e).premultiply(giro.makeRotationY(azar() * 6.28));
      const z = -azar() * 11;
      // El terreno se repite: la altura se toma en la misma posición de su dibujo.
      m.setPosition(x, izquierda ? -0.2 : altura(x, modulo(-(i * 15) + z, TRAMO_TERRENO)) - 0.1, z);
    }), true);
    anadir(new Fila(crearArbusto(), solido, 7, (i, m, azar) => {
      const x = 14.5 + azar() ** 2 * 32;
      const e = enTunel(i * 7, 5) ? 0 : 0.4 + azar() * 0.9;
      const z = -azar() * 6;
      m.makeScale(e, e, e).premultiply(giro.makeRotationY(azar() * 6.28));
      m.setPosition(x, altura(x, modulo(-(i * 7) + z, TRAMO_TERRENO)), z);
    }, 320));
  }

  private crearExtras() {
    const giro = new THREE.Matrix4();
    const anadir = (desde: Calidad, f: Fila, sombra = false) => {
      f.malla.castShadow = sombra;
      f.malla.receiveShadow = sombra;
      this.extras.push({ fila: f, desde });
      this.grupo.add(f.malla);
    };
    const enLadera = (separacion: number, x: number, z: number, i: number) => altura(x, modulo(-(i * separacion) + z, TRAMO_TERRENO));
    const hierba = crearHierba();
    const matHierba = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    const filaHierba = (separacion: number, xMin: number, xMax: number, sal: number) => new Fila(hierba, matHierba, separacion, (i, m, azar) => {
      for (let k = 0; k < sal; k++) azar();
      const izquierda = sal === 0 && azar() < 0.4;
      const x = izquierda ? -13.2 : xMin + azar() * (xMax - xMin);
      const e = enTunel(i * separacion, 2) ? 0 : 0.7 + azar() * 0.8;
      const z = -azar() * separacion;
      // Junto al mar solo hay metro y medio entre la valla y el acantilado: matas estrechas.
      if (izquierda) m.makeScale(e * 0.4, e, e);
      else m.makeScale(e, e, e).premultiply(giro.makeRotationY(azar() * 6.28));
      m.setPosition(x, izquierda ? -0.04 : enLadera(separacion, x, z, i) - 0.03, z);
    }, 190);
    anadir('media', filaHierba(1, 14.3, 17, 0));
    anadir('media', filaHierba(1.25, 16, 30, 3));
    anadir('alta', filaHierba(0.7, 14.3, 24, 6));
    anadir('alta', filaHierba(0.8, 20, 44, 9));
    anadir('media', new Fila(crearRoca(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 9, (i, m, azar) => {
      const x = 14.5 + azar() ** 2 * 50;
      const e = enTunel(i * 9, 9) ? 0 : 0.3 + azar() ** 3 * 2.4;
      const z = -azar() * 9;
      m.makeScale(e, e, e).premultiply(giro.makeRotationY(azar() * 6.28)).setPosition(x, enLadera(9, x, z, i), z);
    }, 360), true);
    const { muros, ventanas } = crearCasas();
    const colocarCasas = (i: number, m: THREE.Matrix4, azar: () => number) => {
      const x = 52 + azar() * 70;
      const z = -azar() * 40;
      if (azar() < 0.25 || COSTA.puerto(i * 70) > 0 || COSTA.puerto(i * 70 + 45) > 0) m.makeScale(0, 0, 0);
      else m.makeRotationY((azar() - 0.5) * 0.5).setPosition(x, enLadera(70, x, z, i) + 0.4, z);
    };
    anadir('baja', new Fila(muros, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 70, colocarCasas));
    anadir('baja', new Fila(ventanas, new THREE.MeshBasicMaterial({ vertexColors: true }), 70, colocarCasas));
  }

  cambiarCalidad(c: Calidad) {
    const nivel: Record<Calidad, number> = { baja: 0, media: 1, alta: 2 };
    for (const { fila, desde } of this.extras) fila.malla.visible = nivel[c] >= nivel[desde];
  }

  private crearArco(): THREE.Group {
    const g = new THREE.Group();
    const v = CARRETERA.valla + 0.9;
    this.portico = new THREE.Mesh(unir([
      pintar(caja(0.5, 7.4, 0.5, -v, 3.7, 0), 0x2b2d38), pintar(caja(0.5, 7.4, 0.5, v, 3.7, 0), 0x2b2d38),
      pintar(caja(v * 2, 1.5, 0.4, 0, 6.9, 0), 0x1d1f29),
    ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }));
    this.rotulo = new THREE.Mesh(new THREE.PlaneGeometry(v * 2 - 1, 1.3), this.cartel.material);
    const linea = new THREE.Mesh(new THREE.PlaneGeometry(CARRETERA.bordeAsfalto * 2, 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a35 }));
    linea.position.y = 0.015;
    g.add(this.portico, this.rotulo, linea);
    return g;
  }

  /** `arco`: dónde está el control o la meta que se ve. */
  actualizar(s: number, arco: number, meta: boolean, tiempo: number, trazado: Trazado) {
    this.asfalto.position.z = -(DELANTE - DETRAS) / 2 + modulo(s, TRAMO);
    this.terreno.position.z = modulo(s, TRAMO_TERRENO);
    const normal = (this.mar.material as THREE.MeshStandardMaterial).normalMap!;
    // El mar mira siempre al norte: se gira al contrario que la carretera y las olas pasan según se avanza.
    const rumbo = trazado.rumbo(s);
    this.mar.rotation.y = rumbo;
    this.mar.position.y = MAR - trazado.altura(s);
    const avance = s - this.sPrevia;
    this.sPrevia = s;
    if (Math.abs(avance) < 60) {
      this.navegado.x += avance * Math.sin(rumbo);
      this.navegado.y += avance * Math.cos(rumbo);
    }
    normal.offset.set(modulo(this.navegado.x / 40 + tiempo * 0.012, 1), modulo(this.navegado.y / 40 + tiempo * 0.02, 1));
    this.arcenes.offset.y = modulo(s / 4, 1);
    for (const f of this.filas) f.actualizar(s);
    for (const { fila } of this.extras) if (fila.malla.visible) fila.actualizar(s);
    this.tuneles.actualizar(s, DELANTE);
    const d = arco - s;
    this.arco.position.z = -d;
    this.arco.visible = d < DELANTE && d > -60;
    // En un túnel el pórtico no cabe: se cuelga del techo un solo rótulo, el del centro.
    const dentro = enTunel(arco, 2);
    this.portico.visible = !dentro;
    this.rotulo.scale.x = dentro ? 0.36 : 1;
    this.rotulo.position.set(0, dentro ? 6.55 : 6.9, 0.22);
    this.cartel.control.repeat.x = dentro ? 0.36 : 1;
    this.cartel.control.offset.x = dentro ? 0.32 : 0;
    this.cartel.material.map = meta ? this.cartel.meta : this.cartel.control;
  }
}
