import { MOTOR } from '../datos/ajustes';
import { limitar, suavizar } from '../nucleo/util';

/** Cambio automático y revoluciones. Da carácter al sonido y un tirón breve en cada marcha. */
export class Motor {
  marcha = 1;
  rpm: number = MOTOR.ralenti;
  carga = 0;
  /** Segundos que quedan sin fuerza por estar cambiando. */
  cambio = 0;

  /** Devuelve la parte de la fuerza que llega a las ruedas, de 0 a 1. */
  actualizar(v: number, gas: number, patinando: boolean, dt: number): number {
    const rapidez = Math.abs(v);
    this.cambio = Math.max(0, this.cambio - dt);
    const tope = MOTOR.topes[this.marcha - 1]!;
    if (v < -0.5) this.marcha = 1;
    else if (this.cambio === 0) {
      if (rapidez > tope * 0.97 && this.marcha < MOTOR.topes.length) this.cambiar(1);
      else if (this.marcha > 1 && rapidez < MOTOR.topes[this.marcha - 2]! * (gas > 0.5 ? 0.86 : 0.74)) this.cambiar(-1);
    }
    const ruedas = (rapidez / MOTOR.topes[this.marcha - 1]!) * MOTOR.corte;
    // En parado, el embrague deja subir de vueltas.
    const suelto = MOTOR.ralenti + gas * (rapidez < 1 ? 4800 : 2300) * (1 - limitar(ruedas / 4200, 0, 1));
    const objetivo = Math.max(suelto, ruedas + (patinando ? 900 : 0));
    this.rpm = limitar(suavizar(this.rpm, objetivo, this.cambio > 0 ? 24 : 13, dt), MOTOR.ralenti, MOTOR.corte);
    const carga = this.cambio > 0 ? 0.1 : gas;
    this.carga = suavizar(this.carga, carga, 16, dt);
    return this.cambio > 0 ? MOTOR.fuerzaAlCambiar : 1;
  }

  reiniciar(v: number) {
    const i = MOTOR.topes.findIndex((t) => v < t * 0.97);
    this.marcha = (i < 0 ? MOTOR.topes.length - 1 : i) + 1;
    this.rpm = Math.max(MOTOR.ralenti, (v / MOTOR.topes[this.marcha - 1]!) * MOTOR.corte);
    this.cambio = 0;
  }

  private cambiar(d: 1 | -1) {
    this.marcha += d;
    this.cambio = d > 0 ? MOTOR.tiempoCambio : MOTOR.tiempoCambio * 0.6;
  }
}
