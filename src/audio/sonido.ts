import { limitar, mezclar, suavizar } from '../nucleo/util';
import { gananciasBanco, MUESTREO, REGIMENES, renderizarTodo, RPM_MAX, RPM_MIN, type BancoSonidos } from './sintesis';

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
  /** Cámara lenta del choque: todo suena apagado y lejano. */
  lento: boolean;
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
  readonly motor: GainNode;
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
    const compensa = this.ganancia(0.72, tope);
    const limitador = new DynamicsCompressorNode(ctx, { threshold: -9, knee: 8, ratio: 14, attack: 0.002, release: 0.16 });
    limitador.connect(compensa);
    const pausa = this.ganancia(pausado ? 0 : 1, limitador);
    const bajada = this.ganancia(1, pausa);
    const apagado = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 18000, Q: 0.5 });
    apagado.connect(bajada);
    this.juego = this.ganancia(1, apagado);
    this.avisos = this.ganancia(0.5, limitador);
    this.sueltos = this.ganancia(1, this.juego);
    this.motor = this.ganancia(0.7);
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

/** Bucles y sonidos sueltos ya cargados, con los mandos que los mueven en cada imagen. */
class Instrumentos {
  readonly rpm: Mando;
  readonly corte: Mando;
  readonly petardeos: AudioBuffer[];
  readonly crujidos: AudioBuffer[];
  readonly cristales: AudioBuffer[];
  readonly pasadas: AudioBuffer[];
  readonly grave: AudioBuffer;
  readonly valla: AudioBuffer;
  readonly encendido: AudioBuffer;
  readonly alivio: AudioBuffer;

  private readonly conCarga: Mando[] = [];
  private readonly sinCarga: Mando[] = [];
  private readonly nivelCarga: Mando;
  private readonly nivelSuelta: Mando;
  private readonly brillo: Mando;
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
  private readonly turbina: Mando;
  private readonly tonoTurbina: Mando;
  private readonly bancos = new Float32Array(REGIMENES.length);
  private reloj = Math.random() * 100;
  private enCorte = 0;

  constructor(mesa: Mesa, b: BancoSonidos) {
    const { ctx, juego } = mesa;
    const mando = (p: AudioParam, tau?: number) => new Mando(p, ctx, tau);
    const inicio = ctx.currentTime + 0.02;

    // Motor: todas las grabaciones giran a la vez y en fase; una sola fuente marca las vueltas.
    const cuerpo = mesa.filtro('lowshelf', 260, 0.7, juego);
    const brillo = mesa.filtro('lowpass', 12000, 0.6, cuerpo);
    const corte = mesa.ganancia(1, brillo);
    // Corte de encendido en la zona roja: el nivel tiembla a golpes, sin cortes secos.
    const temblor = mesa.ganancia(1, corte);
    mesa.motor.connect(temblor);
    const vaiven = new OscillatorNode(ctx, { type: 'square', frequency: 15 });
    const hondura = mesa.ganancia(0);
    hondura.connect(temblor.gain);
    vaiven.connect(mesa.filtro('lowpass', 90, 0.5, hondura));
    vaiven.start(inicio);
    const vueltas = new ConstantSourceNode(ctx, { offset: RPM_MIN });
    vueltas.start(inicio);
    const grupo = (nivel: GainNode, bucles: BancoSonidos['conCarga'], mandos: Mando[]) => {
      nivel.connect(mesa.motor);
      for (const { datos, rpm } of bucles) {
        const g = mesa.ganancia(0, nivel);
        const f = mesa.bucle(mesa.bufer(datos), g, 0, inicio);
        f.playbackRate.value = 0;
        const escala = mesa.ganancia(1 / rpm);
        vueltas.connect(escala).connect(f.playbackRate);
        mandos.push(mando(g.gain, 0.025));
      }
    };
    const conCarga = mesa.ganancia(0);
    const sinCarga = mesa.ganancia(0);
    grupo(conCarga, b.conCarga, this.conCarga);
    grupo(sinCarga, b.sinCarga, this.sinCarga);
    this.rpm = mando(vueltas.offset, 0.022);
    this.corte = mando(corte.gain, 0.01);
    this.nivelCarga = mando(conCarga.gain, 0.03);
    this.nivelSuelta = mando(sinCarga.gain, 0.04);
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

    const capa = (datos: Float32Array): [Mando, Mando] => {
      const g = mesa.ganancia(0, juego);
      const f = mesa.bucle(mesa.bufer(datos), g);
      return [mando(g.gain, 0.045), mando(f.playbackRate, 0.08)];
    };
    [this.tierra, this.tonoTierra] = capa(b.tierra);
    [this.chirrido, this.tonoChirrido] = capa(b.chirrido);
    [this.roce, this.tonoRoce] = capa(b.roce);

    // Nitro: chorro de aire y una turbina apenas audible que sube de vueltas.
    const chorro = mesa.ganancia(0, juego);
    const tonoChorro = mesa.filtro('bandpass', 700, 0.55, mesa.filtro('lowpass', 6500, 0.6, chorro));
    mesa.bucle(ruido, tonoChorro, 0.9);
    this.chorro = mando(chorro.gain, 0.09);
    this.tonoChorro = mando(tonoChorro.frequency, 0.35);
    const turbina = mesa.ganancia(0, juego);
    const agudos = mesa.filtro('lowpass', 5200, 0.6, turbina);
    const giro = new ConstantSourceNode(ctx, { offset: 500 });
    giro.start(inicio);
    for (const [k, nivel] of [[1, 0.6], [1.013, 0.45], [1.51, 0.3]] as const) {
      const o = new OscillatorNode(ctx, { type: 'sine', frequency: 0 });
      giro.connect(mesa.ganancia(k)).connect(o.frequency);
      o.connect(mesa.ganancia(nivel, agudos));
      o.start(inicio);
    }
    // Aire girando con ella: le quita el aspecto de pitido.
    const silbo = mesa.filtro('bandpass', 0, 9, mesa.ganancia(9, agudos));
    giro.connect(silbo.frequency);
    mesa.bucle(ruido, silbo, 0.2);
    this.turbina = mando(turbina.gain, 0.16);
    this.tonoTurbina = mando(giro.offset, 0.55);

    this.petardeos = b.petardeos.map((d) => mesa.bufer(d));
    this.crujidos = b.crujidos.map((d) => mesa.bufer(d));
    this.cristales = b.cristales.map((d) => mesa.bufer(d));
    this.pasadas = b.pasadas.map((d) => mesa.bufer(d));
    this.grave = mesa.bufer(b.grave);
    this.valla = mesa.bufer(b.valla);
    this.encendido = mesa.bufer(b.encendido);
    this.alivio = mesa.bufer(b.alivio);
  }

