import * as THREE from 'three/webgpu';
import { uniform, vertexColor } from 'three/tsl';
import { CARRETERA, UN_CARRIL } from '../datos/ajustes';
import { actualizarEntorno, pulido } from '../ambiente/entorno';
import { situarSombras } from '../ambiente/sombra-calle';
import { enTunel, pesos } from '../ambiente/zonas';
import { crearBosque } from '../decorado/bosque';
import { avanzarReflejos, cruceCercano, enCiudad } from '../decorado/calle';
import { crearCiudad } from '../decorado/ciudad';
import { crearPuerto } from '../decorado/puerto';
import { crearCosta } from '../decorado/costa';
import { crearDesierto } from '../decorado/desierto';
import { conPretil, crearSierra } from '../decorado/sierra';
import { crearNevado, Nevada } from '../decorado/nevado';
import { type Anadir, DELANTE, DETRAS, Fila, LEJOS_TUNELES, quitar } from '../decorado/fila';
import { Mar } from '../decorado/mar';
import { Terreno } from '../decorado/terreno';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { Manto } from '../decorado/manto';
import type { Calidad } from '../nucleo/pantalla';
import { modulo } from '../nucleo/util';
import { LAMPARAS, seguirCarretera } from '../trazado/doblar';
import { materialFirme, MEDIO_FIRME, TRAMO } from './asfalto';
import { Tuneles } from './tunel';
import { frenadas, quitamiedos } from './valla';
import { hay, VIA } from '../trazado/rutas';
import type { Trazado } from '../trazado/trazado';

const LARGO = DETRAS + DELANTE;
/** Un corte cada 4 m: en las curvas no se ven esquinas. */
const CORTES = LARGO / 4;


/** Rótulos del arco: naranja para los controles y a cuadros para la meta. */
function crearCarteles() {
  const pintarCartel = (fondo: string, tinta: string, texto: string, cuadros: boolean) => {
    const ctx = lienzo(1024, 64);
    ctx.fillStyle = fondo;
    ctx.fillRect(0, 0, 1024, 64);
    if (cuadros) {
      ctx.fillStyle = '#14141a';
      for (let x = 0; x < 64; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2) ctx.fillRect(x * 16, y * 16, 16, 16);
      ctx.fillRect(400, 0, 224, 64);
    }
    ctx.fillStyle = tinta;
    ctx.font = 'italic 700 50px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const x of cuadros ? [512] : [205, 512, 819]) ctx.fillText(texto, x, 34);
    return textura(ctx);
  };
  const control = pintarCartel('#ff5a1f', '#fff', 'CONTROL', false);
  return { control, meta: pintarCartel('#f4f4f4', '#fff', 'META', true), material: new THREE.MeshBasicMaterial({ map: control }) };
}

const SEPARACION_PANELES = 18;
/** Flecha blanca sobre rojo que apunta hacia donde gira la curva. */
function dibujarPanel(sentido: number): THREE.CanvasTexture {
  const ctx = lienzo(128, 128);
  ctx.fillStyle = '#c8161d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 118, 118);
  ctx.lineWidth = 24;
  ctx.beginPath();
  for (const [i, [x, y]] of ([[-20, 28], [22, 64], [-20, 100]] as const).entries()) {
    if (i) ctx.lineTo(64 + x * sentido, y); else ctx.moveTo(64 + x * sentido, y);
  }
  ctx.stroke();
  return textura(ctx);
}

