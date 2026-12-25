/** Las rutas del juego. Su recorrido y su paisaje están en `trazado/rutas.ts`. */
const NOMBRES = ['costa', 'desierto', 'urbe', 'sierra'] as const;
export type NombreRuta = (typeof NOMBRES)[number];
export const esRuta = (x: unknown): x is NombreRuta => NOMBRES.includes(x as NombreRuta);

/** Dónde guarda el navegador las opciones: ver `memoria.ts`. */
export const CLAVE = 'speed-up';

/**
 * La ruta se decide al abrir la página y no cambia hasta que se recarga. Así solo se cargan sus fotografías y sus
 * modelos: las de todas a la vez no cabrían en la memoria de una tarjeta modesta. De ella depende también el ancho de
 * la carretera, y por eso se elige antes que nada.
 */
function elegida(): NombreRuta {
  // Si el navegador no deja guardar, el menú la pone en la dirección.
  const pedida = new URLSearchParams(globalThis.location?.search).get('ruta');
  if (esRuta(pedida)) return pedida;
  try {
    const { ruta } = JSON.parse(localStorage.getItem(CLAVE) ?? '{}') as { ruta?: unknown };
    return esRuta(ruta) ? ruta : 'costa';
  } catch { return 'costa'; }
}
export const NOMBRE_RUTA = elegida();
