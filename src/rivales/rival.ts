import { clasificar, encimados, separar, solape } from '../carrera/contacto';
import { ENTRADA_NULA, type Entrada } from '../controles/entrada';
import { CARRERA, CARRETERA, COCHE, DUELO, NITRO, type Nivel, UN_CARRIL } from '../datos/ajustes';
import type { Mundo } from '../fisica/mundo';
import { limitar, mezclar } from '../nucleo/util';
import type { Trafico, Vehiculo } from '../trafico/trafico';
import { Coche } from '../vehiculo/coche';
import { pilotar, type Obstaculo } from './piloto';
import { caracter, type Piloto } from './pilotos';

/** Más lejos no se ve y pronto no habría suelo: avanza sin suspensión ni tráfico hasta que vuelve a estar a menos de `DENTRO`. */
const FUERA = 500;
const DENTRO = 470;

/**
 * Oponente con el mismo coche y las mismas reglas físicas que el jugador. Lo lleva un piloto automático que
 * esquiva, adelanta, gasta nitro, embiste, cierra el paso y de vez en cuando se despista.
 */
export class Rival {
  readonly coche: Coche;
  /** Cómo lo ven los demás pilotos. */
  readonly obstaculo: Obstaculo = { s: 0, x: 0, v: 0, sentido: 1, semiLargo: COCHE.semiLargo, semiAncho: COCHE.semiAncho };
  entrada: Entrada = ENTRADA_NULA;
  estado: 'corriendo' | 'choque' = 'corriendo';
  /** Segundos que lleva de carrera al cruzar la meta. */
  llegada: number | null = null;
  /** Dónde se detiene al terminar. */
  parada = Infinity;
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
  private embistiendo = 0;
  private hastaEmbestir = 4;
  /** Segundos que lleva esperando a que el jugador se ponga a su lado. */
  private cazando = 0;
  private quemando = false;
  private sinToque = 0;
  /** Segundos que lleva atascado sin poder avanzar. */
  private parado = 0;
  private solido = true;
  /** Puede tocarse de verdad con el jugador: ninguno de los dos es inmune. */
  private tocable = true;
  /** En una carrera de varios, solo uno cada vez va a por el jugador. */
  private turno = true;
  private otros: readonly Rival[] = [];
  private readonly nivel: Nivel;
  private lejos = false;
  private readonly rozados = new Set<number>();
  private readonly yo: Obstaculo = { s: 0, x: 0, v: 0, sentido: 1, semiLargo: COCHE.semiLargo, semiAncho: COCHE.semiAncho };

  constructor(mundo: Mundo, private readonly azar: () => number, salida: { s: number; x: number }, nivel: Nivel, readonly piloto: Piloto) {
    this.nivel = caracter(nivel, piloto);
    this.coche = new Coche(mundo, salida.s, salida.x, false);
    this.coche.pericia = this.nivel.curvas;
    this.coche.derrapaFrenando = false;
    this.hastaDespiste = this.entre(this.nivel.entreDespistes) * 0.7;
    this.apuntar();
  }

  private get sprint() { return this.coche.s > DUELO.meta - DUELO.sprint; }

  private entre([a, b]: readonly [number, number]) { return mezclar(a, b, this.azar()); }

  /** Calentando motores en la salida. */
  esperar(dt: number, espera: number) {
    this.coche.motor.actualizar(0, Math.sin(espera * 7) > 0.1 ? 0.8 : 0, false, dt);
  }

  /** Está embistiendo al jugador o buscando ponerse a su lado. */
  get acosando() { return this.embistiendo > 0 || this.cazando > 0; }

