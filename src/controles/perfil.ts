import { limitar } from '../nucleo/util';
import type { Entrada } from './entrada';

/** Lo que entrega el navegador: ejes de -1 a 1 y botones de 0 a 1. */
export interface Lectura {
  ejes: readonly number[];
  botones: readonly number[];
  /** Ejes que aún no se han movido: el navegador dice 0, aunque el pedal esté en otro sitio. */
  sinLeer?: readonly boolean[];
}

/** Un pedal o gatillo: un eje que va de reposo a fondo, o un botón. */
export type Pedal = { eje: number; reposo: number; fondo: number } | { boton: number };
export type Boton = 'nitro' | 'frenoMano' | 'camara' | 'recolocar' | 'pausa';
export const BOTONES: readonly Boton[] = ['nitro', 'frenoMano', 'camara', 'recolocar', 'pausa'];

/** Qué hace cada cosa en un mando o volante concreto. */
export interface Perfil {
  giro: { eje: number; izquierda: number; derecha: number; centro: number };
  /** Zona muerta del centro y curva de respuesta: un volante no necesita ninguna. */
  muerta: number;
  curva: number;
  gas: Pedal;
  freno: Pedal;
  botones: Partial<Record<Boton, number>>;
}

/** Mandos que el navegador reconoce, como los de PS4: misma numeración para todos. */
export const PERFIL_MANDO: Perfil = {
  giro: { eje: 0, izquierda: -1, derecha: 1, centro: 0 },
  muerta: 0.12,
  curva: 1.5,
  gas: { boton: 7 },
  freno: { boton: 6 },
  botones: { nitro: 0, frenoMano: 2, camara: 3, recolocar: 8, pausa: 9 },
};

/** Posición de un eje entre dos extremos, de 0 a 1. */
const entre = (v: number, a: number, b: number) => (a === b ? 0 : limitar((v - a) / (b - a), 0, 1));

export function leerPedal(p: Pedal, l: Lectura): number {
  if ('boton' in p) return limitar(l.botones[p.boton] ?? 0, 0, 1);
  if (l.sinLeer?.[p.eje]) return 0;
  // Un pedal en reposo nunca marca cero exacto.
  return limitar((entre(l.ejes[p.eje] ?? p.reposo, p.reposo, p.fondo) - 0.04) / 0.92, 0, 1);
}

export function leerGiro(p: Perfil, l: Lectura): number {
  const { eje, izquierda, derecha, centro } = p.giro;
  const v = l.ejes[eje] ?? centro;
  // Cada lado con su recorrido: así el centro siempre es recto.
  const haciaDerecha = (v - centro) * (derecha - centro) > 0;
  const n = haciaDerecha ? entre(v, centro, derecha) : -entre(v, centro, izquierda);
  const util = limitar((Math.abs(n) - p.muerta) / (1 - p.muerta), 0, 1);
  return Math.sign(n) * util ** p.curva;
}

export const pulsado = (p: Perfil, b: Boton, l: Lectura) => {
  const i = p.botones[b];
  return i !== undefined && (l.botones[i] ?? 0) > 0.5;
};

export const leerPerfil = (p: Perfil, l: Lectura): Entrada => ({
  giro: leerGiro(p, l), gas: leerPedal(p.gas, l), freno: leerPedal(p.freno, l),
  nitro: pulsado(p, 'nitro', l), frenoMano: pulsado(p, 'frenoMano', l),
});

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** Comprueba un perfil guardado: si está estropeado, no se usa. */
export function esPerfil(x: unknown): x is Perfil {
  if (typeof x !== 'object' || !x) return false;
  const p = x as Perfil;
  const pedal = (q: Pedal | undefined) => !!q && ('boton' in q ? num(q.boton) : num(q.eje) && num(q.reposo) && num(q.fondo));
  return !!p.giro && num(p.giro.eje) && num(p.giro.izquierda) && num(p.giro.derecha) && num(p.giro.centro)
    && num(p.muerta) && num(p.curva) && pedal(p.gas) && pedal(p.freno)
    && typeof p.botones === 'object' && !!p.botones && Object.values(p.botones).every(num);
}

