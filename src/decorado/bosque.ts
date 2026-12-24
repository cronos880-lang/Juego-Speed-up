import * as THREE from 'three/webgpu';
import { enTunel, pesos } from '../ambiente/zonas';
import { ABETOS, BROTES, FRONDOSO, materialArboles, materialMatas, PIE, siluetaAbeto, siluetaBrote, siluetaFrondoso, siluetaMata } from './arboles';
import { type Anadir, type Colocar, Fila, quitar } from './fila';
import { alturaTerreno } from './terreno';

/** Hasta dónde llegan las señales, detrás del quitamiedos. */
const SENALES = 13.7;
/** Copas de otoño y verdes, para que no haya dos árboles iguales seguidos. */
const OTONO = [0xffb03c, 0xf2c64a, 0xe08a3c, 0xc9d070, 0xb8e08a].map((c) => new THREE.Color(c).multiplyScalar(2.5));

interface Siembra {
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
}

const verde = (azar: () => number, tinte: THREE.Color) => { const v = 0.75 + azar() * 0.5; tinte.setRGB(v * (0.9 + azar() * 0.25), v, v * (0.8 + azar() * 0.25)); };

function siembra({ separacion, cerca, lejos, talla, plantas, celda = 0, sal, tenir, hundir = PIE }: Siembra): Colocar {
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
    if (azar() >= pesos(s).bosque || enTunel(s, 14)) return quitar(m);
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
  anadir(brotes(2.6, 15.5, 30, 3), { sombra: true, orden: -3 });
  anadir(fila(hoja, frondoso, { separacion: 11, cerca: 15.5, lejos: 26, sal: 9, talla: [1.2, 2.1], plantas: [FRONDOSO], tenir: (azar, t) => { t.copy(OTONO[Math.floor(azar() * OTONO.length)]!); } }), { sombra: true, orden: -3 });
  anadir(abetos(1.25, 26, 62, 5), { orden: -2 });
  anadir(brotes(1.5, 24, 64, 11), { orden: -2 });
  // Al fondo, los de ramas hasta el suelo: de lejos los troncos desnudos se pierden y las copas parecerían flotar.
  anadir(brotes(0.75, 50, 120, 7, [1.4, 2.3]), { orden: -1 });
  anadir(brotes(0.6, 100, 215, 17, [1.7, 2.9]), { orden: 0 });

  const hierba = (separacion: number, cerca: number, lejos: number, sal: number, alcance: number) => fila(mata, materialMata, {
    separacion, cerca, lejos, sal, alcance, talla: [1.1, 2], hundir: 0.06, plantas: [[1, 1], [1, 1], [1, 1], [1, 1]], tenir: verde,
  });
  const materialMata = materialMatas();
  anadir(hierba(0.55, 14.2, 16.6, 1, 240), { orden: -4 });
  anadir(hierba(0.8, 16, 34, 13, 240), { desde: 'media', orden: -4 });
}
