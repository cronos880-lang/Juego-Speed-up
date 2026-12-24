import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { Fila, quitar } from '../src/decorado/fila';

describe('filas de decorado', () => {
  const crear = () => new Fila(new THREE.BufferGeometry(), new THREE.Material(), 3, (i, m, azar, tinte, datos) => {
    if (azar() < 0.3) return quitar(m);
    m.setPosition(azar() * 20, i % 7, -azar());
    tinte.setRGB(azar(), 0, 0);
    return void datos.set(i % 5, azar());
  }, 200, { tenir: true, datos: true });
  const foto = (f: Fila) => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    return Array.from({ length: f.malla.count }, (_, i) => {
      f.malla.getMatrixAt(i, m);
      f.malla.getColorAt(i, c);
      const d = f.malla.geometry.getAttribute('datos');
      const e = m.elements;
      return e[5] ? [e[12]!, e[13]!, e[14]! + f.malla.position.z, c.r, d.getX(i), d.getY(i)] : [0];
    });
  };
  it('avanzar poco a poco, a saltos o hacia atrás da lo mismo que empezar allí', () => {
    const f = crear();
    let s = 0;
    for (const paso of [...Array(400).fill(0.9), 7, 31, 500, 0.5, 2, -350, 4, ...Array(900).fill(5.3), 1]) f.actualizar(s += paso as number);
    const g = crear();
    g.actualizar(s);
    const [a, b] = [foto(f), foto(g)];
    a.forEach((x, i) => { expect(x.length).toBe(b[i]!.length); x.forEach((v, k) => expect(v).toBeCloseTo(b[i]![k]!, 2)); });
  });
});
