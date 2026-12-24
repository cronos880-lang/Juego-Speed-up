import * as THREE from 'three/webgpu';
import { atan, attribute, float, max, mix, fwidth, positionLocal, smoothstep, step, texture, uniform, uv, vec3, vertexColor } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { cristal } from '../ambiente/entorno';
import { lienzo, mancha, pintar, textura, unir } from '../nucleo/geometria';
import { COCHE } from '../datos/ajustes';
import { enMetros } from '../trafico/modelos';
import llantas from '../datos/llantas.json';
import { acabadoCoche, faro, pilotoTrasero, tinte, tono } from './acabados';
import { COCHES, type Ficha, type NombreCoche } from './coches';
import f458 from '../recursos/coches/f458.glb?url';
import p911 from '../recursos/coches/p911.glb?url';
import huracan from '../recursos/coches/huracan.glb?url';
import mclaren from '../recursos/coches/mclaren.glb?url';
import corvette from '../recursos/coches/corvette.glb?url';
import mustang from '../recursos/coches/mustang.glb?url';
import m3 from '../recursos/coches/m3.glb?url';
import concepto from '../recursos/coches/concepto.glb?url';

const ARCHIVOS: Record<NombreCoche, string> = { f458, p911, huracan, mclaren, corvette, mustang, m3, concepto };

export type Modelos = Record<NombreCoche, THREE.Group>;

export async function cargarModelos(): Promise<Modelos> {
  const abrir = async ([nombre, url]: [string, string]) => [nombre, (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url)).scene];
  return Object.fromEntries(await Promise.all(Object.entries(ARCHIVOS).map(abrir))) as Modelos;
}

const acabado = (color: number, o: { metal?: number; barniz?: number; borroso?: number; lados?: THREE.Side } = {}) => acabadoCoche({ color: tono(color), ...o });
/** Goma con el flanco algo más claro y las ranuras de la banda de rodadura, que dan la vuelta entera y se ven aunque gire. */
function neumatico(): THREE.Material {
  // La pieza viene encogida a su caja: el radio exterior es 1 y el eje, x.
  const r = positionLocal.yz.length();
  const banda = smoothstep(0.945, 0.965, r);
  const x = positionLocal.x.abs();
  const ranura = smoothstep(0.022, 0.012, x).add(smoothstep(0.022, 0.012, x.sub(0.15).abs())).mul(banda);
  const flanco = smoothstep(0.018, 0.008, r.sub(0.865).abs()).mul(0.5).add(1);
  return acabadoCoche({ color: vec3(0.011, 0.011, 0.012).mul(mix(flanco, float(0.8), banda)).mul(ranura.mul(0.85).oneMinus()), barniz: 0.25, borroso: 0.6 });
}
/** Materiales iguales en todos los coches: se comparten. */
const COMUNES: Record<string, THREE.Material> = {
  cristal: cristal(),
  faros: faro(0xffecc8, 3.4, true),
  led: faro(0xfff4e0, 1.7, false),
  goma: acabado(0x141416, { barniz: 0.25, borroso: 0.6 }),
  metal: acabado(0x9a9da4, { metal: 0.9, barniz: 0.5, borroso: 0.12 }),
  cromo: acabado(0xe2e4e8, { metal: 1, barniz: 0, borroso: 0.03 }),
  amarillo: acabado(0xe8b400, { barniz: 0.7 }),
  neumatico: neumatico(),
  negro: acabado(0x0c0c0e, { barniz: 0.9, borroso: 0.15, lados: THREE.DoubleSide }),
  interior: acabado(0x131316, { barniz: 0.2, borroso: 0.6, lados: THREE.DoubleSide }),
  cuero: acabado(0x2a1a14, { barniz: 0.4, borroso: 0.5, lados: THREE.DoubleSide }),
};
const BASES: Record<string, number> = { goma: 0x101012, metal: 0x8d9098, cromo: 0xc4c7cd, amarillo: 0xe8b400, negro: 0x0b0b0d, interior: 0x131316, cuero: 0x2a1a14 };
const LUCES: Record<string, number> = { pilotos: 0xff1808, freno: 0xff1808, faros: 0xffecc8, led: 0xfff4e0 };

