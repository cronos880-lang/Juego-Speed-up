import type { Partida } from '../src/carrera/partida';
import type { Entrada } from '../src/controles/entrada';
import { CARRETERA } from '../src/datos/ajustes';
import { limitar } from '../src/nucleo/util';

/** Conductor automático sencillo: busca el carril con más espacio libre. */
export function conducir(p: Partida, usarNitro = true, contrario = true): Entrada {
  const c = p.coche;
  const carriles = contrario ? [5.4, 1.8, -1.8, -5.4] : [5.4, 1.8];
  let mejor = 5.4;
  let nota = -Infinity;
  for (const x of carriles) {
    let libre = 260;
    for (const t of p.trafico.vehiculos) {
      if (Math.abs(t.x - x) > t.semiAncho + 1.2) continue;
      const d = t.s - c.s;
      if (d < -8 || d > 400) continue;
      const cierre = Math.max(c.v - t.v * t.sentido, 1);
      libre = Math.min(libre, d < 9 ? 0 : (d - 9) * (c.v / cierre));
    }
    const valor = libre - Math.abs(x - c.x) * 7 - (x < 0 ? 25 : 0);
    if (valor > nota) { nota = valor; mejor = x; }
  }
  const giro = limitar(((mejor - c.x) * 2.2 - c.vx) * 0.22, -1, 1);
  // Mientras siga detrás de alguien, frena lo justo para no alcanzarlo.
  let freno = 0;
  let cerca = false;
  for (const t of p.trafico.vehiculos) {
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
    nitro: usarNitro && !cerca && nota > 120 && Math.abs(c.x) < CARRETERA.arcen, frenoMano: false,
  };
}
