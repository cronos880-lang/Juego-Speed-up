// Calcula la oclusión ambiental de un coche ya preparado y la guarda en sus vértices (COLOR_0, u8 normalizado, RGBA).
//   R: oclusión local (1 despejado, 0 tapado)   G: cielo a la vista, con el suelo delante (1 en las ruedas)
//   B: dentro de una junta o ranura (0 lejos, 1 dentro)   A: 1
// Uso: node oclusion.mjs entrada.glb salida.glb        (HILOS=2 RAYOS=128 MAS=0.06 para cambiar hilos, rayos y triángulos de más; con MAS mayor, más triángulos)
// Se reparten puntos por toda la superficie, se lanza un abanico de rayos desde cada uno y se buscan los valores de los
// vértices que mejor los reproducen (mínimos cuadrados). Cada punto pesa según lo que se ve desde fuera: así un vértice
// metido bajo otra pieza no mancha la chapa de alrededor.
import { MeshoptEncoder } from 'meshoptimizer';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { io } from './comun.mjs';
import { hacerBvh, oclusionDe } from './trazador.mjs';

const [entrada, salida] = process.argv.slice(2);
if (!salida) throw new Error('Uso: node oclusion.mjs entrada.glb salida.glb');
const HILOS = +(process.env.HILOS ?? 2), RAYOS = +(process.env.RAYOS ?? 128), MAS = +(process.env.MAS ?? 0.06);
const DOBLES = new Set(['negro', 'interior', 'cuero']), RUEDAS = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
const CON_JUNTAS = new Set(['pintura', 'metal', 'cromo']);
const ALCANCE = 0.6, SUELO = 1.5, JUNTA = 0.02;
const resta = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unitario = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, limitar = (x) => Math.min(1, Math.max(0, x)), paso = (a, b, x) => { const t = limitar((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const inicio = Date.now(), reloj = (t) => console.log(`  ${((Date.now() - inicio) / 1000).toFixed(1)} s  ${t}`);

// ---------- 1. Lectura ----------
const doc = await io.read(entrada), piezas = [];
for (const nodo of doc.getRoot().listNodes()) {
  const malla = nodo.getMesh(); if (!malla) continue;
  let grupo = 'coche'; for (let a = nodo; a; a = a.getParentNode()) if (a.getName() === 'lejos' || RUEDAS.includes(a.getName())) grupo = a.getName();
  const w = nodo.getWorldMatrix(), k = Math.hypot(w[0], w[1], w[2]);
  for (const prim of malla.listPrimitives()) {
    const [P, N, I] = [prim.getAttribute('POSITION'), prim.getAttribute('NORMAL'), prim.getIndices()], x = { nodo, prim, grupo, material: prim.getMaterial().getName(), pos: [], nor: [], P, N, k, de: [], ind: Array.from(I.getArray()) };
    for (let i = 0; i < P.getCount(); i++) {
      const [p, n] = [P.getElement(i, []), N.getElement(i, [])], por = (v, c) => w[c] * v[0] + w[4 + c] * v[1] + w[8 + c] * v[2];
      x.pos.push([0, 1, 2].map((c) => por(p, c) + w[12 + c])); x.nor.push(unitario([0, 1, 2].map((c) => por(n, c))));
      x.de.push([i, i]);
    }
    piezas.push(x);
  }
}
const triangulos = (l) => l.reduce((s, x) => s + x.ind.length / 3, 0);
const deCerca = piezas.filter((x) => x.grupo !== 'lejos'), deLejos = piezas.filter((x) => x.grupo === 'lejos');
const antes = [triangulos(deCerca), triangulos(deLejos)];
const bvhDe = (l, o = [0, 0, 0]) => {
  const tapan = l.filter((x) => x.material !== 'cristal');
  return hacerBvh(Float32Array.from(tapan.flatMap((x) => x.ind.flatMap((i) => resta(x.pos[i], o)))), tapan.flatMap((x) => Array(x.ind.length / 3).fill(DOBLES.has(x.material) ? 1 : 0)));
};

// ---------- 2. Puntos de muestra ----------
/** Unas cuantas muestras por triángulo, más en los grandes. { t, b: baricéntricas, p, g: normal de la cara, area } */
function sembrar(x, separacion, minimo) {
  x.muestras = [];
  for (let t = 0; t < x.ind.length / 3; t++) {
    const [A, B, C] = [0, 1, 2].map((j) => x.pos[x.ind[t * 3 + j]]), g = cruz(resta(B, A), resta(C, A)), area = Math.hypot(...g) / 2;
    if (area < 1e-10) continue;
    const alto = 2 * area / Math.max(...[[A, B], [B, C], [C, A]].map(([p, q]) => Math.hypot(...resta(p, q)))), fina = 1 - paso(0.014, 0.022, alto); // las paredes de una junta son estrechas
    const n = Math.min(400, Math.max(minimo, Math.ceil(area / separacion ** 2))), giro = (t * 0.754877) % 1;
    for (let i = 0; i < n; i++) {
      let [u, v] = [(giro + (i + 0.5) * 0.7548776662) % 1, (giro * 1.7 + (i + 0.5) * 0.5698402910) % 1];
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const b = [1 - u - v, u, v];
      x.muestras.push({ t, b, p: [0, 1, 2].map((c) => b[0] * A[c] + b[1] * B[c] + b[2] * C[c]), g: g.map((q) => q / (2 * area)), area: area / n, fina });
    }
  }
}
for (const x of deCerca) sembrar(x, 0.014, 3);

/** Traza las muestras de unas piezas; las de doble cara, por los dos lados, y manda el lado que más se ve. */
async function medir(l, opciones) {
  const envios = [], datos = [];
  for (const x of l) for (const m of x.muestras) for (const lado of DOBLES.has(x.material) ? [1, -1] : [1]) { envios.push([m, lado]); datos.push(...m.p, ...m.g.map((q) => q * lado)); }
  const r = await oclusionDe(Float32Array.from(datos), { hilos: HILOS, rayos: RAYOS, D: ALCANCE, Dj: JUNTA, ...opciones });
  for (const x of l) for (const m of x.muestras) m.suma = m.r = m.j = m.fuera = m.lado = 0;
  envios.forEach(([m, lado], i) => { const [oc, ju, fuera] = [r[i * 3], r[i * 3 + 1], r[i * 3 + 2]], q = fuera * fuera + 1e-6; m.suma += q; m.r += (1 - oc) * q; m.j += ju * q; m.lado += lado * q; m.fuera = Math.max(m.fuera, fuera); });
  for (const x of l) for (const m of x.muestras) { m.r /= m.suma; m.j = paso(0.5, 0.72, m.j / m.suma) * m.fina; m.lado /= m.suma; }
  return envios.length;
}
const cuerpo = deCerca.filter((x) => x.grupo === 'coche'), ruedas = RUEDAS.map((r) => deCerca.filter((x) => x.grupo === r));
const girados = ruedas.map((l) => {
  const centro = l[0].nodo.getParentNode().getWorldTranslation(), v = l.flatMap((x) => x.pos).map((p) => resta(p, centro));
  return { centro: [...centro], bvh: bvhDe(l, centro), radio: Math.max(...v.map((p) => Math.hypot(p[1], p[2]))), medio: Math.max(...v.map((p) => Math.abs(p[0]))) };
});
let total = await medir(cuerpo, { fijo: bvhDe(cuerpo), girados });
reloj(`carrocería: ${total} abanicos de ${RAYOS} rayos`);
for (const l of ruedas) total += await medir(l, { fijo: bvhDe(l) });
reloj('ruedas');

/**
 * Rejillas de panal: a cada alambre le saldría un valor distinto y de lejos parecería ruido. Donde hay muchos triángulos
 * pequeños que miran a todas partes se deja la media de alrededor.
 */
const MALLA = 0.025, enMalla = (p) => p.map((q) => Math.floor(q / MALLA)), vecinas = (c) => { const l = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) l.push(`${c[0] + i},${c[1] + j},${c[2] + k}`); return l; };
for (const x of cuerpo) if (x.material === 'negro') {
  const celdas = new Map();
  for (const m of x.muestras) { const k = enMalla(m.p).join(), c = celdas.get(k) ?? celdas.set(k, { tri: new Set(), n: [0, 0, 0], area: 0, l: [] }).get(k); c.tri.add(m.t); c.area += m.area; c.l.push(m); for (let q = 0; q < 3; q++) c.n[q] += m.g[q] * m.area; }
  x.rejilla = new Set();
  for (const k of celdas.keys()) {
    let [tri, area, n] = [0, 0, [0, 0, 0]];
    for (const v of vecinas(k.split(',').map(Number))) { const c = celdas.get(v); if (c) { tri += c.tri.size; area += c.area; n = n.map((q, i) => q + c.n[i]); } }
    if (tri > 80 && Math.hypot(...n) < area * 0.8) x.rejilla.add(k);
  }
  const nuevos = [];
  for (const k of x.rejilla) { const l = vecinas(k.split(',').map(Number)).flatMap((v) => celdas.get(v)?.l ?? []); for (const m of celdas.get(k).l) { let [s, r] = [0, 0]; for (const o of l) { const q = o.area * (0.002 + o.fuera) * Math.exp(-(((o.p[0] - m.p[0]) ** 2 + (o.p[1] - m.p[1]) ** 2 + (o.p[2] - m.p[2]) ** 2) / 0.018 ** 2)); s += q; r += q * o.r; } nuevos.push([m, r / s]); } }
  for (const [m, r] of nuevos) { m.r = r; m.lisa = true; }
}

// ---------- 3. Valores de los vértices ----------
/** Vértices que comparten sitio y casi la misma normal llevan el mismo valor: si no, se vería la costura. */
function atar(x) {
  const sitios = new Map(); x.uno = new Int32Array(x.pos.length); x.cuantos = 0;
  x.pos.forEach((p, i) => {
    const k = p.map((q) => Math.round(q * 5000)).join(), l = sitios.get(k) ?? sitios.set(k, []).get(k), igual = l.find((j) => punto(x.nor[i], x.nor[j]) > 0.85);
    if (igual === undefined) { x.uno[i] = x.cuantos++; l.push(i); } else x.uno[i] = x.uno[igual];
  });
}
/** Mínimos cuadrados con gradiente conjugado. 'canales': de cada muestra, los valores que se buscan. */
function ajustar(x, canales, suave, potencia = 1.5) {
  atar(x);
  const n = x.cuantos, M = x.muestras, filas = new Int32Array(M.length * 3), pesos = new Float64Array(M.length), diag = new Float64Array(n);
  M.forEach((m, s) => { pesos[s] = m.area * (0.001 + m.fuera ** potencia) + 1e-12; for (let j = 0; j < 3; j++) { const v = x.uno[x.ind[m.t * 3 + j]]; filas[s * 3 + j] = v; diag[v] += pesos[s] * m.b[j] * m.b[j]; } });
  // Muelles entre vecinos (pendiente mínima, con pesos de cotangente): alisan detalles menores que 'suave' metros, salvo donde la malla es fina, y
  // mandan en los vértices que nadie ve.
  const lados = new Map();
  for (let t = 0; t < x.ind.length; t += 3) {
    const v = [0, 1, 2].map((j) => x.ind[t + j]), l = Math.min(suave, 0.2 * Math.min(...[0, 1, 2].map((j) => largo(x, v[j], v[(j + 1) % 3]))));
    for (let j = 0; j < 3; j++) {
      const [i1, i2, i3] = [v[j], v[(j + 1) % 3], v[(j + 2) % 3]], [a, b] = [x.uno[i1], x.uno[i2]]; if (a === b) continue;
      const [p, q] = [resta(x.pos[i1], x.pos[i3]), resta(x.pos[i2], x.pos[i3])], cot = Math.max(-20, Math.min(20, punto(p, q) / (Math.hypot(...cruz(p, q)) + 1e-12)));
      const k = Math.min(a, b) * n + Math.max(a, b); lados.set(k, (lados.get(k) ?? 0) + l * l * cot / 2);
    }
  }
  const E = [...lados].map(([k, w]) => [Math.floor(k / n), k % n, Math.max(w, 0) + 1e-9]);
  for (const [a, b, w] of E) { diag[a] += w; diag[b] += w; }
  for (let i = 0; i < n; i++) diag[i] += 1e-12;
  const A = (v, r) => {
    for (let i = 0; i < n; i++) r[i] = v[i] * 1e-12;
    for (let s = 0; s < M.length; s++) { const [a, b, c] = [filas[s * 3], filas[s * 3 + 1], filas[s * 3 + 2]], q = M[s].b, e = pesos[s] * (q[0] * v[a] + q[1] * v[b] + q[2] * v[c]); r[a] += e * q[0]; r[b] += e * q[1]; r[c] += e * q[2]; }
    for (const [a, b, w] of E) { const e = w * (v[a] - v[b]); r[a] += e; r[b] -= e; }
  };
  return canales.map((valor) => {
    const y = M.map(valor), v = new Float64Array(n), r = new Float64Array(n), q = new Float64Array(n), Aq = new Float64Array(n);
    let [sw, sy] = [0, 0]; for (let s = 0; s < M.length; s++) { sw += pesos[s]; sy += pesos[s] * y[s]; } v.fill(sy / (sw || 1));
    A(v, r); for (let i = 0; i < n; i++) r[i] = -r[i] + 1e-12 * v[i];
    for (let s = 0; s < M.length; s++) for (let j = 0; j < 3; j++) r[filas[s * 3 + j]] += pesos[s] * M[s].b[j] * y[s];
    let rz = 0; for (let i = 0; i < n; i++) { q[i] = r[i] / diag[i]; rz += r[i] * q[i]; }
    const meta = rz * 1e-10;
    for (let it = 0; it < 300 && rz > meta; it++) {
      A(q, Aq); let d = 0; for (let i = 0; i < n; i++) d += q[i] * Aq[i];
      const a = rz / d; for (let i = 0; i < n; i++) { v[i] += a * q[i]; r[i] -= a * Aq[i]; }
      let nuevo = 0; for (let i = 0; i < n; i++) nuevo += r[i] * r[i] / diag[i];
      const b = nuevo / rz; rz = nuevo; for (let i = 0; i < n; i++) q[i] = r[i] / diag[i] + b * q[i];
    }
    return Float64Array.from(x.uno, (u) => limitar(v[u]));
  });
}

// ---------- 4. Más vértices donde la chapa grande pierde detalle ----------
/** Error de cada triángulo (lo que se ve mal, por su superficie), quitando el ruido propio de los rayos. */
function errores(x) {
  const e = new Float64Array(x.ind.length / 3), k = new Int32Array(e.length);
  for (const m of x.muestras) { const v = m.b.reduce((s, b, j) => s + b * x.R[x.ind[m.t * 3 + j]], 0); e[m.t] += m.area * Math.min(1, m.fuera * 3) * Math.max(0, (v - m.r) ** 2 - 0.25 * m.r * (1 - m.r) / RAYOS); k[m.t]++; }
  return e;
}
const largo = (x, a, b) => Math.hypot(...resta(x.pos[a], x.pos[b]));
/** Parte por la mitad los lados elegidos (en todos los triángulos que los comparten: no se abren rendijas). */
function partir(x, elegidos) {
  const medios = new Map(), ind = [], hijos = [];
  const sitio = (i) => (x.sitio[i]), clave = (a, b) => { const [p, q] = [sitio(a), sitio(b)]; return p < q ? `${p}|${q}` : `${q}|${p}`; };
  const medio = (a, b) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`; if (medios.has(k)) return medios.get(k);
    const i = x.pos.length; medios.set(k, i);
    x.pos.push([0, 1, 2].map((c) => (x.pos[a][c] + x.pos[b][c]) / 2)); x.nor.push(unitario([0, 1, 2].map((c) => x.nor[a][c] + x.nor[b][c]))); x.de.push([a, b]);
    return i;
  };
  for (let t = 0; t < x.ind.length / 3; t++) {
    const v = [0, 1, 2].map((j) => x.ind[t * 3 + j]), m = [0, 1, 2].map((j) => elegidos.has(clave(v[j], v[(j + 1) % 3])));
    const e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], q = (j) => [0, 1, 2].map((c) => (e[j][c] + e[(j + 1) % 3][c]) / 2), pon = (...l) => { hijos[t].push([ind.length / 3, l.map((z) => z[1])]); ind.push(...l.map((z) => z[0])); };
    hijos[t] = [];
    const V = [0, 1, 2].map((j) => [v[j], e[j]]), Q = [0, 1, 2].map((j) => (m[j] ? [medio(v[j], v[(j + 1) % 3]), q(j)] : null)), cuantos = m.filter(Boolean).length;
    if (!cuantos) pon(...V);
    else if (cuantos === 3) { pon(V[0], Q[0], Q[2]); pon(Q[0], V[1], Q[1]); pon(Q[2], Q[1], V[2]); pon(Q[0], Q[1], Q[2]); }
    else if (cuantos === 1) { const j = m.indexOf(true), [a, b, c] = [j, (j + 1) % 3, (j + 2) % 3]; pon(V[a], Q[j], V[c]); pon(Q[j], V[b], V[c]); }
    else { const j = m.indexOf(false), [a, b, c] = [j, (j + 1) % 3, (j + 2) % 3]; pon(Q[b], V[c], Q[c]); if (largo(x, v[a], Q[b][0]) < largo(x, v[b], Q[c][0])) { pon(V[a], V[b], Q[b]); pon(V[a], Q[b], Q[c]); } else { pon(V[a], V[b], Q[c]); pon(V[b], Q[b], Q[c]); } }
  }
  x.ind = ind;
  for (const m of x.muestras) if (hijos[m.t].length === 1) m.t = hijos[m.t][0][0]; else {
    let mejor = -Infinity, sale;
    for (const [t, [a, b, c]] of hijos[m.t]) { // baricéntricas dentro del hijo
      const d = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]), u = ((m.b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (m.b[2] - a[2])) / d, w = ((b[1] - a[1]) * (m.b[2] - a[2]) - (m.b[1] - a[1]) * (b[2] - a[2])) / d, q = Math.min(u, w, 1 - u - w);
      if (q > mejor) { mejor = q; sale = [t, [1 - u - w, u, w]]; }
    }
    [m.t, m.b] = sale;
  }
}
/** Donde el material ya es casi negro, el detalle de la sombra apenas se ve. */
const IMPORTA = { interior: 0.1, cuero: 0.1, negro: 0.35 };
const R = (m) => m.r, SUAVE = 0.01;
for (const x of deCerca) [x.R] = ajustar(x, [R], SUAVE);
reloj('primer ajuste');
/** Sitio de cada vértice, con una holgura de 0,3 mm: las piezas vecinas llevan rejillas de redondeo distintas. */
function sitios(l) {
  const celdas = new Map(); let n = 0;
  for (const x of l) x.sitio = x.pos.map((p) => {
    const c = p.map((q) => Math.floor(q / 0.001));
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const o of celdas.get(`${c[0] + i},${c[1] + j},${c[2] + k}`) ?? []) if (Math.hypot(...resta(o.p, p)) < 0.0003) return o.n;
    const k = c.join(); celdas.set(k, [...(celdas.get(k) ?? []), { p, n }]); return n++;
  });
}
let sobra = Math.floor(antes[0] * MAS);
for (let vuelta = 0; vuelta < 5 && sobra > 20; vuelta++) {
  sitios(cuerpo);
  const candidatos = [];
  for (const x of cuerpo) if (x.material !== 'cristal') errores(x).forEach((e, t) => {
    // El lado más largo primero: los triángulos salen mejor proporcionados.
    const v = [0, 1, 2].map((j) => x.ind[t * 3 + j]), l = [0, 1, 2].map((j) => largo(x, v[j], v[(j + 1) % 3])), j = l.indexOf(Math.max(...l));
    if (l[j] > 0.02) { const [p, q] = [x.sitio[v[j]], x.sitio[v[(j + 1) % 3]]]; candidatos.push({ e: e * (IMPORTA[x.material] ?? 1), k: p < q ? `${p}|${q}` : `${q}|${p}` }); }
  });
  const porLado = new Map(); for (const { e, k } of candidatos) porLado.set(k, (porLado.get(k) ?? 0) + e);
  const orden = [...porLado].sort((a, b) => b[1] - a[1]).filter(([, e]) => e > 2e-7), cuantos = Math.ceil(sobra / 2 / (vuelta < 4 ? 2.5 : 1));
  const elegidos = new Set(orden.slice(0, cuantos).map(([k]) => k)), previos = triangulos(cuerpo);
  for (const x of cuerpo) partir(x, elegidos);
  sobra -= triangulos(cuerpo) - previos;
  for (const x of cuerpo) [x.R] = ajustar(x, [R], SUAVE);
  if (!elegidos.size) break;
}
reloj(`triángulos de cerca: ${antes[0]} -> ${triangulos(deCerca)}`);

// ---------- 5. Suelo, juntas y versión de lejos ----------
/** Parte del horizonte que no tapa el suelo, según la altura y la inclinación de la cara. */
const tabla = (() => {
  const [H, V, N] = [48, 48, 400], t = Array.from({ length: H + 1 }, () => new Float64Array(V + 1));
  for (let h = 0; h <= H; h++) for (let v = 0; v <= V; v++) {
    const y = Math.max(0.01, (h / H) * SUELO), ny = v / V * 2 - 1, nx = Math.sqrt(1 - ny * ny); let s = 0;
    for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, f = 2 * Math.PI * ((i * 0.61803398875) % 1), r = Math.sqrt(u), dy = r * Math.cos(f) * nx + Math.sqrt(1 - u) * ny; if (dy < 0) s += Math.max(0, 1 - y / -dy / SUELO); }
    t[h][v] = 1 - s / N;
  }
  return (y, ny) => { const [a, b] = [limitar(y / SUELO) * H, limitar((ny + 1) / 2) * V], [i, j] = [Math.min(H - 1, Math.floor(a)), Math.min(V - 1, Math.floor(b))], [p, q] = [a - i, b - j]; return (t[i][j] * (1 - q) + t[i][j + 1] * q) * (1 - p) + (t[i + 1][j] * (1 - q) + t[i + 1][j + 1] * q) * p; };
})();
const cielo = (x, enRueda) => x.pos.map((p, i) => { if (enRueda(p)) return 1; if (x.rejilla?.has(enMalla(p).join())) return tabla(p[1], 0); const f = (x.lado[i] + 1) / 2; return tabla(p[1], x.nor[i][1]) * f + tabla(p[1], -x.nor[i][1]) * (1 - f); });
for (const x of deCerca) {
  [x.R, x.lado] = ajustar(x, [R, (m) => (m.lado + 1) / 2], SUAVE); [x.B] = ajustar(x, [(m) => m.j], 0.002, 0.7); // el fondo de una junta apenas se ve x.lado = x.lado.map((q) => q * 2 - 1);
  x.B = x.B.map((b) => (x.grupo === 'coche' && CON_JUNTAS.has(x.material) ? paso(0.08, 0.5, b) : 0));
  x.G = cielo(x, () => x.grupo !== 'coche');
}
// La versión de lejos copia lo que hay cerca de cada punto en la buena: al cambiar de una a otra no se nota.
const CELDA = 0.05, celdas = new Map();
for (const x of deCerca) if (x.material !== 'cristal') for (const m of x.muestras) { const k = m.p.map((q) => Math.floor(q / CELDA)).join(); const l = celdas.get(k); const e = { m, x }; if (l) l.push(e); else celdas.set(k, [e]); }
for (const x of deLejos) {
  sembrar(x, 0.03, 4);
  for (const m of x.muestras) {
    const c = m.p.map((q) => Math.floor(q / CELDA)); let [s, r] = [0, 0];
    for (const radio of [1, 2]) { if (s > 1e-7) break; for (let i = -radio; i <= radio; i++) for (let j = -radio; j <= radio; j++) for (let k = -radio; k <= radio; k++) for (const { m: o, x: y } of celdas.get(`${c[0] + i},${c[1] + j},${c[2] + k}`) ?? []) {
      const d = Math.hypot(...resta(o.p, m.p)); if (d > CELDA * radio) continue;
      const cara = DOBLES.has(y.material) ? Math.abs(punto(o.g, m.g)) : punto(o.g, m.g); if (cara < 0.2) continue;
      const q = o.area * (0.002 + o.fuera) * cara * (y.material === x.material ? 1 : 0.15) * Math.exp(-((d / (0.02 * radio)) ** 2)); s += q; r += q * o.r;
    } }
    m.fuera = s > 0 ? 1 : 0; m.r = s > 0 ? r / s : 0.4;
  }
  [x.R] = ajustar(x, [R], 0.015); x.B = x.pos.map(() => 0); x.lado = x.pos.map(() => 1); // las juntas no se ven de lejos
  x.G = cielo(x, (p) => girados.some(({ centro, radio, medio }) => Math.hypot(p[1] - centro[1], p[2] - centro[2]) < radio * 1.01 && Math.abs(p[0] - centro[0]) < medio * 1.02));
}
reloj('juntas, suelo y versión de lejos');

// ---------- 6. Escribir ----------
const bufer = doc.getRoot().listBuffers()[0], HOLGURA = 3;
/** El compresor guarda diferencias con el vértice anterior: si el cambio no se ve (menos de un 1 %), se repite el valor. */
const calmar = (c) => { for (let i = 4; i < c.length; i++) if (c[i] % 255 && Math.abs(c[i] - c[i - 4]) <= HOLGURA) c[i] = c[i - 4]; return c; };
for (const x of piezas) {
  const { prim, P, N } = x, n = x.pos.length, color = new Uint8Array(n * 4).fill(255);
  for (let i = 0; i < n; i++) { color[i * 4] = Math.round(x.R[i] * 255); color[i * 4 + 1] = Math.round(x.G[i] * 255); color[i * 4 + 2] = Math.round(x.B[i] * 255); }
  let indices = Uint32Array.from(x.ind);
  if (n > P.getCount()) { // hay vértices nuevos: se calculan en los números enteros del archivo y se reordena la malla
    const amplia = (a, medio) => { const v = a.getArray(), r = new v.constructor(n * 3); r.set(v); for (let i = a.getCount(); i < n; i++) medio(r, i, ...x.de[i]); return r; };
    let [pos, nor] = [amplia(P, (r, i, a, b) => { for (let c = 0; c < 3; c++) r[i * 3 + c] = Math.round((r[a * 3 + c] + r[b * 3 + c]) / 2); }), amplia(N, (r, i, a, b) => { const v = unitario([0, 1, 2].map((c) => r[a * 3 + c] + r[b * 3 + c])); for (let c = 0; c < 3; c++) r[i * 3 + c] = Math.round(v[c] * 127); })];
    const [mapa, unicos] = MeshoptEncoder.reorderMesh(indices, true, true), mover = (a, k) => { const r = new a.constructor(unicos * k); for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) if (mapa[i] !== 0xffffffff) r[mapa[i] * k + c] = a[i * k + c]; return r; };
    P.setArray(mover(pos, 3)); N.setArray(mover(nor, 3)); prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setNormalized(true).setArray(calmar(mover(color, 4))).setBuffer(bufer));
    prim.getIndices().setArray(unicos < 65535 ? Uint16Array.from(indices) : indices);
  } else prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC4').setNormalized(true).setArray(calmar(color)).setBuffer(bufer));
}
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(salida, doc);
// Lo que se apartan los vértices de lo medido en la chapa a la vista, contando el ruido de los rayos.
const [suma, peso] = cuerpo.filter((x) => x.material === 'pintura').flatMap((x) => x.muestras.map((m) => [m.b.reduce((s, b, j) => s + b * x.R[x.ind[m.t * 3 + j]], 0) - m.r, m.area * m.fuera])).reduce(([s, q], [e, w]) => [s + e * e * w, q + w], [0, 0]);
reloj(`${salida}: triángulos ${antes.join(' + ')} -> ${triangulos(deCerca)} + ${triangulos(deLejos)}; error medio en la chapa ${(Math.sqrt(suma / peso) * 100).toFixed(1)} %`);
