import RAPIER from '@dimforge/rapier3d-compat';
import { CARRETERA } from '../datos/ajustes';
import { RECTO, type Trazado } from '../trazado/trazado';

export type Cuerpo = RAPIER.RigidBody;

/** Posición y giro de un cuerpo. `s` es el avance por la carretera: en el mundo físico, z = -s. */
export interface Pose { s: number; x: number; y: number; qx: number; qy: number; qz: number; qw: number }

const SUELO = 1;
const JUGADOR = 2;
/** Vehículos que chocan de verdad con el jugador, y los que solo chocan entre ellos. */
const SOLIDO = 4;
const LIBRE = 8;
const grupo = (es: number, con: number) => (es << 16) | con;
export const GRUPOS = {
  /** El jugador y sus rivales: chocan de verdad entre ellos. */
  jugador: grupo(JUGADOR, SUELO | SOLIDO | JUGADOR),
  solido: grupo(SOLIDO, SUELO | JUGADOR | SOLIDO | LIBRE),
  libre: grupo(LIBRE, SUELO | SOLIDO | LIBRE),
  /** Un coche que acaba de volver a la carretera: atraviesa a los demás. */
  fantasma: grupo(JUGADOR, SUELO),
};

const GROSOR = 10;
/** Tiene que quedar suelo debajo de un rival escapado: ver `FUERA` en rival.ts. */
const SEMILARGO = 620;

let listo: Promise<void> | null = null;
/** Hay que esperarla una vez antes de crear una partida. */
export const prepararFisica = () => (listo ??= RAPIER.init());

/**
 * Mundo físico: suelo llano y quitamiedos sin fin, con la carretera «desenrollada».
 * Las curvas se notan porque el camino gira bajo los coches: quien no gira con él, se va hacia fuera.
 */
export class Mundo {
  private readonly mundo = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

  /** Suelo y vallas: bloques gruesos que se desplazan con el jugador. */
  private readonly fijos: RAPIER.Collider[];
  private centro = 0;

  constructor(readonly trazado: Trazado = RECTO) {
    const bloque = (x: number, y: number, semiAncho: number, roce: number, rebote: number) => this.mundo.createCollider(
      RAPIER.ColliderDesc.cuboid(semiAncho, GROSOR, SEMILARGO).setTranslation(x, y, 0)
        .setCollisionGroups(grupo(SUELO, JUGADOR | SOLIDO | LIBRE))
        .setFriction(roce).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitution(rebote).setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max),
    );
    const lado = CARRETERA.valla + GROSOR;
    this.fijos = [bloque(0, -GROSOR, 40, 0.35, 0), bloque(-lado, 0, GROSOR, 0.12, 0.25), bloque(lado, 0, GROSOR, 0.12, 0.25)];
  }

  /** Mantiene el suelo y las vallas alrededor de este punto de la carretera. */
  centrar(s: number) {
    if (Math.abs(s - this.centro) < 60) return;
    this.centro = s;
    for (const f of this.fijos) {
      const { x, y } = f.translation();
      f.setTranslation({ x, y, z: -s });
    }
  }

  /** Caja con masa. El origen queda en el suelo, bajo el centro del vehículo. */
  crearCaja(o: { s: number; x: number; masa: number; semiAncho: number; semiLargo: number; bajo: number; alto: number; centro: number; roce: number; grupos: number }): { cuerpo: Cuerpo; forma: RAPIER.Collider } {
    const h = (o.alto - o.bajo) / 2;
    const inercia = (a: number, b: number) => (o.masa / 3) * (a * a + b * b);
    const cuerpo = this.mundo.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(o.x, 0, -o.s).setCanSleep(false)
      .setAdditionalMassProperties(o.masa, { x: 0, y: o.centro, z: 0 },
        { x: inercia(h, o.semiLargo), y: inercia(o.semiAncho, o.semiLargo), z: inercia(h, o.semiAncho) }, { x: 0, y: 0, z: 0, w: 1 }));
    const forma = this.mundo.createCollider(RAPIER.ColliderDesc.cuboid(o.semiAncho, h, o.semiLargo)
      .setTranslation(0, o.bajo + h, 0).setDensity(0).setFriction(o.roce).setRestitution(0.1).setCollisionGroups(o.grupos), cuerpo);
    return { cuerpo, forma };
  }

  /** Cambia la altura de una caja sin tocar su peso ni su inercia. */
  ajustarAltura(forma: RAPIER.Collider, bajo: number, alto: number) {
    const { x, z } = forma.halfExtents()!;
    const h = (alto - bajo) / 2;
    forma.setHalfExtents({ x, y: h, z });
    forma.setTranslationWrtParent({ x: 0, y: bajo + h, z: 0 });
  }

  quitar(c: Cuerpo) { this.mundo.removeRigidBody(c); }

  avanzar(dt: number) {
    this.mundo.timestep = dt;
    this.mundo.step();
  }

  /** La memoria de la física no se libera sola. */
  liberar() { this.mundo.free(); }
}

export function leerPose(c: Cuerpo, p: Pose) {
  const t = c.translation();
  const q = c.rotation();
  p.s = -t.z; p.x = t.x; p.y = t.y;
  p.qx = q.x; p.qy = q.y; p.qz = q.z; p.qw = q.w;
}

/** Hacia dónde apunta el morro: 0 es carretera adelante y positivo, a la derecha. */
export const orientacion = (q: Pose) =>
  Math.atan2(-2 * (q.qx * q.qz + q.qw * q.qy), 1 - 2 * (q.qx * q.qx + q.qy * q.qy));
/** 1 si está derecho, -1 si está volcado del todo. */
export const verticalidad = (q: Pose) => 1 - 2 * (q.qx * q.qx + q.qz * q.qz);
/** Diferencia entre dos ángulos por el camino corto. */
export const diferencia = (a: number, b: number) => {
  const d = a - b;
  return Math.atan2(Math.sin(d), Math.cos(d));
};
export const girado = (angulo: number) => ({ x: 0, y: Math.sin(-angulo / 2), z: 0, w: Math.cos(angulo / 2) });
