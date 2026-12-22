import * as THREE from 'three/webgpu';
import { CARRERA, CARRETERA } from '../datos/ajustes';
import { caja, lienzo, mancha, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar, modulo } from '../nucleo/util';

const DETRAS = 40;
const DELANTE = 560;
const LARGO = DETRAS + DELANTE;
/** Periodo del dibujo del asfalto: la carretera se desplaza y vuelve a empezar sin que se note. */
const TRAMO = 24;
const TRAMO_TERRENO = 280;

function dibujarAsfalto(): THREE.CanvasTexture {
  const W = 1024;
  const H = 1024;
  const ctx = lienzo(W, H);
  const azar = crearAzar(5);
  const ancho = CARRETERA.bordeAsfalto * 2;
  const px = (m: number) => ((m + CARRETERA.bordeAsfalto) / ancho) * W;
  const py = (m: number) => (m / TRAMO) * H;
  ctx.fillStyle = '#3a3840';
  ctx.fillRect(0, 0, W, H);
  // Rodadas más oscuras en cada carril.
  for (const c of [...CARRETERA.carrilesPropios, ...CARRETERA.carrilesContrarios]) {
    for (const d of [-0.8, 0.8]) {
      const g = ctx.createLinearGradient(px(c + d - 0.55), 0, px(c + d + 0.55), 0);
      g.addColorStop(0, 'rgba(18,17,22,0)');
      g.addColorStop(0.5, 'rgba(18,17,22,.42)');
      g.addColorStop(1, 'rgba(18,17,22,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px(c + d - 0.55), 0, px(1.1) - px(0), H);
    }
  }
  for (let i = 0; i < 42000; i++) {
    const v = azar() < 0.5 ? 0 : 190;
    ctx.fillStyle = `rgba(${v},${v},${v},${azar() * 0.11})`;
    ctx.fillRect(azar() * W, azar() * H, 1 + azar() * 1.6, 1 + azar() * 2.6);
  }
  const linea = (x: number, grosor: number, color: string, tramos: [number, number][]) => {
    ctx.fillStyle = color;
    for (const [a, b] of tramos) ctx.fillRect(px(x - grosor / 2), py(a), px(grosor) - px(0), py(b) - py(a));
  };
  const todo: [number, number][] = [[0, TRAMO]];
  const discontinua: [number, number][] = [[2, 6], [14, 18]];
  const borde = CARRETERA.anchoCarril * 2;
  linea(-borde, 0.18, '#e9e4d8', todo);
  linea(borde, 0.18, '#e9e4d8', todo);
  linea(-CARRETERA.anchoCarril, 0.15, '#e9e4d8', discontinua);
  linea(CARRETERA.anchoCarril, 0.15, '#e9e4d8', discontinua);
  linea(-0.17, 0.14, '#f2b632', todo);
  linea(0.17, 0.14, '#f2b632', todo);
  const t = textura(ctx);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, LARGO / TRAMO);
  t.anisotropy = 8;
  return t;
}

/** Altura del terreno a la derecha; se repite cada TRAMO_TERRENO metros. */
function altura(x: number, z: number): number {
  const a = (z / TRAMO_TERRENO) * Math.PI * 2;
  const d = Math.max(0, x - 15);
  const onda = Math.sin(a * 2 + x * 0.05) * 0.5 + Math.sin(a * 5 + x * 0.11) * 0.28 + Math.sin(a * 9 - x * 0.17) * 0.16;
  return -0.12 + d * 0.13 + onda * Math.min(d * 0.16, 9);
}

