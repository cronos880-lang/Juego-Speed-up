import type { Calidad, Pantalla } from './pantalla';

/** Lo que la prueba necesita del juego. */
export interface Medible {
  pantalla: Pantalla;
  /** Coloca el coche en ese punto de la carretera y prepara la escena. */
  situar(s: number): void;
  calidad(c: Calidad): Promise<void>;
  sombras(si: boolean): void;
}

const SITIOS = [['Costa', 1000], ['Ciudad', 2640], ['Bosque', 4400]] as const;
/** Milisegundos de calentamiento y de medida en cada paisaje. */
const [CALENTAR, MEDIR] = [250, 700];
/** Imágenes que la tarjeta puede tener pendientes a la vez, como en el juego. */
const PENDIENTES = 2;
const VUELTAS = 2;

interface Medida { ms: number; cpu: number }

/** Las dos vueltas por separado: si se parecen, la medida es de fiar. */
export function resumir(m: readonly Medida[]): string {
  return `${m.map((x) => x.ms.toFixed(1)).join(' / ')} [${(m.reduce((t, x) => t + x.cpu, 0) / m.length).toFixed(1)}]`;
}

/**
 * Mide cuánto tarda de verdad cada imagen, sin el tope de 60 de la pantalla, en cada paisaje y quitando cosas una a una.
 * Se abre añadiendo `?medir` a la dirección. No envía nada: solo enseña una tabla.
 */
export async function medirRendimiento(j: Medible, avisar: (texto: string) => void): Promise<string> {
  const { pantalla } = j;
  const dispositivo = (pantalla.renderer.backend as unknown as { device?: GPUDevice }).device;
  const gl = (pantalla.renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl;
  // En WebGL, `finish` no espera de verdad en todos los navegadores; leer un punto, sí.
  const leido = new Uint8Array(4);
  const espera = async () => { if (dispositivo) await dispositivo.queue.onSubmittedWorkDone(); else gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, leido); };
  // Three dibuja el pase una vez por refresco de pantalla. Aquí se piden imágenes más deprisa: sin avisar de cada una,
  // unas repetirían la escena anterior y solo se mediría la composición (así fallaba la prueba hasta la 0.7).
  const renderer = pantalla.renderer as unknown as { updateFrame(): void };
  // Procesador y tarjeta trabajan a la vez, como al jugar. Esperar a que acabe cada imagen sumaba los dos tiempos y dejaba
  // descansar a la tarjeta, que baja de velocidad: así medía hasta la 0.8.0 y las filas no eran comparables.
  const sitio = async (s: number): Promise<Medida> => {
    const cola: Promise<void>[] = [];
    let n = 0;
    const tanda = async (duracion: number, minimo: number) => {
      const inicio = performance.now();
      let ordenes = 0;
      let hechas = 0;
      while (hechas < minimo || performance.now() - inicio < duracion) {
        const t = performance.now();
        renderer.updateFrame();
        j.situar(s + (n++ % 60) * 0.8);
        pantalla.dibujar(1 / 60, false, 50);
        ordenes += performance.now() - t;
        hechas++;
        cola.push(espera());
        if (cola.length >= PENDIENTES) await cola.shift();
      }
      await Promise.all(cola.splice(0));
      return { ms: (performance.now() - inicio) / hechas, cpu: ordenes / hechas };
    };
    await tanda(CALENTAR, 2);
    return tanda(MEDIR, 3);
  };
  // Cada fila cambia una sola cosa respecto a la calidad completa, para saber qué se lleva el tiempo.
  const con = (c: Calidad, cambios: Pantalla['variante'] = {}) => async () => {
    j.sombras(true);
    pantalla.variante = cambios;
    try { await j.calidad(c); } finally { pantalla.variante = {}; }
  };
  const casos: [string, () => Promise<void> | void][] = [
    ['Alta', con('alta')],
    ['Alta, mitad de resolución', async () => { await con('alta')(); pantalla.fijarEscala(0.5); }],
    ['Alta, sin sombras', async () => { await con('alta')(); j.sombras(false); }],
    ['Alta, sin efectos', con('alta', { resplandor: false, rayos: false, estela: 0, nitidez: 0 })],
    ['Alta, con suavizado ligero', con('alta', { muestras: 0, suavizar: true })],
    ['Media', con('media')],
    ['Baja', con('baja')],
    ['Ultra', con('ultra')],
    ['Ultra, sin penumbra', con('ultra', { oclusion: false })],
  ];
  // Dos vueltas, la segunda al revés: si el equipo se calienta o cambia de ritmo, no perjudica siempre a las mismas filas.
  const datos = casos.map(() => SITIOS.map((): Medida[] => []));
  const tamanos: string[] = [];
  for (let vuelta = 0; vuelta < VUELTAS; vuelta++) {
    for (let k = 0; k < casos.length; k++) {
      const c = vuelta % 2 ? casos.length - 1 - k : k;
      const [nombre, preparar] = casos[c]!;
      avisar(`Midiendo ${vuelta * casos.length + k + 1} de ${VUELTAS * casos.length}: ${nombre}…`);
      await new Promise((r) => setTimeout(r, 60));
      await preparar();
      tamanos[c] = pantalla.tamano;
      for (const [d, [, s]] of SITIOS.entries()) datos[c]![d]!.push(await sitio(s));
    }
  }
  const lineas = casos.map(([nombre], c) => `${nombre} (${tamanos[c]}): ${SITIOS.map(([donde], d) => `${donde} ${resumir(datos[c]![d]!)}`).join(' · ')}`);
  return [pantalla.grafica, 'Milisegundos por imagen en cada vuelta [parte del procesador]. Con 16,6 o menos hay 60 imágenes por segundo.', ...lineas].join('\n');
}
