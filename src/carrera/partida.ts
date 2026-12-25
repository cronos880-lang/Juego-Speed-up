import type { Entrada } from '../controles/entrada';
import { ENTRADA_NULA } from '../controles/entrada';
import { CARRERA, CARRETERA, COCHE, DUELO, NITRO, NIVELES, tiempoPorControl, type NombreNivel } from '../datos/ajustes';
import { crearAzar, limitar } from '../nucleo/util';
import { Trafico, type Vehiculo } from '../trafico/trafico';
import { Mundo } from '../fisica/mundo';
import { PILOTOS, type Piloto } from '../rivales/pilotos';
import { Rival } from '../rivales/rival';
import { Coche } from '../vehiculo/coche';
import { RECTO, type Trazado } from '../trazado/trazado';
import { clasificar, encimados, separar, solape } from './contacto';

export type Estado = 'salida' | 'corriendo' | 'choque' | 'fin';
/** `tiempo`: llegar lo más lejos posible. `carrera`: contra uno o varios rivales, hasta la meta. */
export type Modo = 'tiempo' | 'carrera';
/** `perdida`: otro ganó hace mucho y la carrera se da por terminada. */
export type Motivo = 'tiempo' | 'reintentos' | 'meta' | 'perdida';

export type Suceso =
  | { tipo: 'adelante' }
  | { tipo: 'control'; numero: number; tiempo: number }
  | { tipo: 'roce'; contrario: boolean; tiempo: number; lado: number }
  | { tipo: 'toque'; fuerza: number; lado: number }
  | { tipo: 'valla'; fuerza: number; lado: number }
  | { tipo: 'choque'; fuerza: number; lado: number }
  | { tipo: 'reaparicion' }
  | { tipo: 'puesto'; puesto: number; antes: number; quien: Piloto }
  | { tipo: 'rivalChoque'; rival: Rival }
  | { tipo: 'rivalMeta'; rival: Rival; puesto: number }
  | { tipo: 'fin'; motivo: Motivo };

/** Una línea de la clasificación. Sin piloto, es el jugador. */
export interface Clasificado { piloto: Piloto | null; s: number; llegada: number | null }

/** Reglas de una partida completa. No sabe nada de gráficos ni de teclado. */
export class Partida {
  private readonly mundo: Mundo;
  readonly coche: Coche;
  readonly trafico: Trafico;
  readonly rivales: readonly Rival[] = [];
  /** 1 si va primero. Solo cuenta en carrera. */
  puesto = 1;
  /** Orden en que han cruzado la meta; `null` es el jugador. */
  private readonly enMeta: (Piloto | null)[] = [];
  /** Segundos de carrera del jugador al cruzar la meta, aunque sea dando vueltas. */
  llegada: number | null = null;
  /** Cómo quedó la carrera en el instante de terminar: metros de ventaja sobre el siguiente y segundos perdidos con el primero. */
  final = { ventaja: 0, retraso: 0 };
  estado: Estado = 'salida';
  motivo: Motivo | null = null;
  tiempo: number = CARRERA.tiempoInicial;
  tiempoJugado = 0;
  /** Segundos que quedan de la fase actual (cuenta de salida o choque). */
  espera: number = CARRERA.cuentaAtras;
  reintentos: number = CARRERA.reintentos;
  controles = 0;
  distancia = 0;
  velocidadPunta = 0;
  roces = 0;
  inmunidad = 0;
  enContrario = false;
  enRebufo = false;
  /** Lado hacia el que gira el coche al chocar. */
  ladoChoque = 1;
  /** Vehículos que se están rozando de costado: ese contacto ya no puede acabar en choque. */
  private readonly rozados = new Set<number>();
  /** Vehículos con los que el jugador se está empujando de verdad. */
  private readonly empujando = new Set<number>();
  private sucesos: Suceso[] = [];
  private sinToque = 0;
  private sinValla = 0;
  private esperaRecolocar = 0;
  /** Rivales que van por delante. */
  private readonly delante = new Set<Rival>();
  /** Falso mientras el jugador atraviesa a los demás corredores. */
  private solido = true;
  /** Segundos desde que terminó: los que faltan por llegar siguen corriendo. */
  private despues = 0;

