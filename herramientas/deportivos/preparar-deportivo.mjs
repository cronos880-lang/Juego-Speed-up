// Prepara un coche para el juego: morro a -z, una malla por material, cuatro ruedas rectas y versión 'lejos'.
// Uso: node preparar-deportivo.mjs id entrada.glb salida.glb        (las fichas están en fichas.mjs)
import { Document } from '@gltf-transform/core';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { io } from './comun.mjs';
import { quitarGemelos, quitarOcultos } from './ocultos.mjs';
import { FICHAS } from './fichas.mjs';

const [id, entrada, salida] = process.argv.slice(2);
const f = { ...FICHAS[id], ...JSON.parse(process.env.AJUSTE ?? '{}') };
if (!f || !salida) throw new Error(`Uso: node preparar-deportivo.mjs id entrada.glb salida.glb. Fichas: ${Object.keys(FICHAS)}`);
const COLOR = {
  pintura: [0.6, 0.02, 0.03], cristal: [0.05, 0.06, 0.08], pilotos: [0.7, 0, 0], freno: [0.8, 0.01, 0], faros: [0.9, 0.9, 0.85], led: [0.8, 0.8, 0.9], goma: [0.03, 0.03, 0.03],
  metal: [0.5, 0.5, 0.52], cromo: [0.78, 0.78, 0.8], amarillo: [0.97, 0.8, 0], negro: [0.04, 0.04, 0.045], interior: [0.07, 0.07, 0.075], cuero: [0.12, 0.09, 0.08],
};
console.time('t');
const RUEDAS = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
const normal = ([a, b, c]) => { const [u, v] = [b, c].map((q) => q.map((x, i) => x - a[i])), g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...g) || 1; return g.map((x) => x / l); };
function caja(tris) {
  let [a, b, c, d, e, f] = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const { p } of tris) for (let i = 0; i < 9; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < a) a = x; if (x > d) d = x; if (y < b) b = y; if (y > e) e = y; if (z < c) c = z; if (z > f) f = z;
  }
  return [a, b, c, d, e, f];
}

const cuenta = (l) => { const c = {}; for (const t of l) c[t.m] = (c[t.m] ?? 0) + 1; return JSON.stringify(c); };

