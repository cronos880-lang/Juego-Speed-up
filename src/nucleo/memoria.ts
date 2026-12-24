import { esMotor, type NombreMotor } from '../audio/grabaciones';
import type { Modo } from '../carrera/partida';
import { esPerfil, type Perfil } from '../controles/perfil';
import { NIVELES, type NombreNivel } from '../datos/ajustes';
import { PILOTOS } from '../rivales/pilotos';
import { CLAVE, NOMBRE_RUTA, type NombreRuta, RUTAS } from '../trazado/rutas';
import { esCoche, type NombreCoche } from '../vehiculo/coches';
import type { Calidad } from './pantalla';

/** Rivales que se pueden elegir. */
export const RIVALES: readonly number[] = [1, 3, PILOTOS.length];

/** `record`: metros contra el tiempo. `mejorTiempo`: segundos de la mejor victoria; 0 si no hay. */
export interface Marca { record: number; mejorTiempo: number }
export interface Guardado { ruta: NombreRuta; /** Las de cada ruta, por separado. */ marcas: Record<NombreRuta, Marca>; calidad: Calidad; efectos: boolean; /** A 30 imágenes por segundo: el ordenador se calienta la mitad. */ fresco: boolean; volumen: number; modo: Modo; coche: NombreCoche; /** Cuántos corren contra el jugador. */ rivales: number; motor: NombreMotor; nivel: NombreNivel; /** Configuración de cada mando o volante, por su nombre. */ mandos: Record<string, Perfil>; version: 2 }
const INICIAL: Omit<Guardado, 'marcas'> = { ruta: NOMBRE_RUTA, calidad: 'media', efectos: true, fresco: false, volumen: 0.7, modo: 'carrera', coche: 'f458', rivales: PILOTOS.length, motor: 'deportivo', nivel: 'dificil', mandos: {}, version: 2 };
const positivo = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : 0);

/** Hasta la 0.9 solo había una ruta y sus marcas iban sueltas: pasan a ser las de la costa. */
function leerMarcas(o: Partial<Guardado & Marca>): Guardado['marcas'] {
  return Object.fromEntries(Object.keys(RUTAS).map((r) => {
    const m = o.marcas?.[r as NombreRuta] ?? (r === 'costa' ? o : undefined);
    return [r, { record: positivo(m?.record), mejorTiempo: positivo(m?.mejorTiempo) }];
  })) as Guardado['marcas'];
}

/** Récord y opciones, guardados en el propio ordenador. */
export function cargar(): Guardado {
  let efectos = true;
  try {
    efectos = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const d: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    const o = (typeof d === 'object' && d ? d : {}) as Partial<Guardado & Marca>;
    return {
      ruta: NOMBRE_RUTA,
      marcas: leerMarcas(o),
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
      mandos: Object.fromEntries(Object.entries(o.mandos ?? {}).filter(([, p]) => esPerfil(p))),
      version: 2,
    };
  } catch {
    return { ...INICIAL, marcas: leerMarcas({}), mandos: {}, efectos };
  }
}

/** Dice si se ha podido guardar. */
export function guardar(d: Guardado): boolean {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(d));
    return true;
  } catch { return false; /* Sin almacenamiento se puede jugar igual, pero no se recuerda el récord. */ }
}
