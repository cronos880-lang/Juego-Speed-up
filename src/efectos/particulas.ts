import * as THREE from 'three/webgpu';
import { mancha } from '../nucleo/geometria';
import { modulo } from '../nucleo/util';

interface Particula { x: number; y: number; s: number; vx: number; vy: number; vs: number; vida: number; total: number; talla: number }

/** Conjunto fijo de partículas: no crea objetos durante la partida. */
class Lote {
  readonly malla: THREE.InstancedMesh;
  private readonly lista: Particula[];
  private siguiente = 0;
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();

  constructor(n: number, material: THREE.Material, private readonly tipo: 'humo' | 'chispa') {
    this.malla = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, n);
    this.malla.frustumCulled = false;
    this.malla.count = 0;
    this.lista = Array.from({ length: n }, () => ({ x: 0, y: 0, s: 0, vx: 0, vy: 0, vs: 0, vida: 0, total: 1, talla: 1 }));
  }

  emitir(p: Omit<Particula, 'total'>) {
    Object.assign(this.lista[this.siguiente]!, p, { total: p.vida });
    this.siguiente = (this.siguiente + 1) % this.lista.length;
  }

  vaciar() {
    for (const p of this.lista) p.vida = 0;
  }

  actualizar(s: number, dt: number, giro = 0) {
    let n = 0;
    for (const p of this.lista) {
      if (p.vida <= 0) continue;
      p.vida -= dt;
      if (p.vida <= 0) continue;
      if (this.tipo === 'chispa') p.vy -= 14 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.03, p.y + p.vy * dt);
      p.s += p.vs * dt;
      const edad = 1 - p.vida / p.total;
      // El humo crece deprisa y luego se deshace; la chispa se apaga encogiendo.
      const e = this.tipo === 'humo' ? p.talla * Math.sin(Math.min(edad * 1.6 + 0.25, 1.571)) * (edad > 0.6 ? (1 - edad) / 0.4 : 1) : p.talla * (1 - edad);
      if (this.tipo === 'humo') this.m.makeRotationY(giro).scale(this.v.set(e, e * 0.75, 1));
      else this.m.makeScale(e * 0.5, e, 1);
      this.m.setPosition(p.x, p.y, s - p.s);
      this.malla.setMatrixAt(n++, this.m);
    }
    this.malla.count = n;
    this.malla.instanceMatrix.needsUpdate = true;
  }
}

const HUELLAS = 240;
const LINEAS = 46;

export class Efectos {
  readonly grupo = new THREE.Group();
  private readonly humo: Lote;
  private readonly chispas: Lote;
  private readonly huellas: THREE.InstancedMesh;
  private readonly lineas: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private huella = 0;
  private baseHuellas = 0;
  /** Dónde acabó la última huella de cada rueda trasera, si sigue patinando. */
  private rastro: { x: number; s: number }[] | null = null;
  private readonly v = new THREE.Vector3();
  private reserva = 0;

