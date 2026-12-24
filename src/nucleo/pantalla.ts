import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import type { Atardecer } from '../ambiente/atardecer';
import type { Pesos } from '../ambiente/zonas';
import { Imagen, type Acabado } from './imagen';
import { juntarEnvios } from './envios';
import { ResolucionDinamica } from './resolucion';

export type Calidad = 'baja' | 'media' | 'alta' | 'ultra';

interface Ajuste extends Acabado {
  /** Líneas que se dibujan como mucho, y qué parte de ellas antes de ampliar la imagen. */
  altura: number;
  escala: number;
  /** Muestras por punto: 4 alisa bordes y hojas de verdad, pero cuesta memoria y ancho de banda. */
  muestras: 0 | 4;
  /** Lado del mapa de sombras; 0, sin sombras. */
  sombra: number;
}
const AJUSTES: Record<Calidad, Ajuste> = {
  baja: { altura: 720, escala: 0.8, muestras: 0, sombra: 0, suavizar: true, resplandor: false, rayos: false, estela: 0, oclusion: false, nitidez: 0.5 },
  media: { altura: 1080, escala: 0.85, muestras: 4, sombra: 2048, suavizar: false, resplandor: true, rayos: false, estela: 6, oclusion: false, nitidez: 0.6 },
  alta: { altura: 1440, escala: 0.9, muestras: 4, sombra: 2048, suavizar: false, resplandor: true, rayos: true, estela: 8, oclusion: false, nitidez: 0.5 },
  ultra: { altura: 1440, escala: 1, muestras: 4, sombra: 4096, suavizar: true, resplandor: true, rayos: true, estela: 14, oclusion: true, nitidez: 0.35 },
};
/** Segundos que recoge cada imagen del desenfoque de velocidad. */
const OBTURADOR = 1 / 200;

/** Dibuja la escena: tamaño, calidad y efectos de imagen. */
export class Pantalla {
  readonly renderer: THREE.WebGPURenderer;
  private readonly resolucion = new ResolucionDinamica();
  private readonly punto = new THREE.Vector3();
  private pase: ReturnType<typeof pass> | null = null;
  private imagen: Imagen | null = null;
  private ajuste: Ajuste = AJUSTES.baja;
  private lienzo = '';
  /** La nitidez ha cambiado en la última imagen. */
  cambiada = false;
  private pesos: Pesos = { costa: 1, ciudad: 0, bosque: 0 };
  /** Solo para la prueba de rendimiento: cambios sobre la calidad que se ponga después. */
  variante: Partial<Ajuste> = {};

  constructor(
    contenedor: HTMLElement, private readonly escena: THREE.Scene,
    private readonly camara: THREE.PerspectiveCamera, private readonly ambiente: Atardecer,
  ) {
    this.renderer = new THREE.WebGPURenderer({
      // Lienzo opaco: los bordes de las hojas no deben dejar ver el fondo de la página. Los bordes se alisan en el pase, no en él.
      antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl'),
    });
    // La curva de película se aplica en `Imagen`, junto al resto del revelado.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    contenedor.appendChild(this.renderer.domElement);
    window.addEventListener('resize', () => this.ajustar());
  }

  /**
   * Colores con brillo sin límite en 32 bits por punto: la mitad de memoria que mover que con los 64 habituales. Se pide como
   * formato interno y no como imagen sin transparencia: con esta, Three quita la opacidad al dibujar y lo translúcido desaparece.
   */
  private get compacto(): string | null {
    if (this.enWebGL) return 'R11F_G11F_B10F';
    return this.renderer.hasFeature('rg11b10ufloat-renderable') ? 'rg11b10ufloat' : null;
  }

  private get enWebGL(): boolean { return !!(this.renderer.backend as unknown as { isWebGLBackend?: boolean }).isWebGLBackend; }