/** El coche entero en una sola pieza ligera, con los colores en los vértices. */
function versionLejana(modelo: THREE.Object3D, color: number): THREE.Mesh | null {
  const lejos = modelo.getObjectByName('lejos');
  if (!lejos) return null;
  lejos.removeFromParent();
  lejos.updateMatrixWorld(true);
  const piezas: THREE.BufferGeometry[] = [];
  lejos.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const nombre = (o.material as THREE.Material).name;
    const luz = LUCES[nombre];
    const tono = luz ?? (nombre === 'pintura' ? color : nombre === 'cristal' ? 0x14181f : BASES[nombre] ?? 0x0d0d10);
    const original = o.geometry as THREE.BufferGeometry;
    const g = pintar(enMetros(original, o.matrixWorld), tono, luz ? 2 : 1);
    const sombra = original.getAttribute('color');
    if (!luz && sombra) {
      const c = g.getAttribute('color');
      for (let i = 0; i < c.count; i++) {
        const k = sombra.getX(i) * (sombra.getY(i) * 0.6 + 0.4);
        c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
      }
    }
    piezas.push(g);
  });
  const malla = new THREE.Mesh(unir(piezas), LEJANO);
  malla.visible = false;
  return malla;
}
/** Lo que pasa de blanco son luces: brillan por sí solas. */
const LEJANO = (() => {
  const c = attribute<'vec3'>('color', 'vec3');
  const luz = step(1.5, max(c.r, max(c.g, c.b)));
  return acabadoCoche({ color: c.mul(luz.oneMinus()), metal: 0.3, borroso: 0.12, luz: c.mul(luz), rincon: float(1), cielo: float(1) });
})();

/**
 * Llanta en movimiento: a partir de cierta velocidad el ojo no ve los radios, sino lo que tapan de media en cada
 * anillo, con el freno detrás. `llantas.json` lo trae medido de cada coche. Tapa poco a poco la llanta de verdad,
 * que a esa velocidad parecería girar a saltos.
 */
function llantaGirando(nombre: NombreCoche, lado: number): THREE.BufferGeometry {
  const { radio, anillos } = llantas[nombre];
  const GAJOS = 36;
  const n = anillos.length;
  const puntos = anillos.map(([claro = 0, oscuro = 0, hondo = 0, radial = 0], j) => ({ r: (j / (n - 1)) * radio, claro, oscuro, hondo: Math.max(hondo, -0.002), radial }));
  const [p, m, c, u, indice]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  for (const [j, q] of puntos.entries()) for (let i = 0; i <= GAJOS; i++) {
    const a = (i / GAJOS) * Math.PI * 2;
    const [y, z] = [Math.sin(a), Math.cos(a)];
    p.push(-lado * q.hondo, y * q.r, z * q.r);
    const eje = Math.sqrt(Math.max(0, 1 - q.radial ** 2));
    m.push(lado * eje, y * q.radial, z * q.radial);
    c.push(q.claro, q.oscuro, 0);
    u.push(z * q.r / radio, y * q.r / radio);
    if (j < n - 1 && i < GAJOS) {
      const k = j * (GAJOS + 1) + i;
      const [e, f, g, h] = [k, k + 1, k + GAJOS + 1, k + GAJOS + 2];
      indice.push(...(lado > 0 ? [e, f, g, f, h, g] : [e, g, f, f, g, h]));
    }
  }
  const g = new THREE.BufferGeometry().setIndex(indice);
  for (const [k, v, t] of [['position', p, 3], ['normal', m, 3], ['color', c, 3], ['uv', u, 2]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, t));
  return g;
}

