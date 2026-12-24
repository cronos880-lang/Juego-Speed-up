import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { Partida } from '../src/carrera/partida';
import { ENTRADA_NULA } from '../src/controles/entrada';
import { giroProgresivo } from '../src/controles/teclado';
import { COCHE, CARRETERA, DUELO, PASO_FISICA as DT } from '../src/datos/ajustes';
import { prepararFisica } from '../src/fisica/mundo';
import { actualizarTrazado, doblarPunto } from '../src/trazado/doblar';
import { COSTA, RECTO, Trazado } from '../src/trazado/trazado';
import { conducir } from './conductor';

beforeAll(prepararFisica);
const correr = (p: Partida, s: number, x: number, v: number, t: number, e: Partial<typeof ENTRADA_NULA>) => {
  while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, DT);
  p.trafico.mover = () => {};
  p.trafico.vehiculos = [];
  p.coche.colocar(s, x, v);
  for (let i = 0; i < t / DT; i++) p.avanzar({ ...ENTRADA_NULA, ...e }, DT);
  return p.coche;
};

describe('trazado', () => {
  it('rumbo y altura son la suma exacta de curvas y cuestas, sin saltos', () => {
    let [r, h] = [0, 0];
    for (let s = 0; s < COSTA.largo * 1.2; s++) {
      expect(COSTA.rumbo(s)).toBeCloseTo(r, 2);
      expect(COSTA.altura(s)).toBeCloseTo(h, 1);
      r += COSTA.curvatura(s + 0.5);
      h += COSTA.pendiente(s + 0.5);
      if (Math.abs(s - COSTA.largo) < 1) r = COSTA.rumbo(s + 1);
    }
  });

  it('la costa es variada pero razonable', () => {
    let [cerrada, cuesta, giro, bajo, curvas] = [0, 0, 0, 0, 0];
    for (let s = 0; s < COSTA.largo; s++) {
      cerrada = Math.max(cerrada, Math.abs(COSTA.curvatura(s)));
      cuesta = Math.max(cuesta, Math.abs(COSTA.pendiente(s)));
      giro = Math.max(giro, Math.abs(COSTA.rumbo(s)));
      bajo = Math.min(bajo, COSTA.altura(s));
      if (Math.abs(COSTA.curvatura(s)) > 1 / 900) curvas++;
    }
    expect(1 / cerrada).toBeGreaterThan(70);
    expect(1 / cerrada).toBeLessThan(85);
    // Curvas cerradas en las dos zonas de puerto, y solo en ellas.
    expect(COSTA.cerradas).toHaveLength(8);
    for (const c of COSTA.cerradas) expect(COSTA.puerto(c.inicio + 60)).toBeGreaterThan(0.9);
    expect(cuesta).toBeLessThan(0.1);
    expect(cuesta).toBeGreaterThan(0.08);
    expect(giro).toBeLessThan(Math.PI / 3);
    // El mar está siempre por debajo de la carretera.
    expect(bajo).toBeGreaterThanOrEqual(-0.01);
    expect(curvas / COSTA.largo).toBeGreaterThan(0.4);
    // Se sale en recta, y cada vuelta empalma con la siguiente.
    expect(COSTA.curvatura(300)).toBe(0);
    expect(Math.abs(COSTA.curvatura(DUELO.meta))).toBe(0);
    expect(COSTA.rumbo(COSTA.largo - 0.001)).toBeCloseTo(0, 3);
    expect(COSTA.altura(COSTA.largo + 10)).toBeCloseTo(COSTA.altura(10), 5);
  });

  it('bajo el coche la carretera no se mueve, y delante se dobla hacia donde gira', () => {
    const derecha = new Trazado([[2000, 90, 0]]);
    for (const s of [0, 3.7, 950, 1003.2]) {
      actualizarTrazado(derecha, s);
      const aqui = doblarPunto(new THREE.Vector3(2, 0.5, 0));
      expect(aqui.distanceTo(new THREE.Vector3(2, 0.5, 0))).toBeLessThan(1e-6);
    }
    actualizarTrazado(derecha, 900);
    expect(doblarPunto(new THREE.Vector3(0, 0, -200)).x).toBeGreaterThan(10);
    // Un arco: lo que se separa a 200 m es d²/2R.
    expect(doblarPunto(new THREE.Vector3(0, 0, -200)).x).toBeCloseTo((200 ** 2 / 2) * derecha.curvatura(1000), 0);
  });

  it('un punto fijo del camino no tiembla al avanzar', () => {
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let s = 1000; s < 1100; s += 0.7) {
      actualizarTrazado(COSTA, s);
      doblarPunto(a.set(0, 0, -(1200 - s)));
      doblarPunto(b.set(9, 0, -(1200 - s)));
      expect(a.distanceTo(b)).toBeCloseTo(9, 4);
      const lejos = Math.hypot(a.x, a.z);
      actualizarTrazado(COSTA, s + 0.7);
      doblarPunto(a.set(0, 0, -(1200 - s - 0.7)));
      expect(Math.abs(lejos - Math.hypot(a.x, a.z))).toBeLessThan(0.71);
    }
  });
});