  /** Prepara el dibujo y los efectos de la calidad elegida, y suelta la memoria de los anteriores. */
  private montar() {
    this.imagen?.liberar();
    this.pase?.dispose();
    const a = this.ajuste;
    this.pase = pass(this.escena, this.camara, { samples: a.muestras });
    // Con varias muestras, WebGPU exige guardar la opacidad para recortar las hojas: ahí no cabe el formato compacto.
    if (!a.muestras || this.enWebGL) this.pase.renderTarget.texture.internalFormat = this.compacto as THREE.PixelFormatGPU | null;
    // Ya reunidas en un punto, las muestras sueltas no hacen falta.
    this.pase.renderTarget.storeMultisampledColorBuffer = false;
    this.imagen = new Imagen(this.renderer, this.pase, this.camara, a, this.compacto);
    this.imagen.gradar(this.pesos);
  }

  async iniciar(calidad: Calidad) {
    await this.renderer.init();
    juntarEnvios(this.renderer.backend as unknown as Parameters<typeof juntarEnvios>[0]);
    this.cambiarCalidad(calidad);
  }

  cambiarCalidad(calidad: Calidad) {
    this.ajuste = { ...AJUSTES[calidad], ...this.variante };
    const { sol } = this.ambiente;
    sol.castShadow = this.ajuste.sombra > 0;
    if (sol.castShadow) sol.shadow.mapSize.setScalar(this.ajuste.sombra);
    // Con el mapa más fino, la misma suavidad de borde ocupa más puntos.
    sol.shadow.radius = this.ajuste.sombra > 2048 ? 2.2 : 1;
    this.montar();
    this.resolucion.minima = 0.5 / this.ajuste.escala;
    this.resolucion.reiniciar();
    this.ajustar();
  }

  /** Para la prueba de rendimiento. */
  fijarEscala(e: number) {
    this.resolucion.escala = e;
    this.ajustar();
  }

  private ajustar() {
    const { innerWidth: w, innerHeight: h } = window;
    if (!w || !h) return;
    // Nunca se dibujan más puntos de los que tiene la pantalla. El lienzo no cambia: al bajar la resolución se amplía aquí, con realce.
    const puntos = Math.min(this.ajuste.altura / h, devicePixelRatio);
    // Volver a dar el mismo tamaño al lienzo lo rehace entero: solo si ha cambiado de verdad.
    const tamano = `${w} ${h} ${puntos}`;
    if (tamano !== this.lienzo) {
      this.lienzo = tamano;
      this.renderer.setPixelRatio(puntos);
      this.renderer.setSize(w, h);
    }
    const { width, height } = this.renderer.domElement;
    this.pase?.setResolutionScale(this.escala);
    this.imagen?.ajustar(width, height, this.escala);
    this.camara.aspect = w / h;
    this.camara.updateProjectionMatrix();
  }

  private get escala(): number { return this.ajuste.escala * this.resolucion.escala; }

  /** Ambientes que se ven ahora: cada uno tiene su revelado. */
  gradar(p: Pesos) {
    this.pesos = p;
    this.imagen?.gradar(p);
  }

  /** Coches cercanos que van en el mismo sentido: `centros` en la escena, ya con la carretera doblada. Se ven nítidos aunque todo lo demás corra. */
  enfocar(centros: readonly THREE.Vector3[]) {
    this.camara.updateMatrixWorld();
    for (const [i, n] of (this.imagen?.nitidos ?? []).entries()) {
      const c = centros[i];
      if (!c) { n.value.set(-9, -9, 1, 1); continue; }
      const d = Math.max(this.camara.position.distanceTo(c), 2);
      this.punto.copy(c).project(this.camara);
      if (this.punto.z > 1) { n.value.set(-9, -9, 1, 1); continue; }
      const alto = 1 / (d * Math.tan(THREE.MathUtils.degToRad(this.camara.fov) / 2) * 2);
      n.value.set(this.punto.x / 2 + 0.5, 0.5 - this.punto.y / 2, (1.7 * alto) / this.camara.aspect, 1.1 * alto);
    }
  }

