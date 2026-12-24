import * as THREE from 'three/webgpu';
import { attribute, max, normalWorld, step, uniform, uv, vec3, vertexColor } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { cristal, hastaOjo, pulido } from '../ambiente/entorno';
import { mancha, pintar, unir } from '../nucleo/geometria';
import { COCHE } from '../datos/ajustes';
import { enMetros } from '../trafico/modelos';
import { COCHES, type Ficha, type NombreCoche } from './coches';
import f458 from '../recursos/coches/f458.glb?url';
import p911 from '../recursos/coches/p911.glb?url';
import huracan from '../recursos/coches/huracan.glb?url';
import mclaren from '../recursos/coches/mclaren.glb?url';
import corvette from '../recursos/coches/corvette.glb?url';
import mustang from '../recursos/coches/mustang.glb?url';
import m3 from '../recursos/coches/m3.glb?url';
import concepto from '../recursos/coches/concepto.glb?url';

const ARCHIVOS: Record<NombreCoche, string> = { f458, p911, huracan, mclaren, corvette, mustang, m3, concepto };

export type Modelos = Record<NombreCoche, THREE.Group>;

export async function cargarModelos(): Promise<Modelos> {
  const abrir = async ([nombre, url]: [string, string]) => [nombre, (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).scene];
  return Object.fromEntries(await Promise.all(Object.entries(ARCHIVOS).map(abrir))) as Modelos;
}

const tono = (c: number) => { const { r, g, b } = new THREE.Color(c); return vec3(r, g, b); };
const acabado = (color: number, barniz: number, metal: number, borroso = 0.5, lados: THREE.Side = THREE.FrontSide) => pulido({ color: tono(color), barniz, metal, borroso, lados });
/** Materiales iguales en todos los coches: se comparten. */
const COMUNES: Record<string, THREE.Material> = {
  cristal: cristal(),
  faros: pulido({ color: tono(0xffffff), barniz: 1, metal: 0, borroso: 0.1, luz: tono(0xffecc8).mul(3) }),
  led: pulido({ color: tono(0xffffff), barniz: 1, metal: 0, borroso: 0.1, luz: tono(0xfff4e0).mul(1.4) }),
  goma: acabado(0x101012, 0.12, 0),
  metal: acabado(0x8d9098, 0.6, 0.85, 0.2),
  cromo: acabado(0xd8dade, 1, 1, 0.05),
  amarillo: acabado(0xe8b400, 0.7, 0.1),
  negro: acabado(0x0b0b0d, 0.55, 0, 0.2, THREE.DoubleSide),
  interior: acabado(0x131316, 0.1, 0, 0.5, THREE.DoubleSide),
  cuero: acabado(0x2a1a14, 0.25, 0, 0.5, THREE.DoubleSide),
};
const BASES: Record<string, number> = { goma: 0x101012, metal: 0x8d9098, cromo: 0xc4c7cd, amarillo: 0xe8b400, negro: 0x0b0b0d, interior: 0x131316, cuero: 0x2a1a14 };
const LUCES: Record<string, number> = { pilotos: 0xff1808, freno: 0xff1808, faros: 0xffecc8, led: 0xfff4e0 };

/** El coche entero en una sola pieza ligera, con los colores en los vértices. */
function versionLejana(modelo: THREE.Object3D, color: number): THREE.Mesh | null {
  const lejos = modelo.getObjectByName('lejos');
  if (!lejos) return null;
  lejos.removeFromParent();
  lejos.updateMatrixWorld(true);
  const piezas: THREE.BufferGeometry[] = [];
  lejos.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const nombre = (o.material as THREE.Material).name;
    const luz = LUCES[nombre];
    const tono = luz ?? (nombre === 'pintura' ? color : nombre === 'cristal' ? 0x14181f : BASES[nombre] ?? 0x0d0d10);
    piezas.push(pintar(enMetros(o.geometry as THREE.BufferGeometry, o.matrixWorld), tono, luz ? 2 : 1));
  });
  const malla = new THREE.Mesh(unir(piezas), LEJANO);
  malla.visible = false;
  return malla;
}
/** Lo que pasa de blanco son luces: brillan por sí solas. */
const LEJANO = (() => {
  const c = attribute<'vec3'>('color', 'vec3');
  const luz = step(1.5, max(c.r, max(c.g, c.b)));
  return pulido({ color: c.mul(luz.oneMinus()), barniz: 0.8, metal: 0.4, borroso: 0.2, luz: c.mul(luz) });
})();

