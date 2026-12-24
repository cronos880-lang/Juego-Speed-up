import * as THREE from 'three/webgpu';
import { attribute, max, step } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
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

const liso = (color: number, roughness: number, metalness: number, side: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side });
/** Materiales iguales en todos los coches: se comparten. */
const COMUNES: Record<string, THREE.Material> = {
  cristal: new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.04, metalness: 0.4, transparent: true, opacity: 0.55 }),
  faros: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffecc8, emissiveIntensity: 3 }),
  led: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 1.4 }),
  goma: liso(0x0c0c0e, 0.85, 0),
  metal: liso(0x8d9098, 0.32, 0.85),
  cromo: liso(0xc4c7cd, 0.15, 1),
  amarillo: liso(0xe8b400, 0.4, 0.1),
  negro: liso(0x0d0d10, 0.5, 0.2, THREE.DoubleSide),
  interior: liso(0x131316, 0.8, 0, THREE.DoubleSide),
  cuero: liso(0x2a1a14, 0.65, 0, THREE.DoubleSide),
};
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
    const tono = luz ?? (nombre === 'pintura' ? color : nombre === 'cristal' ? 0x14181f : (COMUNES[nombre] as THREE.MeshStandardMaterial | undefined)?.color.getHex() ?? 0x0d0d10);
    piezas.push(pintar(enMetros(o.geometry as THREE.BufferGeometry, o.matrixWorld), tono, luz ? 2 : 1));
  });
  const malla = new THREE.Mesh(unir(piezas), LEJANO);
  malla.visible = false;
  return malla;
}
/** Lo que pasa de blanco son luces: brillan por sí solas. */
const LEJANO = (() => {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.2 });
  const c = attribute<'vec3'>('color', 'vec3');
  const luz = step(1.5, max(c.r, max(c.g, c.b)));
  m.colorNode = c.mul(luz.oneMinus());
  m.emissiveNode = c.mul(luz);
  return m;
})();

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

export class ModeloCoche {
  readonly grupo = new THREE.Group();
  private readonly cuerpo = new THREE.Group();
  private readonly ruedas: THREE.Object3D[] = [];
  private readonly ejes: THREE.Group[] = [];
  private readonly luzTrasera = new THREE.MeshStandardMaterial({ color: 0x7a0505, roughness: 0.25, emissive: 0xff1808 });
  private readonly luzFreno = new THREE.MeshStandardMaterial({ color: 0x8a0606, roughness: 0.25, emissive: 0xff1808 });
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
      pintura: new THREE.MeshPhysicalMaterial({ color, roughness: 0.36, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
      pilotos: this.luzTrasera,
      freno: this.luzFreno,
    };
    /** Las piezas pequeñas no proyectan sombra: no se nota y cuesta dibujarlas otra vez. */
    const conSombra = new Set(['pintura', 'goma', 'interior']);
    modelo.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const nombre = (o.material as THREE.Material).name;
      o.material = materiales[nombre] ?? materiales.negro!;
      o.castShadow = conSombra.has(nombre);
    });

    for (const [i, nombre] of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].entries()) {
      const rueda = modelo.getObjectByName(nombre);
      if (!rueda) throw new Error(`Al modelo le falta la pieza ${nombre}`);
      const eje = new THREE.Group();
      eje.position.copy(rueda.position);
      eje.position.z += ficha.centro;
      rueda.position.set(0, 0, 0);
      eje.add(rueda);
      this.grupo.add(eje);
      this.ruedas[i] = rueda;
      this.ejes[i] = eje;
    }
    modelo.position.z = ficha.centro;
    this.cuerpo.add(modelo);

    const conductor = new THREE.Mesh(piloto(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
    conductor.position.set(-0.35, ficha.asiento?.y ?? 0, ficha.centro + (ficha.asiento?.z ?? 0));
    this.cuerpo.add(conductor);
    this.detalle.push(modelo, conductor, ...this.ejes);
    if (this.lejano) {
      this.lejano.position.z = ficha.centro;
      this.cuerpo.add(this.lejano);
    }

    this.brillo = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,40,20,.45)', 'rgba(255,20,10,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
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

    this.luzTrasera.emissiveIntensity = e.freno ? 9 : 1.6;
    this.luzFreno.emissiveIntensity = e.freno ? 12 : 0.8;
    this.brillo.visible = e.freno;
    const potencia = e.nitro ? 0.75 + 0.25 * Math.sin(e.tiempo * 90) : 0;
    for (const l of this.llamas) {
      l.visible = e.nitro;
      l.scale.set(0.8 + potencia * 0.4, 0.8 + potencia * 0.4, 0.5 + potencia * (v / COCHE.velocidadNitro) * 1.1);
    }
  }
}
