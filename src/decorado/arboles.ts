import * as THREE from 'three/webgpu';
import { normalViewGeometry } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lienzo, textura } from '../nucleo/geometria';
import { crearAzar, limitar } from '../nucleo/util';

type Trazo = (ctx: CanvasRenderingContext2D, azar: () => number, tono: (h: number, s: number, l: number) => string) => void;

/**
 * Dibuja una lámina de hojas dos veces con los mismos trazos: en color sobre un fondo parecido, y en
 * blanco sobre negro como recorte. Así los bordes no salen oscuros al verlos de lejos.
 */
export function lamina(ancho: number, alto: number, fondo: string, semilla: number, trazo: Trazo): THREE.Material {
  const [color, recorte] = [lienzo(ancho, alto), lienzo(ancho, alto)];
  color.fillStyle = fondo;
  color.fillRect(0, 0, ancho, alto);
  recorte.fillStyle = '#000';
  recorte.fillRect(0, 0, ancho, alto);
  trazo(color, crearAzar(semilla), (h, s, l) => `hsl(${h},${s}%,${l}%)`);
  trazo(recorte, crearAzar(semilla), () => '#fff');
  const map = textura(color);
  map.anisotropy = 4;
  const m = new THREE.MeshStandardNodeMaterial({
    map, alphaMap: textura(recorte, false), alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, vertexColors: true,
  });
  // Por detrás el motor daría la vuelta a la luz y media copa saldría negra: aquí la normal es la de la copa.
  m.normalNode = normalViewGeometry;
  return m;
}

/** Media rama de abeto: el tallo va por el borde izquierdo, de abajo a arriba, y las ramitas salen a la derecha. */
export const ramaAbeto = () => lamina(256, 512, '#26361c', 301, (ctx, azar, tono) => {
  ctx.lineCap = 'round';
  const agujas = (x0: number, y0: number, x1: number, y1: number, largo: number) => {
    const n = Math.hypot(x1 - x0, y1 - y0) / 3;
    const a = Math.atan2(y1 - y0, x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      for (const l of [-1, 1]) {
        const b = a + l * (0.6 + azar() * 0.5);
        const r = largo * (1 - t * 0.5) * (0.6 + azar() * 0.6);
        ctx.lineWidth = 2.4 + azar() * 1.4;
        ctx.strokeStyle = tono(84 + azar() * 26, 26 + azar() * 18, 11 + azar() * 17 + t * 9);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(b) * r, y + Math.sin(b) * r); ctx.stroke();
      }
    }
    ctx.strokeStyle = tono(28, 25, 16);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  };
  for (let i = 0; i < 12; i++) {
    const y = 500 - i * 38 - azar() * 10;
    const l = Math.sin(Math.min(1, (i + 2.4) / 6) * Math.PI * 0.5) * (1 - i / 14) * 215 * (0.72 + azar() * 0.4) + 14;
    const [x1, y1] = [6 + l, y - l * (0.42 + azar() * 0.2)];
    agujas(4, y, x1, y1, 15);
    // Ramitas menores que rompen el contorno.
    for (const t of [0.35, 0.62]) {
      const [xa, ya] = [4 + (x1 - 4) * t, y + (y1 - y) * t];
      agujas(xa, ya, xa + l * 0.2, ya - l * 0.3, 11);
    }
  }
  agujas(4, 510, 4, 12, 17);
});

/** Ramillete de hojas con huecos entre ellas. El color final lo da cada árbol. */
export const racimoHojas = () => lamina(256, 256, '#6b6638', 302, (ctx, azar, tono) => {
  ctx.lineCap = 'round';
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.28 + azar() * 0.5;
    const largo = 58 + azar() * 58;
    const [x1, y1] = [128 + Math.cos(a) * largo, 128 + Math.sin(a) * largo];
    ctx.strokeStyle = tono(30, 25, 20);
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(x1, y1); ctx.stroke();
    for (let k = 0; k < 17; k++) {
      const t = 0.12 + (k / 17) * 0.9;
      const b = a + (k % 2 ? 1 : -1) * (0.7 + azar() * 0.6);
      const r = 9 + azar() * 6;
      const [x, y] = [128 + (x1 - 128) * t + Math.cos(b) * r, 128 + (y1 - 128) * t + Math.sin(b) * r];
      ctx.fillStyle = tono(54 + azar() * 28, 24 + azar() * 22, 24 + azar() * 38);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.48, b, 0, 7); ctx.fill();
    }
  }
});

