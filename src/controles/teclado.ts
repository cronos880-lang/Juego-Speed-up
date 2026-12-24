import { acercar } from '../nucleo/util';
import type { Entrada } from './entrada';

export type Accion = 'camara' | 'recolocar' | 'pausa' | 'aceptar' | 'medidor' | 'silencio';

const ACCIONES: Record<string, Accion> = {
  KeyC: 'camara', KeyR: 'recolocar', Escape: 'pausa', Enter: 'aceptar', NumpadEnter: 'aceptar', KeyF: 'medidor', KeyP: 'pausa', KeyM: 'silencio',
};
const CONDUCCION = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyX',
]);

/** Pasa de tecla pulsada o suelta a un giro progresivo. */
export function giroProgresivo(actual: number, objetivo: number, dt: number): number {
  // Volver al centro o cambiar de lado es más rápido que empezar a girar.
  const volviendo = objetivo === 0 || actual * objetivo < 0;
  return acercar(actual, objetivo, (volviendo ? 8 : 4.4) * dt);
}

export class Teclado {
  private readonly pulsadas = new Set<string>();
  private giro = 0;
  /** Con el juego en marcha se bloquean los atajos del navegador en las teclas de conducir. */
  jugando = false;

  constructor(private readonly alAccionar: (accion: Accion) => void) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const enControl = e.target instanceof HTMLElement && !!e.target.closest('button, input, select');
      if (CONDUCCION.has(e.code)) {
        // Se anotan siempre: una tecla ya pulsada al empezar o reanudar debe funcionar.
        if (this.jugando) e.preventDefault();
        if (this.jugando || !enControl || e.code !== 'Space') this.pulsadas.add(e.code);
      }
      // Una tecla mantenida desde la carrera no debe pulsar un botón del menú.
      if (!this.jugando && e.repeat && ['Space', 'Enter', 'NumpadEnter'].includes(e.code)) e.preventDefault();
      // En un desplegable, una letra elige una opción.
      if (e.target instanceof HTMLSelectElement && e.code.startsWith('Key')) return;
      const accion = ACCIONES[e.code];
      if (accion && !e.repeat) {
        // Enter sobre un botón o una casilla ya hace su propia función.
        if (accion === 'aceptar' && enControl) return;
        this.alAccionar(accion);
      }
    });
    window.addEventListener('keyup', (e) => this.pulsadas.delete(e.code));
    window.addEventListener('blur', () => this.soltarTodo());
  }

  soltarTodo() {
    this.pulsadas.clear();
    this.giro = 0;
  }

  centrar() { this.giro = 0; }

  leer(dt: number): Entrada {
    const p = this.pulsadas;
    const hay = (...teclas: string[]) => teclas.some((t) => p.has(t));
    const objetivo = Number(hay('KeyD', 'ArrowRight')) - Number(hay('KeyA', 'ArrowLeft'));
    this.giro = giroProgresivo(this.giro, objetivo, dt);
    return {
      giro: this.giro,
      gas: Number(hay('KeyW', 'ArrowUp')),
      freno: Number(hay('KeyS', 'ArrowDown')),
      nitro: hay('Space'),
      frenoMano: hay('ShiftLeft', 'ShiftRight', 'KeyX'),
    };
  }
}
