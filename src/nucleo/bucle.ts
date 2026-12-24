/**
 * Convierte el tiempo real en pasos de física de duración fija.
 * `avanzar` devuelve la fracción de paso pendiente, para interpolar el dibujo.
 */
export class Bucle {
  private pendiente = 0;

  /**
   * Con imágenes más lentas que `maximo`, el juego va a cámara lenta. Recuperar todo el tiempo perdido sale peor: más pasos
   * retrasan aún más la imagen siguiente, que pide todavía más pasos.
   */
  constructor(private readonly paso: number, private readonly maximo = 0.05) {}

  avanzar(dt: number, simular: (paso: number) => void): number {
    this.pendiente += Math.min(Math.max(dt, 0), this.maximo);
    while (this.pendiente >= this.paso) {
      simular(this.paso);
      this.pendiente -= this.paso;
    }
    return this.pendiente / this.paso;
  }

  reiniciar() {
    this.pendiente = 0;
  }
}