/** Abeto entero visto de lado, para los que quedan lejos. */
export const siluetaAbeto = () => lamina(256, 512, '#293a1f', 303, (ctx, azar, tono) => {
  ctx.lineCap = 'round';
  ctx.fillStyle = tono(26, 25, 15);
  ctx.fillRect(123, 60, 10, 452);
  for (let i = 0; i < 150; i++) {
    const t = i / 150;
    const y = 10 + t * 470;
    const ancho = (6 + t * 104) * (0.72 + azar() * 0.4);
    for (let k = 0; k < 9; k++) {
      const x = (azar() * 2 - 1) * ancho;
      const cae = 6 + Math.abs(x) * 0.34;
      ctx.strokeStyle = tono(86 + azar() * 24, 28 + azar() * 16, 9 + azar() * 16 + (Math.abs(x) / ancho) * 7);
      ctx.lineWidth = 3 + azar() * 3;
      ctx.beginPath(); ctx.moveTo(128 + x * 0.55, y); ctx.quadraticCurveTo(128 + x * 0.85, y + cae * 0.4, 128 + x, y + cae); ctx.stroke();
    }
  }
});

interface Piezas { p: number[]; n: number[]; uv: number[]; c: number[] }

/** Añade una hoja plana de cuatro esquinas con la luz que recibiría la copa entera, no cada lámina. */
function hoja(g: Piezas, q: readonly THREE.Vector3[], normales: readonly THREE.Vector3[], sombras: readonly number[]) {
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
  for (const i of [0, 1, 2, 0, 2, 3]) {
    g.p.push(q[i]!.x, q[i]!.y, q[i]!.z);
    g.n.push(normales[i]!.x, normales[i]!.y, normales[i]!.z);
    g.uv.push(...uv[i]!);
    g.c.push(sombras[i]!, sombras[i]!, sombras[i]!);
  }
}

function cerrar(g: Piezas): THREE.BufferGeometry {
  const b = new THREE.BufferGeometry();
  b.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3));
  b.setAttribute('normal', new THREE.Float32BufferAttribute(g.n, 3));
  b.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
  b.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3));
  return b;
}

/** Ramas de un abeto de 13 m, en pisos que caen. */
export function copaAbeto(): THREE.BufferGeometry {
  const g: Piezas = { p: [], n: [], uv: [], c: [] };
  const azar = crearAzar(311);
  const PISOS = 13;
  for (let i = 0; i < PISOS; i++) {
    const t = i / (PISOS - 1);
    const y = 1.9 + t * 10.4;
    const largo = 3.5 * (1 - t) ** 0.85 + 0.55;
    const ramas = t > 0.85 ? 4 : 6;
    for (let k = 0; k < ramas; k++) {
      const a = (k / ramas) * 6.283 + i * 1.1 + azar() * 0.4;
      const l = largo * (0.82 + azar() * 0.36);
      const w = l * 0.34 + 0.16;
      const caida = l * (0.42 - t * 0.55);
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const sitio = (r: number, lado: number) => new THREE.Vector3(dx * r - dz * w * lado, y - caida * (r / l) ** 1.4 - Math.abs(lado) * w * 0.55, dz * r + dx * w * lado);
      const n = (r: number, lado: number) => new THREE.Vector3(dx * (0.35 + r) - dz * lado * 0.45, 0.7, dz * (0.35 + r) + dx * lado * 0.45).normalize();
      const pie = 0.38 + t * 0.3;
      // Dos mitades caídas a cada lado del tallo, como un tejado: se ve llena desde cualquier sitio.
      for (const lado of [-1, 1]) hoja(g, [sitio(0.05, 0), sitio(0.05, lado), sitio(l, lado), sitio(l, 0)], [n(0, 0), n(0, lado), n(0.6, lado), n(0.6, 0)], [pie, pie * 0.85, 0.95, 1.05]);
    }
  }
  // Punta: dos láminas cruzadas.
  for (const a of [0, 1.57]) {
    const [dx, dz] = [Math.cos(a) * 0.5, Math.sin(a) * 0.5];
    const n = new THREE.Vector3(0, 1, 0);
    hoja(g, [[-dx, 11.8, -dz], [dx, 11.8, dz], [dx, 13.6, dz], [-dx, 13.6, -dz]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), [n, n, n, n], [0.8, 0.8, 1.1, 1.1]);
  }
  return cerrar(g);
}

