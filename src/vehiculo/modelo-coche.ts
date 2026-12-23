import * as THREE from 'three/webgpu';
import { caja, carroceria, mancha, pintar, unir, type Seccion } from '../nucleo/geometria';
import { suavizar } from '../nucleo/util';
import { COCHE } from '../datos/ajustes';

/** Diseño propio, sin marcas: deportivo bajo y ancho. */
const CUERPO: Seccion[] = [
  { z: -2.24, w: 0.7, bajo: 0.24, hombro: 0.4, alto: 0.5 },
  { z: -2.12, w: 0.88, bajo: 0.17, hombro: 0.46, alto: 0.58 },
  { z: -1.75, w: 1.0, bajo: 0.16, hombro: 0.68, alto: 0.72 },
  { z: -1.38, w: 1.02, bajo: 0.16, hombro: 0.76, alto: 0.8 },
  { z: -0.85, w: 0.96, bajo: 0.15, hombro: 0.68, alto: 0.82, techo: 0.9 },
  { z: 0.4, w: 0.93, bajo: 0.15, hombro: 0.66, alto: 0.86, techo: 0.9 },
  { z: 1.1, w: 1.02, bajo: 0.16, hombro: 0.76, alto: 0.92, techo: 0.88 },
  { z: 1.65, w: 1.02, bajo: 0.18, hombro: 0.78, alto: 0.92, techo: 0.86 },
  { z: 2.1, w: 0.93, bajo: 0.28, hombro: 0.74, alto: 0.9, techo: 0.86 },
  { z: 2.2, w: 0.88, bajo: 0.36, hombro: 0.7, alto: 0.84, techo: 0.86 },
];
const CABINA: Seccion[] = [
  { z: -0.95, w: 0.7, bajo: 0.7, hombro: 0.72, alto: 0.74 },
  { z: -0.2, w: 0.74, bajo: 0.7, hombro: 0.92, alto: 1.14, techo: 0.8 },
  { z: 0.15, w: 0.75, bajo: 0.7, hombro: 0.94, alto: 1.2, techo: 0.8 },
  { z: 0.65, w: 0.74, bajo: 0.7, hombro: 0.94, alto: 1.17, techo: 0.8 },
  { z: 1.75, w: 0.62, bajo: 0.8, hombro: 0.88, alto: 0.93, techo: 0.8 },
];
const TECHO: Seccion[] = [
  { z: -0.16, w: 0.58, bajo: 1.1, hombro: 1.13, alto: 1.165 },
  { z: 0.15, w: 0.6, bajo: 1.12, hombro: 1.18, alto: 1.225 },
  { z: 0.68, w: 0.59, bajo: 1.1, hombro: 1.15, alto: 1.19 },
];

export function crearRueda(radio: number, ancho: number): THREE.BufferGeometry {
  const piezas = [
    pintar(new THREE.CylinderGeometry(radio, radio, ancho, 18), 0x131318),
    pintar(new THREE.CylinderGeometry(radio * 0.7, radio * 0.7, ancho + 0.012, 18), 0x26262c),
    pintar(new THREE.CylinderGeometry(radio * 0.16, radio * 0.16, ancho + 0.05, 8), 0xc9ccd4),
  ];
  for (let i = 0; i < 5; i++) {
    piezas.push(pintar(caja(radio * 0.15, ancho + 0.03, radio * 0.66, 0, 0, radio * 0.35).rotateY((i / 5) * Math.PI * 2), 0xc9ccd4));
  }
  return unir(piezas).rotateZ(Math.PI / 2);
}

export class ModeloCoche {
  readonly grupo = new THREE.Group();
  /** Todo lo que se inclina con la suspensión. */
  private readonly cuerpo = new THREE.Group();
  private readonly ruedas: THREE.Mesh[] = [];
  private readonly ejes: THREE.Group[] = [];
  private readonly pilotos: THREE.MeshBasicMaterial;
  private readonly llamas: THREE.Mesh[] = [];
  private readonly brillo: THREE.Mesh;
  private balanceo = 0;
  private cabeceo = 0;
  private vPrevia = 0;

  /** Luz de los faros en el suelo. */
  readonly haz: THREE.Mesh;