// ---------- 1. Triángulos en coordenadas del juego ----------
const original = await io.read(entrada);
let tris = [];
const giro = (f.giro ?? 0) * Math.PI / 180, [cg, sg, k, kx] = [Math.cos(giro), Math.sin(giro), f.escala ?? 1, f.ancho ?? 1];
for (const n of original.getRoot().listNodes()) {
  if (!n.getMesh()) continue;
  const ruta = [];
  let eje = null;
  for (let a = n; a; a = a.getParentNode()) { ruta.unshift(a.getName()); if (f.enderezar?.test(a.getName())) eje = a; }
  const w = n.getWorldMatrix();
  // Ruedas giradas en el original: se deshace el giro alrededor de la vertical que pasa por su centro.
  let [ca, sa, ox, oz] = [1, 0, 0, 0];
  if (eje) {
    const e = eje.getWorldMatrix();
    let a = Math.atan2(-e[2], e[0]);
    if (Math.cos(a) < 0) a += Math.PI;
    [ca, sa, ox, oz] = [Math.cos(-a), Math.sin(-a), e[12], e[14]];
  }
  const mover = (v, punto) => {
    let [x, y, z] = [0, 1, 2].map((c) => w[c] * v[0] + w[4 + c] * v[1] + w[8 + c] * v[2] + (punto ? w[12 + c] : 0));
    if (eje) { if (punto) { x -= ox; z -= oz; } [x, z] = [x * ca + z * sa, -x * sa + z * ca]; if (punto) { x += ox; z += oz; } }
    [x, z] = [x * cg + z * sg, -x * sg + z * cg];
    return punto ? [x * k * kx, y * k, z * k] : [x / kx, y, z];
  };
  const det = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[4] * (w[1] * w[10] - w[2] * w[9]) + w[8] * (w[1] * w[6] - w[2] * w[5]);
  for (const p of n.getMesh().listPrimitives()) {
    const nombre = `${ruta.join('/')}|${p.getMaterial()?.getName() ?? ''}`;
    const [P, N, U, I] = [p.getAttribute('POSITION'), p.getAttribute('NORMAL'), p.getAttribute('TEXCOORD_0'), p.getIndices()];
    const total = I ? I.getCount() : P.getCount();
    const [pos, nor] = [[], []];
    for (let i = 0; i < P.getCount(); i++) {
      pos.push(mover(P.getElement(i, []), true));
      const v = N ? mover(N.getElement(i, []), false) : [0, 0, 0], l = Math.hypot(...v) || 1;
      nor.push(v.map((x) => x / l));
    }
    // Piezas sueltas dentro de la malla: las reglas pueden distinguirlas por su caja.
    const padre = new Map(), claves = pos.map((v) => v.map((x) => Math.round(x * 2000)).join());
    const raiz = (a) => { while (padre.has(a) && padre.get(a) !== a) { padre.set(a, padre.get(padre.get(a)) ?? padre.get(a)); a = padre.get(a); } return a; };
    const suyos = [];
    for (let t = 0; t < total; t += 3) {
      const v = [0, 1, 2].map((j) => (I ? I.getScalar(t + j) : t + j));
      if (det < 0) v.reverse();
      const [a, b, c] = v.map((i) => pos[i]);
      const g = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      const l = Math.hypot(...g);
      if (l < 1e-10) continue;
      const e = { nombre, p: v.flatMap((i) => pos[i]), g: g.map((x) => x / l), uv: U ? [0, 1].map((q) => v.reduce((s, i) => s + U.getElement(i, [])[q] / 3, 0)) : [0, 0] };
      e.n = N ? v.flatMap((i) => nor[i]) : [...e.g, ...e.g, ...e.g];
      suyos.push(e); tris.push(e);
      const r = v.map((i) => raiz(claves[i]));
      for (const x of r) padre.set(x, r[0]);
      e.clave = claves[v[0]];
    }
    const grupos = new Map();
    for (const e of suyos) { const r = raiz(e.clave); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(e); }
    for (const l of grupos.values()) { const suelta = { tris: l.length, caja: null, l }; for (const e of l) e.suelta = suelta; }
  }
}
// Cada rueda se reconoce por su sitio, no por el nombre.
for (const t of tris) t.grupo = f.ruedas.test(t.nombre) && !f.pinzas?.test(t.nombre) ? 'rueda' : 'coche';
const deRueda = tris.filter((t) => t.grupo === 'rueda');
const medio = caja(deRueda);
const [mx, mz] = [(medio[0] + medio[3]) / 2, (medio[2] + medio[5]) / 2];
for (const t of deRueda) t.grupo = RUEDAS[((t.p[2] + t.p[5] + t.p[8]) / 3 > mz ? 2 : 0) + ((t.p[0] + t.p[3] + t.p[6]) / 3 > mx ? 1 : 0)];
// Suelo en y=0 y centrado; 'fijo' respeta el origen del original.
const d = f.fijo ? [0, 0, 0] : [-mx, -medio[1], -mz];
for (const t of tris) for (let i = 0; i < 9; i++) t.p[i] += d[i % 3];
const centros = Object.fromEntries(RUEDAS.map((r) => { const b = caja(tris.filter((t) => t.grupo === r)); return [r, [0, 1, 2].map((c) => (b[c] + b[c + 3]) / 2)]; }));
// El juego usa un solo radio para las cuatro: 'radio' las iguala y las apoya en el suelo.
if (f.radio) for (const r of RUEDAS) {
  const o = centros[r], l = tris.filter((t) => t.grupo === r), e = f.radio / o[1];
  for (const t of l) for (let i = 0; i < 9; i += 3) { t.p[i + 1] *= e; t.p[i + 2] = o[2] + (t.p[i + 2] - o[2]) * e; }
  o[1] = f.radio;
}

