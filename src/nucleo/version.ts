declare const __VERSION__: string;
declare const __COMPILACION__: string;

export const VERSION = __VERSION__;

/** Dirección de la versión publicada, o null si ya es la actual o ya se ha intentado. */
export function direccionNueva(actual: string, publicada: unknown, direccion: string): string | null {
  if (typeof publicada !== 'string' || !publicada || publicada === actual) return null;
  const url = new URL(direccion);
  // Una sola vez por versión: si el servidor aún da la antigua, se juega con ella.
  if (url.searchParams.get('v') === publicada) return null;
  url.searchParams.set('v', publicada);
  return url.href;
}

/** El navegador puede guardar la página unos minutos: si hay otra más nueva, la abre. */
export async function actualizar(): Promise<boolean> {
  if (import.meta.env.DEV) return false;
  try {
    const r = await fetch('./version.json', { cache: 'no-store', signal: AbortSignal.timeout(2500) });
    if (!r.ok) return false;
    const d = await r.json() as { compilacion?: unknown } | null;
    const nueva = direccionNueva(__COMPILACION__, d?.compilacion, location.href);
    if (!nueva) return false;
    location.replace(nueva);
    return true;
  } catch {
    return false; // Sin conexión, o abierto como archivo suelto: se juega con lo que hay.
  }
}
