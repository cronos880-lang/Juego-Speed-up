/**
 * Prepara lo que el juego necesita para dibujar bien luces y llantas de un deportivo:
 *  - en cada tulipa (pilotos, freno, faros y led), dónde cae cada vértice de un lado a otro de su lámpara: canales verde y azul del color;
 *  - de cada llanta, cómo se ve al girar deprisa: a cada distancia del centro, cuánto tapan los radios, a qué profundidad y hacia dónde miran.
 * Uso: node luces.mjs entrada.glb salida.glb [llantas.json]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { io } from './comun.mjs';

const [entrada, salida, tabla] = process.argv.slice(2);
const LAMPARAS = new Set(['pilotos', 'freno', 'faros', 'led']);
const doc = await io.read(entrada);
const raiz = doc.getRoot();

const aplicar = (m, v, w = 1) => [0, 1, 2].map((i) => m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * w);
const resta = (a, b) => a.map((x, i) => x - b[i]);
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const punto = (a, b) => a.reduce((t, x, i) => t + x * b[i], 0);
const unidad = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

/** Lámparas sueltas de una pieza: vértices que se tocan, aunque estén repetidos. */
function lamparas(p, indices) {
  const padre = p.map((_, i) => i);
  const jefe = (i) => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
  const sitio = new Map();
  p.forEach((q, i) => { const k = q.map((x) => Math.round(x * 2000)).join(); if (sitio.has(k)) padre[jefe(i)] = jefe(sitio.get(k)); else sitio.set(k, i); });
  for (let i = 0; i < indices.length; i += 3) { padre[jefe(indices[i])] = jefe(indices[i + 1]); padre[jefe(indices[i + 1])] = jefe(indices[i + 2]); }
  const grupos = new Map();
  p.forEach((_, i) => { const j = jefe(i); if (!grupos.has(j)) grupos.set(j, []); grupos.get(j).push(i); });
  return [...grupos.values()];
}

for (const nodo of raiz.listNodes()) {
  const malla = nodo.getMesh();
  if (!malla) continue;
  const matriz = nodo.getWorldMatrix();
  for (const pieza of malla.listPrimitives()) {
    if (!LAMPARAS.has(pieza.getMaterial()?.getName())) continue;
    const pos = pieza.getAttribute('POSITION');
    const n = pos.getCount();
    const p = Array.from({ length: n }, (_, i) => aplicar(matriz, pos.getElement(i, [])));
    const indices = pieza.getIndices().getArray();
    let color = pieza.getAttribute('COLOR_0');
    const datos = new Uint8Array(n * 4).fill(255);
    if (color) for (let i = 0; i < n; i++) datos[i * 4] = Math.round(color.getElement(i, [])[0] * 255);
    let cuantas = 0;
    for (const g of lamparas(p, indices)) {
      const dentro = new Set(g);
      // Hacia dónde mira la tulipa.
      const cara = [0, 0, 0];
      for (let i = 0; i < indices.length; i += 3) {
        if (!dentro.has(indices[i])) continue;
        const [a, b, c] = [p[indices[i]], p[indices[i + 1]], p[indices[i + 2]]];
        cruz(resta(b, a), resta(c, a)).forEach((x, k) => { cara[k] += x; });
      }
      let normal = Math.hypot(...cara) > 1e-7 ? unidad(cara) : [0, 0, 1];
      const e1 = unidad(cruz(Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], normal));
      const e2 = cruz(normal, e1);
      const centro = [0, 1, 2].map((k) => g.reduce((t, i) => t + p[i][k], 0) / g.length);
      const q = g.map((i) => { const d = resta(p[i], centro); return [punto(d, e1), punto(d, e2)]; });
      // Se gira para que el primer eje siga el largo de la lámpara.
      const [xx, xy, yy] = q.reduce(([a, b, c], [x, y]) => [a + x * x, b + x * y, c + y * y], [0, 0, 0]);
      const giro = 0.5 * Math.atan2(2 * xy, xx - yy);
      const r = q.map(([x, y]) => [x * Math.cos(giro) + y * Math.sin(giro), y * Math.cos(giro) - x * Math.sin(giro)]);
      const lim = [0, 1].map((k) => [Math.min(...r.map((v) => v[k])), Math.max(...r.map((v) => v[k]))]);
      const uv = r.map((v) => v.map((x, k) => ((x - lim[k][0]) / Math.max(lim[k][1] - lim[k][0], 1e-6)) * 2 - 1));
      // Los aros no tienen centro: su grosor se reparte como si fuera la parte de fuera de una lámpara entera.
      const sitio = new Map(g.map((i, j) => [i, uv[j]]));
      const lado = (a, b) => a[0] * b[1] - a[1] * b[0];
      let macizo = false;
      for (let i = 0; i < indices.length && !macizo; i += 3) {
        if (!dentro.has(indices[i])) continue;
        const [a, b, c] = [0, 1, 2].map((k) => sitio.get(indices[i + k]));
        const signos = [lado(a, b), lado(b, c), lado(c, a)];
        macizo = signos.every((x) => x >= -1e-3) || signos.every((x) => x <= 1e-3);
      }
      const hueco = Math.min(...uv.map((v) => Math.hypot(...v)));
      if (!macizo && hueco > 0.3) for (const v of uv) { const d = Math.hypot(...v); const k = (0.36 + (0.62 * (d - hueco)) / Math.max(1 - hueco, 1e-3)) / d; v[0] *= k; v[1] *= k; }
      g.forEach((i, j) => [0, 1].forEach((k) => { datos[i * 4 + 1 + k] = Math.round((Math.min(1, Math.max(-1, uv[j][k])) * 0.5 + 0.5) * 255); }));
      cuantas++;
    }
    if (!color) { color = doc.createAccessor().setType('VEC4').setBuffer(raiz.listBuffers()[0]); pieza.setAttribute('COLOR_0', color); }
    color.setType('VEC4').setArray(datos).setNormalized(true);
    console.log(basename(entrada), nodo.getName(), n, 'vértices,', cuantas, 'lámparas');
  }
}

