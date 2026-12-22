import type { Entrada } from '../controles/entrada';
import { ENTRADA_NULA } from '../controles/entrada';
import { CARRERA, CARRETERA, COCHE, NITRO, tiempoPorControl } from '../datos/ajustes';
import { crearAzar, limitar } from '../nucleo/util';
import { Trafico, type Vehiculo } from '../trafico/trafico';
import { crearCoche, moverCoche, type Coche } from '../vehiculo/coche';

export type Estado = 'salida' | 'corriendo' | 'choque' | 'fin';
export type Motivo = 'tiempo' | 'reintentos';

export type Suceso =
  | { tipo: 'adelante' }
  | { tipo: 'control'; numero: number; tiempo: number }
  | { tipo: 'roce'; contrario: boolean; tiempo: number }
  | { tipo: 'toque'; fuerza: number; lado: number }
  | { tipo: 'valla'; fuerza: number; lado: number }
  | { tipo: 'choque' }
  | { tipo: 'reaparicion' }
  | { tipo: 'fin'; motivo: Motivo };

/** Reglas de una partida completa. No sabe nada de gráficos ni de teclado. */
export class Partida {
  coche: Coche = crearCoche();
  readonly trafico: Trafico;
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
  private sucesos: Suceso[] = [];
  private sinToque = 0;
  private esperaRecolocar = 0;

  constructor(semilla: number) {
    this.trafico = new Trafico(crearAzar(semilla));
    this.trafico.reiniciar(0);
  }

  get siguienteControl(): number {
    return (this.controles + 1) * CARRERA.distanciaControl;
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
        // El tráfico espera quieto: no se aleja antes de empezar.
        this.congelar();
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
        this.coche.v = Math.max(0, this.coche.v - 30 * dt);
        moverCoche(this.coche, ENTRADA_NULA, dt * 0.45);
        this.trafico.mover(this.coche, dt * 0.45);
        if (this.espera <= 0) this.reaparecer();
        break;
      case 'fin':
        // El coche se detiene solo mientras se muestra el resultado.
        moverCoche(this.coche, { ...ENTRADA_NULA, freno: this.coche.v > 0.5 ? 0.4 : 0 }, dt);
        this.trafico.mover(this.coche, dt);
        this.detenerTrasTrafico();
        break;
    }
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
    moverCoche(c, entrada, dt);
    this.trafico.mover(c, dt);
    this.tiempoJugado += dt;
    // La inmunidad no acaba mientras el coche esté encima de otro.
    if (this.inmunidad > dt || !this.trafico.vehiculos.some((t) => this.solape(t).hay)) this.inmunidad = Math.max(0, this.inmunidad - dt);
    this.sinToque = Math.max(0, this.sinToque - dt);
    this.esperaRecolocar = Math.max(0, this.esperaRecolocar - dt);
    this.distancia = Math.max(this.distancia, c.s);
    this.velocidadPunta = Math.max(this.velocidadPunta, c.v);
    if (c.golpeValla > 2) this.sucesos.push({ tipo: 'valla', fuerza: c.golpeValla, lado: Math.sign(c.x) });

    this.cargarNitro(dt);
    this.comprobarTrafico();
    if (this.estado !== 'corriendo') return;

