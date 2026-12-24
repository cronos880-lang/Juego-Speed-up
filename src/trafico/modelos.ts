import * as THREE from 'three/webgpu';
import { instanceColor, mix, texture, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { pulido } from '../ambiente/entorno';
import { caja, lienzo, mancha, pintar, textura, unir } from '../nucleo/geometria';
import { orientacion } from '../fisica/mundo';
import { mezclar } from '../nucleo/util';
import { MODELOS, type Modelo, type Trafico, type Vehiculo } from './trafico';
import trafico from '../recursos/trafico.glb?url';

const MAXIMO = 40;
const UNO = new THREE.Vector3(1, 1, 1);
const paleta = (...c: number[]) => c.map((x) => new THREE.Color(x));
const COLORES = paleta(0xd8dade, 0x9aa0a8, 0x2e323c, 0x24406e, 0x7d1f22, 0xe6e2d6, 0x3f5a4a, 0xb58a3a, 0x5c6f86, 0x4a2430, 0xc9c2b0);
const VIVOS = paleta(0xd9480f, 0xe0a010, 0x1d5fa8, 0xa81c1c, 0xe8e8ea, 0x2f7a4f, 0x23262e);
/** Los modelos con personalidad llevan los colores que les pegan. */
const PALETAS: Partial<Record<Modelo, THREE.Color[]>> = {
  golf2: VIVOS, m3: VIVOS, z280: VIVOS,
  brougham: paleta(0x4a1218, 0x1c1f28, 0xc9bfa5, 0x24364f, 0x8d8f94), deville: paleta(0x7fa9b0, 0xd9cdb0, 0x5a1a20, 0x2c3a52, 0xb9c4a4),
  trailer: paleta(0x9c1c1c, 0x1d4f94, 0xe3e3e5, 0xd9760f, 0x1f5a3c, 0x23262e),
};
const ASPECTOS = Object.keys(MODELOS) as Modelo[];
/** A partir de esta distancia basta con la versión ligera del modelo. */
const DETALLE = { entra: 40, sale: 47 };

export async function cargarTrafico(): Promise<THREE.Group> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(trafico);
  return scene;
}

/**
 * Un solo material por modelo. La textura de datos dice, punto a punto, cuánto se tiñe con el color
 * de cada coche (rojo), la rugosidad (verde) y la luz propia de pilotos y faros (azul).
 */
function materialVehiculo(original: THREE.MeshStandardMaterial, luces = 2.6, ligero = false): THREE.Material {
  const color = texture(original.map!).rgb;
  const datos = texture(original.roughnessMap!);
  // El motor multiplica todo por el color de la instancia: se compensa donde no hay pintura.
  const tenido = color.mul(mix(vec3(1), instanceColor, datos.r)).div(instanceColor);
  const barniz = datos.g.oneMinus().clamp(0, 1).mul(1.15);
  const m = pulido({ color: tenido, barniz, metal: datos.r.mul(ligero ? 0.15 : 0.45), borroso: ligero ? 0.6 : 0.3, luz: color.mul(datos.b).mul(luces) });
  return m;
}

/** Al camión le faltan las luces en su textura. */
function lucesCamion(): THREE.BufferGeometry {
  const { semiLargo } = MODELOS.camion;
  const barra = pintar(caja(2.3, 0.24, 0.06, 0, 1.02, semiLargo - 0.05), 0x0c0c0e);
  return unir([barra, ...[-1, 1].flatMap((l) => [
    pintar(caja(0.3, 0.16, 0.05, l * 0.95, 0.78, -semiLargo + 0.02), 0xfff0d0, 2.4),
    pintar(caja(0.34, 0.14, 0.05, l * 0.92, 1.02, semiLargo), 0xff2616, 1.5),
  ])]);
}

interface Lote { cerca: THREE.InstancedMesh; lejos: THREE.InstancedMesh }

