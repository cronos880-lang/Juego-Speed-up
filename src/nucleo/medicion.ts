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
const CUADROS = 24;

/**
 * Mide cuánto tarda de verdad cada imagen, sin el tope de 60 de la pantalla, en cada paisaje y quitando cosas una a una.
 * Se abre añadiendo `?medir` a la dirección. No envía nada: solo enseña una tabla.
 */
export async function medirRendimiento(j: Medible, avisar: (texto: string) => void): Promise<string> {
  const { pantalla } = j;
  const dispositivo = (pantalla.renderer.backend as unknown as { device?: GPUDevice }).device;
  const gl = (pantalla.renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl;
  const espera = async () => { if (dispositivo) await dispositivo.queue.onSubmittedWorkDone(); else gl?.finish(); };
  const sitio = async (s: number) => {
    const tiempos: number[] = [];
    let ordenes = 0;
    const inicio = performance.now();
    // En un equipo muy lento bastan unas pocas imágenes.
    for (let i = -2; i < CUADROS && !(tiempos.length >= 3 && performance.now() - inicio > 2500); i++) {
      const t = performance.now();
      j.situar(s + i * 0.8);
      pantalla.dibujar(1 / 60, false, 50);
      const c = performance.now();
      await espera();
      if (i >= 0) { tiempos.push(performance.now() - t); ordenes += c - t; }
    }
    tiempos.sort((a, b) => a - b);
    return `${tiempos[tiempos.length >> 1]!.toFixed(1)} (${(ordenes / tiempos.length).toFixed(1)})`;
  };
  const casos: [string, () => Promise<void> | void][] = [
    ['Alta', () => j.calidad('alta')],
    ['Alta, mitad de resolución', () => pantalla.fijarEscala(0.5)],
    ['Alta, sin sombras', () => { pantalla.fijarEscala(1); j.sombras(false); }],
    ['Alta, sin efectos', () => { j.sombras(true); pantalla.sinEfectos = true; }],
    ['Media', () => { pantalla.sinEfectos = false; return j.calidad('media'); }],
    ['Baja', () => j.calidad('baja')],
  ];
  const lineas: string[] = [];
  for (const [nombre, preparar] of casos) {
    avisar(`Midiendo: ${nombre}…`);
    await new Promise((r) => setTimeout(r, 60));
    await preparar();
    const partes: string[] = [];
    for (const [donde, s] of SITIOS) partes.push(`${donde} ${await sitio(s)}`);
    lineas.push(`${nombre}: ${partes.join(' · ')}`);
  }
  return [`${pantalla.grafica} · ${pantalla.tamano}`, 'Milisegundos por imagen (parte del procesador). Con 16,6 o menos hay 60 imágenes por segundo.', ...lineas].join('\n');
}
