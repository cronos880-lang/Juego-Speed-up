import { limitar } from './util';

/** Milisegundos por imagen a partir de los que se baja, y por debajo de los que hay margen para probar a subir. */
const [LENTO, HOLGADO] = [18.4, 17.2];
/** Lo que se busca al bajar: 60 imágenes por segundo, con un poco de margen. */
const META = 16.4;

/** Media sin contar los parones sueltos: un tirón aislado no es falta de potencia, y rehacer la imagen por él trae otros. */
function tipico(t: readonly number[]): number {
  const medio = [...t].sort((a, b) => a - b)[t.length >> 1]!;
  const normales = t.filter((x) => x < medio * 2.5);
  return normales.reduce((a, b) => a + b, 0) / Math.max(normales.length, 1);
}

/**
 * Ajusta la resolución interna para mantener 60 imágenes por segundo.
 * Aprende qué parte del tiempo depende de los puntos dibujados (`parte`) y con ella salta de una vez a la escala que hace
 * falta. Bajar está siempre permitido: solo se deja de insistir si se ha comprobado que no sirve, y nada más que mientras
 * el ritmo no empeore.
 */
export class ResolucionDinamica {
  escala = 1;
  private suma = 0;
  private tiempos: number[] = [];
  private calculos: number[] = [];
  private descartar = false;
  /** De 0 a 1: parte del tiempo de cada imagen que depende de la resolución. */
  private parte = 0.7;
  /** Tiempo y escala antes de las bajadas en curso, para saber cuánto han ayudado. */
  private previa: { ms: number; escala: number } | null = null;
  /** Bajar no sirvió: no se insiste mientras no se pase de `tope` milisegundos ni hasta que venza el descanso. */
  private descanso = 0;
  private tope = 0;
  /** Lo que dura el próximo descanso: crece cada vez que bajar no sirve. */
  private pausa = 12;
  /** Segundos con holgura, y cuántos hacen falta para probar a subir. */
  private holgura = 0;
  private paciencia = 5;
  /** Escala que no aguantó la última vez, y segundos que se recuerda. */
  private techo = 2;
  private memoria = 0;
  private subiendo = false;
  /** Escala desde la que se subió por última vez. */
  private anterior = 1;

  /** Escala por debajo de la cual ya no compensa bajar. */
  minima = 0.5;

  /** Devuelve true cuando cambia la escala. `calculo`: milisegundos que ha puesto el procesador. */
  medir(dt: number, calculo = 0): boolean {
    if (dt > 0.25) return false;
    this.suma += dt;
    this.tiempos.push(dt);
    this.calculos.push(calculo / 1000);
    const ms = tipico(this.tiempos) * 1000;
    if (this.suma < (ms > 21 ? 0.35 : 0.7)) return false;
    const duracion = this.suma;
    // Si el freno es el procesador, dibujar menos puntos no ayuda y rehacer la imagen le da más trabajo.
    const ocupado = tipico(this.calculos) * 1000 > Math.max(ms * 0.5, 14);
    this.suma = this.tiempos.length = this.calculos.length = 0;
    // La primera medida tras cambiar de tamaño incluye el propio cambio: no cuenta.
    if (this.descartar) return this.descartar = false;
    if (ocupado && ms > LENTO) return false;
    const antes = this.escala;
    if (this.memoria > 0 && (this.memoria -= duracion) <= 0) this.techo = 2;

    if (this.previa) {
      const quitados = 1 - (this.escala / this.previa.escala) ** 2;
      const ganado = 1 - ms / this.previa.ms;
      if (ms <= LENTO) this.previa = null;
      else if (quitados > 0.3) {
        // Un paisaje más pesado puede tapar la mejora: se aprende despacio y nunca se da por imposible de golpe.
        this.parte = limitar(this.parte * 0.5 + limitar(ganado / quitados, 0, 1) * 0.5, 0.2, 1);
        const inutil = Math.abs(ganado) < 0.05;
        if (inutil && quitados > 0.55) {
          // Con menos de la mitad de los puntos sigue igual: el freno no es la tarjeta gráfica y se recupera la nitidez.
          this.escala = this.previa.escala;
          this.previa = null;
          this.descanso = this.pausa;
          this.pausa = Math.min(this.pausa * 2, 60);
          this.tope = ms * 1.1;
          return this.descartar = this.escala !== antes;
        }
        if (!inutil) this.previa = null;
      }
    }

    if (ms > LENTO) {
      this.holgura = 0;
      this.descanso -= duracion;
      if (this.descanso > 0 && ms < this.tope) return false;
      this.descanso = 0;
      // Tras probar a subir y no aguantar, se vuelve justo a la escala anterior y se tarda más en repetirlo.
      if (this.subiendo) this.paciencia = Math.min(this.paciencia * 1.7, 40);
      const sobra = (ms - META) / (ms * this.parte);
      this.escala = this.subiendo && ms < 24 ? this.anterior : limitar(this.escala * Math.sqrt(limitar(1 - sobra, 0.45, 0.9)), this.minima, 1);
      if (this.escala !== antes) {
        this.previa ??= { ms, escala: antes };
        this.techo = antes;
        this.memoria = 20;
      }
      this.subiendo = false;
    } else if (ms < HOLGADO && this.escala < 1) {
      this.holgura += duracion;
      const siguiente = Math.min(1, this.escala + 0.08);
      if (this.subiendo && this.holgura > 4) this.subiendo = false;
      if (this.holgura >= (siguiente < this.techo - 0.01 ? 3 : this.paciencia)) {
        this.holgura = 0;
        this.anterior = this.escala;
        this.escala = siguiente;
        this.subiendo = true;
      }
    }
    return this.descartar = this.escala !== antes;
  }

  reiniciar() {
    this.escala = 1;
    this.previa = null;
    this.suma = this.tiempos.length = this.calculos.length = this.descanso = this.holgura = this.memoria = 0;
    this.techo = 2;
    this.paciencia = 5;
    this.pausa = 12;
    this.parte = 0.7;
    this.subiendo = false;
    this.descartar = true;
  }
}
