import { enTunel, pesos } from '../ambiente/zonas';
import { crearAzar, modulo } from '../nucleo/util';
import { VIA } from '../trazado/rutas';
import { claro } from './relieve';
import { alturaTerreno } from './terreno';

/** Dónde hay casas en la montaña: metro de la vuelta, metros al eje (como si la carretera fuera ancha), giro y tamaño. */
export const CASAS: readonly (readonly [s: number, x: number, giro: number, talla: number])[] = [
  [7520, 24, 0.15, 1], [7550, -25, -0.2, 0.95], [7580, 34, -0.1, 1.05], [7640, 23, -0.05, 0.9], [30, -30, 0.1, 1], [70, 25, 0.2, 1], [110, -24, 0.05, 0.9],
  [5960, -26, 0.1, 1], [6030, 26, -0.15, 1], [6060, -27, 0, 0.95], [6110, 30, 0.2, 1.05],
  [1990, 34, 0.3, 0.9], [2420, 25, 0, 1], [2850, 37, -0.2, 1], [3340, 23, 0.2, 1],
];
/** El umbral, sobre el punto más bajo de la planta: metida en la ladera por detrás, sin que por delante asome un zócalo enorme. */
export const umbral = (s: number, x: number) => Math.min(...[-4, 4].flatMap((dx) => [-4, 4].map((ds) => alturaTerreno(x + dx, s + ds)))) + 0.7;

/** Una pila de leña posible cada tantos metros, junto a la carretera. */
export const PASO_LENA = 120;
export const metroLena = (i: number) => i * PASO_LENA + 40;
/** Lado y distancia al eje de la pila, en el lado que baja; nulo si ahí no hay. En los prados estorbaría a las cercas. */
export function lena(i: number): number | null {
  const s = metroLena(i);
  if (crearAzar(i * 7919 + 13)() > 0.55 || pesos(s).pinar < 1 || enTunel(s, 25) || claro(16.2, s) > 0 || claro(-16.2, s) > 0) return null;
  return Math.abs(alturaTerreno(18, s)) < Math.abs(alturaTerreno(-18, s)) ? 16.2 : -16.2;
}

/** Sitio de una pila de leña o de una casa: ahí no puede nacer un árbol. */
export function ocupado(x: number, s: number): boolean {
  const i = Math.round((s - 40) / PASO_LENA);
  if (Math.abs(s - metroLena(i)) < 4 && Math.abs(Math.abs(x) - 16.2) < 2.8 && Math.abs((lena(i) ?? 99) - x) < 2.8) return true;
  if (Math.abs(x) < 17 || Math.abs(x) > 45) return false;
  const m = modulo(s, VIA.largo);
  return CASAS.some(([c, cx]) => Math.abs(m - c) < 7 && Math.abs(x - cx) < 7);
}
