import { PERALTE } from '../datos/ajustes';
import { limitar, modulo } from '../nucleo/util';

/** Un tramo: largo en metros, grados que gira (positivo, a la derecha) y metros que sube. */
export type Tramo = readonly [largo: number, grados: number, sube: number];

/** Metros en los que empieza y acaba un túnel, dentro de la vuelta. */
export type Tunel = readonly [inicio: number, fin: number];

/** Curva cerrada: dónde empieza y hacia dónde gira. */
export interface Cerrada { inicio: number; sentido: 1 | -1 }

/** Punto de la carretera visto desde el coche: a la derecha, delante y arriba, con el rumbo del camino. */
export interface PuntoTrazado { lado: number; frente: number; alto: number; rumbo: number }

const suave = (t: number) => t * t * (3 - 2 * t);
/** Parte de la curva dedicada a entrar y a salir, para que no empiece de golpe. */
const ENTRADA = 0.3;

/**
 * Forma de la carretera. La física sigue trabajando con avance (`s`) y posición lateral (`x`);
 * aquí se sabe cuánto gira y sube el camino en cada metro. Al acabarse, vuelve a empezar.
 */
export class Trazado {
  readonly largo: number;
  private readonly inicios: number[] = [];
  private readonly altos: number[] = [];
  private readonly rumbos: number[] = [];
  private readonly alturaVuelta: number;

  constructor(private readonly tramos: readonly Tramo[], readonly tuneles: readonly Tunel[] = [], readonly puertos: readonly Tunel[] = []) {
    let [s, h, r] = [0, 0, 0];
    for (const [largo, grados, sube] of tramos) {
      this.inicios.push(s);
      this.altos.push(h);
      this.rumbos.push(r);
      s += largo;
      h += sube;
      r += (grados * Math.PI) / 180;
    }
    this.largo = s;
    this.alturaVuelta = h;
  }

  private buscar(s: number): [indice: number, dentro: number] {
    const m = modulo(s, this.largo);
    let i = this.tramos.length - 1;
    while (i > 0 && this.inicios[i]! > m) i--;
    return [i, m - this.inicios[i]!];
  }

  /** Curvatura en 1/m: positiva, a la derecha. Su inversa es el radio. */
  curvatura(s: number): number {
    const [i, d] = this.buscar(s);
    const [largo, grados] = this.tramos[i]!;
    if (!grados) return 0;
    const t = d / largo;
    const forma = suave(limitar(Math.min(t, 1 - t) / ENTRADA, 0, 1));
    return ((grados * Math.PI) / 180 / (largo * (1 - ENTRADA))) * forma;
  }

  /** Curvatura que nota el coche, descontado el peralte. */
  empuje(s: number): number {
    const k = this.curvatura(s);
    const cerrada = suave(limitar((Math.abs(k) - PERALTE.desde) / (PERALTE.hasta - PERALTE.desde), 0, 1));
    return k * (PERALTE.amplia + (PERALTE.cerrada - PERALTE.amplia) * cerrada);
  }

  /** De 0 a 1: cuánto se está en un puerto de montaña, con curvas cerradas y la ladera pegada. */
  puerto(s: number): number {
    const m = modulo(s, this.largo);
    let n = 0;
    for (const [a, b] of this.puertos) n = Math.max(n, suave(limitar(Math.min(m - a, b - m) / 60, 0, 1)));
    return n;
  }

  get cerradas(): Cerrada[] {
    return this.tramos.flatMap(([largo, grados], i) => {
      const k = (Math.abs(grados) * Math.PI) / 180 / (largo * (1 - ENTRADA));
      return k > PERALTE.desde ? [{ inicio: this.inicios[i]!, sentido: grados > 0 ? 1 : -1 } as const] : [];
    });
  }

  altura(s: number): number {
    const [i, d] = this.buscar(s);
    const [largo, , sube] = this.tramos[i]!;
    return Math.floor(s / this.largo) * this.alturaVuelta + this.altos[i]! + sube * suave(d / largo);
  }

