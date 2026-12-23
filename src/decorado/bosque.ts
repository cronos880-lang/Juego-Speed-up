import * as THREE from 'three/webgpu';
import { enTunel, pesos } from '../ambiente/zonas';
import { abetoLejano, copaAbeto, copaHoja, racimoHojas, ramaAbeto, siluetaAbeto, tronco } from './arboles';
import { type Anadir, Fila, quitar } from './fila';
import { alturaTerreno } from './terreno';

/** Hasta dónde llegan las señales, detrás del quitamiedos. */
const SENALES = 13.7;
const giro = new THREE.Matrix4();
/** Copas de otoño y verdes, para que no haya dos árboles iguales seguidos. */
const OTONO = [0xffb347, 0xe8c25a, 0xd9803a, 0xb9b45a, 0x93a352].map((c) => new THREE.Color(c));

/** Coloca un árbol a uno u otro lado, sobre el terreno. Devuelve si le toca estar ahí. */
function plantar(
  m: THREE.Matrix4, azar: () => number, s0: number, hueco: number, cerca: number, lejos: number, talla: readonly [number, number], radio: number,
): boolean {
  const s = s0 + azar() * hueco;
  const lado = azar() < 0.5 ? -1 : 1;
  const e = talla[0] + azar() * (talla[1] - talla[0]);
  // Las ramas bajas no pasan de la valla ni tapan las señales.
  const x = lado * Math.max(cerca + azar() ** 1.35 * (lejos - cerca), SENALES + radio * e);
  const vuelta = azar() * 6.28;
  if (azar() >= pesos(s).bosque || enTunel(s, 14)) { quitar(m); return false; }
  m.makeScale(e, e * (0.88 + azar() * 0.3), e).premultiply(giro.makeRotationY(vuelta)).setPosition(x, alturaTerreno(x, s) - 0.15, s0 - s);
  return true;
}

/** Bosque de montaña: abetos cerrados, manchas de árboles de otoño y monte bajo. */
export function crearBosque(anadir: Anadir) {
  const corteza = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const verde = (azar: () => number, tinte: THREE.Color) => { const v = 0.8 + azar() * 0.5; tinte.setRGB(v * (0.92 + azar() * 0.2), v, v * (0.85 + azar() * 0.2)); };

  // Primera línea: ramas de verdad, con sombra sobre la carretera.
  const [rama, copa, pie] = [ramaAbeto(), copaAbeto(), tronco(12, 0.27, 0x6b5140, 0x3c2c22)];
  const filaAbetos = (separacion: number, cerca: number, lejos: number, sal: number, opciones: Parameters<Anadir>[1], alcance: number) => {
    const colocar = (i: number, m: THREE.Matrix4, azar: () => number, tinte: THREE.Color) => {
      for (let k = 0; k < sal; k++) azar();
      if (plantar(m, azar, i * separacion, separacion, cerca, lejos, [0.95, 1.6], 4)) verde(azar, tinte);
    };
    anadir(new Fila(copa, rama, separacion, colocar, alcance, { tenir: true }), opciones);
    anadir(new Fila(pie, corteza, separacion, colocar, alcance, {}), opciones);
  };
  // Llegan hasta donde la niebla ya los tapa: si no, aparecerían de golpe.
  filaAbetos(4.6, 16.5, 27, 0, { sombra: true }, 420);
  filaAbetos(6, 24, 44, 5, { desde: 'media' }, 420);

  // Hayas y arces de otoño salpicados cerca de la carretera.
  const hojas = racimoHojas();
  const [copaOtono, pieOtono] = [copaHoja(41), tronco(6.4, 0.2, 0xa89a88, 0x5b5046)];
  const otono = (i: number, m: THREE.Matrix4, azar: () => number, tinte: THREE.Color) => {
    for (let k = 0; k < 9; k++) azar();
    if (plantar(m, azar, i * 11, 11, 15.8, 30, [0.8, 1.45], 1.2)) tinte.copy(OTONO[Math.floor(azar() * OTONO.length)]!);
  };
  anadir(new Fila(copaOtono, hojas, 11, otono, 420, { tenir: true }), { sombra: true });
  anadir(new Fila(pieOtono, corteza, 11, otono, 420), { sombra: true });

  // Fondo: láminas cruzadas, muchas y muy baratas. Empiezan donde acaban las otras.
  const [silueta, lejano] = [siluetaAbeto(), abetoLejano()];
  const fondo = (separacion: number, cerca: number, lejos: number, sal: number) => new Fila(lejano, silueta, separacion, (i, m, azar, tinte) => {
    for (let k = 0; k < sal; k++) azar();
    if (plantar(m, azar, i * separacion, separacion, cerca, lejos, [1, 1.9], 3.6)) verde(azar, tinte);
  }, undefined, { tenir: true });
  anadir(fondo(1.7, 27, 78, 2));
  anadir(fondo(2.6, 60, 165, 7));
}