if (tabla) {
  // La llanta delantera izquierda vista de frente, punto a punto.
  const N = 320;
  const rueda = raiz.listNodes().find((x) => x.getName() === 'wheel_fl');
  const eje = rueda.getWorldTranslation();
  const [z, que, mira] = [new Float32Array(N * N).fill(1e9), new Int8Array(N * N), Array(N * N)];
  const MEDIO = 0.42;
  rueda.traverse((nodo) => {
    const matriz = nodo.getWorldMatrix();
    for (const pieza of nodo.getMesh()?.listPrimitives() ?? []) {
      const nombre = pieza.getMaterial().getName();
      const clase = nombre === 'goma' ? 1 : nombre === 'metal' || nombre === 'cromo' ? 2 : 3;
      const pos = pieza.getAttribute('POSITION');
      const nor = pieza.getAttribute('NORMAL');
      const ind = pieza.getIndices().getArray();
      const punta = (i) => resta(aplicar(matriz, pos.getElement(i, [])), eje);
      for (let t = 0; t < ind.length; t += 3) {
        const v = [punta(ind[t]), punta(ind[t + 1]), punta(ind[t + 2])];
        const nn = [0, 1, 2].map((k) => unidad(aplicar(matriz, nor.getElement(ind[t + k], []), 0)));
        const s = v.map((a) => [((a[2] / MEDIO) * 0.5 + 0.5) * N, ((a[1] / MEDIO) * 0.5 + 0.5) * N]);
        const area = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[2][0] - s[0][0]) * (s[1][1] - s[0][1]);
        if (Math.abs(area) < 1e-6) continue;
        const lim = (k, f) => f(...s.map((a) => a[k]));
        for (let y = Math.max(0, Math.floor(lim(1, Math.min))); y <= Math.min(N - 1, lim(1, Math.max)); y++) for (let x = Math.max(0, Math.floor(lim(0, Math.min))); x <= Math.min(N - 1, lim(0, Math.max)); x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const w1 = ((px - s[0][0]) * (s[2][1] - s[0][1]) - (s[2][0] - s[0][0]) * (py - s[0][1])) / area;
          const w2 = ((s[1][0] - s[0][0]) * (py - s[0][1]) - (px - s[0][0]) * (s[1][1] - s[0][1])) / area;
          const w0 = 1 - w1 - w2;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const h = w0 * v[0][0] + w1 * v[1][0] + w2 * v[2][0];
          const i = y * N + x;
          if (h >= z[i]) continue;
          z[i] = h; que[i] = clase; mira[i] = nn[0].map((_, k) => w0 * nn[0][k] + w1 * nn[1][k] + w2 * nn[2][k]);
        }
      }
    }
  });
  const goma = z.reduce((m, h, i) => (que[i] === 1 ? Math.min(m, h) : m), 1e9);
  const ANILLOS = 18;
  const crudo = Array.from({ length: 64 }, () => ({ n: 0, claro: 0, oscuro: 0, h: [], radial: 0, goma: 0 }));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const [a, b] = [((x + 0.5) / N * 2 - 1) * MEDIO, ((y + 0.5) / N * 2 - 1) * MEDIO];
    const r = Math.hypot(a, b);
    const c = crudo[Math.floor((r / MEDIO) * 64)];
    if (!c) continue;
    c.n++;
    if (que[i] === 1) c.goma++;
    // Lo que queda muy hundido es el fondo: el tambor o el disco de freno. Hacia el centro la llanta también se hunde.
    else if (que[i] && z[i] < goma + (r < 0.1 ? 0.12 : 0.062)) {
      const k = que[i] === 2 ? 'claro' : 'oscuro';
      c[k]++; c.h.push(z[i] - goma); c.radial += (mira[i][2] * a + mira[i][1] * b) / r * Math.sign(-mira[i][0] || 1);
    }
  }
  const llenas = crudo.map((c) => (c.claro + c.oscuro) / Math.max(c.n, 1));
  let borde = 63;
  while (borde > 0 && llenas[borde] < 0.5) borde--;
  const radio = ((borde + 1) / 64) * MEDIO;
  const anillos = Array.from({ length: ANILLOS }, (_, j) => {
    const k = Math.min(borde, Math.round((j / (ANILLOS - 1)) * borde));
    const suma = [-1, 0, 1].map((d) => crudo[Math.min(borde, Math.max(0, k + d))]).reduce((t, c) => { for (const q in c) t[q] = q === 'h' ? [...(t.h ?? []), ...c.h] : (t[q] ?? 0) + c[q]; return t; }, {});
    const llena = suma.claro + suma.oscuro;
    return [suma.claro / suma.n, suma.oscuro / suma.n, llena ? suma.h.sort((a, b) => a - b)[Math.floor(llena * 0.06)] : 0.05, llena ? suma.radial / llena : 0].map((q) => +q.toFixed(3));
  });
  const todas = existsSync(tabla) ? JSON.parse(readFileSync(tabla, 'utf8')) : {};
  todas[basename(entrada, '.glb')] = { radio: +radio.toFixed(3), cara: +goma.toFixed(3), anillos };
  writeFileSync(tabla, `{\n${Object.keys(todas).map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(todas[k])}`).join(',\n')}\n}\n`);
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(salida, doc);
