let mejor = Infinity;
let resto = 1;

/** Siempre el mismo trabajo: si tarda más, es que el procesador va más despacio o está ocupado con otra cosa. */
function vuelta(): number {
  const t = performance.now();
  let x = resto;
  for (let i = 0; i < 400_000; i++) x = (Math.imul(x, 48271) + i) | 0;
  resto = x || 1;
  return performance.now() - t;
}

/** Se toma la marca de lo que da de sí, en frío y sin prisas. */
export function marcarProcesador() { for (let i = 0; i < 12; i++) mejor = Math.min(mejor, vuelta()); }

/** Velocidad del procesador ahora mismo, de 0 a 1, respecto a la mejor que se le ha visto. */
export function velocidadProcesador(): number {
  const t = vuelta();
  mejor = Math.max(Math.min(mejor, t), 0.05);
  return mejor / Math.max(t, mejor);
}
