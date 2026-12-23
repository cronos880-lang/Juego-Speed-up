import type { Partida } from '../carrera/partida';
import type { Calidad } from '../nucleo/pantalla';
import { buscar, numero } from './marcadores';

export interface OrdenesMenu {
  jugar(): void;
  reiniciar(): void;
  calidad(c: Calidad): void;
  efectos(si: boolean): void;
  volumen(v: number): void;
}

export class Menu {
  private readonly raiz = buscar('menu');
  private readonly titulo = buscar('titulo');
  private readonly texto = buscar('texto');
  private readonly resultado = buscar('resultado');
  private readonly botonJugar = buscar<HTMLButtonElement>('jugar');
  private readonly botonReiniciar = buscar<HTMLButtonElement>('reiniciar');

  private espera = 0;

  constructor(ordenes: OrdenesMenu, opciones: { calidad: Calidad; efectos: boolean; volumen: number }) {
    this.botonJugar.onclick = () => ordenes.jugar();
    this.botonReiniciar.onclick = () => ordenes.reiniciar();
    const calidad = buscar<HTMLSelectElement>('calidad');
    calidad.value = opciones.calidad;
    calidad.onchange = () => ordenes.calidad(calidad.value as Calidad);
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

  ocultar() {
    clearTimeout(this.espera);
    this.raiz.hidden = true;
    // Sin esto, Espacio volvería a pulsar el botón que tenía el foco.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private abrir(boton: string, texto: string, reiniciar: boolean) {
    this.raiz.hidden = false;
    this.texto.textContent = texto;
    this.botonJugar.textContent = boton;
    this.botonJugar.disabled = false;
    this.botonReiniciar.hidden = !reiniciar;
    this.resultado.hidden = true;
    buscar('teclas').hidden = false;
    this.botonJugar.focus();
  }

  inicio(record: number, grafica: string) {
    this.titulo.innerHTML = 'Speed<em>-up</em>';
    this.abrir('Jugar', 'Esquiva el tráfico y pasa los controles antes de que se acabe el tiempo. Pasar rozando otros coches, derrapar e ir en sentido contrario carga el nitro.', false);
    if (record > 0) this.filas([['Tu récord', `${numero(record / 1000, 2)} km`]]);
    buscar('grafica').textContent = `Gráfica en uso: ${grafica}`;
  }

  pausa() {
    this.titulo.textContent = 'Pausa';
    this.abrir('Continuar', 'La partida te espera.', true);
  }

  fin(p: Partida, record: number, nuevo: boolean) {
    this.titulo.textContent = nuevo ? '¡Récord!' : 'Fin';
    this.abrir('Jugar otra vez', p.motivo === 'tiempo' ? 'Se acabó el tiempo.' : 'Has gastado todos los reintentos.', false);
    buscar('teclas').hidden = true;
    this.botonJugar.disabled = true;
    this.espera = window.setTimeout(() => {
      this.botonJugar.disabled = false;
      this.botonJugar.focus();
    }, 700);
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