// ---------- 2. Material y finura de cada pieza ----------
const sinRegla = new Set();
for (const t of tris) {
  t.c = [0, 1, 2].map((c) => (t.p[c] + t.p[3 + c] + t.p[6 + c]) / 3);
  t.suelta.caja ??= caja(t.suelta.l);
  const o = centros[t.grupo];
  t.r = o ? Math.hypot(t.c[1] - o[1], t.c[2] - o[2]) : 0;
  const regla = f.piezas.find(([re, , , si]) => re.test(t.nombre) && (!si || si(t)));
  if (!regla) { sinRegla.add(t.nombre); continue; }
  t.m = typeof regla[1] === 'function' ? regla[1](t) : regla[1];
  t.fino = regla[2] ?? 1;
}
if (sinRegla.size) console.log('Sin regla (se quitan):', [...sinRegla].join('\n  '));
tris = tris.filter((t) => t.m);
/** Caja lisa: para tapar huecos por los que se vería el suelo. */
const bloque = (m, a, b, fino = 1) => [[0, 1, 2], [1, 2, 0], [2, 0, 1]].flatMap(([u, v, w]) => [a, b].flatMap((lado, s) => {
  const e = (i, j) => { const q = [0, 0, 0]; q[w] = lado[w]; q[u] = (i ? b : a)[u]; q[v] = (j ? b : a)[v]; return q; };
  const n = [0, 0, 0]; n[w] = s ? 1 : -1;
  const [A, B, C, D] = [e(0, 0), e(1, 0), e(1, 1), e(0, 1)];
  return (s ? [[A, B, C], [A, C, D]] : [[A, C, B], [A, D, C]]).map((x) => ({ p: x.flat(), n: [...n, ...n, ...n], g: n, m, fino, grupo: 'coche', nombre: 'bloque' }));
}));
for (const [m, a, b] of f.bloques ?? []) tris.push(...bloque(m, a, b));
if (f.arreglar) f.arreglar(tris);
// Forro del techo: en los modelos sin interior la chapa no se ve por dentro y se vería el cielo.
if (f.forro) for (const t of tris.filter((x) => x.m === 'pintura' && x.grupo === 'coche' && f.forro(x))) {
  const v = [6, 3, 0].flatMap((i) => [0, 1, 2].map((c) => t.p[i + c] - t.g[c] * 0.02)), g = t.g.map((x) => -x);
  tris.push({ ...t, p: v, g, n: [...g, ...g, ...g], m: 'interior', fino: 3, nombre: 'forro' });
}
const antes = tris.length, previo = cuenta(tris);