  constructor(semilla: number, readonly modo: Modo = 'tiempo', nivel: NombreNivel = 'dificil', readonly trazado: Trazado = RECTO, rivales = 1) {
    this.mundo = new Mundo(trazado);
    this.coche = new Coche(this.mundo);
    this.trafico = new Trafico(crearAzar(semilla), this.mundo);
    if (modo === 'carrera') {
      // El jugador sale el último, por el carril exterior; los mejores, delante.
      const [interior, exterior] = CARRETERA.parrilla;
      this.rivales = PILOTOS.slice(0, rivales).map((piloto, i, todos) => {
        const hueco = todos.length - i;
        return new Rival(this.mundo, crearAzar((semilla ^ 0x5bd1e995) + i * 7919),
          { s: Math.floor(hueco / 2) * DUELO.fila, x: hueco % 2 ? interior : exterior }, NIVELES[nivel], piloto);
      });
      for (const r of this.rivales) if (r.coche.s > 2.5) this.delante.add(r);
      this.puesto = this.delante.size + 1;
    }
    this.trafico.reiniciar(0);
  }

  /** La memoria de la física se devuelve a mano al empezar otra partida. */
  liberar() { this.mundo.liberar(); }

  /** El primero de los rivales, si los hay. */
  get rival(): Rival | null { return this.rivales[0] ?? null; }

  get siguienteControl(): number {
    return (this.controles + 1) * CARRERA.distanciaControl;
  }

  /** Arco que se ve en la carretera: la meta, o el control más cercano (el recién pasado mientras no quede atrás). */
  get arco(): number {
    if (this.modo === 'carrera') return DUELO.meta;
    const anterior = this.controles * CARRERA.distanciaControl;
    return this.controles > 0 && this.coche.s - anterior < 14 ? anterior : this.siguienteControl;
  }

  /** Todos, del primero al último: antes los que han llegado y después según por dónde van. Cuadra siempre con `puesto`. */
  clasificacion(): Clasificado[] {
    const orden = (a: Clasificado, b: Clasificado) => {
      if (a.llegada !== b.llegada) return (a.llegada ?? Infinity) - (b.llegada ?? Infinity);
      return a.llegada === null ? b.s - a.s : this.enMeta.indexOf(a.piloto) - this.enMeta.indexOf(b.piloto);
    };
    const lista = (rivales: readonly Rival[]) => rivales.map((r) => ({ piloto: r.piloto, s: r.coche.s, llegada: r.llegada }));
    const jugador: Clasificado = { piloto: null, s: this.coche.s, llegada: this.llegada };
    if (this.llegada !== null) return [jugador, ...lista(this.rivales)].sort(orden);
    return [...lista(this.rivales.filter((r) => this.delante.has(r))).sort(orden), jugador, ...lista(this.rivales.filter((r) => !this.delante.has(r))).sort(orden)];
  }

  /** A quién persigue el jugador; si va primero, quién le sigue. */
  get siguiente(): { rival: Rival; metros: number } | null {
    let mejor: Rival | null = null;
    const primero = this.puesto === 1;
    for (const r of this.rivales) {
      if (r.llegada !== null || this.delante.has(r) === primero) continue;
      if (!mejor || (primero ? r.coche.s > mejor.coche.s : r.coche.s < mejor.coche.s)) mejor = r;
    }
    return mejor && { rival: mejor, metros: mejor.coche.s - this.coche.s };
  }

  /** Segundos para llegar antes de que se cierre la carrera, si otro ya la ha ganado. */
  get margen(): number | null {
    const llegada = this.rivales.reduce<number | null>((m, r) => (r.llegada === null ? m : Math.min(r.llegada, m ?? Infinity)), null);
    return llegada === null || this.llegada !== null || this.estado === 'fin' ? null : Math.max(0, llegada + DUELO.margenFinal - this.tiempoJugado);
  }

  /** Entrega lo ocurrido desde la última lectura. */
  recogerSucesos(): Suceso[] {
    const lista = this.sucesos;
    this.sucesos = [];
    return lista;
  }

