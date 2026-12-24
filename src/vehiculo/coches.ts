/** Lo que cambia de un deportivo a otro. Todos se conducen igual. */
export interface Ficha {
  nombre: string;
  color: number;
  /** Color de las llantas y de las pinzas de freno. */
  llanta: number;
  pinza: number;
  /** Cuánto metal lleva la pintura: 0, lisa; 0,6, muy metalizada. */
  escamas: number;
  /** Franjas de pintura, en metros: a lo largo del capó y el techo (desde el centro; doble, a los dos lados) o por el costado. */
  franjas?: readonly { en: 'capo' | 'costado'; doble?: boolean; de: number; a: number; color: number }[];
  /** Cuánto hay que mover el modelo para que quede centrado: sus ejes no están a la misma distancia. */
  centro: number;
  radio: number;
  /** Dónde acaba la carrocería: detrás se tiñe el suelo de rojo al frenar. */
  cola: number;
  /** Los pilotos redondos de los lados son los mismos que se avivan al frenar. */
  aros?: boolean;
  escapes: { x: readonly number[]; y: number; z: number };
  /** Dónde va la matrícula de atrás, cuánto se inclina y qué pone. */
  placa: { y: number; z: number; inclina: number; texto: string };
  /** Cuánto se sube y se retrasa el conductor para que quepa en su asiento. */
  asiento?: { y: number; z: number };
}
export const COCHES = {
  f458: { nombre: 'Ferrari 458', color: 0xb00808, llanta: 0xb9bcc2, pinza: 0xe8b400, escamas: 0.2, centro: -0.17, radio: 0.36, cola: 2.24, aros: true, escapes: { x: [-0.11, 0, 0.1], y: 0.41, z: 2.1 }, placa: { y: 0.59, z: 2.23, inclina: 0.36, texto: 'SU 458' } },
  p911: { nombre: 'Porsche 911', color: 0x646d79, llanta: 0xa9adb4, pinza: 0xe8b400, escamas: 0.6, centro: 0, radio: 0.332, cola: 2.24, escapes: { x: [-0.51, -0.42, 0.42, 0.51], y: 0.25, z: 2.2 }, placa: { y: 0.46, z: 2.184, inclina: 0.1, texto: 'SU 911' } },
  huracan: { nombre: 'Lamborghini Huracán', color: 0x3c9018, llanta: 0x44474e, pinza: 0xe8b400, escamas: 0.6, centro: 0, radio: 0.37, cola: 2.1, escapes: { x: [-0.757, -0.633, 0.627, 0.748], y: 0.385, z: 2.02 }, placa: { y: 0.45, z: 2.03, inclina: 0, texto: 'SU 610' } },
  mclaren: { nombre: 'McLaren 720S', color: 0xe8640a, llanta: 0x4e525a, pinza: 0x10b0d8, escamas: 0.55, centro: 0, radio: 0.35, cola: 2.15, escapes: { x: [-0.287, 0.287], y: 0.785, z: 2.08 }, placa: { y: 0.6, z: 2.118, inclina: 0.01, texto: 'SU 720' } },
  corvette: { nombre: 'Chevrolet Corvette', color: 0xdca000, llanta: 0x4a4d54, pinza: 0xd01212, escamas: 0.2, centro: 0, radio: 0.36, cola: 2.26, escapes: { x: [-0.173, -0.058, 0.06, 0.174], y: 0.32, z: 2.16 }, placa: { y: 0.5, z: 2.177, inclina: 0.11, texto: 'SU 007' }, asiento: { y: -0.02, z: 0.2 } },
  mustang: { nombre: 'Ford Mustang', color: 0x0c2a94, llanta: 0x4c5058, pinza: 0xd01212, escamas: 0.5, centro: 0, radio: 0.36, cola: 2.42, escapes: { x: [-0.652, -0.555, 0.555, 0.652], y: 0.305, z: 2.33 }, placa: { y: 0.55, z: 2.314, inclina: 0.02, texto: 'SU 500' }, asiento: { y: 0.08, z: 0.1 }, franjas: [{ en: 'capo', doble: true, de: 0.07, a: 0.27, color: 0xe8e8ea }, { en: 'capo', doble: true, de: 0.285, a: 0.295, color: 0xe8e8ea }] },
  m3: { nombre: 'BMW M3 de carreras', color: 0xe4e6ea, llanta: 0xb08a3c, pinza: 0x1238b0, escamas: 0.0, centro: 0, radio: 0.32, cola: 2.3, escapes: { x: [-0.54, -0.46, 0.46, 0.54], y: 0.16, z: 2.2 }, placa: { y: 0.61, z: 2.247, inclina: 0.08, texto: 'SU 003' }, asiento: { y: 0, z: 0.1 }, franjas: [
    { en: 'capo', de: -0.42, a: -0.3, color: 0x2f8fd8 }, { en: 'capo', de: -0.3, a: -0.18, color: 0x14235c }, { en: 'capo', de: -0.18, a: -0.06, color: 0xc4141c },
    { en: 'costado', de: 0.36, a: 0.43, color: 0xc4141c }, { en: 'costado', de: 0.43, a: 0.5, color: 0x14235c }, { en: 'costado', de: 0.5, a: 0.57, color: 0x2f8fd8 },
  ] },
  concepto: { nombre: 'Prototipo', color: 0x5a1fc0, llanta: 0x8d929b, pinza: 0xd01212, escamas: 0.6, centro: 0, radio: 0.384, cola: 2.06, escapes: { x: [-0.3, 0.3], y: 0.25, z: 2.03 }, placa: { y: 0.56, z: 2.026, inclina: 0.05, texto: 'SU 001' }, asiento: { y: -0.08, z: 0 } },
} as const satisfies Record<string, Ficha>;
export type NombreCoche = keyof typeof COCHES;
export const esCoche = (x: unknown): x is NombreCoche => typeof x === 'string' && Object.hasOwn(COCHES, x);
