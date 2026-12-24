import * as THREE from 'three/webgpu';
import type { Pesos, Zona } from './zonas';
import { lienzo, mancha, textura } from '../nucleo/geometria';
import { foto } from '../nucleo/fotos';
import { crearAzar, crearRuido } from '../nucleo/util';
import cieloBosque from '../recursos/decorado/cielo-bosque.webp?url';
import cieloCiudad from '../recursos/decorado/cielo-ciudad.webp?url';
import horizonteBosque from '../recursos/decorado/horizonte-bosque.webp?url';
import horizonteCiudad from '../recursos/decorado/horizonte-ciudad.webp?url';

/** Luz, cielo y niebla de cada ambiente. La costa es la referencia: su cielo se ve tal como se dibujó. */
const AIRE: Record<Zona, { niebla: number; cerca: number; lejos: number; cielo: number; brilloCielo: number; sol: number; fuerza: number; alto: number; bajo: number; relleno: number; reflejos: number }> = {
  costa: { niebla: 0xe08a62, cerca: 60, lejos: 500, cielo: 0xffffff, brilloCielo: 1.2, sol: 0xffb070, fuerza: 3.2, alto: 0xb7a0d8, bajo: 0x6b4a3c, relleno: 0.9, reflejos: 0.75 },
  // Hora azul: el sol ya no llega a la calle y mandan farolas y escaparates.
  ciudad: { niebla: 0x47516a, cerca: 60, lejos: 640, cielo: 0xffffff, brilloCielo: 1, sol: 0xa8b4dc, fuerza: 0.4, alto: 0xa3b2cc, bajo: 0xa88456, relleno: 2.3, reflejos: 0.3 },
  // Tarde de montaña: sol bajo entre los árboles y bruma clara.
  bosque: { niebla: 0xb0a496, cerca: 35, lejos: 520, cielo: 0xffffff, brilloCielo: 1.15, sol: 0xffd6a0, fuerza: 3.8, alto: 0xbccbdc, bajo: 0x6b6444, relleno: 1.35, reflejos: 0.5 },
};
/** Dirección del sol en el cielo, en grados a la izquierda del frente y de altura. */
const SOL = { giro: 9, altura: 5.5 };

/** Hacia dónde está el sol en el cielo, con la carretera mirando a su rumbo inicial. */
const DIRECCION_SOL = new THREE.Vector3(
  -Math.sin(THREE.MathUtils.degToRad(SOL.giro)) * Math.cos(THREE.MathUtils.degToRad(SOL.altura)),
  Math.sin(THREE.MathUtils.degToRad(SOL.altura)),
  -Math.cos(THREE.MathUtils.degToRad(SOL.giro)) * Math.cos(THREE.MathUtils.degToRad(SOL.altura)),
);

/** Capa de nubes vista en perspectiva, iluminada desde el sol. */
function dibujarNubes(): CanvasRenderingContext2D {
  const W = 2048;
  const H = 400; // De 0 a 70 grados de altura.
  const ctx = lienzo(W, H);
  const img = ctx.createImageData(W, H);
  const ruido = crearRuido(31);
  const capa = (x: number, z: number) => ruido.fractal(x * 0.55, z * 1.5, 5);
  for (let j = 0; j < H; j++) {
    const alt = ((H - 0.5 - j) / H) * 70 * (Math.PI / 180);
    const dy = Math.sin(alt);
    const plano = Math.cos(alt) / (dy + 0.09);
    // Cerca del horizonte se funden con la bruma.
    const bruma = Math.min(1, alt / 0.1);
    for (let i = 0; i < W; i++) {
      const a = (i / W - 0.5) * Math.PI * 2;
      const [dx, dz] = [Math.cos(a), Math.sin(a)];
      const [x, z] = [dx * plano, dz * plano];
      const n = capa(x, z);
      const d = Math.min(1, Math.max(0, (n - 0.47) / 0.2));
      if (d <= 0) continue;
      const densidad = d * d * (3 - 2 * d);
      const cos = (dx * DIRECCION_SOL.x + dz * DIRECCION_SOL.z) * Math.cos(alt) + dy * DIRECCION_SOL.y;
      const cerca = Math.max(0, cos) ** 6;
      // Luz: cuánta menos nube hay un poco más hacia el sol.
      const luz = Math.min(1, Math.max(0, 0.45 + (n - capa(x + DIRECCION_SOL.x * 0.22, z + DIRECCION_SOL.z * 0.22)) * 5 + (1 - densidad) * 0.35));
      const k = (i + j * W) * 4;
      const l = luz * (0.55 + cerca * 0.45);
      img.data[k] = 84 + l * (171);
      img.data[k + 1] = 58 + l * (92 + cerca * 70);
      img.data[k + 2] = 104 - l * 10 + cerca * 14;
      img.data[k + 3] = 255 * densidad * 0.86 * bruma;
    }
  }
  ctx.putImageData(img, 0, 0);
  return ctx;
}