describe('cuestas y túneles', () => {
  it('cuesta arriba corre menos que cuesta abajo', () => {
    const punta = (sube: number) => {
      const p = new Partida(1, 'tiempo', 'dificil', new Trazado([[2000, 0, sube]]));
      const v = correr(p, 700, 1.8, 70, 4, { gas: 1 }).v;
      p.liberar();
      return v;
    };
    const [arriba, llano, abajo] = [punta(110), punta(0), punta(-110)];
    expect(llano - arriba).toBeGreaterThan(2);
    expect(abajo - llano).toBeGreaterThan(1);
  });

  it('sabe si se está en un túnel, también en la segunda vuelta', () => {
    for (const [a, b] of COSTA.tuneles) {
      for (const v of [0, COSTA.largo]) {
        expect(COSTA.cubierto(v + (a + b) / 2)).toBe(1);
        expect(COSTA.cubierto(v + a - 5)).toBe(0);
        expect(COSTA.cubierto(v + b + 5)).toBe(0);
        expect(COSTA.tunelCercano(v + a - 300)![0]).toBeCloseTo(v + a, 6);
      }
    }
    // Pasado el último, el siguiente es el primero de la otra vuelta.
    expect(COSTA.tunelCercano(5000)![0]).toBe(COSTA.largo + COSTA.tuneles[0]![0]);
    expect(RECTO.cubierto(500)).toBe(0);
  });
});

