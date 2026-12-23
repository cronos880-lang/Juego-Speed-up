// Aligera el coche del rival y lo deja con las mismas piezas y nombres que el del jugador.
// Uso: node herramientas/preparar-rival.mjs entrada.glb salida.glb
// Necesita: @gltf-transform/core, extensions, functions y meshoptimizer (no forman parte del juego).
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [entrada, salida] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const original = await io.read(entrada);

/** Material del juego, parte de triángulos que se conserva y desviación máxima en metros. */
const PIEZAS = {
  paint: ['pintura', 0.6, 0.004], window: ['cristal', 0.8, 0.004], plastic: ['negro', 0.3, 0.006], full_black: ['negro', 0.7, 0.006],
  silver: ['metal', 0.35, 0.005], lights: ['faros', 1, 0.004], glass: ['cristal', 1, 0.004], 'Material.001': ['amarillo', 0.25, 0.01], rubber: ['goma', 0.45, 0.004],
  Carrera_Headliner: ['interior', 0.4, 0.02], Carrera_Black_Leather: ['interior', 0.1, 0.02], Carrera_Dark_Trim: ['interior', 0.15, 0.02], Carrera_Seat_Leather: ['cuero', 0.25, 0.015],
  license: ['negro', 1, 0], tex_shiny: ['negro', 1, 0.004],
};
const RUEDAS = { 'front-left-spin': 'wheel_fl', 'front-right-spin': 'wheel_fr', 'rear-left-spin': 'wheel_rl', 'rear-right-spin': 'wheel_rr' };
const COLOR = { pintura: [0.02, 0.4, 0.5], cristal: [0.05, 0.06, 0.08], pilotos: [0.7, 0, 0], freno: [0.8, 0, 0], faros: [0.9, 0.9, 0.85], goma: [0.03, 0.03, 0.03], metal: [0.5, 0.5, 0.52], amarillo: [0.97, 0.8, 0], negro: [0.04, 0.04, 0.045], interior: [0.07, 0.07, 0.075], cuero: [0.12, 0.09, 0.08] };

// Triángulos por grupo (carrocería o rueda) y material, ya con el morro hacia -z.
const grupos = new Map();
for (const n of original.getRoot().listNodes()) {
  const malla = n.getMesh();
  if (!malla) continue;
  // El modelo mira a +z y tiene su izquierda en -x: al darle media vuelta, la izquierda pasa al otro lado.
  const cambio = { 'front-left-spin': 'front-right-spin', 'front-right-spin': 'front-left-spin', 'rear-left-spin': 'rear-right-spin', 'rear-right-spin': 'rear-left-spin' };
  const w = n.getWorldMatrix();
  for (const p of malla.listPrimitives()) {
    const pieza = PIEZAS[p.getMaterial().getName()];
    if (!pieza) continue;
    const [P, N, U, I] = [p.getAttribute('POSITION'), p.getAttribute('NORMAL'), p.getAttribute('TEXCOORD_0'), p.getIndices()];
    for (let t = 0; t < I.getCount(); t += 3) {
      const tri = [0, 1, 2].map((k) => {
        const i = I.getScalar(t + k);
        const [a, b] = [P.getElement(i, []), N.getElement(i, [])];
        const pos = [0, 1, 2].map((c) => w[c] * a[0] + w[4 + c] * a[1] + w[8 + c] * a[2] + w[12 + c]);
        const nor = [0, 1, 2].map((c) => w[c] * b[0] + w[4 + c] * b[1] + w[8 + c] * b[2]);
        return { pos: [-pos[0], pos[1], -pos[2]], nor: [-nor[0], nor[1], -nor[2]], uv: U ? U.getElement(i, []) : [0, 0] };
      });
      let [material, parte, error] = pieza;
      // La misma textura lleva los pilotos, la tira roja y las letras de detrás.
      if (p.getMaterial().getName() === 'tex_shiny') {
        const v = (tri[0].uv[1] + tri[1].uv[1] + tri[2].uv[1]) / 3;
        material = v > 0.75 ? 'pilotos' : v > 0.64 ? 'freno' : 'negro';
      }
      const lado = Object.keys(RUEDAS).find((r) => n.getName().startsWith(r));
      const grupo = lado ? RUEDAS[cambio[lado]] : 'coche';
      const clave = `${grupo}|${material}|${p.getMaterial().getName()}`;
      const e = grupos.get(clave) ?? { grupo, material, parte, error, tris: [] };
      grupos.set(clave, e);
      e.tris.push(tri);
    }
  }
}

