import * as THREE from 'three/webgpu';
import { attribute, float, floor, fwidth, hash, max, mix, smoothstep, step, texture, uv, vec3, vertexColor } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { enTunel, pesos } from '../ambiente/zonas';
import { CARRETERA } from '../datos/ajustes';
import { caja, lienzo, pintar, textura, unir } from '../nucleo/geometria';
import { crearAzar, mezclar, modulo } from '../nucleo/util';
import { COSTA } from '../trazado/trazado';
import { copaHoja, racimoHojas, tronco } from './arboles';
import { type Anadir, Fila, quitar } from './fila';

/** Ancho de la ventana y alto del piso, en metros. */
const [VENTANA, PISO] = [3.1, 3.4];
const BAJOS = 4.6;
/** Metros de calle que ocupa cada edificio, contando los dos lados. */
const PARCELA = 15;
const FACHADA = 17.6;
/** Partes en que se divide cada pared a lo largo de la calle. */
const CORTES = 4;

type Estilo = 'ladrillo' | 'cristal' | 'hormigon' | 'piedra';
const LISO: Record<Estilo, number> = { ladrillo: 0.9, cristal: 0.22, hormigon: 0.85, piedra: 0.8 };

/** Un módulo de 4×4 ventanas. En verde del segundo dibujo, el hueco que puede encenderse. */
function dibujarFachada(estilo: Estilo): { color: THREE.Texture; luz: THREE.Texture } {
  const N = 1024;
  const C = N / 4;
  const [ctx, luz] = [lienzo(N, N), lienzo(N, N)];
  const azar = crearAzar(estilo.length * 77);
  const muro = { ladrillo: '#6d3f33', cristal: '#2c3644', hormigon: '#8b8780', piedra: '#a99c86' }[estilo];
  ctx.fillStyle = muro;
  ctx.fillRect(0, 0, N, N);
  luz.fillStyle = '#000';
  luz.fillRect(0, 0, N, N);
  if (estilo === 'ladrillo') {
    for (let y = 0; y < N; y += 8) {
      for (let x = (y % 16) - 16; x < N; x += 20) {
        ctx.fillStyle = `hsl(${8 + azar() * 10},${30 + azar() * 12}%,${24 + azar() * 13}%)`;
        ctx.fillRect(x, y, 18.6, 6.6);
      }
    }
  }
  // Suciedad: churretes verticales y manchas suaves.
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${azar() < 0.65 ? '10,10,14' : '235,225,210'},${azar() * 0.05})`;
    ctx.fillRect(azar() * N, azar() * N, 2 + azar() * 14, 30 + azar() * 190);
  }
  for (let f = 0; f < 4; f++) {
    for (let c = 0; c < 4; c++) {
      const [x, y] = [c * C, f * C];
      const [mx, arriba, abajo] = { ladrillo: [66, 48, 52], cristal: [7, 10, 34], hormigon: [20, 66, 62], piedra: [58, 38, 46] }[estilo] as [number, number, number];
      const [w, h] = [C - mx * 2, C - arriba - abajo];
      const [px, py] = [x + mx, y + arriba];
      if (estilo === 'piedra' || estilo === 'ladrillo') {
        ctx.fillStyle = estilo === 'piedra' ? '#c4b69d' : '#b5a68f';
        ctx.fillRect(px - 12, py + h, w + 24, 13);
        ctx.fillRect(px - 9, py - 17, w + 18, 17);
        ctx.fillStyle = 'rgba(0,0,0,.4)';
        ctx.fillRect(px - 10, py + h + 13, w + 20, 7);
      }
      if (estilo === 'hormigon') {
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.fillRect(x, y + C - 10, C, 5);
        ctx.fillRect(x, py - 12, C, 12);
      }
      // Cristal: refleja el cielo por arriba y la calle por abajo.
      const g = ctx.createLinearGradient(0, py, 0, py + h);
      const [a, b] = estilo === 'cristal' ? ['#6f7f9c', '#28323f'] : ['#49546b', '#14171f'];
      g.addColorStop(0, a!); g.addColorStop(1, b!);
      ctx.fillStyle = g;
      ctx.fillRect(px, py, w, h);
      // Interior: techo con lámparas, muebles y, a veces, persiana o cortina.
      const l = luz.createLinearGradient(0, py, 0, py + h);
      l.addColorStop(0, '#fff'); l.addColorStop(0.35, '#c9c9c9'); l.addColorStop(1, '#5a5a5a');
      luz.fillStyle = l;
      luz.fillRect(px, py, w, h);
      for (let k = 0; k < 4; k++) {
        luz.fillStyle = `rgba(0,0,0,${0.25 + azar() * 0.4})`;
        const [mw, mh] = [w * (0.1 + azar() * 0.22), h * (0.15 + azar() * 0.35)];
        luz.fillRect(px + azar() * (w - mw), py + h - mh, mw, mh);
      }
      const persiana = azar();
      if (persiana < 0.55) {
        const alto = h * (0.15 + azar() * 0.5);
        ctx.fillStyle = 'rgba(205,196,180,.55)'; ctx.fillRect(px, py, w, alto);
        luz.fillStyle = 'rgba(70,70,70,.75)'; luz.fillRect(px, py, w, alto);
      } else if (persiana < 0.75) {
        for (const q of [px, px + w * 0.74]) { luz.fillStyle = 'rgba(60,60,60,.7)'; luz.fillRect(q, py, w * 0.26, h); }
      }
      // Marcos.
      ctx.fillStyle = estilo === 'cristal' ? '#1a1f27' : '#25242a';
      luz.fillStyle = '#000';
      const barras: [number, number, number, number][] = [[px, py, w, 5], [px, py + h - 6, w, 6], [px, py, 5, h], [px + w - 5, py, 5, h], [px + w / 2 - 3, py, 6, h]];
      if (estilo !== 'hormigon') barras.push([px, py + h * 0.46, w, 5]);
      for (const k of [ctx, luz]) for (const [bx, by, bw, bh] of barras) k.fillRect(bx, by, bw, bh);
    }
  }
  const [t, m] = [textura(ctx), textura(luz, false)];
  for (const q of [t, m]) { q.wrapS = q.wrapT = THREE.RepeatWrapping; q.anisotropy = 8; }
  return { color: t, luz: m };
}

/** Fachada con ventanas que se encienden al azar, distintas en cada edificio. `uv` cuenta ventanas y pisos. */
function materialFachada(estilo: Estilo): THREE.Material {
  const { color, luz } = dibujarFachada(estilo);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: LISO[estilo], metalness: estilo === 'cristal' ? 0.55 : 0 });
  const p = uv();
  const celda = floor(p);
  // En los cristales de oficinas se encienden plantas enteras; en las viviendas, ventanas sueltas.
  const semilla = attribute<'float'>('semilla', 'float').mul(1187);
  // El número de cada edificio llega interpolado: sin redondear, el azar cambiaría de un punto a otro.
  const azarDe = (n: THREE.Node<'float'>) => hash(n.add(0.5).floor());
  const suerte = azarDe(celda.x.add(celda.y.mul(61)).add(semilla));
  const planta = azarDe(celda.y.mul(17).add(semilla).add(5003));
  const encendidas = estilo === 'cristal' ? step(0.52, planta).mul(0.75).add(0.08) : float(0.36);
  // De lejos cada ventana mide menos que un punto: se usa la media para que no parpadeen.
  const lejos = smoothstep(0.35, 0.95, max(fwidth(p.x), fwidth(p.y)));
  const encendida = mix(step(suerte, encendidas), encendidas, lejos);
  const tono = azarDe(celda.x.mul(7).add(celda.y.mul(131)).add(semilla).add(911));
  const calida = mix(vec3(1, 0.55, 0.22), vec3(1, 0.78, 0.5), tono);
  const fria = mix(vec3(0.75, 0.88, 1), vec3(1, 0.86, 0.62), step(0.4, tono));
  const hueco = texture(luz, p.mul(0.25)).g;
  m.colorNode = texture(color, p.mul(0.25)).rgb.mul(vertexColor().rgb);
  m.emissiveNode = (estilo === 'cristal' ? fria : calida).mul(hueco).mul(encendida).mul(tono.mul(0.7).add(0.5)).mul(vertexColor().a);
  return m;
}

const ROTULOS = ['HOTEL', 'CAFÉ', 'BAR', 'CINE', 'FARMACIA', 'PIZZA', 'MÚSICA', 'LIBROS'];
const NEONES = ['#ff3b5c', '#ffb02e', '#38d6ff', '#c46bff', '#3dff8b', '#ff6a2b', '#ff4fc3', '#5b8cff'];

/** Escaparates: una tira de ocho comercios con toldo, género y rótulo. */
function dibujarComercios(): THREE.CanvasTexture {
  const [W, H] = [2048, 256];
  const ctx = lienzo(W, H);
  const azar = crearAzar(88);
  for (let i = 0; i < 8; i++) {
    const x = i * 256;
    ctx.fillStyle = '#17161b';
    ctx.fillRect(x, 0, 256, H);
    const calido = i % 3 !== 1;
    const escaparate = (ex: number, ey: number, w: number, h: number) => {
      ctx.save();
      ctx.beginPath(); ctx.rect(ex, ey, w, h); ctx.clip();
      // Fondo del local, más claro bajo los focos del techo.
      const g = ctx.createLinearGradient(0, ey, 0, ey + h);
      g.addColorStop(0, calido ? '#8f6438' : '#7b8f9d'); g.addColorStop(0.45, calido ? '#6a4526' : '#526472'); g.addColorStop(1, calido ? '#2e1d13' : '#222b33');
      ctx.fillStyle = g;
      ctx.fillRect(ex, ey, w, h);
      for (let k = 0; k < w / 34; k++) {
        const fx = ex + 17 + k * 34;
        const foco = ctx.createRadialGradient(fx, ey + 8, 1, fx, ey + 26, 58);
        foco.addColorStop(0, calido ? 'rgba(255,236,196,1)' : 'rgba(240,248,255,1)'); foco.addColorStop(0.12, calido ? 'rgba(255,205,135,.6)' : 'rgba(205,228,250,.55)'); foco.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = foco;
        ctx.fillRect(ex, ey, w, h);
      }
      // Estantes con género en tonos apagados.
      for (let e = 0; e < 3; e++) {
        const base = ey + h * (0.42 + e * 0.19);
        for (let q = ex + 4; q < ex + w - 4;) {
          const [gw, gh] = [2 + azar() * 6, 7 + azar() * 13];
          ctx.fillStyle = `hsla(${calido ? 18 + azar() * 28 : 190 + azar() * 40},${12 + azar() * 28}%,${14 + azar() * 38}%,.9)`;
          ctx.fillRect(q, base - gh, gw, gh);
          q += gw + azar() * 5;
        }
        ctx.fillStyle = 'rgba(15,10,8,.75)';
        ctx.fillRect(ex, base, w, 3);
      }
      // Clientes a contraluz.
      for (let k = 0; k < 2; k++) {
        if (azar() < 0.4) continue;
        const [cx, alto] = [ex + 12 + azar() * (w - 24), h * (0.5 + azar() * 0.08)];
        ctx.fillStyle = 'rgba(14,11,14,.93)';
        ctx.beginPath(); ctx.arc(cx, ey + h - alto, 6.5, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.roundRect(cx - 11, ey + h - alto + 7, 22, alto, 8); ctx.fill();
      }
      // Reflejo de la calle en el cristal.
      const brillo = ctx.createLinearGradient(ex, ey, ex + w, ey + h);
      brillo.addColorStop(0.3, 'rgba(180,170,220,0)'); brillo.addColorStop(0.42, 'rgba(180,170,220,.13)'); brillo.addColorStop(0.52, 'rgba(180,170,220,0)');
      ctx.fillStyle = brillo;
      ctx.fillRect(ex, ey, w, h);
      ctx.restore();
    };
    escaparate(x + 12, 78, 164, 156);
    escaparate(x + 190, 78, 54, 172);
    ctx.fillStyle = '#101014';
    for (const q of [66, 120]) ctx.fillRect(x + q, 78, 4, 156);
    ctx.fillRect(x + 215, 78, 4, 172);
    ctx.fillStyle = '#0c0c12';
    ctx.fillRect(x + 8, 14, 240, 56);
    ctx.font = 'italic 700 46px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = NEONES[i]!;
    ctx.shadowBlur = 16;
    ctx.fillStyle = NEONES[i]!;
    ctx.fillText(ROTULOS[i]!, x + 128, 44);
    ctx.fillText(ROTULOS[i]!, x + 128, 44);
    ctx.shadowBlur = 0;
  }
  const t = textura(ctx);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Letrero vertical de neón, colgado de la fachada. */
function dibujarLetrero(texto: string, color: string): THREE.CanvasTexture {
  const ctx = lienzo(64, 384);
  ctx.fillStyle = '#0d0c13';
  ctx.fillRect(0, 0, 64, 384);
  ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = color;
  ctx.shadowBlur = 9;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 52, 372);
  ctx.font = '700 58px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const letras = [...texto];
  letras.forEach((l, i) => ctx.fillText(l, 32, 192 + (i - (letras.length - 1) / 2) * Math.min(68, 350 / letras.length)));
  return textura(ctx);
}

interface Bloque { w: number; h: number; l: number; x?: number; y?: number; z?: number }

/** Caja sin base cuyas paredes cuentan ventanas enteras. La fachada mira hacia -X. */
function paredes({ w, h, l, x = 0, y = 0, z = 0 }: Bloque, tono: THREE.Color): THREE.BufferGeometry {
  const [a, b] = [Math.max(1, Math.round(l / VENTANA)), Math.max(1, Math.round(w / VENTANA))];
  const pisos = Math.max(1, Math.round(h / PISO));
  const [p, n, t, c]: number[][] = [[], [], [], []];
  const cara = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, ventanas: number, desde: number) => {
    // Dividida a lo largo para que siga las curvas sin quedar recta.
    const partes = CORTES;
    for (let i = 0; i < partes; i++) {
      const [q, r] = [i / partes, (i + 1) / partes];
      const punto = (k: number, alto: number) => {
        p!.push(x + x0 + (x1 - x0) * k, y + alto * h, z + z0 + (z1 - z0) * k);
        n!.push(nx, 0, nz);
        t!.push(desde + k * ventanas, alto * pisos + Math.round(y / PISO));
        // La calle ilumina los pisos bajos.
        const f = 1.12 - alto * 0.25;
        c!.push(tono.r * f, tono.g * f, tono.b * f, 1);
      };
      punto(q, 0); punto(r, 0); punto(r, 1); punto(q, 0); punto(r, 1); punto(q, 1);
    }
  };
  const [k, m] = [w / 2, l / 2];
  cara(-k, -m, -k, m, -1, 0, a, 0);
  cara(-k, m, k, m, 0, 1, b, 40);
  cara(k, m, k, -m, 1, 0, a, 80);
  cara(k, -m, -k, -m, 0, -1, b, 120);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p!, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n!, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t!, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c!, 4));
  return g;
}

/** Caja cortada a lo largo, para que siga las curvas igual que las paredes. */
const cajaLarga = (w: number, h: number, l: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, l, 1, 1, CORTES).translate(x, y, z);

/** Cornisas, azotea, depósitos y antenas. */
function remates(bloques: readonly Bloque[], cornisa: number, semilla: number): THREE.BufferGeometry[] {
  const azar = crearAzar(semilla);
  const piezas: THREE.BufferGeometry[] = [];
  for (const { w, h, l, x = 0, y = 0, z = 0 } of bloques) {
    piezas.push(pintar(cajaLarga(w + 0.5, 0.7, l + 0.5, x, y + h + 0.1, z), cornisa));
    piezas.push(pintar(cajaLarga(w - 0.6, 0.12, l - 0.6, x, y + h + 0.5, z), 0x3a383d));
  }
  const { w, h, l, x = 0, y = 0, z = 0 } = bloques.at(-1)!;
  const techo = y + h + 0.5;
  for (let i = 0; i < 3; i++) piezas.push(pintar(caja(1.6 + azar() * 2, 1.2 + azar() * 1.4, 1.6 + azar() * 2, x + (azar() - 0.5) * (w - 5), techo + 0.8, z + (azar() - 0.5) * (l - 5)), 0x5d5b60));
  piezas.push(pintar(caja(3.4, 3, 4, x + w * 0.2, techo + 1.5, z), 0x4b484c));
  if (h < 34) {
    // Depósito de agua de madera, con patas.
    const [dx, dz] = [x - w * 0.22, z - l * 0.24];
    piezas.push(pintar(new THREE.CylinderGeometry(1.5, 1.5, 3, 10).translate(dx, techo + 3.9, dz), 0x5e4433));
    piezas.push(pintar(new THREE.ConeGeometry(1.75, 1.1, 10).translate(dx, techo + 5.9, dz), 0x3f322b));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) piezas.push(pintar(caja(0.14, 2.6, 0.14, dx + a, techo + 1.2, dz + b), 0x33302f));
  } else {
    piezas.push(pintar(new THREE.CylinderGeometry(0.06, 0.16, 11, 5).translate(x, techo + 6.5, z), 0x55545c));
  }
  return piezas;
}

interface Edificio { estilo: Estilo; tono: number; cornisa: number; bloques: Bloque[] }
/** Edificios de primera línea: el fondo mide 20 m y la fachada, casi los 30 de su lado de la parcela. */
const EDIFICIOS: readonly Edificio[] = [
  { estilo: 'ladrillo', tono: 0xffffff, cornisa: 0x8d8070, bloques: [{ w: 20, h: 20.4, l: 27.9, y: BAJOS }] },
  { estilo: 'piedra', tono: 0xf4e8d4, cornisa: 0xb5a78f, bloques: [{ w: 21, h: 27.2, l: 27.9, y: BAJOS }, { w: 15, h: 10.2, l: 18.6, x: 2, y: BAJOS + 27.2 }] },
  { estilo: 'hormigon', tono: 0xe6e6ea, cornisa: 0x77757a, bloques: [{ w: 20, h: 37.4, l: 24.8, y: BAJOS }] },
  { estilo: 'cristal', tono: 0xdfe8ff, cornisa: 0x2c313a, bloques: [{ w: 21, h: 13.6, l: 27.9, y: BAJOS }, { w: 17, h: 47.6, l: 21.7, x: 1.5, y: BAJOS + 13.6 }] },
  { estilo: 'ladrillo', tono: 0xffd9b8, cornisa: 0x9b8a74, bloques: [{ w: 19, h: 13.6, l: 15.5, y: BAJOS, z: 6.5 }, { w: 19, h: 23.8, l: 12.4, y: BAJOS, z: -7.7 }] },
  { estilo: 'piedra', tono: 0xd9d2cf, cornisa: 0x8f8881, bloques: [{ w: 20, h: 44.2, l: 24.8, y: BAJOS }, { w: 13, h: 13.6, l: 15.5, x: 1, y: BAJOS + 44.2 }] },
];
/** Torres de segunda y tercera línea, que forman el perfil de la ciudad. */
const TORRES: readonly Edificio[] = [
  { estilo: 'cristal', tono: 0xc9dbff, cornisa: 0x2a303b, bloques: [{ w: 28, h: 85, l: 27.9 }, { w: 20, h: 34, l: 21.7, y: 85 }] },
  { estilo: 'hormigon', tono: 0xd8d3d0, cornisa: 0x6d6a6d, bloques: [{ w: 26, h: 68, l: 31 }] },
  { estilo: 'piedra', tono: 0xcfc3b8, cornisa: 0x8d8379, bloques: [{ w: 30, h: 54.4, l: 31 }, { w: 21, h: 40.8, l: 21.7, y: 54.4 }, { w: 12, h: 20.4, l: 12.4, y: 95.2 }] },
];

const giro = new THREE.Matrix4();
const ancho = new THREE.Vector3();
const enCiudad = (s: number, margen: number) => pesos(s).ciudad > 0.5 && !enTunel(s, margen);

export function crearCiudad(anadir: Anadir) {
  const solido = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const fachadas = Object.fromEntries((Object.keys(LISO) as Estilo[]).map((e) => [e, materialFachada(e)])) as Record<Estilo, THREE.Material>;
  const v = CARRETERA.valla;

  // Cada parcela elige un edificio; los lados se alternan.
  const enParcela = (variante: number) => (i: number, m: THREE.Matrix4, azar: () => number) => {
    // Dos iguales seguidos cantarían mucho: en cada acera se alternan los tres primeros con los tres últimos.
    const real = Math.floor(azar() * 3) + (modulo(i, 4) < 2 ? 0 : 3);
    if (real !== variante || !enCiudad(i * PARCELA, 34)) return quitar(m);
    const lado = modulo(i, 2) ? 1 : -1;
    const fondo = EDIFICIOS[variante]!.bloques[0]!.w / 2;
    if (lado < 0) m.copy(giro.makeRotationY(Math.PI));
    return void m.setPosition(lado * (FACHADA + fondo), 0.05, 0);
  };
  const comercios = new THREE.MeshBasicMaterial({ map: dibujarComercios(), color: new THREE.Color(1.5, 1.5, 1.5) });
  EDIFICIOS.forEach((e, k) => {
    const tono = new THREE.Color(e.tono);
    const colocar = enParcela(k);
    anadir(new Fila(mergeGeometries(e.bloques.map((b) => paredes(b, tono)))!, fachadas[e.estilo], PARCELA, colocar, undefined, { sembrar: true }));
    const bajos = e.bloques.filter((b) => b.y === BAJOS);
    const piezas = remates(e.bloques, e.cornisa, k + 5);
    for (const { w, l, z = 0 } of bajos) {
      piezas.push(pintar(cajaLarga(w, BAJOS + 0.2, l, 0, BAJOS / 2, z), 0x4d4945));
      piezas.push(pintar(cajaLarga(1.5, 0.22, l, -w / 2 - 0.7, BAJOS - 0.25, z), [0x7a2630, 0x25453f, 0x2b3552, 0x6b4a24, 0x3c3c44, 0x5b2c4a][k]!));
    }
    anadir(new Fila(unir(piezas), solido, PARCELA, colocar));
    anadir(new Fila(mergeGeometries(bajos.map(({ w, l, z = 0 }, j) => {
      const g = new THREE.PlaneGeometry(l, BAJOS - 0.6, CORTES, 1).rotateY(-Math.PI / 2).translate(-w / 2 - 0.09, (BAJOS - 0.6) / 2, z);
      const t = g.getAttribute('uv');
      const tiendas = Math.round(l / 6.4);
      for (let i = 0; i < t.count; i++) t.setX(i, (t.getX(i) * tiendas + k * 3 + j * 2) / 8);
      return g;
    }))!, comercios, PARCELA, colocar));
  });

  TORRES.forEach((e, k) => {
    const tono = new THREE.Color(e.tono);
    const colocar = (i: number, m: THREE.Matrix4, azar: () => number) => {
      const s = i * 21;
      if (Math.floor(azar() * TORRES.length) !== k || !enCiudad(s, 40)) return quitar(m);
      const lado = modulo(i, 2) ? 1 : -1;
      if (lado < 0) m.copy(giro.makeRotationY(Math.PI));
      // En las curvas cerradas lo lejano se encoge a lo ancho: allí las torres se acercan y se ensanchan.
      const q = COSTA.puerto(s);
      return void m.scale(ancho.set(mezclar(1, 2.7, q), 1, 1)).setPosition(lado * mezclar(62 + azar() * 78, 82, q), -0.5, 0);
    };
    anadir(new Fila(mergeGeometries(e.bloques.map((b) => paredes(b, tono)))!, fachadas[e.estilo], 21, colocar, undefined, { sembrar: true }));
    anadir(new Fila(unir(remates(e.bloques, e.cornisa, k + 31)), solido, 21, colocar));
  });

  // Letreros de neón perpendiculares a la calle: se leen al llegar.
  ROTULOS.slice(0, 5).forEach((texto, k) => {
    const cara = new THREE.MeshBasicMaterial({ map: dibujarLetrero(texto, NEONES[(k + 2) % 8]!), color: new THREE.Color(1.7, 1.7, 1.7) });
    anadir(new Fila(new THREE.PlaneGeometry(1.35, 8.1).translate(0, 9.6, 0), cara, PARCELA, (i, m, azar) => {
      azar();
      if (azar() > 0.62 || Math.floor(azar() * 5) !== k || !enCiudad(i * PARCELA, 34)) return quitar(m);
      return void m.setPosition((modulo(i, 2) ? 1 : -1) * (FACHADA - 0.95), 0, -(azar() - 0.5) * 8);
    }));
  });

  // Aceras de losas, con bordillo.
  const losas = lienzo(128, 256);
  const azar = crearAzar(64);
  losas.fillStyle = '#55535a';
  losas.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const t = 112 + azar() * 26;
    losas.fillStyle = `rgb(${t},${t - 2},${t + 3})`;
    losas.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
  }
  const mapa = textura(losas);
  mapa.wrapS = mapa.wrapT = THREE.RepeatWrapping;
  mapa.anisotropy = 8;
  const acera = mergeGeometries([-1, 1].map((l) => new THREE.PlaneGeometry(5.2, 8, 1, 2).rotateX(-Math.PI / 2).translate(l * (v + 3), 0.14, -4)))!;
  const soloCiudad = (separacion: number, margen = 0) => (i: number, m: THREE.Matrix4) => { if (!enCiudad(i * separacion, margen)) quitar(m); };
  anadir(new Fila(acera, new THREE.MeshStandardMaterial({ map: mapa, roughness: 0.75 }), 8, soloCiudad(8, 0)));

  // Barrera de hormigón con barandilla, en el mismo sitio que el quitamiedos.
  const perfil = new THREE.Shape([[0, 0], [0.42, 0], [0.36, 0.2], [0.24, 0.42], [0.2, 0.82], [0.02, 0.82]].map(([x, y]) => new THREE.Vector2(x, y)));
  const barrera: THREE.BufferGeometry[] = [];
  for (const l of [-1, 1]) {
    const g = new THREE.ExtrudeGeometry(perfil, { depth: 7.94, bevelEnabled: false }).translate(-0.42, 0, 0);
    // La cara inclinada mira a la carretera; la recta, a la acera.
    if (l < 0) g.translate(-v - 0.02, 0, -7.97); else g.rotateY(Math.PI).translate(v + 0.02, 0, 0);
    barrera.push(pintar(g, 0x9a979a));
    barrera.push(pintar(caja(0.07, 0.07, 8, l * (v + 0.3), 1.12, -4), 0x55565e));
    for (const z of [-2, -6]) barrera.push(pintar(caja(0.06, 0.34, 0.06, l * (v + 0.3), 0.95, z), 0x55565e));
  }
  anadir(new Fila(unir(barrera), solido, 8, soloCiudad(8), 440));

  // Árboles de acera, entre farola y farola.
  const arbol = (i: number, m: THREE.Matrix4, q: () => number, tinte: THREE.Color) => {
    if (!enCiudad(i * 15, 22)) return quitar(m);
    const e = 0.72 + q() * 0.22;
    m.makeScale(e, e, e).premultiply(giro.makeRotationY(q() * 6.28)).setPosition((modulo(i, 2) ? 1 : -1) * (v + 2.6), 0.1, -7.5);
    return void tinte.setHSL(0.2 + q() * 0.06, 0.35, 0.5 + q() * 0.1);
  };
  anadir(new Fila(copaHoja(42, 1.75, 5.6), racimoHojas(), 15, arbol, 420, { tenir: true }), { desde: 'media' });
  anadir(new Fila(tronco(5.2, 0.13, 0x6f6258, 0x443b35), solido, 15, arbol, 420), { desde: 'media' });

  crearPasarelas(anadir, solido);
}

const PASARELA = 60;
/** Dónde hay un paso elevado o un cartel de dirección sobre la calzada, en múltiplos de 60 m. */
const PASOS = new Map([[41, 'cartel'], [46, 'pasarela'], [51, 'cartel'], [54, 'pasarela'], [57, 'cartel']]);

function crearPasarelas(anadir: Anadir, solido: THREE.Material) {
  const v = CARRETERA.valla + 1.4;
  const en = (tipo: string) => (i: number, m: THREE.Matrix4) => { 
    if (PASOS.get(modulo(i, 122)) !== tipo) quitar(m);
    // Las farolas caen justo en los múltiplos de 60: la pasarela va entre dos.
    else if (tipo === 'pasarela') m.setPosition(0, 0, -15);
  };
  const pasarela: THREE.BufferGeometry[] = [
    pintar(caja(v * 2 + 4.4, 0.55, 3.4, 0, 7.4, 0), 0x6e6b70), pintar(caja(v * 2 + 4.4, 0.25, 3.8, 0, 7.05, 0), 0x47454b),
  ];
  for (const l of [-1, 1]) {
    pasarela.push(pintar(caja(0.9, 7.2, 1.6, l * v, 3.6, 0), 0x77747a));
    pasarela.push(pintar(caja(v * 2 + 4.4, 0.08, 0.08, 0, 8.75, l * 1.6), 0x9fa1a8));
    for (let x = -v - 2; x <= v + 2; x += 1.5) pasarela.push(pintar(caja(0.05, 1.1, 0.05, x, 8.2, l * 1.6), 0x85878f));
  }
  anadir(new Fila(unir(pasarela), solido, PASARELA, en('pasarela')), { sombra: true });
  anadir(new Fila(pintar(caja(v * 2, 0.07, 0.1, 0, 6.9, 1.85), 0xff9a4a, 2.4), new THREE.MeshBasicMaterial({ vertexColors: true }), PASARELA, en('pasarela')));

  const poste = unir([
    ...[-1, 1].map((l) => pintar(caja(0.35, 8, 0.35, l * v, 4, 0), 0x6d7078)),
    pintar(caja(v * 2, 0.22, 0.22, 0, 7.9, 0), 0x6d7078), pintar(caja(v * 2, 0.22, 0.22, 0, 6.5, 0), 0x6d7078),
  ]);
  anadir(new Fila(poste, solido, PASARELA, en('cartel')));
  const ctx = lienzo(512, 192);
  ctx.fillStyle = '#0d5a3a';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = ctx.fillStyle = '#f3f6f0';
  ctx.lineWidth = 7;
  ctx.strokeRect(9, 9, 494, 174);
  ctx.font = '700 62px "Barlow Condensed", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('CENTRO', 34, 62);
  ctx.fillText('SIERRA', 34, 134);
  ctx.textAlign = 'right';
  ctx.fillText('SALIDA 7', 400, 62);
  ctx.fillText('4 km', 400, 134);
  ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(452, 156); ctx.lineTo(452, 48); ctx.moveTo(424, 80); ctx.lineTo(452, 46); ctx.lineTo(480, 80); ctx.stroke();
  const mapa = textura(ctx);
  mapa.anisotropy = 8;
  anadir(new Fila(new THREE.PlaneGeometry(7.4, 2.75).translate(5, 7.2, 0.2), new THREE.MeshStandardMaterial({
    map: mapa, emissiveMap: mapa, emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5,
  }), PASARELA, en('cartel')));
}
