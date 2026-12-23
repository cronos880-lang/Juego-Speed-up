import type { Entrada } from './entrada';
import { leerPerfil, PERFIL_MANDO, pulsado, type Boton, type Lectura, type Perfil } from './perfil';

export type OrdenMando = 'camara' | 'recolocar' | 'pausa' | 'aceptar' | 'arriba' | 'abajo' | 'izquierda' | 'derecha';
const CRUCETA: readonly [number, OrdenMando][] = [[12, 'arriba'], [13, 'abajo'], [14, 'izquierda'], [15, 'derecha']];

/** Mandos y volantes conectados. El teclado funciona siempre, haya mando o no. */
export class Mandos {
  /** El último que se ha tocado. */
  activo: Gamepad | null = null;
  lectura: Lectura = { ejes: [], botones: [] };
  private readonly previas = new Map<number, Lectura>();
  /** Ejes que ya han dado algún valor. */
  private readonly leidos = new Map<number, boolean[]>();
  private apretadas = new Set<string>();
  /** Segundos desde que se tocó el mando por última vez. */
  private sinUso = Infinity;

  constructor(private readonly perfiles: Record<string, Perfil>, private readonly alOrdenar: (o: OrdenMando) => void, alPerder: () => void) {
    window.addEventListener('gamepaddisconnected', (e) => {
      const usado = this.activo?.index === e.gamepad.index && this.sinUso < 10;
      this.previas.delete(e.gamepad.index);
      this.leidos.delete(e.gamepad.index);
      if (this.activo?.index === e.gamepad.index) this.activo = null;
      if (usado) alPerder();
    });
  }

  /** Cómo se lee el mando activo. Los que el navegador no reconoce necesitan configurarse. */
  get perfil(): Perfil | null {
    const g = this.activo;
    if (!g) return null;
    return (Object.hasOwn(this.perfiles, g.id) ? this.perfiles[g.id] : undefined) ?? (g.mapping === 'standard' ? PERFIL_MANDO : null);
  }

  /** Una vez por imagen: mira qué mando se usa y qué botones se acaban de pulsar. */
  sondear(dt: number) {
    this.sinUso += dt;
    let lista: (Gamepad | null)[] = [];
    try { lista = [...navigator.getGamepads()]; } catch { /* El navegador no lo permite: se juega con teclado. */ }
    let activo: Gamepad | null = null;
    for (const g of lista) {
      if (!g?.connected) continue;
      // Un gatillo a medias ya figura como «pulsado»: cuenta su recorrido. Solo si no lo da, vale todo o nada.
      const l: Lectura = { ejes: [...g.axes], botones: g.buttons.map((b) => b.value || Number(b.pressed)), sinLeer: this.pendientes(g) };
      const antes = this.previas.get(g.index);
      const tocado = !!antes && (l.botones.some((b, i) => b > 0.5 && (antes.botones[i] ?? 0) <= 0.5)
        || l.ejes.some((v, i) => Math.abs(v - (antes.ejes[i] ?? v)) > 0.2));
      // Los ejes se comparan con la última posición de referencia: un giro lento también cuenta.
      if (!antes || tocado) this.previas.set(g.index, l);
      else this.previas.set(g.index, { ejes: antes.ejes, botones: l.botones });
      if (g.index === this.activo?.index && !activo) { activo = g; this.lectura = l; }
      if (tocado || (!activo && !this.activo)) { activo = g; this.lectura = l; }
      if (tocado) this.sinUso = 0;
    }
    if (activo?.index !== this.activo?.index) this.apretadas.clear();
    this.activo = activo;
    // Mantener el gas pisado también es usarlo.
    const e = this.leer();
    if (e && (e.gas > 0.1 || e.freno > 0.1 || Math.abs(e.giro) > 0.1 || e.nitro || e.frenoMano)) this.sinUso = 0;
    if (activo) this.ordenar(activo);
    else this.lectura = { ejes: [], botones: [] };
  }

  private pendientes(g: Gamepad): boolean[] {
    const vistos = this.leidos.get(g.index) ?? [];
    this.leidos.set(g.index, vistos);
    return g.axes.map((v, i) => !(vistos[i] ||= v !== 0));
  }

  private ordenar(g: Gamepad) {
    const p = this.perfil;
    const ahora = new Set<string>();
    if (p) for (const b of ['camara', 'recolocar', 'pausa'] satisfies Boton[]) if (pulsado(p, b, this.lectura)) ahora.add(b);
    if (p && pulsado(p, 'nitro', this.lectura)) ahora.add('aceptar');
    if (g.mapping === 'standard') for (const [i, o] of CRUCETA) if (this.lectura.botones[i]! > 0.5) ahora.add(o);
    const nuevas = [...ahora].filter((o) => !this.apretadas.has(o));
    this.apretadas = ahora;
    for (const o of nuevas) this.alOrdenar(o as OrdenMando);
  }

  /** Lo que pide el conductor, o nada si no hay mando preparado. */
  leer(): Entrada | null {
    const p = this.perfil;
    return p ? leerPerfil(p, this.lectura) : null;
  }

  /** Vibración, de 0 a 1. No todos los mandos ni navegadores la tienen. */
  vibrar(fuerza: number, ms: number) {
    if (this.sinUso > 10) return;
    const f = Math.min(Math.max(fuerza, 0), 1);
    this.activo?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: f, weakMagnitude: f * 0.6 })?.catch(() => undefined);
  }
}

/** Une teclado y mando: cada uno puede hacer cualquier cosa en cualquier momento. */
export function juntar(teclado: Entrada, mando: Entrada | null): Entrada {
  if (!mando) return teclado;
  return {
    giro: Math.abs(teclado.giro) > 0.01 ? teclado.giro : mando.giro,
    gas: Math.max(teclado.gas, mando.gas), freno: Math.max(teclado.freno, mando.freno),
    nitro: teclado.nitro || mando.nitro, frenoMano: teclado.frenoMano || mando.frenoMano,
  };
}
