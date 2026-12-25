import type { Entrada } from '../controles/entrada';
import { CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { limitar } from '../nucleo/util';

/** Lo que un piloto ve de otro vehículo. */
export interface Obstaculo { s: number; x: number; v: number; sentido: 1 | -1; semiLargo: number; semiAncho: number }

export interface Intencion {
  nitro: boolean;
  /** Puede usar los carriles del sentido contrario. */
  contrario: boolean;
  /** Lateral que quiere tapar para cerrar el paso a quien le sigue. */
  tapar?: number;
}

const [INTERIOR, EXTERIOR] = CARRETERA.carrilesPropios;
const PROPIOS = [EXTERIOR, INTERIOR];
const TODOS = [EXTERIOR, INTERIOR, ...CARRETERA.carrilesContrarios];

/** Con un solo carril por sentido se adelanta por el centro. Es incómodo: en cuanto puede, vuelve a su carril. */
const CENTRO = 14;

/** Conductor automático: elige el carril con más espacio libre y frena lo justo para no alcanzar a nadie. */
export function pilotar(c: { s: number; x: number; v: number; vx: number; giroCurva?: number; velocidadCurva?: number }, otros: readonly Obstaculo[], quiere: Intencion): Entrada {
  let mejor: number = EXTERIOR;
  let nota = -Infinity;
  const sitios = [...(quiere.contrario ? TODOS : PROPIOS)];
  const fijos = sitios.length;
  // Con un carril, un coche averiado en medio tapa los dos sitios a la vez: también vale pasar justo por sus lados.
  if (UN_CARRIL) for (const t of otros) if (t.v < 2 && t.s > c.s - 8 && t.s < c.s + 160) for (const l of [-1, 1]) {
    const x = t.x + l * (t.semiAncho + 1.3);
    if (Math.abs(x) < CARRETERA.valla - 1.2) sitios.push(x);
  }
  for (const [i, x] of sitios.entries()) {
    let libre = 260;
    for (const t of otros) {
      if (Math.abs(t.x - x) > t.semiAncho + 1.2) continue;
      const d = t.s - c.s;
      if (d < -8 || d > 400) continue;
      const cierre = Math.max(c.v - t.v * t.sentido, 1);
      libre = Math.min(libre, d < 9 ? 0 : (d - 9) * (c.v / cierre));
    }
    const tapa = quiere.tapar !== undefined && Math.abs(quiere.tapar - x) < 1.8 ? 32 : 0;
    const valor = libre + tapa - Math.abs(x - c.x) * 7 - (x < 0 ? 25 : x === 0 || i >= fijos ? CENTRO : 0);
    if (valor > nota) { nota = valor; mejor = x; }
  }
  const curva = c.giroCurva ?? 0;
  const pide = ((mejor - c.x) * 2.2 - c.vx) * 0.22 + curva;
  const giro = limitar(pide, -1, 1);
  // Mientras siga detrás de alguien, frena lo justo para no alcanzarlo.
  let freno = 0;
  let cerca = false;
  // Apurando una curva casi no queda volante para cambiar de carril hacia dentro.
  const lateral = 9 * (1 - 0.7 * limitar(curva * Math.sign(mejor - c.x), 0, 1));
  for (const t of otros) {
    const d = t.s - c.s - t.semiLargo - 2.2;
    const cruza = Math.min(Math.abs(t.x - c.x), Math.abs(t.x - mejor)) < t.semiAncho + 1.05;
    if (!cruza || d < -4 || d > 160) continue;
    const cierre = c.v - t.v * t.sentido;
    if (cierre <= 0) continue;
    const libera = Math.abs(t.x - mejor) >= t.semiAncho + 1.05
      ? Math.max(0, t.semiAncho + 1.1 - Math.abs(t.x - c.x)) / lateral + 0.25 : Infinity;
    if (d / cierre < libera + 0.15) {
      cerca = true;
      if ((cierre * cierre) / (2 * 20) > d - 6) freno = 1;
    }
  }
  // Antes de una curva cerrada levanta el pie y, si no basta, frena.
  // Si el volante ya no da más de sí hacia dentro de la curva, se está abriendo: hay que ir más despacio.
  const abierto = Math.abs(curva) > 0.3 ? limitar(pide * Math.sign(curva) - 1.05, 0, 1.5) : 0;
  const sobra = c.v - (c.velocidadCurva ?? Infinity) * (1 - 0.12 * abierto);
  if (sobra > 2) freno = Math.max(freno, limitar(sobra / 6, 0.2, 1));
  return {
    giro, gas: cerca ? 0.4 : sobra > -0.5 ? 0 : 1, freno,
    nitro: quiere.nitro && !cerca && sobra < -6 && nota > 120 && Math.abs(c.x) < CARRETERA.arcen, frenoMano: false,
  };
}
