import * as THREE from 'three/webgpu';
import { Fn, If, cameraPosition, float, mix, normalWorld, positionWorld, reflect, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { lienzo } from '../nucleo/geometria';
import { crearAzar, modulo } from '../nucleo/util';
import { ARRIMO } from '../datos/ajustes';
import { ALTO_LAMPARAS, LADO_LAMPARAS, LAMPARAS, recto, VARIOS_TUNELES } from '../trazado/doblar';
import { RUTA, VIA, ZONAS } from '../trazado/rutas';
import { actualizarCieloReflejado, cieloFoto } from './cielo-reflejado';
import { pesos, type Zona } from './zonas';

/**
 * Lo que reflejan carrocerías, cristales y asfalto. En vez de leer una imagen del cielo se calcula: cenit, horizonte,
 * suelo, una pared a cada lado (casas, árboles o sierra) y las farolas, cada una en su sitio de la calle. Así cuesta
 * menos que los reflejos del motor y, además, las luces recorren la carrocería al avanzar.
 */
type Trio = readonly [number, number, number];
interface Aire {
  cenit: Trio; frente: Trio; detras: Trio; suelo: Trio; pared: Trio;
  /** Altura de lo que hay a los lados, cuánto varía y brillo de los escaparates. */
  alto: number; varia: number; tiendas: number;
  /** Altura de lo que hay a la izquierda, si no es igual: en la costa está el mar. */
  izquierda?: number;
  /** Brillo de las lámparas reflejado y de su charco en el suelo. */
  farolas: number; charcos: number;
  /** Color de la grava del arcén y cuánto sol tapan los árboles. */
  grava: Trio; hojas: number;
  /** Cuánto se ve el disco del sol en un espejo. */
  disco: number;
}
const AIRES: Record<Zona | 'tunel', Aire> = {
  costa: { cenit: [0.17, 0.22, 0.34], frente: [1, 0.64, 0.4], detras: [0.4, 0.29, 0.26], suelo: [0.045, 0.034, 0.029], pared: [0.19, 0.14, 0.085], alto: 22, izquierda: 1.5, varia: 0.5, tiendas: 0, farolas: 0.5, charcos: 0.3, grava: [0.5, 0.41, 0.33], hojas: 0, disco: 1 },
  ciudad: { cenit: [0.07, 0.1, 0.19], frente: [0.2, 0.2, 0.27], detras: [0.16, 0.18, 0.26], suelo: [0.018, 0.017, 0.017], pared: [0.05, 0.042, 0.038], alto: 24, varia: 0.35, tiendas: 0.95, farolas: 3, charcos: 1, grava: [0.115, 0.113, 0.11], hojas: 0, disco: 0 },
  bosque: { cenit: [0.34, 0.45, 0.62], frente: [1.1, 0.88, 0.58], detras: [0.74, 0.68, 0.6], suelo: [0.045, 0.038, 0.028], pared: [0.035, 0.05, 0.025], alto: 15, varia: 0.45, tiendas: 0, farolas: 0.3, charcos: 0, grava: [0.5, 0.42, 0.32], hojas: 1, disco: 0.7 },
  desierto: { cenit: [0.2, 0.32, 0.6], frente: [0.95, 0.9, 0.82], detras: [0.5, 0.56, 0.68], suelo: [0.15, 0.1, 0.065], pared: [0.27, 0.15, 0.085], alto: 3, varia: 0.6, tiendas: 0, farolas: 0, charcos: 0, grava: [0.62, 0.42, 0.27], hojas: 0, disco: 1 },
  nieve: { cenit: [0.38, 0.42, 0.49], frente: [0.74, 0.74, 0.74], detras: [0.4, 0.44, 0.5], suelo: [0.2, 0.22, 0.25], pared: [0.3, 0.34, 0.38], alto: 9, varia: 0.5, tiendas: 0, farolas: 0, charcos: 0, grava: [0.95, 1.02, 1.12], hojas: 0, disco: 0.15 },
  centro: { cenit: [0.17, 0.29, 0.58], frente: [0.95, 0.9, 0.82], detras: [0.42, 0.53, 0.72], suelo: [0.1, 0.1, 0.105], pared: [0.17, 0.155, 0.145], alto: 24, varia: 0.35, tiendas: 0, farolas: 0, charcos: 0, grava: [0.2, 0.195, 0.185], hojas: 0, disco: 0.8 },
  puerto: { cenit: [0.17, 0.29, 0.58], frente: [0.95, 0.9, 0.82], detras: [0.42, 0.53, 0.72], suelo: [0.13, 0.13, 0.13], pared: [0.24, 0.2, 0.18], alto: 9, izquierda: 1.2, varia: 0.5, tiendas: 0, farolas: 0, charcos: 0, grava: [0.34, 0.33, 0.31], hojas: 0, disco: 1 },
  pinar: { cenit: [0.2, 0.32, 0.58], frente: [0.9, 0.9, 0.84], detras: [0.45, 0.55, 0.7], suelo: [0.045, 0.045, 0.03], pared: [0.032, 0.05, 0.026], alto: 16, varia: 0.45, tiendas: 0, farolas: 0, charcos: 0, grava: [0.23, 0.2, 0.15], hojas: 1, disco: 0.7 },
  alta: { cenit: [0.16, 0.29, 0.6], frente: [0.95, 0.92, 0.85], detras: [0.42, 0.54, 0.74], suelo: [0.08, 0.095, 0.05], pared: [0.17, 0.17, 0.15], alto: 9, izquierda: 1, varia: 0.6, tiendas: 0, farolas: 0, charcos: 0, grava: [0.3, 0.28, 0.24], hojas: 0, disco: 1 },
  tunel: { cenit: [0.05, 0.038, 0.028], frente: [0.12, 0.08, 0.05], detras: [0.1, 0.068, 0.045], suelo: [0.02, 0.016, 0.013], pared: [0.2, 0.135, 0.08], alto: 5, varia: 0, tiendas: 0, farolas: 3.4, charcos: 0, grava: [0.4, 0.36, 0.32], hojas: 0, disco: 0 },
};
const COLORES = ['cenit', 'frente', 'detras', 'suelo', 'pared', 'grava'] as const;
const NUMEROS = ['alto', 'varia', 'tiendas', 'farolas', 'charcos', 'hojas'] as const;
const u = {
  ...Object.fromEntries(COLORES.map((k) => [k, uniform(new THREE.Vector3())])) as unknown as Record<typeof COLORES[number], THREE.UniformNode<'vec3', THREE.Vector3>>,
  ...Object.fromEntries(NUMEROS.map((k) => [k, uniform(0)])) as unknown as Record<typeof NUMEROS[number], THREE.UniformNode<'float', number>>,
  /** Dirección del sol, girada con la carretera. */
  sol: uniform(new THREE.Vector3(0, 0.3, -1)),
  /** Separación al eje, altura, distancia entre lámparas y desfase del lado derecho. */
  lampara: uniform(new THREE.Vector4(10.3, 8.9, 60, 30)),
  /** Metros de la primera lámpara. */
  fase: uniform(0),
  altoIzquierda: uniform(0),
  recorrido: uniform(0),
  tunel: uniform(new THREE.Vector2(9999, 9999)),
  tunel2: uniform(new THREE.Vector2(9999, 9999)),
  /** Cuánto cielo se ve: 0 dentro de un túnel. Y cuánto disco del sol. */
  abierto: uniform(1),
  disco: uniform(1),
};
export const GRAVA = u.grava;
/** Altura del sol que se refleja: el que está a ras del horizonte se sube un poco para que se vea en la chapa. */
const ALTO_SOL = Math.max(0.16, Math.tan(THREE.MathUtils.degToRad(RUTA.sol.altura)));
/** Cuánto queda a la izquierda del frente, en radianes. */
const SOL = RUTA.sol.giro === 9 ? 0.157 : THREE.MathUtils.degToRad(RUTA.sol.giro);
/** El recorrido vuelve a cero aquí: es múltiplo de la separación entre farolas y del dibujo de las sombras. */
const VUELTA = 960;
const DOS_PI = Math.PI * 2;

/** Pone el entorno del punto `s` de la carretera. Dentro de un túnel manda el túnel. */
export function actualizarEntorno(s: number) {
  const p = pesos(s);
  const dentro = VIA.cubierto(s);
  const partes = [...ZONAS.map((z) => [AIRES[z], p[z] * (1 - dentro)] as const), [AIRES.tunel, dentro] as const];
  for (const k of COLORES) u[k].value.fromArray([0, 1, 2].map((i) => partes.reduce((t, [a, w]) => t + a[k][i]! * w, 0)));
  for (const k of NUMEROS) u[k].value = partes.reduce((t, [a, w]) => t + a[k] * w, 0);
  u.altoIzquierda.value = partes.reduce((t, [a, w]) => t + (a.izquierda ?? a.alto) * w, 0);
  // El suelo no depende de dónde esté el coche: las bocas del túnel se ven desde fuera.
  const suma = (k: 'charcos' | 'hojas' | 'disco') => ZONAS.reduce((t, z) => t + AIRES[z][k] * p[z], 0);
  u.charcos.value = suma('charcos');
  u.hojas.value = suma('hojas');
  const t = VIA.tunelCercano(s);
  const t2 = VARIOS_TUNELES ? VIA.tunelCercano(s, 1) : null;
  u.tunel.value.set(t ? t[0] - s : 9999, t ? t[1] - s : 9999);
  u.tunel2.value.set(t2 ? t2[0] - s : 9999, t2 ? t2[1] - s : 9999);
  if (dentro > 0.5) { u.lampara.value.set(LADO_LAMPARAS, ALTO_LAMPARAS, LAMPARAS, 0); u.fase.value = modulo(s - (t2 && s > t2[0] ? t2 : t!)[0] - LAMPARAS / 2, LAMPARAS); }
  else { u.lampara.value.set(10.3, 8.9, 60, 30); u.fase.value = modulo(s, 60); }
  u.recorrido.value = modulo(s, VUELTA);
  const rumbo = VIA.rumbo(s);
  actualizarCieloReflejado(p, rumbo);
  u.abierto.value = 1 - dentro;
  u.disco.value = suma('disco') * (1 - dentro);
  const r = rumbo + SOL;
  u.sol.value.set(-Math.sin(r), ALTO_SOL, -Math.cos(r)).normalize();
}

type V3 = THREE.Node<'vec3'>;
type F = THREE.Node<'float'>;
/** Posición con la carretera recta: sabe a qué altura del suelo y en qué metro está cada punto. */
export const lugar = recto as unknown as V3;
export const hastaOjo = cameraPosition.sub(positionWorld).normalize();

/** 1 al aire libre y 0 dentro de un túnel, según dónde está cada punto. */
export const alAire: F = Fn(() => {
  const d = lugar.z.negate();
  const fuera = (t: typeof u.tunel) => smoothstep(t.x.sub(3), t.x.add(8), d).mul(smoothstep(t.y.sub(8), t.y.add(3), d).oneMinus()).oneMinus();
  return VARIOS_TUNELES ? fuera(u.tunel).mul(fuera(u.tunel2)) : fuera(u.tunel);
})();

/** Luz de las lámparas del techo en el suelo de un túnel: más clara debajo de cada una, y nunca del todo oscura. */
export const luzTunel = (): V3 => {
  const onda = lugar.z.negate().sub(u.tunel.x).div(LAMPARAS).mul(DOS_PI).cos().mul(-0.5).add(0.5);
  const centro = lugar.x.abs().div(15).pow(2).oneMinus().max(0.25);
  return vec3(1, 0.78, 0.52).mul(onda.mul(0.75).add(0.55)).mul(centro).mul(alAire.oneMinus());
};

/** Las lámparas de la calle vistas en un reflejo: el rayo corta el plano en el que cuelgan. */
const lamparas = (d: V3, p: V3, borroso: number): V3 => {
  const k = u.lampara.y.sub(p.y).div(d.y.max(0.02)).toVar();
  const lx = p.x.add(d.x.mul(k)).toVar();
  const ls = u.fase.sub(p.z.add(d.z.mul(k))).add(lx.step(0).mul(u.lampara.w)).div(u.lampara.z);
  const ds = ls.sub(ls.add(0.5).floor()).mul(u.lampara.z).div(k.mul(borroso * 0.5).add(1.6));
  const dx = lx.abs().sub(u.lampara.x).div(k.mul(borroso * 0.35).add(0.9));
  const punto = ds.mul(ds).add(dx.mul(dx)).negate().exp().mul(smoothstep(0.02, 0.2, d.y));
  return vec3(1, 0.7, 0.42).mul(punto).mul(u.farolas).mul(1 - borroso * 0.75);
};

/** Luz que llega en la dirección `r` al punto `p`. `borroso`: de 0, espejo, a 1, mate. */
export const luzReflejada = (r: V3, p: V3, borroso: number): V3 => Fn(() => {
  const d = r.toVar();
  const lado = d.x.sign().toVar();
  const haciaSol = d.dot(u.sol).toVar();
  const cielo = mix(mix(u.detras, u.frente, smoothstep(-0.5, 1, haciaSol)), u.cenit, smoothstep(0, 0.75, d.y)).toVar();
  // Las nubes de la foto: sin ellas el cielo reflejado sería un color liso y la chapa parecería de plástico.
  cielo.assign(mix(cielo, cieloFoto(d, borroso * 7), u.abierto));
  cielo.addAssign(u.frente.mul(haciaSol.max(0).pow(borroso > 0.4 ? 5 : 14)).mul(0.8));
  // Se sigue el rayo hasta el plano de las fachadas o de la primera fila de árboles.
  const t = lado.mul(17 - ARRIMO).sub(p.x).div(d.x.abs().max(0.03).mul(lado)).toVar();
  const y = p.y.add(d.y.mul(t)).toVar();
  const s = u.recorrido.sub(p.z.add(d.z.mul(t))).toVar();
  const w = DOS_PI / VUELTA;
  const perfil = s.mul(w * 34).add(lado).sin().mul(0.5).add(s.mul(w * 83).sin().mul(0.3)).add(s.mul(w * 191).sin().mul(0.2)).mul(u.varia).add(1).mul(mix(u.altoIzquierda, u.alto, lado.step(0)));
  const suave = t.mul(0.04 + borroso * 0.25).add(0.3);
  const tapa = smoothstep(perfil.add(suave), perfil.sub(suave), y).mul(t.div(-150).exp()).toVar();
  const hueco = borroso > 0.4 ? float(0.6) : smoothstep(0.1, 0.6, s.mul(w * 137).sin().abs());
  const tienda = smoothstep(5, 2.8, y).mul(smoothstep(-0.2, 1.4, y)).mul(hueco).mul(u.tiendas);
  const muro = u.pared.add(vec3(1, 0.62, 0.3).mul(tienda)).add(vec3(0.9, 0.75, 0.5).mul(u.tiendas).mul(0.09));
  cielo.assign(mix(cielo, muro, tapa));
  cielo.addAssign(lamparas(d, p, borroso));
  const suelo = smoothstep(-0.03 - borroso * 0.3, 0.015 + borroso * 0.12, d.y);
  return mix(u.suelo, cielo, suelo);
})();

/** El sol visto en un espejo casi perfecto: un punto mucho más vivo que el resto, con su aureola. */
export const destelloSol = (r: V3): V3 => {
  const k = r.dot(u.sol).max(0).toVar();
  return u.frente.mul(k.pow(900).mul(9).add(k.pow(90).mul(0.9))).mul(u.disco);
};

/** Luz que llega de todo el medio mundo al que mira `n`: el cielo de ese lado por arriba, y el suelo por abajo. */
export const luzAmbiente = (n: V3): V3 => {
  const cielo = cieloBorroso(n, 5);
  // En la calle, los escaparates iluminan los costados.
  const calle = vec3(1, 0.72, 0.45).mul(u.tiendas).mul(n.x.abs().mul(0.13).add(0.03));
  return mix(u.suelo.mul(1.6).add(cielo.mul(0.12)), cielo, smoothstep(-0.75, 0.75, n.y)).add(calle);
};

/** El cielo desenfocado, o el techo si se va por un túnel. */
export const cieloBorroso = (d: V3, nivel: number): V3 => mix(u.cenit.add(u.frente).mul(0.6), cieloFoto(d, nivel), u.abierto);

/** Lo que devuelve el asfalto mirado de refilón: el horizonte y, si está mojado, las farolas en largas estelas. */
export const lustreSuelo = (d: V3, mojado: F): V3 => Fn(() => {
  const haciaSol = d.dot(u.sol).toVar();
  const luz = mix(u.detras, u.frente, smoothstep(-0.5, 1, haciaSol)).add(u.frente.mul(haciaSol.max(0).pow(5)).mul(0.8)).toVar();
  If(mojado.greaterThan(0.02), () => { luz.addAssign(lamparas(d, lugar, 0.5)); });
  return luz;
})();

/** Luz de la farola más cercana en el suelo: un charco cálido debajo de cada una, a un lado y a otro. */
export const charcoFarola: F = Fn(() => {
  const luz = float(0).toVar();
  If(u.charcos.greaterThan(0.01), () => {
    const s = u.recorrido.sub(lugar.z).div(60);
    const charco = (lado: number) => {
      const q = s.add(lado > 0 ? 0.5 : 0);
      const ds = q.sub(q.add(0.5).floor()).mul(60 / 9.5);
      const dx = lugar.x.sub(lado * 9.6).div(7.2);
      // La luz de una lámpara a 9 m: cae con el cuadrado de la distancia y con la inclinación.
      const k = ds.mul(ds).add(dx.mul(dx)).add(1).toVar();
      return k.mul(k).reciprocal();
    };
    luz.assign(charco(1).add(charco(-1)).mul(u.charcos).mul(alAire));
  });
  return luz;
})();
export const TONO_FAROLA = vec3(1, 0.74, 0.47);

const ANCHO_HOJAS = 32;
const LARGO_HOJAS = 64;
/** Sombras de árboles tumbadas sobre la carretera por el sol bajo de la izquierda. Se repite cada 64 m. */
function dibujarHojas(): THREE.CanvasTexture {
  const [W, H] = [256, 512];
  const ctx = lienzo(W, H);
  const azar = crearAzar(312);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  const [mx, my] = [W / ANCHO_HOJAS, H / LARGO_HOJAS];
  // Cada árbol: un tronco que cruza y una copa de ramas que se abren hacia el pie.
  for (let i = 0; i < 8; i++) {
    const s = (i + azar() * 0.8) * (LARGO_HOJAS / 8);
    const largo = 22 + azar() * 18;
    const [dx, dy] = [0.56, 0.83];
    const ancho = 1.5 + azar() * 1.3;
    for (const v of [-H, 0, H]) {
      const en = (k: number, l: number): [number, number] => [(k * largo * dx - l * dy) * mx, s * my + v + (k * largo * dy + l * dx) * my];
      ctx.strokeStyle = `rgba(0,0,0,.75)`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(...en(0, 0)); ctx.lineTo(...en(0.95, 0)); ctx.stroke();
      const ramas = crearAzar(i * 31 + 5);
      for (let k = 0.18; k < 1; k += 0.035) {
        const l = ancho * (1.08 - k) * (0.7 + ramas() * 0.6) * 1.5;
        ctx.strokeStyle = `rgba(0,0,0,${0.5 + ramas() * 0.4})`;
        ctx.lineWidth = 2 + ramas() * 4;
        ctx.beginPath(); ctx.moveTo(...en(k + 0.03, 0)); ctx.lineTo(...en(k - 0.02, l * (ramas() < 0.15 ? 0.3 : 1))); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(...en(k + 0.03, 0)); ctx.lineTo(...en(k - 0.02, -l * (ramas() < 0.15 ? 0.3 : 1))); ctx.stroke();
      }
    }
  }
  // Se desenfoca todo de una vez: trazo a trazo, el navegador tardaba medio minuto en cargar.
  const borroso = lienzo(W, H);
  borroso.filter = 'blur(2px)';
  for (const v of [-H, 0, H]) for (const u of [-W, 0, W]) borroso.drawImage(ctx.canvas, u, v);
  const t = new THREE.CanvasTexture(borroso.canvas);
  t.wrapT = t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
let hojas: THREE.Texture | undefined;
/** Cuánto sol dejan pasar los árboles en cada punto, de 0 a 1. A los coches también les cruza la sombra por encima. */
export const claroHojas = (): F => Fn(() => {
  const claro = float(1).toVar();
  If(u.hojas.greaterThan(0.01), () => {
    const t = texture(hojas ??= dibujarHojas(), vec2(lugar.x.add(lugar.y).add(ANCHO_HOJAS / 2).div(ANCHO_HOJAS), u.recorrido.sub(lugar.z).add(lugar.y).div(LARGO_HOJAS))).level(float(1)).r;
    claro.assign(mix(float(1), t, u.hojas.mul(alAire)));
  });
  return claro;
})();

/** Marca un material para que se oscurezca dentro de los túneles: ver `seguirCarretera`. */
export const conTunel = <M extends THREE.Material>(m: M): M => { m.userData.tunel = true; return m; };

interface Acabado {
  color: V3;
  /** Brillo del barniz y parte metálica de la pintura, de 0 a 1. */
  barniz: F | number; metal: F | number;
  borroso: number;
  /** Luz propia: pilotos y faros. */
  luz?: V3;
  lados?: THREE.Side;
}
/**
 * Superficie pulida: color con caída metálica hacia los bordes, sol con brillo acotado y, encima, el reflejo del
 * entorno, más fuerte cuanto más de lado se mira. Los bajos quedan oscuros: allí no llega el cielo.
 */
export function pulido({ color, barniz, metal, borroso, luz, lados = THREE.FrontSide }: Acabado): THREE.MeshPhongNodeMaterial {
  const m = conTunel(new THREE.MeshPhongNodeMaterial({ side: lados }));
  const n = normalWorld;
  const [b, k] = [float(barniz as number), float(metal as number)];
  const deFrente = n.dot(hastaOjo).clamp(0, 1);
  const rasante = deFrente.oneMinus().pow(5);
  const bajos = smoothstep(0.08, 0.72, lugar.y.add(n.y.mul(0.22))).mul(0.8).add(0.2);
  const claro = claroHojas();
  m.colorNode = color.mul(mix(float(1), deFrente.mul(0.85).add(0.5), k)).mul(bajos).mul(claro.mul(0.6).add(0.4));
  m.specularNode = mix(vec3(0.05), color.mul(0.2).add(0.012), k).mul(b).mul(claro).mul(bajos);
  m.shininessNode = float(borroso > 0.4 ? 14 : 90);
  const espejo = luzReflejada(reflect(hastaOjo.negate(), n), lugar, borroso);
  const reflejo = espejo.mul(b.mul(rasante.mul(0.48).add(0.065)).add(color.mul(k).mul(0.8))).mul(bajos).mul(claro.mul(0.35).add(0.65));
  m.emissiveNode = luz ? reflejo.add(luz) : reflejo;
  return m;
}

/** Suelo mate de la calle (aceras, bordillos y pintura) con la luz de farolas y escaparates. */
export function pisado(color: V3, extra: Partial<THREE.MeshLambertMaterialParameters> = {}): THREE.MeshLambertNodeMaterial {
  const m = conTunel(new THREE.MeshLambertNodeMaterial(extra));
  m.colorNode = color;
  const tienda = smoothstep(13.4, 17.8, lugar.x.abs()).mul(lugar.z.sub(u.recorrido).mul((DOS_PI / VUELTA) * 137).sin().mul(0.3).add(0.7)).mul(u.tiendas).mul(1.5);
  m.emissiveNode = color.mul(TONO_FAROLA).mul(charcoFarola.mul(3).add(tienda));
  return m;
}

/** Cristal tintado: casi transparente de frente y un espejo de lado. */
export function cristal(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true });
  const rasante = normalWorld.dot(hastaOjo).abs().oneMinus().pow(3).mul(0.8).add(0.1).toVar();
  m.colorNode = luzReflejada(reflect(hastaOjo.negate(), normalWorld), lugar, 0).mul(rasante).mul(1.3).add(0.006);
  m.opacityNode = rasante.mul(0.5).add(0.5);
  return m;
}
