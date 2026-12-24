import { MOTORES, type NombreMotor } from '../audio/grabaciones';
import type { Modo, Partida } from '../carrera/partida';
import { DUELO, NIVELES, type NombreNivel } from '../datos/ajustes';
import type { Guardado } from '../nucleo/memoria';
import type { Calidad } from '../nucleo/pantalla';
import { RIVALES } from '../nucleo/memoria';
import { NOMBRE_RUTA, type NombreRuta, RUTA, RUTAS } from '../trazado/rutas';
import { COCHES, type NombreCoche } from '../vehiculo/coches';
import { buscar, crono, numero, ordinal } from './marcadores';

export interface OrdenesMenu {
  jugar(): void;
  reiniciar(): void;
  calidad(c: Calidad): void;
  efectos(si: boolean): void;
  fresco(si: boolean): void;
  volumen(v: number): void;
  /** Vuelve a cargar la página con la otra ruta. */
  ruta(r: NombreRuta): void;
  modo(m: Modo): void;
  nivel(n: NombreNivel): void;
  coche(c: NombreCoche): void;
  rivales(n: number): void;
  motor(m: NombreMotor): void;
  oir(): void;
}

export class Menu {
  private readonly raiz = buscar('menu');
  private readonly titulo = buscar('titulo');
  private readonly texto = buscar('texto');
  private readonly resultado = buscar('resultado');
  private readonly botonJugar = buscar<HTMLButtonElement>('jugar');
  private readonly botonReiniciar = buscar<HTMLButtonElement>('reiniciar');

  private espera = 0;
  private portada = false;

  constructor(ordenes: OrdenesMenu, private readonly opciones: Guardado) {
    this.botonJugar.onclick = () => ordenes.jugar();
    this.botonReiniciar.onclick = () => ordenes.reiniciar();
    const calidad = buscar<HTMLSelectElement>('calidad');
    calidad.value = opciones.calidad;
    calidad.onchange = () => ordenes.calidad(calidad.value as Calidad);
    for (const r of document.querySelectorAll<HTMLInputElement>('#modos input')) {
      r.checked = r.value === opciones.modo;
      r.onchange = () => { ordenes.modo(r.value as Modo); this.explicar(); this.mostrarNivel(); };
    }
    // Con el modo recién elegido, Intro también empieza.
    buscar('modos').onkeydown = (e) => { if (e.key === 'Enter' && !e.repeat) this.botonJugar.click(); };
    const ruta = buscar<HTMLSelectElement>('ruta');
    ruta.replaceChildren(...Object.entries(RUTAS).map(([valor, r]) => new Option(r.nombre, valor)));
    ruta.value = NOMBRE_RUTA;
    ruta.onchange = () => { ruta.disabled = true; this.preparando(true); this.texto.textContent = 'Cargando…'; ordenes.ruta(ruta.value as NombreRuta); };
    buscar('paisaje').textContent = RUTA.paisaje;
    const nivel = buscar<HTMLSelectElement>('nivel');
    nivel.replaceChildren(...Object.entries(NIVELES).map(([valor, n]) => new Option(n.nombre, valor)));
    nivel.value = opciones.nivel;
    nivel.onchange = () => ordenes.nivel(nivel.value as NombreNivel);
    const rivales = buscar<HTMLSelectElement>('rivales');
    rivales.replaceChildren(...RIVALES.map((n) => new Option(String(n))));
    rivales.value = String(opciones.rivales);
    rivales.onchange = () => { ordenes.rivales(Number(rivales.value)); this.explicar(); this.explicarCarrera(); };
    this.explicarCarrera();
    const coche = buscar<HTMLSelectElement>('coche');
    coche.replaceChildren(...Object.entries(COCHES).map(([valor, c]) => new Option(c.nombre, valor)));
    coche.value = opciones.coche;
    coche.onchange = () => ordenes.coche(coche.value as NombreCoche);
    // Hasta que todo esté cargado no se puede preparar otra cosa.
    calidad.disabled = coche.disabled = ruta.disabled = true;
    const motor = buscar<HTMLSelectElement>('motor');
    motor.replaceChildren(...Object.entries(MOTORES).map(([valor, nombre]) => new Option(nombre, valor)));
    motor.value = opciones.motor;
    motor.onchange = () => ordenes.motor(motor.value as NombreMotor);
    buscar('oir').onclick = () => ordenes.oir();
    const efectos = buscar<HTMLInputElement>('efectos');
    efectos.checked = opciones.efectos;
    efectos.onchange = () => ordenes.efectos(efectos.checked);
    const fresco = buscar<HTMLInputElement>('fresco');
    fresco.checked = opciones.fresco;
    fresco.onchange = () => ordenes.fresco(fresco.checked);
    const volumen = buscar<HTMLInputElement>('volumen');
    volumen.value = String(Math.round(opciones.volumen * 100));
    volumen.oninput = () => ordenes.volumen(Number(volumen.value) / 100);
  }

