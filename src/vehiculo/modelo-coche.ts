import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mancha, pintar, unir } from '../nucleo/geometria';
import { COCHE } from '../datos/ajustes';
import deportivo from '../recursos/deportivo.glb?url';
import rival from '../recursos/rival.glb?url';

/** Lo que cambia de un deportivo a otro. */
interface Ficha {
  color: number;
  /** Cuánto hay que mover el modelo para que quede centrado: sus ejes no están a la misma distancia. */
  centro: number;
  radio: number;
  /** Altura de los pilotos y salidas de escape. */
  pilotos: number;
  escapes: { x: number[]; y: number; z: number };
}
export const COCHES = {
  jugador: { color: 0xd01212, centro: -0.17, radio: 0.36, pilotos: 0.84, escapes: { x: [-0.13, 0, 0.13], y: 0.31, z: 2.1 } },
  rival: { color: 0x0a8fb8, centro: 0, radio: 0.33, pilotos: 0.72, escapes: { x: [-0.5, -0.4, 0.4, 0.5], y: 0.27, z: 2.12 } },
} satisfies Record<string, Ficha>;

export interface Modelos { jugador: THREE.Group; rival: THREE.Group }

export async function cargarModelos(): Promise<Modelos> {
  const abrir = async (url: string) => (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).scene;
  const [a, b] = await Promise.all([abrir(deportivo), abrir(rival)]);
  return { jugador: a, rival: b };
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

  constructor(modelo: THREE.Group, private readonly ficha: Ficha) {
    const liso = (color: number, roughness: number, metalness: number, lados: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side: lados });
    const materiales: Record<string, THREE.Material> = {
      pintura: new THREE.MeshPhysicalMaterial({ color: ficha.color, roughness: 0.36, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.04 }),
      cristal: new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.04, metalness: 0.4, transparent: true, opacity: 0.55 }),
      pilotos: this.luzTrasera,
      freno: this.luzFreno,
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
    conductor.position.set(-0.35, 0, ficha.centro);
    this.cuerpo.add(conductor);

    this.brillo = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,40,20,.45)', 'rgba(255,20,10,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.brillo.position.set(0, ficha.pilotos, 2.24);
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