/**
 * Llanta en movimiento: a partir de cierta velocidad el ojo no ve los radios, sino un disco con anillos. Tapa poco a
 * poco la llanta de verdad, que a esa velocidad parecería girar a saltos.
 */
const GIRO = (() => {
  const r = uv().sub(0.5).length().mul(2);
  const anillo = (centro: number, ancho: number) => r.sub(centro).div(ancho).pow(2).negate().exp();
  return { claridad: anillo(0.92, 0.07).mul(0.9).add(anillo(0.5, 0.26).mul(0.42)).add(anillo(0.13, 0.07).mul(0.5)).add(0.08), dentro: r.smoothstep(1, 0.97) };
})();

/** Piloto con volumen: el centro de la lámpara, más vivo que los bordes, y el barniz de la tulipa por encima. */
function lampara(color: number, fuerza: THREE.Node<'float'>): THREE.Material {
  const c = tono(color);
  const frente = normalWorld.dot(hastaOjo).clamp(0, 1);
  return pulido({ color: c.mul(0.35), barniz: 1, metal: 0, borroso: 0.05, luz: c.mul(frente.pow(3).mul(1.15).add(0.12)).mul(fuerza) });
}

/** Piloto sencillo: casco, visera, torso y brazos hasta el volante. */
function piloto(): THREE.BufferGeometry {
  const brazo = (x: number) => new THREE.CapsuleGeometry(0.045, 0.34, 3, 8).rotateX(1.25).translate(x, 0.76, -0.1);
  return unir([
    pintar(new THREE.SphereGeometry(0.135, 20, 14).scale(0.95, 1, 1.1).translate(0, 1.0, 0.16), 0xe9e9ec),
    pintar(new THREE.SphereGeometry(0.137, 20, 8, Math.PI * 1.12, Math.PI * 0.76, 1.15, 0.6).scale(0.95, 1, 1.1).translate(0, 1.0, 0.16), 0x08090c),
    pintar(new THREE.CapsuleGeometry(0.17, 0.26, 4, 12).scale(1.15, 1, 0.75).translate(0, 0.66, 0.2), 0x1b1d24),
    pintar(brazo(-0.16), 0x1b1d24), pintar(brazo(0.16), 0x1b1d24),
  ]);
}

const CONDUCTOR = pulido({ color: vertexColor().rgb, barniz: 0.6, metal: 0, borroso: 0.3 });

export class ModeloCoche {
  readonly grupo = new THREE.Group();
  private readonly cuerpo = new THREE.Group();
  private readonly ruedas: THREE.Object3D[] = [];
  private readonly ejes: THREE.Group[] = [];
  private readonly luzTrasera = uniform(1.6);
  private readonly luzFreno = uniform(0.8);
  private readonly velo = uniform(0);
  private readonly girando: THREE.Mesh[] = [];
  private readonly llamas: THREE.Mesh[] = [];
  private readonly brillo: THREE.Mesh;
  /** Luz de los faros en el suelo. Va aparte: no se inclina con el coche. */
  readonly haz: THREE.Mesh;

  private readonly ficha: Ficha;
  private readonly lejano: THREE.Mesh | null;
  private readonly detalle: THREE.Object3D[] = [];

