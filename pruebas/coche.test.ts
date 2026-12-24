import { describe, expect, it } from 'vitest';
import { ENTRADA_NULA, type Entrada } from '../src/controles/entrada';
import { giroProgresivo } from '../src/controles/teclado';
import { CARRETERA, COCHE, MOTOR, PASO_FISICA as DT } from '../src/datos/ajustes';
import { Mundo, orientacion, prepararFisica } from '../src/fisica/mundo';
import { Coche } from '../src/vehiculo/coche';

await prepararFisica();
const mundos = new WeakMap<Coche, Mundo>();
const crearCoche = (s = 0, x = 5.4) => {
  const m = new Mundo();
  const c = new Coche(m, s, x);
  mundos.set(c, m);
  return c;
};
const moverCoche = (c: Coche, e: Entrada, dt: number) => {
  c.conducir(e, dt);
  mundos.get(c)!.avanzar(dt);
  c.leer(dt);
};

const simular = (c: Coche, e: Partial<typeof ENTRADA_NULA>, segundos: number) => {
  for (let i = 0; i < segundos / DT; i++) moverCoche(c, { ...ENTRADA_NULA, ...e }, DT);
  return c;
};

describe('coche', () => {
  it('acelera hasta su velocidad máxima y no la supera', () => {
    const c = simular(crearCoche(), { gas: 1 }, 4);
    expect(c.v * 3.6).toBeGreaterThan(100);
    simular(c, { gas: 1 }, 30);
    expect(c.v).toBeGreaterThan(COCHE.velocidadMaxima * 0.97);
    expect(c.v).toBeLessThanOrEqual(COCHE.velocidadMaxima);
  });

  it('el nitro da más velocidad, se gasta y luego se vuelve a la normal', () => {
    const c = simular(crearCoche(), { gas: 1 }, 20);
    c.nitro = 1;
    simular(c, { gas: 1, nitro: true }, 3);
    expect(c.v).toBeGreaterThan(COCHE.velocidadMaxima * 1.1);
    simular(c, { gas: 1, nitro: true }, 6);
    expect(c.nitro).toBe(0);
    expect(c.nitroActivo).toBe(false);
    expect(c.v).toBeCloseTo(COCHE.velocidadMaxima, 0);
  });

  it('frena del todo y después da marcha atrás', () => {
    const c = simular(crearCoche(), { gas: 1 }, 10);
    simular(c, { freno: 1 }, 8);
    expect(c.v).toBeCloseTo(-COCHE.marchaAtras, 1);
    simular(c, { gas: 1 }, 2);
    expect(c.v).toBeGreaterThan(0);
  });

  it('gira hacia el lado pedido y se endereza al soltar', () => {
    const c = simular(crearCoche(0, 0), { gas: 1 }, 6);
    simular(c, { gas: 1, giro: 1 }, 0.5);
    expect(c.x).toBeGreaterThan(1);
    simular(c, { gas: 1 }, 2);
    expect(Math.abs(c.rumbo)).toBeLessThan(0.01);
    const x = c.x;
    simular(c, { gas: 1, giro: -1 }, 0.6);
    expect(c.x).toBeLessThan(x);
  });

  it('a fondo gira más rápido que a media velocidad, y frenar en recta con un toque de volante no lo cruza', () => {
    const desvio = (v: number) => {
      const c = crearCoche(0, -8);
      c.v = v;
      simular(c, { gas: 1, giro: 1 }, 0.8);
      return c.vx;
    };
    expect(desvio(COCHE.velocidadMaxima)).toBeGreaterThan(desvio(35) * 1.15);
    const c = crearCoche(0, 0);
    c.v = 60;
    simular(c, { freno: 1, giro: 0.6 }, 0.6);
    expect(c.derrapando).toBe(false);
  });

  it('no gira en parado', () => {
    const c = simular(crearCoche(0, 0), { giro: 1 }, 2);
    expect(c.x).toBeCloseTo(0, 4);
    expect(c.rumbo).toBeCloseTo(0, 6);
  });

  it('nunca atraviesa el quitamiedos, ni con nitro ni derrapando', () => {
    for (const giro of [-1, 1]) {
      for (const frenoMano of [false, true]) {
        const c = crearCoche();
        for (let i = 0; i < 20 / DT; i++) {
          c.nitro = 1;
          moverCoche(c, { giro, gas: 1, freno: 0, nitro: true, frenoMano }, DT);
          expect(Math.abs(c.x)).toBeLessThanOrEqual(CARRETERA.valla - COCHE.semiAncho + 0.08);
          expect(Number.isFinite(c.v + c.s + c.x)).toBe(true);
        }
      }
    }
  });

  it('el derrape cruza el coche y la salida es progresiva', () => {
    const c = simular(crearCoche(0, -4), { gas: 1 }, 8);
    simular(c, { gas: 1, giro: 1, frenoMano: true }, 0.5);
    expect(c.derrapando).toBe(true);
    expect(c.derrape).toBeGreaterThan(0.35);
    const vx = c.vx;
    simular(c, { gas: 1 }, DT * 3);
    expect(Math.abs(c.vx - vx)).toBeLessThan(3);
    simular(c, { gas: 1 }, 1.5);
    expect(Math.abs(c.derrape)).toBeLessThan(0.02);
  });

  it('con una entrada parecida a la del jugador, el derrape se mantiene y se corrige sin tocar la valla', () => {
    const c = simular(crearCoche(0, -5.4), { gas: 1 }, 9);
    simular(c, { gas: 1, giro: 1, frenoMano: true }, 0.35);
    // Suelta el freno de mano: con gas y giro, sigue cruzado.
    simular(c, { gas: 1, giro: 0.5 }, 0.5);
    expect(c.derrapando).toBe(true);
    expect(c.derrape).toBeGreaterThan(0.22);
    const v = c.v;
    // Contravolante breve: sale recto, sin latigazo.
    simular(c, { gas: 1, giro: -0.6 }, 0.25);
    expect(c.derrapando).toBe(false);
    simular(c, { gas: 1 }, 1.2);
    expect(Math.abs(c.derrape)).toBeLessThan(0.04);
    expect(Math.abs(c.vx)).toBeLessThan(1);
    expect(Math.abs(c.x)).toBeLessThan(CARRETERA.bordeAsfalto);
    expect(c.v).toBeGreaterThan(v * 0.9);
  });

  it('insistir en el contravolante cambia el derrape de lado', () => {
    const c = simular(crearCoche(0, -3), { gas: 1 }, 9);
    simular(c, { gas: 1, giro: 1, frenoMano: true }, 0.5);
    simular(c, { gas: 1, giro: -1, frenoMano: true }, 0.8);
    expect(c.derrapando).toBe(true);
    expect(c.derrape).toBeLessThan(-0.3);
  });

  it('el coche tiene peso: se hunde al frenar, se levanta al acelerar y se inclina hacia fuera', () => {
    const c = crearCoche(0, 0);
    simular(c, {}, 1);
    const [d0, , t0] = c.hundimiento;
    expect(Math.abs(d0!)).toBeLessThan(0.005);
    simular(c, { gas: 1 }, 0.8);
    expect(c.hundimiento[2]!).toBeGreaterThan(t0! + 0.01);
    simular(c, { gas: 1 }, 5);
    simular(c, { freno: 1 }, 0.5);
    expect(c.hundimiento[0]!).toBeGreaterThan(d0! + 0.02);
    const g = simular(crearCoche(0, -4), { gas: 1 }, 5);
    simular(g, { gas: 1, giro: 1 }, 0.35);
    expect(g.hundimiento[0]!).toBeGreaterThan(g.hundimiento[1]! + 0.02);
  });

  it('sube y baja de marcha con las revoluciones dentro de lo normal', () => {
    const c = crearCoche();
    const vistas = new Set<number>();
    let cambios = 0;
    let antes = 1;
    for (let i = 0; i < 25 / DT; i++) {
      moverCoche(c, { ...ENTRADA_NULA, gas: 1 }, DT);
      vistas.add(c.motor.marcha);
      if (c.motor.marcha !== antes) { cambios++; antes = c.motor.marcha; }
      expect(c.motor.rpm).toBeGreaterThanOrEqual(MOTOR.ralenti);
      expect(c.motor.rpm).toBeLessThanOrEqual(MOTOR.corte);
    }
    expect(vistas.size).toBe(6);
    expect(cambios).toBe(5);
    simular(c, { freno: 1 }, 2.6);
    expect(c.motor.marcha).toBeLessThan(3);
  });

  it('apoyarse en la valla no levanta el coche ni lo deja clavado, tampoco derrapando', () => {
    for (const lado of [-1, 1]) for (const v of [25, 45, 69]) for (const mano of [false, true]) {
      const c = crearCoche(0, 5 * lado);
      c.v = v;
      let [alto, giro] = [0, 0];
      const e = { ...ENTRADA_NULA, gas: 1, frenoMano: mano };
      for (let i = 0; i < 6 / DT; i++) {
        e.giro = giroProgresivo(e.giro, lado, DT);
        moverCoche(c, e, DT);
        alto = Math.max(alto, c.pose.y);
        giro = Math.max(giro, Math.abs(orientacion(c.pose)));
      }
      if (process.env.VER) console.log('VALLA', lado, v, mano, 'alto', alto.toFixed(2), 'giro', giro.toFixed(2), 'v', c.v.toFixed(1));
      expect(alto).toBeLessThan(0.2);
      expect(giro).toBeLessThan(1.6);
      if (!mano) expect(c.v).toBeGreaterThan(18);
      else expect(c.v).toBeGreaterThan(8);
      mundos.get(c)!.liberar();
    }
  });

  it('un gesto corto de derrape cerca de la valla no lo pone mirando hacia atrás', () => {
    let peor = 0;
    for (const v of [20, 25, 32, 40, 50, 60, 69]) for (const x of [-5, -2, 2, 5]) for (const t of [0.6, 1, 1.5, 2]) {
      const c = crearCoche(0, x);
      c.v = v;
      const e = { ...ENTRADA_NULA };
      for (let i = 0; i < 4.5 / DT; i++) {
        const activo = i * DT < t;
        Object.assign(e, { gas: 1, frenoMano: activo, giro: giroProgresivo(e.giro, activo ? 1 : 0, DT) });
        moverCoche(c, e, DT);
        peor = Math.max(peor, Math.abs(orientacion(c.pose)));
      }
      expect(Math.abs(orientacion(c.pose))).toBeLessThan(0.3);
      mundos.get(c)!.liberar();
    }
    if (process.env.VER) console.log('GESTOS', peor.toFixed(2));
    expect(peor).toBeLessThan(1.7);
  }, 30_000);

  it('la tierra frena', () => {
    const c = simular(crearCoche(), { gas: 1 }, 15);
    c.x = 10.5;
    simular(c, { gas: 1 }, 3);
    expect(c.v).toBeCloseTo(COCHE.velocidadTierra, 0);
  });
});

describe('teclado', () => {
  it('el giro es progresivo y vuelve al centro', () => {
    let g = giroProgresivo(0, 1, 0.1);
    expect(g).toBeGreaterThan(0.2);
    expect(g).toBeLessThan(0.6);
    for (let i = 0; i < 10; i++) g = giroProgresivo(g, 1, 0.1);
    expect(g).toBe(1);
    for (let i = 0; i < 3; i++) g = giroProgresivo(g, 0, 0.1);
    expect(g).toBe(0);
  });
});