export class VistaTrafico {
  readonly grupo = new THREE.Group();
  private readonly lotes: Record<Modelo, Lote>;
  private readonly luces: THREE.InstancedMesh;
  private readonly faros: THREE.InstancedMesh;
  private readonly sombras: THREE.InstancedMesh;
  /** Vehículos dibujados al detalle: el margen entre entrar y salir evita que parpadeen. */
  private readonly detallados = new WeakSet<Vehiculo>();
  private readonly m = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();

  /** Un modelo del tráfico, en metros. */
  private static pieza(modelos: THREE.Group, nombre: string) {
    const o = modelos.getObjectByName(nombre);
    if (!(o instanceof THREE.Mesh)) throw new Error(`Falta el modelo ${nombre}`);
    o.updateMatrixWorld();
    // El archivo guarda las medidas comprimidas: se devuelven a metros.
    return { geometria: enMetros(o.geometry as THREE.BufferGeometry, o.matrixWorld), original: o.material as THREE.MeshStandardMaterial };
  }

  /** Modelo ligero con las luces apagadas, para los coches aparcados. */
  static aparcado(modelos: THREE.Group, modelo: Modelo) {
    const { geometria, original } = VistaTrafico.pieza(modelos, `${modelo}-lejos`);
    // Con tan pocos triángulos, las caras se verían como cristales: se redondean las esquinas suaves.
    return { geometria: toCreasedNormals(geometria, 0.75), material: materialVehiculo(original, 0, true) };
  }

  constructor(modelos: THREE.Group) {
    const instancias = (g: THREE.BufferGeometry, m: THREE.Material, n = MAXIMO) => {
      const x = new THREE.InstancedMesh(g, m, n);
      x.frustumCulled = false;
      x.count = 0;
      this.grupo.add(x);
      return x;
    };
    const lote = (aspecto: Modelo): Lote => {
      const pieza = (nivel: string) => VistaTrafico.pieza(modelos, `${aspecto}-${nivel}`);
      const [cerca, lejos] = [pieza('cerca'), pieza('lejos')];
      const material = materialVehiculo(cerca.original);
      const r = { cerca: instancias(cerca.geometria, material), lejos: instancias(lejos.geometria, material) };
      // La sombra real solo alcanza a los cercanos; los demás llevan una mancha debajo.
      r.cerca.castShadow = true;
      for (const x of [r.cerca, r.lejos]) x.setColorAt(0, COLORES[0]!);
      return r;
    };
    this.lotes = Object.fromEntries(ASPECTOS.map((a) => [a, lote(a)])) as Record<Modelo, Lote>;
    this.luces = instancias(lucesCamion(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.sombras = instancias(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materialSombra());
    this.faros = instancias(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,236,200,.85)', 'rgba(255,190,120,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), MAXIMO * 2);
  }

  actualizar(trafico: Trafico, s: number, alfa: number) {
    for (const a of ASPECTOS) this.lotes[a].cerca.count = this.lotes[a].lejos.count = 0;
    this.luces.count = 0;
    let faros = 0;
    let sombras = 0;
    for (const t of trafico.vehiculos) {
      const f = t.fisico;
      const z = -(mezclar(f ? f.posePrevia.s : t.sPrevia, t.s, alfa) - s);
      if (z > 60) continue;
      const cerca = Math.abs(z) < (this.detallados.has(t) ? DETALLE.sale : DETALLE.entra);
      if (cerca) this.detallados.add(t);
      else this.detallados.delete(t);
      const lote = this.lotes[t.modelo][cerca ? 'cerca' : 'lejos'];
      if (lote.count >= MAXIMO) continue;
      const i = lote.count++;
      let x = t.x;
      let angulo = t.sentido === 1 ? 0 : Math.PI;
      if (f) {
        // Con cuerpo físico puede ir de lado, inclinado o por los aires.
        const [a, b] = [f.posePrevia, f.pose];
        this.q.set(a.qx, a.qy, a.qz, a.qw).slerp(this.q2.set(b.qx, b.qy, b.qz, b.qw), alfa);
        x = mezclar(a.x, b.x, alfa);
        angulo = -orientacion(b);
        this.m.compose(this.p.set(x, mezclar(a.y, b.y, alfa), z), this.q, UNO);
      } else {
        this.m.makeRotationY(angulo).setPosition(x, 0, z);
      }
      lote.setMatrixAt(i, this.m);
      const colores = PALETAS[t.modelo] ?? COLORES;
      lote.setColorAt(i, colores[t.color % colores.length]!);
      if (t.modelo === 'camion') this.luces.setMatrixAt(this.luces.count++, this.m);
      if (sombras < MAXIMO) {
        this.m.makeScale(t.semiAncho * 2.7, 1, t.semiLargo * 2.45).premultiply(this.m2.makeRotationY(angulo)).setPosition(x, 0.018, z);
        this.sombras.setMatrixAt(sombras++, this.m);
      }
      if (t.sentido === -1 && !f?.averiado) faros = this.ponerFaros(t, x, z, faros);
    }
    for (const a of ASPECTOS) for (const x of [this.lotes[a].cerca, this.lotes[a].lejos]) {
      // Con tantos modelos, los que no están en pantalla no deben costar nada.
      x.visible = x.count > 0;
      if (!x.visible) continue;
      x.instanceMatrix.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    }
    this.luces.instanceMatrix.needsUpdate = true;
    this.sombras.count = sombras;
    this.sombras.instanceMatrix.needsUpdate = true;
    this.faros.count = faros;
    this.faros.instanceMatrix.needsUpdate = true;
  }

  /** Halo de los faros que vienen de frente: ayuda a verlos de lejos. */
  private ponerFaros(t: Vehiculo, x: number, z: number, n: number): number {
    const lejos = Math.min(-z / 300, 1);
    const e = 0.8 + lejos * 2.7;
    for (const l of [-1, 1]) {
      if (n >= MAXIMO * 2) break;
      this.m.makeScale(e, e, 1).setPosition(x + l * 0.66, 0.72, z + t.semiLargo + 0.12);
      this.faros.setMatrixAt(n++, this.m);
    }
    return n;
  }
}

/** Los archivos guardan las medidas comprimidas: las devuelve a metros. */
export function enMetros(g: THREE.BufferGeometry, matriz: THREE.Matrix4): THREE.BufferGeometry {
  const r = new THREE.BufferGeometry().setIndex(g.index);
  for (const nombre of ['position', 'normal', 'uv']) {
    const a = g.getAttribute(nombre);
    if (!a) continue;
    const x = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) x[i * a.itemSize + k] = a.getComponent(i, k);
    r.setAttribute(nombre, new THREE.BufferAttribute(x, a.itemSize));
  }
  return r.applyMatrix4(matriz);
}