function materialGiro(llanta: number, pinza: number, velo: THREE.Node<'float'>, vueltas: THREE.Node<'float'>): THREE.Material {
  const media = attribute<'vec3'>('color', 'vec3').xy;
  // Donde hay huecos queda un rastro de los radios; en el aro y en el buje, nada.
  const rastro = atan(uv().y, uv().x).mul(5).add(vueltas).cos().mul(0.6).add(atan(uv().y, uv().x).mul(10).add(vueltas.mul(2)).sin().mul(0.3));
  const tapa = media.mul(rastro.mul(media.x.add(media.y).oneMinus().max(0)).add(1));
  const r = uv().length();
  const disco = smoothstep(0.3, 0.33, r).mul(smoothstep(0.8, 0.77, r));
  // La pinza va por detrás del eje y no gira: se ve quieta entre los radios.
  const mordaza = disco.mul(smoothstep(0.42, 0.46, r)).mul(smoothstep(-0.72, -0.76, uv().x.div(r)));
  const fondo = mix(vec3(0.012), mix(vec3(0.06, 0.06, 0.066), tinte(pinza).mul(0.4), mordaza), disco.mul(0.8));
  const color = tinte(llanta).mul(tapa.x).add(vec3(0.012).mul(tapa.y)).add(fondo.mul(tapa.x.add(tapa.y).oneMinus().max(0)));
  const m = acabadoCoche({ color, metal: 0.6, barniz: 0.35, borroso: 0.35, rincon: float(1), cielo: float(1) });
  m.transparent = true;
  m.depthWrite = false;
  m.opacityNode = velo;
  return m;
}

const EJES = ['x', 'y', 'z'] as const;
/** Color de la chapa, con las franjas del coche si las lleva. */
function pintado(modelo: THREE.Object3D, color: number, ficha: Ficha): THREE.Node<'vec3'> {
  const chapa = modelo.getObjectByName('coche-pintura');
  if (!ficha.franjas || !chapa) return tinte(color);
  // Los vértices vienen comprimidos: se devuelven a metros, con el morro hacia -z.
  const [x, y, z] = [0, 1, 2].map((i) => { const e = chapa.matrix.elements; return positionLocal[EJES[i]!].mul(e[i * 5]!).add(e[12 + i]!); }) as [THREE.Node<'float'>, THREE.Node<'float'>, THREE.Node<'float'>];
  /** 1 entre los dos valores, con el borde suavizado al tamaño de un punto de la pantalla. */
  const banda = (v: THREE.Node<'float'>, a: number, b: number) => { const f = fwidth(v).max(0.0015).toVar(); return smoothstep(f.mul(-0.5).add(a), f.mul(0.5).add(a), v).mul(smoothstep(f.mul(-0.5).add(b), f.mul(0.5).add(b), v).oneMinus()); };
  let c = tinte(color);
  for (const f of ficha.franjas) {
    const v = f.en === 'capo' ? (f.doble ? x.abs() : x) : y.add(z.mul(0.11));
    const cara = f.en === 'capo' ? float(1) : smoothstep(0.55, 0.62, x.abs());
    c = mix(c, tono(f.color), banda(v, f.de, f.a).mul(cara));
  }
  return c;
}

/** Matrícula de fantasía, sin país. */
function matricula(texto: string): THREE.Material {
  const [W, H] = [256, 56];
  const ctx = lienzo(W, H);
  ctx.fillStyle = '#e9e8e2';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#16171a';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.fillStyle = '#b3141a';
  ctx.fillRect(6, 6, 22, H - 12);
  ctx.fillStyle = '#16171a';
  ctx.font = '700 46px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText([...texto].join('\u200a'), W / 2 + 12, H / 2 + 3, W - 52);
  const t = textura(ctx);
  t.anisotropy = 4;
  return acabadoCoche({ color: texture(t).rgb.mul(0.8), barniz: 0.3, borroso: 0.3, rincon: float(0.85), cielo: float(0.7) });
}

/** Piloto sencillo: casco, visera, torso y brazos hasta el volante. */
function piloto(): THREE.BufferGeometry {
  const brazo = (x: number) => new THREE.CapsuleGeometry(0.045, 0.34, 3, 8).rotateX(1.25).translate(x, 0.76, -0.1);
  return unir([
    pintar(new THREE.SphereGeometry(0.135, 20, 14).scale(0.95, 1, 1.1).translate(0, 1.0, 0.16), 0xe9e9ec),
    pintar(new THREE.SphereGeometry(0.137, 20, 8, Math.PI * 1.12, Math.PI * 0.76, 1.15, 0.6).scale(0.95, 1, 1.1).translate(0, 1.0, 0.16), 0x08090c),
    pintar(new THREE.CapsuleGeometry(0.17, 0.26, 4, 12).scale(1.15, 1, 0.75).translate(0, 0.66, 0.2), 0x1b1d24),
    pintar(brazo(-0.16), 0x1b1d24), pintar(brazo(0.16), 0x1b1d24),
  ]);
}