/** Metros antes de la curva cerrada a los que está su señal. */
const AVISO = 110;
/** Señal triangular de curva peligrosa. */
function dibujarPeligro(sentido: 1 | -1): THREE.CanvasTexture {
  const ctx = lienzo(256, 256);
  const triangulo = (r: number, color: string) => {
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 18;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const a of [-90, 30, 150]) ctx.lineTo(128 + Math.cos((a * Math.PI) / 180) * r, 150 + Math.sin((a * Math.PI) / 180) * r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  triangulo(126, '#c8161d');
  triangulo(82, '#fbf6e8');
  ctx.translate(128, 0);
  ctx.scale(sentido, 1);
  ctx.strokeStyle = ctx.fillStyle = '#15151a';
  ctx.lineWidth = 17;
  ctx.beginPath(); ctx.moveTo(-16, 196); ctx.lineTo(-16, 160); ctx.quadraticCurveTo(-14, 134, 12, 130); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(8, 106); ctx.lineTo(40, 128); ctx.lineTo(12, 152); ctx.fill();
  return textura(ctx);
}

const NIVEL: Record<Calidad, number> = { baja: 0, media: 1, alta: 2, ultra: 3 };

export class Carretera {
  readonly grupo = new THREE.Group();
  private readonly asfalto: THREE.Mesh;
  private readonly terreno: Terreno;
  /** El mar es plano y no sigue la carretera: va aparte. */
  readonly mar: THREE.Mesh | null;
  private readonly oceano = hay('costa') || hay('puerto') ? new Mar() : null;
  private readonly nevada = hay('nieve') ? new Nevada() : null;
  private readonly filas: Fila[] = [];
  private readonly manto = hay('bosque') ? new Manto('bosque') : hay('nieve') ? new Manto('nieve') : hay('pinar') ? new Manto('pinar') : null;
  private readonly tuneles: Tuneles;
  private readonly arco: THREE.Group;
  private portico!: THREE.Mesh;
  private rotulo!: THREE.Mesh;
  private readonly cartel: { control: THREE.Texture; meta: THREE.Texture; material: THREE.MeshBasicMaterial };
  private nivel = 0;
  private readonly humedad = uniform(0);
  private readonly nieve = uniform(0);
  /** Decorado que solo se dibuja en Media y Alta, o solo en Alta. */
  private readonly extras: { fila: Fila; desde: Calidad }[] = [];

  constructor(trafico: THREE.Group) {
    const g = new THREE.PlaneGeometry(MEDIO_FIRME * 2, LARGO, 1, CORTES).rotateX(-Math.PI / 2);
    const firme = materialFirme(LARGO, this.humedad, hay('nieve') ? this.nieve : undefined);
    this.asfalto = new THREE.Mesh(g, firme);
    this.asfalto.receiveShadow = true;
    this.grupo.add(this.asfalto);

    this.terreno = new Terreno();
    this.grupo.add(this.terreno.grupo);
    this.mar = this.oceano?.malla ?? null;
    // De delante a atrás: decorado, asfalto, laderas, mar y cielo. Así casi nada se pinta dos veces.
    this.asfalto.renderOrder = -5;
    if (this.mar) this.mar.renderOrder = 3;
    this.crearFilas();
    if (this.manto) this.grupo.add(this.manto.grupo);
    if (hay('costa')) crearCosta(this.anadir);
    if (hay('bosque') || hay('pinar')) crearBosque(this.anadir);
    if (hay('pinar')) crearSierra(this.anadir);
    if (hay('ciudad') || hay('centro')) crearCiudad(this.anadir, firme, LARGO, trafico);
    if (hay('desierto')) crearDesierto(this.anadir);
    if (hay('nieve')) crearNevado(this.anadir);
    if (hay('puerto')) crearPuerto(this.anadir);
    this.cartel = crearCarteles();
    this.arco = this.crearArco();
    this.grupo.add(this.arco);
    this.tuneles = new Tuneles(VIA.tuneles, LAMPARAS, VIA.largo);
    seguirCarretera(this.grupo);
    this.grupo.add(this.tuneles.grupo);
    if (this.nevada) this.grupo.add(this.nevada.malla);
  }

  private readonly anadir: Anadir = (fila, { desde, sombra = false, orden } = {}) => {
    // Lo transparente queda en 0: tiene que ir después de los cielos.
    fila.malla.renderOrder = orden ?? ((fila.malla.material as THREE.Material).transparent ? 0 : -6);
    fila.malla.castShadow = sombra;
    if (desde) this.extras.push({ fila, desde }); else this.filas.push(fila);
    this.grupo.add(fila.malla);
  };

  private crearFilas() {
    const metal = pulido({ color: vertexColor().rgb, barniz: 0.5, metal: 0.6, borroso: 0.5 });
    const anadir = (f: Fila, sombra = false) => {
      f.malla.castShadow = sombra;
      this.filas.push(f);
      this.grupo.add(f.malla);
    };
    const v = CARRETERA.valla;

    // En la ciudad hay una barrera de hormigón en su sitio.
    anadir(new Fila(quitamiedos(), metal, 8, (i, m) => { if (enCiudad(i * 8, 0) || conPretil(i * 8)) quitar(m); }, 440));
    const captafaros = unir([
      pintar(caja(0.05, 0.07, 0.06, v + 0.02, 0.84, -4), 0xffc25a, 1.6), pintar(caja(0.05, 0.07, 0.06, -v - 0.02, 0.84, -4), 0xff5a3c, 1.6),
    ]);
    anadir(new Fila(captafaros, new THREE.MeshBasicMaterial({ vertexColors: true }), 16, (i, m) => { if (enCiudad(i * 16, 0) || conPretil(i * 16)) quitar(m); }, 300));

    // Paneles de curva: en el lado de fuera y solo donde hay que tener cuidado.
    for (const sentido of [1, -1]) {
      const dibujo = dibujarPanel(sentido);
      const cara = new THREE.MeshStandardMaterial({ map: dibujo, emissiveMap: dibujo, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.6 });
      const colocar = (i: number, m: THREE.Matrix4) => {
        const k = VIA.curvatura(i * SEPARACION_PANELES) * sentido;
        if (k < 1 / 420 || enTunel(i * SEPARACION_PANELES)) quitar(m);
        else m.makeTranslation(-sentido * (v + 0.55), 0, 0);
      };
      anadir(new Fila(new THREE.PlaneGeometry(1.5, 1.5).translate(0, 1.75, 0), cara, SEPARACION_PANELES, colocar));
      anadir(new Fila(pintar(caja(0.09, 1.1, 0.09, 0, 0.55, -0.04), 0x74767e), metal, SEPARACION_PANELES, colocar));
    }

    // Señal de peligro a ambos lados antes de cada curva cerrada.
    for (const sentido of [1, -1] as const) {
      const sitios = new Set(VIA.cerradas.filter((c) => c.sentido === sentido).map((c) => Math.round((c.inicio - AVISO) / 10)));
      const vuelta = VIA.largo / 10;
      const dibujo = dibujarPeligro(sentido);
      const cara = new THREE.MeshStandardMaterial({ map: dibujo, emissiveMap: dibujo, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.6, alphaTest: 0.5 });
      for (const lado of [1, -1]) {
        const colocar = (i: number, m: THREE.Matrix4) => {
          if (!sitios.has(modulo(i, vuelta))) { quitar(m); return; }
          // En un túnel estrecho la pared está pegada a la valla: la señal es más pequeña.
          const talla = UN_CARRIL && enTunel(i * 10) ? 0.7 : 1;
          m.makeScale(talla, talla, talla).setPosition(lado * (v + 0.6 * talla), 0, 0);
        };
        anadir(new Fila(new THREE.PlaneGeometry(1.7, 1.7).translate(0, 2.7, 0), cara, 10, colocar, 400));
        anadir(new Fila(pintar(caja(0.1, 2.6, 0.1, 0, 1.3, -0.06), 0x8a8d96), metal, 10, colocar, 400));
      }
    }

    for (const f of frenadas()) anadir(f);
    // En el desierto, en la nieve y en la montaña no llega el alumbrado.
    if (hay('desierto') || hay('pinar')) return;

    // Farolas alternas. Su charco de luz lo pinta el propio asfalto.
    const farola = unir([
      pintar(new THREE.CylinderGeometry(0.07, 0.13, 9, 6).translate(0, 4.5, 0), 0x4a4c57),
      pintar(caja(3.2, 0.09, 0.12, -1.5, 9, 0), 0x4a4c57), pintar(caja(0.95, 0.12, 0.34, -2.9, 8.96, 0), 0x33353e),
    ]);
    const ladoFarola = (i: number, m: THREE.Matrix4) => {
      if (enTunel(i * 30) || cruceCercano(i * 30, 5) !== null) quitar(m);
      else if (modulo(i, 2)) m.makeTranslation(v + 1, 0, 0); else m.makeRotationY(Math.PI).setPosition(-v - 1, 0, 0);
    };
    anadir(new Fila(farola, metal, 30, ladoFarola));
    anadir(new Fila(
      pintar(caja(0.8, 0.05, 0.28, -2.9, 8.88, 0), 0xffd9a0, hay('centro') ? 0.7 : 3.2), new THREE.MeshBasicMaterial({ vertexColors: true }), 30, ladoFarola,
    ));
  }

  cambiarCalidad(c: Calidad) {
    this.nivel = NIVEL[c];
    for (const { fila, desde } of this.extras) if (this.nivel < NIVEL[desde]) fila.malla.visible = false;
  }

  private crearArco(): THREE.Group {
    const g = new THREE.Group();
    const v = CARRETERA.valla + 0.9;
    this.portico = new THREE.Mesh(unir([
      pintar(caja(0.5, 7.4, 0.5, -v, 3.7, 0), 0x2b2d38), pintar(caja(0.5, 7.4, 0.5, v, 3.7, 0), 0x2b2d38),
      pintar(caja(v * 2, 1.5, 0.4, 0, 6.9, 0), 0x1d1f29),
    ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }));
    this.rotulo = new THREE.Mesh(new THREE.PlaneGeometry(v * 2 - 1, 1.3), this.cartel.material);
    const linea = new THREE.Mesh(new THREE.PlaneGeometry(CARRETERA.bordeAsfalto * 2, 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a35 }));
    linea.position.y = 0.015;
    g.add(this.portico, this.rotulo, linea);
    return g;
  }

  /** `arco`: dónde está el control o la meta que se ve. */
  actualizar(s: number, arco: number, meta: boolean, tiempo: number, trazado: Trazado) {
    this.asfalto.position.z = -(DELANTE - DETRAS) / 2 + modulo(s, TRAMO);
    this.terreno.actualizar(s);
    const p = pesos(s);
    this.humedad.value = p.ciudad + p.nieve * 0.4;
    this.nieve.value = p.nieve;
    if (hay('ciudad')) avanzarReflejos(s);
    if (hay('centro')) situarSombras(s);
    this.nevada?.actualizar(s, tiempo, p.nieve * (1 - Math.max(trazado.cubierto(s), trazado.cubierto(s + 14))));
    actualizarEntorno(s);
    this.manto?.actualizar(s);
    // Lejos del mar no se dibuja el agua.
    if (this.mar) this.mar.visible = [-DETRAS, 0, DELANTE / 2, DELANTE].some((d) => { const p = pesos(s + d); return p.costa + p.puerto > 0; });
    if (this.mar?.visible) this.oceano?.actualizar(s, tiempo, trazado);
    for (const f of this.filas) f.actualizar(s);
    for (const { fila, desde } of this.extras) if (this.nivel >= NIVEL[desde]) fila.actualizar(s);
    this.tuneles.actualizar(s, LEJOS_TUNELES);
    const d = arco - s;
    this.arco.position.z = -d;
    this.arco.visible = d < DELANTE && d > -60;
    // En un túnel el pórtico no cabe: se cuelga del techo un solo rótulo, el del centro.
    const dentro = enTunel(arco, 2);
    this.portico.visible = !dentro;
    this.rotulo.scale.x = dentro ? 0.36 : 1;
    this.rotulo.position.set(0, dentro ? (UN_CARRIL ? 5.9 : 6.55) : 6.9, 0.22);
    this.cartel.control.repeat.x = dentro ? 0.36 : 1;
    this.cartel.control.offset.x = dentro ? 0.32 : 0;
    this.cartel.material.map = meta ? this.cartel.meta : this.cartel.control;
  }
}
