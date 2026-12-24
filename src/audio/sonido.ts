import { limitar, mezclar, suavizar } from '../nucleo/util';
import { cargarGrabaciones, cargarMotor, type Grabaciones, type Motor, type NombreMotor } from './grabaciones';
import { gananciasBanco, MUESTREO, renderizarTodo, RPM_MAX, RPM_MIN, type BancoSonidos } from './sintesis';

export interface EstadoSonido {
  /** Segundos reales desde la imagen anterior. */
  dt: number;
  /** De 900 al ralentí a 7800 en el corte; cae en cada cambio de marcha. */
  rpm: number;
  /** Acelerador, de 0 a 1. */
  carga: number;
  /** Velocidad en m/s; negativa marcha atrás. */
  v: number;
  nitro: boolean;
  /** Cuánto patinan las ruedas, de 0 a 1. */
  deslizamiento: number;
  enTierra: boolean;
  /** Roce continuo con la valla u otro coche, de 0 a 1. */
  rozando: number;
  /** Cámara a bordo: más motor y viento, menos brillo de escape. */
  camaraDentro: boolean;
  /** De 0 a 1: cuánto se está dentro de un túnel. */
  tunel: number;
  /** Cámara lenta del choque: todo suena apagado y lejano. */
  lento: boolean;
  /** Los rivales más cercanos, siempre en el mismo orden. */
  rivales?: readonly SonidoRival[];
}

/** Motores de rivales que suenan a la vez. */
export const VOCES = 2;

export interface SonidoRival {
  rpm: number;
  carga: number;
  /** Metros por delante (negativo si va detrás) y hacia la derecha. */
  ds: number;
  dx: number;
  /** Velocidad con la que se acerca (positiva) o se aleja. */
  acercamiento: number;
}

export type Golpe = 'toque' | 'valla' | 'choque';
export type Aviso = 'cuenta' | 'adelante' | 'control' | 'fin' | 'victoria';

/** Milisegundos seguidos que puede ocupar la fabricación de sonidos antes de ceder el paso. */
const TURNO_MS = 6;
const MAX_SUELTOS = 24;

const azarEntre = (a: number, b: number) => a + Math.random() * (b - a);

/** Parámetro de audio que se mueve suave y solo se toca cuando cambia de verdad. */
class Mando {
  private objetivo: number;

  constructor(private readonly param: AudioParam, private readonly ctx: BaseAudioContext, private readonly tau = 0.03) {
    this.objetivo = param.value;
  }

  fijar(valor: number, tau = this.tau) {
    const dif = Math.abs(valor - this.objetivo);
    if (dif === 0 || (dif < Math.abs(this.objetivo) * 0.004 && valor !== 0)) return;
    this.objetivo = valor;
    this.param.setTargetAtTime(valor, this.ctx.currentTime, tau);
  }
}

/** Nodos fijos: se montan una vez y duran toda la partida. */
class Mesa {
  readonly juego: GainNode;
  readonly avisos: GainNode;
  readonly sueltos: GainNode;
  /** Los golpes no pasan por el tono de cámara lenta: se oyen enteros mientras lo demás se apaga. */
  readonly golpes: GainNode;
  /** Se oye aunque el juego esté en pausa: muestras del menú. */
  readonly muestras: GainNode;
  readonly motor: GainNode;
  /** Lo que se mande aquí rebota en el entorno: da aire y distancia a lo que suena. */
  readonly eco: GainNode;
  readonly volumen: Mando;
  readonly pausa: Mando;
  readonly apagado: Mando;
  readonly bajada: Mando;

  constructor(readonly ctx: AudioContext, volumen: number, pausado: boolean) {
    // Todo → tono de cámara lenta → pausa → limitador → tope suave → volumen.
    const salida = this.ganancia(volumen);
    salida.connect(ctx.destination);
    const tope = new WaveShaperNode(ctx, { curve: curvaTope() });
    tope.connect(salida);
    // El compresor del navegador sube el nivel por su cuenta; esta ganancia lo devuelve a su sitio.
    const compensa = this.ganancia(0.82, tope);
    const limitador = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 8, ratio: 14, attack: 0.002, release: 0.16 });
    limitador.connect(compensa);
    const pausa = this.ganancia(pausado ? 0 : 1, limitador);
    const bajada = this.ganancia(1, pausa);
    const apagado = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 18000, Q: 0.5 });
    apagado.connect(bajada);
    this.juego = this.ganancia(1, apagado);
    this.avisos = this.ganancia(0.5, limitador);
    this.muestras = this.ganancia(0.62, limitador);
    this.sueltos = this.ganancia(1, this.juego);
    this.golpes = this.ganancia(1, pausa);
    this.motor = this.ganancia(0.62);
    this.eco = this.ganancia(1);
    this.volumen = new Mando(salida.gain, ctx);
    this.pausa = new Mando(pausa.gain, ctx, 0.02);
    this.apagado = new Mando(apagado.frequency, ctx, 0.25);
    this.bajada = new Mando(bajada.gain, ctx, 0.3);
  }

  ganancia(valor: number, destino?: AudioNode) {
    const g = new GainNode(this.ctx, { gain: valor });
    if (destino) g.connect(destino);
    return g;
  }

  filtro(type: BiquadFilterType, frequency: number, Q: number, destino: AudioNode, gain = 0) {
    const f = new BiquadFilterNode(this.ctx, { type, frequency, Q, gain });
    f.connect(destino);
    return f;
  }

  bufer(datos: Float32Array) {
    const b = this.ctx.createBuffer(1, datos.length, MUESTREO);
    b.getChannelData(0).set(datos);
    return b;
  }

  /** Conecta un eco cuando ya está fabricado. */
  montarEco(oidos: readonly Float32Array[], entrada: AudioNode, destino: AudioNode) {
    // Aquí la frecuencia tiene que ser la de la tarjeta; medio tono de diferencia en un eco no se nota.
    const b = this.ctx.createBuffer(2, oidos[0]!.length, this.ctx.sampleRate);
    oidos.forEach((d, i) => b.getChannelData(i).set(d));
    entrada.connect(new ConvolverNode(this.ctx, { buffer: b, disableNormalization: true })).connect(destino);
  }

  bucle(bufer: AudioBuffer, destino: AudioNode, desde = 0, cuando = 0) {
    const f = new AudioBufferSourceNode(this.ctx, { buffer: bufer, loop: true });
    f.connect(destino);
    f.start(cuando, desde);
    return f;
  }

  lado(pan: number, destino: AudioNode) {
    const p = new StereoPannerNode(this.ctx, { pan });
    p.connect(destino);
    return p;
  }
}

