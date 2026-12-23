import { clasificar, separar, solape } from '../carrera/contacto';
import { ENTRADA_NULA, type Entrada } from '../controles/entrada';
import { CARRERA, CARRETERA, COCHE, DUELO, NITRO } from '../datos/ajustes';
import type { Mundo } from '../fisica/mundo';
import { limitar, mezclar } from '../nucleo/util';
import type { Trafico, Vehiculo } from '../trafico/trafico';
import { Coche } from '../vehiculo/coche';
import { pilotar, type Obstaculo } from './piloto';

/** Más lejos no se ve y pronto no habría suelo: avanza sin suspensión ni tráfico hasta que vuelve a estar a menos de `DENTRO`. */
const FUERA = 500;
const DENTRO = 470;

/**
 * Oponente con el mismo coche y las mismas reglas físicas que el jugador. Lo lleva un piloto automático que
 * esquiva, adelanta, gasta nitro, cierra el paso y de vez en cuando se despista.
 */
export class Rival {
  readonly coche: Coche;
  /** Cómo lo ven los demás pilotos. */
  readonly obstaculo: Obstaculo = { s: 0, x: 0, v: 0, sentido: 1, semiLargo: COCHE.semiLargo, semiAncho: COCHE.semiAncho };
  entrada: Entrada = ENTRADA_NULA;
  estado: 'corriendo' | 'choque' = 'corriendo';
  /** Segundos que lleva de carrera al cruzar la meta. */
  llegada: number | null = null;
  choques = 0;
  /** Tiempo que le queda atravesando coches tras volver a la carretera. */
  inmunidad = 0;
  private espera = 0;
  private despiste = 0;
  private error: 'recto' | 'abierto' | 'gas' = 'recto';
  private ladoError = 1;
  private hastaDespiste: number;
  private hastaTapar = 0;
  private tapando = 0;
  private quemando = false;
  private sinToque = 0;
  /** Segundos que lleva atascado sin poder avanzar. */
  private parado = 0;
  private solido = true;
  private lejos = false;
  private readonly rozados = new Set<number>();
  private readonly yo: Obstaculo = { s: 0, x: 0, v: 0, sentido: 1, semiLargo: COCHE.semiLargo, semiAncho: COCHE.semiAncho };

  constructor(mundo: Mundo, private readonly azar: () => number, x: number) {
    this.coche = new Coche(mundo, 0, x, false);
    this.hastaDespiste = this.entre(DUELO.entreDespistes) * 0.7;
    this.apuntar();
  }

  private entre([a, b]: readonly [number, number]) { return mezclar(a, b, this.azar()); }

  /** Calentando motores en la salida. */
  esperar(dt: number, espera: number) {
    this.coche.motor.actualizar(0, Math.sin(espera * 7) > 0.1 ? 0.8 : 0, false, dt);
  }

  /** Antes de avanzar el mundo. */
  conducir(jugador: Coche, inmune: boolean, trafico: Trafico, dt: number) {
    const c = this.coche;
    const ventaja = c.s - jugador.s;
    // La inmunidad no acaba mientras esté encima de otro coche.
    if (this.inmunidad > dt || !trafico.vehiculos.some((t) => solape(c, t).hay)) this.inmunidad = Math.max(0, this.inmunidad - dt);
    this.sinToque = Math.max(0, this.sinToque - dt);
    // Al volver a la carretera, ninguno de los dos aparece dentro del otro.
    const encima = Math.abs(ventaja) < COCHE.semiLargo * 2 + 0.3 && Math.abs(c.x - jugador.x) < COCHE.semiAncho * 2 + 0.2;
    const solido = this.solido ? this.inmunidad === 0 && !inmune : this.inmunidad === 0 && !inmune && !encima;
    if (solido !== this.solido) {
      this.solido = solido;
      c.hacerSolido(solido);
    }
    if (this.estado === 'choque') {
      this.espera -= dt;
      c.soltar(dt);
      if (this.espera <= 0) this.volver(trafico);
      return;
    }
    if (Math.abs(ventaja) > (this.lejos ? DENTRO : FUERA)) {
      const terminado = this.llegada !== null;
      this.lejos = true;
      this.entrada = { ...ENTRADA_NULA, gas: terminado ? 0 : 1 };
      this.ajustarRitmo(ventaja);
      // Solo se fija la velocidad: el paso de física ya lo desplaza. Al terminar, se para en el arcén.
      const v = terminado ? Math.max(0, c.v - 14 * dt) : Math.min(c.v + 12 * dt, COCHE.velocidadMaxima * 0.8 * c.ritmo);
      c.colocar(c.s, terminado ? mezclar(c.x, CARRETERA.arcen + 0.6, Math.min(1, dt)) : c.x, v);
      return;
    }
    if (this.lejos) {
      this.lejos = false;
      // Vuelve entre tráfico que no ha visto: no puede aparecer dentro de un coche.
      this.inmunidad = CARRERA.inmunidad;
    }
    // Encerrado detrás de un accidente: hace lo mismo que el jugador con la tecla R.
    this.parado = this.llegada === null && c.v < 2 && this.inmunidad === 0 ? this.parado + dt : 0;
    if (this.parado > 1.6) {
      this.volver(trafico);
      return;
    }
    this.entrada = this.decidir(jugador, ventaja, trafico.vehiculos, dt);
    c.conducir(this.entrada, dt);
  }

  /** Ayuda moderada: escapado levanta un poco el pie, descolgado aprieta. */
  private ajustarRitmo(ventaja: number) {
    this.coche.ritmo = ventaja > 0
      ? mezclar(DUELO.ritmoNormal, DUELO.ritmoEscapado, limitar((ventaja - 10) / DUELO.distanciaAyuda, 0, 1))
      : mezclar(DUELO.ritmoNormal, DUELO.ritmoDescolgado, limitar((-ventaja - 15) / DUELO.distanciaAyuda, 0, 1));
  }