/**
 * Sombra de contacto: el hueco entre el coche y el suelo, casi negro, que se abre en penumbra fuera de la carrocería.
 * Es lo que lo asienta en la calzada cuando no hay sol.
 */
export function materialSombra(): THREE.MeshBasicMaterial {
  mapaSombra ??= dibujarSombra();
  return new THREE.MeshBasicMaterial({ map: mapaSombra, transparent: true, depthWrite: false });
}
let mapaSombra: THREE.CanvasTexture | undefined;
function dibujarSombra(): THREE.CanvasTexture {
  const [W, H] = [64, 128];
  const ctx = lienzo(W, H);
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = [Math.abs((x + 0.5) / W * 2 - 1), Math.abs((y + 0.5) / H * 2 - 1)];
    // Distancia a un rectángulo de esquinas redondas, la planta del coche.
    const [a, b] = [Math.max(0, u - 0.36) * 1.65, Math.max(0, v - 0.5) * 3.2];
    const d = Math.min(1, Math.hypot(a, b));
    const fuera = Math.min(1, Math.max(0, (1 - Math.max(u, v) ** 6) * 3));
    const contacto = Math.max(0, 1 - Math.hypot((u - 0.52) / 0.17, (v - 0.44) / 0.15)) * 0.5;
    img.data.set([5, 4, 7, 255 * Math.min(0.97, ((1 - d) ** 2 * (1 + d) * 0.93 + contacto) * fuera)], (y * W + x) * 4);
  }
  ctx.putImageData(img, 0, 0);
  return textura(ctx);
}
