import * as THREE from 'three/webgpu';
import { luminance, mix, smoothstep, texture, uv, vec3, vertexColor } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { claroHojas, conTunel } from '../ambiente/entorno';
import { pesos } from '../ambiente/zonas';
import { arrimar } from '../datos/ajustes';
import { foto } from '../nucleo/fotos';
import { crearRuido, limitar } from '../nucleo/util';
import { VIA } from '../trazado/rutas';
import { DELANTE, DETRAS } from './fila';
import { claro, espesura } from './relieve';
import { alturaTerreno } from './terreno';
import copasUrl from '../recursos/decorado/copas-bosque.webp?url';
import sueloUrl from '../recursos/decorado/suelo-bosque.webp?url';

/** Dónde hay bosque dentro de la vuelta, en metros. */
const TRAMOS = { bosque: [[3780, 5580]], nieve: [[3560, 6440]], pinar: [[0, 1680], [4260, VIA.largo]] } as const;
type Arbolado = keyof typeof TRAMOS;
const TROZO = 120;
/** Distancias al eje: primero el suelo del bosque; a partir de `COPAS`, las copas vistas desde arriba. */
const SUELO = [12.3, 13.4, 15, 17.5, 20, 23, 27, 32, 38, 45, 52];
const COPAS = [40, 44, 48, 52, 56, 60, 64, 69, 74, 79, 85, 92, 100, 109, 120, 133, 148, 166, 190, 220];

const suave = (a: number, b: number, x: number) => { const t = limitar((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const ruido = crearRuido(63);

/** Un trozo de ladera a un lado. `copas`: techo del bosque, unos metros por encima del suelo. */
function ladera(zona: Arbolado, inicio: number, lado: number, copas: boolean): THREE.BufferGeometry {
  const xs = copas ? COPAS : SUELO;
  const pasos = TROZO / (copas ? 5 : 3);
  const [p, t, c, indices]: number[][] = [[], [], [], []];
  const alto = (x: number, s: number) => {
    // Dentro de un túnel tampoco: asomaría por el arcén.
    const b = zona === 'nieve' ? espesura(x, s) : pesos(s)[zona] * (zona === 'pinar' ? (copas ? 1 : 1 - VIA.cubierto(s)) * (1 - claro(x, s)) : 1);
    const l = Math.abs(x);
    // Donde no hay bosque se esconde bajo el terreno.
    if (!copas) return alturaTerreno(x, s) + (l < 14 ? 0.02 : 0.2) - suave(0.75, 0.4, b) * 1.5;
    const bulto = ruido.fractal(x / 9 + 90, s / 9, 2);
    return alturaTerreno(x, s) - 2 + suave(41, 60, l) * (8.5 + bulto * 6) - suave(0.95, 0.35, b) * 22;
  };
  for (let i = 0; i <= pasos; i++) {
    const s = inicio + (i / pasos) * TROZO;
    let arco = 0;
    let previo = 0;
    for (const [j, l] of xs.entries()) {
      const x = l * lado;
      const y = alto(x, s);
      if (j) arco += Math.hypot(l - xs[j - 1]!, y - previo);
      previo = y;
      p!.push(arrimar(x), y, inicio - s);
      const m = ruido.fractal(x / 11 + 40, s / 11, 3);
      if (copas) {
        t!.push(s / 40, arco / 40);
        const v = 0.75 + m * 0.7;
        c!.push(v * (0.85 + m * 0.2), v, v * 0.95);
      } else {
        t!.push(x / 4.5, s / 4.5);
        // Hojarasca junto a la carretera; hacia dentro, musgo y helecho en sombra.
        const verde = suave(0.36, 0.62, m) * suave(13, 17, l);
        const v = 1 - 0.45 * suave(18, 36, l);
        c!.push(v * (0.6 - verde * 0.3), v * (0.58 - verde * 0.06), v * (0.5 - verde * 0.28));
      }
    }
  }
  const w = xs.length;
  for (let i = 0; i < pasos; i++) for (let j = 0; j < w - 1; j++) {
    const a = i * w + j;
    if (lado > 0) indices!.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); else indices!.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t!, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c!, 3));
  g.setIndex(indices!);
  // La pendiente se mide, no se calcula por caras: así no se ven las juntas entre trozos.
  const n: number[] = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < p!.length; i += 3) {
    const [x, s, d] = [p![i]!, inicio - p![i + 2]!, copas ? 2.5 : 0.6];
    v.set(alto(x - d, s) - alto(x + d, s), d * 2, alto(x, s + d) - alto(x, s - d)).normalize();
    n.push(v.x, v.y, v.z);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  return g;
}

function materialHojarasca(): THREE.Material {
  const m = conTunel(new THREE.MeshLambertNodeMaterial());
  const hojarasca = texture(foto(sueloUrl, { repetir: true, nitidez: 6 }), uv()).rgb;
  m.colorNode = mix(hojarasca, vec3(luminance(hojarasca)), 0.6).mul(vertexColor().rgb).mul(claroHojas().mul(0.4).add(0.6));
  return m;
}

/**
 * Suelo de hojarasca y, ladera arriba, el techo de copas. Los árboles sueltos asoman por encima: donde no llegan ellos
 * no se ve la tierra pelada, sino más bosque. Es opaco y tapa lo que hay detrás: no se pinta nada dos veces.
 */
export class Manto {
  readonly grupo = new THREE.Group();
  private readonly trozos: { mallas: THREE.Mesh[]; inicio: number }[] = [];

  constructor(zona: Arbolado) {
    // La nieve ya es el suelo del terreno.
    const suelo = zona !== 'nieve' ? materialHojarasca() : null;
    const copas = new THREE.MeshLambertNodeMaterial();
    const t = texture(foto(copasUrl, { repetir: true, nitidez: 4 }), uv()).rgb;
    const verdes = t.mul(vertexColor().rgb).mul(vec3(0.62, 0.74, 0.7));
    // Nevadas: blanco en la punta de cada copa, que es lo más claro de la foto.
    copas.colorNode = zona === 'nieve' ? mix(verdes.mul(0.8), vec3(0.78, 0.84, 0.93), smoothstep(0.012, 0.1, luminance(t)).mul(0.85)) : verdes;
    for (const [primero, ultimo] of TRAMOS[zona]) for (let inicio: number = primero; inicio < ultimo; inicio += TROZO) {
      const mallas = (suelo ? [false, true] : [true]).map((c) => {
        // Los dos lados en una sola orden de dibujo.
        const m = new THREE.Mesh(mergeGeometries([ladera(zona, inicio, -1, c), ladera(zona, inicio, 1, c)])!, c ? copas : suelo!);
        m.receiveShadow = !c;
        // Después de los árboles cercanos y antes de los del fondo.
        m.renderOrder = c ? -1.5 : -1.8;
        this.grupo.add(m);
        return m;
      });
      this.trozos.push({ mallas, inicio });
    }
  }

  actualizar(s: number) {
    for (const { mallas, inicio } of this.trozos) {
      const v = Math.ceil((s - DETRAS - inicio - TROZO) / VIA.largo) * VIA.largo;
      for (const m of mallas) {
        m.visible = inicio + v - s < DELANTE;
        m.position.z = s - inicio - v;
      }
    }
  }
}