const doc = new Document();
const bufer = doc.createBuffer();
const materiales = {};
const nodos = {};
const escena = doc.createScene();
const raiz = doc.createNode('coche');
escena.addChild(raiz);
const centros = {};
for (const r of Object.values(RUEDAS)) {
  const caja = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const e of grupos.values()) if (e.grupo === r) for (const v of e.tris.flat()) for (const c of [0, 1, 2]) { caja[c] = Math.min(caja[c], v.pos[c]); caja[c + 3] = Math.max(caja[c + 3], v.pos[c]); }
  centros[r] = [0, 1, 2].map((c) => (caja[c] + caja[c + 3]) / 2);
  nodos[r] = doc.createNode(r).setTranslation(centros[r]);
  raiz.addChild(nodos[r]);
}
nodos.coche = raiz;
let total = 0;
const juntas = new Map();
for (const e of grupos.values()) {
  const vistos = new Map();
  const [pos, nor, ind] = [[], [], []];
  const c = centros[e.grupo] ?? [0, 0, 0];
  for (const v of e.tris.flat()) {
    const clave = [...v.pos.map((x) => Math.round(x * 5000)), ...v.nor.map((x) => Math.round(x * 40))].join();
    let i = vistos.get(clave);
    if (i === undefined) { i = pos.length / 3; vistos.set(clave, i); pos.push(...v.pos.map((x, k) => x - c[k])); nor.push(...v.nor); }
    ind.push(i);
  }
  let r = new Uint32Array(ind);
  if (e.parte < 1) [r] = MeshoptSimplifier.simplifyWithAttributes(r, new Float32Array(pos), 3, new Float32Array(nor), 3, [0.4, 0.4, 0.4], null, Math.floor((r.length * e.parte) / 3) * 3, e.error, ['Permissive', 'Prune', 'ErrorAbsolute']);
  total += r.length / 3;
  const j = juntas.get(`${e.grupo}|${e.material}`) ?? { grupo: e.grupo, material: e.material, pos: [], nor: [], ind: [] };
  juntas.set(`${e.grupo}|${e.material}`, j);
  const base = j.pos.length / 3;
  for (const x of pos) j.pos.push(x);
  for (const x of nor) j.nor.push(x);
  for (const i of r) j.ind.push(i + base);
}
for (const j of juntas.values()) {
  const m = (materiales[j.material] ??= doc.createMaterial(j.material).setBaseColorFactor([...COLOR[j.material], 1]).setMetallicFactor(0));
  const ac = (tipo, l) => doc.createAccessor().setType(tipo).setArray(l).setBuffer(bufer);
  const p = doc.createPrimitive().setMaterial(m).setIndices(ac('SCALAR', new Uint32Array(j.ind))).setAttribute('POSITION', ac('VEC3', new Float32Array(j.pos))).setAttribute('NORMAL', ac('VEC3', new Float32Array(j.nor)));
  nodos[j.grupo].addChild(doc.createNode(`${j.grupo}-${j.material}`).setMesh(doc.createMesh(`${j.grupo}-${j.material}`).addPrimitive(p)));
}
// Quien use este archivo tiene que saber de dónde sale y con qué licencia.
doc.getRoot().getAsset().copyright = 'Basado en «(FREE) Porsche 911 Carrera 4S» de Karol Miklas, CC BY-SA 4.0. Aligerado y adaptado.';
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
await io.write(salida, doc);
console.log(`${Math.round(total)} triángulos; ruedas en`, Object.fromEntries(Object.entries(centros).map(([k, v]) => [k, v.map((x) => x.toFixed(2)).join()])));
