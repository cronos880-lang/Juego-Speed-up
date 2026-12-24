import type { Entrada } from '../controles/entrada';
import { CARRETERA, COCHE, CUESTA, DERRAPE, NITRO, PATINAZO, SUSPENSION } from '../datos/ajustes';
import { diferencia, girado, GRUPOS, leerPose, orientacion, verticalidad, type Cuerpo, type Mundo, type Pose } from '../fisica/mundo';
import { acercar, limitar, mezclar, suavizar } from '../nucleo/util';
import { Motor } from './motor';

/** De 0 a 1: cuánto aprieta el aire el coche contra el suelo a esta velocidad. */
const carga = (v: number) => limitar((Math.abs(v) - COCHE.carga[0]) / (COCHE.carga[1] - COCHE.carga[0]), 0, 1);
/** Aceleración lateral que dan los neumáticos a esta velocidad. */
const agarreA = (v: number) => mezclar(COCHE.agarreGiro, COCHE.agarreAlto, carga(v));

const RUEDAS = SUSPENSION.ruedas;
const BAJO = 0.2;
/** Conduciendo, la caja está centrada en el centro de gravedad: así la valla no vuelca el coche al apoyarse en ella. */
const ALTO_CONDUCIENDO = 0.64;
/** En un choque cuenta la carrocería entera: los otros coches no pasan por encima. */
const ALTO_CHOQUE = 1.15;

/**
 * Coche del jugador o de un rival. `s` es el avance por la carretera y `x` la posición lateral (derecha positiva).
 * Es un cuerpo físico: el modelo arcade decide a qué velocidad quiere ir y las fuerzas de los
 * neumáticos, que tienen límite, lo llevan hacia ella. Los golpes lo sacan de ahí de verdad.
 */
