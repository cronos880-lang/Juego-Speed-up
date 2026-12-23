import { describe, expect, it } from 'vitest';
import {
  CILINDROS, gananciasBanco, medirPico, medirRms, MUESTREO, nivelMotor, REGIMENES, renderizarTodo, RPM_MAX, RPM_MIN,
} from '../src/audio/sintesis';
import { Sonido, type EstadoSonido } from '../src/audio/sonido';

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
const motores = [...banco.conCarga.map((b, i) => ({ ...b, i, nombre: `con carga a ${REGIMENES[i]}` })), ...banco.sinCarga.map((b, i) => ({ ...b, i, nombre: `sin carga a ${REGIMENES[i]}` }))];
const bucles: [string, Float32Array][] = [
  ...motores.map((m): [string, Float32Array] => [m.nombre, m.datos]),
  ['ruido', banco.ruido], ['tierra', banco.tierra], ['chirrido', banco.chirrido], ['roce', banco.roce],
];
const sueltos: [string, Float32Array][] = [
  ...banco.petardeos.map((d): [string, Float32Array] => ['petardeo', d]), ['grave', banco.grave], ['valla', banco.valla],
  ...banco.crujidos.map((d): [string, Float32Array] => ['crujido', d]), ...banco.cristales.map((d): [string, Float32Array] => ['cristales', d]),
  ...banco.pasadas.map((d): [string, Float32Array] => ['pasada', d]), ['encendido', banco.encendido], ['alivio', banco.alivio],
];

/** Potencia en una frecuencia exacta del bucle (algoritmo de Goertzel). */
function potencia(x: Float32Array, ciclosPorBucle: number) {
  const c = 2 * Math.cos((2 * Math.PI * ciclosPorBucle) / x.length);
  let a = 0;
  let b = 0;
  for (const v of x) [a, b] = [v + c * a - b, a];
  // Suma a los dos lados del espectro, en la misma escala que la media de cuadrados.
  return (2 * (a * a + b * b - c * a * b)) / x.length ** 2;
}

/** Parte de la energía por encima de una frecuencia: dos pasos altos seguidos de segundo orden. */
function energiaAguda(x: Float32Array, corte: number) {
  const w = (2 * Math.PI * corte) / MUESTREO;
  const c = Math.cos(w);
  const alfa = Math.sin(w) / Math.SQRT2;
  let y = Float64Array.from(x);
  for (let p = 0; p < 2; p++) {
    const s = new Float64Array(y.length);
    for (let i = 0; i < y.length; i++) {
      s[i] = ((1 + c) / 2 * (y[i]! - 2 * (y[i - 1] ?? 0) + (y[i - 2] ?? 0)) + 2 * c * (s[i - 1] ?? 0) - (1 - alfa) * (s[i - 2] ?? 0)) / (1 + alfa);
    }
    y = s;
  }
  return y.slice(500).reduce((s, v) => s + v * v, 0) / x.reduce((s, v) => s + v * v, 0);
}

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

  it('cada régimen explota a la frecuencia que marcan sus vueltas', () => {
    for (const { nombre, datos, rpm, ciclos, i } of motores) {
      expect(Math.abs(rpm / REGIMENES[i]! - 1), nombre).toBeLessThan(0.0005);
      expect((datos.length * rpm) / 120 / MUESTREO, nombre).toBeCloseTo(ciclos, 6);
      const total = medirRms(datos) ** 2;
      // Energía en las órdenes del motor: 4 explosiones por vuelta y sus múltiplos frente a tonos intermedios.
      let explosiones = 0;
      let armonicos = 0;
      let ajenos = 0;
      for (let k = 1; k <= 48; k++) {
        const p = potencia(datos, ciclos * k);
        armonicos += p;
        if (k % CILINDROS === 0) explosiones += p;
        ajenos += potencia(datos, ciclos * k + Math.floor(ciclos / 2));
      }
      expect(armonicos / total, nombre).toBeGreaterThan(0.5);
      expect(explosiones / armonicos, nombre).toBeGreaterThan(0.25);
      expect(ajenos / armonicos, nombre).toBeLessThan(0.05);
      // Y no es un zumbido puro: hay medias órdenes por las diferencias entre cilindros.
      expect((armonicos - explosiones) / armonicos, nombre).toBeGreaterThan(0.01);
    }
  });

  it('el volumen de los regímenes está igualado y crece un poco con las vueltas', () => {
    for (const { nombre, datos, i } of motores) expect(medirRms(datos) / nivelMotor(REGIMENES[i]!), nombre).toBeCloseTo(1, 1);
    for (let i = 1; i < REGIMENES.length; i++) {
      const db = 20 * Math.log10(medirRms(banco.conCarga[i]!.datos) / medirRms(banco.conCarga[i - 1]!.datos));
      expect(db).toBeGreaterThan(0);
      expect(db).toBeLessThan(1);
    }
  });

  it('el motor no chilla: casi nada por encima de 9 kHz', () => {
    for (const { nombre, datos } of motores) expect(10 * Math.log10(energiaAguda(datos, 9000)), nombre).toBeLessThan(-35);
  });

  it('se fabrica deprisa, por trozos cortos y con poca memoria', () => {
    // Límites holgados: en los ordenadores de pruebas compartidos el tiempo varía mucho.
    expect(tardanza).toBeLessThan(3000);
    expect(trozos.sort((a, b) => a - b)[Math.floor(trozos.length / 2)]).toBeLessThan(60);
    expect([...bucles, ...sueltos].reduce((s, [, x]) => s + x.byteLength, 0)).toBeLessThan(12e6);
  });
});

