import { describe, expect, it } from 'vitest';
import { PASO_FISICA as DT, TRAFICO } from '../src/datos/ajustes';
import { Mundo, prepararFisica } from '../src/fisica/mundo';
import { crearAzar } from '../src/nucleo/util';
import { Trafico } from '../src/trafico/trafico';

await prepararFisica();

/** Tráfico con un jugador que pasa por fuera de la carretera, sin tocar a nadie. */
const soloTrafico = (semilla: number) => {
  const mundo = new Mundo();
  const trafico = new Trafico(crearAzar(semilla), mundo);
  const coche = { s: 0, x: 40, v: 0 };
  trafico.reiniciar(0);
  const paso = () => {
    trafico.mover(coche, DT);
    mundo.centrar(coche.s);
    mundo.avanzar(DT);
    trafico.leer();
    coche.s += coche.v * DT;
  };
  return { mundo, trafico, coche, paso };
};

describe('tráfico', () => {
  it('siempre queda un carril libre en cada sentido, a cualquier velocidad', () => {
    for (let semilla = 1; semilla <= 12; semilla++) {
      const p = soloTrafico(semilla);
      p.coche.v = (semilla % 4) * 28;
      for (let i = 0; i < 90 / DT; i++) {
        p.paso();
        if (i % 30) continue;
        for (const sentido of [1, -1]) {
          const fila = p.trafico.vehiculos.filter((t) => t.sentido === sentido).sort((a, b) => a.s - b.s);
          for (let k = 1; k < fila.length; k++) {
            const hueco = fila[k]!.s - fila[k - 1]!.s - fila[k]!.semiLargo - fila[k - 1]!.semiLargo;
            expect(hueco).toBeGreaterThan(TRAFICO.huecoMinimo * 0.5);
          }
        }
      }
      expect(p.trafico.vehiculos.length).toBeLessThan(40);
      p.mundo.liberar();
    }
  }, 40_000);

  it('el tráfico nuevo aparece lejos del jugador', () => {
    const p = soloTrafico(3);
    p.coche.v = 60;
    const vistos = new Set(p.trafico.vehiculos.map((t) => t.id));
    for (let i = 0; i < 60 / DT; i++) {
      p.paso();
      for (const t of p.trafico.vehiculos) {
        if (vistos.has(t.id)) continue;
        vistos.add(t.id);
        expect(t.s - p.coche.s).toBeGreaterThan(TRAFICO.alcance - 30);
      }
    }
  });
});
