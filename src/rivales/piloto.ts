import type { Entrada } from '../controles/entrada';
import { CARRETERA } from '../datos/ajustes';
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

/** Conductor automático: elige el carril con más espacio libre y frena lo justo para no alcanzar a nadie. */
export function pilotar(c: { s: number; x: number; v: number; vx: number }, otros: readonly Obstaculo[], quiere: Intencion): Entrada {
  let mejor: number = EXTERIOR;
  let nota = -Infinity;
  for (const x of quiere.contrario ? TODOS : PROPIOS) {
    let libre = 260;
    for (const t of otros) {
      if (Math.abs(t.x - x) > t.semiAncho + 1.2) continue;
      const d = t.s - c.s;
      if (d < -8 || d > 400) continue;
      const cierre = Math.max(c.v - t.v * t.sentido, 1);
      libre = Math.min(libre, d < 9 ? 0 : (d - 9) * (c.v / cierre));
    }
    const tapa = quiere.tapar !== undefined && Math.abs(quiere.tapar - x) < 1.8 ? 32 : 0;
    const valor = libre + tapa - Math.abs(x - c.x) * 7 - (x < 0 ? 25 : 0);
    if (valor > nota) { nota = valor; mejor = x; }
  }
  const giro = limitar(((mejor - c.x) * 2.2 - c.vx) * 0.22, -1, 1);
  // Mientras siga detrás de alguien, frena lo justo para no alcanzarlo.
  let freno = 0;
  let cerca = false;
  for (const t of otros) {
    const d = t.s - c.s - t.semiLargo - 2.2;
    const cruza = Math.min(Math.abs(t.x - c.x), Math.abs(t.x - mejor)) < t.semiAncho + 1.05;
    if (!cruza || d < -4 || d > 160) continue;
    const cierre = c.v - t.v * t.sentido;
    if (cierre <= 0) continue;
    const libera = Math.abs(t.x - mejor) >= t.semiAncho + 1.05
      ? Math.max(0, t.semiAncho + 1.1 - Math.abs(t.x - c.x)) / 9 + 0.25 : Infinity;
    if (d / cierre < libera + 0.15) {
      cerca = true;
      if ((cierre * cierre) / (2 * 20) > d - 6) freno = 1;
    }
  }
  return {
    giro, gas: cerca ? 0.4 : 1, freno,
    nitro: quiere.nitro && !cerca && nota > 120 && Math.abs(c.x) < CARRETERA.arcen, frenoMano: false,
  };
}
