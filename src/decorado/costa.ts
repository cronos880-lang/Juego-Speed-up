import * as THREE from 'three/webgpu';
import { floor, mod, vec2 } from 'three/tsl';
import { enTunel, pesos } from '../ambiente/zonas';
import { foto } from '../nucleo/fotos';
import { crearRuido } from '../nucleo/util';
import { COSTA } from '../trazado/trazado';
import { materialPlanta, silueta } from './arboles';
import { type Anadir, type Colocar, Fila, quitar } from './fila';
import { alturaTerreno, borde } from './terreno';
import plantasUrl from '../recursos/decorado/plantas-costa.webp?url';
import plantasRelieve from '../recursos/decorado/plantas-costa-relieve.webp?url';
import rocaUrl from '../recursos/decorado/roca-costa.webp?url';

/** Hasta dónde llegan las señales, detrás del quitamiedos. */
const SENALES = 13.7;
/** Media anchura y altura, en metros, de cada palmera de la lámina: dos de abanico, una canaria y una cocotera. */
const PALMERAS = [[2.72, 16.24], [2.72, 13.68], [3.77, 9.26], [4.5, 12.45]] as const;

const ruido = crearRuido(63);
/** Dónde se juntan las plantas: valores altos y bajos que cambian despacio a lo largo de la carretera. */
const rodal = (s: number, metros: number, sal: number) => {
  const n = Math.round(COSTA.largo / metros);
  return ruido.fractal((s / COSTA.largo) * n + sal * 37 * n, sal * 3.7, 2, n);
};

const giro = new THREE.Matrix4();

