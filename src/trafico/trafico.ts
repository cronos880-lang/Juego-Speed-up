import type RAPIER from '@dimforge/rapier3d-compat';
import { CARRETERA, TRAFICO } from '../datos/ajustes';
import { limitar, mezclar } from '../nucleo/util';
import { diferencia, girado, GRUPOS, leerPose, orientacion, verticalidad, type Cuerpo, type Mundo, type Pose } from '../fisica/mundo';

export type Modelo = 'mazda6' | 'claseE' | 'golf2' | 'm3' | 'z280' | 'dmc' | 'brougham' | 'deville' | 'sprinter' | 'camion' | 'trailer';

interface Ficha { semiLargo: number; semiAncho: number; masa: number; alto: number; centro: number; /** De cada cien vehículos, cuántos son así. */ parte: number; pesado?: boolean }
export const MODELOS: Readonly<Record<Modelo, Readonly<Ficha>>> = {
  mazda6: { semiLargo: 2.4, semiAncho: 0.92, masa: 1250, alto: 1.4, centro: 0.45, parte: 13 },
  claseE: { semiLargo: 2.43, semiAncho: 0.93, masa: 1500, alto: 1.4, centro: 0.45, parte: 12 },
  golf2: { semiLargo: 2, semiAncho: 0.84, masa: 950, alto: 1.4, centro: 0.45, parte: 13 },
  m3: { semiLargo: 2.25, semiAncho: 0.9, masa: 1400, alto: 1.35, centro: 0.43, parte: 11 },
  z280: { semiLargo: 2.21, semiAncho: 0.86, masa: 1150, alto: 1.3, centro: 0.42, parte: 6 },
  dmc: { semiLargo: 2.13, semiAncho: 0.95, masa: 1250, alto: 1.2, centro: 0.4, parte: 5 },
  brougham: { semiLargo: 2.8, semiAncho: 0.97, masa: 1900, alto: 1.4, centro: 0.47, parte: 8 },
  deville: { semiLargo: 2.85, semiAncho: 0.98, masa: 2050, alto: 1.4, centro: 0.47, parte: 4 },
  sprinter: { semiLargo: 2.92, semiAncho: 1.0, masa: 2000, alto: 2.5, centro: 0.6, parte: 15 },
  camion: { semiLargo: 6.9, semiAncho: 1.24, masa: 9000, alto: 4.0, centro: 0.9, parte: 7, pesado: true },
  trailer: { semiLargo: 7.52, semiAncho: 1.27, masa: 11000, alto: 3.8, centro: 0.9, parte: 6, pesado: true },
};
const NOMBRES = Object.keys(MODELOS) as Modelo[];

/** Elige modelo según lo habitual que es cada uno. `a` va de 0 a 1. */
export function elegirModelo(a: number): Modelo {
  let resto = a * NOMBRES.reduce((s, n) => s + MODELOS[n].parte, 0);
  return NOMBRES.find((n) => (resto -= MODELOS[n].parte) < 0) ?? 'mazda6';
}
/** Solo tienen cuerpo físico los vehículos que podrían tocar al jugador o ser alcanzados por otro. */
const CERCA = 62;
const LEJOS = 85;

/** Cuerpo físico de un vehículo. Mientras nadie lo toca, lo lleva su conductor. */
export interface Fisico {
  cuerpo: Cuerpo;
  forma: RAPIER.Collider;
  solido: boolean;
  /** Segundos desde que un golpe le quitó el control; 0 si conduce con normalidad. */
  suelto: number;
  /** Demasiado golpeado para seguir la marcha. */
  averiado: boolean;
  pose: Pose;
  posePrevia: Pose;
  vsPrevista: number;
  vxPrevista: number;
}

/** Lo que el tráfico necesita saber del jugador. */
export interface Referencia { s: number; x: number; v: number }

