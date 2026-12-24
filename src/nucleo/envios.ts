interface Rango { start: number; count: number }
interface Enlace { updateRanges: Rango[]; isUniformsGroup?: boolean }
interface Motor { updateBinding?: (e: Enlace) => void }

/**
 * Junta los envíos a la tarjeta gráfica. Three (0.188) manda por separado cada dato suelto de un objeto que no toque al
 * siguiente: eran unos cuatro por objeto, casi novecientos por imagen y todos a cargo del procesador. Va uno por objeto,
 * del primer dato cambiado al último: lo de en medio ya está al día y son pocos números.
 */
export function juntarEnvios(motor: Motor) {
  const enviar = motor.updateBinding;
  if (!enviar) return;
  motor.updateBinding = (e) => {
    if (e.isUniformsGroup && e.updateRanges.length > 1) {
      let [desde, hasta] = [Infinity, 0];
      for (const r of e.updateRanges) {
        desde = Math.min(desde, r.start);
        hasta = Math.max(hasta, r.start + r.count);
      }
      e.updateRanges.length = 1;
      e.updateRanges[0] = { start: desde, count: hasta - desde };
    }
    enviar.call(motor, e);
  };
}