/** Recta hasta 0,8 y luego se dobla sin llegar nunca a 1: ningún golpe puede saturar la salida. */
function curvaTope() {
  const c = new Float32Array(4097);
  for (let i = 0; i < c.length; i++) {
    const x = i / 2048 - 1;
    const a = Math.abs(x);
    c[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.17 * Math.tanh((a - 0.8) / 0.17));
  }
  return c;
}

/**
 * Un motor sonando: grabaciones reales a varias vueltas que giran a la vez y en fase. Una sola fuente marca las vueltas.
 * Nunca suena igual dos segundos seguidos: las vueltas y la fuerza respiran, y a ritmo constante se relaja.
 */
class VozMotor {
  readonly salida: GainNode;
  private readonly rpm: Mando;
  private readonly niveles: readonly [Mando, Mando];
  private readonly regimenes: readonly (readonly [vueltas: number[], ganancias: Float32Array, mandos: Mando[]])[];
  private readonly fuentes: AudioScheduledSourceNode[] = [];
  private t = Math.random() * 100;
  private antes = 0;
  private esfuerzo = 1;

  constructor(private readonly ctx: BaseAudioContext, bucles: Motor, destino: AudioNode) {
    const inicio = ctx.currentTime + 0.02;
    this.salida = new GainNode(ctx, { gain: 1 });
    this.salida.connect(destino);
    const vueltas = new ConstantSourceNode(ctx, { offset: RPM_MIN });
    vueltas.start(inicio);
    this.fuentes.push(vueltas);
    const grupo = (nivel: GainNode, lista: Motor['con']) => {
      nivel.connect(this.salida);
      const mandos = lista.map(({ bufer, rpm }) => {
        const ganancia = new GainNode(ctx, { gain: 0 });
        ganancia.connect(nivel);
        const f = new AudioBufferSourceNode(ctx, { buffer: bufer, loop: true, playbackRate: 0 });
        f.connect(ganancia);
        f.start(inicio);
        this.fuentes.push(f);
        vueltas.connect(new GainNode(ctx, { gain: 1 / rpm })).connect(f.playbackRate);
        return new Mando(ganancia.gain, ctx, 0.025);
      });
      return [lista.map((x) => x.rpm), new Float32Array(lista.length), mandos] as const;
    };
    const [con, sin] = [new GainNode(ctx, { gain: 0 }), new GainNode(ctx, { gain: 0 })];
    this.regimenes = [grupo(con, bucles.con), grupo(sin, bucles.sin)];
    this.rpm = new Mando(vueltas.offset, ctx, 0.022);
    this.niveles = [new Mando(con.gain, ctx, 0.03), new Mando(sin.gain, ctx, 0.04)];
  }

  /** `tono` sube o baja la altura, como al acercarse o alejarse. */
  mover(dt: number, rpm: number, carga: number, nivel = 1, tono = 1) {
    const t = (this.t += dt);
    const alto = (rpm - RPM_MIN) / (RPM_MAX - RPM_MIN);
    // Ralentí vivo: las vueltas bailan un poco y se asientan al acelerar.
    const ralenti = limitar(1 - alto * 6, 0, 1);
    const baile = Math.sin(t * 5.3) * 0.5 + Math.sin(t * 8.9 + 1) * 0.3 + Math.sin(t * 2.1 + 2) * 0.6;
    const pulso = (Math.sin(t * 7.3) + Math.sin(t * 11.9 + 1) + Math.sin(t * 3.1 + 2)) / 3;
    this.rpm.fijar(rpm * tono * (1 + 0.016 * ralenti * baile + 0.005 * pulso + 0.0015 * Math.sin(t * 31)));
    if (dt > 0) {
      const empuje = limitar(Math.abs(rpm - this.antes) / dt / 700, 0, 1);
      this.esfuerzo = suavizar(this.esfuerzo, empuje, empuje > this.esfuerzo ? 9 : 0.7, dt);
      this.antes = rpm;
    }

    let suma = 0;
    for (const [vueltas, ganancias, mandos] of this.regimenes) {
      suma = 0;
      gananciasBanco(rpm, vueltas, ganancias);
      mandos.forEach((m, i) => {
        suma += ganancias[i]!;
        m.fijar(ganancias[i]!);
      });
    }
    // Los regímenes vecinos van en fase y se parecen: sin esto, a medio camino sube el nivel.
    const enFase = 1 / Math.sqrt(1 + 0.35 * (suma * suma - 1));
    const respira = 1 + 0.06 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 2.3 + 1);
    const presencia = nivel * enFase * respira * mezclar(0.8, 1, Math.sqrt(limitar(alto, 0, 1))) * mezclar(0.72, 1, this.esfuerzo);
    const giro = (limitar(carga * (1 - 0.12 * (1 - this.esfuerzo) * (1 + pulso)), 0, 1) * Math.PI) / 2;
    this.niveles[0].fijar(Math.sin(giro) * presencia);
    this.niveles[1].fijar(Math.cos(giro) * presencia * 0.66);
  }

  /** Se apaga en un momento y suelta sus fuentes. */
  parar() {
    const fin = this.ctx.currentTime + 0.25;
    this.salida.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    for (const f of this.fuentes) f.stop(fin);
    setTimeout(() => this.salida.disconnect(), 400);
  }
}

