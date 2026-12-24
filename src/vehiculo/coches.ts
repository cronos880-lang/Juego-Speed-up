/** Lo que cambia de un deportivo a otro. Todos se conducen igual. */
export interface Ficha {
  nombre: string;
  color: number;
  /** Cuánto hay que mover el modelo para que quede centrado: sus ejes no están a la misma distancia. */
  centro: number;
  radio: number;
  /** Altura de los pilotos y fin de la carrocería: ahí se ve el resplandor al frenar. */
  pilotos: number;
  cola: number;
  escapes: { x: readonly number[]; y: number; z: number };
  /** Cuánto se sube y se retrasa el conductor para que quepa en su asiento. */
  asiento?: { y: number; z: number };
}
export const COCHES = {
  f458: { nombre: 'Ferrari 458', color: 0xd01212, centro: -0.17, radio: 0.36, pilotos: 0.84, cola: 2.24, escapes: { x: [-0.11, 0, 0.1], y: 0.41, z: 2.1 } },
  p911: { nombre: 'Porsche 911', color: 0x7d858f, centro: 0, radio: 0.332, pilotos: 0.7, cola: 2.24, escapes: { x: [-0.51, -0.42, 0.42, 0.51], y: 0.25, z: 2.2 } },
  huracan: { nombre: 'Lamborghini Huracán', color: 0x3f9a1c, centro: 0, radio: 0.37, pilotos: 0.81, cola: 2.1, escapes: { x: [-0.757, -0.633, 0.627, 0.748], y: 0.385, z: 2.02 } },
  mclaren: { nombre: 'McLaren 720S', color: 0xe8640a, centro: 0, radio: 0.35, pilotos: 0.83, cola: 2.15, escapes: { x: [-0.287, 0.287], y: 0.785, z: 2.08 } },
  corvette: { nombre: 'Chevrolet Corvette', color: 0xe8b400, centro: 0, radio: 0.36, pilotos: 0.85, cola: 2.26, escapes: { x: [-0.173, -0.058, 0.06, 0.174], y: 0.32, z: 2.16 }, asiento: { y: -0.02, z: 0.2 } },
  mustang: { nombre: 'Ford Mustang', color: 0x1238b0, centro: 0, radio: 0.36, pilotos: 0.82, cola: 2.42, escapes: { x: [-0.652, -0.555, 0.555, 0.652], y: 0.305, z: 2.33 }, asiento: { y: 0.08, z: 0.1 } },
  m3: { nombre: 'BMW M3 de carreras', color: 0xe4e6ea, centro: 0, radio: 0.32, pilotos: 0.66, cola: 2.3, escapes: { x: [-0.54, -0.46, 0.46, 0.54], y: 0.16, z: 2.2 }, asiento: { y: 0, z: 0.1 } },
  concepto: { nombre: 'Prototipo', color: 0x5a1fc0, centro: 0, radio: 0.384, pilotos: 0.96, cola: 2.06, escapes: { x: [-0.3, 0.3], y: 0.25, z: 2.03 }, asiento: { y: -0.08, z: 0 } },
} as const satisfies Record<string, Ficha>;
export type NombreCoche = keyof typeof COCHES;
export const esCoche = (x: unknown): x is NombreCoche => typeof x === 'string' && Object.hasOwn(COCHES, x);