export interface Vehiculo {
  id: number;
  modelo: Modelo;
  /** 1: nuestro sentido. -1: de frente. */
  sentido: 1 | -1;
  s: number;
  sPrevia: number;
  x: number;
  v: number;
  vDeseada: number;
  color: number;
  semiLargo: number;
  semiAncho: number;
  /** Centro de su carril, si un golpe lo ha sacado de él. */
  carril?: number;
  fisico?: Fisico;
}

/**
 * Tráfico civil. Los coches de un mismo sentido nunca se ponen en paralelo:
 * así siempre queda al menos un carril libre en cada sentido.
 */
export class Trafico {
  vehiculos: Vehiculo[] = [];
  private siguienteId = 1;
  private readonly hueco: Record<1 | -1, number> = { 1: 80, [-1]: 90 };

  constructor(private readonly azar: () => number, private readonly mundo: Mundo) {}

  /** Vacía la carretera y la vuelve a llenar dejando libre la zona del jugador. */
  reiniciar(s: number) {
    for (const t of this.vehiculos) this.soltarCuerpo(t);
    this.vehiculos = [];
    this.rellenar(1, s, s + TRAFICO.zonaLibreSalida);
    this.rellenar(-1, s, s + TRAFICO.zonaLibreSalida * 1.6);
  }

  /** Decide qué hace cada conductor. El movimiento de los que tienen cuerpo llega después, en `leer`. */
  mover(jugador: Referencia, dt: number, rivales: readonly Referencia[] = []) {
    const corredores = [jugador, ...rivales];
    for (const sentido of [1, -1] as const) this.moverSentido(sentido, corredores, dt);
    this.vehiculos = this.vehiculos.filter((t) => {
      const d = t.s - jugador.s;
      const queda = d > -TRAFICO.detras - 60 && d < TRAFICO.alcance + 150;
      const cerca = Math.min(...corredores.map((c) => Math.abs(t.s - c.s)));
      if (!queda || (t.fisico && cerca > LEJOS)) this.soltarCuerpo(t);
      if (queda && !t.fisico && cerca < CERCA) this.darCuerpo(t);
      if (t.fisico) this.gobernar(t, t.fisico, dt);
      return queda;
    });
    this.rellenar(1, jugador.s, jugador.s + TRAFICO.zonaLibreSalida);
    this.rellenar(-1, jugador.s, jugador.s + TRAFICO.zonaLibreSalida);
    this.rellenarDetras(jugador);
  }

  /** Recoge las posiciones calculadas por la física. */
  leer() {
    for (const t of this.vehiculos) {
      const f = t.fisico;
      if (!f) continue;
      Object.assign(f.posePrevia, f.pose);
      leerPose(f.cuerpo, f.pose);
      t.s = f.pose.s;
      t.x = f.pose.x;
      const l = f.cuerpo.linvel();
      const desvio = Math.hypot(l.x - f.vxPrevista, -l.z - f.vsPrevista);
      if (desvio > 1) {
        // Algo lo ha golpeado: a partir de aquí manda la física.
        this.descontrolar(f, desvio > 4);
        f.averiado ||= desvio > 13;
        t.carril ??= t.sentido * (Math.abs(t.x) < CARRETERA.anchoCarril ? CARRETERA.carrilesPropios[0] : CARRETERA.carrilesPropios[1]);
      }
      if (f.suelto > 0) t.v = Math.max(0, -l.z * t.sentido);
    }
  }

  /** Empujón decidido por las reglas de un roce, en m/s. */
  empujar(t: Vehiculo, dvs: number, dvx: number) {
    const f = t.fisico;
    if (!f) return;
    t.carril ??= t.x;
    this.descontrolar(f, false);
    const l = f.cuerpo.linvel();
    f.cuerpo.setLinvel({ x: l.x + dvx, y: l.y, z: l.z - dvs }, true);
    f.cuerpo.setAngvel({ x: 0, y: -dvx * 0.12 * t.sentido, z: 0 }, true);
  }

  private descontrolar(f: Fisico, otraVez: boolean) {
    if (f.suelto > 0 && !otraVez) return;
    f.suelto = 0.001;
    f.cuerpo.setGravityScale(1, true);
  }

