import * as THREE from 'three/webgpu';
import { uv, vec3 } from 'three/tsl';
import { enTunel } from '../ambiente/zonas';
import { CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { Fila, quitar } from '../decorado/fila';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar } from '../nucleo/util';
import { VIA } from '../trazado/rutas';

/** Perfil de doble onda del quitamiedos: cuánto se aparta de la valla y a qué altura. */
const ONDA: readonly (readonly [number, number])[] = [
  [0.075, 0.86], [0.035, 0.845], [0, 0.8], [0, 0.755], [0.075, 0.69], [0.075, 0.645], [0, 0.58], [0, 0.535], [0.035, 0.49], [0.075, 0.475],
];
const PIEZA = 4;
const CARRILES = UN_CARRIL ? [-2.2, -2.2, 2.2, 2.2] : [-5.4, -1.8, 1.8, 5.4];

/** Chapa ondulada con su color: más sucia por abajo y en los solapes. */
function chapa(lado: number, z0: number): THREE.BufferGeometry {
  const [p, c]: number[][] = [[], []];
  const x = (a: number) => lado * (CARRETERA.valla + 0.03 + a);
  const cortes = [0, 0.32, PIEZA] as const;
  const tono = (y: number, z: number) => (0.36 + (y - 0.475) * 0.5) * (z < 0.2 ? 0.72 : 1);
  for (let i = 0; i < cortes.length - 1; i++) {
    const [z1, z2] = [cortes[i]!, cortes[i + 1]!];
    // El solape sobresale un poco: se ve la junta de cada pieza.
    const s = i ? 0 : -0.008;
    for (let j = 0; j < ONDA.length - 1; j++) {
      const [[a1, y1], [a2, y2]] = [ONDA[j]!, ONDA[j + 1]!];
      const v = [[a1, y1, z1], [a1, y1, z2], [a2, y2, z2], [a2, y2, z1]] as const;
      for (const k of lado > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
        const [a, y, z] = v[k]!;
        p!.push(x(a + s), y, z0 - z);
        const t = tono(y, z1);
        c!.push(t, t * 1.01, t * 1.04);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c!, 3));
  // Normales redondeadas a lo alto de la onda.
  const n: number[] = [];
  const normal = (y: number) => {
    const j = Math.max(0, ONDA.findIndex(([, h]) => Math.abs(h - y) < 1e-4));
    const [[a1, y1], [a2, y2]] = [ONDA[Math.max(j - 1, 0)]!, ONDA[Math.min(j + 1, ONDA.length - 1)]!];
    const l = Math.hypot(a1 - a2, y1 - y2);
    return [-lado * (y1 - y2) / l, (a1 - a2) / l, 0];
  };
  for (let i = 0; i < p!.length; i += 3) n.push(...normal(p![i + 1]!));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return g;
}

/** Módulo de 8 m a los dos lados: chapas de doble onda, separadores, postes y tornillos. */
export function quitamiedos(): THREE.BufferGeometry {
  const v = CARRETERA.valla;
  const piezas: THREE.BufferGeometry[] = [];
  for (const l of [-1, 1]) for (const z of [0, -PIEZA]) {
    piezas.push(chapa(l, z));
    for (const d of [-0.16, -2.16]) {
      piezas.push(pintar(caja(0.13, 0.3, 0.1, l * (v + 0.17), 0.67, z + d), 0x5c5d60));
      piezas.push(pintar(caja(0.1, 0.92, 0.15, l * (v + 0.28), 0.38, z + d), 0x66686b));
      piezas.push(pintar(caja(0.02, 0.05, 0.05, l * (v + 0.02), 0.667, z + d), 0x2f3033));
    }
  }
  return unir(piezas);
}

/** Marcas de goma antes y dentro de las curvas cerradas. */
export function frenadas(): Fila[] {
  const ctx = lienzo(64, 256);
  const azar = crearAzar(9);
  // Las bandas del neumático dejan surcos; al principio y al final la goma se desvanece.
  for (let x = 8; x < 56; x += 1) {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    const f = (x % 12 < 3 ? 0.3 : 0.75) * (0.6 + azar() * 0.4);
    const [a, b] = [0.08 + azar() * 0.2, 0.7 + azar() * 0.2];
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(a, `rgba(0,0,0,${f})`); g.addColorStop(b, `rgba(0,0,0,${f * 0.8})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 1, 256);
  }
  const mapa = textura(ctx, false);
  mapa.anisotropy = 8;
  const m = new THREE.MeshBasicNodeMaterial({ map: mapa, transparent: true, opacity: 0.3, depthWrite: false });
  m.colorNode = vec3(0.008).mul(uv().x.mul(0).add(1));
  // Dos huellas paralelas que se abren un poco, cortadas a lo largo para seguir la curva.
  const huella = (x: number, abre: number, largo: number) => {
    const g = new THREE.PlaneGeometry(0.21, largo, 1, 6).rotateX(-Math.PI / 2);
    const q = g.getAttribute('position');
    for (let i = 0; i < q.count; i++) { const k = 0.5 - q.getZ(i) / largo; q.setX(i, q.getX(i) + x + abre * k * k); }
    return g.translate(0, 0.008, 0);
  };
  const SEPARACION = 11;
  return [1, -1].map((sentido) => {
    const [a, b] = [huella(-0.8, -sentido * 1.1, 19), huella(0.8, -sentido * 1.25, 17)];
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv'] as const) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.getAttribute(k).array, ...b.getAttribute(k).array], k === 'uv' ? 2 : 3));
    const n = a.getAttribute('position').count;
    g.setIndex([...a.index!.array, ...[...b.index!.array].map((i) => i + n)]);
    return new Fila(g, m, SEPARACION, (i, matriz, q) => {
      const s = i * SEPARACION;
      const k = Math.max(VIA.curvatura(s) * sentido, VIA.curvatura(s + 45) * sentido * 0.8);
      if (k < 1 / 260 || enTunel(s, 0) || q() > 0.55) return quitar(matriz);
      return void matriz.setPosition(CARRILES[Math.floor(q() * 4)]! + (q() - 0.5) * 1.4, 0, -q() * 8);
    }, 260);
  });
}
