import * as THREE from 'three/webgpu';
import { orientacion } from '../fisica/mundo';
import { mezclar } from '../nucleo/util';
import { materialSombra } from '../trafico/modelos';
import { COCHES, ModeloCoche } from '../vehiculo/modelo-coche';
import type { Rival } from './rival';

const VISIBLE = 520;

/** Flecha que señala al rival cuando va por delante. */
function crearFlecha() {
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 64;
  const ctx = lienzo.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(20,12,36,.85)';
  ctx.fillStyle = '#3fd0f5';
  ctx.beginPath();
  ctx.moveTo(10, 14);
  ctx.lineTo(54, 14);
  ctx.lineTo(32, 52);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  const map = new THREE.CanvasTexture(lienzo);
  map.colorSpace = THREE.SRGBColorSpace;
  const flecha = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, fog: false }));
  flecha.renderOrder = 10;
  return flecha;
}

/** El rival dibujado: coche, sombra, luz de los faros y flecha. */
export class Oponente {
  readonly grupo = new THREE.Group();
  private readonly coche: ModeloCoche;
  private readonly sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 6.4).rotateX(-Math.PI / 2), materialSombra());
  private readonly flecha = crearFlecha();
  private readonly q = new THREE.Quaternion();

  constructor(modelo: THREE.Group) {
    this.coche = new ModeloCoche(modelo, COCHES.rival);
    this.sombra.position.y = 0.019;
    this.grupo.add(this.coche.grupo, this.coche.haz, this.sombra, this.flecha);
  }

  actualizar(r: Rival | null, s: number, alfa: number, dt: number, tiempo: number, parado: boolean) {
    this.grupo.visible = r !== null;
    if (!r) return;
    const c = r.coche;
    const [a, b] = [c.posePrevia, c.pose];
    const z = s - mezclar(a.s, b.s, alfa);
    this.grupo.visible = z > -VISIBLE && z < 40;
    if (!this.grupo.visible) return;
    const x = mezclar(a.x, b.x, alfa);
    const y = mezclar(a.y, b.y, alfa);
    const g = this.coche.grupo;
    const angulo = orientacion(b);
    g.position.set(x, y, z);
    g.quaternion.set(a.qx, a.qy, a.qz, a.qw).slerp(this.q.set(b.qx, b.qy, b.qz, b.qw), alfa);
    g.visible = !(r.inmunidad > 0 && Math.sin(r.inmunidad * 28) > 0.45);
    this.sombra.position.set(x, this.sombra.position.y, z);
    this.sombra.rotation.y = this.coche.haz.rotation.y = -angulo;
    this.coche.haz.position.set(x, this.coche.haz.position.y, z);
    this.coche.haz.visible = r.estado === 'corriendo';
    const e = r.entrada;
    this.coche.actualizar({
      v: c.v, giro: e.giro, derrape: c.derrape, hundimiento: c.hundimiento, bloqueadas: false, rpm: c.motor.rpm,
      freno: e.freno > 0 && !parado, nitro: c.nitroActivo, dt, tiempo,
    });
    // De lejos se mantiene legible; de cerca sobra.
    this.flecha.visible = z < -14 && r.llegada === null;
    const t = Math.max(0.6, -z * 0.036);
    this.flecha.scale.set(t, t, 1);
    this.flecha.position.set(x, y + 1.75 + t * 0.6 + Math.sin(tiempo * 5) * t * 0.08, z);
  }
}
