import { COCHE } from '../datos/ajustes';
import { limitar } from '../nucleo/util';
import type { Trafico, Vehiculo } from '../trafico/trafico';
import type { Coche } from '../vehiculo/coche';

/** Cuánto se pisan un corredor y otro vehículo, a lo largo y a lo ancho. */
export function solape(c: Coche, t: { s: number; x: number; semiLargo: number; semiAncho: number }) {
  const angulo = Math.abs(c.rumbo + c.derrape);
  // Margen a favor del corredor: el choque ocurre algo después de tocarse.
  const semiAncho = 0.92 * (COCHE.semiAncho * Math.cos(angulo) + 0.6 * COCHE.semiLargo * Math.sin(angulo));
  const largo = 0.95 * COCHE.semiLargo + t.semiLargo - Math.abs(t.s - c.s);
  const ancho = semiAncho + t.semiAncho - Math.abs(t.x - c.x);
  return { largo, ancho, hay: largo > 0 && ancho > 0 };
}

/** Verdadero si dos corredores están uno dentro del otro o a punto: ninguno debe volverse sólido ahí. */
export const encimados = (a: Coche, b: Coche) => Math.abs(a.s - b.s) < COCHE.semiLargo * 2 + 0.3 && Math.abs(a.x - b.x) < COCHE.semiAncho * 2 + 0.2;

export type Contacto = 'lateral' | 'flojo' | 'choque';

/** Decide qué clase de golpe es. `rozado`: ya venían tocándose de costado. */
export function clasificar(c: Coche, t: Vehiculo, encima: { largo: number; ancho: number }, rozado: boolean): Contacto {
  const cierre = Math.abs(c.v - t.v * t.sentido);
  // A mucha velocidad decide solo el ancho pisado: así el mismo golpe da siempre el mismo resultado.
  if (rozado || (encima.ancho < (t.sentido === 1 ? 0.55 : 0.4) && (encima.ancho < Math.max(encima.largo, 0.3) || cierre > 11))) return 'lateral';
  // Si le alcanzan por detrás no es culpa suya.
  const porDetras = t.sentido === 1 && t.s < c.s && t.v > c.v;
  return !porDetras && cierre > 11 ? 'choque' : 'flojo';
}

/** Toque de costado: separa los coches y, la primera vez, resta algo de velocidad. */
export function separar(trafico: Trafico, c: Coche, t: Vehiculo, ancho: number, primero: boolean) {
  const lado = Math.sign(t.x - c.x) || 1;
  const falta = 2.5 + ancho * 7 - ((t.fisico?.vxPrevista ?? 0) - c.vx) * lado;
  if (falta > 0) {
    // Se reparten el empujón según lo que pesa cada uno.
    const parte = trafico.masa(t) / (trafico.masa(t) + COCHE.masa);
    c.rumbo = limitar(c.rumbo, -0.05, 0.05);
    const freno = primero ? c.v * (t.sentido === 1 ? 0.08 : 0.18) : 0;
    c.empujar(-freno, -lado * falta * parte, primero ? -lado * 0.5 : 0);
    trafico.empujar(t, freno * (1 - parte) * 0.6, lado * falta * (1 - parte));
  }
  c.rozando = 1;
}
