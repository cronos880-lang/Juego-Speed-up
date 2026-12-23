import { MOTORES, type NombreMotor } from '../audio/grabaciones';
import type { Modo, Partida } from '../carrera/partida';
import { NIVELES, type NombreNivel } from '../datos/ajustes';
import type { Guardado } from '../nucleo/memoria';
import type { Calidad } from '../nucleo/pantalla';
import { buscar, crono, numero } from './marcadores';

export interface OrdenesMenu {
  jugar(): void;
  reiniciar(): void;
  calidad(c: Calidad): void;
  efectos(si: boolean): void;
  volumen(v: number): void;
  modo(m: Modo): void;
  nivel(n: NombreNivel): void;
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
    const nivel = buscar<HTMLSelectElement>('nivel');
    nivel.replaceChildren(...Object.entries(NIVELES).map(([valor, n]) => new Option(n.nombre, valor)));
    nivel.value = opciones.nivel;
    nivel.onchange = () => ordenes.nivel(nivel.value as NombreNivel);
    const motor = buscar<HTMLSelectElement>('motor');
    motor.replaceChildren(...Object.entries(MOTORES).map(([valor, nombre]) => new Option(nombre, valor)));
    motor.value = opciones.motor;
    motor.onchange = () => ordenes.motor(motor.value as NombreMotor);
    buscar('oir').onclick = () => ordenes.oir();
    const efectos = buscar<HTMLInputElement>('efectos');
    efectos.checked = opciones.efectos;
    efectos.onchange = () => ordenes.efectos(efectos.checked);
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
    const lista = [...this.raiz.querySelectorAll<HTMLElement>('button:enabled, input, select')]
      .filter((e) => e.offsetParent && !(e instanceof HTMLInputElement && e.type === 'radio' && !e.checked));
    const foco = document.activeElement as HTMLElement;
    const paso = o === 'abajo' || o === 'derecha' ? 1 : -1;
    if (o === 'izquierda' || o === 'derecha') {
      if (foco instanceof HTMLSelectElement) {
        foco.selectedIndex = Math.min(Math.max(foco.selectedIndex + paso, 0), foco.length - 1);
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

  /** La dificultad solo cuenta en carrera y se elige antes de empezar. */
  private mostrarNivel() {
    buscar('grupoNivel').hidden = buscar('modos').hidden || this.opciones.modo !== 'carrera';
  }

  /** Texto y mejor marca del modo elegido. Solo en la portada: al acabar se ve el resultado. */
  private explicar() {
    if (!this.portada) return;
    const { modo, record, mejorTiempo } = this.opciones;
    const nitro = 'Arriesgar carga el nitro: pasar rozando, derrapar, ir a rebufo o en sentido contrario.';
    this.texto.textContent = (modo === 'carrera'
      ? 'Llega a la meta antes que tu rival. '
      : 'Esquiva el tráfico y pasa los controles antes de que se acabe el tiempo. ') + nitro;
    this.resultado.hidden = true;
    if (modo === 'carrera' && mejorTiempo > 0) this.filas([['Tu mejor victoria', crono(mejorTiempo)]]);
    if (modo === 'tiempo' && record > 0) this.filas([['Tu récord', `${numero(record / 1000, 2)} km`]]);
  }

  inicio(grafica: string) {
    this.titulo.innerHTML = 'Speed<em>-up</em>';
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
    const { record, mejorTiempo } = this.opciones;
    this.titulo.textContent = p.modo === 'carrera' ? (gana ? '¡Has ganado!' : 'Segundo') : nuevo ? '¡Récord!' : 'Fin';
    this.abrir('Jugar otra vez', {
      tiempo: 'Se acabó el tiempo.', reintentos: 'Has gastado todos los reintentos.',
      meta: gana ? (nuevo ? 'Y además es tu mejor tiempo.' : 'Has cruzado la meta antes que tu rival.') : 'Tu rival ha llegado antes. Guarda el nitro para el final y aprovecha el rebufo.',
      perdida: 'Tu rival ganó y se ha cerrado la carrera.',
    }[p.motivo!], false);
    buscar('teclas').hidden = true;
    this.botonJugar.disabled = true;
    this.espera = window.setTimeout(() => {
      this.botonJugar.disabled = false;
      this.botonJugar.focus();
    }, 700);
    if (p.rival) {
      this.filas([
        ...(p.motivo === 'meta' ? [['Tu tiempo', crono(p.tiempoJugado)] as [string, string]] : []),
        ...(!gana && p.motivo === 'meta' ? [['El rival llegó antes por', `${numero(p.final.retraso, 2)} s`] as [string, string]] : []),
        ...(gana ? [['Ventaja en la meta', `${numero(p.final.ventaja)} m`] as [string, string]] : []),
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
