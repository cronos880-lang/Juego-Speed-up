import * as THREE from 'three/webgpu';
import { attribute, floor, luminance, mix, mod, normalize, positionView, smoothstep, texture, uv, vec2, vec3, vec4 } from 'three/tsl';
import { foto } from '../nucleo/fotos';
import { cartel } from '../trazado/doblar';
import arbolesUrl from '../recursos/decorado/arboles.webp?url';
import arbolesRelieve from '../recursos/decorado/arboles-relieve.webp?url';
import matasUrl from '../recursos/decorado/matas.webp?url';
import matasRelieve from '../recursos/decorado/matas-relieve.webp?url';

/** Media anchura y altura, en metros, de cada árbol fotografiado. El orden es el de la lámina. */
export const ABETOS = [[3.54, 19.24], [3.54, 19.24], [3.14, 14.37], [3.56, 14.83]] as const;
export const BROTES = [[2.72, 9.14], [2.22, 8.08]] as const;
export const FRONDOSO = [2.91, 4.93] as const;
/** Las hojas dejan pasar parte de la luz del sol que tienen detrás. */
const LUZ = 2.1;
/** Las fotos incluyen un poco de suelo por debajo del pie. */
export const PIE = 0.3;

/**
 * Lámina recortada a la forma aproximada de la planta: cada punto vacío que no se dibuja es tiempo que gana
 * la tarjeta gráfica. `filas` da la altura y la media anchura, de 0 a 1.
 */
export function silueta(filas: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const [p, a, t, n, indices]: number[][] = [[], [], [], [], []];
  filas.forEach(([y, w], i) => {
    for (const l of [-1, 1]) {
      p!.push(0, y, 0); n!.push(0, 0, 1);
      a!.push(l * w);
      t!.push(0.5 + (l * w) / 2, y);
    }
    if (i) { const k = i * 2; indices!.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t!, 2));
  g.setAttribute('ancho', new THREE.Float32BufferAttribute(a!, 1));
  g.setIndex(indices!);
  return g;
}
export const siluetaAbeto = () => silueta([[0, 0.2], [0.2, 0.3], [0.3, 1], [0.66, 1], [1, 0.5]]);
export const siluetaBrote = () => silueta([[0, 0.16], [0.08, 0.95], [0.42, 1], [1, 0.3]]);
export const siluetaFrondoso = () => silueta([[0, 0.2], [0.3, 0.3], [0.46, 0.66], [0.9, 0.66], [1, 0.4]]);
export const siluetaMata = () => silueta([[0, 1], [1, 1]]);

/**
 * Planta fotografiada que gira hacia la cámara. La luz sale de su relieve, no de una lámina plana.
 * `nieve`: de 0 a 1, la que lleva encima. `espesa`: metros a los que el recorte del tronco se vuelve más generoso; sin ello, de lejos desaparecen los finos.
 */
export function materialPlanta(color: THREE.Texture, relieve: THREE.Texture, celdas: THREE.Vector2, recorta: number, lugar: (celda: THREE.Node<'float'>, p: THREE.Node<'vec2'>) => THREE.Node<'vec2'>, espesa = 0, nieve = 0): THREE.Material {
  const m = new THREE.MeshLambertNodeMaterial({ alphaTest: recorta, alphaToCoverage: true, side: THREE.DoubleSide });
  const donde = lugar(attribute<'vec2'>('datos', 'vec2').y.add(0.01), uv().clamp(0.012, 0.988)).div(vec2(celdas.x, celdas.y));
  const r = texture(relieve, donde);
  const hojas = texture(color, donde).rgb.mul(LUZ);
  // La nieve cuaja en lo que mira hacia arriba, y un poco más en la copa.
  const cuaja = smoothstep(0.47, 0.68, r.g.add(uv().y.mul(0.08))).mul(nieve);
  const pardas = mix(hojas, vec3(luminance(hojas)).mul(vec3(0.9, 1, 1.02)), 0.5);
  m.colorNode = vec4(nieve ? mix(pardas, vec3(0.92, 0.98, 1.06).mul(luminance(hojas).mul(0.5).add(0.72)), cuaja) : hojas, espesa ? r.b.mul(positionView.z.div(-espesa).min(1).mul(smoothstep(0.55, 0.72, uv().y).oneMinus()).add(1)).min(1) : r.b);
  // Un poco hacia arriba: las hojas dejan pasar la luz y a contraluz no se ven negras.
  const espejo = attribute<'vec2'>('datos', 'vec2').x.sign();
  m.normalNode = normalize(vec3(r.r.mul(2).sub(1).mul(espejo), r.g.mul(2).sub(1).add(0.95), 0.6));
  m.positionNode = cartel;
  m.userData.propio = true;
  return m;
}

/** Clases de planta de una lámina: cada una con el tamaño de su celda, sus columnas y dónde empieza, contando desde abajo. */
export const clasesDePlanta = (color: string, relieve: string) => {
  const [c, r] = [foto(color, { nitidez: 1 }), foto(relieve, { color: false, nitidez: 1 })];
  return (ancho: number, alto: number, columnas: number, x0: number, y0: number, recorta: number) => materialPlanta(
    c, r, new THREE.Vector2(ancho, alto), recorta, (n, p) => vec2(floor(mod(n, columnas)).add(x0).add(p.x), floor(n.div(columnas)).negate().add(y0).add(p.y)), 170,
  );
};

export function materialArboles(nieve = 0, espesa = 0): { coniferas: THREE.Material; frondoso: THREE.Material } {
  const [color, relieve] = [foto(arbolesUrl, { nitidez: 1 }), foto(arbolesRelieve, { color: false, nitidez: 1 })];
  return {
    coniferas: materialPlanta(color, relieve, new THREE.Vector2(4, 2), 0.36, (c, p) => vec2(floor(mod(c, 4)).add(p.x), floor(c.div(4)).oneMinus().add(p.y)), espesa, nieve),
    frondoso: materialPlanta(color, relieve, new THREE.Vector2(2, 2), 0.42, (_, p) => vec2(p.x.add(1), p.y)),
  };
}

/** Cuatro grupos distintos de hierba y helechos. */
export const materialMatas = () => materialPlanta(
  foto(matasUrl, { nitidez: 1 }), foto(matasRelieve, { color: false, nitidez: 1 }), new THREE.Vector2(2, 2), 0.4,
  (c, p) => vec2(floor(mod(c, 2)).add(p.x), floor(c.div(2)).oneMinus().add(p.y)),
);
