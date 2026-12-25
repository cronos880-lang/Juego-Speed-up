import * as THREE from 'three/webgpu';
import { cameraPosition, exp, float, mix, modelWorldMatrixInverse, normalize, positionLocal, reflect, smoothstep, texture, uniform, uv, vec2, vec3, vec4, vertexStage } from 'three/tsl';
import { DIRECCION_SOL } from '../ambiente/atardecer';
import { crearAzar, limitar, modulo } from '../nucleo/util';
import { hay, VIA } from '../trazado/rutas';
import type { Trazado } from '../trazado/trazado';

/** Altura del mar respecto al punto más bajo de la carretera. */
export const MAR = -7;
const ORILLA = { hacia: 5, fuera: 13 };
/** Espuma donde rompe el mar: una cinta al pie del acantilado. `x`: por dónde corta el agua la pared en cada corte. */
export function crearEspuma(cortes: readonly { x: number; y: number; s: number }[], inicio: number): THREE.BufferGeometry {
  const [p, t, indices]: number[][] = [[], [], []];
  cortes.forEach(({ x, y, s }, i) => {
    for (const [d, v] of [[ORILLA.hacia, 0], [-ORILLA.fuera, 1]] as const) { p!.push(x + d, y, inicio - s); t!.push((s / VIA.largo) * Math.round(VIA.largo / 22), v); }
    if (i) { const k = i * 2; indices!.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t!, 2));
  g.setIndex(indices!);
  return g;
}

const tiempoMar = uniform(0);
let oleaje: THREE.DataTexture | null = null;
/** Pendiente y altura de las olas en un cuadro que se repite: suma de muchas olas de viento. */
function texturaOlas(): THREE.DataTexture {
  if (oleaje) return oleaje;
  const N = 256;
  const azar = crearAzar(29);
  const suma = new Float32Array(N * N * 3);
  const TAU = Math.PI * 2;
  for (let o = 0; o < 54; o++) {
    const largo = 2 + azar() ** 1.7 * 38;
    const rumbo = 0.5 + (azar() + azar() - 1) * 1.25;
    const [kx, ky] = [Math.round(Math.cos(rumbo) * largo), Math.round(Math.sin(rumbo) * largo)];
    const k = Math.hypot(kx, ky) || 1;
    const a = 1 / k ** 1.12;
    const fase = azar() * TAU;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const f = ((kx * x + ky * y) / N) * TAU + fase;
        const [seno, c] = [Math.sin(f), Math.cos(f) * a];
        const i = (y * N + x) * 3;
        suma[i]! += c * kx; suma[i + 1]! += c * ky; suma[i + 2]! += seno * a;
      }
    }
  }
  const datos = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    for (let j = 0; j < 3; j++) datos[i * 4 + j] = limitar(128 + suma[i * 3 + j]! * (j < 2 ? 13 : 60), 0, 255);
    datos[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(datos, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return oleaje = t;
}

export function materialEspuma(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const olas = texturaOlas();
  const vaiven = uv().x.mul(9).add(tiempoMar.mul(0.7)).sin().mul(0.09);
  const v = uv().y.add(vaiven);
  const encaje = texture(olas, vec2(uv().x, v.mul(0.8).sub(tiempoMar.mul(0.03)))).b.mul(0.6).add(texture(olas, vec2(uv().x.mul(3.1), v.mul(2.3).add(tiempoMar.mul(0.045)))).b.mul(0.4));
  // Más tupida junto a la roca; mar adentro, hilos sueltos.
  const cuanta = smoothstep(0.42, 0.62, encaje.add(v.oneMinus().mul(0.42)).sub(0.16)).mul(smoothstep(1, 0.75, uv().y)).mul(smoothstep(0, 0.12, uv().y));
  m.colorNode = vec4(vec3(0.62, 0.47, 0.38), cuanta.mul(0.85));
  return m;
}

type Tono = readonly [number, number, number];
/** Colores del agua y del cielo que refleja: al atardecer en la costa y a pleno día en la bahía. */
const AGUA: Record<'bruma' | 'haciaSol' | 'nubes' | 'cenit' | 'hondo' | 'claro' | 'destello' | 'espuma', Tono> = hay('puerto')
  ? { bruma: [0.4, 0.5, 0.64], haciaSol: [0.62, 0.66, 0.72], nubes: [0.24, 0.36, 0.56], cenit: [0.07, 0.17, 0.4], hondo: [0.008, 0.05, 0.075], claro: [0.02, 0.12, 0.14], destello: [1, 0.96, 0.86], espuma: [0.8, 0.84, 0.88] }
  : { bruma: [0.27, 0.165, 0.15], haciaSol: [0.72, 0.36, 0.17], nubes: [0.2, 0.165, 0.165], cenit: [0.08, 0.13, 0.19], hondo: [0.012, 0.04, 0.055], claro: [0.03, 0.085, 0.09], destello: [1, 0.58, 0.25], espuma: [0.6, 0.45, 0.36] };

/** Metros que mide el cuadro de olas pequeño. El grande lo rompe para que no se note la repetición. */
const CUADRO = 34;
/** El mar: refleja el cielo del atardecer, con el camino de luz del sol. No sigue la carretera: gira con el cielo. */
export class Mar {
  readonly malla: THREE.Mesh;
  private readonly navegado = uniform(new THREE.Vector2());
  private sPrevia = 0;

  constructor() {
    const m = new THREE.MeshBasicNodeMaterial({ fog: false });
    const ojo = vertexStage(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz);
    const donde = vertexStage(positionLocal);
    const olas = texturaOlas();
    const p = donde.xz.add(this.navegado);
    const hacia = donde.sub(ojo);
    const lejos = hacia.length();
    const vista = hacia.div(lejos);
    const grandes = texture(olas, p.div(CUADRO * 6.3).add(vec2(tiempoMar.mul(0.006), tiempoMar.mul(0.009))));
    const cortas = texture(olas, p.div(CUADRO).add(vec2(tiempoMar.mul(-0.021), tiempoMar.mul(0.033))));
    const pendiente = grandes.xy.sub(0.502).mul(0.5).add(cortas.xy.sub(0.502).mul(0.62)).mul(smoothstep(1500, 60, lejos).mul(0.75).add(0.25));
    const normal = normalize(vec3(pendiente.x.negate(), 1, pendiente.y.negate()));
    const reflejo = reflect(vista, normal);
    // A ras de agua solo se ven las caras de las olas que miran a la cámara, y esas reflejan el cielo de más arriba.
    const arriba = reflejo.y.abs().add(0.14);
    // El cielo de la foto, en tres tonos: franja del horizonte, nubes bajas y azul de arriba.
    const SOL = new THREE.Vector2(DIRECCION_SOL.x, DIRECCION_SOL.z).normalize();
    const alSol = (d: THREE.Node<'vec3'>) => exp(d.xz.normalize().dot(vec2(SOL.x, SOL.y)).sub(1).mul(2.2));
    const franja = (d: THREE.Node<'vec3'>) => mix(vec3(...AGUA.bruma), vec3(...AGUA.haciaSol), alSol(d));
    const cielo = mix(mix(franja(reflejo), vec3(...AGUA.nubes), smoothstep(0.02, 0.24, arriba)), vec3(...AGUA.cenit), smoothstep(0.13, 0.6, arriba));
    const roce = float(1).sub(vista.y.negate().max(0).add(pendiente.length().mul(0.25))).max(0).pow(4).mul(0.8).add(0.04);
    const fondo = mix(vec3(...AGUA.hondo), vec3(...AGUA.claro), grandes.z);
    // Camino de luz: qué parte de las olas está inclinada justo para mandar el sol a la cámara.
    const medio = normalize(vec3(DIRECCION_SOL.x, DIRECCION_SOL.y, DIRECCION_SOL.z).sub(vista));
    const falta = medio.xz.div(medio.y.max(0.02)).negate().add(pendiente.mul(vec2(-1, -1)).negate());
    const brillo = exp(falta.dot(falta).mul(-14)).mul(0.6).add(exp(falta.dot(falta).mul(-120)).mul(3.5));
    const crestas = smoothstep(0.74, 0.9, cortas.z.mul(0.55).add(grandes.z.mul(0.45))).mul(smoothstep(500, 120, lejos)).mul(0.22);
    const agua = mix(fondo, cielo.mul(0.8), roce).add(vec3(...AGUA.destello).mul(brillo)).add(vec3(...AGUA.espuma).mul(crestas));
    // A lo lejos se funde con la bruma del horizonte.
    m.colorNode = mix(agua, franja(vista).mul(1.08), smoothstep(500, 1850, lejos).pow(2).mul(0.45));
    this.malla = new THREE.Mesh(new THREE.CircleGeometry(1890, 48).rotateX(-Math.PI / 2), m);
  }

  actualizar(s: number, tiempo: number, trazado: Trazado) {
    // El mar mira siempre al norte: se gira al contrario que la carretera y las olas pasan según se avanza.
    const rumbo = trazado.rumbo(s);
    this.malla.rotation.y = rumbo;
    this.malla.position.y = MAR - trazado.altura(s);
    const avance = s - this.sPrevia;
    this.sPrevia = s;
    const n = this.navegado.value;
    // Cada cierto número de cuadros se vuelve a empezar: los números grandes pierden precisión.
    const vuelta = CUADRO * 63;
    if (Math.abs(avance) < 60) n.set(modulo(n.x + avance * Math.sin(rumbo), vuelta), modulo(n.y - avance * Math.cos(rumbo), vuelta));
    tiempoMar.value = tiempo;
  }
}
