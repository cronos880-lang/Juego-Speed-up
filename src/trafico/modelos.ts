import * as THREE from 'three/webgpu';
import { caja, carroceria, mancha, pintar, unir } from '../nucleo/geometria';
import { orientacion } from '../fisica/mundo';
import { mezclar } from '../nucleo/util';
import type { Modelo, Trafico, Vehiculo } from './trafico';

const MAXIMO = 40;
const UNO = new THREE.Vector3(1, 1, 1);
const COLORES = [0xd8dade, 0x9aa0a8, 0x2e323c, 0x24406e, 0x7d1f22, 0xe6e2d6, 0x3f5a4a, 0xb58a3a].map((c) => new THREE.Color(c));

const NEGRO = 0x17181d;
const CRISTAL = 0x10141d;
const BLANCO = 0xffffff;

function ruedas(posiciones: number[], x: number, radio: number): THREE.BufferGeometry[] {
  return posiciones.flatMap((z) => [-1, 1].flatMap((l) => [
    pintar(new THREE.CylinderGeometry(radio, radio, 0.24, 12).rotateZ(Math.PI / 2).translate(l * x, radio, z), 0x0f0f13),
    pintar(new THREE.CylinderGeometry(radio * 0.6, radio * 0.6, 0.26, 10).rotateZ(Math.PI / 2).translate(l * x, radio, z), 0x82858e),
  ]));
}

function luces(x: number, yDel: number, yTras: number, delante: number, detras: number): THREE.BufferGeometry {
  return unir([-1, 1].flatMap((l) => [
    pintar(caja(0.32, 0.13, 0.05, l * x, yDel, -delante), 0xfff0d0, 2.4),
    pintar(caja(0.3, 0.15, 0.05, l * x, yTras, detras), 0xff2616, 1.5),
  ]));
}

/** El blanco de cada pieza se tiñe con el color de cada coche; el resto queda como está. */
const FORMAS: Record<Modelo, () => { cuerpo: THREE.BufferGeometry; luces: THREE.BufferGeometry }> = {
  turismo: () => ({
    cuerpo: unir([
      pintar(carroceria([
        { z: -2.15, w: 0.78, bajo: 0.26, hombro: 0.5, alto: 0.62 }, { z: -1.95, w: 0.89, bajo: 0.2, hombro: 0.6, alto: 0.74 },
        { z: -0.9, w: 0.91, bajo: 0.2, hombro: 0.72, alto: 0.9, techo: 0.9 }, { z: 1.4, w: 0.91, bajo: 0.2, hombro: 0.76, alto: 0.95, techo: 0.9 },
        { z: 2.0, w: 0.88, bajo: 0.24, hombro: 0.74, alto: 0.94, techo: 0.88 }, { z: 2.15, w: 0.8, bajo: 0.32, hombro: 0.66, alto: 0.84 },
      ]), BLANCO),
      pintar(carroceria([
        { z: -1.05, w: 0.74, bajo: 0.8, hombro: 0.84, alto: 0.88 }, { z: -0.3, w: 0.76, bajo: 0.8, hombro: 1.08, alto: 1.4 },
        { z: 0.85, w: 0.76, bajo: 0.8, hombro: 1.08, alto: 1.42 }, { z: 1.65, w: 0.7, bajo: 0.85, hombro: 0.93, alto: 0.98 },
      ]), CRISTAL),
      pintar(carroceria([
        { z: -0.28, w: 0.6, bajo: 1.33, hombro: 1.38, alto: 1.43 }, { z: 0.9, w: 0.6, bajo: 1.35, hombro: 1.4, alto: 1.45 },
      ]), BLANCO),
      pintar(caja(1.2, 0.16, 0.05, 0, 0.36, -2.15), NEGRO), pintar(caja(1.3, 0.16, 0.05, 0, 0.36, 2.15), NEGRO),
      pintar(caja(0.4, 0.11, 0.03, 0, 0.58, 2.17), 0xdedcd2),
      ...ruedas([-1.32, 1.3], 0.82, 0.32),
    ]),
    luces: luces(0.62, 0.6, 0.76, 2.1, 2.12),
  }),
  furgoneta: () => ({
    cuerpo: unir([
      pintar(carroceria([
        { z: -2.7, w: 0.86, bajo: 0.3, hombro: 0.7, alto: 0.95 }, { z: -2.2, w: 0.98, bajo: 0.25, hombro: 0.95, alto: 1.2, techo: 0.92 },
        { z: -1.35, w: 1.0, bajo: 0.25, hombro: 1.5, alto: 2.1, techo: 0.92 }, { z: 2.6, w: 1.0, bajo: 0.25, hombro: 1.6, alto: 2.2, techo: 0.94 },
        { z: 2.7, w: 0.97, bajo: 0.3, hombro: 1.55, alto: 2.12, techo: 0.94 },
      ]), BLANCO),
      pintar(carroceria([
        { z: -2.24, w: 0.86, bajo: 1.12, hombro: 1.18, alto: 1.24 }, { z: -1.48, w: 0.88, bajo: 1.2, hombro: 1.6, alto: 2.04 }, { z: -1.4, w: 0.86, bajo: 1.2, hombro: 1.6, alto: 2.03 },
      ]), CRISTAL),
      pintar(caja(2.02, 0.5, 0.95, 0, 1.45, -0.85), CRISTAL), pintar(caja(1.5, 0.55, 0.04, 0, 1.62, 2.7), CRISTAL),
      pintar(caja(1.7, 0.2, 0.08, 0, 0.42, 2.7), NEGRO), pintar(caja(1.6, 0.2, 0.08, 0, 0.42, -2.7), NEGRO),
      ...ruedas([-1.75, 1.7], 0.9, 0.36),
    ]),
    luces: luces(0.72, 0.8, 0.98, 2.62, 2.72),
  }),
  camion: () => ({
    cuerpo: unir([
      pintar(caja(2.44, 2.75, 8.2, 0, 2.35, 1.25), 0xd9d6cc), pintar(caja(2.46, 0.5, 8.22, 0, 1.75, 1.25), BLANCO),
      pintar(carroceria([
        { z: -5.4, w: 1.1, bajo: 0.45, hombro: 1.5, alto: 2.5, techo: 0.95 }, { z: -5.1, w: 1.18, bajo: 0.4, hombro: 1.8, alto: 2.95, techo: 0.95 },
        { z: -3.2, w: 1.18, bajo: 0.4, hombro: 2.2, alto: 3.3, techo: 0.95 },
      ]), BLANCO),
      pintar(caja(2.0, 0.85, 0.1, 0, 2.15, -5.36), CRISTAL), pintar(caja(2.42, 0.7, 0.9, 0, 2.15, -4.6), CRISTAL),
      pintar(caja(1.5, 0.35, 9.6, 0, 0.75, 0.3), NEGRO), pintar(caja(2.3, 0.16, 0.12, 0, 0.62, 5.3), NEGRO),
      pintar(caja(2.3, 0.12, 0.03, 0, 1.12, 5.37), 0xe8a31c),
      ...ruedas([-4.3, 1.9, 3.1, 4.3], 1.02, 0.5),
    ]),
    luces: luces(0.95, 0.85, 0.8, 5.38, 5.38),
  }),
};