  private decidir(jugador: Coche, ventaja: number, trafico: readonly Vehiculo[], dt: number): Entrada {
    const c = this.coche;
    if (this.llegada !== null) {
      // Ya ha terminado: se aparta y se detiene.
      const giro = limitar(((CARRETERA.arcen + 0.6 - c.x) * 1.6 - c.vx) * 0.15, -1, 1) * limitar(c.v / 10, 0, 1);
      return { ...ENTRADA_NULA, giro, freno: c.v > 0.5 ? 0.35 : 0 };
    }
    this.ajustarRitmo(ventaja);
    const rebufo = trafico.some((t) => t.sentido === 1 && t.s > c.s + 6 && t.s < c.s + 32 && Math.abs(t.x - c.x) < 1.2);
    if (!c.nitroActivo) c.nitro = Math.min(1, c.nitro + (DUELO.nitroPorSegundo + (rebufo ? NITRO.rebufoPorSegundo * 0.5 : 0)) * dt);
    // Guarda el nitro si va sobrado y lo gasta entero cuando lo enciende.
    if (this.quemando ? c.nitro < 0.03 : c.nitro > (ventaja < -10 ? 0.35 : 0.75) && ventaja < 90) this.quemando = !this.quemando;

    this.hastaDespiste -= dt;
    if (this.hastaDespiste <= 0) {
      this.despiste = this.entre(DUELO.despiste);
      this.hastaDespiste = this.entre(DUELO.entreDespistes);
      const a = this.azar();
      this.error = a < 0.45 ? 'recto' : a < 0.75 ? 'abierto' : 'gas';
      this.ladoError = this.azar() < 0.5 ? -1 : 1;
    }
    if (this.despiste > 0) {
      // Mira a otro lado y sigue recto, se abre hacia donde no debe o levanta el pie de más.
      this.despiste -= dt;
      const giro = this.error === 'abierto' ? this.ladoError * 0.35 : limitar(-c.vx * 0.2, -1, 1);
      return { ...ENTRADA_NULA, gas: this.error === 'gas' ? 0 : 1, giro };
    }

    // De vez en cuando cierra el paso si lo tiene justo detrás.
    this.hastaTapar -= dt;
    if (this.hastaTapar <= 0) {
      this.hastaTapar = mezclar(2.5, 6, this.azar());
      this.tapando = this.azar() < 0.55 ? 1.6 : 0;
    }
    this.tapando -= dt;
    const tapar = this.tapando > 0 && ventaja > 7 && ventaja < 38 && jugador.v > c.v - 4 ? jugador.x : undefined;
    this.yo.s = jugador.s;
    this.yo.x = jugador.x;
    this.yo.v = Math.max(0, jugador.v);
    return pilotar(c, [...trafico, this.yo], { nitro: this.quemando, contrario: ventaja < -30, ...(tapar === undefined ? {} : { tapar }) });
  }

  /** Después de avanzar el mundo. Devuelve verdadero si acaba de estrellarse. */
  leer(trafico: Trafico, dt: number): boolean {
    this.coche.leer(dt);
    this.apuntar();
    if (this.estado !== 'corriendo' || this.inmunidad > 0 || this.lejos) return false;
    const c = this.coche;
    for (const t of trafico.vehiculos) {
      if (Math.abs(t.s - c.s) > 15) continue;
      const encima = solape(c, t);
      if (!encima.hay) { this.rozados.delete(t.id); continue; }
      const tipo = clasificar(c, t, encima, this.rozados.has(t.id));
      if (tipo === 'choque') {
        this.estrellar(trafico, t);
        return true;
      }
      if (tipo === 'lateral') {
        separar(trafico, c, t, encima.ancho, this.sinToque === 0);
        this.rozados.add(t.id);
      } else if (c.v > t.v * t.sentido && t.s > c.s) {
        c.empujar((t.v * t.sentido - c.v) * 0.8, 0);
      }
      this.sinToque = 0.6;
    }
    return false;
  }

  /** Mientras da vueltas, este vehículo es sólido para él. */
  golpea(t: Vehiculo) { return this.estado === 'choque' && Math.abs(t.s - this.coche.s) < 40; }

  private estrellar(trafico: Trafico, t: Vehiculo) {
    const c = this.coche;
    const cierre = Math.abs(c.v - t.v * t.sentido);
    this.estado = 'choque';
    this.espera = CARRERA.duracionChoque;
    this.choques++;
    for (const o of trafico.vehiculos) if (this.golpea(o)) trafico.hacerSolido(o, true);
    if (t.fisico) t.fisico.averiado = true;
    c.volar(-(Math.sign(t.x - c.x) || 1), Math.min(cierre, 50));
    this.entrada = ENTRADA_NULA;
  }

  private volver(trafico: Trafico) {
    const c = this.coche;
    const sitio = (x: number) => Math.min(60, ...trafico.vehiculos.filter((t) => Math.abs(t.x - x) < 1.6).map((t) => Math.abs(t.s - c.s) - t.semiLargo));
    const [interior, exterior] = CARRETERA.carrilesPropios;
    this.estado = 'corriendo';
    this.rozados.clear();
    this.parado = 0;
    this.inmunidad = CARRERA.inmunidad;
    c.hacerSolido(this.solido = false);
    c.colocar(c.s, sitio(interior) > sitio(exterior) ? interior : exterior, CARRERA.velocidadReaparicion);
    this.apuntar();
  }

  private apuntar() {
    this.obstaculo.s = this.coche.s;
    this.obstaculo.x = this.coche.x;
    this.obstaculo.v = Math.max(0, this.coche.v);
  }
}
