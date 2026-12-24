import * as THREE from 'three/webgpu';
import { Fn, If, float, length, luminance, max, pass, screenUV, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { Atardecer } from '../ambiente/atardecer';
import { ResolucionDinamica } from './resolucion';

export type Calidad = 'baja' | 'media' | 'alta';
const ALTURA: Record<Calidad, number> = { baja: 720, media: 1080, alta: 1440 };

/** Dibuja la escena: tamaño, calidad y efectos de imagen. */
export class Pantalla {
  readonly renderer: THREE.WebGPURenderer;
  private readonly resolucion = new ResolucionDinamica();
  private readonly efectos: Record<'media' | 'alta', THREE.RenderPipeline>;
  /** Desenfoque hacia los bordes al ganar velocidad. */
  private readonly desenfoque = uniform(0);
  private readonly solEnPantalla = uniform(new THREE.Vector2(0.5, 0.5));
  private readonly fuerzaRayos = uniform(0);
  private readonly punto = new THREE.Vector3();
  private readonly pase: ReturnType<typeof pass>;
  private calidad: Calidad = 'baja';

  constructor(
    contenedor: HTMLElement, private readonly escena: THREE.Scene,
    private readonly camara: THREE.PerspectiveCamera, private readonly ambiente: Atardecer,
  ) {
    this.renderer = new THREE.WebGPURenderer({
      // Lienzo opaco: los bordes de las hojas no deben dejar ver el fondo de la página.
      antialias: true, alpha: false, powerPreference: 'high-performance', forceWebGL: new URLSearchParams(location.search).has('webgl'),
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    contenedor.appendChild(this.renderer.domElement);
    this.pase = pass(escena, camara);
    this.efectos = { media: this.crearEfectos(false), alta: this.crearEfectos(true) };
    window.addEventListener('resize', () => this.ajustar());
  }

  /** Resplandor, desenfoque de velocidad, viñeta y, en Alta, rayos de sol. */
  private crearEfectos(alta: boolean): THREE.RenderPipeline {
    const imagen = this.pase.getTextureNode('output');
    const muestras = alta ? 10 : 6;
    const resplandor = bloom(imagen, alta ? 0.38 : 0.32, 0.5, 0.95);
    const composicion = Fn(() => {
      const centro = vec2(0.5, 0.46);
      const haciaCentro = centro.sub(screenUV);
      // El centro, donde se mira para conducir, queda siempre nítido.
      const borde = smoothstep(0.16, 0.62, length(haciaCentro.mul(vec2(1, 0.8))));
      const paso = haciaCentro.mul(this.desenfoque).mul(borde).div(muestras);
      let suma: THREE.Node<'vec3'> = vec3(imagen.sample(screenUV).rgb);
      for (let i = 1; i < muestras; i++) suma = suma.add(imagen.sample(screenUV.add(paso.mul(i))).rgb);
      let color: THREE.Node<'vec3'> = suma.div(muestras).add(resplandor.rgb);
      if (alta) {
        // Rayos: la luz que dejan pasar palmeras, farolas y coches entre cada punto y el sol.
        const n = 14;
        const haciaSol = vec2(this.solEnPantalla).sub(screenUV);
        const salto = haciaSol.mul(0.85 / n);
        const luz = float(0).toVar();
        // Con el sol fuera de la vista no se calcula nada.
        If(this.fuerzaRayos.greaterThan(0.01), () => {
          for (let i = 1; i <= n; i++) {
            const m = luminance(imagen.sample(screenUV.add(salto.mul(i))).level(float(0)).rgb);
            luz.addAssign(smoothstep(0.75, 1.15, m).mul(1 - i / (n + 6)));
          }
        });
        const cerca = max(float(1).sub(length(haciaSol).mul(1.25)), 0);
        color = color.add(vec3(1, 0.62, 0.32).mul(luz.div(n)).mul(cerca).mul(this.fuerzaRayos).mul(0.55));
      }
      const vineta = float(1).sub(smoothstep(0.42, 0.95, length(screenUV.sub(0.5))).mul(0.42));
      return vec4(color.mul(vineta), 1);
    });
    const tuberia = new THREE.RenderPipeline(this.renderer);
    tuberia.outputNode = composicion();
    return tuberia;
  }

  async iniciar(calidad: Calidad) {
    await this.renderer.init();
    this.cambiarCalidad(calidad);
  }

  cambiarCalidad(calidad: Calidad) {
    this.calidad = calidad;
    this.ambiente.sol.castShadow = calidad !== 'baja';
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
  dibujar(dt: number, medir: boolean, velocidad: number) {
    if (medir && this.resolucion.medir(dt)) this.ajustar();
    if (this.calidad === 'baja') {
      this.renderer.render(this.escena, this.camara);
      return;
    }
    this.desenfoque.value = Math.min(Math.max((velocidad - 38) / 50, 0), 1) * 0.055;
    this.camara.updateMatrixWorld();
    // El sol está infinitamente lejos: se proyecta su dirección, no una posición.
    this.punto.copy(this.ambiente.direccionSol).multiplyScalar(1000).add(this.camara.position).project(this.camara);
    this.solEnPantalla.value.set(this.punto.x * 0.5 + 0.5, 0.5 - this.punto.y * 0.5);
    const fuera = Math.max(Math.abs(this.punto.x), Math.abs(this.punto.y));
    this.fuerzaRayos.value = this.punto.z < 1 ? Math.min(Math.max(1.5 - fuera, 0) * 2, 1) * this.ambiente.sol.shadow.intensity : 0;
    this.efectos[this.calidad].render();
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
      if (this.calidad !== 'baja') await this.pase.compileAsync(this.renderer);
      // Una imagen con todo a la vista, sombras incluidas: lo que falte se prepara ahora y no en plena carrera.
      this.ambiente.sol.shadow.needsUpdate = true;
      if (this.calidad === 'baja') this.renderer.render(this.escena, this.camara); else this.efectos[this.calidad].render();
      await (this.renderer.backend as unknown as { device?: GPUDevice }).device?.queue.onSubmittedWorkDone();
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