/** El motor del rival: más o menos fuerte, claro y a un lado según dónde esté. */
class VozRival {
  private readonly voz: VozMotor;
  private readonly nivel: Mando;
  private readonly claridad: Mando;
  private readonly pan: Mando;

  constructor(mesa: Mesa, motor: Motor) {
    const nivel = mesa.ganancia(0, mesa.juego);
    const pan = new StereoPannerNode(mesa.ctx, { pan: 0 });
    pan.connect(nivel);
    pan.connect(mesa.ganancia(0.4)).connect(nivel);
    const filtro = mesa.filtro('lowpass', 6000, 0.6, pan);
    this.voz = new VozMotor(mesa.ctx, motor, filtro);
    this.nivel = new Mando(nivel.gain, mesa.ctx, 0.06);
    this.claridad = new Mando(filtro.frequency, mesa.ctx, 0.1);
    this.pan = new Mando(pan.pan, mesa.ctx, 0.05);
  }

  mover(dt: number, r: SonidoRival | undefined) {
    const d = r ? Math.hypot(r.ds, r.dx * 1.5) : 999;
    this.nivel.fijar(d > 160 ? 0 : 0.55 / (1 + (d / 11) ** 1.5));
    if (!r || d > 200) return;
    this.claridad.fijar(limitar(9000 - d * 90, 900, 9000));
    this.pan.fijar(limitar((r.dx / Math.max(Math.abs(r.ds), 2.5)) * 0.8, -0.85, 0.85));
    // Suena más agudo al acercarse y más grave al alejarse.
    this.voz.mover(dt, limitar(r.rpm, 700, 8000), r.carga, 1, limitar(340 / (340 - limitar(r.acercamiento, -60, 60)), 0.82, 1.22));
  }

  parar() { this.voz.parar(); }
}

/** Bucles y sonidos sueltos ya cargados, con los mandos que los mueven en cada imagen. */
class Instrumentos {
  readonly corte: Mando;
  readonly petardeos: AudioBuffer[];
  readonly choques: AudioBuffer[];
  readonly toques: AudioBuffer[];
  readonly vallas: AudioBuffer[];
  readonly cuerpos: AudioBuffer[];
  readonly crujidos: AudioBuffer[];
  readonly cristales: AudioBuffer[];
  readonly restos: AudioBuffer[];
  readonly pasadas: AudioBuffer[];
  readonly encendido: AudioBuffer;
  readonly alivio: AudioBuffer;

  private motor: VozMotor;
  private readonly rivales: (VozRival | undefined)[] = [];
  private readonly brillo: Mando;
  /** Cuánto motor rebota en el entorno: mucho en un túnel. */
  private readonly rebote: Mando;
  private readonly reboteGolpes: Mando;
  private readonly cuerpo: Mando;
  private readonly temblor: Mando;
  private readonly viento: Mando;
  private readonly tonoViento: Mando;
  private readonly rodadura: Mando;
  private readonly tonoRodadura: Mando;
  private readonly tierra: Mando;
  private readonly tonoTierra: Mando;
  private readonly chirrido: Mando;
  private readonly tonoChirrido: Mando;
  private readonly roce: Mando;
  private readonly tonoRoce: Mando;
  private readonly chorro: Mando;
  private readonly tonoChorro: Mando;
  private reloj = Math.random() * 100;
  private enCorte = 0;

