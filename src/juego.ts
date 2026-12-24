import * as THREE from 'three/webgpu';
import { Sonido, type SonidoRival } from './audio/sonido';
import { Atardecer } from './ambiente/atardecer';
import { pesos } from './ambiente/zonas';
import { fotosListas } from './nucleo/fotos';
import { Camara } from './camara/camara';
import { Carretera } from './carretera/carretera';
import { Partida } from './carrera/partida';
import { ENTRADA_NULA, type Entrada } from './controles/entrada';
import { juntar, Mandos, type OrdenMando } from './controles/mandos';
import { Teclado, type Accion } from './controles/teclado';
import { CARRERA, PASO_FISICA } from './datos/ajustes';
import { Efectos } from './efectos/particulas';
import { Marcadores } from './interfaz/marcadores';
import { Menu } from './interfaz/menu';
import { PanelMando } from './interfaz/panel-mando';
import { orientacion } from './fisica/mundo';
import { Bucle } from './nucleo/bucle';
import { medirRendimiento } from './nucleo/medicion';
import { guardar, type Guardado } from './nucleo/memoria';
import { Pantalla, type Calidad } from './nucleo/pantalla';
import { limitar, mezclar } from './nucleo/util';
import { materialSombra, VistaTrafico } from './trafico/modelos';
import { actualizarTrazado, seguirCarretera } from './trazado/doblar';
import { COSTA } from './trazado/trazado';
import { COCHES, ModeloCoche, type Modelos } from './vehiculo/modelo-coche';
import type { Coche } from './vehiculo/coche';
import { Oponente } from './rivales/modelo-rival';

type Modo = 'inicio' | 'jugando' | 'pausa' | 'fin';

