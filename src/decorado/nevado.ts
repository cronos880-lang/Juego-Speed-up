import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, mix, normalWorld, smoothstep, texture, uniform, uv, varying, vec3, vertexColor } from 'three/tsl';
import { conTunel, pulido } from '../ambiente/entorno';
import { enTunel, pesos } from '../ambiente/zonas';
import { foto } from '../nucleo/fotos';
import { pintar, unir } from '../nucleo/geometria';
import { crearAzar } from '../nucleo/util';
import { ABETOS, BROTES, materialArboles, siluetaAbeto, siluetaBrote } from './arboles';
import { type Siembra, siembra, verde } from './bosque';
import { crearRoca } from './costa';
import { type Anadir, Fila, quitar } from './fila';
import { espesura } from './relieve';
import { alturaTerreno } from './terreno';
import rocaUrl from '../recursos/decorado/roca-costa.webp?url';

/** Puerto de montaña nevado: abetos cargados de nieve, rocas y las estacas que marcan el borde de la carretera. */
export function crearNevado(anadir: Anadir) {
  const { coniferas } = materialArboles(1);
  const [alto, brote] = [siluetaAbeto(), siluetaBrote()];
  /** `sueltos`: probabilidad de que haya un árbol fuera del bosque. */
  const hay = (sueltos: number) => (x: number, s: number) => (pesos(s).nieve === 1 ? sueltos + (1 - sueltos) * espesura(x, s) : 0);
  const fila = (g: THREE.BufferGeometry, s: Omit<Siembra, 'tenir'>) => new Fila(g, coniferas, s.separacion, siembra({ ...s, tenir: verde }), s.alcance, { tenir: true, datos: true });
  const abetos = (separacion: number, cerca: number, lejos: number, sal: number, sueltos: number) => fila(alto, { separacion, cerca, lejos, sal, talla: [0.75, 1.25], plantas: ABETOS, hay: hay(sueltos) });
  const brotes = (separacion: number, cerca: number, lejos: number, sal: number, sueltos: number, talla: readonly [number, number] = [0.6, 1.25]) => fila(brote, { separacion, cerca, lejos, sal, talla, plantas: BROTES, celda: 4, hay: hay(sueltos) });
  anadir(abetos(3.4, 18, 30, 0, 0.12), { sombra: true, orden: -3 });
  anadir(brotes(2.6, 17.5, 32, 3, 0.14, [0.35, 1.1]), { orden: -3 });
  anadir(abetos(1.8, 27, 64, 5, 0.08), { orden: -2 });
  anadir(brotes(1.8, 25, 60, 11, 0.1), { orden: -2 });
  anadir(brotes(1.2, 50, 120, 7, 0.1, [1.4, 2.4]), { orden: -1 });
  anadir(brotes(0.6, 100, 215, 17, 0.12, [1.8, 3.1]), { orden: 0 });

  // Rocas con la nieve encima.
  const giro = new THREE.Matrix4();
  const piedra = conTunel(new THREE.MeshLambertNodeMaterial());
  const gris = texture(foto(rocaUrl, { repetir: true }), uv()).rgb.mul(vec3(1.7, 1.75, 1.85));
  piedra.colorNode = mix(gris, vec3(0.84, 0.88, 0.95), smoothstep(0.35, 0.6, normalWorld.y));
  anadir(new Fila(crearRoca(), piedra, 9, (i, m, azar) => {
    const s = (i + azar()) * 9;
    const lado = azar() < 0.4 ? -1 : 1;
    const e = 0.5 + azar() ** 3 * 3;
    const x = lado * (17.5 + e * 1.4 + azar() ** 1.6 * 60);
    if (azar() > 0.6 || pesos(s).nieve < 1 || enTunel(s, 14)) return quitar(m);
    m.makeScale(e * (0.8 + azar() * 0.7), e, e).premultiply(giro.makeRotationY(azar() * 6.28)).setPosition(x, alturaTerreno(x, s) - e * 0.05, i * 9 - s);
  }, 420), { sombra: true });

  // Estacas altas: dicen dónde está el borde cuando la nieve lo tapa.
  const metal = pulido({ color: vertexColor().rgb, barniz: 0.2, metal: 0, borroso: 1 });
  const estaca = unir([0, 1, 2, 3, 4, 5].map((k) => pintar(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 6).translate(0, 0.25 + k * 0.5, 0), k % 2 ? 0x15151a : 0xff6a1a)));
  for (const lado of [-1, 1]) anadir(new Fila(estaca, metal, 25, (i, m) => {
    if (pesos(i * 25).nieve < 1 || enTunel(i * 25, 6)) quitar(m); else m.setPosition(lado * 13.75, 0, 0);
  }, 400));
}

