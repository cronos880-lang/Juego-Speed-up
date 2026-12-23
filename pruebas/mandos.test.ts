import { afterEach, describe, expect, it, vi } from 'vitest';
import { juntar, Mandos } from '../src/controles/mandos';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { Calibracion, esPerfil, leerPerfil, PERFIL_MANDO, type Lectura, type Perfil } from '../src/controles/perfil';

const DT = 1 / 60;
const botones = (...pulsados: number[]) => Array.from({ length: 17 }, (_, i) => Number(pulsados.includes(i)));

/** Mantiene una lectura unos segundos. */
const mantener = (c: Calibracion, l: Lectura, s = 0.7) => { for (let t = 0; t < s; t += DT) c.leer(l, DT); };
/** Mueve los ejes poco a poco, como una persona. */
const mover = (c: Calibracion, de: number[], a: number[], s = 0.4) => {
  for (let t = 0; t <= 1; t += DT / s) c.leer({ ejes: de.map((v, i) => v + (a[i]! - v) * t), botones: botones() }, DT);
};

describe('mando normal', () => {
  it('palanca con zona muerta y gatillos graduales', () => {
    const b = botones() as number[];
    b[7] = 0.5;
    const e = leerPerfil(PERFIL_MANDO, { ejes: [0.08, 0], botones: b });
    expect(e.giro).toBe(0);
    expect(e.gas).toBe(0.5);
    expect(leerPerfil(PERFIL_MANDO, { ejes: [-1, 0], botones: botones(0, 2) })).toMatchObject({ giro: -1, nitro: true, frenoMano: true });
    const medio = leerPerfil(PERFIL_MANDO, { ejes: [0.5, 0], botones: b }).giro;
    expect(medio).toBeGreaterThan(0.15);
    expect(medio).toBeLessThan(0.45);
  });

  it('el teclado manda siempre que se use', () => {
    const mando = { ...ENTRADA_NULA, giro: 0.6, gas: 0.4 };
    expect(juntar({ ...ENTRADA_NULA, giro: -1, freno: 1 }, mando)).toMatchObject({ giro: -1, gas: 0.4, freno: 1 });
    expect(juntar(ENTRADA_NULA, mando).giro).toBe(0.6);
    expect(juntar(ENTRADA_NULA, null)).toBe(ENTRADA_NULA);
  });
});

