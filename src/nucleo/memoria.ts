import type { Calidad } from './pantalla';

export interface Guardado { record: number; calidad: Calidad; efectos: boolean }
const CLAVE = 'speed-up';
const INICIAL: Guardado = { record: 0, calidad: 'baja', efectos: true };

/** Récord y opciones, guardados en el propio ordenador. */
export function cargar(): Guardado {
  let efectos = true;
  try {
    efectos = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const d: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    const o = (typeof d === 'object' && d ? d : {}) as Partial<Guardado>;
    return {
      record: typeof o.record === 'number' && Number.isFinite(o.record) ? Math.max(0, o.record) : 0,
      calidad: o.calidad === 'media' ? 'media' : 'baja',
      efectos: typeof o.efectos === 'boolean' ? o.efectos : efectos,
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