/** Palmeras, matorral, hierba alta y rocas. Las plantas son fotografías recortadas que miran a la cámara. */
export function crearCosta(anadir: Anadir) {
  const [color, relieve] = [foto(plantasUrl, { nitidez: 1 }), foto(plantasRelieve, { color: false, nitidez: 1 })];
  /** Cada clase de planta ocupa una parte de la lámina: tamaño de su celda, columnas, y dónde empieza contando desde abajo. */
  const material = (ancho: number, alto: number, columnas: number, x0: number, y0: number, recorta: number) => materialPlanta(
    color, relieve, new THREE.Vector2(ancho, alto), recorta, (n, p) => vec2(floor(mod(n, columnas)).add(x0).add(p.x), floor(n.div(columnas)).negate().add(y0).add(p.y)), 170,
  );
  const palmera = material(4, 2, 4, 0, 1, 0.4);
  const monte = material(2, 4, 1, 0, 1, 0.4);
  const mata = material(4, 8, 2, 2, 3, 0.42);

  /** Solo dan sombra las del lado del mar, que cae en la carretera: la de las otras se cortaría en la ladera. */
  const palmeras = (delMar: boolean): Colocar => (i, m, azar, tinte, datos) => {
    const s = (i + azar()) * 5;
    const grupo = rodal(s, 95, 1);
    const izquierda = azar() < 0.42;
    const ancho = borde(s);
    // En cada grupo manda una clase de palmera.
    const clase = Math.floor(rodal(s, 210, 5) * 97) % 3;
    const cual = clase === 0 ? (azar() < 0.8 ? 2 : 0) : clase === 1 ? (azar() < 0.75 ? 3 : 1) : azar() < 0.55 ? 0 : 1;
    const [medio, alto] = PALMERAS[cual]!;
    const e = 0.72 + azar() * 0.5;
    const lejos = azar() ** 1.6;
    const x = izquierda ? -Math.max(14.4 + lejos * Math.max(0, ancho - 1.5), 14.4) : 15.6 + lejos * 21;
    if (azar() > (grupo - 0.4) * 4.2 || azar() >= pesos(s).costa ** 2 || enTunel(s, 16) || (x < 0) !== delMar) return quitar(m);
    m.makeScale(1, alto * e, 1).setPosition(x, alturaTerreno(x, s) - 0.3 * e, i * 5 - s);
    datos.set(medio * e * (azar() < 0.5 ? -1 : 1), cual);
    const v = 0.85 + azar() * 0.4;
    tinte.setRGB(v * 1.08, v, v * 0.85);
  };
  const copa = silueta([[0, 0.17], [0.24, 0.17], [0.36, 0.95], [0.86, 1], [1, 0.62]]);
  for (const delMar of [true, false]) anadir(new Fila(copa, palmera, 5, palmeras(delMar), undefined, { tenir: true, datos: true }), { sombra: delMar, orden: -3 });

  const matorral = (separacion: number, cerca: number, lejos: number, sal: number, talla: readonly [number, number], densidad: number, alcance?: number) => {
    const colocar: Colocar = (i, m, azar, tinte, datos) => {
      for (let k = 0; k < sal; k++) azar();
      const s = (i + azar()) * separacion;
      const izquierda = cerca < 20 && azar() < 0.3;
      const e = (talla[0] + azar() * (talla[1] - talla[0])) * (izquierda ? 0.6 : 1);
      const ancho = borde(s);
      const x = izquierda ? -(SENALES + 2.6 * e + azar() * Math.max(0, ancho - 2.6 * e)) : Math.max(cerca + azar() ** 1.25 * (lejos - cerca), SENALES + 2.7 * e);
      if ((izquierda && ancho < 3) || azar() > (rodal(s + x * 1.7, 46, sal + 2) - densidad) * 5 || azar() >= pesos(s).costa || enTunel(s, 8)) return quitar(m);
      m.makeScale(1, 3 * e * (0.85 + azar() * 0.35), 1).setPosition(x, Math.min(alturaTerreno(x, s), alturaTerreno(x - Math.sign(x) * 1.3 * e, s)) - 0.2 * e, i * separacion - s);
      datos.set(3 * e * (azar() < 0.5 ? -1 : 1), azar() < 0.5 ? 0 : 1);
      const v = 0.8 + azar() * 0.45;
      tinte.setRGB(v * (1 + azar() * 0.25), v, v * 0.8);
    };
    return new Fila(silueta([[0, 1], [0.45, 1], [0.85, 0.72], [1, 0.45]]), monte, separacion, colocar, alcance, { tenir: true, datos: true });
  };
  anadir(matorral(2.4, 16, 46, 1, [0.35, 0.95], 0.4), { orden: -3 });
  anadir(matorral(1.3, 40, 105, 7, [0.6, 1.2], 0.4), { orden: -2 });
  anadir(matorral(1.7, 90, 140, 11, [0.8, 1.6], 0.38), { desde: 'media', orden: -1 });

  const hierba = (separacion: number, cerca: number, lejos: number, sal: number, alcance: number) => new Fila(silueta([[0, 0.96], [0.5, 0.96], [1, 0.6]]), mata, separacion, (i, m, azar, tinte, datos) => {
    for (let k = 0; k < sal; k++) azar();
    const s = (i + azar()) * separacion;
    const izquierda = azar() < (sal > 1 ? 0.25 : 0.45);
    const ancho = borde(s);
    const e = 0.85 + azar() * 0.8;
    const x = izquierda ? -(14 + azar() * (sal > 1 ? Math.max(0.6, ancho) : 0.8)) : cerca + azar() ** 1.2 * (lejos - cerca);
    // Claros de tierra entre las matas.
    if (azar() > 0.5 + (rodal(s + x * 2.3, 21, 9) - 0.34) * 5 || azar() >= pesos(s).costa || enTunel(s, 2)) return quitar(m);
    m.makeScale(1, e * (0.8 + azar() * 0.35), 1).setPosition(x, alturaTerreno(x, s) - 0.05, i * separacion - s);
    datos.set(e * (azar() < 0.5 ? -1 : 1), Math.floor(azar() * 8));
    const v = 0.85 + azar() * 0.45;
    tinte.setRGB(v * 1.12, v, v * 0.82);
  }, alcance, { tenir: true, datos: true });
  anadir(hierba(0.4, 14.1, 17, 1, 240), { orden: -4 });
  anadir(hierba(0.32, 16.5, 36, 13, 210), { desde: 'media', orden: -4 });

  const piedra = new THREE.MeshLambertMaterial({ map: foto(rocaUrl, { repetir: true }), color: new THREE.Color(1.9, 1.75, 1.55) });
  anadir(new Fila(crearRoca(), piedra, 6, (i, m, azar) => {
    const s = (i + azar()) * 6;
    const izquierda = azar() < 0.4;
    const ancho = borde(s);
    const e = 0.2 + azar() ** 3 * 1.7;
    const x = izquierda ? -(14.2 + e + azar() * ancho * 1.25) : 14.6 + e + azar() ** 1.8 * 55;
    if (Math.max(pesos(s).costa, pesos(s).bosque) < 1 || enTunel(s, 10)) return quitar(m);
    m.makeScale(e * (0.8 + azar() * 0.7), e, e).premultiply(giro.makeRotationY(azar() * 6.28)).setPosition(x, alturaTerreno(x, s) - e * 0.1, i * 6 - s);
  }, 380), { desde: 'media', sombra: true });
}

/** Peñasco de cantos vivos. */
function crearRoca(): THREE.BufferGeometry {
  const ruidoRoca = crearRuido(88);
  const g = new THREE.IcosahedronGeometry(1, 3);
  const [q, t] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < q.count; i++) {
    const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)];
    // Escalones, como capas de piedra partida.
    const capa = Math.round(y * 3 + ruidoRoca.punto(x * 1.5 + 9, z * 1.5 + 9) * 1.6) / 3;
    const e = 0.6 + ruidoRoca.fractal(x * 1.4 + 9, capa * 2 + z * 1.2 + 9, 3) * 0.85;
    q.setXYZ(i, x * e, y * (0.55 + e * 0.25), z * e);
    t.setXY(i, x * 0.35 + z * 0.35, y * 0.4);
  }
  g.computeVertexNormals();
  return g;
}
