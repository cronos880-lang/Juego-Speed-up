import { describe, expect, it } from 'vitest';
import {
  gananciasBanco, medirPico, medirRms, renderizarTodo, RPM_MAX, RPM_MIN,
} from '../src/audio/sintesis';
import { buscarMarca, MOTORES, TOMAS, tomasMotor, type NombreMotor } from '../src/audio/grabaciones';
import { guionMuestra, Sonido, type EstadoSonido } from '../src/audio/sonido';

const inicio = performance.now();
const trozos: number[] = [];
const trabajo = renderizarTodo();
let paso = trabajo.next();
for (let antes = inicio; !paso.done; paso = trabajo.next()) {
  trozos.push(performance.now() - antes);
  antes = performance.now();
}
const tardanza = performance.now() - inicio;
const banco = paso.value;
const bucles: [string, Float32Array][] = [['ruido', banco.ruido], ['tierra', banco.tierra], ['chirrido', banco.chirrido]];
const sueltos: [string, Float32Array][] = [
  ['grave', banco.grave], ...banco.pasadas.map((d): [string, Float32Array] => ['pasada', d]), ['encendido', banco.encendido], ['alivio', banco.alivio],
];

describe('síntesis', () => {
  it('ningún sonido tiene valores rotos ni satura', () => {
    for (const [nombre, x] of [...bucles, ...sueltos]) {
      expect(x.every(Number.isFinite), nombre).toBe(true);
      expect(medirPico(x), nombre).toBeLessThanOrEqual(0.96);
      expect(medirRms(x), nombre).toBeGreaterThan(0.02);
    }
  });

  it('los bucles enlazan el final con el principio sin salto', () => {
    for (const [nombre, x] of bucles) {
      const n = x.length;
      const pasos = Array.from(x, (v, i) => Math.abs(x[(i + 1) % n]! - v)).sort((a, b) => a - b);
      // El salto de la unión y el cambio de pendiente, como los de cualquier otro punto.
      expect(Math.abs(x[0]! - x[n - 1]!), nombre).toBeLessThanOrEqual(pasos[Math.floor(n * 0.999)]!);
      const curva = (i: number) => Math.abs(x[(i + 1) % n]! - 2 * x[i % n]! + x[(i - 1 + n) % n]!);
      const curvas = Array.from(x, (_, i) => curva(i)).sort((a, b) => a - b);
      expect(Math.max(curva(0), curva(n - 1)), nombre).toBeLessThanOrEqual(curvas[Math.floor(n * 0.999)]!);
    }
  });

  it('los bucles no tienen componente continua y los sonidos sueltos terminan en silencio', () => {
    for (const [nombre, x] of bucles) expect(Math.abs(x.reduce((s, v) => s + v, 0) / x.length), nombre).toBeLessThan(1e-4);
    for (const [nombre, x] of sueltos) {
      expect(Math.abs(x[0]!), nombre).toBeLessThan(0.001);
      expect(Math.abs(x[x.length - 1]!), nombre).toBeLessThan(0.001);
    }
  });

  it('se fabrica deprisa, por trozos cortos y con poca memoria', () => {
    // Límites holgados: en los ordenadores de pruebas compartidos el tiempo varía mucho.
    expect(tardanza).toBeLessThan(3000);
    expect(trozos.sort((a, b) => a - b)[Math.floor(trozos.length / 2)]).toBeLessThan(60);
    expect([...bucles, ...sueltos].reduce((s, [, x]) => s + x.byteLength, 0)).toBeLessThan(12e6);
  });
});

const motores = Object.keys(MOTORES) as NombreMotor[];
const juegos = motores.flatMap((m) => (['con', 'sin'] as const).map((carga) => ({ m, carga, rpm: tomasMotor(m, carga).map((x) => x.rpm) })));