describe('configurar un volante', () => {
  /** Volante en el eje 0; freno en el 1 y gas en el 2, que en reposo marcan 1 y pisados, -1. */
  const aprender = (reposo: number) => {
    const c = new Calibracion(false);
    const [q, izq, der] = [[0.1, reposo, reposo], [-0.5, reposo, reposo], [0.45, reposo, reposo]];
    mantener(c, { ejes: q, botones: botones() }, 0.3);
    mover(c, q, izq); mantener(c, { ejes: izq, botones: botones() });
    mover(c, izq, q); mantener(c, { ejes: [-0.05, reposo, reposo], botones: botones() });
    expect(c.actual?.paso).toBe('derecha'); // Volver al centro no cuenta como girar a la derecha.
    mover(c, q, der); mantener(c, { ejes: der, botones: botones() });
    mover(c, der, [0, reposo, reposo]);
    for (const eje of [2, 1]) {
      const pisado = [0, reposo, reposo];
      pisado[eje] = -reposo;
      mover(c, [0, reposo, reposo], pisado); mantener(c, { ejes: pisado, botones: botones() }, 0.2);
      mover(c, pisado, [0, reposo, reposo]); mantener(c, { ejes: [0, reposo, reposo], botones: botones() });
    }
    expect(c.actual?.paso).toBe('nitro');
    for (const b of [5, 4]) { mantener(c, { ejes: [0, reposo, reposo], botones: botones(b) }, 0.2); mantener(c, { ejes: [0, reposo, reposo], botones: botones() }, 0.2); }
    c.saltar(); c.saltar(); c.saltar();
    expect(c.terminada).toBe(true);
    return c.perfil;
  };

  it('aprende ejes, pedales invertidos y botones', () => {
    for (const reposo of [1, -1]) {
      const p = aprender(reposo);
      expect(esPerfil(JSON.parse(JSON.stringify(p)))).toBe(true);
      const e = (giro: number, freno: number, gas: number, ...b: number[]) => leerPerfil(p, { ejes: [giro, freno, gas], botones: botones(...b) });
      expect({ ...e(0, reposo, reposo), giro: Math.abs(e(0, reposo, reposo).giro) }).toEqual(ENTRADA_NULA);
      expect(e(-0.5, reposo, reposo).giro).toBeCloseTo(-1, 1);
      expect(e(0.45, reposo, reposo).giro).toBeCloseTo(1, 1);
      expect(e(0.225, reposo, reposo).giro).toBeCloseTo(0.5, 1);
      expect(e(0, reposo, -reposo)).toMatchObject({ gas: 1, freno: 0 });
      expect(e(0, -reposo, reposo, 5, 4)).toMatchObject({ gas: 0, freno: 1, nitro: true, frenoMano: true });
    }
  });

  it('un pedal que marcaba 0 sin haberse leído no se confunde con el volante', () => {
    const c = new Calibracion(false);
    c.leer({ ejes: [0, 0, 0], botones: botones(), sinLeer: [true, true, true] }, DT);
    c.leer({ ejes: [0, 0, 0], botones: botones(), sinLeer: [true, true, true] }, DT);
    mantener(c, { ejes: [-0.02, 1, 1], botones: botones() }, 0.6);
    expect(c.actual?.paso).toBe('izquierda');
    mover(c, [-0.02, 1, 1], [-0.6, 1, 1]); mantener(c, { ejes: [-0.6, 1, 1], botones: botones() });
    expect(c.actual?.paso).toBe('derecha');
  });

  it('acepta gatillos que son solo botones', () => {
    const c = new Calibracion(true);
    const quieto = { ejes: [0, 0], botones: botones() };
    mantener(c, quieto, 0.2); mover(c, [0, 0], [-1, 0]); mantener(c, { ejes: [-1, 0], botones: botones() });
    mover(c, [-1, 0], [1, 0]); mantener(c, { ejes: [1, 0], botones: botones() }); mover(c, [1, 0], [0, 0]);
    for (const b of [7, 6]) { mantener(c, { ejes: [0, 0], botones: botones(b) }, 0.4); mantener(c, quieto, 0.9); }
    expect(c.actual?.paso).toBe('nitro');
    expect([c.perfil.gas, c.perfil.freno]).toEqual([{ boton: 7 }, { boton: 6 }]);
  });

  /** Deja la configuración en el paso del acelerador. */
  const hastaGas = (reposo: number[]) => {
    const c = new Calibracion(false);
    const q = (g: number) => [g, ...reposo];
    mantener(c, { ejes: q(0), botones: botones() }, 0.2);
    mover(c, q(0), q(-0.6)); mantener(c, { ejes: q(-0.6), botones: botones() });
    mover(c, q(-0.6), q(0.03)); mantener(c, { ejes: q(0.03), botones: botones() }, 1);
    expect(c.actual?.paso).toBe('derecha'); // La holgura del centro no es el tope derecho.
    mover(c, q(0), q(0.6)); mantener(c, { ejes: q(0.6), botones: botones() }); mover(c, q(0.6), q(0));
    if (reposo[0]) mantener(c, { ejes: q(0), botones: botones() }, 0.2);
    expect(c.actual?.paso).toBe('gas');
    return c;
  };

  it('espera a que se suelte el pedal, aunque se mantenga pisado', () => {
    const c = hastaGas([1]);
    mover(c, [0, 1], [0, -1]); mantener(c, { ejes: [0, -1], botones: botones() }, 2);
    expect(c.actual?.paso).toBe('gas');
    mover(c, [0, -1], [0, 1]); mantener(c, { ejes: [0, 1], botones: botones() });
    expect(c.actual?.paso).toBe('freno');
    expect(c.perfil.gas).toEqual({ eje: 1, reposo: 1, fondo: -1 });
  });

  it('acepta gas y freno en el mismo eje', () => {
    const c = hastaGas([0]);
    for (const a of [-1, -1, 1]) { mover(c, [0, 0], [0, a]); mantener(c, { ejes: [0, a], botones: botones() }); mover(c, [0, a], [0, 0]); mantener(c, { ejes: [0, 0], botones: botones() }); }
    expect(c.actual?.paso).toBe('nitro');
    const e = (v: number) => leerPerfil(c.perfil, { ejes: [0, v], botones: botones() });
    expect(e(0)).toMatchObject({ gas: 0, freno: 0 });
    expect(e(-1)).toMatchObject({ gas: 1, freno: 0 });
    expect(e(1)).toMatchObject({ gas: 0, freno: 1 });
  });

  it('una marcha metida en la palanca no lo bloquea', () => {
    const c = new Calibracion(false);
    mantener(c, { ejes: [0, 1], botones: botones(12) }, 0.2);
    mantener(c, { ejes: [-0.6, 1], botones: botones(12) });
    expect(c.actual?.paso).toBe('derecha');
  });

  it('un pedal que el navegador aún no ha leído no frena ni acelera', () => {
    const p: Perfil = { ...PERFIL_MANDO, gas: { eje: 1, reposo: 1, fondo: -1 }, freno: { eje: 2, reposo: 1, fondo: -1 } };
    expect(leerPerfil(p, { ejes: [0, 0, 0], botones: botones(), sinLeer: [true, true, true] })).toMatchObject({ gas: 0, freno: 0 });
  });

  it.each([true, false])('aprende una cruceta y un pedal que saltan de golpe (sin leer: %s)', (nuevo) => {
    const c = new Calibracion(true);
    const vistos = [!nuevo, !nuevo];
    const en = (ejes: number[], s = 0.7) => { for (let t = 0; t < s; t += DT) { ejes.forEach((v, i) => { vistos[i] ||= v !== 0; }); c.leer({ ejes, botones: botones(), sinLeer: vistos.map((v) => !v) }, DT); } };
    en([0, 0], 0.2);
    for (let i = 0; i < 2 && c.actual?.paso === 'izquierda'; i++) { en([-1, 0]); if (c.actual?.paso === 'izquierda') en([0, 0]); }
    expect(c.actual?.paso).toBe('derecha');
    en([0, 0]); en([1, 0]);
    expect(c.actual?.paso).toBe('gas');
    en([0, 0], 0.3);
    for (let i = 0; i < 2 && c.actual?.paso === 'gas'; i++) { en([0, 1]); en([0, 0]); }
    expect(c.actual?.paso).toBe('freno');
    expect(c.perfil.giro).toMatchObject({ izquierda: -1, derecha: 1, centro: 0 });
    expect(c.perfil.gas).toEqual({ eje: 1, reposo: 0, fondo: 1 });
  });

  it('un gatillo leído por primera vez a media pisada no queda al revés', () => {
    const c = new Calibracion(false);
    const giro = (de: number, a: number, s = 0.7) => { for (let t = 0; t < s; t += DT) c.leer({ ejes: [de + (a - de) * Math.min(1, t / 0.2), 0], botones: botones(), sinLeer: [false, true] }, DT); };
    giro(0, 0, 0.1); giro(0, -0.6, 0.9); giro(-0.6, 0.6, 1); giro(0.6, 0, 0.3);
    const en = (v: number, s: number) => { for (let t = 0; t < s; t += DT) c.leer({ ejes: [0, v], botones: botones(), sinLeer: [false, false] }, DT); };
    en(0.7, 0.03); en(1, 0.8);
    expect(c.actual?.paso).toBe('gas');
    en(-1, 0.8);
    expect(c.actual?.paso).toBe('freno');
    expect(c.perfil.gas).toEqual({ eje: 1, reposo: -1, fondo: 1 });
  });

  it('un perfil estropeado no se usa', () => {
    for (const x of [null, {}, { ...PERFIL_MANDO, gas: {} }, { ...PERFIL_MANDO, giro: { eje: 'a' } }]) expect(esPerfil(x)).toBe(false);
  });
});

