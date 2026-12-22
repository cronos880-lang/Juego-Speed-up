/**
 * Convierte el tiempo real en pasos de física de duración fija.
 * `avanzar` devuelve la fracción de paso pendiente, para interpolar el dibujo.
 */
export class Bucle {
  private pendiente = 0;

  constructor(private readonly paso: number, private readonly maximo = 0.1) {}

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