  constructor() {
    const pintura = new THREE.MeshPhysicalMaterial({ color: 0xe2470f, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
    const cristal = new THREE.MeshStandardMaterial({ color: 0x0b0d14, roughness: 0.06, metalness: 0.7 });
    const detalle = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 });
    const malla = (g: THREE.BufferGeometry, m: THREE.Material, sombra = true) => {
      const x = new THREE.Mesh(g, m);
      x.castShadow = sombra;
      this.cuerpo.add(x);
      return x;
    };

    malla(unir([
      carroceria(CUERPO), carroceria(TECHO),
      caja(1.74, 0.045, 0.34, 0, 1.13, 2.02),
      caja(0.1, 0.11, 0.2, -0.95, 0.9, -0.42), caja(0.1, 0.11, 0.2, 0.95, 0.9, -0.42),
    ]), pintura);
    malla(carroceria(CABINA), cristal);
    const negro = 0x101015;
    const arcos = [-1, 1].flatMap((l) => [-1.38, 1.36].map((z) => pintar(
      new THREE.CylinderGeometry(0.4, 0.4, 0.06, 20).rotateZ(Math.PI / 2).translate(l * 0.995, 0.36, z), negro)));
    malla(unir([
      ...arcos,
      pintar(caja(1.5, 0.05, 0.3, 0, 0.16, -2.16), negro), pintar(caja(1.1, 0.13, 0.06, 0, 0.3, -2.2), negro),
      pintar(caja(1.34, 0.17, 0.12, 0, 0.35, 2.17), negro), pintar(caja(1.6, 0.17, 0.04, 0, 0.72, 2.19), negro),
      pintar(caja(0.07, 0.07, 2.1, -0.96, 0.18, -0.02), negro), pintar(caja(0.07, 0.07, 2.1, 0.96, 0.18, -0.02), negro),
      pintar(caja(0.05, 0.22, 0.16, -0.62, 1.02, 2.0), negro), pintar(caja(0.05, 0.22, 0.16, 0.62, 1.02, 2.0), negro),
      ...[-0.42, 0.42].map((x) => pintar(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 10).rotateX(Math.PI / 2).translate(x, 0.33, 2.24), 0x8b8e98)),
      pintar(caja(0.34, 0.1, 0.02, 0, 0.55, 2.225), 0xd9d9d2),
      // Tomas de aire, juntas de las puertas y del capó, difusor y manetas.
      ...[-1, 1].flatMap((l) => [
        pintar(caja(0.05, 0.2, 0.42, l * 0.955, 0.52, 0.78), negro),
        pintar(caja(0.012, 0.42, 0.015, l * 0.955, 0.42, -0.72), negro), pintar(caja(0.012, 0.42, 0.015, l * 0.955, 0.42, 0.45), negro),
        pintar(caja(0.02, 0.03, 0.16, l * 0.955, 0.62, 0.3), 0x3a3a42),
        pintar(caja(0.26, 0.02, 0.3, l * 0.38, 0.815, -1.25).rotateX(0.02), negro),
        pintar(caja(0.42, 0.13, 0.05, l * 0.62, 0.36, -2.17), negro),
        pintar(caja(0.025, 0.1, 0.1, l * 0.14, 0.31, 2.21), 0x2c2c34), pintar(caja(0.025, 0.1, 0.1, l * 0.24, 0.31, 2.21), 0x2c2c34),
      ]),
      ...[1.0, 1.18, 1.36].map((z) => pintar(caja(0.8, 0.02, 0.09, 0, 1.115 - (z - 1) * 0.21, z).rotateX(0), negro)),
    ]), detalle);

    malla(unir([-1, 1].map((l) => caja(0.36, 0.06, 0.1, l * 0.62, 0.5, -2.13).rotateY(l * 0.02))), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2d8).multiplyScalar(2) }), false);
    this.pilotos = new THREE.MeshBasicMaterial({ color: 0xff2414 });
    malla(unir([caja(1.5, 0.045, 0.03, 0, 0.77, 2.215), caja(0.3, 0.1, 0.03, -0.6, 0.71, 2.215), caja(0.3, 0.1, 0.03, 0.6, 0.71, 2.215)]), this.pilotos, false);
    this.brillo = malla(new THREE.PlaneGeometry(3, 1.5), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,40,20,.5)', 'rgba(255,20,10,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }), false);
    this.brillo.position.set(0, 0.72, 2.32);

    for (const x of [-0.42, 0.42]) {
      const g = new THREE.ConeGeometry(0.1, 1, 10, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
      const llama = malla(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4aa8ff).multiplyScalar(2.4), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), false);
      llama.position.set(x, 0.33, 2.28);
      this.llamas.push(llama);
    }
    this.grupo.add(this.cuerpo);

    // Luz de los faros sobre el asfalto.
    this.haz = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 17).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,236,205,.2)', 'rgba(255,220,180,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.haz.position.set(0, 0.025, -10.5);
    this.grupo.add(this.haz);

    const rueda = crearRueda(0.35, 0.29);
    for (const [x, z] of [[-0.885, -1.38], [0.885, -1.38], [-0.89, 1.36], [0.89, 1.36]] as const) {
      const eje = new THREE.Group();
      eje.position.set(x, 0.35, z);
      const r = new THREE.Mesh(rueda, detalle);
      r.castShadow = true;
      eje.add(r);
      this.grupo.add(eje);
      this.ruedas.push(r);
      this.ejes.push(eje);
    }
  }

  actualizar(e: { v: number; giro: number; derrape: number; freno: boolean; nitro: boolean; dt: number; tiempo: number }) {
    const { v, dt } = e;
    const aceleracion = dt > 0 ? (v - this.vPrevia) / dt : 0;
    this.vPrevia = v;
    const rapidez = Math.min(Math.abs(v) / 40, 1);
    this.balanceo = suavizar(this.balanceo, (e.giro * 0.055 + e.derrape * 0.09) * rapidez, 7, dt);
    this.cabeceo = suavizar(this.cabeceo, Math.max(-0.03, Math.min(0.03, aceleracion * 0.0014)), 6, dt);
    // Se inclina hacia fuera de la curva y levanta el morro al acelerar.
    this.cuerpo.rotation.set(this.cabeceo, 0, this.balanceo);
    this.cuerpo.position.y = Math.sin(e.tiempo * 31) * 0.004 * rapidez;
    // En derrape las ruedas delanteras contravolantean.
    const direccion = -e.giro * 0.38 * (1 - rapidez * 0.6) + e.derrape * 0.55;
    for (const eje of this.ejes.slice(0, 2)) eje.rotation.y = direccion;
    for (const r of this.ruedas) r.rotation.x -= (v / 0.35) * dt;

    this.pilotos.color.set(0xff2414).multiplyScalar(e.freno ? 3.4 : 0.9);
    this.brillo.visible = e.freno;
    const potencia = e.nitro ? 0.75 + 0.25 * Math.sin(e.tiempo * 90) : 0;
    for (const l of this.llamas) {
      l.visible = e.nitro;
      l.scale.set(0.8 + potencia * 0.4, 0.8 + potencia * 0.4, 0.5 + potencia * (v / COCHE.velocidadNitro) * 1.1);
    }
  }
}
