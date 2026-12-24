import { limitar } from './util';

const CASTIGO = 12;

/**
 * Baja la resolución interna si el juego no llega a 60 imágenes por segundo
 * y la recupera poco a poco cuando sobra margen.
 */
export class ResolucionDinamica {
  escala = 1;
  private suma = 0;
  private cuadros = 0;
  private espera = 0;
  private descartar = false;
  /** Ritmo antes de la última bajada, para saber si sirvió de algo. */
  private previa: { fps: number; escala: number } | null = null;
  /** Medidas que se esperan antes de volver a intentarlo, si bajar no sirvió. */
  private bloqueo = 0;
  private castigo = CASTIGO;
  /** Evita subir y bajar sin parar: cada bajada retrasa la siguiente subida. */
  private paciencia = 4;

  constructor(private readonly minima = 0.55) {}

  /** Devuelve true cuando cambia la escala. */
  medir(dt: number): boolean {
    if (dt > 0.25) return false;
    this.suma += dt;
    this.cuadros++;
    const fps = this.cuadros / this.suma;
    // Si va muy mal se reacciona antes.
    if (this.suma < (fps < 48 ? 0.5 : 1)) return false;
    this.suma = this.cuadros = 0;
    // El primer segundo tras cambiar de tamaño incluye el propio cambio: no cuenta.
    if (this.descartar) {
      this.descartar = false;
      return false;
    }
    const antes = this.escala;
    if (this.previa) {
      const { fps: antesFps, escala } = this.previa;
      this.previa = null;
      // Si ha empeorado es que el paisaje pesa más que antes: no se saca ninguna conclusión y se sigue bajando.
      if (fps < antesFps * 1.05 && fps > antesFps * 0.94) {
        // Bajar no ayudó: el freno no es la tarjeta gráfica. Se recupera la nitidez.
        this.escala = escala;
        this.bloqueo = this.castigo;
        this.castigo = Math.min(this.castigo * 2, 60);
        return this.descartar = this.escala !== antes;
      }
      if (fps >= antesFps * 1.05) this.castigo = CASTIGO;
    }
    if (this.bloqueo > 0) {
      this.bloqueo--;
      return false;
    }
    if (fps < 53) {
      this.escala = limitar(this.escala * (fps < 34 ? 0.72 : fps < 46 ? 0.8 : 0.9), this.minima, 1);
      this.espera = 0;
      if (this.escala !== antes) this.previa = { fps, escala: antes };
      if (this.escala !== antes) this.paciencia = Math.min(this.paciencia * 1.6, 60);
    } else if (fps > 57 && this.escala < 1 && ++this.espera >= this.paciencia) {
      this.espera = 0;
      this.escala = Math.min(1, this.escala + 0.08);
    }
    this.descartar = this.escala !== antes;
    return this.descartar;
  }

  reiniciar() {
    this.escala = 1;
    this.previa = null;
    this.bloqueo = this.espera = this.suma = this.cuadros = 0;
    this.descartar = true;
    this.paciencia = 4;
    this.castigo = CASTIGO;
  }
}
