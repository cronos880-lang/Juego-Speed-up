import { describe, expect, it } from 'vitest';
import { Partida, type Suceso } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { CARRERA, PASO_FISICA as DT, TRAFICO } from '../src/datos/ajustes';
import { Bucle } from '../src/nucleo/bucle';
import { ResolucionDinamica } from '../src/nucleo/resolucion';
import { MODELOS, type Vehiculo } from '../src/trafico/trafico';

const correr = (p: Partida, segundos: number, entrada: () => Parameters<Partida['avanzar']>[0]) => {
  const sucesos: Suceso[] = [];
  for (let i = 0; i < segundos / DT; i++) {
    p.avanzar(entrada(), DT);
    sucesos.push(...p.recogerSucesos());
  }
  return sucesos;
};
const iniciada = (semilla = 1) => {
  const p = new Partida(semilla);
  correr(p, CARRERA.cuentaAtras + 0.1, () => ENTRADA_NULA);
  p.trafico.vehiculos = [];
  return p;
};
const vehiculo = (p: Partida, datos: Partial<Vehiculo>): Vehiculo => {
  const t: Vehiculo = {
    id: 9999, modelo: 'turismo', sentido: 1, s: p.coche.s + 40, sPrevia: p.coche.s + 40, x: p.coche.x,
    v: 25, vDeseada: 25, color: 0, ...MODELOS.turismo, ...datos,
  };
  t.sPrevia = t.s;
  p.trafico.vehiculos = [t];
  return t;
};

describe('partida', () => {
  it('no deja salir antes de la cuenta de 3', () => {
    const p = new Partida(1);
    correr(p, 2.5, () => ({ ...ENTRADA_NULA, gas: 1 }));
    expect(p.estado).toBe('salida');
    expect(p.coche.s).toBe(0);
    expect(p.tiempo).toBe(CARRERA.tiempoInicial);
  });

  it('termina al agotarse el tiempo', () => {
    const p = iniciada();
    const s = correr(p, CARRERA.tiempoInicial + 1, () => ENTRADA_NULA);
    expect(p.estado).toBe('fin');
    expect(p.motivo).toBe('tiempo');
    expect(s.filter((x) => x.tipo === 'fin')).toHaveLength(1);
  });

  it('pasar un control da tiempo una sola vez', () => {
    const p = iniciada();
    p.coche.s = CARRERA.distanciaControl - 1;
    p.coche.v = 40;
    const s = correr(p, 0.2, () => ENTRADA_NULA);
    expect(s.filter((x) => x.tipo === 'control')).toHaveLength(1);
    expect(p.tiempo).toBeGreaterThan(CARRERA.tiempoInicial + 20);
  });

  it('un golpe fuerte devuelve al último control y gasta un reintento', () => {
    const p = iniciada();
    p.controles = 2;
    p.coche.s = 2 * CARRERA.distanciaControl + 500;
    p.coche.v = 65;
    vehiculo(p, { s: p.coche.s + 5 });
    const s = correr(p, CARRERA.duracionChoque + 0.2, () => ENTRADA_NULA);
    expect(s.map((x) => x.tipo)).toContain('choque');
    expect(p.estado).toBe('corriendo');
    expect(p.reintentos).toBe(CARRERA.reintentos - 1);
    expect(p.coche.s).toBeLessThan(2 * CARRERA.distanciaControl + 30);
    expect(p.controles).toBe(2);
  });

  it('sin reintentos se acaba la partida', () => {
    const p = iniciada();
    p.reintentos = 1;
    p.coche.v = 65;
    vehiculo(p, { s: p.coche.s + 5, sentido: -1 });
    correr(p, CARRERA.duracionChoque + 0.2, () => ENTRADA_NULA);
    expect(p.motivo).toBe('reintentos');
  });

  it('un toque lateral no es un choque', () => {
    const p = iniciada();
    p.coche.v = 50;
    vehiculo(p, { s: p.coche.s + 1, x: p.coche.x - 1.6 });
    const s = correr(p, 0.1, () => ENTRADA_NULA);
    expect(p.estado).toBe('corriendo');
    expect(s.map((x) => x.tipo)).toContain('toque');
  });

  it('pasar cerca de un coche carga nitro; pasar lejos, no', () => {
    for (const [dx, esperado] of [[2.4, 1], [3.6, 0]] as const) {
      const p = iniciada();
      p.coche.v = 60;
      p.coche.nitro = 0;
      vehiculo(p, { s: p.coche.s + 12, x: p.coche.x - dx });
      correr(p, 1, () => ENTRADA_NULA);
      expect(p.roces).toBe(esperado);
      expect(p.coche.nitro > 0.1).toBe(esperado === 1);
    }
  });

  it('un coche parado en el carril no recibe un choque por detrás', () => {
    const p = iniciada(4);
    correr(p, 30, () => ENTRADA_NULA);
    expect(p.reintentos).toBe(CARRERA.reintentos);
  });

  it('el mismo golpe da siempre el mismo resultado', () => {
    for (const sentido of [1, -1] as const) {
      for (const [solape, choque] of [[0.2, false], [0.8, true]] as const) {
        for (let i = 0; i < 40; i++) {
          const p = iniciada();
          p.coche.v = 60;
          vehiculo(p, { sentido, s: p.coche.s + 30 + i * 0.035, x: p.coche.x - (0.92 * 0.95 + 0.92 - solape) });
          correr(p, 1.2, () => ENTRADA_NULA);
          expect(p.reintentos < CARRERA.reintentos).toBe(choque);
        }
      }
    }
  });

  it('frenar con un coche detrás no cuesta un reintento', () => {
    for (const separacion of [6, 10, 20, 32]) {
      const p = iniciada();
      p.coche.v = 28;
      vehiculo(p, { s: p.coche.s - separacion, v: 28, vDeseada: 28 });
      correr(p, 4, () => ({ ...ENTRADA_NULA, freno: p.coche.v > 0.5 ? 1 : 0 }));
      expect(p.reintentos).toBe(CARRERA.reintentos);
    }
  });

  it('R no libra de un choque y nunca deja el coche encima de otro', () => {
    const p = iniciada();
    p.coche.v = 60;
    p.recolocar();
    expect(p.inmunidad).toBe(0);
    for (const d of [-20, -6, 0, 4, 9, 20, 38]) {
      const q = iniciada();
      q.coche.v = 3;
      vehiculo(q, { s: q.coche.s + d, x: 5.4, modelo: 'camion', ...MODELOS.camion });
      q.recolocar();
      if (Math.abs(d) < 20) expect(q.coche.x).toBe(1.8);
      let antes = q.coche.s;
      correr(q, 6, () => {
        expect(q.coche.s).toBeGreaterThan(antes - 0.5);
        antes = q.coche.s;
        return ENTRADA_NULA;
      });
      expect(q.reintentos).toBe(CARRERA.reintentos);
    }
  });
});