  constructor(private readonly mesa: Mesa, b: BancoSonidos, g: Grabaciones, motor: Motor) {
    const { ctx, juego } = mesa;
    const mando = (p: AudioParam, tau?: number) => new Mando(p, ctx, tau);
    const inicio = ctx.currentTime + 0.02;

    const cuerpo = mesa.filtro('lowshelf', 260, 0.7, juego);
    const brillo = mesa.filtro('lowpass', 12000, 0.6, cuerpo);
    const rebote = mesa.ganancia(0.3, mesa.eco);
    brillo.connect(rebote);
    this.rebote = mando(rebote.gain, 0.12);
    // En campo abierto un golpe apenas vuelve; dentro de un túnel, retumba.
    const reboteGolpes = mesa.ganancia(0, mesa.eco);
    mesa.golpes.connect(reboteGolpes);
    this.reboteGolpes = mando(reboteGolpes.gain, 0.12);
    const corte = mesa.ganancia(1, brillo);
    // Corte de encendido en la zona roja: el nivel tiembla a golpes, sin cortes secos.
    const temblor = mesa.ganancia(1, corte);
    mesa.motor.connect(temblor);
    const vaiven = new OscillatorNode(ctx, { type: 'square', frequency: 15 });
    const hondura = mesa.ganancia(0);
    hondura.connect(temblor.gain);
    vaiven.connect(mesa.filtro('lowpass', 90, 0.5, hondura));
    vaiven.start(inicio);
    this.motor = new VozMotor(ctx, motor, mesa.motor);
    this.corte = mando(corte.gain, 0.01);
    this.brillo = mando(brillo.frequency, 0.12);
    this.cuerpo = mando(cuerpo.gain, 0.12);
    this.temblor = mando(hondura.gain, 0.03);

    // Viento: dos tomas distintas del mismo ruido, una por oído.
    const ruido = mesa.bufer(b.ruido);
    const viento = mesa.ganancia(0, juego);
    this.viento = mando(viento.gain, 0.12);
    const tonoViento = new ConstantSourceNode(ctx, { offset: 300 });
    tonoViento.start(inicio);
    this.tonoViento = mando(tonoViento.offset, 0.15);
    for (const l of [-1, 1]) {
      const f = mesa.filtro('bandpass', 0, 0.45, mesa.lado(l * 0.85, viento));
      tonoViento.connect(f.frequency);
      mesa.bucle(ruido, f, 1 + l * 0.7);
    }

    const rodadura = mesa.ganancia(0, juego);
    const tonoRodadura = mesa.filtro('bandpass', 200, 0.8, rodadura);
    mesa.bucle(ruido, tonoRodadura, 2.4);
    this.rodadura = mando(rodadura.gain, 0.08);
    this.tonoRodadura = mando(tonoRodadura.frequency, 0.1);

    const capa = (bufer: AudioBuffer): [Mando, Mando] => {
      const nivel = mesa.ganancia(0, juego);
      const f = mesa.bucle(bufer, nivel);
      return [mando(nivel.gain, 0.045), mando(f.playbackRate, 0.08)];
    };
    [this.tierra, this.tonoTierra] = capa(mesa.bufer(b.tierra));
    [this.chirrido, this.tonoChirrido] = capa(mesa.bufer(b.chirrido));
    [this.roce, this.tonoRoce] = capa(g.roce);

    // Nitro: chorro de aire.
    const chorro = mesa.ganancia(0, juego);
    const tonoChorro = mesa.filtro('bandpass', 700, 0.55, mesa.filtro('lowpass', 6500, 0.6, chorro));
    mesa.bucle(ruido, tonoChorro, 0.9);
    this.chorro = mando(chorro.gain, 0.09);
    this.tonoChorro = mando(tonoChorro.frequency, 0.35);
    this.petardeos = g.petardeos;
    this.choques = g.choques;
    this.toques = g.toques;
    this.vallas = g.vallas;
    this.cuerpos = g.cuerpos;
    this.crujidos = g.crujidos;
    this.cristales = g.cristales;
    this.restos = g.restos;
    this.pasadas = b.pasadas.map((d) => mesa.bufer(d));
    this.encendido = mesa.bufer(b.encendido);
    this.alivio = mesa.bufer(b.alivio);
    mesa.montarEco(b.eco, mesa.eco, mesa.juego);
    const campo = mesa.ganancia(0.1);
    mesa.golpes.connect(campo);
    mesa.montarEco(b.ecoGolpe, campo, mesa.juego);
  }

  /** Cambia de motor sin cortes: el anterior se apaga mientras entra el nuevo. */
  ponerMotor(m: Motor) {
    this.motor.parar();
    this.motor = new VozMotor(this.mesa.ctx, m, this.mesa.motor);
  }

  ponerRival(i: number, m: Motor | null) {
    this.rivales[i]?.parar();
    this.rivales[i] = m ? new VozRival(this.mesa, m) : undefined;
  }

  actualizar(e: EstadoSonido, rpm: number, carga: number) {
    const t = (this.reloj += e.dt);
    const v = Math.abs(e.v);
    this.motor.mover(e.dt, rpm, carga, (e.camaraDentro ? 1.2 : 1) * (e.nitro ? 1.12 : 1));
    for (const [i, r] of this.rivales.entries()) r?.mover(e.dt, e.rivales?.[i]);
    this.brillo.fijar(e.camaraDentro ? 2600 : mezclar(6500, 12000, carga));
    this.cuerpo.fijar(e.camaraDentro ? 4 : 0);
    this.rebote.fijar(0.3 + e.tunel * 1.1);
    this.reboteGolpes.fijar(e.tunel * 0.5);
    // En el corte tiembla con fuerza al llegar; si se queda ahí, casi deja de notarse para no cansar.
    this.enCorte = rpm > 7600 && carga > 0.5 ? this.enCorte + e.dt : 0;
    this.temblor.fijar(this.enCorte > 0 ? (this.enCorte < 0.9 ? 0.24 : 0.06) : 0);

    const aire = limitar(v / 89, 0, 1.15);
    const rafaga = 1 + 0.12 * Math.sin(t * 1.7) + 0.09 * Math.sin(t * 4.1 + 1);
    this.viento.fijar(aire * aire * rafaga * (e.camaraDentro ? 0.95 : 0.62));
    this.tonoViento.fijar(260 + aire * 620 + 60 * Math.sin(t * 1.1));
    const suelo = limitar(v / 12, 0, 1) * mezclar(0.35, 1, limitar(v / 70, 0, 1));
    this.rodadura.fijar(e.enTierra ? 0 : suelo * 0.3);
    this.tonoRodadura.fijar(150 + v * 5);
    this.tierra.fijar(e.enTierra ? suelo * 1.15 : 0);
    this.tonoTierra.fijar(limitar(0.6 + v * 0.011, 0.6, 1.4));

    // Sin adherencia se oye goma; en tierra solo se arrastra grava.
    const patina = limitar((e.deslizamiento - 0.08) / 0.92, 0, 1);
    this.chirrido.fijar(e.enTierra ? 0 : patina ** 0.8 * 0.62);
    this.tonoChirrido.fijar(0.86 + 0.16 * patina + limitar(v / 89, 0, 1) * 0.14);
    this.roce.fijar(limitar(e.rozando, 0, 1) * limitar(0.25 + v / 45, 0, 1) * 0.8);
    this.tonoRoce.fijar(limitar(0.86 + v * 0.004, 0.86, 1.14));

    this.chorro.fijar(e.nitro ? 0.85 : 0, e.nitro ? 0.09 : 0.07);
    this.tonoChorro.fijar(e.nitro ? 1900 : 600);
  }
}

