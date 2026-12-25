import * as THREE from 'three/webgpu';
import {
  Fn, If, exp2, float, interleavedGradientNoise, length, log2, luminance, max, min, mix, pow, rtt, sRGBTransferOETF, screenCoordinate,
  screenUV, smoothstep, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { pass } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import type { Pesos, Zona } from '../ambiente/zonas';

type Pase = ReturnType<typeof pass>;
type Foto = ReturnType<typeof rtt>;
type N1 = THREE.Node<'float'>;
type N2 = THREE.Node<'vec2'>;
type N3 = THREE.Node<'vec3'>;

/** Qué lleva la imagen final en cada calidad. */
export interface Acabado {
  /** Alisa los bordes al componer, sin necesidad de dibujar cada punto cuatro veces. */
  suavizar: boolean;
  resplandor: boolean;
  rayos: boolean;
  /** Lecturas del desenfoque de velocidad; 0, sin él. */
  estela: number;
  /** Penumbra en los rincones y bajo los coches. */
  oclusion: boolean;
  /** Realce de los detalles finos, de 0 a 1. */
  nitidez: number;
}

/**
 * Revelado de cada ambiente, como en una película: exposición, contraste, viveza y el tinte de sombras y luces.
 */
const REVELADO: Record<Zona, { exposicion: number; contraste: number; viveza: number; sombras: number; luces: number; brillo: number }> = {
  costa: { exposicion: 1, contraste: 1.08, viveza: 0.88, sombras: 0xdfecff, luces: 0xfff6e6, brillo: 0.42 },
  ciudad: { exposicion: 1.08, contraste: 1.1, viveza: 0.95, sombras: 0xd8eaf6, luces: 0xfff2e0, brillo: 0.95 },
  bosque: { exposicion: 1.16, contraste: 1.04, viveza: 0.95, sombras: 0xdcebf8, luces: 0xfffcf4, brillo: 0.42 },
  desierto: { exposicion: 1, contraste: 1.1, viveza: 1.02, sombras: 0xe2ebff, luces: 0xfff8ec, brillo: 0.28 },
  nieve: { exposicion: 1, contraste: 1.1, viveza: 0.95, sombras: 0xd8e6fa, luces: 0xfafcff, brillo: 0.3 },
  centro: { exposicion: 1, contraste: 1.1, viveza: 0.98, sombras: 0xe0eaff, luces: 0xfffaf0, brillo: 0.3 },
  puerto: { exposicion: 1, contraste: 1.1, viveza: 0.96, sombras: 0xe2ebff, luces: 0xfffaf0, brillo: 0.32 },
  pinar: { exposicion: 1.1, contraste: 1.06, viveza: 0.95, sombras: 0xdceaf8, luces: 0xfffbf0, brillo: 0.34 },
  alta: { exposicion: 1, contraste: 1.1, viveza: 0.96, sombras: 0xdfe9ff, luces: 0xfffaf0, brillo: 0.3 },
};

/** Color con el brillo recogido entre 0 y 1: así un foco no se come los bordes al promediar. */
const recoger = (c: N3): N3 => c.div(max(c.r, max(c.g, c.b)).add(1));
const soltar = (c: N3): N3 => c.div(max(float(1).sub(max(c.r, max(c.g, c.b))), 0.004));

/** Etapa final: resplandor, rayos, desenfoque, revelado y paso a los colores de la pantalla. Todo en una sola pasada. */
export class Imagen {
  /** Metros que avanza el coche mientras la cámara tiene «abierto el obturador». */
  readonly avance = uniform(0);
  /** Los rivales cercanos tampoco se desenfocan: centro y medio tamaño en pantalla de cada uno. */
  readonly nitidos = Array.from({ length: 3 }, () => uniform(new THREE.Vector4(-9, -9, 1, 1)));
  readonly solEnPantalla = uniform(new THREE.Vector2(0.5, 0.5));
  readonly fuerzaRayos = uniform(0);
  private readonly tiempo = uniform(0);
  private readonly exposicion = uniform(1);
  private readonly contraste = uniform(1);
  private readonly viveza = uniform(1);
  private readonly brillo = uniform(0.3);
  private readonly sombras = uniform(new THREE.Vector3());
  private readonly luces = uniform(new THREE.Vector3());
  /** Tamaño de un punto del dibujo, que puede ser menor que el de la pantalla. */
  private readonly punto = uniform(new THREE.Vector2());
  private readonly niveles: { foto: Foto; punto: { value: THREE.Vector2 }; parte: number }[] = [];
  private readonly sueltas: { dispose(): void }[] = [];
  private readonly tuberia: THREE.RenderPipeline;
  private readonly parcial = new THREE.Color();

  constructor(renderer: THREE.WebGPURenderer, private readonly pase: Pase, camara: THREE.PerspectiveCamera, a: Acabado, private readonly formato: string | null) {
    const imagen = pase.getTextureNode('output');
    const claro = a.resplandor || a.rayos ? this.crearClaro(imagen) : null;
    const resplandor = claro && a.resplandor ? this.crearResplandor(claro) : null;
    // Los rayos parten de una copia ya borrosa del resplandor: en la nítida se verían los saltos entre lecturas.
    const rayos = claro && a.rayos ? this.crearRayos(resplandor ? this.niveles[2]!.foto : claro) : null;
    const penumbra = a.oclusion ? this.crearOclusion(camara) : null;
    this.tuberia = new THREE.RenderPipeline(renderer);
    this.tuberia.outputColorTransform = false;
    this.tuberia.outputNode = this.componer(imagen, a, resplandor, rayos, penumbra);
  }

  private componer(imagen: ReturnType<Pase['getTextureNode']>, a: Acabado, resplandor: Foto | null, rayos: Foto | null, penumbra: Foto | null) {
    const leer = (p: N2): N3 => imagen.sample(p).level(float(0)).rgb;
    return Fn(() => {
      const color = vec3(leer(screenUV)).toVar();
      const nitida = () => {
        if (!a.suavizar && !a.nitidez) return;
        const centro = recoger(color).toVar();
        const p = this.punto;
        // En diagonal para buscar bordes; en cruz si solo hay que realzar.
        const lados: [number, number][] = a.suavizar ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : [[0, -1], [-1, 0], [1, 0], [0, 1]];
        const v = lados.map(([x, y]) => recoger(leer(screenUV.add(vec2(x, y).mul(p)))).toVar());
        const [no, ne, so, se] = v as unknown as [N3, N3, N3, N3];
        const fin = centro.toVar();
        if (a.suavizar) {
          // FXAA de Timothy Lottes: se promedia a lo largo del borde, nunca a través.
          const [lno, lne, lso, lse, lc] = [no, ne, so, se, centro].map((c) => luminance(c).toVar()) as unknown as [N1, N1, N1, N1, N1];
          const [bajo, alto] = [min(lc, min(min(lno, lne), min(lso, lse))).toVar(), max(lc, max(max(lno, lne), max(lso, lse))).toVar()];
          If(alto.sub(bajo).greaterThan(max(alto.mul(0.1), 0.012)), () => {
            const d = vec2(lso.add(lse).sub(lno).sub(lne), lno.add(lso).sub(lne).sub(lse)).toVar();
            const corto = min(d.x.abs(), d.y.abs()).add(max(lno.add(lne).add(lso).add(lse).mul(0.03), 0.004));
            const paso = d.div(corto).clamp(-8, 8).mul(p).toVar();
            const dentro = (k: number) => recoger(leer(screenUV.add(paso.mul(k))));
            const cerca = dentro(-1 / 6).add(dentro(1 / 6)).mul(0.5).toVar();
            const ancho = cerca.mul(0.5).add(dentro(-0.5).add(dentro(0.5)).mul(0.25)).toVar();
            const l = luminance(ancho);
            fin.assign(l.lessThan(bajo).or(l.greaterThan(alto)).select(cerca, ancho));
          });
        }
        if (a.nitidez) {
          const media = no.add(ne).add(so).add(se).mul(0.25);
          const [menor, mayor] = [min(centro, min(min(no, ne), min(so, se))), max(centro, max(max(no, ne), max(so, se)))];
          // Nunca más claro ni más oscuro que lo que ya hay alrededor: realza sin dejar cercos.
          fin.assign(fin.add(fin.sub(media).mul(a.nitidez)).clamp(menor, mayor));
        }
        color.assign(soltar(fin));
      };
      if (a.estela) {
        // Lo cercano pasa deprisa y lo lejano apenas se mueve: cada punto se estira según a qué distancia está.
        const desdeFuga = screenUV.sub(vec2(0.5, 0.46)).toVar();
        const distancia = this.pase.getViewZNode().negate().max(2);
        // El coche propio viaja con la cámara: no se desenfoca.
        const propio = smoothstep(0.85, 1.7, length(screenUV.sub(vec2(0.5, 0.67)).div(vec2(0.115, 0.2)))).toVar();
        for (const c of this.nitidos) propio.mulAssign(smoothstep(0.9, 1.5, length(screenUV.sub(c.xy).div(c.zw))));
        const viaje = desdeFuga.mul(this.avance.div(distancia).min(0.04)).mul(propio).toVar();
        If(length(viaje).greaterThan(0.0022), () => {
          const n = a.estela;
          // Cada punto empieza en un sitio algo distinto: en vez de copias repetidas queda un grano fino.
          const salto = interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(0.6).toVar();
          const suma = vec3(0).toVar();
          // Sin varias muestras por punto, las lecturas se abren también un poco a los lados: así se alisan los bordes que van a favor del movimiento.
          const traves = vec2(viaje.y.negate(), viaje.x).div(length(viaje)).mul(this.punto).toVar();
          for (let i = 0; i < n; i++) {
            const p = screenUV.add(viaje.mul(salto.add(i + 0.5).div(n).sub(0.5)));
            suma.addAssign(leer(a.suavizar ? p.add(traves.mul((((i * 5) % n) / (n - 1)) * 1.5 - 0.75)) : p).min(6));
          }
          color.assign(suma.div(n));
        }).Else(nitida);
      } else nitida();
      if (penumbra) color.mulAssign(penumbra.sample(screenUV).r);
      if (resplandor) color.addAssign(resplandor.sample(screenUV).rgb.mul(this.brillo));
      if (rayos) color.addAssign(rayos.sample(screenUV).rgb);
      return vec4(this.revelar(color), 1);
    })();
  }

  /** De la luz de la escena a los colores de la pantalla. */
  private revelar(luz: N3): N3 {
    const esquina = length(screenUV.sub(0.5));
    const x = vec3(luz).mul(this.exposicion).mul(float(1).sub(smoothstep(0.38, 0.95, esquina).mul(0.32))).max(0).toVar();
    // Contraste alrededor del gris medio, donde el ojo es más sensible.
    // En lo más oscuro se deja como estaba, para que túneles y arboledas no se queden en negro.
    const contrastado = exp2(log2(x.max(1e-5).div(0.18)).mul(this.contraste)).mul(0.18);
    x.assign(mix(x, contrastado, smoothstep(0, 0.09, luminance(x))));
    // Curva de película: negros con cuerpo y luces que se apagan poco a poco.
    const c = x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)).clamp(0, 1).toVar();
    const l = luminance(c).toVar();
    // Las luces fuertes pierden color, como en una foto; los tonos medios lo conservan entero.
    c.assign(mix(vec3(l), c, this.viveza.mul(mix(float(1.1), float(0.78), l))).max(0));
    c.mulAssign(mix(this.sombras, this.luces, smoothstep(0.02, 0.5, l)) as N3);
    // Grano de película, muy leve; además evita escalones en el cielo.
    const grano = interleavedGradientNoise(vec2(screenCoordinate).add(this.tiempo.mul(5.588))).sub(0.5);
    return (sRGBTransferOETF(c.clamp(0, 1)) as N3).add(grano.mul(mix(float(0.022), float(0.008), l)));
  }

  private reducida(nodo: THREE.Node<'vec4'>, parte: number, punto: { value: THREE.Vector2 }): Foto {
    const f = rtt(nodo, 8, 8, { depthBuffer: false });
    f.value.internalFormat = this.formato as THREE.PixelFormatGPU | null;
    this.niveles.push({ foto: f, punto, parte });
    this.sueltas.push(f);
    return f;
  }

  /** Solo lo que deslumbra, a la cuarta parte de tamaño. */
  private crearClaro(imagen: ReturnType<Pase['getTextureNode']>): Foto {
    return this.reducida(Fn(() => {
      const suma = vec4(0).toVar();
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const c = imagen.sample(uv().add(vec2(i, j).mul(this.punto))).level(float(0)).rgb.min(24).toVar();
        // Un destello de un solo punto pesa menos: no parpadea al moverse.
        const peso = float(1).div(luminance(c).add(1));
        suma.addAssign(vec4(c.mul(peso), peso));
      }
      const c = suma.rgb.div(suma.a).toVar();
      const l = luminance(c);
      return vec4(c.mul(l.sub(0.85).max(0).div(l.max(0.001))), 1);
    })(), 4, uniform(new THREE.Vector2()) as unknown as { value: THREE.Vector2 });
  }

  /** Resplandor: se reduce cinco veces y se vuelve a ampliar sumando. Barato, porque casi todo ocurre en imágenes diminutas. */
  private crearResplandor(claro: Foto): Foto {
    const puntos = [this.niveles[0]!.punto as unknown as N2 & { value: THREE.Vector2 }];
    const bajadas = [claro];
    for (let i = 1; i < 6; i++) {
      const [antes, p] = [bajadas[i - 1]!, puntos[i - 1]!];
      const punto = uniform(new THREE.Vector2());
      puntos.push(punto as unknown as N2 & { value: THREE.Vector2 });
      bajadas.push(this.reducida(Fn(() => {
        const s = antes.sample(uv()).rgb.mul(4).toVar();
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) s.addAssign(antes.sample(uv().add(vec2(x, y).mul(p))).rgb);
        return vec4(s.div(8), 1);
      })(), 4 * 2 ** i, punto as unknown as { value: THREE.Vector2 }));
    }
    let sube = bajadas[5]!;
    // Halo intenso y pequeño junto a la luz, y otro ancho y tenue.
    const PESO = [1, 0.8, 0.75, 0.8, 0.9];
    for (let i = 4; i >= 0; i--) {
      const [menor, p, igual] = [sube, puntos[i + 1]!, bajadas[i]!];
      sube = this.reducida(Fn(() => {
        const s = vec3(0).toVar();
        for (const [x, y, k] of [[-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-0.5, -0.5, 2], [0.5, -0.5, 2], [-0.5, 0.5, 2], [0.5, 0.5, 2]] as const) {
          s.addAssign(menor.sample(uv().add(vec2(x, y).mul(p))).rgb.mul(k / 12));
        }
        return vec4(s.mul(0.72).add(igual.sample(uv()).rgb.mul(PESO[i]! * 0.5)), 1);
      })(), 4 * 2 ** i, { value: new THREE.Vector2() });
    }
    return sube;
  }

  /** Rayos: la luz que dejan pasar árboles, farolas y coches entre cada punto y el sol. Son manchas suaves: basta una imagen pequeña. */
  private crearRayos(claro: Foto): Foto {
    const n = 20;
    return this.reducida(Fn(() => {
      const haciaSol = vec2(this.solEnPantalla).sub(screenUV).toVar();
      const luz = float(0).toVar();
      // Con el sol fuera de la vista no se calcula nada.
      If(this.fuerzaRayos.greaterThan(0.01), () => {
        const salto = haciaSol.mul(0.85 / n).toVar();
        for (let i = 0; i < n; i++) luz.addAssign(smoothstep(0, 0.35, luminance(claro.sample(screenUV.add(salto.mul(i + 0.5))).rgb)).mul(1 - i / (n + 6)));
      });
      const cerca = max(float(1).sub(length(haciaSol).mul(1.25)), 0);
      return vec4(vec3(1, 0.62, 0.32).mul(luz.div(n)).mul(cerca).mul(this.fuerzaRayos).mul(0.5), 1);
    })(), 4, { value: new THREE.Vector2() });
  }

  /** Penumbra de contacto a mitad de tamaño, alisada sin mezclar lo cercano con lo lejano. */
  private crearOclusion(camara: THREE.PerspectiveCamera): Foto {
    const fondo = this.pase.getTextureNode('depth');
    const calculo = ao(fondo as never, null as never, camara);
    calculo.resolutionScale = 0.5;
    calculo.radius.value = 1.6;
    calculo.thickness.value = 2;
    calculo.samples.value = 12;
    this.sueltas.push(calculo);
    const cruda = calculo.getTextureNode() as unknown as Foto;
    const punto = uniform(new THREE.Vector2());
    const lejos = (p: N2): N1 => {
      const [n, f] = [camara.near, camara.far];
      const z = (fondo as unknown as Foto).sample(p).r;
      return float(n * f).div(float(f).sub(z.mul(f - n)));
    };
    return this.reducida(Fn(() => {
      const d = lejos(uv()).toVar();
      const suma = vec2(0).toVar();
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        const p = uv().add(vec2(i, j).mul(punto)).toVar();
        const peso = float(1).sub(lejos(p).sub(d).abs().div(d.mul(0.04)).clamp(0, 0.98));
        suma.addAssign(vec2(cruda.sample(p).r.mul(peso), peso));
      }
      // Bajo la niebla no hay penumbra que valga.
      const fuerza = float(1).sub(smoothstep(45, 140, d)).mul(0.85);
      return vec4(vec3(mix(float(1), pow(suma.x.div(suma.y), 1.4), fuerza)), 1);
    })(), 2, punto as unknown as { value: THREE.Vector2 });
  }

  /** `w`, `h`: puntos de la pantalla; `escala`: qué parte de ellos se dibuja antes de ampliar. */
  ajustar(w: number, h: number, escala: number) {
    this.punto.value.set(1 / Math.max(1, Math.floor(w * escala)), 1 / Math.max(1, Math.floor(h * escala)));
    for (const { foto, punto, parte } of this.niveles) {
      const [a, b] = [Math.max(2, Math.round(w / parte)), Math.max(2, Math.round(h / parte))];
      foto.setSize(a, b);
      punto.value.set(1 / a, 1 / b);
    }
  }

  /** Mezcla el revelado de los ambientes que tocan ahora. */
  gradar(p: Pesos) {
    const zonas = (Object.keys(REVELADO) as Zona[]).filter((z) => p[z] > 0);
    const numero = (k: 'exposicion' | 'contraste' | 'viveza' | 'brillo') => zonas.reduce((t, z) => t + REVELADO[z][k] * p[z], 0);
    for (const k of ['exposicion', 'contraste', 'viveza', 'brillo'] as const) this[k].value = numero(k);
    for (const k of ['sombras', 'luces'] as const) {
      this[k].value.setScalar(0);
      for (const z of zonas) {
        const { r, g, b } = this.parcial.set(REVELADO[z][k]);
        this[k].value.x += r * p[z]; this[k].value.y += g * p[z]; this[k].value.z += b * p[z];
      }
    }
  }

  dibujar() {
    this.tiempo.value = (this.tiempo.value + 1) % 64;
    this.tuberia.render();
  }

  liberar() {
    this.tuberia.dispose();
    for (const f of this.sueltas) f.dispose();
  }
}