function crearTerreno(): THREE.BufferGeometry {
  const xs = [12, 13.5, 16, 20, 26, 34, 45, 60, 80, 110, 150, 210, 300];
  const pasos = 40;
  const p: number[] = [];
  const c: number[] = [];
  const azar = crearAzar(9);
  const tonos = [0x6e5a3c, 0x7c6440, 0x5f5a38, 0x86683f].map((h) => new THREE.Color(h));
  const dz = TRAMO_TERRENO / pasos;
  const triangulo = (...puntos: [number, number][]) => {
    const t = tonos[Math.floor(azar() * tonos.length)]!;
    const luz = 0.85 + azar() * 0.25;
    for (const [x, z] of puntos) {
      p.push(x, altura(x, z), z);
      c.push(t.r * luz, t.g * luz, t.b * luz);
    }
  };
  for (let i = 0; i < pasos; i++) {
    for (let j = 0; j < xs.length - 1; j++) {
      const [x1, x2, z1, z2] = [xs[j]!, xs[j + 1]!, i * dz, (i + 1) * dz];
      triangulo([x1, z1], [x1, z2], [x2, z1]);
      triangulo([x2, z1], [x1, z2], [x2, z2]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}

function crearPalmera(): THREE.BufferGeometry {
  const piezas: THREE.BufferGeometry[] = [];
  const curva = (t: number) => t * t * 0.9;
  for (let i = 0; i < 5; i++) {
    const g = new THREE.CylinderGeometry(0.16 - i * 0.015, 0.2 - i * 0.015, 1.5, 6, 1, true);
    g.rotateZ(-(curva((i + 1) / 5) - curva(i / 5)) / 1.4).translate(curva((i + 0.5) / 5), 0.7 + i * 1.4, 0);
    piezas.push(pintar(g, i % 2 ? 0x5b4130 : 0x6a4c37));
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const caida = 0.5 + (i % 3) * 0.25;
    const p: number[] = [];
    const q = (r: number, lado: number): [number, number, number] => {
      const w = Math.sin(Math.min(r / 2.9, 1) * Math.PI * 0.9 + 0.2) * 0.42 * lado;
      return [0.9 + Math.cos(a) * r - Math.sin(a) * w, 7.05 + r * 0.32 - r * r * 0.17 * caida - Math.abs(lado) * 0.12, Math.sin(a) * r + Math.cos(a) * w];
    };
    for (let k = 0; k < 4; k++) {
      const [r1, r2] = [k * 0.75, (k + 1) * 0.75];
      for (const l of [-1, 1]) p.push(...q(r1, 0), ...q(r1, l), ...q(r2, 0), ...q(r2, 0), ...q(r1, l), ...q(r2, l));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    piezas.push(pintar(g, i % 2 ? 0x3d5a34 : 0x2f4a2c));
  }
  return unir(piezas);
}

function crearArbusto(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  g.scale(1, 0.65, 1);
  return unir([pintar(g, 0x4a5531), pintar(new THREE.IcosahedronGeometry(0.6, 0).translate(0.8, 0, 0.3), 0x586035)]);
}

/** Objetos repetidos a los lados, colocados siempre igual para cada posición de la carretera. */
class Fila {
  readonly malla: THREE.InstancedMesh;
  private base = Number.NaN;
  private readonly m = new THREE.Matrix4();

  constructor(
    geometria: THREE.BufferGeometry, material: THREE.Material, private readonly separacion: number,
    private readonly colocar: (indice: number, m: THREE.Matrix4, azar: () => number) => void, alcance = DELANTE,
  ) {
    this.malla = new THREE.InstancedMesh(geometria, material, Math.ceil((alcance + DETRAS) / separacion) + 1);
    this.malla.frustumCulled = false;
  }

  actualizar(s: number) {
    const base = Math.floor((s - DETRAS) / this.separacion);
    if (base !== this.base) {
      this.base = base;
      for (let i = 0; i < this.malla.count; i++) {
        const indice = base + i;
        this.colocar(indice, this.m.identity(), crearAzar(indice * 7919 + 13));
        this.m.elements[14]! -= i * this.separacion;
        this.malla.setMatrixAt(i, this.m);
      }
      this.malla.instanceMatrix.needsUpdate = true;
    }
    this.malla.position.z = s - base * this.separacion;
  }
}

export class Carretera {
  readonly grupo = new THREE.Group();
  private readonly asfalto: THREE.Mesh;
  private readonly terreno = new THREE.Group();
  private readonly mar: THREE.Mesh;
  private readonly filas: Fila[] = [];
  private readonly arco: THREE.Group;

  constructor() {
    const g = new THREE.PlaneGeometry(CARRETERA.bordeAsfalto * 2, LARGO).rotateX(-Math.PI / 2);
    this.asfalto = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: dibujarAsfalto(), roughness: 0.62, metalness: 0.05 }));
    this.asfalto.receiveShadow = true;
    this.grupo.add(this.asfalto);

    // Arcenes de tierra, desde el asfalto hasta más allá de la valla.
    const tierra = new THREE.MeshStandardMaterial({ color: 0x7a5f45, roughness: 1 });
    for (const lado of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5, LARGO).rotateX(-Math.PI / 2), tierra);
      m.position.set(lado * (CARRETERA.bordeAsfalto + 2.5), -0.03, -(DELANTE - DETRAS) / 2);
      m.receiveShadow = true;
      this.grupo.add(m);
    }

    const suelo = crearTerreno();
    const matSuelo = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(suelo, matSuelo);
      m.position.z = -i * TRAMO_TERRENO;
      m.frustumCulled = false;
      this.terreno.add(m);
    }
    this.grupo.add(this.terreno, this.crearAcantilado());
    this.mar = this.crearMar();
    this.grupo.add(this.mar);
    this.crearFilas();
    this.arco = this.crearArco();
    this.grupo.add(this.arco);
  }

  private crearAcantilado(): THREE.Mesh {
    const g = new THREE.PlaneGeometry(9, LARGO).rotateX(-Math.PI / 2).rotateZ(0.95);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5a4238, roughness: 1 }));
    m.position.set(-16.5, -3.7, -(DELANTE - DETRAS) / 2);
    return m;
  }

  private crearMar(): THREE.Mesh {
    const N = 256;
    const ctx = lienzo(N, N);
    const img = ctx.createImageData(N, N);
    const h = (x: number, y: number) => {
      const [u, v] = [(x / N) * 6.2832, (y / N) * 6.2832];
      return Math.sin(u * 3 + Math.sin(v * 2) * 1.4) + 0.6 * Math.sin(v * 7 + Math.sin(u * 4)) + 0.4 * Math.sin(u * 11 + v * 9) + 0.25 * Math.sin(v * 21 - u * 13);
    };
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = (y * N + x) * 4;
        img.data[i] = 128 + (h(x - 1, y) - h(x + 1, y)) * 90;
        img.data[i + 1] = 128 + (h(x, y - 1) - h(x, y + 1)) * 90;
        img.data[i + 2] = 255;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const normal = textura(ctx, false);
    normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
    normal.repeat.set(1800 / 40, 1800 / 40);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x31405e, roughness: 0.22, metalness: 0.55, normalMap: normal, normalScale: new THREE.Vector2(0.5, 0.5), fog: false }),
    );
    m.position.set(-918, -7, -750);
    return m;
  }

  private crearFilas() {
    const solido = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 });
    const anadir = (f: Fila, sombra = false) => {
      f.malla.castShadow = sombra;
      this.filas.push(f);
      this.grupo.add(f.malla);
    };
    const v = CARRETERA.valla;

    // Quitamiedos: un módulo de 8 m por instancia, con postes y captafaros.
    const modulos: THREE.BufferGeometry[] = [];
    for (const l of [-1, 1]) {
      modulos.push(pintar(caja(0.07, 0.13, 8, l * (v + 0.06), 0.72, -4), 0xb9bcc4));
      modulos.push(pintar(caja(0.04, 0.12, 8, l * (v + 0.12), 0.6, -4), 0x7d808a));
      modulos.push(pintar(caja(0.07, 0.13, 8, l * (v + 0.06), 0.48, -4), 0xb9bcc4));
      for (const z of [-2, -6]) modulos.push(pintar(caja(0.12, 0.85, 0.14, l * (v + 0.2), 0.35, z), 0x74767e));
    }
    anadir(new Fila(unir(modulos), metal, 8, () => {}, 440));
    const captafaros = unir([
      pintar(caja(0.05, 0.07, 0.06, v + 0.02, 0.84, -4), 0xffc25a, 1.6), pintar(caja(0.05, 0.07, 0.06, -v - 0.02, 0.84, -4), 0xff5a3c, 1.6),
    ]);
    anadir(new Fila(captafaros, new THREE.MeshBasicMaterial({ vertexColors: true }), 16, () => {}, 300));

    // Farolas alternas, con su charco de luz en el asfalto.
    const farola = unir([
      pintar(new THREE.CylinderGeometry(0.07, 0.13, 9, 6).translate(0, 4.5, 0), 0x4a4c57),
      pintar(caja(3.2, 0.09, 0.12, -1.5, 9, 0), 0x4a4c57), pintar(caja(0.95, 0.12, 0.34, -2.9, 8.96, 0), 0x33353e),
    ]);
    const ladoFarola = (i: number, m: THREE.Matrix4) => {
      if (modulo(i, 2)) m.makeTranslation(v + 1, 0, 0); else m.makeRotationY(Math.PI).setPosition(-v - 1, 0, 0);
    };
    anadir(new Fila(farola, metal, 30, ladoFarola));
    anadir(new Fila(
      pintar(caja(0.8, 0.05, 0.28, -2.9, 8.88, 0), 0xffd9a0, 3.2), new THREE.MeshBasicMaterial({ vertexColors: true }), 30, ladoFarola,
    ));
    const luz = new THREE.PlaneGeometry(13, 17).rotateX(-Math.PI / 2).translate(-4.4, 0.02, 0);
    anadir(new Fila(luz, new THREE.MeshBasicMaterial({
      map: mancha('rgba(255,190,110,.34)', 'rgba(255,170,90,0)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }), 30, ladoFarola, 260));

    const giro = new THREE.Matrix4();
    anadir(new Fila(crearPalmera(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), 15, (i, m, azar) => {
      const izquierda = azar() < 0.4;
      const x = izquierda ? -v - 1.6 - azar() * 0.8 : 15.5 + azar() * 16;
      const e = 0.8 + azar() * 0.5;
      m.makeScale(e, e, e).premultiply(giro.makeRotationY(azar() * 6.28));
      const z = -azar() * 11;
      // El terreno se repite: la altura se toma en la misma posición de su dibujo.
      m.setPosition(x, izquierda ? -0.2 : altura(x, modulo(-(i * 15) + z, TRAMO_TERRENO)) - 0.1, z);
    }), true);
    anadir(new Fila(crearArbusto(), solido, 7, (i, m, azar) => {
      const x = 14.5 + azar() ** 2 * 32;
      const e = 0.4 + azar() * 0.9;
      const z = -azar() * 6;
      m.makeScale(e, e, e).premultiply(giro.makeRotationY(azar() * 6.28));
      m.setPosition(x, altura(x, modulo(-(i * 7) + z, TRAMO_TERRENO)), z);
    }, 320));
  }

  private crearArco(): THREE.Group {
    const g = new THREE.Group();
    const v = CARRETERA.valla + 0.9;
    g.add(new THREE.Mesh(unir([
      pintar(caja(0.5, 7.4, 0.5, -v, 3.7, 0), 0x2b2d38), pintar(caja(0.5, 7.4, 0.5, v, 3.7, 0), 0x2b2d38),
      pintar(caja(v * 2, 1.5, 0.4, 0, 6.9, 0), 0x1d1f29),
    ]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 })));
    const ctx = lienzo(1024, 64);
    ctx.fillStyle = '#ff5a1f';
    ctx.fillRect(0, 0, 1024, 64);
    ctx.fillStyle = '#fff';
    ctx.font = 'italic 700 50px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const x of [205, 512, 819]) ctx.fillText('CONTROL', x, 34);
    const cartel = new THREE.Mesh(new THREE.PlaneGeometry(v * 2 - 1, 1.3), new THREE.MeshBasicMaterial({ map: textura(ctx) }));
    cartel.position.set(0, 6.9, 0.22);
    const linea = new THREE.Mesh(new THREE.PlaneGeometry(CARRETERA.bordeAsfalto * 2, 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff7a35 }));
    linea.position.y = 0.015;
    g.add(cartel, linea);
    return g;
  }

  actualizar(s: number, siguienteControl: number, tiempo: number) {
    this.asfalto.position.z = -(DELANTE - DETRAS) / 2 + modulo(s, TRAMO);
    this.terreno.position.z = modulo(s, TRAMO_TERRENO);
    const normal = (this.mar.material as THREE.MeshStandardMaterial).normalMap!;
    normal.offset.set(modulo(tiempo * 0.012, 1), modulo(s / 40 + tiempo * 0.02, 1));
    for (const f of this.filas) f.actualizar(s);
    // Si aún se ve el control recién pasado o el siguiente, se dibuja el más cercano por delante.
    const d = siguienteControl - s;
    const anterior = d - CARRERA.distanciaControl;
    this.arco.position.z = anterior > -14 && siguienteControl > CARRERA.distanciaControl ? -anterior : -d;
    this.arco.visible = d < DELANTE || anterior > -14;
  }
}
