import { describe, expect, it } from 'vitest';
import { enTunel, pesos } from '../src/ambiente/zonas';
import { alturaTerreno } from '../src/decorado/terreno';
import { COSTA } from '../src/trazado/trazado';

describe('ambientes de la carretera', () => {
  it('suman siempre uno y cambian poco a poco, también al volver a empezar', () => {
    let antes = pesos(-1);
    for (let s = 0; s <= COSTA.largo + 5; s++) {
      const p = pesos(s);
      expect(p.costa + p.ciudad + p.bosque).toBeCloseTo(1, 9);
      for (const z of ['costa', 'ciudad', 'bosque'] as const) expect(Math.abs(p[z] - antes[z])).toBeLessThan(0.02);
      antes = p;
    }
  });

  it('la ciudad empieza y acaba dentro de un túnel, y el bosque también empieza en uno', () => {
    for (let s = 0; s < COSTA.largo; s += 2) {
      const { ciudad } = pesos(s);
      if (ciudad > 0 && ciudad < 1) expect(enTunel(s, -40)).toBe(true);
    }
    expect(pesos(1000).costa).toBe(1);
    expect(pesos(2700).ciudad).toBe(1);
    expect(pesos(4500).bosque).toBe(1);
    expect(pesos(6000).costa).toBe(1);
  });

  it('las curvas del puerto están en el bosque', () => {
    for (const { inicio } of COSTA.cerradas.filter((c) => c.inicio > 4000)) expect(pesos(inicio).bosque).toBe(1);
  });

  it('el terreno nunca tapa la calzada y no da saltos', () => {
    for (let s = 0; s < COSTA.largo; s += 5) {
      for (const x of [-14, -12, 12, 14]) expect(alturaTerreno(x, s)).toBeLessThanOrEqual(-0.03);
      for (const x of [-100, -40, 20, 60, 150]) expect(Math.abs(alturaTerreno(x, s) - alturaTerreno(x, s + 1))).toBeLessThan(1.5);
    }
    for (const x of [-60, 30, 120]) expect(alturaTerreno(x, COSTA.largo)).toBeCloseTo(alturaTerreno(x, 0), 6);
  });

  it('en la ciudad y en el bosque el terreno de la izquierda oculta el mar', () => {
    for (let s = 2320; s < 5250; s += 10) expect(Math.max(alturaTerreno(-150, s), alturaTerreno(-220, s))).toBeGreaterThan(-0.2);
  });
});