  constructor() {
    this.humo = new Lote(70, new THREE.MeshBasicMaterial({ map: mancha('rgba(235,215,210,.3)', 'rgba(235,205,200,0)'), transparent: true, depthWrite: false }), 'humo');
    this.chispas = new Lote(90, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb14a).multiplyScalar(2.5), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), 'chispa');
    this.huellas = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.24, 1.35).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x0c0b10, transparent: true, opacity: 0.5, depthWrite: false }), HUELLAS,
    );
    this.lineas = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.018, 0.018, 1),
      new THREE.MeshBasicMaterial({ color: 0xffd9b8, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), LINEAS,
    );
    this.huellas.frustumCulled = this.lineas.frustumCulled = false;
    this.grupo.add(this.humo.malla, this.chispas.malla, this.huellas, this.lineas);
    this.reiniciar(0);
  }

  reiniciar(s: number) {
    this.humo.vaciar();
    this.chispas.vaciar();
    this.baseHuellas = s;
    this.rastro = null;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < HUELLAS; i++) this.huellas.setMatrixAt(i, this.m);
    this.huellas.instanceMatrix.needsUpdate = true;
  }

  saltarChispas(x: number, s: number, lado: number, fuerza: number) {
    for (let i = 0; i < Math.min(8 + fuerza, 40); i++) {
      this.chispas.emitir({
        x: x + lado * 0.95, y: 0.4 + Math.random() * 0.4, s: s + (Math.random() - 0.5) * 3,
        vx: -lado * Math.random() * 6, vy: 1 + Math.random() * 5, vs: 12 + Math.random() * 30, vida: 0.25 + Math.random() * 0.5, talla: 0.08 + Math.random() * 0.1,
      });
    }
  }

  explosionHumo(x: number, s: number) {
    for (let i = 0; i < 15; i++) {
      this.humo.emitir({ x: x + (Math.random() - 0.5) * 2, y: 0.6, s: s + (Math.random() - 0.5) * 3, vx: (Math.random() - 0.5) * 5, vy: 1 + Math.random() * 2, vs: Math.random() * 12, vida: 0.8 + Math.random(), talla: 2 + Math.random() * 2.5 });
    }
  }

  actualizar(e: { x: number; s: number; v: number; angulo: number; camara: number; deslizamiento: number; enTierra: boolean; dt: number }) {
    const { x, s, v, dt } = e;
    if (Math.abs(s - this.baseHuellas) > 4000) this.reiniciar(s);
    const patina = e.deslizamiento > 0.25;
    const soltando = patina || (e.enTierra && Math.abs(v) > 8);
    const cos = Math.cos(e.angulo);
    const sin = Math.sin(e.angulo);
    const rueda = (l: number) => ({ x: x + l * 0.85 * cos - 1.36 * sin, s: s - 1.36 * cos - l * 0.85 * sin });
    if (soltando) {
      this.reserva += dt * (e.enTierra ? 48 : 14 + 50 * e.deslizamiento);
      while (this.reserva > 1) {
        this.reserva--;
        const r = rueda(Math.random() < 0.5 ? -1 : 1);
        this.humo.emitir({ x: r.x, y: 0.3, s: r.s, vx: (Math.random() - 0.5) * 2, vy: 0.6 + Math.random(), vs: v * 0.35, vida: 0.5 + Math.random() * 0.5, talla: 1.3 + Math.random() * 1.6 });
      }
    }
    if (!patina || e.enTierra) this.rastro = null;
    else {
      const ahora = [rueda(-1), rueda(1)];
      const antes = this.rastro;
      if (!antes) this.rastro = ahora;
      else if (Math.hypot(ahora[0]!.x - antes[0]!.x, ahora[0]!.s - antes[0]!.s) > 1.2) {
        // Cada trozo une la posición anterior de la rueda con la actual: la huella sale continua.
        for (const [i, r] of ahora.entries()) {
          const a = antes[i]!;
          const [dx, ds] = [r.x - a.x, r.s - a.s];
          this.m.makeRotationY(Math.atan2(-dx, ds)).scale(this.v.set(1, 1, (Math.hypot(dx, ds) / 1.35) * 1.03));
          this.m.setPosition((r.x + a.x) / 2, 0.012, this.baseHuellas - (r.s + a.s) / 2);
          this.huellas.setMatrixAt(this.huella, this.m);
          this.huella = (this.huella + 1) % HUELLAS;
        }
        this.rastro = ahora;
        this.huellas.instanceMatrix.needsUpdate = true;
      }
    }
    this.huellas.position.z = s - this.baseHuellas;
    this.humo.actualizar(s, dt, e.camara);
    this.chispas.actualizar(s, dt);

    // Líneas de velocidad: aparecen a partir de 180 km/h.
    const fuerza = Math.min(Math.max((v - 50) / 35, 0), 1);
    this.lineas.count = Math.round(LINEAS * fuerza);
    for (let i = 0; i < this.lineas.count; i++) {
      const a = i * 2.399;
      const r = 4.5 + (i % 7) * 1.1;
      const y = 0.4 + Math.abs(Math.sin(a)) * r * 0.32;
      this.m.makeScale(1, 1, 2 + fuerza * 7).setPosition(x + Math.cos(a) * r * 1.6, y, modulo(s * 1.3 + i * 37.7, 90) - 80);
      this.lineas.setMatrixAt(i, this.m);
    }
    this.lineas.instanceMatrix.needsUpdate = true;
  }
}
