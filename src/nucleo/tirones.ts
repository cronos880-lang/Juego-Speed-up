/** Una imagen que ha tardado mucho más de la cuenta. */
export interface Tiron { s: number; ms: number; calculo: number; fisica: number; dibujo: number; cambio: boolean; procesador: number }

/** Milisegundos a partir de los que se nota el parón. */
const NOTABLE = 60;
/** Metros que agrupan tirones seguidos en un mismo sitio. */
const SITIO = 60;
const MOSTRAR = 4;

/**
 * Apunta los parones de la carrera: dónde, cuánto y si fue por el cálculo del juego, por un cambio de nitidez o por la tarjeta.
 * No envía nada: se lee en el menú de pausa y al acabar.
 */
export class Tirones {
  private lista: (Tiron & { veces: number })[] = [];

  reiniciar() { this.lista = []; }

  constructor(private readonly velocidad: () => number) {}

  /** `ms`: lo que ha tardado la imagen. `calculo`: la parte del procesador, y de ella `fisica` y `dibujo`. `cambio`: se acababa de cambiar la nitidez. */
  apuntar(s: number, ms: number, calculo: number, fisica: number, dibujo: number, cambio: boolean) {
    if (ms < NOTABLE) return;
    const ultimo = this.lista.at(-1);
    if (ultimo && Math.abs(s - ultimo.s) < SITIO) {
      ultimo.veces++;
      if (ms > ultimo.ms) Object.assign(ultimo, { ms, calculo, fisica, dibujo, cambio, procesador: this.velocidad() });
      return;
    }
    if (this.lista.length < 200) this.lista.push({ s, ms, calculo, fisica, dibujo, cambio, procesador: this.velocidad(), veces: 1 });
  }

  /** Los peores, por orden de recorrido. Vacío si no ha habido ninguno. */
  get resumen(): string {
    if (!this.lista.length) return '';
    const peores = [...this.lista].sort((a, b) => b.ms * b.veces - a.ms * a.veces).slice(0, MOSTRAR).sort((a, b) => a.s - b.s);
    const texto = peores.map((t) => {
      const causa = t.cambio ? 'nitidez, cálculo' : t.calculo > t.ms / 2 ? 'cálculo' : 'tarjeta, cálculo';
      return `km ${(Math.max(t.s, 0) / 1000).toFixed(2).replace('.', ',')}: ${Math.round(t.ms)} ms${t.veces > 1 ? ` ×${t.veces}` : ''} (${causa} ${Math.round(t.calculo)}, física ${Math.round(t.fisica)}, dibujo ${Math.round(t.dibujo)}, procesador al ${Math.round(t.procesador * 100)} %)`;
    });
    return `Tirones: ${this.lista.length} · ${texto.join(' · ')}`;
  }
}