  avanzar(entrada: Entrada, dt: number): void {
    switch (this.estado) {
      case 'salida':
        this.espera -= dt;
        // El tráfico espera quieto: no se aleja antes de empezar. El motor sí se puede acelerar.
        this.congelar();
        this.coche.motor.actualizar(0, entrada.gas, false, dt);
        for (const [i, r] of this.rivales.entries()) r.esperar(dt, this.espera + i * 0.37);
        if (this.espera <= 0) {
          this.estado = 'corriendo';
          this.sucesos.push({ tipo: 'adelante' });
        }
        break;
      case 'corriendo':
        this.correr(entrada, dt);
        break;
      case 'choque':
        this.espera -= dt;
        this.simular(null, dt * CARRERA.camaraLenta);
        // En carrera, el reloj no se para por chocar.
        if (this.rival) this.tiempoJugado += dt * CARRERA.camaraLenta;
        if (this.espera <= 0) this.reaparecer();
        break;
      case 'fin':
        // El coche se detiene solo mientras se muestra el resultado.
        for (const t of this.trafico.vehiculos) if (Math.abs(t.s - this.coche.s) < 40) this.trafico.hacerSolido(t, true);
        this.simular({ ...ENTRADA_NULA, freno: this.coche.v > 0.5 ? 0.4 : 0 }, dt);
        this.despues += dt;
        break;
    }
  }

  /** Un paso de física completo. Sin entrada, el coche va sin control. */
  private simular(entrada: Entrada | null, dt: number) {
    if (entrada) this.coche.conducir(entrada, dt);
    else this.coche.soltar(dt);
    const { rivales } = this;
    if (rivales.length) this.solidificar(this.inmunidad === 0 && (this.solido || !rivales.some((r) => encimados(this.coche, r.coche))));
    for (const r of rivales) r.conducir(this.coche, !this.solido, this.trafico, dt, rivales.length > 1 ? rivales.filter((o) => o !== r) : []);
    this.trafico.mover(this.coche, dt, rivales.map((r) => r.coche));
    this.mundo.avanzar(dt);
    this.coche.leer(dt);
    this.trafico.leer();
    // Si dos cruzan en el mismo paso, llega antes el que va por delante.
    for (const r of [...rivales].sort((a, b) => b.coche.s - a.coche.s)) {
      if (r.leer(this.trafico, dt)) this.sucesos.push({ tipo: 'rivalChoque', rival: r });
      if (r.llegada !== null || r.coche.s < DUELO.meta) continue;
      const puesto = 1 + rivales.filter((o) => o.llegada !== null).length;
      r.llegada = this.tiempoJugado + this.despues;
      // El primero se para más lejos: nadie tiene que esquivar a uno ya parado.
      r.parada = DUELO.meta + 180 + 40 * (rivales.length - puesto);
      this.enMeta.push(r.piloto);
      if (this.estado !== 'fin' && this.llegada === null) this.sucesos.push({ tipo: 'rivalMeta', rival: r, puesto });
    }
    if (rivales.length && this.llegada === null && this.estado !== 'fin' && this.coche.s >= DUELO.meta) {
      // El puesto se decide aquí, en la línea.
      const llegada = this.llegada = this.tiempoJugado;
      const antes = rivales.filter((r) => r.llegada !== null && (r.llegada < llegada || r.coche.s >= this.coche.s));
      this.puesto = antes.length + 1;
      this.enMeta.splice(antes.length, 0, null);
      this.final.ventaja = this.coche.s - Math.max(...rivales.map((r) => r.coche.s));
      this.final.retraso = llegada - Math.min(llegada, ...antes.map((r) => r.llegada!));
    }
  }

  private solidificar(si: boolean) {
    if (si === this.solido) return;
    this.solido = si;
    this.coche.hacerSolido(si);
  }

  /** Vuelve al carril (tecla R). Solo si hace falta: no sirve para librarse de un choque. */
  recolocar(): void {
    if (this.estado !== 'corriendo' || this.esperaRecolocar > 0) return;
    if (Math.abs(this.coche.v) >= 8 && !this.coche.enTierra) return;
    this.esperaRecolocar = 3;
    this.colocar(this.coche.s, Math.min(Math.max(this.coche.v, 0) * 0.5, CARRERA.velocidadReaparicion), this.carrilLibre());
  }

  private correr(entrada: Entrada, dt: number) {
    const c = this.coche;
    this.simular(entrada, dt);
    this.tiempoJugado += dt;
    // La inmunidad no acaba mientras el coche esté encima de otro.
    if (this.inmunidad > dt || !this.trafico.vehiculos.some((t) => solape(this.coche, t).hay)) this.inmunidad = Math.max(0, this.inmunidad - dt);
    this.sinToque = Math.max(0, this.sinToque - dt);
    this.esperaRecolocar = Math.max(0, this.esperaRecolocar - dt);
    this.distancia = Math.max(this.distancia, c.s);
    this.velocidadPunta = Math.max(this.velocidadPunta, c.v);
    this.sinValla = Math.max(0, this.sinValla - dt);
    if (c.golpeValla > 1.5 && this.sinValla === 0) {
      this.sinValla = 0.15;
      this.sucesos.push({ tipo: 'valla', fuerza: c.golpeValla, lado: Math.sign(c.x) });
    }

    this.cargarNitro(dt);
    this.comprobarTrafico();
    if (this.estado !== 'corriendo') return;
    if (this.rival) {
      this.correrCarrera();
      return;
    }

    while (c.s >= this.siguienteControl) {
      this.controles++;
      const tiempo = tiempoPorControl(this.controles);
      this.tiempo += tiempo;
      this.sucesos.push({ tipo: 'control', numero: this.controles, tiempo });
    }
    this.tiempo = Math.max(0, this.tiempo - dt);
    if (this.tiempo === 0) this.terminar('tiempo');
  }