  constructor(modelos: Modelos, nombre: NombreCoche, color: number = COCHES[nombre].color) {
    const ficha: Ficha = this.ficha = COCHES[nombre];
    const modelo = modelos[nombre].clone(true);
    this.lejano = versionLejana(modelo, color);
    const materiales: Record<string, THREE.Material> = {
      ...COMUNES,
      pintura: pulido({ color: tono(color), barniz: 1, metal: 0.55, borroso: 0.08 }),
      pilotos: lampara(0xff1808, this.luzTrasera),
      freno: lampara(0xff1808, this.luzFreno),
    };
    // La carrocería está abierta por debajo: con una sola cara su sombra saldría hueca.
    materiales.pintura!.shadowSide = THREE.DoubleSide;
    /** Las piezas pequeñas no proyectan sombra: no se nota y cuesta dibujarlas otra vez. */
    const conSombra = new Set(['pintura', 'goma', 'interior', 'negro', 'cristal']);
    modelo.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const nombre = (o.material as THREE.Material).name;
      o.material = materiales[nombre] ?? materiales.negro!;
      o.castShadow = conSombra.has(nombre);
    });

    const velo = pulido({ color: vec3(0.42, 0.43, 0.46).mul(GIRO.claridad), barniz: 0.35, metal: 0.7, borroso: 0.5 });
    velo.transparent = true;
    velo.depthWrite = false;
    velo.opacityNode = this.velo.mul(GIRO.dentro);
    for (const [i, nombre] of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].entries()) {
      const rueda = modelo.getObjectByName(nombre);
      if (!rueda) throw new Error(`Al modelo le falta la pieza ${nombre}`);
      const eje = new THREE.Group();
      eje.position.copy(rueda.position);
      eje.position.z += ficha.centro;
      rueda.position.set(0, 0, 0);
      const caja = new THREE.Box3().setFromObject(rueda);
      const lado = i % 2 ? 1 : -1;
      const disco = new THREE.Mesh(new THREE.CircleGeometry(ficha.radio * 0.71, 28).rotateY((lado * Math.PI) / 2), velo);
      disco.position.x = (lado > 0 ? caja.max.x : caja.min.x) + lado * 0.006;
      eje.add(disco);
      this.girando.push(disco);
      eje.add(rueda);
      this.grupo.add(eje);
      this.ruedas[i] = rueda;
      this.ejes[i] = eje;
    }
    modelo.position.z = ficha.centro;
    this.cuerpo.add(modelo);

    const conductor = new THREE.Mesh(piloto(), CONDUCTOR);
    conductor.position.set(-0.35, ficha.asiento?.y ?? 0, ficha.centro + (ficha.asiento?.z ?? 0));
    this.cuerpo.add(conductor);
    this.detalle.push(modelo, conductor, ...this.ejes);
    if (this.lejano) {
      this.lejano.position.z = ficha.centro;
      this.cuerpo.add(this.lejano);
    }

    this.brillo = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,40,20,.13)', 'rgba(255,20,10,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.brillo.position.set(0, ficha.pilotos, ficha.cola);
    this.cuerpo.add(this.brillo);

    for (const x of ficha.escapes.x) {
      const g = new THREE.ConeGeometry(0.06, 1, 10, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
      const llama = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4aa8ff).multiplyScalar(2.4), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      llama.position.set(x, ficha.escapes.y, ficha.escapes.z);
      this.cuerpo.add(llama);
      this.llamas.push(llama);
    }
    this.grupo.add(this.cuerpo);

    // Luz de los faros sobre el asfalto.
    this.haz = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 17).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,236,205,.2)', 'rgba(255,220,180,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.haz.geometry.translate(0, 0, -10.5);
    this.haz.position.y = 0.025;
  }

  /** De lejos basta con la versión ligera: una sola orden de dibujo. */
  set lejos(si: boolean) {
    if (!this.lejano || this.lejano.visible === si) return;
    this.lejano.visible = si;
    for (const o of this.detalle) o.visible = !si;
  }

  actualizar(e: { v: number; giro: number; derrape: number; hundimiento: readonly number[]; bloqueadas: boolean; rpm: number; freno: boolean; nitro: boolean; dt: number; tiempo: number }) {
    const { v, dt } = e;
    const rapidez = Math.min(Math.abs(v) / 40, 1);
    // El motor hace vibrar un poco la carrocería.
    this.cuerpo.position.y = Math.sin(e.tiempo * (60 + e.rpm * 0.02)) * (0.0015 + (e.rpm / 7800) * 0.002);
    // En derrape las ruedas delanteras contravolantean.
    const direccion = -e.giro * 0.38 * (1 - rapidez * 0.6) + e.derrape * 0.75;
    for (const [i, eje] of this.ejes.entries()) {
      // Las ruedas siguen en el suelo aunque la carrocería suba, baje o se incline.
      eje.position.y = this.ficha.radio + e.hundimiento[i]!;
      if (i < 2) eje.rotation.y = direccion;
      if (i < 2 || !e.bloqueadas) this.ruedas[i]!.rotation.x -= (v / this.ficha.radio) * dt;
    }

    this.velo.value = e.bloqueadas ? 0 : THREE.MathUtils.smoothstep(Math.abs(v), 6, 26) * 0.86;
    for (const d of this.girando) d.visible = this.velo.value > 0.01;
    this.luzTrasera.value = e.freno ? 6 : 1.7;
    this.luzFreno.value = e.freno ? 8 : 0.7;
    this.brillo.visible = e.freno;
    const potencia = e.nitro ? 0.75 + 0.25 * Math.sin(e.tiempo * 90) : 0;
    for (const l of this.llamas) {
      l.visible = e.nitro;
      l.scale.set(0.8 + potencia * 0.4, 0.8 + potencia * 0.4, 0.5 + potencia * (v / COCHE.velocidadNitro) * 1.1);
    }
  }
}
