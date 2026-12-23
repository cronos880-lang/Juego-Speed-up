import * as THREE from 'three/webgpu';
import { crearAzar } from '../nucleo/util';

/** Metros que se dibujan por detrás y por delante del coche. */
export const DETRAS = 40;
export const DELANTE = 560;

export type Colocar = (indice: number, m: THREE.Matrix4, azar: () => number, tinte: THREE.Color) => void;

/** Lo que no toca en un sitio se encoge hasta desaparecer. */
export const quitar = (m: THREE.Matrix4) => { m.makeScale(0, 0, 0); };

/** Objetos repetidos a los lados, colocados siempre igual para cada posición de la carretera. */
export class Fila {
  readonly malla: THREE.InstancedMesh;
  private base = Number.NaN;
  private readonly m = new THREE.Matrix4();
  private readonly tinte = new THREE.Color();
  private readonly semillas: THREE.InstancedBufferAttribute | null = null;

  /** `tenir`: cada copia tiene su color. `sembrar`: cada copia lleva un número propio, para que sus ventanas sean distintas. */
  constructor(
    geometria: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], private readonly separacion: number,
    private readonly colocar: Colocar, alcance = DELANTE, private readonly opciones: { tenir?: boolean; sembrar?: boolean } = {},
  ) {
    const n = Math.ceil((alcance + DETRAS) / separacion) + 1;
    if (opciones.sembrar) {
      geometria = geometria.clone();
      this.semillas = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
      geometria.setAttribute('semilla', this.semillas);
    }
    this.malla = new THREE.InstancedMesh(geometria, material as THREE.Material, n);
    if (opciones.tenir) for (let i = 0; i < n; i++) this.malla.setColorAt(i, this.tinte.set(1, 1, 1));
    this.malla.frustumCulled = false;
  }

  actualizar(s: number) {
    const base = Math.floor((s - DETRAS) / this.separacion);
    if (base !== this.base) {
      this.base = base;
      let alguno = false;
      for (let i = 0; i < this.malla.count; i++) {
        const indice = base + i;
        this.colocar(indice, this.m.identity(), crearAzar(indice * 7919 + 13), this.tinte.set(1, 1, 1));
        if (this.m.elements[0] || this.m.elements[2]) alguno = true;
        this.m.elements[14]! -= i * this.separacion;
        this.malla.setMatrixAt(i, this.m);
        if (this.opciones.tenir) this.malla.setColorAt(i, this.tinte);
        this.semillas?.setX(i, ((indice % 911) + 911) % 911);
      }
      this.malla.instanceMatrix.needsUpdate = true;
      if (this.malla.instanceColor) this.malla.instanceColor.needsUpdate = true;
      if (this.semillas) this.semillas.needsUpdate = true;
      // Si en este tramo no hay ninguno, la tarjeta gráfica se ahorra el trabajo.
      this.vacia = !alguno;
    }
    this.malla.position.z = s - base * this.separacion;
    this.malla.visible = !this.vacia;
  }

  private vacia = false;
}

/** Algo que sabe añadir filas de decorado, con su calidad mínima y si dan sombra. */
export type Anadir = (fila: Fila, opciones?: { desde?: 'media' | 'alta'; sombra?: boolean }) => void;
