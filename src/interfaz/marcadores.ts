import type { Partida, Suceso } from '../carrera/partida';
import { CARRERA, COCHE, DUELO } from '../datos/ajustes';
import { limitar } from '../nucleo/util';

export function buscar<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Falta el elemento ${id}`);
  return e as T;
}

/** Crear un formateador es caro y se usan varias veces por imagen: uno para cada número de decimales. */
const formatos: Intl.NumberFormat[] = [];
export const numero = (n: number, decimales = 0) =>
  (formatos[decimales] ??= new Intl.NumberFormat('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })).format(n);

/** Cómo se llama cada puesto. */
export const ordinal = (n: number) => ['Primero', 'Segundo', 'Tercero', 'Cuarto', 'Quinto', 'Sexto'][n - 1] ?? `${n}.º`;

/** Minutos, segundos y centésimas. */
export function crono(s: number) {
  const c = Math.floor(s * 100 + 1e-6);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(c / 6000)}:${dos(Math.floor(c / 100) % 60)},${dos(c % 100)}`;
}

export class Marcadores {
  private readonly raiz = buscar('marcadores');
  private readonly aviso = buscar('aviso');
  private readonly reintentos = buscar('reintentos');
  private readonly medidor = buscar('medidor');
  private readonly velo = buscar('velo');
  private readonly reloj = buscar('tiempo').parentElement!;
  private readonly cuadro = buscar('velocidad').closest<HTMLElement>('.cuadro')!;
  private readonly tabla = buscar('clasificacion');
  private relojTabla = 0;
  private ultimoPuesto = 0;
  private readonly escritos = new Map<string, string>();
  private suma = 0;
  private cuadros = 0;

  mostrar(si: boolean) { this.raiz.hidden = !si; }
  alternarMedidor() { this.medidor.hidden = !this.medidor.hidden; }

  /** Solo toca la página cuando el texto cambia. */
  private escribir(id: string, texto: string) {
    if (this.escritos.get(id) === texto) return;
    this.escritos.set(id, texto);
    buscar(id).textContent = texto;
  }

  actualizar(p: Partida) {
    const c = p.coche;
    if (p.rival) this.carrera(p);
    else this.contraTiempo(p);
    this.escribir('velocidad', numero(Math.abs(c.v) * 3.6));
    this.escribir('marcha', p.estado === 'corriendo' && c.v < -0.5 ? 'R' : p.estado === 'salida' ? 'N' : String(c.motor.marcha));
    buscar('aguja').style.strokeDasharray = `${limitar(Math.abs(c.v) / COCHE.velocidadNitro, 0, 1) * 100} 100`;
    buscar('nitro').style.transform = `scaleX(${c.nitro})`;
    buscar('barra').classList.toggle('lleno', c.nitro > 0.98);
    this.cuadro.classList.toggle('nitrando', c.nitroActivo);
    this.velo.style.opacity = c.nitroActivo ? '1' : '0';
    this.escribir('cuenta', p.estado === 'salida' ? String(Math.max(1, Math.ceil(p.espera))) : '');
  }

  /** Deja los marcadores como pide cada modo. */
  preparar(p: Partida) {
    const duelo = p.rival !== null;
    this.escribir('rotuloDistancia', duelo ? 'Hasta la meta' : 'Distancia');
    this.escribir('rotuloDerecha', duelo ? 'Tiempo' : 'Reintentos');
    this.reintentos.hidden = duelo;
    buscar('crono').hidden = !duelo;
    this.reloj.classList.remove('poco', 'segundo');
    // Con un solo rival basta el marcador del centro.
    this.tabla.hidden = p.rivales.length < 2;
    this.relojTabla = 0;
  }

  private contraTiempo(p: Partida) {
    const { s } = p.coche;
    this.escribir('distancia', numero(Math.max(0, s) / 1000, 2));
    // Se redondea hacia arriba: 0,0 solo aparece cuando de verdad se acaba.
    this.escribir('tiempo', numero(Math.ceil(p.tiempo * 10 - 1e-6) / 10, 1));
    this.reloj.classList.toggle('poco', p.tiempo < 8 && p.estado === 'corriendo');
    const falta = p.siguienteControl - s;
    this.escribir('falta', `Control a ${numero(Math.max(0, Math.ceil(falta / 10) * 10))} m`);
    buscar('avance').style.transform = `scaleX(${limitar(1 - falta / CARRERA.distanciaControl, 0, 1)})`;
    const quedan = `${p.reintentos}`;
    if (this.escritos.get('reintentos') === quedan) return;
    this.escritos.set('reintentos', quedan);
    this.reintentos.replaceChildren(...Array.from({ length: CARRERA.reintentos }, (_, i) => {
      const e = document.createElement('i');
      if (i >= p.reintentos) e.className = 'gastado';
      return e;
    }));
    this.reintentos.setAttribute('aria-label', quedan);
  }

