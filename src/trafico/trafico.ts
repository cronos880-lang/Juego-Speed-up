import { CARRETERA, TRAFICO } from '../datos/ajustes';
import { limitar, mezclar } from '../nucleo/util';
import type { Coche } from '../vehiculo/coche';

export type Modelo = 'turismo' | 'furgoneta' | 'camion';

export const MODELOS: Record<Modelo, { semiLargo: number; semiAncho: number }> = {
  turismo: { semiLargo: 2.15, semiAncho: 0.92 },
  furgoneta: { semiLargo: 2.7, semiAncho: 1.0 },
  camion: { semiLargo: 5.4, semiAncho: 1.22 },
};

export interface Vehiculo {
  id: number;
  modelo: Modelo;
  /** 1: nuestro sentido. -1: de frente. */
  sentido: 1 | -1;
  s: number;
  sPrevia: number;
  x: number;
  v: number;
  vDeseada: number;
  color: number;
  semiLargo: number;
  semiAncho: number;
}

/**
 * Tráfico civil. Los coches de un mismo sentido nunca se ponen en paralelo:
 * así siempre queda al menos un carril libre en cada sentido.
 */
export class Trafico {
  vehiculos: Vehiculo[] = [];
  private siguienteId = 1;
  private readonly hueco: Record<1 | -1, number> = { 1: 80, [-1]: 90 };

  constructor(private readonly azar: () => number) {}

  /** Vacía la carretera y la vuelve a llenar dejando libre la zona del jugador. */
  reiniciar(s: number) {
    this.vehiculos = [];
    this.rellenar(1, s, s + TRAFICO.zonaLibreSalida);
    this.rellenar(-1, s, s + TRAFICO.zonaLibreSalida * 1.6);
  }

  mover(jugador: Coche, dt: number) {
    for (const sentido of [1, -1] as const) this.moverSentido(sentido, jugador, dt);
    this.vehiculos = this.vehiculos.filter((t) => {
      const d = t.s - jugador.s;
      return d > -TRAFICO.detras - 60 && d < TRAFICO.alcance + 150;
    });
    this.rellenar(1, jugador.s, jugador.s + TRAFICO.zonaLibreSalida);
    this.rellenar(-1, jugador.s, jugador.s + TRAFICO.zonaLibreSalida);
    this.rellenarDetras(jugador);
  }

  private moverSentido(sentido: 1 | -1, jugador: Coche, dt: number) {
    // Del primero al último según su marcha.
    const fila = this.vehiculos.filter((t) => t.sentido === sentido).sort((a, b) => (b.s - a.s) * sentido);
    let delante: Vehiculo | undefined;
    for (const t of fila) {
      let objetivo = t.vDeseada;
      if (delante) {
        const libre = (delante.s - t.s) * sentido - delante.semiLargo - t.semiLargo;
        if (libre < 45) objetivo = Math.min(objetivo, delante.v + (libre - TRAFICO.huecoMinimo - 3) * 0.35);
      }
      // Si tiene al jugador delante y en su carril, frena.
      const hastaJugador = (jugador.s - t.s) * sentido - t.semiLargo - 2.2;
      if (hastaJugador > -2 && hastaJugador < 60 && Math.abs(jugador.x - t.x) < 2.3) {
        objetivo = Math.min(objetivo, jugador.v * sentido + (hastaJugador - 8) * 0.5);
      }
      objetivo = Math.max(0, objetivo);
      t.v += limitar(objetivo - t.v, -9 * dt, 3 * dt);
      t.sPrevia = t.s;
      t.s += t.v * sentido * dt;
      delante = t;
    }
  }

  private rellenar(sentido: 1 | -1, sJugador: number, desde: number) {
    let frontera = -Infinity;
    for (const t of this.vehiculos) if (t.sentido === sentido) frontera = Math.max(frontera, t.s);
    let s = frontera === -Infinity ? desde : Math.max(desde, frontera + this.hueco[sentido]);
    while (s < sJugador + TRAFICO.alcance) {
      this.vehiculos.push(this.crear(sentido, s));
      this.hueco[sentido] = this.nuevoHueco(sentido, s);
      s += this.hueco[sentido];
    }
  }

  /** Si el jugador va despacio, le alcanza tráfico por detrás. */
  private rellenarDetras(jugador: Coche) {
    if (jugador.v > 18) return;
    const s = jugador.s - TRAFICO.detras - 40;
    const cerca = this.vehiculos.some((t) => t.sentido === 1 && t.s < s + 75);
    if (!cerca) this.vehiculos.push(this.crear(1, s));
  }

  private nuevoHueco(sentido: 1 | -1, s: number): number {
    const densidad = mezclar(1.25, 0.72, limitar(s / 12000, 0, 1));
    const base = sentido === 1 ? mezclar(48, 125, this.azar()) : mezclar(65, 170, this.azar());
    // El mínimo cubre dos camiones seguidos.
    return Math.max(base * densidad, TRAFICO.huecoMinimo + 13);
  }

  private crear(sentido: 1 | -1, s: number): Vehiculo {
    const a = this.azar();
    const modelo: Modelo = a < 0.68 ? 'turismo' : a < 0.86 ? 'furgoneta' : 'camion';
    const carriles = sentido === 1 ? CARRETERA.carrilesPropios : CARRETERA.carrilesContrarios;
    // Los camiones van por el carril exterior.
    const carril = modelo === 'camion' || this.azar() < 0.5 ? 1 : 0;
    const vDeseada = (modelo === 'camion' ? mezclar(74, 86, this.azar()) : mezclar(84, 108, this.azar())) / 3.6;
    return {
      id: this.siguienteId++, modelo, sentido, s, sPrevia: s, x: carriles[carril]!,
      v: vDeseada, vDeseada, color: Math.floor(this.azar() * 1024), ...MODELOS[modelo],
    };
  }
}