  /** `medir` solo durante la partida, para que los menús no falseen el ritmo. `calculo`: milisegundos de procesador de la imagen anterior. */
  dibujar(dt: number, medir: boolean, velocidad: number, calculo = 0) {
    this.cambiada = medir && this.resolucion.medir(dt, calculo);
    if (this.cambiada) this.ajustar();
    const i = this.imagen;
    if (!i) return;
    // Despacio no hay estela; a partir de unos 100 km/h crece con la velocidad.
    i.avance.value = Math.max(velocidad - 14, 0) * OBTURADOR;
    if (this.ajuste.rayos) {
      this.camara.updateMatrixWorld();
      // El sol está infinitamente lejos: se proyecta su dirección, no una posición.
      this.punto.copy(this.ambiente.direccionSol).multiplyScalar(1000).add(this.camara.position).project(this.camara);
      i.solEnPantalla.value.set(this.punto.x * 0.5 + 0.5, 0.5 - this.punto.y * 0.5);
      const fuera = Math.max(Math.abs(this.punto.x), Math.abs(this.punto.y));
      i.fuerzaRayos.value = this.punto.z < 1 ? Math.min(Math.max(1.5 - fuera, 0) * 2, 1) * this.ambiente.sol.shadow.intensity : 0;
    }
    i.dibujar();
  }

  /** Prepara los materiales antes de empezar, para evitar tirones. */
  async precargar() {
    // Lo oculto o fuera de cámara (llamas, freno, arco) no se prepararía: se muestra solo para esto.
    const antes: [THREE.Object3D, boolean, boolean, number][] = [];
    this.escena.traverse((o) => {
      // Una fila sin copias en este tramo no se dibujaría: se le deja una.
      const copias = o as THREE.InstancedMesh;
      antes.push([o, o.visible, o.frustumCulled, copias.isInstancedMesh ? copias.count : -1]);
      if (copias.isInstancedMesh && !copias.count) copias.count = 1;
      o.visible = true;
      o.frustumCulled = false;
    });
    try {
      await this.pase?.compileAsync(this.renderer);
      // Una imagen con todo a la vista, sombras incluidas: lo que falte se prepara ahora y no en plena carrera.
      this.ambiente.sol.shadow.needsUpdate = true;
      this.imagen?.dibujar();
      await (this.renderer.backend as unknown as { device?: GPUDevice }).device?.queue.onSubmittedWorkDone();
    } finally {
      for (const [o, visible, recorte, copias] of antes) {
        if (copias >= 0) (o as THREE.InstancedMesh).count = copias;
        o.visible = visible;
        o.frustumCulled = recorte;
      }
    }
  }

  /** Parte de la resolución que usa ahora el ajuste automático, en tanto por ciento. */
  get nitidez(): number { return Math.round(this.escala * 100); }

  /** Puntos que se dibujan de verdad, antes de ampliar a la pantalla. */
  get tamano(): string {
    const c = this.renderer.domElement;
    return `${Math.floor(c.width * this.escala)}×${Math.floor(c.height * this.escala)}`;
  }

  /** Nombre de la tarjeta gráfica que usa el navegador, si lo da. */
  get grafica(): string {
    const b = this.renderer.backend as unknown as { isWebGPUBackend?: boolean; device?: { adapterInfo?: Record<string, string> }; gl?: WebGL2RenderingContext };
    if (b.isWebGPUBackend) {
      const i = b.device?.adapterInfo;
      return `${i?.description || [i?.vendor, i?.architecture].filter(Boolean).join(' ') || 'desconocida'} (WebGPU)`;
    }
    const ext = b.gl?.getExtension('WEBGL_debug_renderer_info');
    const nombre = ext ? String(b.gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'desconocida';
    return `${/ANGLE \([^,]*, ([^,(]*)/.exec(nombre)?.[1]?.trim() ?? nombre} (WebGL 2)`;
  }
}