const esperar = (s: number) => new Promise((sigue) => setTimeout(sigue, s * 1000));

/** Un corte de red corto se resuelve solo; si dura más, se vuelve a intentar al continuar o empezar partida. */
const intentar = <T>(esperas: number[], hacer: () => Promise<T>): Promise<T> => hacer().catch((e: unknown) => {
  if (!esperas.length) throw e;
  return esperar(esperas[0]!).then(() => intentar(esperas.slice(1), hacer));
});

/** Vueltas y gas de la muestra del menú en cada instante. */
export function guionMuestra(t: number): [rpm: number, gas: number] {
  const tramos: [hasta: number, desde: number, a: number, gas: number][] = [
    [0.5, 900, 1000, 0], [1.6, 1000, 7300, 1], [1.72, 7300, 5000, 0.1], [2.7, 5000, 7500, 1], [2.82, 7500, 5600, 0.1], [3.9, 5600, 7000, 1], [5.2, 7000, 2600, 0],
  ];
  let inicio = 0;
  for (const [hasta, desde, a, gas] of tramos) {
    if (t < hasta) return [mezclar(desde, a, (t - inicio) / (hasta - inicio)), gas];
    inicio = hasta;
  }
  return [2600, 0];
}

/** Todo el sonido del juego: motor y golpes con grabaciones reales; viento, ruedas y nitro, calculados al empezar. */
export class Sonido {
  private nivel = 0.8;
  private mesa?: Mesa;
  private instrumentos?: Instrumentos;
  private imposible = false;
  private cargando = false;
  private calculado?: Promise<BancoSonidos>;
  private pausado = true;
  private enMenu = true;
  private finAvisos = 0;
  private dormir?: ReturnType<typeof setTimeout>;
  private sonando = 0;
  private rpm = RPM_MIN;
  private carga = 0;
  private golpeGas = 0;
  private nitro = false;
  private rapidez = 0;
  private petardeoHasta = 0;
  private siguientePetardeo = 0;
  private finCorte = 0;
  private ultimaMarcha = -1;
  private cargaAlta = 0;
  private elegido: NombreMotor = 'deportivo';
  private deRivales: NombreMotor[] = [];
  /** Lo que de verdad está montado ahora mismo. */
  private readonly montado: { motor?: NombreMotor; rivales: (NombreMotor | null)[] } = { rivales: [] };
  private readonly motores = new Map<NombreMotor, Promise<Motor>>();
  private muestra?: { voz: VozMotor; reloj: ReturnType<typeof setInterval> };
  private readonly anteriores = new WeakMap<AudioBuffer[], AudioBuffer>();
  private readonly ultimo = { toque: -1, valla: -1, choque: -1, pasada: -1 };

  get volumen() { return this.nivel; }

  set volumen(v: number) {
    this.nivel = Number.isFinite(v) ? limitar(v, 0, 1) : this.nivel;
    this.mesa?.volumen.fijar(this.nivel ** 2);
  }

  get motor() { return this.elegido; }

  /** Motor del coche del jugador. Se puede cambiar en cualquier momento. */
  set motor(m: NombreMotor) {
    this.elegido = m;
    this.rivales = this.deRivales.length;
  }

  /** Cuántos rivales hay: sus motores son siempre distintos del que lleva el jugador. */
  set rivales(n: number) {
    this.deRivales = (['grave', 'agudo', 'turbo'] as const).filter((m) => m !== this.elegido).slice(0, Math.min(n, VOCES));
    this.montar();
  }

  /** Unos segundos del motor elegido, para oírlo en el menú: acelera, cambia dos veces y suelta el gas. */
  probarMotor() {
    this.activar();
    const m = this.mesa;
    if (!m) return;
    const nombre = this.elegido;
    this.callarMuestra();
    this.abrirMotor(nombre).then((bucles) => {
      if (this.elegido !== nombre || !this.enMenu) return;
      this.callarMuestra();
      const voz = new VozMotor(m.ctx, bucles, m.muestras);
      const dura = 5.2;
      this.finAvisos = Math.max(this.finAvisos, m.ctx.currentTime + dura + 0.4);
      this.despertar();
      if (this.pausado) this.dormirLuego();
      const inicio = performance.now();
      let antes = inicio;
      const reloj = setInterval(() => {
        const ahora = performance.now();
        const t = (ahora - inicio) / 1000;
        if (t > dura) { this.callarMuestra(); return; }
        const [rpm, gas] = guionMuestra(t);
        voz.mover((ahora - antes) / 1000, rpm, gas, limitar((dura - t) / 0.5, 0, 1));
        antes = ahora;
      }, 25);
      this.muestra = { voz, reloj };
    }).catch(() => undefined);
  }

