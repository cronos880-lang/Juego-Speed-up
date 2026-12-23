import * as THREE from 'three/webgpu';
import { limitar, suavizar } from '../nucleo/util';

interface Vista { nombre: string; atras: number; alto: number; mira: number; fov: number; dentro: boolean; sinCoche?: boolean }

const VISTAS: Vista[] = [
  { nombre: 'Cercana', atras: 6.3, alto: 2.15, mira: 1.0, fov: 60, dentro: false },
  { nombre: 'Lejana', atras: 9.2, alto: 3.3, mira: 1.0, fov: 58, dentro: false },
  { nombre: 'Capó', atras: -0.7, alto: 1.13, mira: 0.95, fov: 66, dentro: true },
  { nombre: 'Sin coche', atras: -1.6, alto: 1.05, mira: 0.95, fov: 66, dentro: true, sinCoche: true },
];

export class Camara {
  readonly camara = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2400);
  /** Sacudidas y apertura del campo de visión. Se pueden desactivar. */
  efectos = true;
  private vista = 0;
  private x = 0;
  private fov = 60;
  private retraso = 0;
  private golpe = 0;
  private inclinacion = 0;

  get nombre() { return VISTAS[this.vista]!.nombre; }
  get dentro() { return VISTAS[this.vista]!.dentro; }

  /** Vista de la carretera despejada: no se dibuja nada del coche. */
  get sinCoche() { return VISTAS[this.vista]!.sinCoche ?? false; }

  cambiar() { this.vista = (this.vista + 1) % VISTAS.length; }
  sacudir(fuerza: number) { this.golpe = Math.max(this.golpe, fuerza); }
  colocar(x: number) { this.x = x; this.golpe = 0; this.retraso = 0; }

  actualizar(e: { x: number; vx: number; v: number; rumbo: number; giro: number; nitro: boolean; choque: number; dt: number; tiempo: number }) {
    const { dt, tiempo } = e;
    const vista = VISTAS[this.vista]!;
    const c = this.camara;
    const rapidez = limitar(e.v / 89, 0, 1);
    this.x = vista.dentro ? e.x : suavizar(this.x, e.x, 7.5, dt);
    this.golpe = suavizar(this.golpe, 0, 5, dt);
    this.retraso = suavizar(this.retraso, vista.dentro ? 0 : (e.nitro ? 1.5 : 0.7) * rapidez, 3.5, dt);
    this.inclinacion = suavizar(this.inclinacion, this.efectos ? -e.giro * 0.028 * rapidez : 0, 5, dt);

    const abrir = this.efectos ? rapidez ** 1.6 * 17 + (e.nitro ? 7 : 0) : 0;
    // En pantallas estrechas se abre el ángulo para seguir viendo los cuatro carriles.
    const estrecha = limitar((1.5 - c.aspect) * 22, 0, 24);
    this.fov = suavizar(this.fov, vista.fov + abrir + estrecha, 4, dt);
    const vibra = this.efectos ? this.golpe * 0.35 + (rapidez ** 3 * 0.012 + (e.nitro ? 0.014 : 0)) : 0;
    const ruido = (f: number) => (Math.sin(tiempo * f) + Math.sin(tiempo * f * 1.7 + 1.3)) * 0.5 * vibra;

    // Durante un choque la cámara rodea despacio el coche.
    const orbita = e.choque * 0.8;
    const atras = vista.dentro && e.choque > 0 ? 6.3 : vista.atras + this.retraso;
    const alto = vista.dentro && e.choque > 0 ? 2.15 : vista.alto;
    c.position.set(this.x + Math.sin(orbita) * atras + ruido(47), alto + ruido(61), Math.cos(orbita) * atras);
    const lejos = e.choque > 0 ? 0 : 16;
    c.lookAt(e.choque > 0 ? e.x : this.x + (e.x - this.x) * 0.5 + (vista.dentro ? Math.sin(e.rumbo) * 16 : e.vx * 0.09), vista.mira + ruido(53) * 0.5, -lejos);
    c.rotateZ(this.inclinacion);
    c.fov = this.fov;
    c.updateProjectionMatrix();
  }
}