  private correrCarrera() {
    const c = this.coche;
    const tocado = c.golpe > 1 && this.sinToque === 0
      ? this.rivales.find(({ coche: r }) => Math.abs(r.s - c.s) < COCHE.semiLargo * 2 + 1 && Math.abs(r.x - c.x) < COCHE.semiAncho * 2 + 0.8) : undefined;
    if (tocado) {
      this.sinToque = 0.4;
      this.sucesos.push({ tipo: 'toque', fuerza: c.golpe * 2, lado: Math.sign(tocado.coche.x - c.x) || 1 });
    }
    if (this.llegada !== null) {
      this.terminar('meta');
      return;
    }
    // Hacen falta unos metros de ventaja: en paralelo el puesto no baila.
    let quien: Rival | undefined;
    for (const r of this.rivales) {
      const ventaja = c.s - r.coche.s;
      const iba = this.delante.has(r);
      const va = r.llegada !== null || (iba ? ventaja <= 2.5 : ventaja < -2.5);
      if (va === iba) continue;
      if (va) this.delante.add(r); else this.delante.delete(r);
      if (r.llegada === null) quien = r;
    }
    const antes = this.puesto;
    this.puesto = this.delante.size + 1;
    if (quien && this.puesto !== antes && this.tiempoJugado > 3) this.sucesos.push({ tipo: 'puesto', puesto: this.puesto, antes, quien: quien.piloto });
    if (this.margen === 0) this.terminar('perdida');
  }

  private cargarNitro(dt: number) {
    const c = this.coche;
    this.enContrario = c.x < -0.9 && !c.enArcen && c.v > 28;
    const delante = [...this.trafico.vehiculos, ...this.rivales.map((r) => r.obstaculo)];
    this.enRebufo = c.v > 20 && !c.enArcen && delante.some((t) => {
      const d = t.s - c.s - t.semiLargo - COCHE.semiLargo;
      return t.sentido === 1 && d > 1 && d < 28 && Math.abs(t.x - c.x) < 1.2;
    });
    if (c.nitroActivo) return;
    let carga = 0;
    // Solo premia un derrape de verdad: cruzado y con velocidad.
    if (c.derrapando) carga += NITRO.derrapePorSegundo * limitar(Math.abs(c.derrape) / 0.45, 0, 1) * limitar((c.v - 18) / 14, 0, 1);
    if (this.enContrario) carga += NITRO.contrarioPorSegundo;
    if (this.enRebufo) carga += NITRO.rebufoPorSegundo;
    c.nitro = Math.min(1, c.nitro + carga * dt);
  }

  private comprobarTrafico() {
    const c = this.coche;
    for (const t of this.trafico.vehiculos) {
      const encima = solape(c, t);
      if (this.inmunidad > 0) {
        this.trafico.hacerSolido(t, false);
        continue;
      }
      if (t.fisico?.solido) {
        const separados = encima.largo < -0.6 || encima.ancho < -0.4;
        if (this.empujando.has(t.id) && !separados) continue; // Se empujan: lo resuelve la física hasta que se separan.
        this.empujando.delete(t.id);
        // Solo sigue sólido por el accidente de un rival si el jugador no va a tocarlo: con él mandan las reglas de siempre.
        const llega = encima.ancho > -0.8 && encima.largo > -Math.max(3, Math.abs(c.v - t.v * t.sentido) * 0.1);
        if (llega || !this.rivales.some((r) => r.golpea(t))) this.trafico.hacerSolido(t, false);
      }
      if (!encima.hay) this.rozados.delete(t.id);
      if (encima.hay) {
        this.contacto(t, encima);
        if (this.estado !== 'corriendo') return;
      } else if (t.sPrevia > c.sPrevia && t.s <= c.s && c.v > 28 && !c.enArcen && this.sinToque === 0) {
        const separacion = Math.abs(t.x - c.x) - COCHE.semiAncho - t.semiAncho;
        if (separacion < CARRETERA.roce) {
          const contrario = t.sentido === -1;
          this.roces++;
          c.nitro = Math.min(1, c.nitro + (contrario ? NITRO.porRoceContrario : NITRO.porRoce));
          const tiempo = this.rival ? 0 : contrario ? CARRERA.tiempoPorRoceContrario : CARRERA.tiempoPorRoce;
          this.tiempo += tiempo;
          this.sucesos.push({ tipo: 'roce', contrario, tiempo, lado: Math.sign(t.x - c.x) });
        }
      }
    }
  }