  callarMuestra() {
    if (!this.muestra) return;
    clearInterval(this.muestra.reloj);
    this.muestra.voz.parar();
    delete this.muestra;
  }

  /** Hay que llamarla desde una pulsación: los navegadores no dejan sonar nada antes. */
  activar() {
    try {
      if (!this.mesa) {
        if (this.imposible) return;
        const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
        const Contexto = g.AudioContext ?? g.webkitAudioContext;
        if (!Contexto) return;
        this.mesa = new Mesa(new Contexto({ latencyHint: 'interactive' }), this.nivel ** 2, this.pausado);
      }
      if (!this.instrumentos && !this.cargando) this.fabricar();
      this.despertar();
      if (this.pausado) this.dormirLuego();
    } catch {
      // Sin tarjeta de sonido o con el audio bloqueado se juega en silencio.
      this.imposible = !this.mesa;
    }
  }

  pausar() {
    this.enMenu = this.pausado = true;
    this.mesa?.pausa.fijar(0);
    this.dormirLuego();
  }

  reanudar() {
    this.enMenu = this.pausado = false;
    this.callarMuestra();
    clearTimeout(this.dormir);
    this.despertar();
    this.mesa?.pausa.fijar(1, 0.06);
  }

  actualizar(e: EstadoSonido) {
    const m = this.mesa;
    const i = this.instrumentos;
    if (!m || !i || this.pausado) return;
    const dt = limitar(e.dt, 0, 0.1);
    const ahora = m.ctx.currentTime;
    this.rapidez = Math.abs(e.v);

    // Las vueltas llegan a saltos en los cambios: se redondean lo justo para oír la caída sin escalón.
    this.golpeGas = suavizar(this.golpeGas, 0, 7, dt);
    this.rpm = suavizar(this.rpm, limitar(e.rpm, 700, 8000), 30, dt);
    const pedida = limitar(e.carga, 0, 1);
    this.carga = suavizar(this.carga, pedida, 18, dt);
    this.cargaAlta = Math.max(suavizar(this.cargaAlta, 0, 3, dt), this.carga);
    i.actualizar(e, limitar(this.rpm + this.golpeGas, 700, 8000), limitar(this.carga + this.golpeGas / 1500, 0, 1));
    if (this.finCorte && ahora >= this.finCorte) {
      this.finCorte = 0;
      i.corte.fijar(1, 0.018);
    }

    // Al levantar el pie a muchas vueltas, la gasolina que sobra petardea en el escape.
    // La pausa de gas de un cambio de marcha no cuenta: ya tiene su propio estallido.
    if (ahora - this.ultimaMarcha > 0.4 && pedida < 0.15 && this.cargaAlta > 0.6 && this.rpm > 4300) {
      this.cargaAlta = 0;
      this.petardeoHasta = ahora + azarEntre(0.5, 1.1);
      this.siguientePetardeo = ahora + azarEntre(0.06, 0.14);
    }
    if (ahora < this.petardeoHasta && ahora >= this.siguientePetardeo) {
      if (pedida > 0.3 || this.rpm < 2800) this.petardeoHasta = 0;
      else {
        this.siguientePetardeo = ahora + azarEntre(0.035, 0.2);
        this.petardeo(azarEntre(0.12, 0.38));
      }
    }

    m.apagado.fijar(e.lento ? 480 : 18000, e.lento ? 0.22 : 0.1);
    m.bajada.fijar(e.lento ? 0.45 : 1, e.lento ? 0.35 : 0.12);

    if (e.nitro !== this.nitro) {
      this.nitro = e.nitro;
      if (e.nitro) this.soltar(i.encendido, 0.6, 0, azarEntre(0.94, 1.07));
      else this.soltar(i.alivio, 0.42, 0, azarEntre(0.9, 1.1));
    }
  }

  cambioMarcha(sube: boolean) {
    const i = this.instrumentos;
    if (!this.mesa || !i || this.pausado) return;
    this.ultimaMarcha = this.mesa.ctx.currentTime;
    if (sube) {
      // Corte de encendido brevísimo y estallido al volver a dar gas.
      i.corte.fijar(0.38, 0.008);
      this.finCorte = this.mesa.ctx.currentTime + 0.05;
      this.petardeo(mezclar(0.16, 0.42, limitar((this.rpm - 3000) / 4500, 0, 1)) * azarEntre(0.85, 1.15), 0.045);
    } else {
      this.golpeGas = azarEntre(500, 800);
      this.petardeo(azarEntre(0.1, 0.22), 0.05);
    }
  }

