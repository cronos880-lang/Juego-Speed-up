import indice from '../recursos/sonidos.json';
import efectosUrl from '../recursos/sonidos.mp3?url';
import deportivoUrl from '../recursos/motor-deportivo.mp3?url';
import graveUrl from '../recursos/motor-grave.mp3?url';
import agudoUrl from '../recursos/motor-agudo.mp3?url';
import turboUrl from '../recursos/motor-turbo.mp3?url';
import motoUrl from '../recursos/motor-moto.mp3?url';
import rallyUrl from '../recursos/motor-rally.mp3?url';

/** Un sonido dentro de la pista: segundos desde el chasquido de referencia. Los del motor llevan sus vueltas. */
export interface Toma { desde: number; dura: number; rpm?: number }

type Tomas = Readonly<Record<string, Toma>>;
const PISTAS = { efectos: efectosUrl, deportivo: deportivoUrl, grave: graveUrl, agudo: agudoUrl, turbo: turboUrl, moto: motoUrl, rally: rallyUrl };
export type Pista = keyof typeof PISTAS;
export const TOMAS: Readonly<Record<Pista, Tomas>> = indice;

/** Motores que se pueden elegir en el menú. */
export const MOTORES = { deportivo: 'V8 deportivo', grave: 'V8 grave', agudo: 'V10 agudo', turbo: '6 cilindros turbo', rally: '4 cilindros de rally', moto: 'Moto deportiva' } as const;
export type NombreMotor = keyof typeof MOTORES;
export const esMotor = (x: unknown): x is NombreMotor => typeof x === 'string' && Object.hasOwn(MOTORES, x);

/** Bucles de motor de menos a más vueltas; el ralentí sirve para los dos juegos. */
export const tomasMotor = (motor: NombreMotor, carga: 'con' | 'sin') => Object.entries(TOMAS[motor])
  .filter(([n]) => n === 'ralenti' || n.startsWith(carga))
  .map(([nombre, t]) => ({ nombre, rpm: t.rpm! }))
  .sort((a, b) => a.rpm - b.rpm);

export interface Bucle { bufer: AudioBuffer; rpm: number }
export interface Motor { con: Bucle[]; sin: Bucle[] }

export interface Grabaciones {
  choques: AudioBuffer[];
  toques: AudioBuffer[];
  vallas: AudioBuffer[];
  /** La masa del coche al pararse: puertas y maleteros, solo el grave. */
  cuerpos: AudioBuffer[];
  /** Plástico y chapa que se parten. */
  crujidos: AudioBuffer[];
  cristales: AudioBuffer[];
  /** Trozos que caen al suelo. */
  restos: AudioBuffer[];
  petardeos: AudioBuffer[];
  roce: AudioBuffer;
}

const pedidas = new Map<Pista, Promise<ArrayBuffer>>();

async function descargar(p: Pista) {
  const r = await fetch(PISTAS[p]);
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.arrayBuffer();
}

/** Baja cada pista una sola vez; si falla, la siguiente llamada lo vuelve a intentar. */
export function pedirPista(p: Pista) {
  let pedida = pedidas.get(p);
  if (!pedida) {
    pedida = descargar(p);
    pedidas.set(p, pedida);
    pedida.catch(() => pedidas.delete(p));
  }
  return pedida;
}

/**
 * Posición del chasquido inicial. Cada navegador añade un silencio distinto al abrir un mp3:
 * con esta marca los bucles se cortan exactamente donde toca.
 */
export function buscarMarca(x: Float32Array, muestreo: number) {
  let mejor = 0;
  const hasta = Math.min(x.length, Math.round(muestreo * 0.14));
  for (let i = 1; i < hasta; i++) if (Math.abs(x[i]!) > Math.abs(x[mejor]!)) mejor = i;
  return mejor;
}

async function abrir(ctx: BaseAudioContext, p: Pista) {
  // La copia es necesaria: al descomprimir, el navegador se queda con los datos.
  const pista = await ctx.decodeAudioData((await pedirPista(p)).slice(0));
  const x = pista.getChannelData(0);
  const marca = buscarMarca(x, pista.sampleRate);
  return (nombre: string) => {
    const { desde, dura } = TOMAS[p][nombre]!;
    const a = marca + Math.round(desde * pista.sampleRate);
    const b = ctx.createBuffer(1, Math.round(dura * pista.sampleRate), pista.sampleRate);
    b.copyToChannel(x.subarray(a, a + b.length), 0);
    return b;
  };
}

export async function cargarMotor(ctx: BaseAudioContext, motor: NombreMotor): Promise<Motor> {
  const cortar = await abrir(ctx, motor);
  const ralenti = cortar('ralenti');
  const juego = (carga: 'con' | 'sin') => tomasMotor(motor, carga).map(({ nombre, rpm }) => ({ bufer: nombre === 'ralenti' ? ralenti : cortar(nombre), rpm }));
  return { con: juego('con'), sin: juego('sin') };
}

export async function cargarGrabaciones(ctx: BaseAudioContext): Promise<Grabaciones> {
  const cortar = await abrir(ctx, 'efectos');
  const variantes = (tipo: string) => Object.keys(TOMAS.efectos).filter((n) => new RegExp(`^${tipo}\\d$`).test(n)).map(cortar);
  return {
    choques: variantes('choque'), toques: variantes('toque'), vallas: variantes('valla'),
    cuerpos: variantes('cuerpo'), crujidos: variantes('crujido'), cristales: variantes('cristal'), restos: variantes('resto'),
    petardeos: variantes('petardeo'), roce: cortar('roce'),
  };
}