export class Coche {
  readonly pose: Pose = { s: 0, x: 0, y: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
  /** Posición del paso anterior, para interpolar el dibujo. */
  readonly posePrevia: Pose = { ...this.pose };
  readonly motor = new Motor();
  vx = 0;
  /** Ángulo de la trayectoria respecto a la carretera. */
  rumbo = 0;
  /** Ángulo de la carrocería respecto a la trayectoria. */
  derrape = 0;
  /** De 0 a 1: cuánto se le van las ruedas por entrar pasado en una curva. */
  patinazo = 0;
  derrapando = false;
  nitro: number = NITRO.inicial;
  nitroActivo = false;
  enTierra = false;
  enArcen = false;
  /** Parte de la velocidad máxima que puede alcanzar: iguala un poco las carreras. */
  ritmo = 1;
  /** Fuerza del golpe contra otro coche en este paso (0 si no hay). */
  golpe = 0;
  /** Fuerza del golpe contra la valla en este paso (0 si no hay). */
  golpeValla = 0;
  /** De 0 a 1: rozando la valla u otro coche. */
  rozando = 0;
  /** De 0 a 1: cuánto patinan los neumáticos. */
  deslizamiento = 0;
  /** Aceleración hacia delante, suavizada: la usa la cámara. */
  aceleracion = 0;
  /** Cuánto se hunde cada rueda en la carrocería. */
  readonly hundimiento = [0, 0, 0, 0];
  private velocidad = 0;
  private vsPrevista = 0;
  private vxPrevista = 0;
  /** Tras un golpe, los neumáticos tardan en volver a agarrar. */
  private aturdido = 0;
  private ladoPatinazo = 1;
  private ladoDerrape = 1;
  private contravolante = 0;
  private apoyo = 1;
  private controlado = true;
  private readonly cuerpo: Cuerpo;
  private readonly forma: ReturnType<Mundo['crearCaja']>['forma'];

  /** Solo el coche principal lleva consigo el suelo y las vallas. */
  constructor(private readonly mundo: Mundo, s = 0, x: number = CARRETERA.carrilesPropios[1], private readonly principal = true) {
    ({ cuerpo: this.cuerpo, forma: this.forma } = mundo.crearCaja({
      s, x, masa: COCHE.masa, semiAncho: COCHE.semiAncho * 0.92, semiLargo: COCHE.semiLargo * 0.95,
      bajo: BAJO, alto: ALTO_CHOQUE, centro: SUSPENSION.centro, roce: 0.3, grupos: GRUPOS.jugador,
    }));
    this.colocar(s, x, 0);
  }

  get s() { return this.pose.s; }
  set s(s: number) { this.mover(s, this.pose.x); }
  get x() { return this.pose.x; }
  set x(x: number) { this.mover(this.pose.s, x); }
  get v() { return this.velocidad; }
  set v(v: number) {
    this.velocidad = v;
    this.empujarA(v * Math.cos(this.rumbo), v * Math.sin(this.rumbo));
    this.motor.reiniciar(Math.max(0, v));
  }
  get sPrevia() { return this.posePrevia.s; }
  get xPrevia() { return this.posePrevia.x; }

  /** Pone el coche recto y sobre las ruedas. Conserva el nitro. */
  colocar(s: number, x: number, v: number) {
    this.mundo.ajustarAltura(this.forma, BAJO, ALTO_CONDUCIENDO);
    this.cuerpo.setRotation(girado(0), true);
    this.cuerpo.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.cuerpo.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.mover(s, x);
    this.rumbo = this.derrape = this.patinazo = this.aturdido = this.golpe = this.golpeValla = this.rozando = this.deslizamiento = this.aceleracion = this.contravolante = 0;
    this.derrapando = this.nitroActivo = false;
    this.apoyo = 1;
    this.hundimiento.fill(0);
    this.v = v;
  }

  /** Si no es sólido, atraviesa a los demás coches. */
  hacerSolido(si: boolean) { this.forma.setCollisionGroups(si ? GRUPOS.jugador : GRUPOS.fantasma); }

  private mover(s: number, x: number) {
    this.cuerpo.setTranslation({ x, y: 0, z: -s }, true);
    if (this.principal) this.mundo.centrar(s);
    leerPose(this.cuerpo, this.pose);
    Object.assign(this.posePrevia, this.pose);
  }

  private empujarA(vs: number, vx: number) {
    this.cuerpo.setLinvel({ x: vx, y: this.cuerpo.linvel().y, z: -vs }, true);
    this.vx = this.vxPrevista = vx;
    this.vsPrevista = vs;
  }

  /** Cambio de velocidad por un golpe decidido por las reglas. El coche no pierde el control. */
  empujar(dvs: number, dvx: number, giro = 0) {
    this.empujarA(this.vsPrevista + dvs, this.vx + dvx);
    this.velocidad = this.vsPrevista / Math.cos(limitar(this.rumbo, -1, 1));
    if (giro) this.cuerpo.applyTorqueImpulse({ x: 0, y: -giro * COCHE.masa, z: 0 }, true);
  }

  /** Lanza el coche por los aires en un choque: la física hace el resto. */
  volar(lado: number, fuerza: number) {
    const m = COCHE.masa;
    this.mundo.ajustarAltura(this.forma, BAJO, ALTO_CHOQUE);
    this.cuerpo.applyImpulse({ x: lado * m * fuerza * 0.06, y: m * (1.2 + fuerza * 0.045), z: 0 }, true);
    this.cuerpo.applyTorqueImpulse({ x: -m * fuerza * 0.028, y: -lado * m * (6 + fuerza * 0.5), z: -lado * m * fuerza * 0.022 }, true);
    this.derrapando = this.nitroActivo = false;
  }

  /** La carretera gira bajo el coche: visto desde ella, el coche se desvía hacia fuera de la curva. */
  private seguirCurva(dt: number) {
    const k = this.mundo.trazado.empuje(this.s);
    const a = -k * this.vsPrevista * dt;
    if (a === 0) return;
    const l = this.cuerpo.linvel();
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    // Se parte de la velocidad real del cuerpo: puede acabar de recibir un golpe.
    const [vs, vx] = [-l.z * cos - l.x * sin, l.x * cos - l.z * sin];
    this.cuerpo.setLinvel({ x: vx, y: l.y, z: -vs }, true);
    this.vx = this.vxPrevista = vx;
    this.vsPrevista = vs;
    const q = this.cuerpo.rotation();
    // Giro sobre la vertical, multiplicado por delante.
    const [w, y] = [Math.cos(a / 2), -Math.sin(a / 2)];
    this.cuerpo.setRotation({ x: w * q.x + y * q.z, y: w * q.y + y * q.w, z: w * q.z - y * q.x, w: w * q.w - y * q.y }, true);
    leerPose(this.cuerpo, this.pose);
    if (this.controlado) this.rumbo += a;
  }

  /** Lo que hay que girar para seguir la curva, entre -1 y 1. Lo usan los pilotos automáticos. */
  get giroCurva() {
    const r = Math.max(Math.abs(this.v), 1);
    return limitar((this.mundo.trazado.empuje(this.s + r * 0.12) * r) / Math.min(COCHE.giroMaximo, agarreA(r) / r), -1, 1);
  }

  /** Si frenar girando suelta la zaga. Los rivales frenan antes y no lo usan. */
  derrapaFrenando = true;
  private zaga = 0;
  /** Si el derrape se ha buscado con el freno de mano, y no para salvar una curva. */
  private conMano = false;
  /** Cuánto pide la curva de más, en partes del agarre. */
  private exceso = 0;
  /** De 0 a 1: cuánto se mete en la curva un derrape hecho frenando. */
  private mordida = 0;

  /** Cuánto apura las curvas un piloto automático. */
  pericia = 1;
  /** Velocidad a la que se pueden tomar las curvas que vienen. */
  get velocidadCurva() { return this.pericia * this.mundo.trazado.velocidadPosible(this.s, this.v, (v) => agarreA(v) * 0.94, COCHE.frenada * 0.6); }

  /** Aplica motor, frenos, neumáticos y suspensión. Después hay que avanzar el mundo y llamar a `leer`. */
  conducir(e: Entrada, dt: number) {
    const r = Math.abs(this.v);
    this.controlado = true;
    this.seguirCurva(dt);
    this.enTierra = Math.abs(this.x) > CARRETERA.bordeAsfalto;
    this.enArcen = Math.abs(this.x) > CARRETERA.arcen;
    this.aturdido = Math.max(0, this.aturdido - dt);

    // Nitro: necesita algo de carga para encenderse, pero luego se puede apurar.
    this.nitroActivo = e.nitro && this.v > 5 && this.nitro > (this.nitroActivo ? 0 : 0.05);
    if (this.nitroActivo) this.nitro = Math.max(0, this.nitro - dt / NITRO.duracion);
    const gas = this.nitroActivo ? 1 : e.gas;
    this.perderAgarre(e, dt);
    this.decidirDerrape(e, gas, dt);
    const fuerza = this.motor.actualizar(this.v, e.freno > 0 && this.v > 0.3 ? 0 : gas, this.derrapando, dt);
    const v = this.nuevaVelocidad(e, gas, fuerza, dt);

    // Dirección: cuanto más rápido, menos gira.
    const normal = agarreA(r);
    const pasado = this.derrapaFrenando ? DERRAPE.agarrePasado * this.mordida * limitar(this.exceso, 0, 1) : 0;
    const agarre = this.derrapando ? Math.max(COCHE.agarreGiro * (mezclar(...DERRAPE.agarre, this.mordida) + pasado), normal * 1.25) : normal;
    const giroMax = Math.min(COCHE.giroMaximo, agarre / Math.max(r, 1)) * limitar(r / 7, 0, 1);
    let rumbo = this.rumbo + e.giro * giroMax * Math.sign(v) * dt;
    // Al soltar el volante, el coche se alinea solo con la carretera.
    rumbo = suavizar(rumbo, 0, 3.2 * (1 - Math.abs(e.giro)) * limitar(r / 12, 0, 1), dt);
    const lateral = this.derrapando ? COCHE.lateralDerrape : mezclar(COCHE.lateralMaxima, COCHE.lateralAlta, carga(r));
    const rumboMax = Math.asin(limitar(lateral / Math.max(r, 1), 0, 0.6));
    // Límite progresivo: al terminar un derrape no hay un tirón.
    if (Math.abs(rumbo) > rumboMax) rumbo = suavizar(rumbo, Math.sign(rumbo) * rumboMax, 9, dt);
    // Contra la valla no se sigue girando hacia ella: así se sale de ella al momento.
    const lado = Math.sign(this.x);
    if (rumbo * lado > 0.03 && this.juntoAValla()) rumbo = suavizar(rumbo, lado * 0.03, 14, dt);
    this.rumbo = rumbo;

    this.aplicar(v * Math.cos(rumbo), suavizar(this.vx, v * Math.sin(rumbo), this.derrapando ? mezclar(...DERRAPE.seguimiento, this.mordida) : 10, dt), dt);
    this.deslizar(e, v, dt);
  }

  /** Alguna esquina toca o casi toca la valla. Cruzado, el coche ocupa más. */
  private juntoAValla() {
    const a = Math.abs(orientacion(this.pose));
    return Math.abs(this.x) > CARRETERA.valla - COCHE.semiAncho * Math.abs(Math.cos(a)) - COCHE.semiLargo * Math.sin(a) - 0.12;
  }

  /** Sin control: rueda libre durante un choque. */
  soltar(dt: number) {
    this.controlado = this.nitroActivo = this.derrapando = false;
    this.seguirCurva(dt);
    this.motor.actualizar(Math.max(0, this.v), 0, false, dt);
    const f = Math.exp(-0.9 * dt);
    const l = this.cuerpo.linvel();
    this.cuerpo.setLinvel({ x: l.x * f, y: l.y, z: l.z * f }, true);
    this.suspender(dt, 0, 0, false);
    this.deslizamiento = suavizar(this.deslizamiento, limitar(Math.abs(this.v) / 12, 0, 1) * this.apoyo, 10, dt);
  }

  private nuevaVelocidad(e: Entrada, gas: number, fuerza: number, dt: number): number {
    let v = this.v;
    let maxima = (this.nitroActivo ? COCHE.velocidadNitro : COCHE.velocidadMaxima) * this.ritmo;
    if (this.enTierra) maxima = COCHE.velocidadTierra;
    else if (this.enArcen) maxima = COCHE.velocidadArcen;
    // Cuesta arriba corre menos y cuesta abajo, más.
    const cuesta = this.mundo.trazado.pendiente(this.s);
    maxima *= 1 - CUESTA.punta * cuesta;
    // Derrapando, parte de la fuerza se va en humo.
    const empuje = fuerza * (this.derrapando ? (e.frenoMano ? 0 : this.derrapaFrenando && this.exceso > 0 ? DERRAPE.empujePasado : 0.5) : 1);
    if (e.freno > 0 && v > 0.3) {
      v = Math.max(0, v - COCHE.frenada * (this.derrapando ? DERRAPE.frenadaCruzado : 1) * e.freno * dt);
    } else if (e.freno > 0 && !this.nitroActivo) {
      v = Math.max(-COCHE.marchaAtras, v - 7 * e.freno * dt);
    } else if (v < 0) {
      v = Math.min(0, v + (gas > 0 ? 20 : 4) * dt);
    } else if (gas > 0 && v < maxima) {
      const potencia = this.nitroActivo ? COCHE.aceleracionNitro : COCHE.aceleracion;
      v = Math.min(maxima, v + potencia * gas * empuje * (1.04 - (v / maxima) ** 1.6) * dt);
    } else {
      v = Math.max(0, v - COCHE.rozamiento * dt);
    }
    if (v > 3 && this.v > 3) v -= 9.81 * CUESTA.peso * cuesta * dt;
    // Por encima del límite (fin del nitro, tierra) se pierde velocidad de forma progresiva.
    if (v > maxima) v = Math.max(maxima, v - (this.enTierra ? 26 : this.enArcen ? 14 : 7) * dt);
    if (this.derrapando) {
      v -= (e.frenoMano ? DERRAPE.frenoConMano : DERRAPE.frenoSinMano) * dt;
      // Pasado, las ruedas de lado frenan según lo cruzadas que van: es lo que mete el coche en la curva.
      if (this.derrapaFrenando && v > 0) {
        const roce = mezclar(DERRAPE.rocePasado, DERRAPE.roceFrenando, e.freno);
        const frena = roce * limitar(this.exceso / DERRAPE.excesoCompleto, 0, 1) * limitar(Math.abs(this.derrape) / DERRAPE.anguloCompleto, 0, 1);
        // En el arcén y en la tierra ya frena el suelo: la suma tiene un tope, o el coche se pararía de golpe.
        v -= Math.min(frena, Math.max(0, DERRAPE.frenadaTotal - (this.v - v) / dt)) * dt;
      }
    }
    else if (e.frenoMano) v = acercar(v, 0, 9 * dt);
    v -= Math.sign(v) * PATINAZO.freno * this.patinazo * dt;
    return v;
  }

  /**
   * El derrape empieza girando con el freno de mano, o frenando en plena curva. Se mantiene con cualquiera de los dos
   * frenos, o solo con gas (véase `conGas`) mientras se siga girando hacia el mismo lado. Contravolantear lo cierra; insistir, cambia de lado.
   */
  private decidirDerrape(e: Entrada, gas: number, dt: number) {
    // Un derrape para salvar una curva no se corta por un bote. Uno buscado con el freno de mano, sí.
    const salvando = this.derrapando && this.derrapaFrenando && (!this.conMano || this.exceso > -0.1);
    const puede = this.v > COCHE.velocidadMinimaDerrape && this.apoyo > (salvando ? 0.2 : 0.5) && this.aturdido === 0
      // Contra la valla no se puede seguir derrapando hacia ella: el coche se quedaría clavado.
      && !((this.derrapando ? this.ladoDerrape : e.giro) * this.x > 0 && this.juntoAValla());
    if (!this.derrapando) {
      this.derrapando = puede && ((e.frenoMano && Math.abs(e.giro) > 0.25) || this.sueltaZaga(e, dt) || this.vaPasado(e));
      if (this.derrapando) this.ladoDerrape = Math.sign(e.giro);
      this.conMano = e.frenoMano && this.exceso <= 0;
      this.contravolante = 0;
    } else {
      const hacia = e.giro * this.ladoDerrape;
      // Un toque al contravolante no corta la frenada en derrape: solo la abre.
      const frenando = this.derrapaFrenando && e.freno > 0.3 && this.v > DERRAPE.velocidadFrenando * 0.75 && hacia > 0.1;
      // Al levantar el pie en plena curva no se endereza de golpe.
      const levantado = this.derrapaFrenando && e.freno <= 0.3 && hacia > 0.15 && this.exceso > -0.1;
      // Con gas sigue, si se buscó con el freno de mano. Si no, dura hasta que el coche ya va a la velocidad de la curva.
      const conGas = e.freno < 0.5 && gas > 0 && hacia > 0.15 && (this.conMano || !this.derrapaFrenando || this.exceso > -0.1);
      this.derrapando = puede && (e.frenoMano || frenando || levantado || conGas);
      this.contravolante = hacia < -0.7 ? this.contravolante + dt : 0;
      if (this.contravolante > DERRAPE.tiempoCambioLado) {
        this.ladoDerrape *= -1;
        this.contravolante = 0;
      }
    }
    // Con un gatillo o un pedal a medias, el coche pasa poco a poco de ir levantado a ir a fondo.
    const pisado = limitar((gas - 0.1) / 0.8, 0, 1);
    const cerrada = this.derrapaFrenando && this.exceso > 0;
    let muerde = 0;
    if (this.derrapando) {
      if (e.frenoMano) muerde = cerrada ? 1 : 0;
      else if (e.freno > 0.3) muerde = this.curvaPide(this.ladoDerrape) ? 1 : 0.3;
      // A fondo desde el principio se abre mucho; si antes se ha frenado o levantado, el coche ya va metido en la curva.
      else muerde = Math.max(Math.min(this.mordida, DERRAPE.mordidaConGas), cerrada ? mezclar(...DERRAPE.mordidaPasado, limitar(this.exceso, 0, 1)) : 0);
      if (cerrada && !e.frenoMano && e.freno <= 0.3) muerde = mezclar(1, muerde, pisado);
    }
    this.mordida = acercar(this.mordida, muerde, 6 * dt);
    // Pasado de velocidad, la cola se va hacia fuera sin que nadie lo pida.
    let objetivo = this.patinazo * PATINAZO.angulo * this.ladoPatinazo;
    if (this.derrapando) {
      const [medio, extra] = e.frenoMano ? DERRAPE.anguloConMano : e.freno > 0.3 ? DERRAPE.anguloFrenando : DERRAPE.anguloSinMano;
      objetivo = this.ladoDerrape * (medio + extra * e.giro * this.ladoDerrape);
      // Sin pisar nada, cuanto más pasado, más cruzado: al volver a ir a su velocidad, el coche se endereza solo.
      if (this.derrapaFrenando && !e.frenoMano && e.freno <= 0.3) objetivo *= mezclar(mezclar(...DERRAPE.cruce, limitar(this.exceso / DERRAPE.excesoCruce, 0, 1)), 1, pisado);
    }
    this.derrape = suavizar(this.derrape, objetivo, this.derrapando || this.patinazo > 0.2 ? DERRAPE.entrada : DERRAPE.salida, dt);
  }

  /** Si la carretera gira hacia ese lado lo bastante como para notarse a esta velocidad. */
  private curvaPide(lado: number) { return this.mundo.trazado.empuje(this.s) * lado * this.v * this.v > COCHE.agarreGiro * 0.3; }

  /** Frenar girando pasa el peso delante: la zaga pierde agarre y el coche se mete en la curva en vez de seguir recto. */
  private sueltaZaga(e: Entrada, dt: number): boolean {
    const enCurva = this.curvaPide(Math.sign(e.giro));
    const pide = this.derrapaFrenando && e.freno > 0.3 && this.v > DERRAPE.velocidadFrenando && Math.abs(e.giro) > (enCurva ? 0.35 : 0.9);
    this.zaga = pide ? this.zaga + dt : 0;
    return this.zaga > (enCurva ? DERRAPE.esperaCurva : DERRAPE.esperaRecta);
  }

  /** Entrar demasiado rápido y girar suelta la zaga, con gas o sin él: el coche derrapa hacia dentro en vez de seguir recto. */
  private vaPasado(e: Entrada): boolean {
    return this.derrapaFrenando && this.patinazo > DERRAPE.sueltaPasado && e.giro * this.ladoPatinazo > 0.6;
  }

  /** Si la curva pide más de lo que dan las ruedas, patinan: el coche se cruza, pierde velocidad y se abre. */
  private perderAgarre(e: Entrada, dt: number) {
    const k = this.mundo.trazado.empuje(this.s);
    const lado = Math.sign(k);
    const exceso = this.exceso = (Math.abs(k) * this.v * this.v) / agarreA(this.v) - 1 - PATINAZO.margen;
    // Solo si se intenta girar: sin tocar el volante, el coche sigue recto.
    const patina = this.v > COCHE.velocidadMinimaDerrape && !this.derrapando && e.giro * lado > 0.2 && this.apoyo > 0.5 && !this.juntoAValla()
      ? limitar(exceso / PATINAZO.recorrido, 0, 1) : 0;
    if (patina > 0) this.ladoPatinazo = lado;
    this.patinazo = this.derrapando ? 0 : acercar(this.patinazo, patina, (patina > this.patinazo ? PATINAZO.entrada : PATINAZO.salida) * dt);
  }

  /** Fuerzas que llevan el cuerpo hacia la velocidad y el ángulo pedidos. */
  private aplicar(vs: number, vx: number, dt: number) {
    const agarre = this.apoyo * (this.aturdido > 0 ? 0.22 : 1);
    const tope = COCHE.fuerzaNeumatico * agarre * dt;
    const dvs = limitar(vs - this.vsPrevista, -tope, tope);
    const dvx = limitar(vx - this.vx, -tope, tope);
    const m = COCHE.masa;
    this.cuerpo.applyImpulse({ x: dvx * m, y: 0, z: -dvs * m }, true);

    const angulo = orientacion(this.pose);
    const w = this.cuerpo.angvel();
    const deseado = limitar(diferencia(this.rumbo + this.derrape, angulo) * 13, -5, 5);
    const alfa = COCHE.fuerzaGiro * agarre * dt;
    const dw = limitar(deseado + w.y, -alfa, alfa);
    this.cuerpo.setAngvel({ x: w.x, y: w.y - dw, z: w.z }, true);

    this.aceleracion = suavizar(this.aceleracion, dvs / dt, 9, dt);
    this.suspender(dt, dvs / dt, dvx / dt, true);
    this.vsPrevista += dvs;
    this.vxPrevista = this.vx + dvx;
  }

  /** Cuatro muelles contra el suelo y el peso que se va hacia delante, atrás o a los lados. */
  private suspender(dt: number, al: number, ax: number, enderezar: boolean) {
    const { pose: q, cuerpo } = this;
    const m = COCHE.masa;
    const l = cuerpo.linvel();
    const w = cuerpo.angvel();
    const derecho = verticalidad(q);
    let apoyadas = 0;
    for (let i = 0; i < 4; i++) {
      const [rx, rz] = RUEDAS[i]!;
      const px = (1 - 2 * (q.qy * q.qy + q.qz * q.qz)) * rx + 2 * (q.qx * q.qz + q.qw * q.qy) * rz;
      const dy = 2 * (q.qx * q.qy + q.qw * q.qz) * rx + 2 * (q.qy * q.qz - q.qw * q.qx) * rz;
      const pz = 2 * (q.qx * q.qz - q.qw * q.qy) * rx + (1 - 2 * (q.qx * q.qx + q.qy * q.qy)) * rz;
      const h = q.y + dy;
      this.hundimiento[i] = limitar(-h, -SUSPENSION.caida, SUSPENSION.tope);
      if (derecho < 0.2 || h > SUSPENSION.caida) continue;
      const vy = l.y + w.z * px - w.x * pz;
      const f = Math.max(0, m * 9.81 * 0.25 - SUSPENSION.muelle * m * h - SUSPENSION.amortiguador * m * vy);
      if (f === 0) continue;
      apoyadas++;
      cuerpo.applyImpulseAtPoint({ x: 0, y: f * dt, z: 0 }, { x: q.x + px, y: h, z: -q.s + pz }, true);
    }
    this.apoyo = apoyadas / 4;
    // Transferencia de pesos, en ejes de la carretera y con límite para que nunca vuelque sola.
    const alto = SUSPENSION.centro * m * dt * this.apoyo;
    cuerpo.applyTorqueImpulse({ x: limitar(al, -20, 13) * alto * SUSPENSION.cabeceo, y: 0, z: limitar(ax, -13, 13) * alto * SUSPENSION.balanceo }, true);
    if (enderezar && derecho < 0.9) {
      // Fuera de un choque, el coche siempre cae sobre las ruedas.
      const ux = 2 * (q.qx * q.qy - q.qw * q.qz);
      const uz = 2 * (q.qy * q.qz + q.qw * q.qx);
      const k = 40 * m * dt;
      cuerpo.applyTorqueImpulse({ x: (-uz * k - w.x * 6 * m * dt), y: 0, z: (ux * k - w.z * 6 * m * dt) }, true);
    }
  }

  private deslizar(e: Entrada, v: number, dt: number) {
    let d = 0;
    if (this.derrapando) d = limitar(Math.abs(this.derrape) * 2.1, 0.3, 1);
    else if (e.freno > 0 && v > 8) d = 0.45 * limitar(v / 40, 0.4, 1);
    else if (e.frenoMano && v > 4) d = 0.6;
    else if (e.gas > 0 && v > 0.2 && v < 9) d = 0.5 * (1 - v / 9);
    if (this.patinazo > 0) d = Math.max(d, Math.min(1, this.patinazo * 1.4));
    if (this.aturdido > 0) d = Math.max(d, 0.8);
    this.deslizamiento = suavizar(this.deslizamiento, d * this.apoyo, 12, dt);
  }

  /** Recoge el resultado de la física y detecta los golpes que han desviado el coche. */
  leer(dt: number) {
    Object.assign(this.posePrevia, this.pose);
    leerPose(this.cuerpo, this.pose);
    if (this.principal) this.mundo.centrar(this.s);
    const l = this.cuerpo.linvel();
    const vs = -l.z;
    const dvx = l.x - this.vxPrevista;
    const desvio = Math.hypot(dvx, vs - this.vsPrevista);
    this.golpe = this.golpeValla = 0;
    const enValla = Math.abs(this.x) > CARRETERA.valla - COCHE.semiLargo - 0.2;
    if (desvio > 0.02 && enValla && dvx * this.x < 0) {
      this.golpeValla = Math.abs(dvx);
      this.rozando = 1;
    } else if (desvio > 0.6) {
      this.golpe = desvio;
    }
    this.rozando = suavizar(this.rozando, 0, 8, dt);
    this.vx = this.vxPrevista = l.x;
    this.vsPrevista = vs;
    if (this.controlado) {
      // Conduciendo, un golpe puede cruzar el coche, pero no ponerlo mirando hacia atrás.
      const w = this.cuerpo.angvel();
      const angulo = orientacion(this.pose);
      const tope = desvio > 1.5 ? 2.5 : 5.5;
      const giro = -w.y * angulo > 0 && Math.abs(angulo) > 1 ? 0 : limitar(w.y, -tope, tope);
      if (giro !== w.y) this.cuerpo.setAngvel({ x: w.x, y: giro, z: w.z }, true);
    }
    if (desvio > 1.5) {
      // Golpe de verdad: la trayectoria pasa a ser la que ha dejado el golpe.
      this.aturdido = Math.max(this.aturdido, limitar((desvio - 3) / 22, 0, 0.7));
      const r = Math.hypot(vs, l.x);
      if (r > 2) this.rumbo = limitar(Math.atan2(l.x, Math.abs(vs)), -0.6, 0.6);
      this.derrape = diferencia(orientacion(this.pose), this.rumbo);
    }
    this.velocidad = vs / Math.cos(limitar(this.rumbo, -1, 1));
  }
}