  actualizar(e: EstadoSonido, rpm: number, carga: number) {
    const t = (this.reloj += e.dt);
    const v = Math.abs(e.v);
    const alto = (rpm - RPM_MIN) / (RPM_MAX - RPM_MIN);

    // Ralentí vivo: las vueltas bailan un poco y se asientan al acelerar.
    const ralenti = limitar(1 - alto * 6, 0, 1);
    const baile = Math.sin(t * 5.3) * 0.5 + Math.sin(t * 8.9 + 1) * 0.3 + Math.sin(t * 2.1 + 2) * 0.6;
    this.rpm.fijar(rpm * (1 + 0.016 * ralenti * baile + 0.0012 * Math.sin(t * 31)));

    gananciasBanco(rpm, this.bancos);
    let suma = 0;
    for (let i = 0; i < this.bancos.length; i++) {
      suma += this.bancos[i]!;
      this.conCarga[i]!.fijar(this.bancos[i]!);
      this.sinCarga[i]!.fijar(this.bancos[i]!);
    }
    // Los regímenes vecinos van en fase y se parecen (correlación media 0,35): sin esto, a medio camino sube el nivel.
    const enFase = 1 / Math.sqrt(1 + 0.35 * (suma * suma - 1));
    const presencia = enFase * mezclar(0.8, 1, Math.sqrt(alto)) * (e.camaraDentro ? 1.2 : 1);
    const giro = (carga * Math.PI) / 2;
    this.nivelCarga.fijar(Math.sin(giro) * presencia * (e.nitro ? 1.12 : 1));
    this.nivelSuelta.fijar(Math.cos(giro) * presencia * 0.66);
    this.brillo.fijar(e.camaraDentro ? 2600 : mezclar(6500, 12000, carga));
    this.cuerpo.fijar(e.camaraDentro ? 4 : 0);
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
    this.tonoRoce.fijar(limitar(0.72 + v * 0.006, 0.7, 1.25));

    this.chorro.fijar(e.nitro ? 0.85 : 0, e.nitro ? 0.09 : 0.07);
    this.tonoChorro.fijar(e.nitro ? 1900 : 600);
    this.turbina.fijar(e.nitro ? 0.04 : 0, e.nitro ? 0.3 : 0.16);
    this.tonoTurbina.fijar(e.nitro ? 2350 : 520, e.nitro ? 0.55 : 0.4);
  }
}

/** Todo el sonido del juego, fabricado en el momento: no descarga ningún archivo. */
export class Sonido {
  private nivel = 0.8;
  private mesa?: Mesa;
  private instrumentos?: Instrumentos;
  private imposible = false;
  private pausado = false;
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
  private readonly ultimo = { toque: -1, valla: -1, choque: -1, pasada: -1 };

  get volumen() { return this.nivel; }

