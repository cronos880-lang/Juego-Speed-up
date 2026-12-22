import * as THREE from 'three/webgpu';
import { lienzo, textura } from '../nucleo/geometria';
import { crearAzar } from '../nucleo/util';

export const NIEBLA = 0xe08a62;
/** Dirección del sol en el cielo, en grados a la izquierda del frente y de altura. */
const SOL = { giro: 9, altura: 5.5 };

function dibujarCielo(): { cielo: THREE.CanvasTexture; reflejo: THREE.CanvasTexture } {
  const W = 2048;
  const H = 1024;
  const ctx = lienzo(W, H);
  const azar = crearAzar(7);
  const y = (grados: number) => (0.5 - grados / 180) * H;
  const cielo = ctx.createLinearGradient(0, 0, 0, H / 2);
  const tonos: [number, string][] = [
    [0, '#141a3d'], [0.35, '#2b2a5e'], [0.6, '#5d3d78'], [0.78, '#a9527a'], [0.89, '#e47660'], [0.96, '#fba85f'], [1, '#ffc47a'],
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

  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(255,245,230,${0.15 + azar() * 0.5})`;
    ctx.fillRect(azar() * W, azar() * H * 0.27, 1.4, 1.4);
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
  halo(420, 'rgba(255,170,90,.55)');
  halo(150, 'rgba(255,215,140,.75)');

  // Nubes: franjas finas, encendidas por debajo cerca del sol.
  for (let i = 0; i < 95; i++) {
    const altura = 4 + azar() ** 1.5 * 38;
    const cx = azar() * W;
    const cy = y(altura);
    const largo = 50 + azar() * 210;
    const cerca = Math.max(0, 1 - Math.abs(cx - xs) / 620);
    for (let k = 0; k < 7; k++) {
      const px = cx + (azar() - 0.5) * largo;
      const rx = largo * (0.25 + azar() * 0.35);
      const ry = 2 + azar() * 6;
      ctx.fillStyle = `rgba(74,48,92,${0.1 + azar() * 0.1})`;
      ctx.beginPath(); ctx.ellipse(px, cy, rx, ry, 0, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(255,${150 + cerca * 60},${110 + cerca * 30},${0.08 + cerca * 0.16})`;
      ctx.beginPath(); ctx.ellipse(px, cy + ry * 0.7, rx * 0.9, ry * 0.45, 0, 0, 7); ctx.fill();
    }
  }
  halo(40, 'rgba(255,240,200,.9)');
  ctx.fillStyle = '#fffbe8';
  ctx.beginPath(); ctx.arc(xs, ys, 15, 0, 7); ctx.fill();

  // Los reflejos usan una copia pequeña: con la grande gastaban unos 80 MB de memoria gráfica.
  const pequeno = lienzo(512, 256);
  pequeno.drawImage(ctx.canvas, 0, 0, 512, 256);
  const [grande, reflejo] = [textura(ctx), textura(pequeno)];
  grande.mapping = reflejo.mapping = THREE.EquirectangularReflectionMapping;
  return { cielo: grande, reflejo };
}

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
      return [Math.sin(a) * r, -20 + alto * (0.25 + n) * lado, -Math.cos(a) * r];
    };
    for (let i = 0; i < 160; i++) {
      const [x1, y1, z1] = punto(i);
      const [x2, y2, z2] = punto(i + 1);
      p.push(x1, -20, z1, x2, -20, z2, x1, y1, z1, x2, -20, z2, x2, y2, z2, x1, y1, z1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    grupo.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, fog: false })));
  }
  return grupo;
}

export class Atardecer {
  readonly sol: THREE.DirectionalLight;

  constructor(escena: THREE.Scene) {
    const { cielo, reflejo } = dibujarCielo();
    escena.background = cielo;
    escena.environment = reflejo;
    escena.environmentIntensity = 0.75;
    escena.backgroundIntensity = 1.12;
    escena.fog = new THREE.Fog(NIEBLA, 60, 500);
    escena.add(sierras());
    escena.add(new THREE.HemisphereLight(0xb7a0d8, 0x6b4a3c, 0.9));
    // La luz va más alta que el sol dibujado para que las sombras no sean interminables.
    this.sol = new THREE.DirectionalLight(0xffb070, 3.2);
    this.sol.position.set(-14, 20, -34);
    this.sol.target.position.set(0, 0, -8);
    const s = this.sol.shadow;
    s.mapSize.set(1024, 1024);
    s.camera.left = -22; s.camera.right = 22; s.camera.top = 26; s.camera.bottom = -26;
    s.camera.near = 1; s.camera.far = 110;
    s.bias = -0.0012;
    s.normalBias = 0.05;
    escena.add(this.sol, this.sol.target);
  }
}