describe('grabaciones', () => {
  it('hay motor de ralentí a corte con y sin gas, y variantes de cada golpe', () => {
    for (const { m, carga, rpm } of juegos) {
      expect(rpm[0]).toBe(900);
      expect(rpm.length, m).toBeGreaterThanOrEqual(carga === 'con' ? 6 : 4);
      // Ninguna grabación se estira tanto que cambie de carácter.
      rpm.slice(2).forEach((v, i) => expect(v / rpm[i + 1]!, m).toBeLessThan(1.75));
      expect(RPM_MAX / rpm.at(-1)!, m).toBeLessThan(carga === 'con' ? 1.1 : 1.8);
    }
    for (const tipo of ['choque', 'toque', 'valla']) expect(Object.keys(TOMAS.efectos).filter((n) => n.startsWith(tipo)).length).toBeGreaterThanOrEqual(3);
  });

  it('las tomas no se pisan y se cortan en puntos exactos con cualquier tarjeta', () => {
    for (const pista of Object.values(TOMAS)) Object.values(pista).sort((a, b) => a.desde - b.desde).forEach((t, i, l) => {
      if (i) expect(t.desde).toBeGreaterThan(l[i - 1]!.desde + l[i - 1]!.dura + 0.1);
      for (const muestreo of [44100, 48000]) expect((t.dura * muestreo) % 1).toBeCloseTo(0, 6);
    });
  });

  it('encuentra el chasquido aunque el navegador añada silencio', () => {
    const x = new Float32Array(48000);
    x[3505] = -0.8;
    x[3506] = 0.3;
    x[20000] = 1;
    expect(buscarMarca(x, 48000)).toBe(3505);
  });
});

describe('mezcla de regímenes', () => {
  it('mantiene la potencia y nunca se calla entre 900 y 7800 rpm', () => {
    for (const { rpm: regimenes } of juegos) {
      const g = new Float32Array(regimenes.length);
      for (let rpm = RPM_MIN; rpm <= RPM_MAX; rpm += 10) {
        gananciasBanco(rpm, regimenes, g);
        expect(g.reduce((s, v) => s + v * v, 0)).toBeCloseTo(1, 5);
        expect(g.filter((v) => v > 1e-6).length).toBeLessThanOrEqual(2);
        expect(Math.min(...g)).toBeGreaterThanOrEqual(0);
      }
      regimenes.forEach((rpm, i) => expect(gananciasBanco(rpm, regimenes, g)[i]).toBeCloseTo(1, 5));
      expect(gananciasBanco(0, regimenes, g)[0]).toBeCloseTo(1);
      expect(gananciasBanco(20000, regimenes, g).at(-1)).toBeCloseTo(1);
    }
  });
});

it('la muestra del menú recorre el motor sin salirse de sus vueltas', () => {
  for (let t = 0; t < 7; t += 0.02) {
    const [rpm, gas] = guionMuestra(t);
    expect(rpm).toBeGreaterThanOrEqual(RPM_MIN);
    expect(rpm).toBeLessThanOrEqual(RPM_MAX);
    expect(gas >= 0 && gas <= 1).toBe(true);
  }
});

describe('Sonido sin tarjeta de audio', () => {
  it('acepta cualquier llamada antes y después de activar sin fallar', () => {
    const e: EstadoSonido = { dt: 1 / 60, rpm: 900, carga: 1, v: 50, nitro: true, deslizamiento: 1, enTierra: false, rozando: 1, camaraDentro: false, tunel: 0, lento: false };
    const s = new Sonido();
    const usar = () => {
      s.actualizar(e);
      s.cambioMarcha(true);
      s.golpe('choque', 40, 1);
      s.pasada(-1, true);
      s.aviso('victoria');
      s.pausar();
      s.motor = 'grave';
      s.conRival = true;
      s.probarMotor();
      s.callarMuestra();
      s.reanudar();
      s.conRival = false;
    };
    expect(() => { usar(); s.activar(); s.activar(); usar(); }).not.toThrow();
    s.volumen = 3;
    expect(s.volumen).toBe(1);
    s.volumen = 0.4;
    expect(s.volumen).toBe(0.4);
    s.volumen = NaN;
    expect(s.volumen).toBe(0.4);
  });

  it('no falla si el navegador se niega a crear el audio', () => {
    const g = globalThis as { AudioContext?: unknown };
    g.AudioContext = class { constructor() { throw new Error('bloqueado'); } };
    try {
      expect(() => { const s = new Sonido(); s.activar(); s.activar(); s.pausar(); s.reanudar(); }).not.toThrow();
    } finally {
      delete g.AudioContext;
    }
  });
});
