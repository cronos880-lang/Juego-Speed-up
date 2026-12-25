import * as THREE from 'three/webgpu';
import { Fn, attribute, cameraPosition, emissive, float, mix, modelWorldMatrix, output, smoothstep, varyingProperty, modelWorldMatrixInverse, positionLocal, renderGroup, uniform, uniformArray, vec3, vec4 } from 'three/tsl';
import { ARRIMO, CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { hay, VIA } from './rutas';
import type { Trazado } from './trazado';

/** Metros entre dos muestras del trazado, y cuántas se envían a la tarjeta gráfica. */
const PASO = 8;
const DETRAS = 12;
const MUESTRAS = UN_CARRIL ? 112 : 104;

/** Forma de la carretera alrededor del coche. Dentro de cada muestra es un arco: no se notan esquinas. */
const plano = Array.from({ length: MUESTRAS }, () => new THREE.Vector4());
const alzado = Array.from({ length: MUESTRAS }, () => new THREE.Vector4());
const origen = uniform(0);
// Una sola copia en la tarjeta para toda la escena. Sin esto, Three guarda y envía la tabla entera por cada objeto: 400 veces por imagen.
const tabla = (v: THREE.Vector4[]) => uniformArray(v, 'vec4').setGroup(renderGroup);
const [nodoPlano, nodoAlzado] = [tabla(plano), tabla(alzado)];

/**
 * La escena se construye recta, con el coche en el origen y el avance hacia -Z.
 * Este nodo lleva cada vértice a su sitio en la carretera curva: dibujos, tráfico y sombras a la vez.
 */
/** Posición antes de doblar la carretera, para saber en cada punto si está en un túnel. */
export const recto = varyingProperty('vec3', 'rectoCarretera');
/** Rumbo de la carretera en ese punto respecto al coche. Solo se calcula donde los edificios dan sombra. */
export const rumboAqui = varyingProperty('float', 'rumboCarretera');

/** Metros a cada lado que no se tocan, y ancho que queda después en un puerto. */
const LIBRE = 14 - ARRIMO;
const LADERA = 44;
/**
 * En las curvas cerradas, lo que está lejos a un lado se cruzaría con la propia carretera.
 * Por eso en los puertos la ladera se acerca: más lejos, más encogida. `q` es 0 en el resto.
 */
const encoger = (x: number, q: number) => {
  const d = Math.abs(x) - LIBRE;
  return d <= 0 || q < 1e-5 ? x : Math.sign(x) * (LIBRE + (1 - Math.exp(-d * q)) / q);
};

const doblar = (local: THREE.Node<'vec3'>) => Fn(() => {
  const p = modelWorldMatrix.mul(vec4(local, 1)).xyz.toVar();
  recto.assign(p);
  const u = p.z.negate().add(origen).div(PASO).clamp(0, MUESTRAS - 1.001).toVar();
  const i = u.floor().toInt();
  const t = p.z.negate().add(origen).sub(float(i).mul(PASO)).toVar();
  const a = vec4(nodoPlano.element(i) as unknown as THREE.Node<'vec4'>).toVar();
  const b = vec4(nodoAlzado.element(i) as unknown as THREE.Node<'vec4'>).toVar();
  const siguiente = vec4(nodoAlzado.element(i.add(1)) as unknown as THREE.Node<'vec4'>);
  const q = mix(b.w, siguiente.w, t.div(PASO).clamp(0, 1)).max(1e-5).toVar();
  const d = p.x.abs().sub(LIBRE).max(0).toVar();
  const lado = p.x.sign().mul(p.x.abs().min(LIBRE).add(d.mul(q).negate().exp().oneMinus().div(q))).toVar();
  const cuerda = a.z.add(a.w.mul(t).mul(0.5)).toVar();
  const rumbo = a.z.add(a.w.mul(t)).toVar();
  if (hay('centro')) rumboAqui.assign(rumbo);
  const x = a.x.add(cuerda.sin().mul(t)).add(rumbo.cos().mul(lado));
  const z = a.y.add(cuerda.cos().mul(t)).sub(rumbo.sin().mul(lado)).negate();
  const y = p.y.add(b.x).add(b.y.mul(t)).add(b.z.mul(t).mul(t));
  return modelWorldMatrixInverse.mul(vec4(vec3(x, y, z), 1)).xyz;
})();

const doblado = doblar(positionLocal);
/** Los carteles que miran siempre a la cámara se colocan por su centro. */
const dobladoCartel = doblar(vec3(0));

/**
 * Lámina vertical que gira hacia la cámara alrededor de su eje. La geometría trae todos los puntos sobre el eje:
 * `ancho` dice cuánto se aparta cada uno y `datos.x`, la media anchura de esa copia (negativa, en espejo).
 */
export const cartel = Fn(() => {
  const eje = modelWorldMatrix.mul(vec4(doblado, 1)).xyz.toVar();
  const hacia = cameraPosition.sub(eje);
  const derecha = vec3(hacia.z, 0, hacia.x.negate()).normalize();
  const a = attribute<'float'>('ancho', 'float').mul(attribute<'vec2'>('datos', 'vec2').x);
  return modelWorldMatrixInverse.mul(vec4(eje.add(derecha.mul(a)), 1)).xyz;
})();

/** Metros entre lámparas de los túneles. */
export const LAMPARAS = 14;
/** Dónde cuelgan: metros a cada lado del eje y altura. */
export const [LADO_LAMPARAS, ALTO_LAMPARAS] = UN_CARRIL ? [2.2, 7] : [3.6, 7.6];
/** En una carretera con muchos túneles se llegan a ver dos a la vez. */
export const VARIOS_TUNELES = VIA.tuneles.length > 2;
/** Dónde empieza y acaba el túnel más cercano, en metros por delante del coche. */
const tunel = uniform(new THREE.Vector2(9999, 9999));
const tunel2 = uniform(new THREE.Vector2(9999, 9999));
const fase = uniform(0);

/**
 * Dentro de un túnel no llega el sol: todo se oscurece según dónde está, no según dónde está el coche.
 * Al pasar bajo cada lámpara se aclara. Lo que brilla por sí mismo, como los pilotos, no cambia.
 */
const sombreado = Fn(() => {
  const d = recto.z.negate();
  const tramo = (t: typeof tunel) => smoothstep(t.x.sub(1), t.x.add(16), d).mul(smoothstep(t.y.sub(16), t.y.add(1), d).oneMinus());
  const dentro = (VARIOS_TUNELES ? tramo(tunel).max(tramo(tunel2)) : tramo(tunel))
    .mul(smoothstep(CARRETERA.valla + 1.6, CARRETERA.valla + 2.2, recto.x.abs()).oneMinus())
    .mul(smoothstep(8.6, 9.2, recto.y).oneMinus());
  const onda = d.add(fase).mul((Math.PI * 2) / LAMPARAS).cos().mul(0.5).add(0.5);
  const luz = mix(vec3(0.42, 0.34, 0.28), vec3(1, 0.77, 0.54), onda.mul(onda));
  const propia = vec3(emissive);
  // La niebla ya está aplicada: la luz propia no puede superar lo que se ve a través de ella.
  const oscuro = output.rgb.sub(propia).max(0).mul(luz).add(propia.min(output.rgb));
  return vec4(mix(output.rgb, oscuro, dentro), output.a);
})();

/** Hace que un objeto y todo lo que contiene siga la carretera. */
export function seguirCarretera(o: THREE.Object3D) {
  o.traverse((h) => {
    const m = (h as THREE.Mesh).material;
    if (!m) return;
    // La tarjeta lo mueve de sitio: el recorte por posición, que lo cree recto, se equivocaría.
    h.frustumCulled = false;
    for (const x of Array.isArray(m) ? m : [m]) {
      const n = x as THREE.MeshStandardNodeMaterial;
      if (x.userData.propio) continue;
      n.positionNode = (h as THREE.Sprite).isSprite ? dobladoCartel : doblado;
      // Las luces y los reflejos pintados se dejan como están.
      if ('roughness' in x || x.userData.tunel) n.outputNode = sombreado;
    }
  });
}

/** Coloca las muestras alrededor del coche. El camino, bajo el coche, queda en el origen y mirando al frente. */
export function actualizarTrazado(trazado: Trazado, s: number) {
  // Las muestras van a puntos fijos de la carretera: si se movieran con el coche, el asfalto temblaría.
  const primera = Math.floor(s / PASO) - DETRAS;
  origen.value = s - primera * PASO;
  const t = trazado.tunelCercano(s);
  tunel.value.set(t ? t[0] - s : 9999, t ? t[1] - s : 9999);
  const t2 = VARIOS_TUNELES ? trazado.tunelCercano(s, 1) : null;
  tunel2.value.set(t2 ? t2[0] - s : 9999, t2 ? t2[1] - s : 9999);
  // Las lámparas están a media separación de la entrada. Dos túneles seguidos distan un número entero de lámparas.
  fase.value = t ? s - t[0] - LAMPARAS / 2 : 0;
  let [x, z, r] = [0, 0, 0];
  for (let i = 0; i < MUESTRAS; i++) {
    const si = (primera + i) * PASO;
    // Curvatura media del trozo, para que el siguiente empiece justo donde este acaba.
    const k = (trazado.rumbo(si + PASO) - trazado.rumbo(si)) / PASO;
    plano[i]!.set(x, z, r, Math.abs(k) < 0.02 ? k : 0);
    const kk = plano[i]!.w;
    const [y, m, m2] = [trazado.altura(si), trazado.pendiente(si), trazado.altura(si + PASO)];
    alzado[i]!.set(y, m, (m2 - y - m * PASO) / PASO ** 2, trazado.puerto(si) / LADERA);
    const c = r + (kk * PASO) / 2;
    x += Math.sin(c) * PASO;
    z += Math.cos(c) * PASO;
    r += kk * PASO;
  }
  // Se gira y se desplaza todo para que el coche sea el centro.
  const aqui = punto(origen.value);
  const [cos, sin] = [Math.cos(aqui.rumbo), Math.sin(aqui.rumbo)];
  for (let i = 0; i < MUESTRAS; i++) {
    const [p, q] = [plano[i]!, alzado[i]!];
    const [dx, dz] = [p.x - aqui.lado, p.y - aqui.frente];
    p.set(dx * cos - dz * sin, dx * sin + dz * cos, p.z - aqui.rumbo, p.w);
    q.x -= aqui.alto;
  }
}

function punto(d: number) {
  const i = Math.min(Math.max(Math.floor(d / PASO), 0), MUESTRAS - 1);
  const t = d - i * PASO;
  const [p, q] = [plano[i]!, alzado[i]!];
  const c = p.z + (p.w * t) / 2;
  return { lado: p.x + Math.sin(c) * t, frente: p.y + Math.cos(c) * t, q: q.w, rumbo: p.z + p.w * t, alto: q.x + q.y * t + q.z * t * t };
}

/** Lo mismo que hace la tarjeta gráfica, para la cámara. */
export function doblarPunto(v: THREE.Vector3): THREE.Vector3 {
  const p = punto(origen.value - v.z);
  const x = encoger(v.x, p.q);
  return v.set(p.lado + Math.cos(p.rumbo) * x, v.y + p.alto, -(p.frente - Math.sin(p.rumbo) * x));
}