console.timeLog('t');
// ---------- 3. Aligerar ----------
/** Simplifica juntas las piezas de la misma finura, así no se abren rendijas entre ellas. */
let mezclas = 0;
function aligerador(lista, peso) {
  const [mats, vistos, pos, nor, mat, ind, sitios, nombres] = [Object.keys(COLOR), new Map(), [], [], [], [], new Map(), []];
  for (const t of lista) for (let j = 0; j < 3; j++) {
    const p = t.p.slice(j * 3, j * 3 + 3), n = t.n.slice(j * 3, j * 3 + 3);
    const sitio = p.map((x) => Math.round(x * 5000)).join(), clave = `${sitio}|${n.map((x) => Math.round(x * 30)).join()}|${t.m}`;
    let i = vistos.get(clave);
    if (i === undefined) {
      i = mat.length; vistos.set(clave, i); mat.push(mats.indexOf(t.m)); nor.push(...n); nombres.push(t.nombre);
      const s = sitios.get(sitio) ?? { i, m: t.m, borde: false, l: [] };
      sitios.set(sitio, s); s.l.push(i); if (s.m !== t.m) s.borde = true;
      pos.push(...(s.i === i ? p : pos.slice(s.i * 3, s.i * 3 + 3)));
    }
    ind.push(i);
  }
  const fijos = new Uint8Array(mat.length);
  for (const s of sitios.values()) if (s.borde) for (const i of s.l) fijos[i] = 2; // 2: conservar el cambio de material
  const datos = [new Uint32Array(ind), new Float32Array(pos), 3, new Float32Array(mat.flatMap((m, i) => [...nor.slice(i * 3, i * 3 + 3), m])), 4, [peso, peso, peso, 1], fijos, 0]; // el material pesa mucho: nunca se mezcla
  const reducir = (error) => MeshoptSimplifier.simplifyWithAttributes(...datos, error * lista[0].fino, ['Permissive', 'Prune', 'ErrorAbsolute'])[0];
  const montar = (r) => {
  const sale = [];
  for (let t = 0; t < r.length; t += 3) {
    const v = [r[t], r[t + 1], r[t + 2]];
    if (mat[v[0]] !== mat[v[1]] || mat[v[0]] !== mat[v[2]]) mezclas++;
    sale.push({ p: v.flatMap((i) => pos.slice(i * 3, i * 3 + 3)), n: v.flatMap((i) => nor.slice(i * 3, i * 3 + 3)), m: mats[mat[v[1]] === mat[v[2]] ? mat[v[1]] : mat[v[0]]], grupo: lista[0].grupo, fino: lista[0].fino, nombre: nombres[v[0]], g: normal(v.map((i) => pos.slice(i * 3, i * 3 + 3))) });
  }
  return sale;
  };
  return { reducir, montar };
}
const partir = (lista) => { const m = new Map(); for (const t of lista) { const c = `${t.grupo}|${t.fino}`; if (!m.has(c)) m.set(c, []); m.get(c).push(t); } return [...m.values()]; };
tris = ['coche', ...RUEDAS].flatMap((g) => quitarGemelos(tris.filter((t) => t.grupo === g), { rueda: g !== 'coche' }));
console.log(`sin caras repetidas: ${tris.length}`); console.timeLog('t');
if (f.previo) tris = partir(tris).flatMap((l) => { const a = aligerador(l, f.peso ?? 0.06); return a.montar(a.reducir(f.previo)); });
const forro = tris.filter((t) => t.nombre === 'forro'); // entero: a trozos se le ven los bordes
tris = ['coche', ...RUEDAS].flatMap((g) => quitarOcultos(tris.filter((t) => t.grupo === g && t.nombre !== 'forro'), { rueda: g !== 'coche', ...f.ocultos })).concat(forro);
console.log(`${antes} triángulos ${previo}\n  a la vista ${tris.length} ${cuenta(tris)}`);
console.timeLog('t');
/** Busca el error que deja el total en lo pedido. */
function hasta(lista, objetivo, peso) {
  const cosas = partir(lista).map((l) => aligerador(l, peso));
  let [a, b, mejor] = [0.0002, 1, null];
  for (let i = 0; i < 11; i++) {
    const e = Math.sqrt(a * b), r = cosas.map((c) => c.reducir(e));
    if (r.reduce((s, x) => s + x.length / 3, 0) > objetivo) a = e; else { b = e; mejor = { r, e }; }
  }
  return { r: mejor.r.flatMap((x, i) => cosas[i].montar(x)), e: mejor.e };
}
if (process.env.VER) process.exit();
/** Normales nuevas a partir de la forma: medias entre caras que forman menos de unos 45 grados. */
function suavizar(l) {
  const sitios = new Map(), clave = (t, j) => t.p.slice(j, j + 3).map((x) => Math.round(x * 2000)).join();
  for (const t of l) {
    const [u, v] = [[0, 1, 2].map((c) => t.p[3 + c] - t.p[c]), [0, 1, 2].map((c) => t.p[6 + c] - t.p[c])];
    t.a = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const m = Math.hypot(...t.a) || 1; t.g = t.a.map((x) => x / m);
    for (const j of [0, 3, 6]) { const k = clave(t, j); if (!sitios.has(k)) sitios.set(k, []); sitios.get(k).push(t); }
  }
  for (const t of l) t.n = [0, 3, 6].flatMap((j) => {
    const s = [0, 0, 0];
    for (const o of sitios.get(clave(t, j))) if (o.g[0] * t.g[0] + o.g[1] * t.g[1] + o.g[2] * t.g[2] > 0.7) for (const c of [0, 1, 2]) s[c] += o.a[c];
    const m = Math.hypot(...s) || 1; return s.map((x) => x / m);
  });
  return l;
}
const cerca = hasta(tris, f.cerca, f.peso ?? 0.06);

