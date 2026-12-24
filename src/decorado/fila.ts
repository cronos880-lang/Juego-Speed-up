import * as THREE from 'three/webgpu';
import { crearAzar } from '../nucleo/util';

/** Metros que se dibujan por detrás y por delante del coche. */
export const DETRAS = 40;
export const DELANTE = 560;

/** `datos`: dos números propios de cada copia, para lo que no cabe en su posición. */
export type Colocar = (indice: number, m: THREE.Matrix4, azar: () => number, tinte: THREE.Color, datos: THREE.Vector2) => void;

/** Lo que no toca en un sitio se encoge hasta desaparecer. */
export const quitar = (m: THREE.Matrix4) => { m.makeScale(0, 0, 0); };

/** Objetos repetidos a los lados, colocados siempre igual para cada posición de la carretera. */
export class Fila {
  readonly malla: THREE.InstancedMesh;
  private base = Number.NaN;
  private ancla = 0;
  private readonly m = new THREE.Matrix4();
  private readonly tinte = new THREE.Color();
  private readonly par = new THREE.Vector2();
  private readonly datos: THREE.InstancedBufferAttribute | null = null;

  /** `tenir`: cada copia tiene su color. `datos`: cada copia lleva los dos números que pone `colocar`. */
  constructor(
    geometria: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], private readonly separacion: number,
    private readonly colocar: Colocar, alcance = DELANTE, private readonly opciones: { tenir?: boolean; datos?: boolean } = {},
  ) {
    const n = Math.ceil((alcance + DETRAS) / separacion) + 1;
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
      const n = this.malla.count;
      const pasos = base - this.base;
      // Al avanzar, las copias que siguen a la vista ya están colocadas: solo se calculan las que entran por el fondo.
      // Las posiciones se cuentan desde un punto fijo, que se renueva antes de que los números pierdan precisión.
      const sirven = pasos > 0 && pasos < n && (base - this.ancla) * this.separacion < 3000;
      if (sirven) {
        this.malla.instanceMatrix.array.copyWithin(0, pasos * 16);
        this.malla.instanceColor?.array.copyWithin(0, pasos * 3);
        this.datos?.array.copyWithin(0, pasos * 2);
      } else {
        this.ancla = base;
      }
      this.base = base;
      for (let i = sirven ? n - pasos : 0; i < n; i++) {
        const indice = base + i;
        this.colocar(indice, this.m.identity(), crearAzar(indice * 7919 + 13), this.tinte.set(1, 1, 1), this.par.set(0, 0));
        this.m.elements[14]! -= (indice - this.ancla) * this.separacion;
        this.malla.setMatrixAt(i, this.m);
        if (this.opciones.tenir) this.malla.setColorAt(i, this.tinte);
        this.datos?.setXY(i, this.par.x, this.par.y);
      }
      this.malla.instanceMatrix.needsUpdate = true;
      if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
      if (this.datos) this.datos.needsUpdate = true;
      // Si en este tramo no hay ninguno, la tarjeta gráfica se ahorra el trabajo.
      this.vacia = true;
      const a = this.malla.instanceMatrix.array;
      for (let i = 0; i < n && this.vacia; i++) this.vacia = !a[i * 16 + 5];
    }
    this.malla.position.z = s - this.ancla * this.separacion;
    this.malla.visible = !this.vacia;
  }

  private vacia = false;
}

/** Algo que sabe añadir filas de decorado, con su calidad mínima y si dan sombra. */
export type Anadir = (fila: Fila, opciones?: { desde?: 'media' | 'alta'; sombra?: boolean }) => void;
