import type { Partida, Suceso } from '../carrera/partida';
import { CARRERA, COCHE } from '../datos/ajustes';
import { limitar } from '../nucleo/util';

export function buscar<T extends HTMLElement = HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`Falta el elemento ${id}`);
  return e as T;
}

export const numero = (n: number, decimales = 0) =>
  n.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

export class Marcadores {
  private readonly raiz = buscar('marcadores');
  private readonly aviso = buscar('aviso');
  private readonly reintentos = buscar('reintentos');
  private readonly medidor = buscar('medidor');
  private readonly velo = buscar('velo');
  private readonly reloj = buscar('tiempo').parentElement!;
  private readonly cuadro = buscar('velocidad').closest<HTMLElement>('.cuadro')!;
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
    this.escribir('distancia', numero(Math.max(0, c.s) / 1000, 2));
    // Se redondea hacia arriba: 0,0 solo aparece cuando de verdad se acaba.
    this.escribir('tiempo', numero(Math.ceil(p.tiempo * 10 - 1e-6) / 10, 1));
    this.reloj.classList.toggle('poco', p.tiempo < 8 && p.estado === 'corriendo');
    const falta = p.siguienteControl - c.s;
    this.escribir('falta', `Control a ${numero(Math.max(0, Math.ceil(falta / 10) * 10))} m`);
    buscar('avance').style.transform = `scaleX(${limitar(1 - falta / CARRERA.distanciaControl, 0, 1)})`;
    this.escribir('velocidad', numero(Math.abs(c.v) * 3.6));
    this.escribir('marcha', p.estado === 'corriendo' && c.v < -0.5 ? 'R' : p.estado === 'salida' ? 'N' : String(c.motor.marcha));
    buscar('aguja').style.strokeDasharray = `${limitar(Math.abs(c.v) / COCHE.velocidadNitro, 0, 1) * 100} 100`;
    buscar('nitro').style.transform = `scaleX(${c.nitro})`;
    buscar('barra').classList.toggle('lleno', c.nitro > 0.98);
    this.cuadro.classList.toggle('nitrando', c.nitroActivo);
    this.velo.style.opacity = c.nitroActivo ? '1' : '0';
    const quedan = `${p.reintentos}`;
    if (this.escritos.get('reintentos') !== quedan) {
      this.escritos.set('reintentos', quedan);
      this.reintentos.replaceChildren(...Array.from({ length: CARRERA.reintentos }, (_, i) => {
        const e = document.createElement('i');
        if (i >= p.reintentos) e.className = 'gastado';
        return e;
      }));
      this.reintentos.setAttribute('aria-label', quedan);
    }
    this.escribir('cuenta', p.estado === 'salida' ? String(Math.max(1, Math.ceil(p.espera))) : '');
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

  suceso(s: Suceso) {
    switch (s.tipo) {
      case 'adelante': this.anunciar('¡Adelante!'); break;
      case 'control': this.anunciar(`Control ${s.numero}: +${numero(s.tiempo, s.tiempo % 1 ? 1 : 0)} s`); break;
      case 'roce': this.anunciar(`${s.contrario ? '¡Por los pelos!' : 'Pasada al límite:'} +${numero(s.tiempo, 1)} s y nitro`); break;
      case 'choque': this.anunciar('Choque', true); break;
      case 'reaparicion': this.anunciar('Vuelves al último control', true); break;
      default: break;
    }
  }
}
