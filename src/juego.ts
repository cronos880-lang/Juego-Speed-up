import * as THREE from 'three/webgpu';
import { Sonido, VOCES, type SonidoRival } from './audio/sonido';
import { Atardecer } from './ambiente/atardecer';
import { prepararCieloReflejado } from './ambiente/cielo-reflejado';
import { pesos } from './ambiente/zonas';
import { fotosListas } from './nucleo/fotos';
import { Camara } from './camara/camara';
import { Carretera } from './carretera/carretera';
import { Partida } from './carrera/partida';
import { ENTRADA_NULA, type Entrada } from './controles/entrada';
import { juntar, Mandos, type OrdenMando } from './controles/mandos';
import { Teclado, type Accion } from './controles/teclado';
import { CARRERA, CARRETERA, PASO_FISICA } from './datos/ajustes';
import { Efectos } from './efectos/particulas';
import { Marcadores, ordinal } from './interfaz/marcadores';
import { Menu } from './interfaz/menu';
import { PanelMando } from './interfaz/panel-mando';
import { orientacion } from './fisica/mundo';
import { Bucle } from './nucleo/bucle';
import { medirRendimiento } from './nucleo/medicion';
import { guardar, type Guardado } from './nucleo/memoria';
import { marcarProcesador, velocidadProcesador } from './nucleo/procesador';
import { Tirones } from './nucleo/tirones';
import { Pantalla, type Calidad } from './nucleo/pantalla';
import { limitar, mezclar } from './nucleo/util';
import { materialSombra, VistaTrafico } from './trafico/modelos';
import { actualizarTrazado, doblarPunto, seguirCarretera } from './trazado/doblar';
import { NOMBRE_RUTA, VIA } from './trazado/rutas';
import type { NombreCoche } from './vehiculo/coches';
import { ModeloCoche, type Modelos } from './vehiculo/modelo-coche';
import type { Coche } from './vehiculo/coche';
import { Oponente } from './rivales/modelo-rival';
import { PILOTOS } from './rivales/pilotos';
import type { Rival } from './rivales/rival';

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
  private readonly tirones = new Tirones(velocidadProcesador);
  /** Milisegundos de procesador de la imagen anterior; negativo si no se estaba jugando. */
  private calculo = -1;
  /** De ellos, los que se van en preparar el dibujo. */
  private dibujo = 0;
  private fisica = 0;
  private readonly bucle = new Bucle(PASO_FISICA);
  private readonly carretera: Carretera;
  private coche!: ModeloCoche;
  private readonly oponentes: readonly Oponente[];
  /** Rivales a los que se oye: los más cercanos, cada uno con su motor. */
  private readonly oidos: Rival[] = [];
  private readonly ambiente: Atardecer;
  private readonly sombra = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 6.6).rotateX(-Math.PI / 2), materialSombra());
  private readonly trafico: VistaTrafico;
  private readonly efectos = new Efectos();
  private entrada: Entrada = ENTRADA_NULA;
  private anterior = 0;
  private reloj = 0;
  private listo = false;
  private cambios: Promise<void> = Promise.resolve();
  private cambiosPendientes = 0;
  /** Los coches ya usados: se reaprovechan al volver a elegirlos. */
  private readonly garaje = new Map<NombreCoche, ModeloCoche>();
  private esperaFin = 0;
  private recordInicial = 0;
  private marcha = 1;
  private cuenta = 0;
  private silencio = false;
  private readonly giro = new THREE.Quaternion();
  private readonly giroPrevio = new THREE.Quaternion();

  constructor(contenedor: HTMLElement, private readonly modelos: Modelos, trafico: THREE.Group, private readonly datos: Guardado) {
    this.partida = this.nuevaPartida(Date.now());
    this.carretera = new Carretera(trafico);
    this.trafico = new VistaTrafico(trafico);
    this.oponentes = PILOTOS.map((p) => new Oponente(modelos, p));
    this.ambiente = new Atardecer(this.escena);
    this.sombra.position.y = 0.02;
    const enCarretera = [this.sombra, this.trafico.grupo, ...this.oponentes.map((o) => o.grupo), this.efectos.grupo];
    for (const o of enCarretera) seguirCarretera(o);
    this.escena.add(this.carretera.grupo, ...enCarretera);
    if (this.carretera.mar) this.escena.add(this.carretera.mar);
    this.ponerCoche(datos.coche);
    this.camara.efectos = this.datos.efectos;
    this.sonido.volumen = this.datos.volumen;
    this.sonido.motor = this.datos.motor;
    this.pantalla = new Pantalla(contenedor, this.escena, this.camara.camara, this.ambiente);
    this.menu = new Menu({
      jugar: () => { if (!this.listo) return; if (this.modo === 'pausa') this.continuar(); else this.empezar(); },
      reiniciar: () => { if (this.listo) this.empezar(); },
      calidad: (c) => { this.datos.calidad = c; guardar(this.datos); void this.preparar(() => { this.aplicarCalidad(c); return true; }); },
      coche: (c) => { this.datos.coche = c; guardar(this.datos); void this.preparar(() => this.datos.coche === c && this.ponerCoche(c), 200); },
      rivales: (n) => { this.datos.rivales = n; guardar(this.datos); },
      efectos: (si) => { this.datos.efectos = si; this.camara.efectos = si; guardar(this.datos); },
      fresco: (si) => { this.datos.fresco = si; guardar(this.datos); },
      volumen: (v) => {
        this.datos.volumen = v;
        this.silencio = false;
        this.sonido.volumen = v;
        guardar(this.datos);
      },
      ruta: (r) => {
        this.datos.ruta = r;
        const u = new URL(location.href);
        if (guardar(this.datos)) u.searchParams.delete('ruta'); else u.searchParams.set('ruta', r);
        history.replaceState(null, '', u);
        location.reload();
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
    prepararCieloReflejado();
    this.aplicarCalidad(this.datos.calidad);
    this.camara.colocar(this.partida.coche.x);
    this.pintar(0, 1);
    await this.pantalla.precargar();
    this.estrenar();
    marcarProcesador();
    this.listo = true;
    this.menu.inicio(this.pantalla.grafica);
    await this.pantalla.renderer.setAnimationLoop((t: number) => this.cuadro(t));
  }

  /** Las mejores marcas en esta ruta. */
  private get marca() { return this.datos.marcas[NOMBRE_RUTA]; }

  /** La física y los pilotos tardan mucho más la primera vez: se estrenan en una carrera que nadie ve, y no en la salida. */
  private estrenar() {
    const p = new Partida(1, 'carrera', 'normal', VIA, 5);
    for (let i = 0; i < 720; i++) p.avanzar({ ...ENTRADA_NULA, gas: 1 }, PASO_FISICA);
    p.liberar();
  }

  private nuevaPartida(semilla: number) {
    const { modo, nivel, rivales } = this.datos;
    return new Partida(semilla, modo, nivel, VIA, rivales);
  }

  /** Cambia el coche del jugador. Falso si ya lo llevaba. */
  private ponerCoche(nombre: NombreCoche): boolean {
    const nuevo = this.garaje.get(nombre) ?? this.crearCoche(nombre);
    const viejo = this.coche as ModeloCoche | undefined;
    if (nuevo === viejo) return false;
    if (viejo) this.escena.remove(viejo.grupo, viejo.haz);
    this.coche = nuevo;
    this.escena.add(nuevo.grupo, nuevo.haz);
    return true;
  }

  private crearCoche(nombre: NombreCoche): ModeloCoche {
    const coche = new ModeloCoche(this.modelos, nombre);
    this.garaje.set(nombre, coche);
    // Tapa buena parte de la carretera: se dibuja el primero.
    coche.grupo.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !m.transparent) o.renderOrder = -9;
    });
    for (const o of [coche.grupo, coche.haz]) seguirCarretera(o);
    return coche;
  }

  /** Prueba de rendimiento: ver `medicion.ts`. */
  async medir(avisar: (texto: string) => void): Promise<string> {
    await this.pantalla.renderer.setAnimationLoop(null);
    const p = this.partida = new Partida(1, 'carrera', 'normal', VIA, 5);
    while (p.estado === 'salida') p.avanzar(ENTRADA_NULA, PASO_FISICA);
    return medirRendimiento({
      pantalla: this.pantalla,
      situar: (s) => {
        if (Math.abs(p.coche.s - s) > 20) p.trafico.reiniciar(s - 60);
        const [interior, exterior] = CARRETERA.carrilesPropios;
        p.coche.colocar(s, interior, 50);
        // El peor caso: todos cerca y con todo su detalle.
        for (const [i, r] of p.rivales.entries()) r.coche.colocar(s + 8 + i * 7, i % 2 ? interior : exterior, 50);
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

  /**
   * Cambia algo que se dibuja y prepara antes todo lo que usa, para que no haya tirones al conducir.
   * `cambio` devuelve falso si no hacía falta; `espera` son los milisegundos que se dejan para seguir eligiendo.
   */
  private preparar(cambio: () => boolean, espera = 0): Promise<void> {
    this.listo = false;
    this.cambiosPendientes++;
    this.menu.preparando(true);
    this.cambios = this.cambios.then(async () => {
      try {
        if (espera) await new Promise((seguir) => setTimeout(seguir, espera));
        // Precargar enseña un momento objetos ocultos: no se debe dibujar entretanto.
        await this.pantalla.renderer.setAnimationLoop(null);
        if (cambio()) await this.pantalla.precargar();
      } catch (error) {
        console.warn('No se pudo preparar por adelantado', error);
      } finally {
        await this.pantalla.renderer.setAnimationLoop((t: number) => this.cuadro(t));
        if (--this.cambiosPendientes === 0) {
          this.listo = true;
          this.menu.preparando(false);
        }
      }
    });
    return this.cambios;
  }

  private empezar() {
    this.tirones.reiniciar();
    this.partida.liberar();
    this.partida = this.nuevaPartida((Math.random() * 2 ** 32) >>> 0);
    this.oidos.length = 0;
    this.marcadores.preparar(this.partida);
    this.marcha = 1;
    this.cuenta = 0;
    this.camara.colocar(this.partida.coche.x);
    this.efectos.reiniciar(0);
    this.esperaFin = 0;
    this.recordInicial = this.marca.record;
    this.continuar();
  }

  private continuar() {
    this.modo = 'jugando';
    this.calculo = -1;
    this.bucle.reiniciar();
    this.teclado.centrar();
    this.teclado.jugando = true;
    this.menu.ocultar();
    this.sonido.rivales = this.partida.rivales.length;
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
    this.menu.tirones(this.tirones.resumen);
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
    // En los menús no hace falta ir a 60: el ordenador descansa y no llega caliente a la carrera.
    const { fresco } = this.datos;
    if ((fresco || this.modo !== 'jugando') && ahora - this.anterior < 30) return;
    const empieza = performance.now();
    const dt = this.anterior ? (ahora - this.anterior) / 1000 : 0;
    this.anterior = ahora;
    let alfa = 1;
    let dtVista = 0;
    if (this.modo === 'jugando' && this.calculo >= 0) this.tirones.apuntar(this.partida.coche.s, dt * 1000, this.calculo, this.fisica, this.dibujo, this.pantalla.cambiada);
    this.mandos.sondear(dt);
    this.panelMando.actualizar(Math.min(dt, 0.1));
    if (this.modo === 'jugando') {
      dtVista = Math.min(dt, 0.1);
      const mando = this.mandos.leer();
      const simula = performance.now();
      alfa = this.bucle.avanzar(dt, (paso) => {
        this.entrada = this.conductor ? this.conductor(this.partida) : juntar(this.teclado.leer(paso), mando);
        this.partida.avanzar(this.entrada, paso);
      });
      this.fisica = performance.now() - simula;
      this.atenderSucesos();
      this.sonar(dtVista);
      this.marcadores.actualizar(this.partida);
      if (this.partida.estado === 'fin' && (this.esperaFin += dtVista) > 1.6) this.acabar();
    }
    this.pintar(dtVista, alfa);
    this.marcadores.medir(dt, `${this.pantalla.tamano} · nitidez ${this.pantalla.nitidez} %`);
    const v = this.modo === 'jugando' && this.datos.efectos ? this.partida.coche.v : 0;
    const dibuja = performance.now();
    // A 30, cada imagen tiene el doble de tiempo.
    const parte = fresco ? 0.5 : 1;
    this.pantalla.dibujar(dt * parte, this.modo === 'jugando', v, Math.max(this.calculo, 0) * parte);
    this.dibujo = performance.now() - dibuja;
    this.calculo = this.modo === 'jugando' ? performance.now() - empieza : -1;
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
        const r = s.rival.coche;
        if (Math.abs(r.s - c.s) < 220) this.efectos.explosionHumo(r.x, r.s + 1.5);
        if (Math.abs(r.s - c.s) < 60) this.sonido.golpe('toque', 25, Math.sign(r.x - c.x));
      } else if (s.tipo === 'fin') {
        const gana = s.motivo === 'meta' && this.partida.puesto === 1;
        this.sonido.aviso(gana ? 'victoria' : 'fin');
        this.marcadores.anunciar({ tiempo: '¡Tiempo!', reintentos: 'Sin reintentos', meta: gana ? '¡Has ganado!' : ordinal(this.partida.puesto), perdida: 'Carrera perdida' }[s.motivo], !gana);
      }
    }
  }

  private guardarRecord() {
    if (this.partida.modo !== 'tiempo' || this.partida.distancia <= this.marca.record) return;
    this.marca.record = this.partida.distancia;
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
    if (p.motivo === 'meta' && p.puesto === 1 && (!this.marca.mejorTiempo || p.tiempoJugado < this.marca.mejorTiempo)) {
      nuevo = true;
      this.marca.mejorTiempo = p.tiempoJugado;
      guardar(this.datos);
    }
    this.marcadores.mostrar(false);
    this.menu.fin(p, nuevo);
    this.menu.tirones(this.tirones.resumen);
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
    const ambientes = pesos(s);
    this.ambiente.ambientar(ambientes);
    this.pantalla.gradar(ambientes);
    this.ambiente.orientar(p.trazado.rumbo(s));
    this.carretera.actualizar(s, p.arco, p.modo === 'carrera', this.reloj, p.trazado);
    this.trafico.actualizar(p.trafico, s, alfa);
    const objetivo = p.siguiente?.rival;
    for (const [i, o] of this.oponentes.entries()) {
      const r = p.rivales[i];
      o.actualizar(r, s, alfa, dt, this.reloj, p.estado === 'salida', r !== undefined && r === objetivo);
    }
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
    this.pantalla.enfocar(p.rivales.map((r) => r.coche).filter((r) => Math.abs(r.s - s) < 45 && r.v > c.v * 0.6)
      .sort((r, o) => Math.abs(r.s - s) - Math.abs(o.s - s)).slice(0, 3)
      .map((r) => doblarPunto(new THREE.Vector3(mezclar(r.posePrevia.x, r.pose.x, alfa), 0.65, s - mezclar(r.posePrevia.s, r.pose.s, alfa)))));
  }

  /** Cada voz sigue a un rival y solo cambia si otro está claramente más cerca. */
  private oirCercanos(rivales: readonly Rival[], c: Coche): SonidoRival[] {
    const lejos = (r: Rival) => Math.abs(r.coche.s - c.s);
    const orden = [...rivales].sort((a, b) => lejos(a) - lejos(b)).slice(0, VOCES);
    for (const r of orden) {
      if (this.oidos.includes(r)) continue;
      if (this.oidos.length < orden.length) { this.oidos.push(r); continue; }
      const peor = this.oidos.reduce((m, o, i) => (lejos(o) > lejos(this.oidos[m]!) ? i : m), 0);
      if (lejos(this.oidos[peor]!) > lejos(r) + 8) this.oidos[peor] = r;
    }
    return this.oidos.map((r) => this.oirRival(r.coche, c));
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
      rivales: this.oirCercanos(p.rivales, c),
    });
  }
}