  /** Metros que sube por cada metro de avance. */
  pendiente(s: number): number {
    const [i, d] = this.buscar(s);
    const [largo, , sube] = this.tramos[i]!;
    const t = d / largo;
    return (sube * 6 * t * (1 - t)) / largo;
  }

  /** Hacia dónde mira la carretera respecto al principio, en radianes: positivo, a la derecha. */
  rumbo(s: number): number {
    const [i, d] = this.buscar(s);
    const [largo, grados] = this.tramos[i]!;
    const total = (grados * Math.PI) / 180;
    // Integral de la curvatura: rampa de entrada, parte constante y rampa de salida.
    const rampa = (t: number) => (ENTRADA * (t ** 3 - t ** 4 / 2)) / (1 - ENTRADA);
    const t = d / largo;
    let parte: number;
    if (t < ENTRADA) parte = rampa(t / ENTRADA);
    else if (t > 1 - ENTRADA) parte = 1 - rampa((1 - t) / ENTRADA);
    else parte = rampa(1) + (t - ENTRADA) / (1 - ENTRADA);
    return this.rumbos[i]! + total * parte;
  }

  /** El túnel en el que se está o, si no, el siguiente; en metros de carretera, contando las vueltas. `cual`: 1 para el que viene después. */
  tunelCercano(s: number, cual = 0): Tunel | null {
    const v = Math.floor(s / this.largo) * this.largo;
    for (const k of [v, v + this.largo]) for (const [a, b] of this.tuneles) if (b + k > s - 60 && cual-- === 0) return [a + k, b + k];
    return null;
  }

  /** De 0 a 1: cuánto se está dentro de un túnel. */
  cubierto(s: number): number {
    let n = 0;
    for (let i = 0; i < 2; i++) {
      const t = this.tunelCercano(s, i);
      if (t) n = Math.max(n, limitar(Math.min(s - t[0], t[1] - s) / 12, 0, 1));
    }
    return n;
  }

  /** Velocidad a la que se puede tomar lo que viene, frenando a tiempo con `frenada` m/s². */
  velocidadPosible(s: number, v: number, agarre: (v: number) => number, frenada: number): number {
    let maxima = Infinity;
    const vista = (v * v) / (2 * frenada) + 30;
    for (let d = 0; d <= vista; d += 15) {
      const k = Math.abs(this.empuje(s + d));
      if (k < 1e-4) continue;
      // El agarre depende de la propia velocidad en la curva: en un par de vueltas se ajusta.
      let c = Math.sqrt(agarre(0) / k);
      for (let i = 0; i < 3; i++) c = Math.sqrt(agarre(c) / k);
      maxima = Math.min(maxima, Math.sqrt(c * c + 2 * frenada * d));
    }
    return maxima;
  }
}

export const RECTO = new Trazado([[1000, 0, 0]]);

/**
 * Carretera de la costa: 7,3 km. La meta de la carrera corta está en el 6.
 * El rumbo no se aleja más de 60 grados del inicial: el mar queda a la izquierda y el sol, delante.
 * Sube y baja entre 0 y 38 m, con cuestas de hasta el 9 %, y atraviesa dos montañas. Casi todo se hace
 * a fondo, menos dos tramos revirados: la bajada tras el primer túnel y el puerto tras el segundo.
 */
export const COSTA = new Trazado([
  [380, 0, 0], [320, 24, 14], [200, 0, 8], [340, -46, -12], [180, 0, 0], [300, 38, 18],
  [260, -30, 6], [320, 0, -10],
  [160, 62, -6], [40, 0, -2], [140, -60, -5], [100, 44, -3],
  [360, -58, 20], [220, 20, 10], [300, 0, -18], [300, -34, -8],
  [100, 0, 2], [170, 85, 6], [70, 0, 3], [150, -75, 5], [60, 0, 2], [130, 60, 3],
  [130, -70, 0], [90, 0, -3], [165, 80, -5], [65, 0, -3], [90, -10, -4],
  [140, 0, 0], [280, -40, -10], [380, 18, 16], [400, 0, -14], [320, -36, 6], [380, 28, -10], [280, 0, -6],
], [[1985, 2300], [3600, 3935]], [[2200, 2840], [3870, 5230]]);
