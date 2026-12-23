// Aligera el modelo del coche del jugador para el juego.
// Uso: node herramientas/preparar-coche.mjs entrada.glb salida.glb
// Necesita: @gltf-transform/core, extensions, functions, meshoptimizer y draco3dgltf (no forman parte del juego).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, meshopt, prune, transformMesh, unpartition, weldPrimitive } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [entrada, salida] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.encoder': MeshoptEncoder,
});
const doc = await io.read(entrada);
const raiz = doc.getRoot();
raiz.listExtensionsUsed().find((e) => e.extensionName === 'KHR_draco_mesh_compression')?.dispose();

/** Qué parte de los triángulos se conserva de cada pieza, y cuánto puede desviarse (en metros). */
const DETALLE = {
  body: [0.35, 0.005], glass: [0.4, 0.005], wheel: [0.14, 0.008], tire: [0.6, 0.004], rim: [0.3, 0.004], brake: [0.07, 0.02], nuts: [0.15, 0.02],
  brakes: [0.15, 0.008], lights_red: [0.15, 0.008], plastic_gray: [0.25, 0.008], metal: [0.3, 0.008], chrome: [0.2, 0.006],
  interior_light: [0.07, 0.03], interior_dark: [0.07, 0.03], leather: [0.14, 0.02], carbon_fibre_trim: [0.12, 0.02], steering_leather: [0.1, 0.02],
  steering_carbon: [0.1, 0.02], steering_column: [0.1, 0.02], trim: [0.3, 0.02], leds: [0.4, 0.005], wipers: [0.5, 0.005],
};
const QUITAR = /^(blue|steering_(red_lights|metal|centre|trim))$/;

const materiales = {};
// Colores de referencia: el juego pone los suyos según el nombre.
const COLOR = {
  pintura: [0.6, 0.02, 0.03], cristal: [0.05, 0.06, 0.08], pilotos: [0.7, 0, 0], freno: [0.8, 0.01, 0], faros: [0.9, 0.9, 0.85], led: [0.8, 0.8, 0.9], goma: [0.03, 0.03, 0.03],
  metal: [0.5, 0.5, 0.52], cromo: [0.78, 0.78, 0.8], amarillo: [0.97, 0.8, 0], negro: [0.04, 0.04, 0.045], interior: [0.07, 0.07, 0.075], cuero: [0.12, 0.09, 0.08],
};
const material = (nombre) => (materiales[nombre] ??= doc.createMaterial(nombre).setBaseColorFactor([...COLOR[nombre], 1]).setRoughnessFactor(0.6).setMetallicFactor(0));
const DESTINO = {
  Body_Color: 'pintura', Glass_Gray: 'cristal', Taillight_Glass: 'pilotos', Projector_Glass: 'faros', Turn_Signal_LED: 'faros',
  Tires: 'goma', metal_gray: 'metal', metal_chrome: 'cromo', Ferrari_Yellow: 'amarillo', Carbon_Fiber: 'negro', plastic_gray: 'negro',
  Interior_dark: 'interior', Interior_light: 'interior', Leather: 'cuero', Leather_red: 'cuero', Carpet: 'interior',
};
/** Quita triángulos también a través de las aristas de sombreado, cuidando las normales. */
function simplificar(p, parte, error) {
  const i = p.getIndices();
  const indices = new Uint32Array(i.getArray());
  const pos = new Float32Array(p.getAttribute('POSITION').getArray());
  const nor = new Float32Array(p.getAttribute('NORMAL').getArray());
  const objetivo = Math.floor((indices.length * parte) / 3) * 3;
  const [nuevos] = MeshoptSimplifier.simplifyWithAttributes(indices, pos, 3, nor, 3, [0.4, 0.4, 0.4], null, objetivo, error, ['Permissive', 'Prune', 'ErrorAbsolute']);
  i.setArray(nuevos);
}

let antes = 0;
let despues = 0;
for (const nodo of raiz.listNodes()) {
  const malla = nodo.getMesh();
  if (!malla) continue;
  if (QUITAR.test(nodo.getName())) { nodo.dispose(); continue; }
  const [parte, error] = DETALLE[nodo.getName().replace(/^rim_.*/, 'rim')] ?? [0.5, 0.004];
  for (const p of malla.listPrimitives()) {
    for (const s of p.listSemantics()) if (!/^(POSITION|NORMAL)$/.test(s)) p.setAttribute(s, null);
    let nombre = DESTINO[p.getMaterial().getName()] ?? 'interior';
    if (nodo.getName() === 'brakes') nombre = 'freno';
    if (nodo.getName() === 'lights') nombre = 'faros';
    if (nodo.getName() === 'leds') nombre = 'led';
    p.setMaterial(material(nombre));
    weldPrimitive(p);
    antes += p.getIndices().getCount() / 3;
    simplificar(p, parte, error);
    despues += p.getIndices().getCount() / 3;
  }
}
await doc.transform(prune(), dedup());
// Dentro de cada grupo (carrocería y cada rueda), una sola malla por material.
for (const grupo of raiz.listNodes().filter((n) => !n.getMesh() && n.listChildren().some((c) => c.getMesh()))) {
  for (const h of grupo.listChildren()) {
    if (!h.getMesh()) continue;
    const m = h.getMesh().listParents().filter((x) => x.propertyType === 'Node').length > 1 ? h.getMesh().clone() : h.getMesh();
    if (m !== h.getMesh()) { m.listPrimitives().forEach((p) => { const c = p.clone(); m.removePrimitive(p); for (const s of c.listSemantics()) c.setAttribute(s, c.getAttribute(s).clone()); m.addPrimitive(c); }); h.setMesh(m); }
    transformMesh(m, h.getMatrix());
    h.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
}
await doc.transform(join({ keepNamed: false }), prune({ keepLeaves: false }), meshopt({ encoder: MeshoptEncoder, level: 'high' }), unpartition());
await io.write(salida, doc);
console.log(`Triángulos: ${Math.round(antes)} → ${Math.round(despues)}`);