  set volumen(v: number) {
    this.nivel = Number.isFinite(v) ? limitar(v, 0, 1) : this.nivel;
    this.mesa?.volumen.fijar(this.nivel ** 2);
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
        this.fabricar();
      }
      this.despertar();
      if (this.pausado) this.dormirLuego();
    } catch {
      // Sin tarjeta de sonido o con el audio bloqueado se juega en silencio.
      this.imposible = !this.mesa;
    }
  }

  pausar() {
    this.pausado = true;
    this.mesa?.pausa.fijar(0);
    this.dormirLuego();
  }

  reanudar() {
    this.pausado = false;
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
    const f = limitar(Math.abs(fuerza) / 45, 0, 1.25) ** 0.65;
    const pan = limitar(lado, -1, 1) * 0.65;
    const elegir = (l: AudioBuffer[]) => l[Math.floor(Math.random() * l.length)]!;
    if (tipo === 'toque') {
      this.soltar(i.grave, 0.2 + 0.6 * f, pan * 0.5, azarEntre(1.15, 1.4));
      this.soltar(elegir(i.crujidos), 0.08 + 0.42 * f, pan, azarEntre(1.15, 1.5));
    } else if (tipo === 'valla') {
      this.soltar(i.grave, 0.2 + 0.65 * f, pan * 0.4, azarEntre(0.95, 1.15));
      this.soltar(i.valla, 0.2 + 0.6 * f, pan, azarEntre(0.88, 1.12));
      this.soltar(elegir(i.crujidos), 0.1 + 0.4 * f, pan, azarEntre(0.95, 1.25), azarEntre(0, 0.02));
    } else {
      // El motor se ahoga un instante: el golpe manda.
      i.corte.fijar(0.15, 0.015);
      this.finCorte = this.mesa!.ctx.currentTime + 0.5;
      this.soltar(i.grave, 0.7 + 0.8 * f, pan * 0.25, azarEntre(0.72, 0.85));
      this.soltar(elegir(i.crujidos), 0.6 + 0.9 * f, pan * 0.6, azarEntre(0.72, 0.9));
      this.soltar(elegir(i.crujidos), 0.35 + 0.6 * f, -pan * 0.4, azarEntre(0.95, 1.2), azarEntre(0.09, 0.17));
      this.soltar(elegir(i.cristales), 0.3 + 0.6 * f, pan + azarEntre(-0.3, 0.3), azarEntre(0.85, 1.1), azarEntre(0.04, 0.09));
      if (f > 0.5) this.soltar(i.grave, 0.35 * f, azarEntre(-0.3, 0.3), azarEntre(0.9, 1.1), azarEntre(0.3, 0.45));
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

  /** Fabrica los sonidos a ratos; hasta que terminan solo suenan los avisos. */
  private fabricar() {
    const trabajo = renderizarTodo();
    const turno = () => {
      try {
        const limite = performance.now() + TURNO_MS;
        do {
          const paso = trabajo.next();
          if (!paso.done) continue;
          this.instrumentos = new Instrumentos(this.mesa!, paso.value);
          return;
        } while (performance.now() < limite);
        setTimeout(turno, 4);
      } catch {
        // Falta memoria o alguna función del navegador: la partida sigue sin sonido.
      }
    };
    setTimeout(turno, 0);
  }

  private despertar() {
    const ctx = this.mesa?.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  }

  /** Detiene la tarjeta cuando acaba el apagado y no queda ningún aviso sonando. */
  private dormirLuego() {
    clearTimeout(this.dormir);
    const ctx = this.mesa?.ctx;
    if (!ctx) return;
    const espera = Math.max(0.16, this.finAvisos - ctx.currentTime);
    this.dormir = setTimeout(() => {
      if (this.pausado && ctx.state === 'running') ctx.suspend().catch(() => {});
    }, espera * 1000);
  }

  /** Evita que un contacto que dura varias imágenes dispare el mismo golpe sin parar. */
  private libre(clave: keyof Sonido['ultimo'], espera: number) {
    const ahora = this.mesa?.ctx.currentTime ?? 0;
    if (this.pausado || !this.mesa || ahora - this.ultimo[clave] < espera) return false;
    this.ultimo[clave] = ahora;
    return true;
  }

  private petardeo(nivel: number, retraso = 0) {
    const l = this.instrumentos!.petardeos;
    this.soltar(l[Math.floor(Math.random() * l.length)]!, nivel, azarEntre(-0.15, 0.15), azarEntre(0.78, 1.3), retraso);
  }

  /** Lanza un sonido suelto y devuelve su posición entre los dos oídos por si hay que moverlo. */
  private soltar(bufer: AudioBuffer, nivel: number, pan: number, rapidez: number, retraso = 0) {
    const m = this.mesa;
    if (!m || this.sonando >= MAX_SUELTOS) return undefined;
    const lado = m.lado(limitar(pan, -1, 1), m.sueltos);
    const g = m.ganancia(nivel, lado);
    const f = new AudioBufferSourceNode(m.ctx, { buffer: bufer, playbackRate: rapidez });
    f.connect(g);
    this.sonando++;
    f.onended = () => {
      this.sonando--;
      lado.disconnect();
    };
    f.start(m.ctx.currentTime + retraso);
    return lado.pan;
  }
}
