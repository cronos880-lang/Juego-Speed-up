import type { Calidad } from './pantalla';

export interface Guardado { record: number; calidad: Calidad; efectos: boolean; volumen: number; version: 2 }
const CLAVE = 'speed-up';
const INICIAL: Guardado = { record: 0, calidad: 'media', efectos: true, volumen: 0.7, version: 2 };

/** Récord y opciones, guardados en el propio ordenador. */
export function cargar(): Guardado {
  let efectos = true;
  try {
    efectos = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const d: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    const o = (typeof d === 'object' && d ? d : {}) as Partial<Guardado>;
    return {
      record: typeof o.record === 'number' && Number.isFinite(o.record) ? Math.max(0, o.record) : 0,
      // La versión 1 guardaba «baja» sin que nadie la eligiera: no se tiene en cuenta.
      calidad: o.version === 2 && (o.calidad === 'baja' || o.calidad === 'alta') ? o.calidad : 'media',
      efectos: typeof o.efectos === 'boolean' ? o.efectos : efectos,
      volumen: typeof o.volumen === 'number' && o.volumen >= 0 && o.volumen <= 1 ? o.volumen : INICIAL.volumen,
      version: 2,
    };
  } catch {
    return { ...INICIAL, efectos };
  }
}

export function guardar(d: Guardado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(d));
  } catch { /* Sin almacenamiento se puede jugar igual, pero no se recuerda el récord. */ }
}
