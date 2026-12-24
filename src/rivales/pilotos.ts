import type { Nivel } from '../datos/ajustes';
import type { NombreCoche } from '../vehiculo/coches';

/** Un contrincante con nombre: cómo corre respecto a lo que marca la dificultad. */
export interface Piloto {
  nombre: string;
  coche: NombreCoche;
  color: number;
  /** Color con el que se le señala en pantalla. */
  marca: string;
  /** Multiplica la velocidad y las ganas de pelea de la dificultad. */
  ritmo: number;
  agresividad: number;
  /** Con cuánta frecuencia se despista: 1 es lo normal y menos es peor. */
  temple: number;
  /** Lo que apura las curvas, sumado a la dificultad. */
  curvas: number;
  /** Metros que se permite escapar antes de aflojar: los mejores tiran más. */
  correa: number;
}

/** Del mejor al peor. En la parrilla, los mejores salen delante. */
export const PILOTOS: readonly Piloto[] = [
  { nombre: 'Vera', coche: 'p911', color: 0x0a8fb8, marca: '#3fd0f5', ritmo: 1, agresividad: 1, temple: 1, curvas: 0, correa: 50 },
  { nombre: 'Kaito', coche: 'huracan', color: 0xe8a800, marca: '#ffd23f', ritmo: 0.985, agresividad: 0.7, temple: 1.3, curvas: 0.03, correa: 95 },
  { nombre: 'Bruno', coche: 'mustang', color: 0x1f6b38, marca: '#6fe08a', ritmo: 0.965, agresividad: 1.35, temple: 0.8, curvas: -0.02, correa: 70 },
  { nombre: 'Nina', coche: 'mclaren', color: 0x7a2fb0, marca: '#c58cff', ritmo: 0.95, agresividad: 0.8, temple: 1, curvas: 0.02, correa: 55 },
  { nombre: 'Dax', coche: 'corvette', color: 0xe9e9ec, marca: '#ffffff', ritmo: 0.93, agresividad: 1.2, temple: 0.7, curvas: -0.03, correa: 40 },
];

/** La dificultad elegida, pasada por el carácter del piloto. */
export function caracter(n: Nivel, p: Piloto): Nivel {
  return {
    ...n,
    ritmo: n.ritmo * p.ritmo, ritmoEscapado: n.ritmoEscapado * p.ritmo, ritmoDescolgado: n.ritmoDescolgado * p.ritmo,
    agresividad: Math.min(1, n.agresividad * p.agresividad),
    entreDespistes: [n.entreDespistes[0] * p.temple, n.entreDespistes[1] * p.temple],
    curvas: n.curvas + p.curvas,
  };
}
