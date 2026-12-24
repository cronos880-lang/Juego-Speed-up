import * as THREE from 'three/webgpu';
import { orientacion } from '../fisica/mundo';
import { lienzo, textura } from '../nucleo/geometria';
import { mezclar } from '../nucleo/util';
import { materialSombra } from '../trafico/modelos';
import { ModeloCoche, type Modelos } from '../vehiculo/modelo-coche';
import type { Piloto } from './pilotos';
import type { Rival } from './rival';

const VISIBLE = 520;
/** Metros a los que se cambia el modelo por el ligero. El margen evita que parpadee. */
const DETALLE = { entra: 42, sale: 48 };

function cartel(ancho: number, alto: number, dibujar: (ctx: CanvasRenderingContext2D) => void) {
  const ctx = lienzo(ancho, alto);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(20,12,36,.85)';
  dibujar(ctx);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: textura(ctx), transparent: true, depthTest: false, depthWrite: false, fog: false }));
  s.renderOrder = 10;
  return s;
}

/** Flecha que señala a un rival cuando va por delante. */
const crearFlecha = (color: string) => cartel(64, 64, (ctx) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(10, 14);
  ctx.lineTo(54, 14);
  ctx.lineTo(32, 52);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
});

const crearNombre = (nombre: string, color: string) => cartel(256, 64, (ctx) => {
  ctx.font = 'italic 700 50px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.strokeText(nombre, 128, 50);
  ctx.fillText(nombre, 128, 50);
});

/** Un rival dibujado: coche, sombra, luz de los faros, flecha y nombre. */
export class Oponente {
  readonly grupo = new THREE.Group();
  private readonly coche: ModeloCoche;
  private readonly sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 6.4).rotateX(-Math.PI / 2), materialSombra());
  private readonly flecha: THREE.Sprite;
  private readonly nombre: THREE.Sprite;
  private readonly q = new THREE.Quaternion();
  private lejos = false;

  constructor(modelos: Modelos, p: Piloto) {
    this.coche = new ModeloCoche(modelos, p.coche, p.color, p.nombre.toUpperCase());
    this.flecha = crearFlecha(p.marca);
    this.nombre = crearNombre(p.nombre, p.marca);
    this.sombra.position.y = 0.019;
    this.grupo.add(this.coche.grupo, this.coche.haz, this.sombra, this.flecha, this.nombre);
    this.grupo.visible = false;
  }

  /** `objetivo`: es el siguiente al que hay que alcanzar, y lleva su nombre. */
  actualizar(r: Rival | undefined, s: number, alfa: number, dt: number, tiempo: number, parado: boolean, objetivo: boolean) {
    this.grupo.visible = r !== undefined;
    if (!r) return;
    const c = r.coche;
    const [a, b] = [c.posePrevia, c.pose];
    const z = s - mezclar(a.s, b.s, alfa);
    this.grupo.visible = z > -VISIBLE && z < 40;
    if (!this.grupo.visible) return;
    this.coche.lejos = this.lejos = -z > (this.lejos ? DETALLE.entra : DETALLE.sale);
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
    this.nombre.visible = this.flecha.visible && objetivo;
    const t = Math.max(0.6, -z * 0.036) * (objetivo ? 1 : 0.7);
    const alto = y + 1.75 + t * 0.6 + Math.sin(tiempo * 5) * t * 0.08;
    this.flecha.scale.set(t, t, 1);
    this.flecha.position.set(x, alto, z);
    this.nombre.scale.set(t * 4, t, 1);
    this.nombre.position.set(x, alto + t * 0.85, z);
  }
}