console.timeLog('t');
// ---------- 4. Versión de lejos: carrocería muy simple, ruedas hechas a mano y un bulto oscuro dentro ----------
// En los modelos densos se parte de una versión ya aligerada: quitar caras sueltas de una malla fina la deja hecha trizas.
let simple = quitarOcultos((f.lejosDesde ? hasta(tris.filter((t) => t.grupo === 'coche'), f.lejosDesde, 0.03).r : tris).filter((t) => t.grupo === 'coche' && (!/^(interior|cuero)$/.test(t.m) || f.lejosConservar?.(t)) && !/caliper|BrakePad/i.test(t.nombre) && !f.lejosQuitar?.(t)), { grueso: true });
simple = simple.map((t) => ({ ...t, m: f.lejosMaterial?.[t.m] ?? { led: 'faros', cromo: 'metal', amarillo: 'metal', cuero: 'interior' }[t.m] ?? t.m }));
for (const t of simple) t.fino = /^(pilotos|freno|faros)$/.test(t.m) ? 0.4 : 1; // las luces no se pueden perder
const lejanas = [];
if (f.cabina) for (const b of f.cabina) lejanas.push(...bloque('interior', ...b));
else {
  const v = caja(tris.filter((t) => t.m === 'cristal' && t.grupo === 'coche' && Math.abs(t.p[2]) < 1.6)), techo = caja(tris.filter((t) => t.grupo === 'coche' && t.m === 'pintura' && Math.abs(t.p[0]) < 0.5 && Math.abs(t.p[2]) < 0.8))[4];
  lejanas.push(...bloque('interior', [v[0] * 0.72, 0.35, Math.max(v[2] + 0.75, -0.7)], [v[3] * 0.72, techo * 0.8, Math.min(v[5] - 0.35, 1.2)]));
}
for (const r of RUEDAS) {
  const [o, b, s] = [centros[r], caja(tris.filter((t) => t.grupo === r)), r.endsWith('l') ? -1 : 1];
  const [R, x0, x1] = [(b[4] - b[1]) / 2, s < 0 ? b[3] : b[0], s < 0 ? b[0] : b[3]], L = R * (f.llanta ?? 0.76), N = 20;
  const pt = (x, q, i) => [x, o[1] + q * Math.cos(i * 2 * Math.PI / N), o[2] + q * Math.sin(i * 2 * Math.PI / N)];
  const pon = (m, A, B, C, n) => {
    const g = [(B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])];
    const media = [0, 1, 2].map((c) => n[c] + n[3 + c] + n[6 + c]), bien = g[0] * media[0] + g[1] * media[1] + g[2] * media[2] > 0;
    lejanas.push({ m, p: bien ? [...A, ...B, ...C] : [...A, ...C, ...B], n: bien ? n : [...n.slice(0, 3), ...n.slice(6), ...n.slice(3, 6)] });
  };
  for (let i = 0; i < N; i += 2) {
    const [na, nb] = [i, i + 2].map((j) => [0, Math.cos(j * 2 * Math.PI / N), Math.sin(j * 2 * Math.PI / N)]), cara = [s, 0, 0, s, 0, 0, s, 0, 0];
    const [A, B, C, D] = [pt(x0, R, i), pt(x0, R, i + 2), pt(x1, R, i + 2), pt(x1, R, i)];
    pon('goma', A, B, C, [...na, ...nb, ...nb]); pon('goma', A, C, D, [...na, ...nb, ...na]);
    const [E, F] = [pt(x1, L, i), pt(x1, L, i + 2)];
    pon('goma', D, C, F, cara); pon('goma', D, F, E, cara);
    // Radios alternos: se siguen viendo cinco brazos.
    pon(f.radios ?? 'metal', pt(x1, 0, 0), E, pt(x1, L, i + 1), cara); pon('negro', pt(x1, 0, 0), pt(x1, L, i + 1), F, cara);
  }
}
const lejos = hasta(simple, (f.lejos ?? 2300) - lejanas.length, f.pesoLejos ?? 0.03);
lejanas.push(...suavizar(lejos.r));