  /** Falso durante un instante al acabar, para no saltarse el resultado sin querer. */
  get preparado() { return !this.botonJugar.disabled; }

  /** Bloquea los botones mientras se prepara otra calidad gráfica. */
  preparando(si: boolean) {
    this.botonJugar.disabled = this.botonReiniciar.disabled = si;
  }

  /** Moverse por el menú con la cruceta del mando. */
  navegar(o: 'arriba' | 'abajo' | 'izquierda' | 'derecha') {
    const lista = [...this.raiz.querySelectorAll<HTMLElement>('button:enabled, input, select:enabled')]
      .filter((e) => e.offsetParent && !(e instanceof HTMLInputElement && e.type === 'radio' && !e.checked));
    const foco = document.activeElement as HTMLElement;
    const paso = o === 'abajo' || o === 'derecha' ? 1 : -1;
    if (o === 'izquierda' || o === 'derecha') {
      if (foco instanceof HTMLSelectElement) {
        const nuevo = Math.min(Math.max(foco.selectedIndex + paso, 0), foco.length - 1);
        if (nuevo === foco.selectedIndex) return;
        foco.selectedIndex = nuevo;
        foco.dispatchEvent(new Event('change'));
        return;
      }
      if (foco instanceof HTMLInputElement && foco.type === 'range') {
        foco.valueAsNumber += paso * 5;
        foco.dispatchEvent(new Event('input'));
        return;
      }
      if (foco instanceof HTMLInputElement && foco.type === 'radio') {
        const otro = document.querySelector<HTMLInputElement>('#modos input:not(:checked)');
        otro?.click();
        otro?.focus();
        return;
      }
    }
    const i = lista.indexOf(foco);
    lista[(i < 0 ? 0 : i + paso + lista.length) % lista.length]?.focus();
  }

  /** El botón de aceptar del mando: pulsa lo que esté elegido o, si no es un botón, empieza. */
  aceptar() {
    const foco = document.activeElement;
    if (foco instanceof HTMLButtonElement || (foco instanceof HTMLInputElement && foco.type === 'checkbox')) foco.click();
    else this.botonJugar.click();
  }

