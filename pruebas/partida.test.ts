import { describe, expect, it } from 'vitest';
import { Partida, type Suceso } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { orientacion, prepararFisica } from '../src/fisica/mundo';
import { CARRERA, CARRETERA, PASO_FISICA as DT } from '../src/datos/ajustes';
import { Bucle } from '../src/nucleo/bucle';
import { ResolucionDinamica } from '../src/nucleo/resolucion';
import { MODELOS, type Vehiculo } from '../src/trafico/trafico';

await prepararFisica();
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
    id: 9999, modelo: 'mazda6', sentido: 1, s: p.coche.s + 40, sPrevia: p.coche.s + 40, x: p.coche.x,
    v: 25, vDeseada: 25, color: 0, ...MODELOS.mazda6, ...datos,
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
      if (Math.abs(d) < 20) expect(q.coche.x).toBeCloseTo(1.8, 3);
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
  it('un tirón suelto no cambia la nitidez', () => {
    const r = new ResolucionDinamica();
    let cambios = 0;
    // Uno cada diez segundos, de los que antes la dejaban a la mitad.
    for (let i = 0; i < 60 * 60; i++) if (r.medir(i % 600 === 300 ? 0.2 : 1 / 60)) cambios++;
    expect(r.escala).toBe(1);
    expect(cambios).toBe(0);
  });
  it('no baja si quien no llega es el procesador', () => {
    const r = new ResolucionDinamica();
    for (let t = 0; t < 30; t += 0.1) r.medir(0.1, 60);
    expect(r.escala).toBe(1);
  });
  it('si bajar no sirve, no lo prueba sin parar', () => {
    const r = new ResolucionDinamica();
    let cambios = 0;
    for (let t = 0; t < 120; t += 0.04) if (r.medir(0.04)) cambios++;
    expect(cambios).toBeLessThan(13);
  });
  it('no se queda atascada al pasar de una zona ligera a otra pesada', () => {
    // La mitad del trabajo no depende de la resolución, como en un ordenador de verdad.
    const r = new ResolucionDinamica();
    const fps = (carga: number) => Math.min(60, 1000 / (carga * (0.35 + 0.65 * r.escala ** 2)));
    const lento: number[] = [];
    for (let t = 0; t < 180;) {
      const carga = [17.5, 40, 22][Math.floor(t / 20) % 3]!;
      const dt = 1 / fps(carga);
      if (t % 20 > 4) lento.push(fps(carga));
      r.medir(dt);
      t += dt;
    }
    expect(Math.min(...lento)).toBeGreaterThan(44);
  });
  it('sigue bajando si el paisaje se vuelve más pesado mientras prueba', () => {
    let t = 0;
    const carga = () => 1 + Math.min(t / 6, 1);
    const r = new ResolucionDinamica();
    let final = 0;
    for (; t < 25;) { final = 62 / carga() / r.escala ** 1.8; const dt = 1 / Math.min(final, 60); r.medir(dt); t += dt; }
    expect(final).toBeGreaterThan(52);
  });
});

describe('golpes', () => {
  it('un golpe por detrás empuja al otro coche y los dos siguen', () => {
    const p = iniciada();
    p.coche.v = 31;
    const t = vehiculo(p, { s: p.coche.s + 12, v: 25 });
    let rapida = 0;
    const s = correr(p, 3, () => { rapida = Math.max(rapida, t.v); return { ...ENTRADA_NULA, gas: 0.2 }; });
    expect(s.map((x) => x.tipo)).toContain('toque');
    expect(rapida).toBeGreaterThan(26);
    expect(p.estado).toBe('corriendo');
    expect(p.coche.s).toBeLessThan(t.s - 3.5);
  });

  it('un turismo rozado se aparta y vuelve a su carril; un camión casi no se mueve', () => {
    const apartado = (modelo: 'mazda6' | 'camion') => {
      const p = iniciada();
      p.coche.x = 1.8 + 0.874 + MODELOS[modelo].semiAncho - 0.3;
      p.coche.v = 50;
      const t = vehiculo(p, { s: p.coche.s + 8, x: 1.8, modelo, ...MODELOS[modelo] });
      let maximo = 0;
      correr(p, 1.2, () => { maximo = Math.max(maximo, Math.abs(t.x - 1.8)); return ENTRADA_NULA; });
      expect(p.reintentos).toBe(CARRERA.reintentos);
      p.coche.v = 25;
      correr(p, 6, () => ENTRADA_NULA);
      expect(Math.abs(t.x - 1.8)).toBeLessThan(0.1);
      return maximo;
    };
    const [turismo, camion] = [apartado('mazda6'), apartado('camion')];
    expect(turismo).toBeGreaterThan(0.25);
    expect(camion).toBeLessThan(turismo * 0.4);
  });

  it('en un choque los dos coches salen despedidos y nada se hunde ni se sale de la carretera', () => {
    for (const [sentido, modelo] of [[1, 'mazda6'], [-1, 'golf2'], [-1, 'trailer'], [1, 'sprinter'], [1, 'deville']] as const) {
      const p = iniciada();
      p.coche.v = 65;
      const t = vehiculo(p, { s: p.coche.s + 12, sentido, modelo, ...MODELOS[modelo] });
      const v0 = t.v * sentido;
      let giro = 0;
      while (p.estado === 'corriendo') p.avanzar(ENTRADA_NULA, DT);
      expect(p.estado).toBe('choque');
      while (p.estado === 'choque') {
        p.avanzar(ENTRADA_NULA, DT);
        if (p.estado !== 'choque') break;
        for (const q of [p.coche.pose, t.fisico!.pose]) {
          expect(q.y).toBeGreaterThan(-0.6);
          expect(q.y).toBeLessThan(6);
          expect(Math.abs(q.x)).toBeLessThan(CARRETERA.valla);
          expect(Number.isFinite(q.s + q.qw)).toBe(true);
        }
        // Al que viene de frente se le para o se le desvía: no lo atraviesa.
        if (sentido === -1) expect(p.coche.s).toBeLessThan(t.s + 1);
        giro = Math.max(giro, Math.abs(orientacion(p.coche.pose)));
      }
      expect(giro, modelo).toBeGreaterThan(0.35);
      expect(Math.abs(t.v * sentido - v0)).toBeGreaterThan(modelo === 'trailer' ? 1 : 5);
      expect(p.coche.pose.qw).toBeCloseTo(1, 5);
      p.liberar();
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

  it('si el ordenador se atasca, no se carga de pasos para recuperar el tiempo', () => {
    let pasos = 0;
    new Bucle(DT).avanzar(0.2, () => pasos++);
    expect(pasos).toBeLessThanOrEqual(6);
  });
});