describe('resolución dinámica', () => {
  const probar = (fps: (escala: number) => number, segundos = 60) => {
    const r = new ResolucionDinamica();
    for (let t = 0; t < segundos;) { const dt = 1 / fps(r.escala); r.medir(dt); t += dt; }
    return r.escala;
  };
  it('baja si la gráfica no llega, y no si el freno es otro', () => {
    expect(probar(() => 60)).toBe(1);
    expect(probar((e) => 40 / e ** 1.5)).toBeLessThan(0.9);
    expect(probar(() => 30, 40)).toBe(1);
    expect(probar(() => 50, 40)).toBe(1);
  });
});

describe('tráfico', () => {
  it('siempre queda un carril libre en cada sentido, a cualquier velocidad', () => {
    for (let semilla = 1; semilla <= 12; semilla++) {
      const p = new Partida(semilla);
      for (let i = 0; i < 90 / DT; i++) {
        p.trafico.mover(p.coche, DT);
        p.coche.s += (semilla % 4) * 28 * DT;
        p.coche.v = (semilla % 4) * 28;
        p.coche.x = 40;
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
    }
  });

  it('el tráfico nuevo aparece lejos del jugador', () => {
    const p = new Partida(3);
    p.coche.v = 60;
    const vistos = new Set(p.trafico.vehiculos.map((t) => t.id));
    for (let i = 0; i < 60 / DT; i++) {
      p.coche.s += 60 * DT;
      p.trafico.mover(p.coche, DT);
      for (const t of p.trafico.vehiculos) {
        if (vistos.has(t.id)) continue;
        vistos.add(t.id);
        expect(t.s - p.coche.s).toBeGreaterThan(TRAFICO.alcance - 30);
      }
    }
  });
});

describe('bucle', () => {
  it('da los mismos pasos a 30, 60 o 144 imágenes por segundo', () => {
    for (const fps of [30, 60, 144]) {
      const b = new Bucle(DT);
      let pasos = 0;
      for (let i = 0; i < fps * 5; i++) {
        const resto = b.avanzar(1 / fps, () => pasos++);
        expect(resto).toBeGreaterThanOrEqual(0);
        expect(resto).toBeLessThan(1);
      }
      expect(Math.abs(pasos - 600)).toBeLessThanOrEqual(1);
    }
  });
});