describe('varios mandos', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('usa el que se toca, y uno sin configurar no conduce', () => {
    const g = (index: number, mapping: string) => ({ index, id: `m${index}`, mapping, connected: true, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    const lista = [g(0, 'standard'), g(1, '')];
    vi.stubGlobal('window', { addEventListener: () => {} });
    vi.stubGlobal('navigator', { getGamepads: () => lista });
    const ordenes: string[] = [];
    const perfiles: Record<string, Perfil> = {};
    const m = new Mandos(perfiles, (o) => ordenes.push(o), () => {});
    m.sondear(DT);
    expect(m.activo?.index).toBe(0);
    lista[0]!.buttons[9] = { pressed: true, value: 1 };
    lista[0]!.buttons[7] = { pressed: true, value: 0.4 };
    m.sondear(DT); m.sondear(DT);
    expect(m.leer()!.gas).toBe(0.4); // Gatillo a medias, aunque conste como pulsado.
    expect(ordenes).toEqual(['pausa']); // Mantenerlo no repite.
    for (let i = 0; i < 20; i++) { lista[1]!.axes[0]! += 0.03; m.sondear(DT); }
    expect(m.activo?.index).toBe(1); // Un giro lento también cuenta.
    expect(m.leer()).toBeNull();
    perfiles['m1'] = PERFIL_MANDO;
    expect(m.leer()!.giro).toBeGreaterThan(0.2);
  });
});