export type Paso = 'izquierda' | 'derecha' | 'gas' | 'freno' | Boton;
export const PASOS: readonly { paso: Paso; texto: string; opcional?: true }[] = [
  { paso: 'izquierda', texto: 'Gira a la izquierda hasta donde quieras que sea el tope y mantenlo un momento.' },
  { paso: 'derecha', texto: 'Ahora gira a la derecha, hasta el otro tope, y mantenlo.' },
  { paso: 'gas', texto: 'Suelta el volante o la palanca. Pisa el acelerador a fondo y suéltalo.' },
  { paso: 'freno', texto: 'Pisa el freno a fondo y suéltalo.' },
  { paso: 'nitro', texto: 'Pulsa el botón que quieras para el nitro.', opcional: true },
  { paso: 'frenoMano', texto: 'Pulsa el botón del freno de mano, para derrapar.', opcional: true },
  { paso: 'camara', texto: 'Pulsa el botón para cambiar de cámara.', opcional: true },
  { paso: 'recolocar', texto: 'Pulsa el botón para volver al carril.', opcional: true },
  { paso: 'pausa', texto: 'Pulsa el botón de pausa.', opcional: true },
];

/**
 * Aprende un mando o volante cualquiera: pide cada movimiento y mira qué ha cambiado.
 * Cada modelo numera sus ejes a su manera, y algunos marcan 0 hasta que se mueven por primera vez.
 */
export class Calibracion {
  indice = 0;
  private inicio: Lectura | null = null;
  /** Mínimo, máximo y valor estable de cada eje durante este paso. */
  private rangos: { min: number; max: number; ultimo: number; quieto: number }[] = [];
  /** Tras cada paso, espera a que se suelten los botones. */
  private espera = true;
  private fijos: Set<number> | null = null;
  /** Ejes que empezaron el paso sin haberse leído nunca, y su primer valor si llegó de golpe. */
  private readonly dudosos = new Map<number, number | null>();
  private izquierda = { eje: 0, valor: -1 };
  private derecha = 1;
  private centro = 0;
  /** Botón pisado como pedal: se espera a soltarlo por si además mueve un eje, que es gradual. */
  private candidato = -1;
  private soltado = 0;
  private dt = 0;
  private readonly pedales: Pedal[] = [];
  private readonly botones: Partial<Record<Boton, number>> = {};

  constructor(private readonly analogico: boolean) {}

  get terminada() { return this.indice >= PASOS.length; }
  get actual() { return PASOS[this.indice]; }

  saltar() { if (this.actual?.opcional) this.siguiente(); }

  private siguiente() {
    this.indice++;
    this.inicio = null;
    this.candidato = -1;
    this.espera = true;
  }

  /** Devuelve verdadero cuando se completa un paso. */
  leer(l: Lectura, dt: number): boolean {
    const p = this.actual;
    if (!p) return false;
    this.dt = dt;
    // Una marcha metida o un interruptor cuentan como botón pulsado: no se esperan ni se aprenden.
    this.fijos ??= new Set(l.botones.flatMap((b, i) => (b > 0.3 ? [i] : [])));
    for (const i of this.fijos) if (!(l.botones[i]! > 0.3)) this.fijos.delete(i);
    if (this.fijos.size) l = { ...l, botones: l.botones.map((b, i) => (this.fijos!.has(i) ? 0 : b)) };
    if (this.espera) {
      if (l.botones.some((b) => b > 0.3)) return false;
      this.espera = false;
    }
    if (!this.inicio) {
      this.inicio = { ejes: [...l.ejes], botones: [...l.botones] };
      this.dudosos.clear();
      l.ejes.forEach((_, i) => { if (l.sinLeer?.[i]) this.dudosos.set(i, null); });
      this.rangos = l.ejes.map((v) => ({ min: v, max: v, ultimo: v, quieto: 0 }));
      return false;
    }
    l.ejes.forEach((v, i) => {
      const r = this.rangos[i];
      if (!r) return;
      if (this.dudosos.get(i) === null && r.min === 0 && r.max === 0 && Math.abs(v) > 0.6) {
        // Marcaba 0 porque aún no se había leído: esta es su posición de verdad.
        (this.inicio!.ejes as number[])[i] = r.min = r.max = r.ultimo = v;
        r.quieto = 0;
        this.dudosos.set(i, v);
        return;
      }
      if (v === 0 && typeof this.dudosos.get(i) === 'number' && r.min * r.max > 0) {
        // Ha vuelto a 0 exacto: era una cruceta o palanca pulsada de golpe, y su reposo sí es 0.
        (this.inicio!.ejes as number[])[i] = 0;
        this.dudosos.delete(i);
      }
      r.min = Math.min(r.min, v);
      r.max = Math.max(r.max, v);
      if (Math.abs(v - r.ultimo) > 0.03) { r.ultimo = v; r.quieto = 0; } else r.quieto += dt;
    });
    const hecho = this.resolver(p.paso, l);
    if (hecho) this.siguiente();
    return hecho;
  }

