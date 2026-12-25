import type { Partida } from '../src/carrera/partida';
import type { Entrada } from '../src/controles/entrada';
import { UN_CARRIL } from '../src/datos/ajustes';
import { pilotar, type Obstaculo } from '../src/rivales/piloto';

/** Conduce por el jugador con el mismo piloto que llevan los rivales. */
export function conducir(p: Partida, nitro = true, contrario = true): Entrada {
  // Encerrado detrás de un accidente, hace lo que haría cualquiera: volver al carril con R.
  if (p.rival && p.tiempoJugado > 3 && p.coche.v < 1) p.recolocar();
  // Como los rivales: recién vuelto a la carretera estrecha atraviesa los coches parados.
  const visto = UN_CARRIL && p.inmunidad > 0 ? p.trafico.vehiculos.filter((t) => t.v > 2 || Math.abs(t.s - p.coche.s) > 30) : p.trafico.vehiculos;
  const otros: Obstaculo[] = [...visto, ...p.rivales.map((r) => r.obstaculo)];
  return pilotar(p.coche, otros, { nitro, contrario });
}