  golpe(tipo: Golpe, fuerza: number, lado: number) {
    const i = this.instrumentos;
    if (!i || !this.libre(tipo, tipo === 'choque' ? 0.25 : 0.11)) return;
    // Contra la valla solo cuenta la velocidad de lado, que siempre es menor: con la mitad ya es un golpe serio.
    const f = limitar(Math.abs(fuerza) / (tipo === 'valla' ? 25 : 45), 0, 1.25) ** 0.65;
    const pan = limitar(lado, -1, 1) * 0.65;
    // El motor se aparta un instante: el golpe manda.
    i.corte.fijar(tipo === 'choque' ? 0.12 : mezclar(0.75, 0.4, limitar(f, 0, 1)), 0.012);
    this.finCorte = this.mesa!.ctx.currentTime + (tipo === 'choque' ? 0.6 : 0.16);
    // Flojo es un golpe sordo; cuanto más fuerte, más grave pesa, más claro cruje y más cosas se rompen.
    const claridad = mezclar(1700, 16000, limitar(tipo === 'choque' ? 0.3 + 0.7 * f : f, 0, 1) ** 2);
    const rotura = limitar((f - 0.35) / 0.65, 0, 1.2);
    const dar = (tomas: AudioBuffer[], nivel: number, donde: number, retraso = 0) => {
      if (nivel > 0.02) this.soltar(this.elegir(tomas), nivel, donde, azarEntre(0.95, 1.06), retraso, 0, claridad);
    };
    if (tipo === 'choque') {
      dar(i.choques, 0.5 + 0.65 * f, pan * 0.5);
      dar(i.cuerpos, 0.1 + 0.65 * f, pan * 0.2);
      dar(i.cristales, 0.05 + 0.4 * rotura, pan + azarEntre(-0.3, 0.3), azarEntre(0.03, 0.08));
      dar(i.restos, 0.06 + 0.3 * rotura, azarEntre(-0.6, 0.6), azarEntre(0.2, 0.4));
      // La chapa sigue arrugándose mientras el coche rebota.
      dar(i.crujidos, 0.65 * (rotura - 0.4), pan * 0.3, azarEntre(0.08, 0.14));
      dar(i.crujidos, 0.35 * (rotura - 0.6), -pan * 0.4, azarEntre(0.32, 0.5));
    } else {
      dar(tipo === 'toque' ? i.toques : i.vallas, 0.52 + 0.7 * f, pan);
      dar(i.cuerpos, 0.15 + 0.4 * f, pan * 0.4);
      dar(i.crujidos, 0.55 * rotura, pan * 0.8, azarEntre(0, 0.015));
      dar(i.restos, 0.35 * (rotura - 0.5), pan + azarEntre(-0.3, 0.3), azarEntre(0.12, 0.25));
    }
  }

  pasada(lado: number, contrario: boolean) {
    const m = this.mesa;
    const i = this.instrumentos;
    if (!m || !i || !this.libre('pasada', 0.12)) return;
    const viveza = limitar(0.55 + this.rapidez / 120, 0.55, 1.2);
    const rapidez = (contrario ? 1.35 : 0.95) * azarEntre(0.93, 1.08);
    const pan = this.soltar(i.pasadas[Math.random() < 0.5 ? 0 : 1]!, (contrario ? 0.95 : 0.5) * viveza, lado * 0.35, rapidez);
    // Llega casi de frente y se escapa hacia su lado.
    pan?.setTargetAtTime(limitar(lado, -1, 1) * 0.95, m.ctx.currentTime + 0.18 / rapidez, 0.07);
  }

  aviso(tipo: Aviso) {
    const m = this.mesa;
    if (!m) return;
    this.despertar();
    const notas: Record<Aviso, readonly (readonly [tono: number, cuando: number, dura: number, nivel: number])[]> = {
      cuenta: [[523, 0, 0.16, 0.5]],
      adelante: [[1047, 0, 0.5, 0.5], [784, 0, 0.5, 0.25]],
      control: [[784, 0, 0.14, 0.4], [1175, 0.09, 0.32, 0.4]],
      fin: [[523, 0, 0.28, 0.4], [415, 0.2, 0.3, 0.4], [349, 0.4, 0.8, 0.45]],
      victoria: [[523, 0, 0.2, 0.36], [659, 0.12, 0.2, 0.36], [784, 0.24, 0.25, 0.36], [1047, 0.38, 0.9, 0.42], [784, 0.38, 0.9, 0.22], [659, 0.38, 0.9, 0.18]],
    };
    const ahora = m.ctx.currentTime + 0.01;
    for (const [tono, cuando, dura, nivel] of notas[tipo]) {
      // Seno con un poco de triángulo a la octava: suave, como una marimba.
      for (const [k, type, parte] of [[1, 'sine', 1], [2, 'triangle', 0.18]] as const) {
        const g = new GainNode(m.ctx, { gain: 0 });
        g.connect(m.avisos);
        const t = ahora + cuando;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(nivel * parte, t + 0.008);
        g.gain.setTargetAtTime(0, t + 0.008, dura / (3 * k));
        const o = new OscillatorNode(m.ctx, { type, frequency: tono * k });
        o.connect(g);
        o.start(t);
        o.stop(t + dura * 2.2);
        o.onended = () => g.disconnect();
        this.finAvisos = Math.max(this.finAvisos, t + dura * 2.2);
      }
    }
    if (this.pausado) this.dormirLuego();
  }

  // -------------------------------------------------------------------- Interior

