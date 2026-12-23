import type { Mandos } from '../controles/mandos';
import { Calibracion, leerPerfil, PASOS, type Perfil } from '../controles/perfil';
import { buscar } from './marcadores';

const VOLANTE = /wheel|volante|racing|t128|t150|t248|t300|g2[79]|g923/i;

/** Ventana para comprobar y configurar un mando o volante. */
export class PanelMando {
  private readonly ventana = buscar<HTMLDialogElement>('ventanaMando');
  private readonly nombre = buscar('nombreMando');
  private readonly mensaje = buscar('mensajeMando');
  private readonly tipo = buscar<HTMLSelectElement>('tipoMando');
  private readonly botones = { configurar: buscar<HTMLButtonElement>('configurarMando'), saltar: buscar<HTMLButtonElement>('saltarMando'), borrar: buscar<HTMLButtonElement>('borrarMando') };
  private calibracion: Calibracion | null = null;
  /** Mando que se está configurando: si se toca otro, no se mezclan. */
  private id = '';
  private visto = '';

  constructor(private readonly mandos: Mandos, private readonly perfiles: Record<string, Perfil>, private readonly guardar: () => void) {
    buscar('abrirMando').onclick = () => { this.visto = ''; this.ventana.showModal(); };
    buscar('cerrarMando').onclick = () => this.ventana.close();
    this.ventana.onclose = () => { this.calibracion = null; };
    this.botones.configurar.onclick = () => {
      if (this.calibracion) { this.calibracion = null; return; }
      this.id = this.mandos.activo?.id ?? '';
      this.calibracion = new Calibracion(this.tipo.value === 'mando');
    };
    this.botones.saltar.onclick = () => { this.calibracion?.saltar(); this.acabar(); };
    this.botones.borrar.onclick = () => {
      delete this.perfiles[this.mandos.activo?.id ?? ''];
      this.guardar();
    };
  }

  get abierto() { return this.ventana.open; }

  private acabar() {
    if (!this.calibracion?.terminada) return;
    this.perfiles[this.id] = this.calibracion.perfil;
    this.calibracion = null;
    this.guardar();
  }

  /** Una vez por imagen, mientras está abierta. */
  actualizar(dt: number) {
    if (!this.abierto) return;
    const { activo: g, lectura, perfil } = this.mandos;
    if (g?.id !== this.visto) {
      this.visto = g?.id ?? '';
      this.tipo.value = g && g.mapping !== 'standard' && VOLANTE.test(g.id) ? 'volante' : 'mando';
      if (this.calibracion && g?.id !== this.id) this.calibracion = null;
    }
    if (this.calibracion && g) {
      this.calibracion.leer(lectura, dt);
      this.acabar();
    }
    const c = this.calibracion;
    this.nombre.textContent = g ? g.id.replace(/\s*\((STANDARD GAMEPAD\s*)?Vendor:.*$/i, '').trim() || g.id : 'No se ve ningún mando';
    this.mensaje.textContent = c?.actual ? `${c.indice + 1} de ${PASOS.length}. ${c.actual.texto}`
      : !g ? 'Conéctalo y pulsa cualquiera de sus botones: el navegador no lo enseña hasta entonces.'
        : perfil ? 'Listo para jugar. Mueve los controles y comprueba que las barras responden.'
          : 'El navegador no sabe qué es cada control. Pulsa «Configurar» y sigue los pasos: solo hace falta una vez.';
    const propio = !!g && Object.hasOwn(this.perfiles, g.id);
    this.botones.configurar.textContent = c ? 'Cancelar' : perfil ? 'Configurar otra vez' : 'Configurar';
    this.botones.configurar.disabled = !g;
    this.botones.saltar.hidden = !c?.actual?.opcional;
    this.botones.borrar.hidden = !propio || !!c;
    this.tipo.disabled = !g || !!c;
    buscar('leyendaMando').hidden = !g || propio || g.mapping !== 'standard' || !!c;
    const e = perfil && !c ? leerPerfil(perfil, lectura) : null;
    buscar('barraGiro').style.transform = `translateX(${(e?.giro ?? 0) * 50}%)`;
    buscar('barraGas').style.transform = `scaleX(${e?.gas ?? 0})`;
    buscar('barraFreno').style.transform = `scaleX(${e?.freno ?? 0})`;
    buscar('datosMando').textContent = g
      ? `Ejes: ${lectura.ejes.map((v) => v.toFixed(2)).join('  ')} · Botones: ${lectura.botones.flatMap((b, i) => (b > 0.1 ? [i] : [])).join(' ') || '—'}` : '';
  }
}