  /** Antes de avanzar el mundo. `intocable`: el jugador atraviesa ahora mismo a los demás. */
  conducir(jugador: Coche, intocable: boolean, trafico: Trafico, dt: number, otros: readonly Rival[] = []) {
    this.otros = otros;
    const c = this.coche;
    const ventaja = c.s - jugador.s;
    // La inmunidad no acaba mientras esté encima de otro coche.
    if (this.inmunidad > dt || !trafico.vehiculos.some((t) => solape(c, t).hay)) this.inmunidad = Math.max(0, this.inmunidad - dt);
    this.sinToque = Math.max(0, this.sinToque - dt);
    // Al volver a la carretera, no se hace sólido dentro de otro corredor.
    const libre = this.solido || !(encimados(c, jugador) || otros.some((r) => encimados(c, r.coche)));
    this.solidificar(this.inmunidad === 0 && !this.lejos && libre);
    this.tocable = this.solido && !intocable;
    this.turno = !otros.some((r) => r.acosando);
    if (this.estado === 'choque') {
      this.espera -= dt;
      c.soltar(dt);
      if (this.espera <= 0) this.volver(trafico);
      return;
    }
    if (Math.abs(ventaja) > (this.lejos ? DENTRO : FUERA)) {
      const terminado = this.llegada !== null;
      this.lejos = true;
      this.solidificar(false);
      this.entrada = { ...ENTRADA_NULA, gas: terminado ? 0 : 1 };
      this.ajustarRitmo(ventaja);
      // Solo se fija la velocidad: el paso de física ya lo desplaza. Al terminar, se para en el arcén.
      const v = terminado ? Math.max(0, c.v - this.frenadaFinal * dt) : Math.min(c.v + 12 * dt, COCHE.velocidadMaxima * 0.8 * c.ritmo);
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

  /** La justa para quedarse en su sitio, sin apurar el último metro a paso de tortuga. */
  private get frenadaFinal() { return Math.max(4, this.coche.v ** 2 / (2 * Math.max(1, this.parada - this.coche.s))); }

  private solidificar(si: boolean) {
    if (si === this.solido) return;
    this.solido = si;
    this.coche.hacerSolido(si);
  }

  /** Escapado se conforma con menos, para que haya pelea, salvo en la recta final. Descolgado aprieta. */
  private ajustarRitmo(ventaja: number) {
    const { ritmo, ritmoEscapado, ritmoDescolgado } = this.nivel;
    this.coche.ritmo = ventaja > 0
      ? mezclar(ritmo, ritmoEscapado, limitar((ventaja - 5) / this.piloto.correa, 0, 1) * (this.sprint ? 0.35 : 1))
      : mezclar(ritmo, ritmoDescolgado, limitar(-ventaja / 120, 0, 1));
  }

  private decidir(jugador: Coche, ventaja: number, trafico: readonly Vehiculo[], dt: number): Entrada {
    const c = this.coche;
    if (this.llegada !== null) {
      // Ya ha terminado: se aparta y se detiene.
      const giro = limitar(((CARRETERA.arcen + 0.6 - c.x) * 1.6 - c.vx) * 0.15, -1, 1) * limitar(c.v / 10, 0, 1);
      return { ...ENTRADA_NULA, giro, freno: c.v > 0.5 ? limitar(this.frenadaFinal / COCHE.frenada, 0, 1) : 0 };
    }
    this.ajustarRitmo(ventaja);
    const { agresividad } = this.nivel;
    const delante = (t: { s: number; x: number }) => t.s > c.s + 6 && t.s < c.s + 32 && Math.abs(t.x - c.x) < 1.2;
    const rebufo = delante(jugador) || this.otros.some((r) => delante(r.coche)) || trafico.some((t) => t.sentido === 1 && delante(t));
    if (!c.nitroActivo) c.nitro = Math.min(1, c.nitro + (this.nivel.nitroPorSegundo + (rebufo ? NITRO.rebufoPorSegundo * 0.5 : 0)) * dt);
    // Lo enciende antes si va por detrás o si el jugador usa el suyo, y entonces lo gasta entero.
    const reserva = ventaja < -10 || jugador.nitroActivo ? 0.2 : mezclar(0.7, 0.35, agresividad);
    if (this.quemando ? c.nitro < 0.03 : c.nitro > reserva && ventaja < (this.sprint ? 120 : 15)) this.quemando = !this.quemando;

    this.hastaDespiste -= dt;
    if (this.hastaDespiste <= 0 && !this.sprint) {
      this.despiste = this.entre(this.nivel.despiste);
      this.hastaDespiste = this.entre(this.nivel.entreDespistes);
      const a = this.azar();
      this.error = a < 0.45 ? 'recto' : a < 0.75 ? 'abierto' : 'gas';
      this.ladoError = this.azar() < 0.5 ? -1 : 1;
    }
    if (this.despiste > 0) {
      // Mira a otro lado y sigue recto, se abre hacia donde no debe o levanta el pie de más.
      this.despiste -= dt;
      const giro = this.error === 'abierto' ? this.ladoError * 0.35 : limitar(-c.vx * 0.2 + c.giroCurva * 0.8, -1, 1);
      return { ...ENTRADA_NULA, gas: this.error === 'gas' ? 0 : 1, giro };
    }

    const embestida = this.embestir(jugador, ventaja, trafico, dt);
    if (embestida) return embestida;

    // Cierra el paso si lo tiene justo detrás.
    this.hastaTapar -= dt;
    if (this.hastaTapar <= 0) {
      this.hastaTapar = mezclar(2, 4.5, this.azar());
      this.tapando = this.azar() < 0.3 + 0.65 * agresividad ? mezclar(1.4, 3, agresividad) : 0;
    }
    this.tapando -= dt;
    // Con ganas de embestir y el jugador cerca, deja libre su carril y levanta el pie para ponerse a su lado.
    // Solo si va por los carriles propios, donde lo alcanza, y sin esperarlo mucho rato.
    const cazar = this.tocable && this.turno && !this.sprint && this.hastaEmbestir === 0 && ventaja > -4 && ventaja < 8 + 16 * agresividad
      && jugador.v > 30 && jugador.x > 0.4 && jugador.x < 6.8;
    this.cazando = cazar ? this.cazando + dt : 0;
    if (this.cazando > 5) this.hastaEmbestir = 5;
    const [interior, exterior] = CARRETERA.carrilesPropios;
    const tapar = cazar ? (jugador.x > (interior + exterior) / 2 ? interior : exterior) : this.tapando > 0 && ventaja > 6 && ventaja < 45 && jugador.v > c.v - 4 ? jugador.x : undefined;
    this.yo.s = jugador.s;
    this.yo.x = jugador.x;
    this.yo.v = Math.max(0, jugador.v);
    // Recién vuelto a la carretera atraviesa los coches parados: esquivarlos sin sitio lo dejaría clavado encima.
    const visto = UN_CARRIL && this.inmunidad > 0 ? trafico.filter((t) => t.v > 2 || Math.abs(t.s - c.s) > 30) : trafico;
    const entrada = pilotar(c, [...visto, this.yo, ...this.otros.map((r) => r.obstaculo)], { nitro: this.quemando, contrario: ventaja < mezclar(-40, -8, agresividad) && Math.abs(c.giroCurva) < 0.5, ...(tapar === undefined ? {} : { tapar }) });
    if (cazar && ventaja > 1.5 && Math.abs(jugador.x - c.x) > 2.2) {
      entrada.gas = 0;
      entrada.nitro = false;
    }
    return entrada;
  }

  /** Si van en paralelo, le da un volantazo para sacarlo de su sitio. Nunca si hay tráfico que pueda llevarse por delante. */
  private embestir(jugador: Coche, ventaja: number, trafico: readonly Vehiculo[], dt: number): Entrada | null {
    const c = this.coche;
    const lado = Math.sign(jugador.x - c.x) || 1;
    const hueco = Math.abs(jugador.x - c.x);
    const alLado = this.tocable && Math.abs(ventaja) < 4 && hueco < 5.2 && Math.abs(jugador.x) < CARRETERA.bordeAsfalto && c.v > 20;
    this.embistiendo = Math.max(0, this.embistiendo - dt);
    this.hastaEmbestir = Math.max(0, this.hastaEmbestir - dt);
    if (!alLado) return null;
    if (this.hastaEmbestir === 0 && this.turno) {
      this.embistiendo = 0.9;
      this.hastaEmbestir = mezclar(12, 5, this.nivel.agresividad) * mezclar(0.8, 1.4, this.azar());
    }
    if (this.embistiendo === 0) return null;
    // Despejado para los dos durante el próximo segundo y medio, y algo más el carril hacia el que lo empuja.
    const libre = !trafico.some((t) => {
      const d = t.s - c.s;
      const cierre = Math.max(c.v - t.v * t.sentido, 0);
      const alla = (t.x - jugador.x) * lado;
      if (d < -10) return false;
      return (d < 14 + cierre * 1.5 && Math.abs(t.x - (c.x + jugador.x) / 2) < hueco / 2 + 2.4)
        || (d < 14 + cierre * 2.5 && alla > 0 && alla < 4.6);
    }) && !this.otros.some(({ coche: o }) => Math.abs(o.s - c.s) < 9 && Math.abs(o.x - (c.x + jugador.x) / 2) < hueco / 2 + 2);
    if (!libre) return null;
    return { ...ENTRADA_NULA, gas: 1, nitro: this.quemando, giro: limitar((lado * 8.5 - c.vx) * 0.16 + c.giroCurva, -1, 1) };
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
    const sitio = (x: number) => Math.min(60, ...trafico.vehiculos.filter((t) => Math.abs(t.x - x) < 1.6).map((t) => Math.abs(t.s - c.s) - t.semiLargo),
      ...this.otros.filter((r) => Math.abs(r.coche.x - x) < 1.6).map((r) => Math.abs(r.coche.s - c.s) - COCHE.semiLargo));
    const [interior, exterior] = CARRETERA.carrilesPropios;
    this.estado = 'corriendo';
    this.rozados.clear();
    this.parado = 0;
    this.inmunidad = CARRERA.inmunidad;
    this.solidificar(false);
    c.colocar(c.s, sitio(interior) > sitio(exterior) ? interior : exterior, CARRERA.velocidadReaparicion);
    this.apuntar();
  }

  private apuntar() {
    this.obstaculo.s = this.coche.s;
    this.obstaculo.x = this.coche.x;
    this.obstaculo.v = Math.max(0, this.coche.v);
  }
}
