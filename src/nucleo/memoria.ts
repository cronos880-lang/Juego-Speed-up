import { esMotor, type NombreMotor } from '../audio/grabaciones';
import type { Modo } from '../carrera/partida';
import { esPerfil, type Perfil } from '../controles/perfil';
import { NIVELES, type NombreNivel } from '../datos/ajustes';
import { PILOTOS } from '../rivales/pilotos';
import { esCoche, type NombreCoche } from '../vehiculo/coches';
import type { Calidad } from './pantalla';

/** Rivales que se pueden elegir. */
export const RIVALES: readonly number[] = [1, 3, PILOTOS.length];

export interface Guardado { record: number; calidad: Calidad; efectos: boolean; /** A 30 imágenes por segundo: el ordenador se calienta la mitad. */ fresco: boolean; volumen: number; modo: Modo; coche: NombreCoche; /** Cuántos corren contra el jugador. */ rivales: number; motor: NombreMotor; nivel: NombreNivel; /** Mejor tiempo ganando una carrera, en segundos; 0 si no hay. */ mejorTiempo: number; /** Configuración de cada mando o volante, por su nombre. */ mandos: Record<string, Perfil>; version: 2 }
const CLAVE = 'speed-up';
const INICIAL: Guardado = { record: 0, calidad: 'media', efectos: true, fresco: false, volumen: 0.7, modo: 'carrera', coche: 'f458', rivales: PILOTOS.length, motor: 'deportivo', nivel: 'dificil', mejorTiempo: 0, mandos: {}, version: 2 };
const positivo = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : 0);

/** Récord y opciones, guardados en el propio ordenador. */
export function cargar(): Guardado {
  let efectos = true;
  try {
    efectos = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const d: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    const o = (typeof d === 'object' && d ? d : {}) as Partial<Guardado>;
    return {
      record: positivo(o.record),
      // La versión 1 guardaba «baja» sin que nadie la eligiera: no se tiene en cuenta.
      calidad: o.version === 2 && (o.calidad === 'baja' || o.calidad === 'alta' || o.calidad === 'ultra') ? o.calidad : 'media',
      efectos: typeof o.efectos === 'boolean' ? o.efectos : efectos,
      fresco: o.fresco === true,
      volumen: typeof o.volumen === 'number' && o.volumen >= 0 && o.volumen <= 1 ? o.volumen : INICIAL.volumen,
      modo: o.modo === 'tiempo' ? 'tiempo' : INICIAL.modo,
      coche: esCoche(o.coche) ? o.coche : INICIAL.coche,
      rivales: RIVALES.includes(o.rivales as number) ? o.rivales! : INICIAL.rivales,
      motor: esMotor(o.motor) ? o.motor : INICIAL.motor,
      nivel: typeof o.nivel === 'string' && Object.hasOwn(NIVELES, o.nivel) ? o.nivel : INICIAL.nivel,
      mejorTiempo: positivo(o.mejorTiempo),
      mandos: Object.fromEntries(Object.entries(o.mandos ?? {}).filter(([, p]) => esPerfil(p))),
      version: 2,
    };
  } catch {
    return { ...INICIAL, mandos: {}, efectos };
  }
}

export function guardar(d: Guardado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(d));
  } catch { /* Sin almacenamiento se puede jugar igual, pero no se recuerda el récord. */ }
}