const CONDUCTOR = acabadoCoche({ color: vertexColor().rgb, barniz: 0.6, borroso: 0.2, rincon: float(0.8), cielo: float(0.8) });

export class ModeloCoche {
  readonly grupo = new THREE.Group();
  private readonly cuerpo = new THREE.Group();
  private readonly ruedas: THREE.Object3D[] = [];
  private readonly ejes: THREE.Group[] = [];
  private readonly luzTrasera = uniform(1.6);
  private readonly luzFreno = uniform(0.8);
  private readonly velo = uniform(0);
  private readonly girando: THREE.Mesh[] = [];
  /** Los radios de verdad: sobran cuando la llanta ya se ve como un disco. */
  private readonly radios: THREE.Mesh[] = [];
  private readonly vueltas = uniform(0);
  private readonly llamas: THREE.Mesh[] = [];
  private readonly brillo: THREE.Mesh;
  /** Luz de los faros en el suelo. Va aparte: no se inclina con el coche. */
  readonly haz: THREE.Mesh;

  private readonly ficha: Ficha;
  private readonly lejano: THREE.Mesh | null;
  private readonly detalle: THREE.Object3D[] = [];

  constructor(modelos: Modelos, nombre: NombreCoche, color: number = COCHES[nombre].color, placa: string = COCHES[nombre].placa.texto) {
    const ficha: Ficha = this.ficha = COCHES[nombre];
    const modelo = modelos[nombre].clone(true);
    this.lejano = versionLejana(modelo, color);
    const materiales: Record<string, THREE.Material> = {
      ...COMUNES,
      pintura: acabadoCoche({ color: pintado(modelo, color, ficha), metal: ficha.escamas }),
      pilotos: pilotoTrasero(0xff1808, this.luzTrasera),
      freno: pilotoTrasero(0xff1808, ficha.aros ? mix(this.luzFreno, this.luzTrasera, step(0.4, positionLocal.x.abs())) : this.luzFreno),
    };
    // La carrocería está abierta por debajo: con una sola cara su sombra saldría hueca.
    materiales.pintura!.shadowSide = THREE.DoubleSide;
    /** Las piezas pequeñas no proyectan sombra: no se nota y cuesta dibujarlas otra vez. */
    const conSombra = new Set(['pintura', 'goma', 'interior', 'negro', 'cristal']);
    modelo.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const nombre = (o.material as THREE.Material).name;
      o.material = materiales[nombre] ?? materiales.negro!;
      o.castShadow = conSombra.has(nombre);
    });

    const metalLlanta = acabadoCoche({ color: tinte(ficha.llanta), metal: 0.92, barniz: 0.5, borroso: 0.12 });
    const giros = [-1, 1].map((lado) => llantaGirando(nombre, lado));
    const velo = materialGiro(ficha.llanta, ficha.pinza, this.velo, this.vueltas);
    for (const [i, pieza] of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].entries()) {
      const rueda = modelo.getObjectByName(pieza);
      if (!rueda) throw new Error(`Al modelo le falta la pieza ${pieza}`);
      rueda.traverse((o) => { if (o instanceof THREE.Mesh && (o.material === materiales.metal || o.material === materiales.cromo)) { o.material = metalLlanta; this.radios.push(o); } else if (o instanceof THREE.Mesh && o.material === materiales.goma) o.material = COMUNES.neumatico!; });
      const eje = new THREE.Group();
      eje.position.copy(rueda.position);
      eje.position.z += ficha.centro;
      rueda.position.set(0, 0, 0);
      const caja = new THREE.Box3().setFromObject(rueda);
      const lado = i % 2 ? 1 : -1;
      const disco = new THREE.Mesh(giros[i % 2], velo);
      disco.position.x = (lado > 0 ? caja.max.x : caja.min.x) + lado * 0.004;
      eje.add(disco);
      this.girando.push(disco);
      eje.add(rueda);
      this.grupo.add(eje);
      this.ruedas[i] = rueda;
      this.ejes[i] = eje;
    }
    const chapa = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.11).rotateX(-Math.atan(ficha.placa.inclina)), matricula(placa));
    chapa.position.set(0, ficha.placa.y, ficha.placa.z + 0.004);
    modelo.add(chapa);
    modelo.position.z = ficha.centro;
    this.cuerpo.add(modelo);

    const conductor = new THREE.Mesh(piloto(), CONDUCTOR);
    conductor.position.set(-0.35, ficha.asiento?.y ?? 0, ficha.centro + (ficha.asiento?.z ?? 0));
    this.cuerpo.add(conductor);
    this.detalle.push(modelo, conductor, ...this.ejes);
    if (this.lejano) {
      this.lejano.position.z = ficha.centro;
      this.cuerpo.add(this.lejano);
    }

    for (const x of ficha.escapes.x) {
      const g = new THREE.ConeGeometry(0.06, 1, 10, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
      const llama = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4aa8ff).multiplyScalar(2.4), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      llama.position.set(x, ficha.escapes.y, ficha.escapes.z);
      this.cuerpo.add(llama);
      this.llamas.push(llama);
    }
    this.grupo.add(this.cuerpo);

    // Luz de los faros sobre el asfalto.
    this.haz = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 17).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,236,205,.2)', 'rgba(255,220,180,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.haz.geometry.translate(0, 0, -10.5);
    this.haz.position.y = 0.025;
    // Al frenar, los pilotos tiñen el asfalto de detrás; un velo sobre el coche lo dejaba todo rojo.
    this.brillo = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,38,18,.11)', 'rgba(255,20,10,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.brillo.position.set(0, 0.002, ficha.cola + 0.9);
    this.haz.add(this.brillo);
  }

  /** De lejos basta con la versión ligera: una sola orden de dibujo. */
  set lejos(si: boolean) {
    if (!this.lejano || this.lejano.visible === si) return;
    this.lejano.visible = si;
    for (const o of this.detalle) o.visible = !si;
  }

  actualizar(e: { v: number; giro: number; derrape: number; hundimiento: readonly number[]; bloqueadas: boolean; rpm: number; freno: boolean; nitro: boolean; dt: number; tiempo: number }) {
    const { v, dt } = e;
    const rapidez = Math.min(Math.abs(v) / 40, 1);
    // El motor hace vibrar un poco la carrocería.
    this.cuerpo.position.y = Math.sin(e.tiempo * (60 + e.rpm * 0.02)) * (0.0015 + (e.rpm / 7800) * 0.002);
    // En derrape las ruedas delanteras contravolantean.
    const direccion = -e.giro * 0.38 * (1 - rapidez * 0.6) + e.derrape * 0.75;
    for (const [i, eje] of this.ejes.entries()) {
      // Las ruedas siguen en el suelo aunque la carrocería suba, baje o se incline.
      eje.position.y = this.ficha.radio + e.hundimiento[i]!;
      if (i < 2) eje.rotation.y = direccion;
      if (i < 2 || !e.bloqueadas) this.ruedas[i]!.rotation.x -= (v / this.ficha.radio) * dt;
    }

    this.velo.value = e.bloqueadas ? 0 : THREE.MathUtils.smoothstep(Math.abs(v), 5, 20);
    for (const d of this.girando) d.visible = this.velo.value > 0.01;
    for (const r of this.radios) r.visible = this.velo.value < 0.99;
    // Los restos de los radios que aún se adivinan parecen girar despacio, como en una película.
    if (!e.bloqueadas) this.vueltas.value = (this.vueltas.value + Math.min(Math.abs(v), 12) * dt * 0.5) % (Math.PI * 2);
    this.luzTrasera.value = e.freno ? 5 : 1;
    this.luzFreno.value = e.freno ? 6 : 0.12;
    this.brillo.visible = e.freno;
    const potencia = e.nitro ? 0.75 + 0.25 * Math.sin(e.tiempo * 90) : 0;
    for (const l of this.llamas) {
      l.visible = e.nitro;
      l.scale.set(0.8 + potencia * 0.4, 0.8 + potencia * 0.4, 0.5 + potencia * (v / COCHE.velocidadNitro) * 1.1);
    }
  }
}
