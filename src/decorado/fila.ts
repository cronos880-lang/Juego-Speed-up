import * as THREE from 'three/webgpu';
import { ARRIMO, arrimar, UN_CARRIL } from '../datos/ajustes';
import { crearAzar } from '../nucleo/util';

/** Metros que se dibujan por detrás y por delante del coche. */
export const DETRAS = 40;
export const DELANTE = 560;
/** Los montes de los túneles, y el suelo de la montaña. Allí el aire es limpio y se verían aparecer de golpe: salen antes, tapados aún por el relieve. */
export const LEJOS_TUNELES = UN_CARRIL ? 780 : DELANTE;

/** `datos`: dos números propios de cada copia, para lo que no cabe en su posición. */
export type Colocar = (indice: number, m: THREE.Matrix4, azar: () => number, tinte: THREE.Color, datos: THREE.Vector2) => void;

/** Lo que no toca en un sitio se encoge hasta desaparecer. */
export const quitar = (m: THREE.Matrix4) => { m.makeScale(0, 0, 0); };

let creadas = 0;
/** Objetos repetidos a los lados, colocados siempre igual para cada posición de la carretera. */
export class Fila {
  readonly malla: THREE.InstancedMesh;
  private base = Number.NaN;
  private ancla = 0;
  /** Metros que aguanta un punto fijo. Cada fila tiene los suyos: si se renovaran todas a la vez, habría un tirón. */
  private readonly renovar = 1400 + ((creadas++ * 137) % 1600);
  private readonly m = new THREE.Matrix4();
  private readonly tinte = new THREE.Color();
  private readonly par = new THREE.Vector2();
  private readonly datos: THREE.InstancedBufferAttribute | null = null;
  /** Todas las copias del tramo, también las vacías. A la tarjeta gráfica solo se envían las que se ven. */
  private readonly matrices: Float32Array;
  private readonly colores: Float32Array;
  private readonly pares: Float32Array;
  private readonly copias: number;

  /** `tenir`: cada copia tiene su color. `datos`: cada copia lleva los dos números que pone `colocar`. */
  constructor(
    geometria: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], private readonly separacion: number,
    private readonly colocar: Colocar, alcance = DELANTE, private readonly opciones: { tenir?: boolean; datos?: boolean } = {},
  ) {
    const n = this.copias = Math.ceil((alcance + DETRAS) / separacion) + 1;
    this.matrices = new Float32Array(n * 16);
    this.colores = new Float32Array(opciones.tenir ? n * 3 : 0);
    this.pares = new Float32Array(opciones.datos ? n * 2 : 0);
    if (opciones.datos) {
      geometria = geometria.clone();
      this.datos = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
      geometria.setAttribute('datos', this.datos);
    }
    this.malla = new THREE.InstancedMesh(geometria, material as THREE.Material, n);
    if (opciones.tenir) for (let i = 0; i < n; i++) this.malla.setColorAt(i, this.tinte.set(1, 1, 1));
    this.malla.frustumCulled = false;
  }

  actualizar(s: number) {
    const base = Math.floor((s - DETRAS) / this.separacion);
    if (base !== this.base) {
      const n = this.copias;
      const pasos = base - this.base;
      // Al avanzar, las copias que siguen a la vista ya están colocadas: solo se calculan las que entran por el fondo.
      // Las posiciones se cuentan desde un punto fijo, que se renueva antes de que los números pierdan precisión.
      const sirven = pasos > 0 && pasos < n && (base - this.ancla) * this.separacion < this.renovar;
      if (sirven) {
        this.matrices.copyWithin(0, pasos * 16);
        this.colores.copyWithin(0, pasos * 3);
        this.pares.copyWithin(0, pasos * 2);
      } else {
        this.ancla = base;
      }
      this.base = base;
      for (let i = sirven ? n - pasos : 0; i < n; i++) {
        const indice = base + i;
        this.colocar(indice, this.m.identity(), crearAzar(indice * 7919 + 13), this.tinte.set(1, 1, 1), this.par.set(0, 0));
        if (ARRIMO) this.m.elements[12] = arrimar(this.m.elements[12]!);
        this.m.elements[14]! -= (indice - this.ancla) * this.separacion;
        this.m.toArray(this.matrices, i * 16);
        if (this.opciones.tenir) this.tinte.toArray(this.colores, i * 3);
        if (this.opciones.datos) this.par.toArray(this.pares, i * 2);
      }
      this.enviar();
    }
    this.malla.position.z = s - this.ancla * this.separacion;
    this.malla.visible = this.malla.count > 0;
  }

  /** Copia seguidas las que se ven: los huecos no le cuestan nada a la tarjeta gráfica. */
  private enviar() {
    const { matrices, colores, pares, malla, datos } = this;
    const destino = malla.instanceMatrix.array;
    const tinta = malla.instanceColor?.array;
    let k = 0;
    for (let i = 0; i < this.copias; i++) {
      if (!matrices[i * 16 + 5]) continue;
      for (let j = 0; j < 16; j++) destino[k * 16 + j] = matrices[i * 16 + j]!;
      if (tinta) for (let j = 0; j < 3; j++) tinta[k * 3 + j] = colores[i * 3 + j]!;
      if (datos) { datos.array[k * 2] = pares[i * 2]!; datos.array[k * 2 + 1] = pares[i * 2 + 1]!; }
      k++;
    }
    malla.count = k;
    if (!k) return;
    malla.instanceMatrix.needsUpdate = true;
    if (malla.instanceColor) malla.instanceColor.needsUpdate = true;
    if (datos) datos.needsUpdate = true;
  }
}

/** Algo que sabe añadir filas de decorado, con su calidad mínima y si dan sombra. `orden`: lo cercano se dibuja antes (número menor), para no pintar lo que luego queda tapado. */
export type Anadir = (fila: Fila, opciones?: { desde?: 'media' | 'alta'; sombra?: boolean; orden?: number }) => void;