  private carrera(p: Partida) {
    const { s } = p.coche;
    this.escribir('distancia', numero(Math.max(0, DUELO.meta - s) / 1000, 2));
    this.escribir('tiempo', `${p.puesto}.º`);
    this.reloj.classList.toggle('segundo', p.puesto > 1);
    const { margen, siguiente } = p;
    const quien = siguiente?.rival.piloto.nombre;
    const metros = numero(Math.round(Math.abs(siguiente?.metros ?? 0)));
    this.escribir('falta', margen !== null ? `Ya hay ganador: te quedan ${numero(Math.ceil(margen))} s`
      : !siguiente ? '' : Math.abs(siguiente.metros) < 5 ? `A la par con ${quien}` : siguiente.metros > 0 ? `${quien} a ${metros} m` : `Le sacas ${metros} m a ${quien}`);
    buscar('avance').style.transform = `scaleX(${limitar(s / DUELO.meta, 0, 1)})`;
    this.escribir('crono', crono(p.tiempoJugado));
    if (!this.tabla.hidden && Math.abs(p.tiempoJugado - this.relojTabla) >= 0.3 || !this.relojTabla) this.clasificar(p);
  }

  /** Quién va delante de quién, y a cuántos metros. */
  private clasificar(p: Partida) {
    this.relojTabla = p.tiempoJugado || 0.001;
    this.tabla.replaceChildren(...p.clasificacion().map(({ piloto, s, llegada }) => {
      const e = document.createElement('li');
      const nombre = document.createElement('span');
      nombre.textContent = piloto?.nombre ?? 'Tú';
      e.style.setProperty('--marca', piloto?.marca ?? '#ff6a2b');
      const d = Math.round(s - p.coche.s);
      const metros = document.createElement('small');
      metros.textContent = !piloto ? '' : llegada !== null ? 'Meta' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${numero(Math.abs(d))} m`;
      if (!piloto) e.className = 'tu';
      e.append(nombre, metros);
      return e;
    }));
  }

  medir(dt: number, tamano: string) {
    if (this.medidor.hidden) return;
    this.suma += dt;
    this.cuadros++;
    if (this.suma < 0.5) return;
    this.medidor.textContent = `${Math.round(this.cuadros / this.suma)} imágenes/s · ${tamano}`;
    this.suma = this.cuadros = 0;
  }

  anunciar(texto: string, malo = false) {
    this.aviso.textContent = texto;
    this.aviso.className = malo ? 'malo' : '';
    void this.aviso.offsetWidth; // Reinicia la animación.
    this.aviso.classList.add('ver');
  }

  suceso(s: Suceso, p: Partida) {
    switch (s.tipo) {
      case 'adelante': this.anunciar('¡Adelante!'); break;
      case 'control': this.anunciar(`Control ${s.numero}: +${numero(s.tiempo, s.tiempo % 1 ? 1 : 0)} s`); break;
      case 'roce': this.anunciar(s.tiempo ? `${s.contrario ? '¡Por los pelos!' : 'Pasada al límite:'} +${numero(s.tiempo, 1)} s y nitro`
        : s.contrario ? '¡Por los pelos! Más nitro' : 'Pasada al límite: más nitro'); break;
      case 'choque': this.anunciar('Choque', true); break;
      case 'reaparicion': this.anunciar(!p.rival ? 'Vuelves al último control' : p.puesto === 1 ? '¡Sigues primero!' : '¡A por él!', !p.rival); break;
      case 'puesto': {
        // En pleno barullo no se cantan todos los cambios: solo ponerse primero y lo que pasa con calma.
        const calma = p.tiempoJugado - this.ultimoPuesto > 1.5 || p.tiempoJugado < this.ultimoPuesto;
        this.ultimoPuesto = p.tiempoJugado;
        if (s.puesto === 1) this.anunciar('¡Vas primero!');
        else if (calma) this.anunciar(s.puesto < s.antes ? `¡${ordinal(s.puesto)}!` : `Te ha adelantado ${s.quien.nombre}`, s.puesto > s.antes);
        break;
      }
      case 'rivalChoque': if (Math.abs(s.rival.coche.s - p.coche.s) < 250) this.anunciar(`¡${s.rival.piloto.nombre} se ha estrellado!`); break;
      case 'rivalMeta': if (s.puesto === 1) this.anunciar(`${s.rival.piloto.nombre} gana la carrera`, true); break;
      default: break;
    }
  }
}
