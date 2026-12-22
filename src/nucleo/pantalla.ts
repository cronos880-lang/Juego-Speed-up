import * as THREE from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ResolucionDinamica } from './resolucion';

export type Calidad = 'baja' | 'media';
const ALTURA: Record<Calidad, number> = { baja: 720, media: 900 };

/** Dibuja la escena: tamaño, calidad y efectos de imagen. */
export class Pantalla {
  readonly renderer: THREE.WebGPURenderer;
  private readonly resolucion = new ResolucionDinamica();
  private readonly efectos: THREE.RenderPipeline;
  private readonly pase: ReturnType<typeof pass>;
  private calidad: Calidad = 'baja';

  constructor(
    contenedor: HTMLElement, private readonly escena: THREE.Scene,
    private readonly camara: THREE.PerspectiveCamera, private readonly sol: THREE.DirectionalLight,
  ) {
    this.renderer = new THREE.WebGPURenderer({
      antialias: true, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl'),
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    contenedor.appendChild(this.renderer.domElement);
    this.efectos = new THREE.RenderPipeline(this.renderer);
    this.pase = pass(escena, camara);
    const imagen = this.pase.getTextureNode('output');
    this.efectos.outputNode = imagen.add(bloom(imagen, 0.32, 0.45, 0.95));
    window.addEventListener('resize', () => this.ajustar());
  }

  async iniciar(calidad: Calidad) {
    await this.renderer.init();
    this.cambiarCalidad(calidad);
  }

  cambiarCalidad(calidad: Calidad) {
    this.calidad = calidad;
    this.sol.castShadow = calidad === 'media';
    this.resolucion.reiniciar();
    this.ajustar();
  }

  private ajustar() {
    const { innerWidth: w, innerHeight: h } = window;
    if (!w || !h) return;
    // Nunca se dibujan más puntos de los que tiene la pantalla.
    const puntos = Math.min(ALTURA[this.calidad] / h, devicePixelRatio) * this.resolucion.escala;
    this.renderer.setPixelRatio(puntos);
    this.renderer.setSize(w, h);
    this.camara.aspect = w / h;
    this.camara.updateProjectionMatrix();
  }

  /** `medir` solo durante la partida, para que los menús no falseen el ritmo. */
  dibujar(dt: number, medir: boolean) {
    if (medir && this.resolucion.medir(dt)) this.ajustar();
    if (this.calidad === 'media') this.efectos.render();
    else this.renderer.render(this.escena, this.camara);
  }

  /** Prepara los materiales antes de empezar, para evitar tirones. */
  async precargar() {
    // Lo oculto o fuera de cámara (llamas, freno, arco) no se prepararía: se muestra solo para esto.
    const antes: [THREE.Object3D, boolean, boolean][] = [];
    this.escena.traverse((o) => {
      antes.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    try {
      await this.renderer.compileAsync(this.escena, this.camara);
      if (this.calidad === 'media') await this.pase.compileAsync(this.renderer);
    } finally {
      for (const [o, visible, recorte] of antes) {
        o.visible = visible;
        o.frustumCulled = recorte;
      }
    }
  }

  get tamano(): string {
    const c = this.renderer.domElement;
    return `${c.width}×${c.height}`;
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