describe('conducir en curva', () => {
  const s = 1070;
  it('sin girar, el coche se va hacia fuera de la curva', () => {
    // La curva del metro 900 al 1240 gira a la izquierda.
    expect(COSTA.curvatura(s)).toBeLessThan(0);
    const p = new Partida(1, 'tiempo', 'dificil', COSTA);
    expect(correr(p, 960, 1.8, 60, 1.6, { gas: 1 }).x).toBeGreaterThan(2.8);
    p.liberar();
    const r = new Partida(1, 'tiempo', 'dificil', RECTO);
    expect(correr(r, 960, 1.8, 60, 1.6, { gas: 1 }).x).toBeCloseTo(1.8, 2);
    r.liberar();
  });

  it('un choque en plena curva lanza el coche hacia el lado del golpe', () => {
    const lanzar = (lado: number) => {
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, 1070, 0, 50, 0.01, {});
      c.volar(lado, 50);
      c.soltar(DT);
      const { vx } = { vx: c['cuerpo'].linvel().x };
      p.liberar();
      return vx;
    };
    expect(lanzar(1)).toBeGreaterThan(2);
    expect(lanzar(-1)).toBeLessThan(-2);
  });

  /** Una persona con las teclas: mira cada 0,12 s y pulsa o suelta la flecha, sin medias tintas. */
  const teclear = (desde: number, hasta: number, v0: number, pedales: (c: Partida['coche']) => Partial<typeof ENTRADA_NULA>) => {
    const p = new Partida(1, 'tiempo', 'dificil', COSTA);
    const c = correr(p, desde, 1.8, v0, 0.01, { gas: 1 });
    const r = { fuera: 0, vallas: 0, lento: Infinity, t: 0, patinazo: 0, angulo: 0, chirrido: 0, final: 0 };
    let [giro, tecla, espera] = [0, 0, 0];
    while (c.s < hasta && r.t < 200) {
      if ((espera -= DT) <= 0) {
        espera = 0.12;
        const pide = (2.5 - c.x) * 0.4 - c.vx * 0.22 + c.giroCurva;
        tecla = Math.abs(pide) > 0.35 ? Math.sign(pide) : 0;
      }
      giro = giroProgresivo(giro, tecla, DT);
      p.tiempo = 60;
      const e = { ...ENTRADA_NULA, gas: 1, ...pedales(c), giro };
      if (e.nitro) c.nitro = 1;
      p.avanzar(e, DT);
      r.t += DT;
      r.vallas += p.recogerSucesos().filter((q) => q.tipo === 'valla').length;
      if (Math.abs(c.x) > CARRETERA.arcen) r.fuera += DT;
      r.lento = Math.min(r.lento, c.v * 3.6);
      r.patinazo = Math.max(r.patinazo, c.patinazo);
      r.angulo = Math.max(r.angulo, Math.abs(c.derrape));
      r.chirrido = Math.max(r.chirrido, c.deslizamiento);
    }
    r.final = c.v * 3.6;
    p.liberar();
    if (process.env.VER) console.log(desde, hasta, JSON.stringify(r, (_, x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x)));
    return r;
  };
  /** Frena a tiempo para lo que viene, apurando `veces` la velocidad buena. */
  const frenando = (veces = 1) => (c: Partida['coche']) => {
    const sobra = c.v - c.velocidadCurva * veces;
    return sobra > 0 ? { gas: 0, freno: sobra > 1 ? 1 : 0 } : {};
  };

  it.each([false, true])('las curvas amplias se hacen a fondo, sin pisar el arcén (nitro: %s)', (nitro) => {
    for (const [a, b] of [[380, 2250], [2760, 3950], [5280, 7300]] as const) {
      const r = teclear(a, b, nitro ? 86 : 65, () => ({ nitro }));
      expect(r.fuera).toBe(0);
      expect(r.lento).toBeGreaterThan(nitro ? 270 : 215);
    }
  });

  it('en el puerto conviene frenar: a fondo se va derrapando hasta el arcén y se tarda más', () => {
    const bien = teclear(3850, 5150, 65, frenando());
    const apurado = teclear(3850, 5150, 65, frenando(1.2));
    const fondo = teclear(3850, 5150, 65, () => ({}));
    expect(bien.vallas).toBe(0);
    expect(bien.lento).toBeLessThan(150);
    expect(bien.patinazo).toBeLessThan(0.3);
    expect(apurado.vallas).toBe(0);
    expect(fondo.fuera).toBeGreaterThan(1);
    expect(fondo.lento).toBeLessThan(apurado.lento - 20);
    expect(fondo.t).toBeGreaterThan(apurado.t);
  }, 20000);

  it('entrar algo pasado se salva levantando el pie: el coche se cruza y chirría, pero no se estrella', () => {
    const limite = Math.sqrt(COCHE.agarreGiro / Math.max(...Array.from({ length: 170 }, (_, i) => COSTA.empuje(4020 + i))));
    const entrar = (veces: number, gas: number) => teclear(4035, 4185, limite * veces, (c) => ({ gas: c.v > limite * 0.97 ? gas : 0.6 }));
    const salvado = entrar(1.3, 0);
    expect(salvado.vallas).toBe(0);
    expect(salvado.angulo).toBeGreaterThan(0.1);
    expect(salvado.chirrido).toBeGreaterThan(0.4);
  });

  it('frenar girando en una curva cerrada cruza el coche y lo mete en ella, sin freno de mano', () => {
    const entrar = (freno: number) => {
      let [t0, maximo] = [-1, 0];
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, 3940, 1.8, 65, 0.01, { gas: 1 });
      const e = { ...ENTRADA_NULA };
      let vallas = 0;
      let cruzado = 0;
      let abierto = 0;
      for (let t = 0; t < 4; t += DT) {
        const dentro = COSTA.empuje(c.s + 6) > 0.003;
        if (dentro && t0 < 0) t0 = t;
        const frena = t0 >= 0 && t - t0 < freno;
        Object.assign(e, { giro: giroProgresivo(e.giro, dentro && c.x < 6 ? 1 : 0, DT), freno: Number(frena), gas: Number(!frena) });
        p.tiempo = 60;
        p.avanzar(e, DT);
        vallas += p.recogerSucesos().filter((q) => q.tipo === 'valla').length;
        if (c.derrapando) cruzado += DT;
        maximo = Math.max(maximo, c.derrape);
        abierto = Math.max(abierto, -c.x);
      }
      p.liberar();
      return { vallas, cruzado, maximo, abierto };
    };
    const [bien, sin] = [entrar(0.9), entrar(0)];
    expect(bien.vallas).toBe(0);
    expect(bien.cruzado).toBeGreaterThan(0.6);
    expect(bien.maximo).toBeGreaterThan(0.3);
    // Sin tocar el freno también derrapa, pero se abre mucho más.
    expect(sin.cruzado).toBeGreaterThan(0.6);
    expect(sin.abierto).toBeGreaterThan(bien.abierto + 2);
  });

  it('a 250 en las curvas cerradas el coche derrapa hacia dentro al levantar o con freno de mano, y nunca sigue recto', () => {
    const entrar = (s: number, v: number, pedales: Partial<typeof ENTRADA_NULA>) => {
      const lado = Math.sign(COSTA.empuje(s + 45));
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, s - 5, 1.8, v, 0.01, { gas: 1 });
      let [giro, vallas, maximo] = [0, 0, 0];
      while (c.s < s + 100 && c.v > 5) {
        giro = giroProgresivo(giro, c.x * lado > 4 ? 0 : lado, DT);
        p.tiempo = 60;
        p.avanzar({ ...ENTRADA_NULA, ...pedales, giro }, DT);
        vallas += p.recogerSucesos().filter((q) => q.tipo === 'valla').length;
        maximo = Math.max(maximo, c.derrape * lado);
      }
      p.liberar();
      return { vallas, maximo };
    };
    for (const s of [2330, 2526, 4048, 4284, 4492, 4620, 4848]) {
      for (const [v, pedales] of [[69, {}], [69, { gas: 1, frenoMano: true }], [55, { gas: 1 }]] as const) {
        const r = entrar(s, v, pedales);
        expect(r.vallas, `${s} a ${v}`).toBe(0);
        expect(r.maximo, `${s} a ${v}`).toBeGreaterThan(0.3);
      }
      expect(entrar(s, 69, { gas: 1 }).maximo, `${s} a fondo`).toBeGreaterThan(0.3);
    }
  });

  it('un poco pasado y con el volante a tope no se va abriendo sin derrapar', () => {
    for (const gas of [0, 0.5, 1]) for (const v of [36, 38, 40, 42, 45]) {
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, 4045, 1.8, v, 0.01, { gas: 1 });
      let [giro, abierto] = [0, 0];
      while (c.s < 4150) {
        giro = giroProgresivo(giro, c.x > 4 ? 0 : 1, DT);
        p.tiempo = 60;
        p.avanzar({ ...ENTRADA_NULA, gas, giro }, DT);
        abierto = Math.max(abierto, -c.x);
      }
      p.liberar();
      expect(abierto, `${v} con gas ${gas}`).toBeLessThan(3);
    }
  });

  it('pasado, el coche no se frena de lado mucho más que con el freno, y el derrape no se corta y vuelve a empezar', () => {
    for (const s of [2330, 4048, 4492, 4848]) for (const v of [69, 55]) for (const pedales of [{}, { gas: 1 }, { gas: 1, frenoMano: true }, { freno: 1 }]) {
      const lado = Math.sign(COSTA.empuje(s + 45));
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, s - 5, 1.8, v, 0.01, { gas: 1 });
      let [giro, frenazo, cortes, antes] = [0, 0, 0, false];
      const vs: number[] = [];
      while (c.s < s + 70 && c.v > 16 && Math.abs(c.x) < CARRETERA.arcen - 1) {
        giro = giroProgresivo(giro, c.x * lado > 4 ? 0 : lado, DT);
        p.tiempo = 60;
        p.avanzar({ ...ENTRADA_NULA, ...pedales, giro }, DT);
        vs.push(c.v);
        if (vs.length > 9) frenazo = Math.max(frenazo, (vs.at(-10)! - vs.at(-1)!) / (9 * DT));
        if (antes && !c.derrapando) cortes++;
        antes = c.derrapando;
      }
      p.liberar();
      const caso = `${s} a ${v} ${JSON.stringify(pedales)}`;
      expect(frenazo, caso).toBeLessThan(COCHE.frenada * 1.4);
      expect(cortes, caso).toBeLessThan(2);
    }
  });

  it('salvar una curva con un toque de freno de mano no deja el coche derrapando al acabarla', () => {
    for (const s of [2330, 4048, 4492, 4848]) for (const v of [48, 56]) {
      const lado = Math.sign(COSTA.empuje(s + 45));
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, s, 1.8, v, 0.01, { gas: 1 });
      let [giro, t, derrapo, sobra] = [0, 0, false, 0];
      while (t < 5) {
        giro = giroProgresivo(giro, c.x * lado > 3 ? lado * 0.3 : lado, DT);
        p.tiempo = 60;
        p.avanzar({ ...ENTRADA_NULA, gas: 1, giro, frenoMano: t > 0.2 && t < 0.55 }, DT);
        t += DT;
        derrapo ||= c.derrapando;
        // La curva ya pide menos de lo que dan las ruedas.
        if (c.derrapando && t > 0.55 && Math.abs(COSTA.empuje(c.s)) * c.v * c.v < COCHE.agarreGiro * 0.7) sobra += DT;
      }
      p.liberar();
      expect(derrapo, `${s} a ${v}`).toBe(true);
      expect(sobra, `${s} a ${v}`).toBeLessThan(0.2);
    }
  });

  it('pasado y en la tierra, el suelo y el derrape no se suman hasta parar el coche de golpe', () => {
    for (const s of [2330, 4048, 4492, 4848]) for (const v of [52, 56, 60]) {
      const lado = Math.sign(COSTA.empuje(s + 45));
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, s + 10, 5.4, v, 0.01, { gas: 1 });
      let [giro, t, frenazo] = [0, 0, 0];
      const vs: number[] = [];
      while (t < 4 && Math.abs(c.x) < 9) {
        giro = giroProgresivo(giro, t < 0.3 || (c.x - 5.4) * lado > 2.2 ? 0 : lado, DT);
        p.tiempo = 60;
        p.avanzar({ ...ENTRADA_NULA, gas: 1, giro }, DT);
        t += DT;
        vs.push(c.v);
        if (vs.length > 12) frenazo = Math.max(frenazo, (vs.at(-13)! - vs.at(-1)!) / (12 * DT));
      }
      p.liberar();
      expect(frenazo, `${s} a ${v}`).toBeLessThan(30);
    }
  });

  it('con un gatillo a medias, un poco más de gas no cambia la curva de golpe', () => {
    const abierto = (gas: number) => {
      const p = new Partida(1, 'tiempo', 'dificil', COSTA);
      const c = correr(p, 4045, 1.8, 69, 0.01, { gas: 1 });
      let [giro, lejos] = [0, 0];
      while (c.s < 4150) {
        giro = giroProgresivo(giro, c.x > 4 ? 0 : 1, DT);
        p.tiempo = 60;
        p.avanzar({ ...ENTRADA_NULA, gas, giro }, DT);
        lejos = Math.max(lejos, -c.x);
      }
      p.liberar();
      return lejos;
    };
    for (const g of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) expect(Math.abs(abierto(g + 0.05) - abierto(g)), `gas ${g}`).toBeLessThan(0.8);
  });

  it.each([1, 2, 3])('el rival termina la carrera con curvas sin destrozarse contra la valla (%i)', (semilla) => {
    const p = new Partida(semilla, 'carrera', 'dificil', COSTA);
    let [valla, pasos] = [0, 0];
    while (p.estado !== 'fin' && p.tiempoJugado < 200) {
      p.avanzar(conducir(p, true, false), DT);
      pasos++;
      if (Math.abs(p.rival!.coche.x) > CARRETERA.valla - 1.5) valla++;
      p.recogerSucesos();
    }
    expect(p.motivo).toBe('meta');
    expect(p.rival!.llegada === null || p.rival!.llegada < 140).toBe(true);
    expect(valla / pasos).toBeLessThan(0.04);
    p.liberar();
  }, 20000);
});
