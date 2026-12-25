import * as THREE from 'three/webgpu';
import { enTunel, pesos } from '../ambiente/zonas';
import { ABETOS, BROTES, FRONDOSO, materialArboles, materialMatas, PIE, siluetaAbeto, siluetaBrote, siluetaFrondoso, siluetaMata } from './arboles';
import { type Anadir, type Colocar, Fila, quitar } from './fila';
import { claro, corros, viaducto } from './relieve';
import { ocupado } from './parcelas';
import { alturaTerreno } from './terreno';
import { hay as hayZona } from '../trazado/rutas';

/** Hasta dónde llegan las señales, detrás del quitamiedos. */
const SENALES = 13.7;
/** Copas de otoño y verdes, para que no haya dos árboles iguales seguidos. */
const OTONO = [0xe0903a, 0xd8a84a, 0xc87a3c, 0xa8a860, 0x98a870].map((c) => new THREE.Color(c).multiplyScalar(2.6));

/** Cuánto bosque hay en cada punto. En la alta montaña crece a corros. */
const arbolado = hayZona('pinar')
  ? (x: number, s: number) => { if (ocupado(x, s)) return 0; const p = pesos(s); return p.pinar ** 2 * (1 - 0.97 * claro(x, s)) + p.alta ** 2 * (0.03 + 0.85 * corros(x, s)) * (1 - viaducto(s)); }
  : (_: number, s: number) => pesos(s).bosque ** 2;

export interface Siembra {
  separacion: number; cerca: number; lejos: number;
  talla: readonly [number, number];
  /** Media anchura y altura de cada planta, y en qué hueco de la lámina empieza. */
  plantas: readonly (readonly [number, number])[]; celda?: number;
  /** Cambia el azar para que dos filas no coincidan. */
  sal: number;
  tenir: (azar: () => number, tinte: THREE.Color) => void;
  alcance?: number;
  /** Parte de la planta que queda bajo tierra. */
  hundir?: number;
  /** De 0 a 1: probabilidad de que haya planta en ese punto. Sin ella, todo el bosque. */
  hay?: (x: number, s: number) => number;
}

/** A pleno sol las mismas fotos se ven amarillas: en la montaña se tiñen de un verde más frío. */
const [ROJO, AZUL] = hayZona('pinar') ? [0.76, 1.05] : [1, 1];
export const verde = (azar: () => number, tinte: THREE.Color) => { const v = (0.75 + azar() * 0.5) * (ROJO < 1 ? 0.88 : 1); tinte.setRGB(v * (0.9 + azar() * 0.25) * ROJO, v, v * (0.8 + azar() * 0.25) * AZUL); };

export function siembra({ separacion, cerca, lejos, talla, plantas, celda = 0, sal, tenir, hundir = PIE, hay = arbolado }: Siembra): Colocar {
  return (i, m, azar, tinte, datos) => {
    for (let k = 0; k < sal; k++) azar();
    const s = (i + azar()) * separacion;
    const lado = azar() < 0.5 ? -1 : 1;
    const e = talla[0] + azar() * (talla[1] - talla[0]);
    const cual = Math.floor(azar() * plantas.length);
    const [medio, alto] = plantas[cual]!;
    // Las ramas bajas no pasan de la valla ni tapan las señales.
    const x = lado * Math.max(cerca + azar() ** 1.3 * (lejos - cerca), SENALES + medio * e * 0.9);
    const espejo = azar() < 0.5 ? -1 : 1;
    if (azar() >= hay(x, s) || enTunel(s, 14)) return quitar(m);
    m.makeScale(1, alto * e * (0.9 + azar() * 0.2), 1).setPosition(x, alturaTerreno(x, s) - hundir * e, i * separacion - s);
    datos.set(medio * e * espejo, celda + cual);
    tenir(azar, tinte);
  };
}

/** Bosque de montaña: abetos, brotes jóvenes, árboles de otoño, helechos y hierba, todos fotografiados. */
export function crearBosque(anadir: Anadir) {
  const { coniferas, frondoso } = materialArboles();
  const [alto, brote, hoja, mata] = [siluetaAbeto(), siluetaBrote(), siluetaFrondoso(), siluetaMata()];
  const fila = (g: THREE.BufferGeometry, material: THREE.Material, s: Siembra) => new Fila(g, material, s.separacion, siembra(s), s.alcance, { tenir: true, datos: true });
  const abetos = (separacion: number, cerca: number, lejos: number, sal: number) => fila(alto, coniferas, { separacion, cerca, lejos, sal, talla: [0.85, 1.3], plantas: ABETOS, tenir: verde });
  const brotes = (separacion: number, cerca: number, lejos: number, sal: number, talla: readonly [number, number] = [0.6, 1.25]) => fila(brote, coniferas, { separacion, cerca, lejos, sal, talla, plantas: BROTES, celda: 4, tenir: verde });

  anadir(abetos(3, 16.5, 28, 0), { sombra: true, orden: -3 });
  anadir(brotes(2.2, 15.5, 30, 3), { orden: -3 });
  // Arbolillos de la cuneta: cierran el hueco entre la hierba y las primeras copas.
  anadir(brotes(1.5, 14.6, 23, 23, [0.16, 0.42]), { orden: -3.5 });
  // En la montaña alta no hay más que coníferas.
  if (hayZona('bosque')) anadir(fila(hoja, frondoso, { separacion: 11, cerca: 15.5, lejos: 26, sal: 9, talla: [1.2, 2.1], plantas: [FRONDOSO], tenir: (azar, t) => { t.copy(OTONO[Math.floor(azar() * OTONO.length)]!); } }), { orden: -3 });
  anadir(abetos(1.7, 26, 62, 5), { orden: -2 });
  anadir(brotes(1.7, 24, 58, 11), { orden: -2 });
  // Al fondo asoman del manto de copas: ver `manto.ts`.
  anadir(brotes(1.1, 50, 120, 7, [1.4, 2.4]), { orden: -1 });
  anadir(brotes(0.5, 100, 215, 17, [1.8, 3.1]), { orden: 0 });

  const hierba = (separacion: number, cerca: number, lejos: number, sal: number, alcance: number) => fila(mata, materialMata, {
    separacion, cerca, lejos, sal, alcance, talla: [1.1, 2.3], hundir: 0.06, plantas: [[1, 1], [1, 1], [1, 1], [1, 1]], tenir: verde,
    // En la roca viva no agarran.
    ...(hayZona('pinar') ? { hay: (x: number, s: number) => (Math.abs(alturaTerreno(x + 0.5, s) - alturaTerreno(x - 0.5, s)) > 0.7 || ocupado(x, s) ? 0 : Math.max(arbolado(x, s), pesos(s).pinar * 0.4, pesos(s).alta * 0.3 * (1 - viaducto(s)))) } : {}),
  });
  const materialMata = materialMatas();
  anadir(hierba(0.5, 13.9, 17, 1, 240), { orden: -4 });
  anadir(hierba(0.8, 16, 30, 13, 200), { desde: 'media', orden: -4 });
}