  /** Abre las grabaciones y calcula el resto a ratos; hasta que termina solo suenan los avisos. */
  private fabricar() {
    const mesa = this.mesa!;
    this.cargando = true;
    this.calculado ??= new Promise<BancoSonidos>((listo, fallo) => {
      const trabajo = renderizarTodo();
      const turno = () => {
        try {
          const limite = performance.now() + TURNO_MS;
          do {
            const paso = trabajo.next();
            if (paso.done) return listo(paso.value);
          } while (performance.now() < limite);
          setTimeout(turno, 4);
        } catch (e) {
          fallo(e);
        }
      };
      setTimeout(turno, 0);
    });
    const motor = this.elegido;
    Promise.all([this.calculado, intentar([1, 3, 8], () => cargarGrabaciones(mesa.ctx)), this.abrirMotor(motor)]).then(([b, g, m]) => {
      this.instrumentos = new Instrumentos(mesa, b, g, m);
      this.montado.motor = motor;
      this.montar();
    }).catch(() => {
      // Falta memoria, red o alguna función del navegador: la partida sigue sin sonido.
    }).finally(() => { this.cargando = false; });
  }

  private abrirMotor(nombre: NombreMotor): Promise<Motor> {
    const ctx = this.mesa!.ctx;
    let p = this.motores.get(nombre);
    if (!p) {
      p = intentar([1, 3, 8], () => cargarMotor(ctx, nombre));
      this.motores.set(nombre, p);
      p.catch(() => this.motores.delete(nombre));
    }
    return p;
  }

  /** Pone los motores que tocan en cuanto están descargados. Si faltan, sigue sonando lo que había. */
  private montar() {
    const i = this.instrumentos;
    if (!i) return;
    const { elegido } = this;
    if (this.montado.motor !== elegido) {
      this.abrirMotor(elegido).then((m) => {
        if (this.elegido !== elegido || this.montado.motor === elegido) return;
        this.montado.motor = elegido;
        i.ponerMotor(m);
      }).catch(() => undefined);
    }
    const { rivales } = this.montado;
    for (let k = 0; k < VOCES; k++) {
      const suyo = this.deRivales[k] ?? null;
      if ((rivales[k] ?? null) === suyo) continue;
      if (!suyo) {
        rivales[k] = null;
        i.ponerRival(k, null);
        continue;
      }
      this.abrirMotor(suyo).then((m) => {
        if (this.deRivales[k] !== suyo || rivales[k] === suyo) return;
        rivales[k] = suyo;
        i.ponerRival(k, m);
      }).catch(() => undefined);
    }
  }

  private despertar() {
    const ctx = this.mesa?.ctx;
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') return;
    // Un altavoz Bluetooth tarda en arrancar: la hora de dormir se calcula cuando ya suena.
    ctx.resume().then(() => { if (this.pausado) this.dormirLuego(); }).catch(() => {});
  }

  /** Detiene la tarjeta cuando acaba el apagado y no queda ningún aviso sonando. */
  private dormirLuego() {
    clearTimeout(this.dormir);
    const ctx = this.mesa?.ctx;
    if (!ctx) return;
    const espera = Math.max(0.16, this.finAvisos - ctx.currentTime);
    this.dormir = setTimeout(() => {
      if (this.pausado && ctx.state === 'running') {
        // Si mientras tanto se ha reanudado la partida o hay una muestra que oír, hay que volver a despertarla.
        ctx.suspend().then(() => {
          if (this.pausado && this.finAvisos <= ctx.currentTime) return;
          this.despertar();
          if (this.pausado) this.dormirLuego();
        }).catch(() => {});
      }
    }, espera * 1000);
  }

  /** Evita que un contacto que dura varias imágenes dispare el mismo golpe sin parar. */
  private libre(clave: keyof Sonido['ultimo'], espera: number) {
    const ahora = this.mesa?.ctx.currentTime ?? 0;
    if (this.pausado || !this.mesa || ahora - this.ultimo[clave] < espera) return false;
    this.ultimo[clave] = ahora;
    return true;
  }

  /** Una variante al azar, nunca la misma dos veces seguidas. */
  private elegir(l: AudioBuffer[]) {
    const resto = l.length > 1 ? l.filter((x) => x !== this.anteriores.get(l)) : l;
    const x = resto[Math.floor(Math.random() * resto.length)]!;
    this.anteriores.set(l, x);
    return x;
  }

  private petardeo(nivel: number, retraso = 0) {
    this.soltar(this.elegir(this.instrumentos!.petardeos), nivel, azarEntre(-0.15, 0.15), azarEntre(0.75, 1.1), retraso, 0.5);
  }

  /** Lanza un sonido suelto y devuelve su posición entre los dos oídos por si hay que moverlo. */
  private soltar(bufer: AudioBuffer, nivel: number, pan: number, rapidez: number, retraso = 0, eco = 0, claridad = 0) {
    const m = this.mesa;
    if (!m || this.sonando >= MAX_SUELTOS) return undefined;
    // Con `claridad` (Hz) es un golpe: va por su propio camino y por encima de ese tono se apaga.
    const tono = claridad ? m.filtro('lowpass', claridad, 0.5, m.golpes) : undefined;
    const lado = m.lado(limitar(pan, -1, 1), tono ?? m.sueltos);
    const g = m.ganancia(nivel, lado);
    if (eco) g.connect(m.ganancia(eco, m.eco));
    const f = new AudioBufferSourceNode(m.ctx, { buffer: bufer, playbackRate: rapidez });
    f.connect(g);
    this.sonando++;
    f.onended = () => {
      this.sonando--;
      g.disconnect();
      lado.disconnect();
      tono?.disconnect();
    };
    f.start(m.ctx.currentTime + retraso);
    return lado.pan;
  }
}