  ocultar() {
    clearTimeout(this.espera);
    this.raiz.hidden = true;
    // Sin esto, Espacio volvería a pulsar el botón que tenía el foco.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /** Parones de la última carrera, para saber dónde mirar si algo va mal. */
  tirones(resumen: string) { buscar('tirones').textContent = resumen; }

  private abrir(boton: string, texto: string, reiniciar: boolean) {
    this.raiz.hidden = false;
    this.portada = false;
    this.texto.textContent = texto;
    this.botonJugar.textContent = boton;
    this.botonJugar.disabled = false;
    this.botonReiniciar.hidden = !reiniciar;
    this.resultado.hidden = true;
    // En pausa no se cambia de modo a media partida.
    buscar('modos').hidden = reiniciar;
    this.mostrarNivel();
    buscar('teclas').hidden = false;
    this.botonJugar.focus();
  }

  private explicarCarrera() {
    const n = this.opciones.rivales;
    buscar('contra').textContent = `6 km contra ${n === 1 ? 'un rival' : `${n} rivales`}`;
  }

  /** La dificultad solo cuenta en carrera y se elige antes de empezar. */
  private mostrarNivel() {
    // El coche tampoco se cambia a media partida.
    buscar('grupoRuta').hidden = buscar('grupoCoche').hidden = buscar('modos').hidden;
    buscar('grupoNivel').hidden = buscar('modos').hidden || this.opciones.modo !== 'carrera';
  }

  /** Texto y mejor marca del modo elegido. Solo en la portada: al acabar se ve el resultado. */
  private explicar() {
    if (!this.portada) return;
    const { modo } = this.opciones;
    const { record, mejorTiempo } = this.opciones.marcas[NOMBRE_RUTA];
    const nitro = 'Arriesgar carga el nitro: pasar rozando, derrapar, ir a rebufo o en sentido contrario.';
    this.texto.textContent = (modo === 'carrera'
      ? `Llega a la meta antes que ${this.opciones.rivales === 1 ? 'tu rival' : 'los demás'}. `
      : 'Esquiva el tráfico y pasa los controles antes de que se acabe el tiempo. ') + nitro;
    this.resultado.hidden = true;
    if (modo === 'carrera' && mejorTiempo > 0) this.filas([['Tu mejor victoria', crono(mejorTiempo)]]);
    if (modo === 'tiempo' && record > 0) this.filas([['Tu récord', `${numero(record / 1000, 2)} km`]]);
  }

  inicio(grafica: string) {
    this.titulo.innerHTML = 'Speed<em>-up</em>';
    for (const id of ['calidad', 'coche', 'ruta']) buscar<HTMLSelectElement>(id).disabled = false;
    this.abrir('Jugar', '', false);
    this.portada = true;
    this.explicar();
    buscar('grafica').textContent = `Gráfica en uso: ${grafica}`;
  }

  pausa() {
    this.titulo.textContent = 'Pausa';
    this.abrir('Continuar', 'La partida te espera.', true);
  }

  fin(p: Partida, nuevo: boolean) {
    const gana = p.motivo === 'meta' && p.puesto === 1;
    const { record, mejorTiempo } = this.opciones.marcas[NOMBRE_RUTA];
    this.titulo.textContent = p.modo === 'carrera' ? (gana ? '¡Has ganado!' : ordinal(p.puesto)) : nuevo ? '¡Récord!' : 'Fin';
    this.abrir('Jugar otra vez', {
      tiempo: 'Se acabó el tiempo.', reintentos: 'Has gastado todos los reintentos.',
      meta: gana ? (nuevo ? 'Y además es tu mejor tiempo.' : 'Has cruzado la meta antes que nadie.') : 'Guarda el nitro para el final y aprovecha el rebufo.',
      perdida: 'Otro ganó hace rato y se ha cerrado la carrera.',
    }[p.motivo!], false);
    buscar('teclas').hidden = true;
    this.botonJugar.disabled = true;
    this.espera = window.setTimeout(() => {
      this.botonJugar.disabled = false;
      this.botonJugar.focus();
    }, 700);
    if (p.rival) {
      const primera = p.clasificacion()[0]!.llegada;
      this.filas([
        ...(p.rivales.length > 1 ? p.clasificacion().map(({ piloto, s, llegada }, i): [string, string] => [
          `${i + 1}.º ${piloto?.nombre ?? 'Tú'}`,
          llegada !== null ? (i && primera !== null ? `+${numero(llegada - primera, 2)} s` : crono(llegada)) : `a ${numero(Math.max(0, DUELO.meta - s))} m de la meta`,
        ]) : p.motivo === 'meta' ? [['Tu tiempo', crono(p.tiempoJugado)] as [string, string]] : []),
        ...(p.rivales.length === 1 && !gana && p.motivo === 'meta' ? [['El rival llegó antes por', `${numero(p.final.retraso, 2)} s`] as [string, string]] : []),
        ...(gana && p.rivales.length === 1 ? [['Ventaja en la meta', `${numero(p.final.ventaja)} m`] as [string, string]] : []),
        ...(mejorTiempo > 0 ? [['Mejor victoria', crono(mejorTiempo)] as [string, string]] : []),
        ['Velocidad punta', `${numero(p.velocidadPunta * 3.6)} km/h`], ['Pasadas al límite', numero(p.roces)],
      ]);
      return;
    }
    this.filas([
      ['Distancia', `${numero(p.distancia / 1000, 2)} km`], ['Récord', `${numero(record / 1000, 2)} km`],
      ['Velocidad punta', `${numero(p.velocidadPunta * 3.6)} km/h`], ['Pasadas al límite', numero(p.roces)], ['Controles', numero(p.controles)],
    ]);
  }

  private filas(datos: [string, string][]) {
    this.resultado.hidden = false;
    this.resultado.replaceChildren(...datos.flatMap(([a, b]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = a;
      dd.textContent = b;
      return [dt, dd];
    }));
  }
}
