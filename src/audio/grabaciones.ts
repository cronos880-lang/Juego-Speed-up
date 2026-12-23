import indice from '../recursos/sonidos.json';
import pistaUrl from '../recursos/sonidos.mp3?url';

/** Un sonido dentro de la pista: segundos desde el chasquido de referencia. Los del motor llevan sus vueltas. */
export interface Toma { desde: number; dura: number; rpm?: number }

export const TOMAS: Readonly<Record<string, Toma>> = indice;
export const RALENTI = 'ralenti';

/** Bucles de motor de menos a más vueltas; el ralentí sirve para los dos juegos. */
export const tomasMotor = (carga: 'con' | 'sin') => Object.keys(TOMAS)
  .filter((n) => n === RALENTI || (n.startsWith(carga) && TOMAS[n]!.rpm))
  .sort((a, b) => TOMAS[a]!.rpm! - TOMAS[b]!.rpm!);

export interface Grabaciones {
  conCarga: { bufer: AudioBuffer; rpm: number }[];
  sinCarga: { bufer: AudioBuffer; rpm: number }[];
  choques: AudioBuffer[];
  toques: AudioBuffer[];
  vallas: AudioBuffer[];
  cristales: AudioBuffer[];
  petardeos: AudioBuffer[];
  roce: AudioBuffer;
}

let pedida: Promise<ArrayBuffer> | undefined;

async function descargar() {
  const r = await fetch(pistaUrl);
  if (!r.ok) throw new Error(`sonidos: ${r.status}`);
  return r.arrayBuffer();
}

/** Baja la pista una sola vez; si falla, la siguiente llamada lo vuelve a intentar. */
export function pedirPista() {
  if (!pedida) {
    pedida = descargar();
    pedida.catch(() => { pedida = undefined; });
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

export async function cargarGrabaciones(ctx: BaseAudioContext): Promise<Grabaciones> {
  // La copia es necesaria: al descomprimir, el navegador se queda con los datos.
  const pista = await ctx.decodeAudioData((await pedirPista()).slice(0));
  const x = pista.getChannelData(0);
  const marca = buscarMarca(x, pista.sampleRate);
  const cortar = (nombre: string) => {
    const { desde, dura } = TOMAS[nombre]!;
    const a = marca + Math.round(desde * pista.sampleRate);
    const b = ctx.createBuffer(1, Math.round(dura * pista.sampleRate), pista.sampleRate);
    b.copyToChannel(x.subarray(a, a + b.length), 0);
    return b;
  };
  const variantes = (tipo: string) => Object.keys(TOMAS).filter((n) => new RegExp(`^${tipo}\\d$`).test(n)).map(cortar);
  const motor = (carga: 'con' | 'sin') => tomasMotor(carga).map((n) => ({ bufer: cortar(n), rpm: TOMAS[n]!.rpm! }));
  return {
    conCarga: motor('con'), sinCarga: motor('sin'),
    choques: variantes('choque'), toques: variantes('toque'), vallas: variantes('valla'),
    cristales: variantes('cristal'), petardeos: variantes('petardeo'), roce: cortar('roce'),
  };
}