interface Lote { cuerpo: THREE.InstancedMesh; luces: THREE.InstancedMesh }

export class VistaTrafico {
  readonly grupo = new THREE.Group();
  private readonly lotes: Record<Modelo, Lote>;
  private readonly faros: THREE.InstancedMesh;
  private readonly sombras: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();

  constructor() {
    const pintura = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.3 });
    const luz = new THREE.MeshBasicMaterial({ vertexColors: true });
    const instancias = (g: THREE.BufferGeometry, m: THREE.Material, n = MAXIMO) => {
      const x = new THREE.InstancedMesh(g, m, n);
      x.frustumCulled = false;
      x.count = 0;
      this.grupo.add(x);
      return x;
    };
    const lote = (modelo: Modelo): Lote => {
      const f = FORMAS[modelo]();
      const cuerpo = instancias(f.cuerpo, pintura);
      cuerpo.castShadow = true;
      cuerpo.setColorAt(0, COLORES[0]!);
      return { cuerpo, luces: instancias(f.luces, luz) };
    };
    this.lotes = { turismo: lote('turismo'), furgoneta: lote('furgoneta'), camion: lote('camion') };
    this.sombras = instancias(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materialSombra());
    this.faros = instancias(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,236,200,.85)', 'rgba(255,190,120,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), MAXIMO * 2);
  }

  actualizar(trafico: Trafico, s: number, alfa: number) {
    const cuenta: Record<Modelo, number> = { turismo: 0, furgoneta: 0, camion: 0 };
    let faros = 0;
    let sombras = 0;
    for (const t of trafico.vehiculos) {
      const f = t.fisico;
      const z = -(mezclar(f ? f.posePrevia.s : t.sPrevia, t.s, alfa) - s);
      if (z > 60 || cuenta[t.modelo] >= MAXIMO) continue;
      const lote = this.lotes[t.modelo];
      const i = cuenta[t.modelo]++;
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
      lote.cuerpo.setMatrixAt(i, this.m);
      lote.cuerpo.setColorAt(i, COLORES[t.color % COLORES.length]!);
      lote.luces.setMatrixAt(i, this.m);
      if (sombras < MAXIMO) {
        this.m.makeScale(t.semiAncho * 2.7, 1, t.semiLargo * 2.45).premultiply(this.m2.makeRotationY(angulo)).setPosition(x, 0.018, z);
        this.sombras.setMatrixAt(sombras++, this.m);
      }
      if (t.sentido === -1 && !f?.averiado) faros = this.ponerFaros(t, x, z, faros);
    }
    for (const modelo of Object.keys(cuenta) as Modelo[]) {
      const { cuerpo, luces: l } = this.lotes[modelo];
      cuerpo.count = l.count = cuenta[modelo];
      cuerpo.instanceMatrix.needsUpdate = l.instanceMatrix.needsUpdate = true;
      if (cuerpo.instanceColor) cuerpo.instanceColor.needsUpdate = true;
    }
    this.sombras.count = sombras;
    this.sombras.instanceMatrix.needsUpdate = true;
    this.faros.count = faros;
    this.faros.instanceMatrix.needsUpdate = true;
  }

  /** Halo de los faros que vienen de frente: ayuda a verlos de lejos. */
  private ponerFaros(t: Vehiculo, x: number, z: number, n: number): number {
    const lejos = Math.min(-z / 300, 1);
    const e = 1.1 + lejos * 2.4;
    for (const l of [-1, 1]) {
      if (n >= MAXIMO * 2) break;
      this.m.makeScale(e, e, 1).setPosition(x + l * 0.66, 0.72, z + t.semiLargo + 0.12);
      this.faros.setMatrixAt(n++, this.m);
    }
    return n;
  }
}

export function materialSombra(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map: mancha('rgba(8,5,14,1)', 'rgba(8,5,14,0)', 0.35), transparent: true, depthWrite: false });
}