    while (c.s >= this.siguienteControl) {
      this.controles++;
      const tiempo = tiempoPorControl(this.controles);
      this.tiempo += tiempo;
      this.sucesos.push({ tipo: 'control', numero: this.controles, tiempo });
    }
    this.tiempo = Math.max(0, this.tiempo - dt);
    if (this.tiempo === 0) this.terminar('tiempo');
  }

  private cargarNitro(dt: number) {
    const c = this.coche;
    this.enContrario = c.x < -0.9 && !c.enArcen && c.v > 28;
    this.enRebufo = c.v > 20 && !c.enArcen && this.trafico.vehiculos.some((t) => {
      const d = t.s - c.s - t.semiLargo - COCHE.semiLargo;
      return t.sentido === 1 && d > 1 && d < 28 && Math.abs(t.x - c.x) < 1.2;
    });
    if (c.nitroActivo) return;
    let carga = 0;
    if (c.derrapando) carga += NITRO.derrapePorSegundo;
    if (this.enContrario) carga += NITRO.contrarioPorSegundo;
    if (this.enRebufo) carga += NITRO.rebufoPorSegundo;
    c.nitro = Math.min(1, c.nitro + carga * dt);
  }

  /** Cuánto se pisan el jugador y otro vehículo, a lo largo y a lo ancho. */
  private solape(t: Vehiculo) {
    const c = this.coche;
    const angulo = Math.abs(c.rumbo + c.derrape);
    // Margen a favor del jugador: el choque ocurre algo después de tocarse.
    const semiAncho = 0.92 * (COCHE.semiAncho * Math.cos(angulo) + 0.6 * COCHE.semiLargo * Math.sin(angulo));
    const semiLargo = 0.95 * COCHE.semiLargo;
    const largo = semiLargo + t.semiLargo - Math.abs(t.s - c.s);
    const ancho = semiAncho + t.semiAncho - Math.abs(t.x - c.x);
    return { largo, ancho, hay: largo > 0 && ancho > 0 };
  }

  private comprobarTrafico() {
    if (this.inmunidad > 0) return;
    const c = this.coche;
    for (const t of this.trafico.vehiculos) {
      const encima = this.solape(t);
      if (encima.hay) {
        this.contacto(t, encima.largo, encima.ancho);
        if (this.estado !== 'corriendo') return;
      } else if (t.sPrevia > c.sPrevia && t.s <= c.s && c.v > 28 && !c.enArcen && this.sinToque === 0) {
        const separacion = Math.abs(t.x - c.x) - COCHE.semiAncho - t.semiAncho;
        if (separacion < 1.25) {
          const contrario = t.sentido === -1;
          this.roces++;
          c.nitro = Math.min(1, c.nitro + (contrario ? NITRO.porRoceContrario : NITRO.porRoce));
          const tiempo = contrario ? CARRERA.tiempoPorRoceContrario : CARRERA.tiempoPorRoce;
          this.tiempo += tiempo;
          this.sucesos.push({ tipo: 'roce', contrario, tiempo });
        }
      }
    }
  }

  private contacto(t: Vehiculo, encimaS: number, encimaX: number) {
    const c = this.coche;
    const lado = Math.sign(t.x - c.x) || 1;
    const cierre = Math.abs(c.v - t.v * t.sentido);
    // A mucha velocidad decide solo el ancho pisado: así el mismo golpe da siempre el mismo resultado.
    const lateral = encimaX < (t.sentido === 1 ? 0.55 : 0.4) && (encimaX < encimaS || cierre > 11);
    // Si le alcanzan por detrás no es culpa del jugador: nunca le cuesta un reintento.
    const porDetras = t.sentido === 1 && t.s < c.s && t.v > c.v;
    if (!lateral && !porDetras && cierre > 11) {
      this.chocar(t, lado);
      return;
    }
    if (lateral) {
      // Toque de costado: separa los coches y resta algo de velocidad.
      c.x -= lado * encimaX;
      c.vx = -lado * Math.max(2.5, Math.abs(c.vx) * 0.4);
      c.rumbo = limitar(c.rumbo, -0.05, 0.05);
      if (this.sinToque === 0) c.v *= t.sentido === 1 ? 0.92 : 0.82;
    } else if (t.s > c.s) {
      c.s -= encimaS;
      c.v = Math.min(c.v, t.v * t.sentido - 1.5);
    } else {
      t.v = Math.max(0, Math.min(t.v, c.v * t.sentido - 1));
      t.s -= encimaS;
    }
    if (this.sinToque === 0) this.sucesos.push({ tipo: 'toque', fuerza: cierre, lado });
    this.sinToque = 0.6;
  }

  private chocar(t: Vehiculo, lado: number) {
    // El otro vehículo se queda en el sitio durante la escena.
    t.v = t.vDeseada = 0;
    this.coche.s = Math.min(this.coche.s, this.coche.sPrevia);
    this.estado = 'choque';
    this.espera = CARRERA.duracionChoque;
    this.ladoChoque = -lado;
    this.reintentos--;
    this.coche.v = 0;
    this.coche.nitroActivo = false;
    this.sucesos.push({ tipo: 'choque' });
  }

  private reaparecer() {
    if (this.reintentos <= 0) {
      this.terminar('reintentos');
      return;
    }
    this.estado = 'corriendo';
    this.colocar(this.controles * CARRERA.distanciaControl, CARRERA.velocidadReaparicion);
    this.trafico.reiniciar(this.coche.s);
    this.sucesos.push({ tipo: 'reaparicion' });
  }

  /** Carril de nuestro sentido con más sitio alrededor; el exterior si da igual. */
  private carrilLibre(): number {
    const sitio = (x: number) => Math.min(60, ...this.trafico.vehiculos
      .filter((t) => t.x === x).map((t) => Math.abs(t.s - this.coche.s) - t.semiLargo));
    const [interior, exterior] = CARRETERA.carrilesPropios;
    return sitio(interior) > sitio(exterior) ? interior : exterior;
  }

  private detenerTrasTrafico() {
    for (const t of this.trafico.vehiculos) {
      const encima = this.solape(t);
      if (!encima.hay || t.s < this.coche.s) continue;
      this.coche.s -= encima.largo;
      this.coche.v = Math.max(0, Math.min(this.coche.v, t.v * t.sentido));
      if (t.sentido === -1) t.v = 0;
    }
  }

  private colocar(s: number, v: number, x: number = CARRETERA.carrilesPropios[1]) {
    const nitro = this.coche.nitro;
    this.coche = crearCoche(s, x);
    this.coche.v = v;
    this.coche.nitro = nitro;
    this.inmunidad = CARRERA.inmunidad;
  }

  private terminar(motivo: Motivo) {
    this.estado = 'fin';
    this.motivo = motivo;
    this.coche.nitroActivo = false;
    this.sucesos.push({ tipo: 'fin', motivo });
  }

  private congelar() {
    for (const t of this.trafico.vehiculos) t.sPrevia = t.s;
    this.coche.sPrevia = this.coche.s;
    this.coche.xPrevia = this.coche.x;
  }
}

