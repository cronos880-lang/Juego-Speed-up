import type { Entrada } from '../controles/entrada';
import { CARRETERA, COCHE, NITRO } from '../datos/ajustes';
import { acercar, limitar, suavizar } from '../nucleo/util';

/** Coche del jugador. `s` es el avance por la carretera y `x` la posición lateral (derecha positiva). */
export interface Coche {
  s: number;
  x: number;
  /** Posición del paso anterior, para interpolar el dibujo. */
  sPrevia: number;
  xPrevia: number;
  v: number;
  vx: number;
  /** Ángulo de la trayectoria respecto a la carretera. */
  rumbo: number;
  /** Ángulo extra de la carrocería al derrapar. */
  derrape: number;
  derrapando: boolean;
  nitro: number;
  nitroActivo: boolean;
  enTierra: boolean;
  enArcen: boolean;
  /** Fuerza del golpe contra la valla en este paso (0 si no hay). */
  golpeValla: number;
}

export function crearCoche(s = 0, x: number = CARRETERA.carrilesPropios[1]): Coche {
  return {
    s, x, sPrevia: s, xPrevia: x, v: 0, vx: 0, rumbo: 0, derrape: 0, derrapando: false,
    nitro: NITRO.inicial, nitroActivo: false, enTierra: false, enArcen: false, golpeValla: 0,
  };
}

/** Avanza el coche un paso. Modelo arcade sencillo; la física completa llega en la fase 2. */
export function moverCoche(c: Coche, e: Entrada, dt: number): void {
  c.sPrevia = c.s;
  c.xPrevia = c.x;
  c.golpeValla = 0;
  c.enTierra = Math.abs(c.x) > CARRETERA.bordeAsfalto;
  c.enArcen = Math.abs(c.x) > CARRETERA.arcen;

  // Nitro: necesita algo de carga para encenderse, pero luego se puede apurar.
  c.nitroActivo = e.nitro && c.v > 5 && c.nitro > (c.nitroActivo ? 0 : 0.05);
  if (c.nitroActivo) c.nitro = Math.max(0, c.nitro - dt / NITRO.duracion);

  // Motor, freno y marcha atrás.
  let maxima: number = c.nitroActivo ? COCHE.velocidadNitro : COCHE.velocidadMaxima;
  if (c.enTierra) maxima = COCHE.velocidadTierra;
  else if (c.enArcen) maxima = COCHE.velocidadArcen;
  const gas = c.nitroActivo ? 1 : e.gas;
  if (e.freno > 0 && c.v > 0.3) {
    c.v = Math.max(0, c.v - COCHE.frenada * e.freno * dt);
  } else if (e.freno > 0 && !c.nitroActivo) {
    c.v = Math.max(-COCHE.marchaAtras, c.v - 7 * e.freno * dt);
  } else if (c.v < 0) {
    c.v = Math.min(0, c.v + (gas > 0 ? 20 : 4) * dt);
  } else if (gas > 0 && c.v < maxima) {
    const potencia = c.nitroActivo ? COCHE.aceleracionNitro : COCHE.aceleracion;
    c.v = Math.min(maxima, c.v + potencia * gas * (1.04 - (c.v / maxima) ** 1.6) * dt);
  } else {
    c.v = Math.max(0, c.v - COCHE.rozamiento * dt);
  }
  // Por encima del límite (fin del nitro, tierra) se pierde velocidad de forma progresiva.
  if (c.v > maxima) c.v = Math.max(maxima, c.v - (c.enTierra ? 26 : c.enArcen ? 14 : 7) * dt);

  // Derrape: empieza con freno de mano y giro, y se mantiene mientras se pulse.
  const rapido = Math.abs(c.v);
  c.derrapando = e.frenoMano && c.v > COCHE.velocidadMinimaDerrape
    && (c.derrapando ? Math.abs(e.giro) > 0.05 : Math.abs(e.giro) > 0.35);
  if (c.derrapando) c.v = Math.max(COCHE.velocidadMinimaDerrape, c.v - 5.5 * dt);
  else if (e.frenoMano) c.v = acercar(c.v, 0, 9 * dt);
  const anguloObjetivo = c.derrapando ? Math.sign(e.giro) * COCHE.anguloDerrape * (0.5 + 0.5 * Math.abs(e.giro)) : 0;
  c.derrape = suavizar(c.derrape, anguloObjetivo, c.derrapando ? 5 : 4, dt);

  // Dirección: cuanto más rápido, menos gira.
  const agarre = COCHE.agarreGiro * (c.derrapando ? 1.6 : 1);
  const giroMax = Math.min(COCHE.giroMaximo, agarre / Math.max(rapido, 1)) * limitar(rapido / 7, 0, 1);
  c.rumbo += e.giro * giroMax * Math.sign(c.v) * dt;
  // Al soltar el volante, el coche se alinea solo con la carretera.
  c.rumbo = suavizar(c.rumbo, 0, 3.2 * (1 - Math.abs(e.giro)) * limitar(rapido / 12, 0, 1), dt);
  const lateral = c.derrapando ? COCHE.lateralDerrape : COCHE.lateralMaxima;
  const rumboMax = Math.asin(limitar(lateral / Math.max(rapido, 1), 0, 0.6));
  // Límite progresivo: al terminar un derrape no hay un tirón.
  if (Math.abs(c.rumbo) > rumboMax) c.rumbo = suavizar(c.rumbo, Math.sign(c.rumbo) * rumboMax, 9, dt);

  c.vx = suavizar(c.vx, c.v * Math.sin(c.rumbo), c.derrapando ? 3.5 : 10, dt);
  c.s += c.v * Math.cos(c.rumbo) * dt;
  c.x += c.vx * dt;

  // Quitamiedos.
  const limite = CARRETERA.valla - COCHE.semiAncho;
  if (Math.abs(c.x) > limite) {
    const lado = Math.sign(c.x);
    c.x = lado * limite;
    if (c.vx * lado > 0) {
      const impacto = c.vx * lado;
      c.golpeValla = impacto;
      c.vx = -c.vx * 0.35;
      c.rumbo *= -0.25;
      c.v *= 1 - limitar(impacto * 0.012, 0, 0.2);
    }
  }
}
