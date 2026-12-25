import * as THREE from 'three/webgpu';
import { CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { limitar, suavizar } from '../nucleo/util';
import { doblarPunto } from '../trazado/doblar';

interface Vista { nombre: string; atras: number; alto: number; mira: number; fov: number; dentro: boolean; sinCoche?: boolean }

const VISTAS: Vista[] = [
  { nombre: 'Cercana', atras: 6.3, alto: 2.15, mira: 1.0, fov: 60, dentro: false },
  { nombre: 'Lejana', atras: 9.2, alto: 3.3, mira: 1.0, fov: 58, dentro: false },
  { nombre: 'Capó', atras: -1.35, alto: 1.1, mira: 0.95, fov: 66, dentro: true },
  { nombre: 'Sin coche', atras: -1.6, alto: 1.05, mira: 0.95, fov: 66, dentro: true, sinCoche: true },
];

export class Camara {
  readonly camara = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2400);
  /** Sacudidas y apertura del campo de visión. Se pueden desactivar. */
  efectos = true;
  private readonly eje = new THREE.Vector3();
  private readonly mira = new THREE.Vector3();
  private readonly miraChoque = new THREE.Vector3();
  private vista = 0;
  private x = 0;
  private fov = 60;
  private retraso = 0;
  /** Giro de la cámara alrededor del coche al derrapar. */
  private vuelta = 0;
  /** Desplazamiento por los golpes: un muelle que vuelve a su sitio. */
  private readonly muelle = { x: 0, z: 0, vx: 0, vz: 0 };
  /** Cuánto baja la cámara con el nitro. */
  private bajada = 0;
  private hacia = 0;
  private golpe = 0;
  private inclinacion = 0;

  get nombre() { return VISTAS[this.vista]!.nombre; }
  get dentro() { return VISTAS[this.vista]!.dentro; }

  /** Vista de la carretera despejada: no se dibuja nada del coche. */
  get sinCoche() { return VISTAS[this.vista]!.sinCoche ?? false; }

  /** Giro horizontal: el humo se orienta hacia la cámara con él. */
  get giro() { return Math.atan2(this.eje.setFromMatrixColumn(this.camara.matrix, 0).z, this.eje.x) * -1; }

  cambiar() { this.vista = (this.vista + 1) % VISTAS.length; }
  sacudir(fuerza: number) { this.golpe = Math.max(this.golpe, fuerza); }
  /** Empujón en metros por segundo: x hacia la derecha, z hacia atrás. */
  empujar(x: number, z: number) {
    if (!this.efectos) return;
    this.muelle.vx += limitar(x, -9, 9);
    this.muelle.vz += limitar(z, -9, 9);
  }
  colocar(x: number) {
    this.x = x;
    this.golpe = this.retraso = this.vuelta = this.bajada = this.hacia = 0;
    Object.assign(this.muelle, { x: 0, z: 0, vx: 0, vz: 0 });
  }

  actualizar(e: { x: number; y: number; vx: number; v: number; rumbo: number; derrape: number; aceleracion: number; cabeceo: number; balanceo: number; giro: number; nitro: boolean; choque: number; dt: number; tiempo: number }) {
    const { dt, tiempo } = e;
    const vista = VISTAS[this.vista]!;
    const c = this.camara;
    const rapidez = limitar(e.v / 89, 0, 1);
    this.x = vista.dentro ? e.x : suavizar(this.x, e.x, 7.5, dt);
    this.golpe = suavizar(this.golpe, 0, 5, dt);
    this.bajada = suavizar(this.bajada, e.nitro && !vista.dentro ? 0.18 * rapidez : 0, 4, dt);
    // Al acelerar el coche se escapa un poco; al frenar, la cámara se le echa encima.
    const inercia = limitar(e.aceleracion, -24, 22) * 0.036;
    this.retraso = suavizar(this.retraso, vista.dentro ? 0 : (e.nitro ? 1.3 : 0.7) * rapidez + inercia, 4, dt);
    // En derrape se coloca más detrás de la cola: se ve el coche cruzado y hacia dónde va.
    this.vuelta = suavizar(this.vuelta, vista.dentro ? 0 : e.derrape * 0.3, 3.2, dt);
    const m = this.muelle;
    for (let t = dt; t > 0; t -= 1 / 120) {
      const h = Math.min(t, 1 / 120);
      m.vx += (-110 * m.x - 13 * m.vx) * h;
      m.vz += (-110 * m.z - 13 * m.vz) * h;
      m.x += m.vx * h;
      m.z += m.vz * h;
    }
    this.inclinacion = suavizar(this.inclinacion, this.efectos ? -e.giro * 0.028 * rapidez : 0, 5, dt);

    const abrir = this.efectos ? rapidez ** 1.6 * 17 + (e.nitro ? 7 : 0) : 0;
    // En pantallas estrechas se abre el ángulo para seguir viendo los cuatro carriles.
    const estrecha = limitar((1.5 - c.aspect) * 22, 0, 24);
    this.fov = suavizar(this.fov, vista.fov + abrir + estrecha, 4, dt);
    const vibra = this.efectos ? this.golpe * 0.35 + (rapidez ** 3 * 0.012 + (e.nitro ? 0.014 : 0)) : 0;
    const ruido = (f: number) => (Math.sin(tiempo * f) + Math.sin(tiempo * f * 1.7 + 1.3)) * 0.5 * vibra;

    // Durante un choque la cámara rodea despacio el coche, partiendo de donde estaba.
    const chocando = e.choque > 0;
    const dentro = vista.dentro && !chocando;
    const orbita = chocando ? e.choque * 0.8 - this.vuelta * (1 - e.choque) : -this.vuelta;
    const atras = (vista.dentro && chocando ? 6.8 : vista.atras) + this.retraso + (chocando ? e.choque * 1.6 : 0);
    const alto = (vista.dentro && chocando ? 2.15 : vista.alto) + (dentro ? e.y : -this.bajada);
    c.position.set(this.x + Math.sin(orbita) * atras + m.x + ruido(47), Math.max(0.4, alto + ruido(61)), Math.cos(orbita) * atras + m.z);
    // En la carretera estrecha, al rodear el coche atravesaría la pared del túnel.
    if (chocando && UN_CARRIL) c.position.x = limitar(c.position.x, -CARRETERA.valla - 0.7, CARRETERA.valla + 0.7);
    // Suavizado: al rebotar en la valla la velocidad lateral cambia de golpe, pero la mirada no.
    this.hacia = suavizar(this.hacia, dentro ? Math.sin(e.rumbo + e.derrape * 0.6) * 16 : e.vx * 0.09, dentro ? 16 : 7, dt);
    const hacia = this.hacia + this.vuelta * 5;
    this.mira.set(this.x + (e.x - this.x) * 0.5 + hacia, vista.mira + (dentro ? e.y : 0) + ruido(53) * 0.5, -16);
    if (chocando) this.mira.lerp(this.miraChoque.set(e.x, vista.mira + e.y * 0.6, 0), vista.dentro ? 1 : Math.min(1, e.choque * 6));
    // La cámara también va por la carretera curva: mira hacia dentro de la curva y sigue las cuestas.
    doblarPunto(c.position);
    c.lookAt(doblarPunto(this.mira));
    c.rotateZ(this.inclinacion + (dentro && this.efectos ? e.balanceo * 0.6 : 0));
    if (dentro && this.efectos) c.rotateX(e.cabeceo * 0.7);
    c.fov = this.fov;
    c.updateProjectionMatrix();
  }
}
