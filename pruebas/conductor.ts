import type { Partida } from '../src/carrera/partida';
import type { Entrada } from '../src/controles/entrada';
import { pilotar, type Obstaculo } from '../src/rivales/piloto';

/** Conduce por el jugador con el mismo piloto que llevan los rivales. */
export function conducir(p: Partida, nitro = true, contrario = true): Entrada {
  // Encerrado detrás de un accidente, hace lo que haría cualquiera: volver al carril con R.
  if (p.rival && p.tiempoJugado > 3 && p.coche.v < 1) p.recolocar();
  const otros: Obstaculo[] = p.rival ? [...p.trafico.vehiculos, p.rival.obstaculo] : p.trafico.vehiculos;
  return pilotar(p.coche, otros, { nitro, contrario });
}