// ---------- 5. Escribir ----------
const doc = new Document(), bufer = doc.createBuffer(), escena = doc.createScene(), materiales = {};
const nodo = (nombre, padre) => { const n = doc.createNode(nombre); padre.addChild(n); return n; };
function escribir(padre, lista, o = [0, 0, 0]) {
  for (const m of new Set(lista.map((t) => t.m))) {
    const [vistos, pos, nor, ind] = [new Map(), [], [], []];
    for (const t of lista) if (t.m === m) for (let j = 0; j < 9; j += 3) {
      const p = t.p.slice(j, j + 3), n = t.n.slice(j, j + 3), clave = [...p.map((x) => Math.round(x * 1e4)), ...n.map((x) => Math.round(x * 60))].join();
      if (!vistos.has(clave)) { vistos.set(clave, pos.length / 3); pos.push(...p.map((x, c) => x - o[c])); nor.push(...n); }
      ind.push(vistos.get(clave));
    }
    const ac = (tipo, l) => doc.createAccessor().setType(tipo).setArray(l).setBuffer(bufer);
    materiales[m] ??= doc.createMaterial(m).setBaseColorFactor([...COLOR[m], 1]).setRoughnessFactor(0.6).setMetallicFactor(0);
    const prim = doc.createPrimitive().setMaterial(materiales[m]).setIndices(ac('SCALAR', new Uint32Array(ind))).setAttribute('POSITION', ac('VEC3', new Float32Array(pos))).setAttribute('NORMAL', ac('VEC3', new Float32Array(nor)));
    nodo(`${padre.getName()}-${m}`, padre).setMesh(doc.createMesh(`${padre.getName()}-${m}`).addPrimitive(prim));
  }
}
const coche = nodo('coche', escena);
escribir(coche, cerca.r.filter((t) => t.grupo === 'coche'));
for (const r of RUEDAS) escribir(nodo(r, coche).setTranslation(centros[r]), cerca.r.filter((t) => t.grupo === r), centros[r]);
escribir(nodo('lejos', escena), lejanas);
doc.getRoot().getAsset().copyright = f.copyright;
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(salida, doc);

// ---------- 6. Medidas para la ficha del juego ----------
const [t, alto] = [caja(tris), centros.wheel_rl[1]];
console.log(`mezclas ${mezclas}; cerca ${cerca.r.length} (error ${(cerca.e * 1000).toFixed(2)} mm) ${cuenta(cerca.r)}\n  rueda ${cerca.r.filter((x) => x.grupo === 'wheel_rl').length}\nlejos ${lejanas.length} (error ${(lejos.e * 1000).toFixed(1)} mm) ${cuenta(lejanas)}`);
console.log(JSON.stringify({ largo: t[5] - t[2], ancho: t[3] - t[0], alto: t[4], morroZ: t[2], traseraZ: t[5], radio: alto, ruedas: centros }, (_, x) => (typeof x === 'number' ? +x.toFixed(3) : x)));
for (const m of ['pilotos', 'freno', 'faros']) { const l = tris.filter((x) => x.m === m); if (l.length) console.log(m, caja(l).map((x) => x.toFixed(2)).join(' ')); }