  masa(t: Vehiculo) { return MODELOS[t.modelo].masa; }

  /** Un vehículo sólido choca físicamente con el jugador. Si no, solo cuentan las reglas de roce. */
  hacerSolido(t: Vehiculo, si: boolean) {
    if (!t.fisico || t.fisico.solido === si) return;
    t.fisico.solido = si;
    t.fisico.forma.setCollisionGroups(si ? GRUPOS.solido : GRUPOS.libre);
  }

  private darCuerpo(t: Vehiculo) {
    const m = MODELOS[t.modelo];
    const { cuerpo, forma } = this.mundo.crearCaja({
      s: t.s, x: t.x, masa: m.masa, semiAncho: t.semiAncho * 0.98, semiLargo: t.semiLargo, bajo: 0.03, alto: m.alto, centro: m.centro, roce: 0.3, grupos: GRUPOS.libre,
    });
    cuerpo.setRotation(girado(t.sentido === 1 ? 0 : Math.PI), true);
    // Mientras circula no pesa ni toca el suelo: así apenas cuesta calcularlo.
    cuerpo.setGravityScale(0, true);
    const pose: Pose = { s: 0, x: 0, y: 0, qx: 0, qy: 0, qz: 0, qw: 1 };
    leerPose(cuerpo, pose);
    t.fisico = { cuerpo, forma, solido: false, suelto: 0, averiado: false, pose, posePrevia: { ...pose, s: t.sPrevia }, vsPrevista: 0, vxPrevista: 0 };
  }

  private soltarCuerpo(t: Vehiculo) {
    if (!t.fisico) return;
    this.mundo.quitar(t.fisico.cuerpo);
    if (t.fisico.averiado) t.vDeseada = 0;
    delete t.fisico;
  }

  private gobernar(t: Vehiculo, f: Fisico, dt: number) {
    const c = f.cuerpo;
    const l = c.linvel();
    const w = c.angvel();
    const recto = t.sentido === 1 ? 0 : Math.PI;
    const torcido = diferencia(recto, orientacion(f.pose));
    const derecho = verticalidad(f.pose);
    if (f.suelto > 0) {
      f.suelto += dt;
      // Los neumáticos frenan más de lado que hacia delante.
      const enSuelo = derecho > 0.7 && f.pose.y < 0.25;
      const freno = (enSuelo ? (f.averiado ? 9 : 4) : 2.5) * dt;
      const r = Math.hypot(l.x, l.z);
      const k = r > freno ? 1 - freno / r : 0;
      // En curva, un coche sin control sigue recto: se va hacia fuera.
      const x = l.x * k * (enSuelo ? Math.exp(-1.6 * dt) : 1) - this.mundo.trazado.curvatura(t.s) * l.z * l.z * dt;
      c.setLinvel({ x, y: l.y, z: l.z * k }, true);
      c.setAngvel({ x: w.x, y: w.y * Math.exp(-(enSuelo ? 2.2 : 0.4) * dt), z: w.z }, true);
      f.vxPrevista = x;
      f.vsPrevista = -l.z * k;
      const tranquilo = Math.abs(torcido) < 0.7 && derecho > 0.97 && Math.abs(l.x) < 2.5 && f.vsPrevista * t.sentido > -0.5;
      if (f.suelto > 0.5 && tranquilo && !f.averiado) {
        f.suelto = 0;
        c.setGravityScale(0, true);
      }
      return;
    }
    const vs = t.v * t.sentido;
    const vx = t.carril === undefined ? 0 : limitar((t.carril - t.x) * 1.4, -2.2, 2.2) * limitar(t.v / 8, 0, 1);
    if (t.carril !== undefined && Math.abs(t.carril - t.x) < 0.02 && Math.abs(torcido) < 0.01) { t.x = t.carril; delete t.carril; }
    // Al cambiar de carril el morro apunta un poco hacia donde va.
    const morro = limitar(vx * 0.02, -0.06, 0.06) * t.sentido;
    const q = f.pose;
    c.setLinvel({ x: vx, y: limitar(-q.y * 8, -2, 2), z: -vs }, true);
    c.setAngvel({ x: -2 * (q.qy * q.qz + q.qw * q.qx) * 6, y: -limitar((torcido + morro) * 4, -2, 2), z: 2 * (q.qx * q.qy - q.qw * q.qz) * 6 }, true);
    f.vsPrevista = vs;
    f.vxPrevista = vx;
  }