/** Une la partida con lo que se ve y con el teclado. */
export class Juego {
  partida: Partida;
  modo: Modo = 'inicio';
  /** Permite que las pruebas en el navegador conduzcan por el jugador. */
  conductor: ((p: Partida) => Entrada) | null = null;
  readonly pantalla: Pantalla;
  readonly camara = new Camara();
  private readonly escena = new THREE.Scene();
  private readonly sonido = new Sonido();
  private readonly teclado = new Teclado((a) => this.accion(a));
  private readonly mandos: Mandos;
  private readonly panelMando: PanelMando;
  private readonly marcadores = new Marcadores();
  private readonly menu: Menu;
  private readonly bucle = new Bucle(PASO_FISICA);
  private readonly carretera: Carretera;
  private readonly coche: ModeloCoche;
  private readonly oponente: Oponente;
  private readonly ambiente: Atardecer;
  private readonly sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 6.6).rotateX(-Math.PI / 2), materialSombra());
  private readonly trafico: VistaTrafico;
  private readonly efectos = new Efectos();
  private entrada: Entrada = ENTRADA_NULA;
  private anterior = 0;
  private reloj = 0;
  private listo = false;
  private cambioCalidad: Promise<void> = Promise.resolve();
  private cambiosPendientes = 0;
  private esperaFin = 0;
  private recordInicial = 0;
  private marcha = 1;
  private cuenta = 0;
  private silencio = false;
  private readonly giro = new THREE.Quaternion();
  private readonly giroPrevio = new THREE.Quaternion();

  constructor(contenedor: HTMLElement, coches: Modelos, trafico: THREE.Group, private readonly datos: Guardado) {
    this.partida = new Partida(Date.now(), datos.modo, datos.nivel, COSTA);
    this.carretera = new Carretera(trafico);
    this.trafico = new VistaTrafico(trafico);
    this.coche = new ModeloCoche(coches.jugador, COCHES.jugador);
    this.oponente = new Oponente(coches.rival);
    this.ambiente = new Atardecer(this.escena);
    this.sombra.position.y = 0.02;
    const enCarretera = [this.coche.grupo, this.coche.haz, this.sombra, this.trafico.grupo, this.oponente.grupo, this.efectos.grupo];
    for (const o of enCarretera) seguirCarretera(o);
    // El coche tapa buena parte de la carretera: va el primero.
    this.coche.grupo.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !m.transparent) o.renderOrder = -9;
    });
    this.escena.add(this.carretera.grupo, this.carretera.mar, ...enCarretera);
    this.camara.efectos = this.datos.efectos;
    this.sonido.volumen = this.datos.volumen;
    this.sonido.motor = this.datos.motor;
    this.pantalla = new Pantalla(contenedor, this.escena, this.camara.camara, this.ambiente);
    this.menu = new Menu({
      jugar: () => { if (!this.listo) return; if (this.modo === 'pausa') this.continuar(); else this.empezar(); },
      reiniciar: () => { if (this.listo) this.empezar(); },
      calidad: (c) => { this.datos.calidad = c; guardar(this.datos); void this.cambiarCalidad(c); },
      efectos: (si) => { this.datos.efectos = si; this.camara.efectos = si; guardar(this.datos); },
      volumen: (v) => {
        this.datos.volumen = v;
        this.silencio = false;
        this.sonido.volumen = v;
        guardar(this.datos);
      },
      modo: (m) => { this.datos.modo = m; guardar(this.datos); },
      nivel: (n) => { this.datos.nivel = n; guardar(this.datos); },
      motor: (m) => { this.datos.motor = this.sonido.motor = m; guardar(this.datos); this.sonido.probarMotor(); },
      oir: () => this.sonido.probarMotor(),
    }, this.datos);
    this.mandos = new Mandos(this.datos.mandos, (o) => this.ordenMando(o), () => this.pausar());
    this.panelMando = new PanelMando(this.mandos, this.datos.mandos, () => guardar(this.datos));
    // Si se ha empezado con el mando, el navegador puede exigir una tecla o un clic para dar sonido.
    for (const t of ['keydown', 'pointerdown']) window.addEventListener(t, () => { if (this.modo === 'jugando') this.sonido.activar(); });
    window.addEventListener('blur', () => this.pausar());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pausar(); });
  }

  async iniciar() {
    await Promise.all([this.pantalla.iniciar(this.datos.calidad), fotosListas()]);
    this.aplicarCalidad(this.datos.calidad);
    this.camara.colocar(this.partida.coche.x);
    this.pintar(0, 1);
    await this.pantalla.precargar();
    this.listo = true;
    this.menu.inicio(this.pantalla.grafica);
    await this.pantalla.renderer.setAnimationLoop((t: number) => this.cuadro(t));
  }

  /** Prueba de rendimiento: ver `medicion.ts`. */
  async medir(avisar: (texto: string) => void): Promise<string> {
    await this.pantalla.renderer.setAnimationLoop(null);
    const p = this.partida = new Partida(1, 'carrera', 'normal', COSTA);
    while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, PASO_FISICA);
    return medirRendimiento({
      pantalla: this.pantalla,
      situar: (s) => {
        if (Math.abs(p.coche.s - s) > 20) p.trafico.reiniciar(s - 60);
        p.coche.colocar(s, 1.8, 50);
        this.camara.colocar(1.8);
        this.pintar(0, 1);
      },
      calidad: async (c) => { this.aplicarCalidad(c); await this.pantalla.precargar(); },
      sombras: (si) => { this.ambiente.sol.castShadow = si; },
    }, avisar);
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
    this.partida.liberar();
    this.partida = new Partida((Math.random() * 2 ** 32) >>> 0, this.datos.modo, this.datos.nivel, COSTA);
    this.marcadores.preparar(this.partida);
    this.marcha = 1;
    this.cuenta = 0;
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
    this.sonido.conRival = this.partida.rival !== null;
    this.sonido.activar();
    this.sonido.reanudar();
    this.marcadores.mostrar(true);
  }

  private pausar() {
    if (this.modo !== 'jugando' || this.partida.estado === 'fin') return;
    this.modo = 'pausa';
    this.sonido.pausar();
    this.teclado.jugando = false;
    this.teclado.centrar();
    this.guardarRecord();
    this.menu.pausa();
  }

  private accion(a: Accion) {
    // Con la ventana del mando abierta, Escape solo la cierra.
    if (!this.listo || this.panelMando.abierto) return;
    if (a === 'aceptar') {
      if (!this.menu.preparado) return;
      if (this.modo === 'pausa') this.continuar();
      else if (this.modo !== 'jugando') this.empezar();
    } else if (a === 'pausa') {
      if (this.modo === 'pausa') this.continuar(); else this.pausar();
    } else if (a === 'silencio') {
      this.silencio = !this.silencio;
      this.sonido.volumen = this.silencio ? 0 : this.datos.volumen;
      if (this.modo === 'jugando') this.marcadores.anunciar(this.silencio ? 'Sin sonido' : 'Con sonido');
    } else if (a === 'medidor') {
      this.marcadores.alternarMedidor();
    } else if (this.modo === 'jugando') {
      if (a === 'camara') { this.camara.cambiar(); this.marcadores.anunciar(`Cámara: ${this.camara.nombre.toLowerCase()}`); }
      if (a === 'recolocar') this.partida.recolocar();
    }
  }

  private ordenMando(o: OrdenMando) {
    if (this.panelMando.abierto) return;
    if (this.modo === 'jugando') {
      if (o === 'camara' || o === 'recolocar' || o === 'pausa') this.accion(o);
    } else if (o === 'pausa') {
      this.accion('aceptar');
    } else if (this.listo && o === 'aceptar') {
      if (this.menu.preparado) this.menu.aceptar();
    } else if (o === 'arriba' || o === 'abajo' || o === 'izquierda' || o === 'derecha') {
      this.menu.navegar(o);
    }
  }

  private cuadro(ahora: number) {
    const dt = this.anterior ? (ahora - this.anterior) / 1000 : 0;
    this.anterior = ahora;
    let alfa = 1;
    let dtVista = 0;
    this.mandos.sondear(dt);
    this.panelMando.actualizar(Math.min(dt, 0.1));
    if (this.modo === 'jugando') {
      dtVista = Math.min(dt, 0.1);
      const mando = this.mandos.leer();
      alfa = this.bucle.avanzar(dt, (paso) => {
        this.entrada = this.conductor ? this.conductor(this.partida) : juntar(this.teclado.leer(paso), mando);
        this.partida.avanzar(this.entrada, paso);
      });
      this.atenderSucesos();
      this.sonar(dtVista);
      this.marcadores.actualizar(this.partida);
      if (this.partida.estado === 'fin' && (this.esperaFin += dtVista) > 1.6) this.acabar();
    }
    this.pintar(dtVista, alfa);
    this.marcadores.medir(dt, `${this.pantalla.tamano} · nitidez ${this.pantalla.nitidez} %`);
    const v = this.modo === 'jugando' && this.datos.efectos ? this.partida.coche.v : 0;
    this.pantalla.dibujar(dt, this.modo === 'jugando', v);
  }

  private atenderSucesos() {
    const c = this.partida.coche;
    for (const s of this.partida.recogerSucesos()) {
      this.marcadores.suceso(s, this.partida);
      if (s.tipo === 'toque' || s.tipo === 'valla') {
        this.camara.sacudir(Math.min(0.25 + s.fuerza * 0.04, 0.8));
        // La cámara tarda en enterarse del golpe: se va hacia el lado del que viene.
        this.camara.empujar(s.lado * Math.min(1 + s.fuerza * 0.25, 5), s.tipo === 'toque' ? -s.fuerza * 0.12 : 0);
        this.mandos.vibrar(0.25 + s.fuerza * 0.04, 160);
        this.sonido.golpe(s.tipo, s.fuerza, s.lado);
        this.efectos.saltarChispas(c.x, c.s, s.lado, s.fuerza * 2);
      } else if (s.tipo === 'choque') {
        this.mandos.vibrar(1, 600);
        this.camara.sacudir(1.4);
        this.camara.empujar(s.lado * 2, -7);
        this.sonido.golpe('choque', s.fuerza, s.lado);
        this.efectos.saltarChispas(c.x, c.s + 2, 0, 40);
        this.efectos.explosionHumo(c.x, c.s + 1.5);
      } else if (s.tipo === 'reaparicion') {
        this.camara.colocar(c.x);
        this.efectos.reiniciar(c.s);
      } else if (s.tipo === 'roce') {
        this.sonido.pasada(s.lado, s.contrario);
      } else if (s.tipo === 'control' || s.tipo === 'adelante') {
        this.sonido.aviso(s.tipo);
      } else if (s.tipo === 'rivalChoque') {
        const r = this.partida.rival!.coche;
        if (Math.abs(r.s - c.s) < 220) this.efectos.explosionHumo(r.x, r.s + 1.5);
        if (Math.abs(r.s - c.s) < 60) this.sonido.golpe('toque', 25, Math.sign(r.x - c.x));
      } else if (s.tipo === 'fin') {
        const gana = s.motivo === 'meta' && this.partida.puesto === 1;
        this.sonido.aviso(gana ? 'victoria' : 'fin');
        this.marcadores.anunciar({ tiempo: '¡Tiempo!', reintentos: 'Sin reintentos', meta: gana ? '¡Has ganado!' : 'Segundo', perdida: 'Carrera perdida' }[s.motivo], !gana);
      }
    }
  }

  private guardarRecord() {
    if (this.partida.modo !== 'tiempo' || this.partida.distancia <= this.datos.record) return;
    this.datos.record = this.partida.distancia;
    guardar(this.datos);
  }

  private acabar() {
    this.modo = 'fin';
    this.sonido.pausar();
    this.teclado.jugando = false;
    this.teclado.centrar();
    this.guardarRecord();
    const p = this.partida;
    let nuevo = p.modo === 'tiempo' && p.distancia > this.recordInicial;
    if (p.motivo === 'meta' && p.puesto === 1 && (!this.datos.mejorTiempo || p.tiempoJugado < this.datos.mejorTiempo)) {
      nuevo = true;
      this.datos.mejorTiempo = p.tiempoJugado;
      guardar(this.datos);
    }
    this.marcadores.mostrar(false);
    this.menu.fin(p, nuevo);
  }

  private pintar(dt: number, alfa: number) {
    const p = this.partida;
    const c = p.coche;
    this.reloj += dt;
    const [a, b] = [c.posePrevia, c.pose];
    const s = mezclar(a.s, b.s, alfa);
    const x = mezclar(a.x, b.x, alfa);
    const y = mezclar(a.y, b.y, alfa);
    const q = this.giroPrevio.set(a.qx, a.qy, a.qz, a.qw).slerp(this.giro.set(b.qx, b.qy, b.qz, b.qw), alfa);
    const chocando = p.estado === 'choque';
    const avanceChoque = chocando ? Math.max(0.001, 1 - p.espera / CARRERA.duracionChoque) : 0;
    const e = p.estado === 'corriendo' ? this.entrada : ENTRADA_NULA;

    actualizarTrazado(p.trazado, s);
    this.ambiente.ambientar(pesos(s));
    this.ambiente.orientar(p.trazado.rumbo(s));
    this.carretera.actualizar(s, p.arco, p.modo === 'carrera', this.reloj, p.trazado);
    this.trafico.actualizar(p.trafico, s, alfa);
    this.oponente.actualizar(p.rival, s, alfa, dt, this.reloj, p.estado === 'salida');
    const angulo = orientacion(b);
    const g = this.coche.grupo;
    g.position.set(x, y, 0);
    g.quaternion.copy(q);
    // Parpadeo mientras el coche es inmune.
    const oculto = this.camara.sinCoche && !chocando;
    this.sombra.visible = !oculto;
    this.coche.haz.visible = !oculto && !chocando;
    this.coche.haz.position.x = x;
    this.coche.haz.rotation.y = -angulo;
    g.visible = !oculto && !(p.inmunidad > 0 && Math.sin(p.inmunidad * 28) > 0.45);
    this.sombra.position.x = x;
    this.sombra.rotation.y = -angulo;
    this.coche.actualizar({
      v: c.v, giro: e.giro, derrape: c.derrape, hundimiento: c.hundimiento, bloqueadas: e.frenoMano, rpm: c.motor.rpm,
      freno: e.freno > 0 || e.frenoMano, nitro: c.nitroActivo, dt, tiempo: this.reloj,
    });
    const lento = chocando ? CARRERA.camaraLenta : 1;
    this.efectos.actualizar({ x, s, v: c.v, angulo, camara: this.camara.giro, deslizamiento: c.deslizamiento, enTierra: c.enTierra, dt: dt * lento });
    this.camara.actualizar({
      x, y, vx: c.vx, v: c.v, rumbo: c.rumbo, derrape: c.derrape, aceleracion: c.aceleracion, giro: e.giro, nitro: c.nitroActivo, choque: avanceChoque, dt, tiempo: this.reloj,
      cabeceo: Math.asin(limitar(2 * (q.w * q.x - q.y * q.z), -1, 1)), balanceo: Math.asin(limitar(2 * (q.x * q.y + q.w * q.z), -1, 1)),
    });
  }

  private oirRival(r: Coche, c: Coche): SonidoRival {
    const ds = r.s - c.s;
    return { rpm: r.motor.rpm, carga: r.motor.carga, ds, dx: r.x - c.x, acercamiento: -Math.sign(ds) * (r.v - c.v) * Math.min(Math.abs(ds) / 6, 1) };
  }

  private sonar(dt: number) {
    const p = this.partida;
    const c = p.coche;
    const { marcha, rpm, carga } = c.motor;
    if (marcha !== this.marcha) {
      if (p.estado === 'corriendo') this.sonido.cambioMarcha(marcha > this.marcha);
      this.marcha = marcha;
    }
    const cuenta = p.estado === 'salida' ? Math.ceil(p.espera) : 0;
    if (cuenta > 0 && cuenta !== this.cuenta) this.sonido.aviso('cuenta');
    this.cuenta = cuenta;
    this.sonido.actualizar({
      dt, rpm, carga, v: c.v, nitro: c.nitroActivo, deslizamiento: c.enTierra ? 0 : c.deslizamiento, enTierra: c.enTierra,
      rozando: c.rozando * limitar(Math.abs(c.v) / 12, 0, 1), camaraDentro: this.camara.dentro, tunel: p.trazado.cubierto(c.s), lento: p.estado === 'choque',
      ...(p.rival ? { rival: this.oirRival(p.rival.coche, c) } : {}),
    });
  }
}
