import * as THREE from 'three/webgpu';
import { Atardecer } from './ambiente/atardecer';
import { Camara } from './camara/camara';
import { Carretera } from './carretera/carretera';
import { Partida } from './carrera/partida';
import { ENTRADA_NULA, type Entrada } from './controles/entrada';
import { Teclado, type Accion } from './controles/teclado';
import { CARRERA, PASO_FISICA } from './datos/ajustes';
import { Efectos } from './efectos/particulas';
import { Marcadores } from './interfaz/marcadores';
import { Menu } from './interfaz/menu';
import { Bucle } from './nucleo/bucle';
import { cargar, guardar } from './nucleo/memoria';
import { Pantalla, type Calidad } from './nucleo/pantalla';
import { mezclar } from './nucleo/util';
import { materialSombra, VistaTrafico } from './trafico/modelos';
import { ModeloCoche } from './vehiculo/modelo-coche';

type Modo = 'inicio' | 'jugando' | 'pausa' | 'fin';

/** Une la partida con lo que se ve y con el teclado. */
export class Juego {
  partida = new Partida(Date.now());
  modo: Modo = 'inicio';
  /** Permite que las pruebas en el navegador conduzcan por el jugador. */
  conductor: ((p: Partida) => Entrada) | null = null;
  readonly pantalla: Pantalla;
  readonly camara = new Camara();
  private readonly escena = new THREE.Scene();
  private readonly datos = cargar();
  private readonly teclado = new Teclado((a) => this.accion(a));
  private readonly marcadores = new Marcadores();
  private readonly menu: Menu;
  private readonly bucle = new Bucle(PASO_FISICA);
  private readonly carretera = new Carretera();
  private readonly coche = new ModeloCoche();
  private readonly sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 6.6).rotateX(-Math.PI / 2), materialSombra());
  private readonly trafico = new VistaTrafico();
  private readonly efectos = new Efectos();
  private entrada: Entrada = ENTRADA_NULA;
  private anterior = 0;
  private reloj = 0;
  private listo = false;
  private cambioCalidad: Promise<void> = Promise.resolve();
  private cambiosPendientes = 0;
  private esperaFin = 0;
  private recordInicial = 0;

  constructor(contenedor: HTMLElement) {
    const ambiente = new Atardecer(this.escena);
    this.sombra.position.y = 0.02;
    this.escena.add(this.carretera.grupo, this.coche.grupo, this.sombra, this.trafico.grupo, this.efectos.grupo);
    this.camara.efectos = this.datos.efectos;
    this.pantalla = new Pantalla(contenedor, this.escena, this.camara.camara, ambiente.sol);
    this.menu = new Menu({
      jugar: () => { if (!this.listo) return; if (this.modo === 'pausa') this.continuar(); else this.empezar(); },
      reiniciar: () => { if (this.listo) this.empezar(); },
      calidad: (c) => { this.datos.calidad = c; guardar(this.datos); void this.cambiarCalidad(c); },
      efectos: (si) => { this.datos.efectos = si; this.camara.efectos = si; guardar(this.datos); },
    }, this.datos);
    window.addEventListener('blur', () => this.pausar());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pausar(); });
  }

  async iniciar() {
    await this.pantalla.iniciar(this.datos.calidad);
    this.aplicarCalidad(this.datos.calidad);
    this.camara.colocar(this.partida.coche.x);
    this.pintar(0, 1);
    await this.pantalla.precargar();
    this.listo = true;
    this.menu.inicio(this.datos.record, this.pantalla.grafica);
    await this.pantalla.renderer.setAnimationLoop((t: number) => this.cuadro(t));
  }

  private aplicarCalidad(c: Calidad) {
    this.pantalla.cambiarCalidad(c);
    this.carretera.cambiarCalidad(c);
  }

  /** Cambia la calidad y prepara antes todo lo que usa, para que no haya tirones al conducir. */
  private cambiarCalidad(c: Calidad): Promise<void> {
    this.listo = false;
    this.cambiosPendientes++;
    this.menu.preparando(true);
    this.cambioCalidad = this.cambioCalidad.then(async () => {
      try {
        // Precargar enseña un momento objetos ocultos: no se debe dibujar entretanto.
        await this.pantalla.renderer.setAnimationLoop(null);
        this.aplicarCalidad(c);
        await this.pantalla.precargar();
      } catch (error) {
        console.warn('No se pudo preparar la calidad por adelantado', error);
      } finally {
        await this.pantalla.renderer.setAnimationLoop((t: number) => this.cuadro(t));
        if (--this.cambiosPendientes === 0) {
          this.listo = true;
          this.menu.preparando(false);
        }
      }
    });
    return this.cambioCalidad;
  }

  private empezar() {
    this.partida = new Partida((Math.random() * 2 ** 32) >>> 0);
    this.camara.colocar(this.partida.coche.x);
    this.efectos.reiniciar(0);
    this.esperaFin = 0;
    this.recordInicial = this.datos.record;
    this.continuar();
  }

  private continuar() {
    this.modo = 'jugando';
    this.bucle.reiniciar();
    this.teclado.centrar();
    this.teclado.jugando = true;
    this.menu.ocultar();
    this.marcadores.mostrar(true);
  }

  private pausar() {
    if (this.modo !== 'jugando' || this.partida.estado === 'fin') return;
    this.modo = 'pausa';
    this.teclado.jugando = false;
    this.teclado.centrar();
    this.guardarRecord();
    this.menu.pausa();
  }

  private accion(a: Accion) {
    if (!this.listo) return;
    if (a === 'aceptar') {
      if (!this.menu.preparado) return;
      if (this.modo === 'pausa') this.continuar();
      else if (this.modo !== 'jugando') this.empezar();
    } else if (a === 'pausa') {
      if (this.modo === 'pausa') this.continuar(); else this.pausar();
    } else if (a === 'medidor') {
      this.marcadores.alternarMedidor();
    } else if (this.modo === 'jugando') {
      if (a === 'camara') { this.camara.cambiar(); this.marcadores.anunciar(`Cámara: ${this.camara.nombre.toLowerCase()}`); }
      if (a === 'recolocar') this.partida.recolocar();
    }
  }

  private cuadro(ahora: number) {
    const dt = this.anterior ? (ahora - this.anterior) / 1000 : 0;
    this.anterior = ahora;
    let alfa = 1;
    let dtVista = 0;
    if (this.modo === 'jugando') {
      dtVista = Math.min(dt, 0.1);
      alfa = this.bucle.avanzar(dt, (paso) => {
        this.entrada = this.conductor ? this.conductor(this.partida) : this.teclado.leer(paso);
        this.partida.avanzar(this.entrada, paso);
      });
      this.atenderSucesos();
      this.marcadores.actualizar(this.partida);
      if (this.partida.estado === 'fin' && (this.esperaFin += dtVista) > 1.6) this.acabar();
    }
    this.pintar(dtVista, alfa);
    this.marcadores.medir(dt, this.pantalla.tamano);
    const v = this.modo === 'jugando' && this.datos.efectos ? this.partida.coche.v : 0;
    this.pantalla.dibujar(dt, this.modo === 'jugando', v);
  }

  private atenderSucesos() {
    const c = this.partida.coche;
    for (const s of this.partida.recogerSucesos()) {
      this.marcadores.suceso(s);
      if (s.tipo === 'toque' || s.tipo === 'valla') {
        this.camara.sacudir(Math.min(0.25 + s.fuerza * 0.04, 0.8));
        this.efectos.saltarChispas(c.x, c.s, s.lado, s.fuerza * 2);
      } else if (s.tipo === 'choque') {
        this.camara.sacudir(1.4);
        this.efectos.saltarChispas(c.x, c.s + 2, 0, 40);
        this.efectos.explosionHumo(c.x, c.s + 1.5);
      } else if (s.tipo === 'reaparicion') {
        this.camara.colocar(c.x);
        this.efectos.reiniciar(c.s);
      } else if (s.tipo === 'fin') {
        this.marcadores.anunciar(s.motivo === 'tiempo' ? '¡Tiempo!' : 'Sin reintentos', true);
      }
    }
  }

  private guardarRecord() {
    if (this.partida.distancia <= this.datos.record) return;
    this.datos.record = this.partida.distancia;
    guardar(this.datos);
  }

  private acabar() {
    this.modo = 'fin';
    this.teclado.jugando = false;
    this.teclado.centrar();
    this.guardarRecord();
    const nuevo = this.partida.distancia > this.recordInicial;
    this.marcadores.mostrar(false);
    this.menu.fin(this.partida, this.datos.record, nuevo);
  }

  private pintar(dt: number, alfa: number) {
    const p = this.partida;
    const c = p.coche;
    this.reloj += dt;
    const s = mezclar(c.sPrevia, c.s, alfa);
    const x = mezclar(c.xPrevia, c.x, alfa);
    const chocando = p.estado === 'choque';
    const avanceChoque = chocando ? 1 - p.espera / CARRERA.duracionChoque : 0;
    const e = p.estado === 'corriendo' ? this.entrada : ENTRADA_NULA;

    this.carretera.actualizar(s, p.siguienteControl, this.reloj);
    this.trafico.actualizar(p.trafico, s, alfa);
    // En un choque el coche gira como una peonza y da un salto corto.
    const suave = 1 - (1 - avanceChoque) ** 2.2;
    const angulo = c.rumbo + c.derrape + p.ladoChoque * suave * 5.2;
    const g = this.coche.grupo;
    g.position.set(x, chocando ? Math.max(0, Math.sin(avanceChoque * 5) * 0.55) : 0, 0);
    g.rotation.set(0, -angulo, chocando ? Math.sin(avanceChoque * 5) * 0.16 * p.ladoChoque : 0);
    // Parpadeo mientras el coche es inmune.
    const oculto = this.camara.sinCoche && !chocando;
    this.sombra.visible = !oculto;
    this.coche.haz.visible = !chocando;
    g.visible = !oculto && !(p.inmunidad > 0 && Math.sin(p.inmunidad * 28) > 0.45);
    this.sombra.position.x = x;
    this.sombra.rotation.y = -angulo;
    this.coche.actualizar({ v: c.v, giro: e.giro, derrape: c.derrape, freno: e.freno > 0 || e.frenoMano, nitro: c.nitroActivo, dt, tiempo: this.reloj });
    this.efectos.actualizar({ x, s, v: c.v, angulo, derrapando: c.derrapando || (chocando && avanceChoque < 0.7), enTierra: c.enTierra, dt });
    this.camara.actualizar({ x, vx: c.vx, v: c.v, rumbo: c.rumbo, giro: e.giro, nitro: c.nitroActivo, choque: avanceChoque, dt, tiempo: this.reloj });
  }
}