describe('mezcla de regímenes', () => {
  it('mantiene la potencia y nunca se calla entre 900 y 7800 rpm', () => {
    const g = new Float32Array(REGIMENES.length);
    for (let rpm = RPM_MIN; rpm <= RPM_MAX; rpm += 10) {
      gananciasBanco(rpm, g);
      expect(g.reduce((s, v) => s + v * v, 0)).toBeCloseTo(1, 5);
      expect(g.filter((v) => v > 1e-6).length).toBeLessThanOrEqual(2);
      expect(Math.min(...g)).toBeGreaterThanOrEqual(0);
    }
    REGIMENES.forEach((rpm, i) => expect(gananciasBanco(rpm, g)[i]).toBeCloseTo(1, 5));
    expect(gananciasBanco(0, g)[0]).toBeCloseTo(1);
    expect(gananciasBanco(20000, g)[REGIMENES.length - 1]).toBeCloseTo(1);
  });

  it('dos regímenes vecinos sonando a la vez no se anulan', () => {
    const n = MUESTREO / 2;
    for (const lista of [banco.conCarga, banco.sinCarga]) {
      for (let i = 0; i < REGIMENES.length - 1; i++) {
        const rpm = Math.sqrt(REGIMENES[i]! * REGIMENES[i + 1]!);
        const g = gananciasBanco(rpm, new Float32Array(REGIMENES.length));
        const x = new Float32Array(n);
        for (const k of [i, i + 1]) {
          const { datos, rpm: suyo } = lista[k]!;
          for (let j = 0; j < n; j++) x[j]! += datos[Math.floor((j * rpm) / suyo) % datos.length]! * g[k]!;
        }
        const db = 20 * Math.log10(medirRms(x) / nivelMotor(rpm));
        expect(Math.abs(db), `${REGIMENES[i]} con ${REGIMENES[i + 1]}`).toBeLessThan(3);
      }
    }
  });
});

describe('Sonido sin tarjeta de audio', () => {
  it('acepta cualquier llamada antes y después de activar sin fallar', () => {
    const e: EstadoSonido = { dt: 1 / 60, rpm: 900, carga: 1, v: 50, nitro: true, deslizamiento: 1, enTierra: false, rozando: 1, camaraDentro: false, lento: false };
    const s = new Sonido();
    const usar = () => {
      s.actualizar(e);
      s.cambioMarcha(true);
      s.golpe('choque', 40, 1);
      s.pasada(-1, true);
      s.aviso('victoria');
      s.pausar();
      s.reanudar();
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