  private contacto(t: Vehiculo, encima: { largo: number; ancho: number }) {
    const c = this.coche;
    const lado = Math.sign(t.x - c.x) || 1;
    const cierre = Math.abs(c.v - t.v * t.sentido);
    const tipo = clasificar(c, t, encima, this.rozados.has(t.id));
    if (tipo === 'choque') {
      this.chocar(t, lado, cierre);
      return;
    }
    if (tipo === 'lateral') {
      separar(this.trafico, c, t, encima.ancho, this.sinToque === 0);
      this.rozados.add(t.id);
    } else {
      // Golpe flojo por delante o por detrás: se empujan de verdad.
      this.trafico.hacerSolido(t, true);
      this.empujando.add(t.id);
    }
    if (this.sinToque === 0) this.sucesos.push({ tipo: 'toque', fuerza: cierre, lado });
    this.sinToque = 0.6;
  }

  private chocar(t: Vehiculo, lado: number, cierre: number) {
    // Desde aquí la física decide cómo acaba: todos los coches cercanos son sólidos.
    for (const o of this.trafico.vehiculos) if (Math.abs(o.s - this.coche.s) < 90) this.trafico.hacerSolido(o, true);
    if (t.fisico) t.fisico.averiado = true;
    this.coche.volar(-lado, Math.min(cierre, 60));
    this.estado = 'choque';
    this.espera = CARRERA.duracionChoque;
    this.ladoChoque = -lado;
    // En carrera chocar cuesta tiempo, no reintentos.
    if (!this.rival) this.reintentos--;
    this.sucesos.push({ tipo: 'choque', fuerza: cierre, lado });
  }

  private reaparecer() {
    if (this.llegada !== null) {
      this.terminar('meta');
      return;
    }
    if (this.reintentos <= 0) {
      this.terminar('reintentos');
      return;
    }
    this.estado = 'corriendo';
    if (this.rival) {
      // En carrera se sigue desde donde se ha chocado, con el mismo tráfico.
      this.colocar(this.coche.s, CARRERA.velocidadReaparicion, this.carrilLibre());
      this.sucesos.push({ tipo: 'reaparicion' });
      return;
    }
    this.colocar(this.controles * CARRERA.distanciaControl, CARRERA.velocidadReaparicion);
    this.trafico.reiniciar(this.coche.s);
    this.sucesos.push({ tipo: 'reaparicion' });
  }

  /** Carril de nuestro sentido con más sitio alrededor; el exterior si da igual. */
  private carrilLibre(): number {
    const sitio = (x: number) => Math.min(60, ...this.trafico.vehiculos
      .filter((t) => Math.abs(t.x - x) < 1.6).map((t) => Math.abs(t.s - this.coche.s) - t.semiLargo));
    const [interior, exterior] = CARRETERA.carrilesPropios;
    return sitio(interior) > sitio(exterior) ? interior : exterior;
  }

  private colocar(s: number, v: number, x: number = CARRETERA.carrilesPropios[1]) {
    this.coche.colocar(s, x, v);
    this.rozados.clear();
    this.empujando.clear();
    this.inmunidad = CARRERA.inmunidad;
  }

  private terminar(motivo: Motivo) {
    this.estado = 'fin';
    this.motivo = motivo;
    if (this.llegada !== null) {
      // Si cruzó dando vueltas, el reloj ha seguido: los que faltan cuentan desde ahí.
      this.despues = this.tiempoJugado - this.llegada;
      this.tiempoJugado = this.llegada;
    }
    this.coche.nitroActivo = false;
    this.sucesos.push({ tipo: 'fin', motivo });
  }

  private congelar() {
    for (const t of this.trafico.vehiculos) t.sPrevia = t.s;
  }
}