  private resolver(paso: Paso, l: Lectura): boolean {
    if (paso === 'izquierda') {
      const i = this.masMovido((r, k) => (r.quieto > 0.45 ? Math.abs(r.ultimo - this.inicio!.ejes[k]!) : 0));
      if (i < 0 || Math.abs(l.ejes[i]!) < 0.05) return false;
      this.izquierda = { eje: i, valor: l.ejes[i]! };
      // Un volante puede empezar girado; su centro es siempre el 0.
      const antes = this.inicio!.ejes[i]!;
      this.centro = Math.abs(antes) < 0.2 && this.analogico ? antes : 0;
      return true;
    }
    if (paso === 'derecha') {
      const { eje, valor } = this.izquierda;
      const r = this.rangos[eje]!;
      // Tiene que haber pasado al otro lado, no solo haber vuelto al centro.
      const recorrido = (l.ejes[eje]! - this.centro) * -Math.sign(valor - this.centro);
      if (r.quieto < 0.45 || recorrido < Math.max(0.12, Math.abs(valor - this.centro) * 0.3)) return false;
      this.derecha = l.ejes[eje]!;
      return true;
    }
    if (paso === 'gas' || paso === 'freno') {
      // Pisado a fondo y de vuelta: el reposo es donde se queda quieto y el fondo, lo más lejos que llegó.
      const repetido = (k: number, arriba: boolean) => this.pedales.some((q) => 'eje' in q && q.eje === k && q.fondo > q.reposo === arriba);
      /** Lado y recorrido de la pisada: el más largo que no sea ya de otro pedal. */
      const hacia = (r: { min: number; max: number; ultimo: number }, k: number): [boolean, number] => {
        const [sube, baja] = [r.max - r.ultimo, r.ultimo - r.min];
        const arriba = repetido(k, true) ? false : repetido(k, false) ? true : sube > baja;
        return [arriba, arriba ? sube : baja];
      };
      const i = this.masMovido((r, k) => {
        if (k === this.izquierda.eje || r.quieto < 0.4) return 0;
        const [arriba, recorrido] = hacia(r, k);
        // Mientras siga pisado no vale: tiene que haber vuelto. Si empezó sin leerse, su reposo es el extremo opuesto.
        const inicio = this.inicio!.ejes[k]!;
        const primero = this.dudosos.get(k);
        // Leído por primera vez a media pisada: su inicio no sirve de referencia.
        const aMedias = primero === null || (primero !== undefined && Math.abs(primero) < 0.95);
        const vuelto = aMedias && inicio !== 0 ? Math.abs(r.ultimo) > 0.6 && recorrido > 1.3
          : Math.abs(r.ultimo - inicio) < recorrido * 0.3 || (aMedias && Math.abs(r.ultimo) > 0.6 && recorrido > 1.3);
        // Gas y freno pueden compartir eje, uno hacia cada lado; repetir el mismo pedal no cuenta.
        return vuelto && !repetido(k, arriba) ? recorrido : 0;
      });
      if (i >= 0) {
        const r = this.rangos[i]!;
        this.pedales.push({ eje: i, reposo: l.ejes[i]!, fondo: hacia(r, i)[0] ? r.max : r.min });
        return true;
      }
      const b = l.botones.findIndex((v, k) => v > 0.8 && !this.pedales.some((q) => 'boton' in q && q.boton === k));
      if (b >= 0) this.candidato = b;
      // Medio segundo después de soltar, si ningún eje se ha movido, es un botón sin más.
      if (this.candidato < 0 || l.botones[this.candidato]! > 0.3) this.soltado = 0;
      else this.soltado += this.dt;
      if (this.soltado < 0.6) return false;
      this.pedales.push({ boton: this.candidato });
      return true;
    }
    const b = l.botones.findIndex((v, k) => v > 0.6 && !Object.values(this.botones).includes(k) && !this.pedales.some((q) => 'boton' in q && q.boton === k));
    if (b < 0) return false;
    this.botones[paso] = b;
    return true;
  }

  private masMovido(cuanto: (r: { min: number; max: number; ultimo: number; quieto: number }, eje: number) => number): number {
    let [mejor, i] = [0.25, -1];
    this.rangos.forEach((r, k) => {
      const c = cuanto(r, k);
      if (c > mejor) { mejor = c; i = k; }
    });
    return i;
  }

  get perfil(): Perfil {
    const { eje, valor } = this.izquierda;
    return {
      giro: { eje, izquierda: valor, derecha: this.derecha, centro: this.centro },
      muerta: this.analogico ? 0.12 : 0.01, curva: this.analogico ? 1.5 : 1,
      gas: this.pedales[0]!, freno: this.pedales[1]!, botones: { ...this.botones },
    };
  }
}