  private moverSentido(sentido: 1 | -1, corredores: readonly Referencia[], dt: number) {
    // Del primero al último según su marcha.
    const fila = this.vehiculos.filter((t) => t.sentido === sentido).sort((a, b) => (b.s - a.s) * sentido);
    let delante: Vehiculo | undefined;
    for (const t of fila) {
      let objetivo = t.vDeseada;
      if (delante) {
        const libre = (delante.s - t.s) * sentido - delante.semiLargo - t.semiLargo;
        if (libre < 45) objetivo = Math.min(objetivo, delante.v + (libre - TRAFICO.huecoMinimo - 3) * 0.35);
      }
      // Si tiene a un corredor delante y en su carril, frena.
      for (const c of corredores) {
        const hasta = (c.s - t.s) * sentido - t.semiLargo - 2.2;
        if (hasta > -2 && hasta < 60 && Math.abs(c.x - t.x) < 2.3) objetivo = Math.min(objetivo, c.v * sentido + (hasta - 8) * 0.5);
      }
      objetivo = Math.max(0, objetivo);
      if (t.fisico?.averiado) t.vDeseada = objetivo = 0;
      t.sPrevia = t.s;
      if (!t.fisico?.suelto) t.v += limitar(objetivo - t.v, -9 * dt, 3 * dt);
      if (!t.fisico) t.s += t.v * sentido * dt;
      delante = t;
    }
  }

  private rellenar(sentido: 1 | -1, sJugador: number, desde: number) {
    let frontera = -Infinity;
    for (const t of this.vehiculos) if (t.sentido === sentido) frontera = Math.max(frontera, t.s);
    let s = frontera === -Infinity ? desde : Math.max(desde, frontera + this.hueco[sentido]);
    while (s < sJugador + TRAFICO.alcance) {
      this.vehiculos.push(this.crear(sentido, s));
      this.hueco[sentido] = this.nuevoHueco(sentido, s);
      s += this.hueco[sentido];
    }
  }

  /** Si el jugador va despacio, le alcanza tráfico por detrás. */
  private rellenarDetras(jugador: Referencia) {
    if (jugador.v > 18) return;
    const s = jugador.s - TRAFICO.detras - 40;
    const cerca = this.vehiculos.some((t) => t.sentido === 1 && t.s < s + 75);
    if (!cerca) this.vehiculos.push(this.crear(1, s));
  }

  private nuevoHueco(sentido: 1 | -1, s: number): number {
    const densidad = mezclar(1.25, 0.72, limitar(s / 12000, 0, 1));
    const base = sentido === 1 ? mezclar(48, 125, this.azar()) : mezclar(65, 170, this.azar());
    // El mínimo cubre dos camiones seguidos.
    return Math.max(base * densidad, TRAFICO.huecoMinimo + 15);
  }

  private crear(sentido: 1 | -1, s: number): Vehiculo {
    const modelo = elegirModelo(this.azar());
    const { pesado, semiLargo, semiAncho } = MODELOS[modelo];
    const carriles = sentido === 1 ? CARRETERA.carrilesPropios : CARRETERA.carrilesContrarios;
    // Los camiones van por el carril exterior.
    const carril = pesado || this.azar() < 0.5 ? 1 : 0;
    const vDeseada = (pesado ? mezclar(74, 86, this.azar()) : mezclar(84, 108, this.azar())) / 3.6;
    return {
      id: this.siguienteId++, modelo, sentido, s, sPrevia: s, x: carriles[carril]!,
      v: vDeseada, vDeseada, color: Math.floor(this.azar() * 1024), semiLargo, semiAncho,
    };
  }
}
