import * as THREE from 'three/webgpu';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Une piezas en una sola malla: menos órdenes de dibujo para la tarjeta gráfica. */
export function unir(piezas: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const iguales = piezas.map((g) => {
    const h = g.index ? g.toNonIndexed() : g;
    h.deleteAttribute('uv');
    h.deleteAttribute('uv1');
    if (!h.getAttribute('normal')) h.computeVertexNormals();
    return h;
  });
  const total = mergeGeometries(iguales);
  if (!total) throw new Error('No se pudieron unir las piezas');
  return total;
}

/** Pinta toda la pieza de un color, guardado en sus vértices. */
export function pintar(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, fuerza = 1): THREE.BufferGeometry {
  const c = new THREE.Color(color).multiplyScalar(fuerza);
  const n = g.getAttribute('position').count;
  const datos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) datos.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(datos, 3));
  return g;
}

export function caja(w: number, h: number, l: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, l).translate(x, y, z);
}

/** Sección de la carrocería: posición z, media anchura, y bajo, hombro y alto. */
export interface Seccion { z: number; w: number; bajo: number; hombro: number; alto: number; techo?: number }

/** Carrocería a partir de secciones transversales, de delante (z negativa) a atrás. */
export function carroceria(secciones: Seccion[], arista = 0.55): THREE.BufferGeometry {
  const perfil = (s: Seccion): [number, number][] => {
    const t = s.techo ?? 0.8;
    const mitad: [number, number][] = [
      [s.w * 0.86, s.bajo], [s.w, s.bajo + (s.hombro - s.bajo) * 0.3], [s.w, s.hombro],
      [s.w * (0.5 + t / 2), s.hombro + (s.alto - s.hombro) * 0.72], [s.w * t * 0.82, s.alto],
    ];
    return [...mitad, ...mitad.map(([x, y]) => [-x, y] as [number, number]).reverse()];
  };
  const anillos = secciones.map(perfil);
  const p: number[] = [];
  const n = anillos[0]!.length;
  const punto = (i: number, j: number) => p.push(anillos[i]![j % n]![0], anillos[i]![j % n]![1], secciones[i]!.z);
  for (let i = 0; i < secciones.length - 1; i++) {
    for (let j = 0; j < n; j++) {
      punto(i, j); punto(i, j + 1); punto(i + 1, j);
      punto(i, j + 1); punto(i + 1, j + 1); punto(i + 1, j);
    }
  }
  const tapa = (i: number, delantera: boolean) => {
    for (let j = 1; j < n - 1; j++) {
      if (delantera) { punto(i, 0); punto(i, j + 1); punto(i, j); } else { punto(i, 0); punto(i, j); punto(i, j + 1); }
    }
  };
  tapa(0, true);
  tapa(secciones.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  return toCreasedNormals(g, arista);
}

export function lienzo(ancho: number, alto: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = ancho;
  c.height = alto;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('El navegador no permite dibujar texturas');
  return ctx;
}

export function textura(ctx: CanvasRenderingContext2D, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(ctx.canvas);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Mancha difuminada: sirve para sombras, brillos y humo. */
export function mancha(centro: string, borde: string, lleno = 0): THREE.CanvasTexture {
  const ctx = lienzo(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, centro);
  if (lleno) g.addColorStop(lleno, centro);
  g.addColorStop(1, borde);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return textura(ctx);
}