/** Copa de árbol de hoja: varias masas desiguales, con los ramilletes girados en cualquier dirección. */
export function copaHoja(semilla: number, radio = 2.7, alto = 6.2): THREE.BufferGeometry {
  const g: Piezas = { p: [], n: [], uv: [], c: [] };
  const azar = crearAzar(semilla);
  const masas = Array.from({ length: 7 }, (_, i) => {
    const a = i * 2.4 + azar();
    const d = i ? radio * (0.34 + azar() * 0.34) : 0;
    return { x: Math.cos(a) * d, y: alto + (i ? (azar() - 0.4) * radio * 1.35 : radio * 0.55), z: Math.sin(a) * d, r: radio * (0.42 + azar() * 0.24) };
  });
  for (const { x, y, z, r } of masas) {
    for (let i = 0; i < 9; i++) {
      const v = 1 - (2 * (i + 0.5)) / 9;
      const a = i * 2.39996 + x;
      const h = Math.sqrt(1 - v * v);
      const f = r * (0.5 + azar() * 0.5);
      const centro = new THREE.Vector3(x + Math.cos(a) * h * f, y + v * f, z + Math.sin(a) * h * f);
      const tam = r * (0.62 + azar() * 0.3);
      const u = new THREE.Vector3(azar() - 0.5, azar() - 0.5, azar() - 0.5).normalize();
      const w = new THREE.Vector3(azar() - 0.5, azar() - 0.5, azar() - 0.5).cross(u).normalize();
      // La luz depende de dónde está en la copa, no de hacia dónde mira cada ramillete.
      const luz = new THREE.Vector3(centro.x, centro.y - alto + radio * 0.8, centro.z).normalize();
      const s = limitar(0.42 + ((centro.y - alto) / radio + 1) * 0.24 + (Math.hypot(centro.x, centro.z) / radio) * 0.22, 0.35, 1.1);
      hoja(g, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => centro.clone().addScaledVector(u, p! * tam).addScaledVector(w, q! * tam)), [luz, luz, luz, luz], [s, s, s, s]);
    }
  }
  return cerrar(g);
}

/** Tres láminas cruzadas con el árbol entero, para el fondo del bosque. */
export function abetoLejano(): THREE.BufferGeometry {
  const piezas = [0, 1.047, 2.094].map((a) => {
    const g = new THREE.PlaneGeometry(7.4, 13.6, 1, 1).translate(0, 6.6, 0).rotateY(a);
    const n = g.getAttribute('normal');
    const p = g.getAttribute('position');
    const c: number[] = [];
    for (let i = 0; i < n.count; i++) {
      const v = new THREE.Vector3(p.getX(i) * 0.25, 0.75, p.getZ(i) * 0.25).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
      const f = p.getY(i) > 3 ? 1.05 : 0.6;
      c.push(f, f, f);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return g;
  });
  return mergeGeometries(piezas)!;
}

/** Tronco que se afina, con un poco de raíz. */
export function tronco(alto: number, radio: number, claro: number, oscuro: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radio * 0.35, radio, alto + 1, 7, 4, true).translate(0, alto / 2 - 0.5, 0);
  const p = g.getAttribute('position');
  const [a, b, t] = [new THREE.Color(oscuro), new THREE.Color(claro), new THREE.Color()];
  const azar = crearAzar(Math.round(alto * 100));
  const c: number[] = [];
  for (let i = 0; i < p.count; i++) { t.copy(a).lerp(b, azar()); c.push(t.r, t.g, t.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
