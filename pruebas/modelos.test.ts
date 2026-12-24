import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import llantas from '../src/datos/llantas.json';
import { COCHES, type NombreCoche } from '../src/vehiculo/coches';

interface Glb { asset: { copyright?: string }; nodes: { name: string; mesh?: number }[]; meshes: { primitives: { attributes: Record<string, number>; material: number }[] }[]; materials: { name: string }[]; accessors: { type: string; componentType: number; normalized?: boolean }[] }
function abrir(nombre: string): Glb {
  const b = readFileSync(`src/recursos/coches/${nombre}.glb`);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Glb;
}

describe('Modelos de los deportivos', () => {
  for (const nombre of Object.keys(COCHES) as NombreCoche[]) it(nombre, () => {
    const g = abrir(nombre);
    // El autor viaja dentro de cada archivo.
    expect(g.asset.copyright).toBeTruthy();
    for (const pieza of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr', 'lejos', 'coche-pintura', 'coche-pilotos', 'coche-faros']) expect(g.nodes.map((n) => n.name)).toContain(pieza);
    // Sin la luz calculada en cada vértice, los materiales nuevos saldrían negros.
    for (const m of g.meshes) for (const p of m.primitives) {
      const c = g.accessors[p.attributes.COLOR_0!];
      expect(c, g.materials[p.material]!.name).toMatchObject({ componentType: 5121, normalized: true });
    }
    const { radio, anillos } = llantas[nombre];
    expect(radio).toBeGreaterThan(COCHES[nombre].radio * 0.6);
    expect(radio).toBeLessThan(COCHES[nombre].radio);
    // Los radios nunca tapan más que el anillo entero, y en el borde hay aro.
    for (const [claro = 0, oscuro = 0] of anillos) expect(claro + oscuro).toBeLessThanOrEqual(1.01);
    expect(anillos.at(-2)!.slice(0, 2).reduce((a, b) => a + b)).toBeGreaterThan(0.6);
  });
});