function dibujarCielo(): { cielo: THREE.CanvasTexture; reflejo: THREE.CanvasTexture } {
  const W = 4096;
  const H = 2048;
  const ctx = lienzo(W, H);
  const azar = crearAzar(7);
  const y = (grados: number) => (0.5 - grados / 180) * H;
  const cielo = ctx.createLinearGradient(0, 0, 0, H / 2);
  const tonos: [number, string][] = [
    [0, '#101738'], [0.35, '#232a5c'], [0.6, '#4c3a78'], [0.76, '#94507f'], [0.87, '#d96f66'], [0.95, '#f6a15e'], [1, '#ffc887'],
  ];
  for (const [p, c] of tonos) cielo.addColorStop(p, c);
  ctx.fillStyle = cielo;
  ctx.fillRect(0, 0, W, H / 2);
  const suelo = ctx.createLinearGradient(0, H / 2, 0, H);
  suelo.addColorStop(0, '#c97a58');
  suelo.addColorStop(0.15, '#4a3340');
  suelo.addColorStop(1, '#1b1a26');
  ctx.fillStyle = suelo;
  ctx.fillRect(0, H / 2, W, H / 2);

  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(255,245,230,${0.12 + azar() * 0.5})`;
    ctx.fillRect(azar() * W, azar() * H * 0.27, 2, 2);
  }

  // El frente de la carretera (-Z) cae en u = 0,25.
  const xs = (0.25 - SOL.giro / 360) * W;
  const ys = y(SOL.altura);
  const halo = (r: number, c: string) => {
    const g = ctx.createRadialGradient(xs, ys, 0, xs, ys, r);
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(xs - r, ys - r, r * 2, Math.min(r * 2, H / 2 - ys + r));
  };
  halo(900, 'rgba(255,165,90,.5)');
  halo(320, 'rgba(255,205,130,.6)');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(dibujarNubes().canvas, 0, y(70), W, H / 2 - y(70));
  halo(170, 'rgba(255,225,160,.75)');
  halo(62, 'rgba(255,246,215,.95)');
  ctx.fillStyle = '#fffdf2';
  ctx.beginPath(); ctx.arc(xs, ys, 23, 0, 7); ctx.fill();

  // Los reflejos usan una copia pequeña: con la grande gastaban demasiada memoria gráfica.
  const pequeno = lienzo(512, 256);
  pequeno.drawImage(ctx.canvas, 0, 0, 512, 256);
  const [grande, reflejo] = [textura(ctx), textura(pequeno)];
  // Sin copias reducidas: el cielo siempre se ve ampliado.
  grande.generateMipmaps = false;
  grande.minFilter = THREE.LinearFilter;
  reflejo.mapping = THREE.EquirectangularReflectionMapping;
  return { cielo: grande, reflejo };
}

/** Pie de las sierras: por debajo del mar aunque la carretera esté en lo más alto. */
const BASE = -70;

/** Sierras lejanas: siluetas en varias capas, más claras cuanto más lejos. */
function sierras(): THREE.Group {
  const grupo = new THREE.Group();
  const capas = [
    { r: 1500, alto: 120, color: 0xb56a6c, semilla: 3 },
    { r: 1250, alto: 78, color: 0x8a4f66, semilla: 11 },
    { r: 1000, alto: 44, color: 0x5d3a55, semilla: 23 },
  ];
  for (const { r, alto, color, semilla } of capas) {
    const azar = crearAzar(semilla);
    const fases = Array.from({ length: 6 }, () => azar() * 6.28);
    const p: number[] = [];
    const punto = (i: number): [number, number, number] => {
      const a = -1.5 + (i / 160) * 3.1;
      const n = Math.abs(Math.sin(a * 5 + fases[0]!)) * 0.5 + Math.abs(Math.sin(a * 11 + fases[1]!)) * 0.3
        + Math.abs(Math.sin(a * 27 + fases[2]!)) * 0.14 + Math.abs(Math.sin(a * 61 + fases[3]!)) * 0.06;
      // Solo hay sierra a la derecha y un hueco para el sol sobre el mar.
      const lado = THREE.MathUtils.smoothstep(a, -0.12, 0.35);
      return [Math.sin(a) * r, BASE + (alto * (0.25 + n) - 20 - BASE) * lado, -Math.cos(a) * r];
    };
    for (let i = 0; i < 160; i++) {
      const [x1, y1, z1] = punto(i);
      const [x2, y2, z2] = punto(i + 1);
      p.push(x1, BASE, z1, x2, BASE, z2, x1, y1, z1, x2, BASE, z2, x2, y2, z2, x1, y1, z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    grupo.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, fog: false })));
  }
  return grupo;
}

/** Horizonte fotografiado, en una banda alrededor: edificios lejanos o laderas de abetos. */
function horizonte(radio: number, alto: number, url: string): THREE.Mesh {
  const g = new THREE.CylinderGeometry(radio, radio, alto, 64, 1, true).scale(-1, 1, 1);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: foto(url, { repetir: true }), transparent: true, fog: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  m.position.y = alto / 2 - 45;
  m.renderOrder = -1;
  return m;
}

/** Cielo fotografiado, de lo más alto a 6 grados bajo el horizonte. En la foto el sol está justo al frente. */
function cieloReal(url: string): THREE.Mesh {
  const g = new THREE.SphereGeometry(1880, 64, 32, 0, Math.PI * 2, 0, (96 / 180) * Math.PI).scale(1, 1, -1);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: foto(url, { reducidas: false }), transparent: true, side: THREE.DoubleSide, forceSinglePass: true, fog: false, depthWrite: false }));
  m.rotation.y = THREE.MathUtils.degToRad(SOL.giro);
  m.renderOrder = -2.5;
  m.frustumCulled = false;
  return m;
}

export class Atardecer {
  readonly sol: THREE.DirectionalLight;
  /** Hacia dónde queda el sol ahora, según el rumbo de la carretera. */
  readonly direccionSol = DIRECCION_SOL.clone();
  private readonly lejano = new THREE.Group();
  private readonly boveda: THREE.MeshBasicMaterial;
  private readonly cieloDibujado: THREE.Mesh;
  private readonly disco: THREE.Mesh;
  private readonly discoSol: THREE.MeshBasicMaterial;
  private readonly cielo: THREE.HemisphereLight;
  private readonly niebla: THREE.Fog;
  private readonly sierras: THREE.Group;
  private readonly fondos: { malla: THREE.Mesh; zona: Zona }[];
  private readonly parcial = new THREE.Color();
  private readonly eje = new THREE.Vector3(0, 1, 0);

  constructor(private readonly escena: THREE.Scene) {
    const { cielo, reflejo } = dibujarCielo();
    // Una esfera, y no `background`: el motor convertiría la imagen en un cubo enorme y más borroso.
    this.boveda = new THREE.MeshBasicMaterial({ map: cielo, side: THREE.DoubleSide, fog: false, depthWrite: false });
    const boveda = new THREE.Mesh(new THREE.SphereGeometry(1900, 64, 48).scale(1, 1, -1), this.boveda);
    // Al final de lo opaco: donde ya hay algo delante no se vuelve a pintar.
    boveda.renderOrder = 5;
    boveda.frustumCulled = false;
    this.cieloDibujado = boveda;
    this.lejano.add(boveda);
    // El disco del sol, más intenso de lo que cabe en una imagen normal.
    this.discoSol = new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,238,200,1)', 'rgba(255,190,110,0)', 0.17), color: new THREE.Color(2.4, 2.2, 1.8),
      transparent: true, blending: THREE.AdditiveBlending, fog: false, depthWrite: false,
    });
    const disco = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), this.discoSol);
    disco.position.copy(DIRECCION_SOL).multiplyScalar(1800);
    disco.lookAt(0, 0, 0);
    disco.renderOrder = -2;
    this.disco = disco;
    this.lejano.add(disco);
    escena.environment = reflejo;
    this.niebla = new THREE.Fog(0xffffff, 60, 500);
    escena.fog = this.niebla;
    this.sierras = sierras();
    this.sierras.traverse((o) => { o.renderOrder = 4; });
    this.fondos = [
      { malla: cieloReal(cieloCiudad), zona: 'ciudad' }, { malla: cieloReal(cieloBosque), zona: 'bosque' },
      { malla: horizonte(960, 260, horizonteCiudad), zona: 'ciudad' }, { malla: horizonte(950, 250, horizonteBosque), zona: 'bosque' },
    ];
    this.lejano.add(this.sierras, ...this.fondos.map((f) => f.malla));
    escena.add(this.lejano);
    this.cielo = new THREE.HemisphereLight();
    escena.add(this.cielo);
    // La luz va más alta que el sol dibujado para que las sombras no sean interminables.
    this.sol = new THREE.DirectionalLight(0xffb070, 3.2);
    this.sol.position.set(-14, 20, -34);
    this.sol.target.position.set(0, 0, -8);
    const s = this.sol.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -22; s.camera.right = 22; s.camera.top = 26; s.camera.bottom = -26;
    s.camera.near = 1; s.camera.far = 170;
    s.bias = -0.0004;
    s.normalBias = 0.05;
    escena.add(this.sol, this.sol.target);
    this.ambientar({ costa: 1, ciudad: 0, bosque: 0 });
  }

  /** Mezcla la luz, la niebla y el horizonte de los ambientes que tocan ahora. */
  ambientar(p: Pesos) {
    const zonas = (Object.keys(AIRE) as Zona[]).filter((z) => p[z] > 0);
    const color = (destino: THREE.Color, k: 'niebla' | 'cielo' | 'sol' | 'alto' | 'bajo') => {
      destino.setRGB(0, 0, 0);
      for (const z of zonas) destino.add(this.parcial.set(AIRE[z][k]).multiplyScalar(p[z]));
    };
    const numero = (k: 'cerca' | 'lejos' | 'brilloCielo' | 'fuerza' | 'relleno' | 'reflejos') => zonas.reduce((t, z) => t + AIRE[z][k] * p[z], 0);
    color(this.niebla.color, 'niebla');
    this.niebla.near = numero('cerca');
    this.niebla.far = numero('lejos');
    color(this.boveda.color, 'cielo');
    // En la ciudad el sol ya se ha puesto.
    this.discoSol.color.setRGB(2.4, 2.2, 1.8).multiplyScalar(p.costa + p.bosque * 0.55);
    this.boveda.color.multiplyScalar(numero('brilloCielo'));
    color(this.sol.color, 'sol');
    this.sol.intensity = numero('fuerza');
    color(this.cielo.color, 'alto');
    color(this.cielo.groundColor, 'bajo');
    this.cielo.intensity = numero('relleno');
    this.escena.environmentIntensity = numero('reflejos');
    this.sierras.visible = p.costa > 0;
    this.cieloDibujado.visible = p.costa > 0;
    this.disco.visible = p.ciudad < 1;
    // Sin sol directo no hay sombras que calcular: la ciudad se ahorra ese trabajo.
    this.sol.shadow.autoUpdate = p.ciudad < 1;
    this.sol.shadow.intensity = 1 - p.ciudad;
    for (const { malla, zona } of this.fondos) {
      malla.visible = p[zona] > 0;
      (malla.material as THREE.MeshBasicMaterial).opacity = p[zona];
    }
  }

  /** En las curvas es el paisaje lejano, con su luz, el que gira alrededor del coche. */
  orientar(rumbo: number) {
    this.lejano.rotation.y = rumbo;
    this.escena.environmentRotation.y = rumbo;
    this.direccionSol.copy(DIRECCION_SOL).applyAxisAngle(this.eje, rumbo);
    // Bien arriba, para que quepan bajo ella las copas de los árboles y también den sombra.
    this.sol.position.set(-14, 20, -26).multiplyScalar(2.5).applyAxisAngle(this.eje, rumbo).add(this.sol.target.position);
  }
}