const COPOS = 2400;
/** Medidas de la caja de copos que acompaña a la cámara. */
const CAJA = [40, 22, 46] as const;

/**
 * Nevada. Todos los copos van en una sola malla y los mueve la tarjeta gráfica: cada uno vuelve a entrar por el
 * otro lado de una caja que acompaña a la cámara. A más velocidad, más se estiran.
 */
export class Nevada {
  readonly malla: THREE.Mesh;
  private readonly cuanta = uniform(0);
  /** Lo que ha caído, lo que lo ha movido el viento y lo que se ha avanzado, en metros. */
  private readonly paso = uniform(new THREE.Vector3());
  private readonly estela = uniform(new THREE.Vector3());
  private antes = { s: 0, tiempo: 0 };
  private readonly velocidad = new THREE.Vector3();

  constructor() {
    const azar = crearAzar(77);
    const [p, sitio, indices]: number[][] = [[], [], []];
    for (let i = 0; i < COPOS; i++) {
      const [x, y, z, talla] = [azar(), azar(), azar(), 0.55 + azar() * 0.9];
      for (const [a, b] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { p!.push(a!, b!, 0); sitio!.push(x, y, z, talla); }
      const k = i * 4;
      indices!.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
    g.setAttribute('sitio', new THREE.Float32BufferAttribute(sitio!, 4));
    g.setIndex(indices!);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const copo = attribute<'vec4'>('sitio', 'vec4');
    const punta = attribute<'vec3'>('position', 'vec3');
    const caja3 = vec3(...CAJA);
    const lugar = copo.xyz.add(this.paso.sub(cameraPosition).div(caja3)).fract().sub(vec3(0.5, 0.5, 0.9)).mul(caja3).toVar();
    // Tira de cara a la cámara, desde donde está el copo hasta donde estaba hace un instante.
    const direccion = this.estela.add(vec3(0, 0.02, 0)).toVar();
    const lado = direccion.cross(lugar).normalize().mul(copo.w.mul(0.009).add(lugar.length().mul(0.0007)));
    m.positionNode = cameraPosition.add(lugar).add(direccion.mul(punta.y)).add(lado.mul(punta.x));
    // Los que pasan pegados a la cámara o están en el borde de la caja se desvanecen.
    const hondo = lugar.length().toVar();
    m.colorNode = vec3(0.95, 0.98, 1.04);
    const caras = smoothstep(CAJA[0] / 2, CAJA[0] / 2 - 4, lugar.x.abs()).mul(smoothstep(CAJA[1] / 2, CAJA[1] / 2 - 2.5, lugar.y.abs()));
    m.opacityNode = caras.mul(smoothstep(2.5, 6, hondo)).mul(smoothstep(40, 18, hondo)).mul(this.cuanta).mul(copo.x.mul(37).fract().mul(0.5).add(0.35)).mul(varying(punta.x).abs().oneMinus());
    m.userData.propio = true;
    this.malla = new THREE.Mesh(g, m);
    this.malla.frustumCulled = false;
    this.malla.renderOrder = 5;
  }

  /** `cuanta`: de 0 a 1. */
  actualizar(s: number, tiempo: number, cuanta: number) {
    this.malla.visible = cuanta > 0.01;
    this.cuanta.value = cuanta;
    const dt = tiempo - this.antes.tiempo;
    const ds = s - this.antes.s;
    this.antes = { s, tiempo };
    if (dt <= 0 || dt > 0.2 || Math.abs(ds) > 30) return;
    const v = this.velocidad.set(0.9 + Math.sin(tiempo * 0.7) * 0.8, -1.5, ds / dt);
    // La posición se cuenta dentro de la caja: así no pierde precisión.
    const q = this.paso.value.addScaledVector(v, dt);
    q.set(q.x % CAJA[0], q.y % CAJA[1], q.z % CAJA[2]);
    this.estela.value.copy(v).multiplyScalar(-1 / 130);
  }
}
