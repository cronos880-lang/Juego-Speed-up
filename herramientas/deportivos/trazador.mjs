// Trazado de rayos para la oclusión: un BVH corto (SAH por cajones) y las muestras repartidas en hilos.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

/** pos: 9 números por triángulo; dobles: 1 si es de doble cara. Devuelve tablas compartibles entre hilos. */
export function hacerBvh(pos, dobles) {
  const n = pos.length / 9, orden = new Uint32Array(n).map((_, i) => i), C = new Float32Array(n * 3), B = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    const [a, b, d] = [pos[i * 9 + c], pos[i * 9 + 3 + c], pos[i * 9 + 6 + c]];
    B[i * 6 + c] = Math.min(a, b, d); B[i * 6 + 3 + c] = Math.max(a, b, d); C[i * 3 + c] = (B[i * 6 + c] + B[i * 6 + 3 + c]) / 2;
  }
  const cajas = [], datos = [], K = 16; // datos: hoja [-cuantos, primero]; rama [hijo izquierdo, hijo derecho]
  const area = (b) => { const [x, y, z] = [b[3] - b[0], b[4] - b[1], b[5] - b[2]]; return x < 0 ? 0 : x * y + y * z + z * x; };
  const vacia = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const crecer = (b, i) => { for (let c = 0; c < 3; c++) { if (B[i * 6 + c] < b[c]) b[c] = B[i * 6 + c]; if (B[i * 6 + 3 + c] > b[3 + c]) b[3 + c] = B[i * 6 + 3 + c]; } };
  const unirCajas = (a, b) => { for (let c = 0; c < 3; c++) { a[c] = Math.min(a[c], b[c]); a[3 + c] = Math.max(a[3 + c], b[3 + c]); } return a; };
  const rama = (a, b) => {
    const id = datos.length / 2, caja = vacia(), cc = vacia();
    for (let i = a; i < b; i++) { const t = orden[i]; crecer(caja, t); for (let c = 0; c < 3; c++) { cc[c] = Math.min(cc[c], C[t * 3 + c]); cc[3 + c] = Math.max(cc[3 + c], C[t * 3 + c]); } }
    // Un poco más grande: así los triángulos planos no se pierden por redondeo.
    cajas.push(...caja.map((x, c) => x + (c < 3 ? -1e-5 : 1e-5))); datos.push(0, 0);
    let mejor = { coste: (b - a) * area(caja), eje: -1, corte: 0 };
    if (b - a > 3) for (let c = 0; c < 3; c++) {
      const e = K / (cc[3 + c] - cc[c]); if (!Number.isFinite(e)) continue;
      const cubo = Array.from({ length: K }, () => ({ n: 0, b: vacia() }));
      for (let i = a; i < b; i++) { const q = cubo[Math.min(K - 1, Math.floor((C[orden[i] * 3 + c] - cc[c]) * e))]; q.n++; crecer(q.b, orden[i]); }
      const der = []; { const s = vacia(); let m = 0; for (let k = K - 1; k > 0; k--) { unirCajas(s, cubo[k].b); m += cubo[k].n; der[k] = m * area(s); } }
      const s = vacia(); let m = 0;
      for (let k = 1; k < K; k++) { unirCajas(s, cubo[k - 1].b); m += cubo[k - 1].n; const coste = m * area(s) + der[k] + area(caja) * 0.7; if (m && m < b - a && coste < mejor.coste) mejor = { coste, eje: c, corte: k, e, min: cc[c] }; }
    }
    let m = a;
    if (mejor.eje >= 0) { for (let i = a; i < b; i++) if (Math.min(K - 1, Math.floor((C[orden[i] * 3 + mejor.eje] - mejor.min) * mejor.e)) < mejor.corte) { const x = orden[i]; orden[i] = orden[m]; orden[m++] = x; } } else if (b - a > 12) m = (a + b) >> 1;
    if (m === a || m === b) { datos[id * 2] = -(b - a); datos[id * 2 + 1] = a; } else { datos[id * 2] = rama(a, m); datos[id * 2 + 1] = rama(m, b); }
    return id;
  };
  rama(0, n);
  const T = new Float32Array(n * 9); // punto y dos lados, en el orden de las hojas
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const o = orden[i] * 9 + c; T[i * 9 + c] = pos[o]; T[i * 9 + 3 + c] = pos[o + 3] - pos[o]; T[i * 9 + 6 + c] = pos[o + 6] - pos[o]; }
  return { cajas: new Float32Array(cajas), datos: new Int32Array(datos), T, D: Uint8Array.from(orden, (o) => dobles[o]) };
}

const pila = new Int32Array(128), pilaT = new Float32Array(128);
/** El último choque fue por el dorso de una chapa de una sola cara: el rayo se había metido en el hueco de la carrocería. */
let dorso = false;
/** Distancia al primer triángulo (por cualquiera de sus caras), o 'hasta' si no hay. */
export function primero({ cajas, datos, T, D }, ox, oy, oz, dx, dy, dz, hasta) {
  const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz;
  const entra = (n) => {
    const k = n * 6, x0 = (cajas[k] - ox) * ix, x1 = (cajas[k + 3] - ox) * ix, y0 = (cajas[k + 1] - oy) * iy, y1 = (cajas[k + 4] - oy) * iy, z0 = (cajas[k + 2] - oz) * iz, z1 = (cajas[k + 5] - oz) * iz;
    const a = Math.max(x0 < x1 ? x0 : x1, y0 < y1 ? y0 : y1, z0 < z1 ? z0 : z1, 0), b = Math.min(x0 > x1 ? x0 : x1, y0 > y1 ? y0 : y1, z0 > z1 ? z0 : z1);
    return a <= b ? a : Infinity;
  };
  let mejor = hasta, s = 0, n = 0;
  if (entra(0) >= mejor) return hasta;
  for (;;) {
    const a = datos[n * 2];
    if (a < 0) {
      for (let i = datos[n * 2 + 1], fin = i - a; i < fin; i++) {
        const k = i * 9, ux = T[k + 3], uy = T[k + 4], uz = T[k + 5], vx = T[k + 6], vy = T[k + 7], vz = T[k + 8];
        const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
        if (det > -1e-14 && det < 1e-14) continue;
        const f = 1 / det, wx = ox - T[k], wy = oy - T[k + 1], wz = oz - T[k + 2], u = (wx * px + wy * py + wz * pz) * f;
        if (u < -1e-5 || u > 1.00001) continue;
        const qx = wy * uz - wz * uy, qy = wz * ux - wx * uz, qz = wx * uy - wy * ux, v = (dx * qx + dy * qy + dz * qz) * f;
        if (v < -1e-5 || u + v > 1.00001) continue;
        const t = (vx * qx + vy * qy + vz * qz) * f;
        if (t > 0 && t < mejor) { mejor = t; dorso = det < 0 && !D[i]; }
      }
    } else {
      const b = datos[n * 2 + 1], ta = entra(a), tb = entra(b);
      if (ta <= tb) { if (tb < mejor) { pila[s] = b; pilaT[s++] = tb; } if (ta < mejor) { n = a; continue; } }
      else { if (ta < mejor) { pila[s] = a; pilaT[s++] = ta; } if (tb < mejor) { n = b; continue; } }
    }
    do { if (!s) return mejor; s--; } while (pilaT[s] >= mejor);
    n = pila[s];
  }
}

const AVANCE = 32; // rayos de tanteo
/** Caída suave: 1 pegado, 0 a la distancia D. */
export const caida = (t, D) => { if (t >= D) return 0; const x = t / D; return 1 - x * x * (3 - 2 * x); };

/**
 * Muestras: 6 números cada una (punto, normal). Por muestra salen 3: oclusión local, oclusión de cerca (juntas) y parte
 * del horizonte que ve el exterior (cuánto se ve desde fuera).
 * fijos: BVH quieto; girados: [{ bvh, centro, caja }] ruedas, que se cruzan en cualquier postura de su giro.
 */
function trazar({ muestras, desde, hasta, salida, fijo, girados, rayos, D, Dj, lejos, despegue }) {
  const dirs = new Float64Array(rayos * 3);
  for (let i = 0; i < rayos; i++) { let [q, r, x] = [i, 0.5, 0]; while (q) { x += (q & 1) * r; q >>= 1; r /= 2; } dirs[i * 3] = x; dirs[i * 3 + 1] = (i * 0.75487766625) % 1; dirs[i * 3 + 2] = (i * 0.61803398875) % 1; }
  const azar = (s, k) => { const x = Math.sin(s * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  for (let s = desde; s < hasta; s++) {
    const k = s * 6, nx = muestras[k + 3], ny = muestras[k + 4], nz = muestras[k + 5], ox = muestras[k] + nx * despegue, oy = muestras[k + 1] + ny * despegue, oz = muestras[k + 2] + nz * despegue;
    const g = nz >= 0 ? 1 : -1, a = -1 / (g + nz), b = nx * ny * a, tx = 1 + g * nx * nx * a, ty = g * b, tz = -g * nx, bx = b, by = g + ny * ny * a, bz = -ny;
    const [r1, r2, r3] = [azar(s, 1), azar(s, 2), azar(s, 3)];
    let [oc, ju, fuera, i] = [0, 0, 0, 0];
    for (; i < rayos; i++) {
      if (i === AVANCE && (fuera === i || (!fuera && oc > i * 0.8))) break; // del todo despejado o enterrado: no hace falta más
      const u = (dirs[i * 3] + r1) % 1, f = 2 * Math.PI * ((dirs[i * 3 + 1] + r2) % 1), r = Math.sqrt(u), h = Math.sqrt(1 - u), x = r * Math.cos(f), y = r * Math.sin(f);
      const dx = x * tx + y * bx + h * nx, dy = x * ty + y * by + h * ny, dz = x * tz + y * bz + h * nz;
      dorso = false;
      let t = fijo ? primero(fijo, ox, oy, oz, dx, dy, dz, lejos) : lejos;
      for (const { bvh, centro: [cx, cy, cz], radio, medio } of girados) {
        const px = ox - cx, py = oy - cy, pz = oz - cz, m = px * dx + py * dy + pz * dz, R = Math.hypot(radio, medio);
        if (px * px + py * py + pz * pz - m * m > R * R || -m + R < 0 || -m - R > t) continue;
        const e = 2 * Math.PI * ((dirs[i * 3 + 2] + r3) % 1), c = Math.cos(e), q = Math.sin(e);
        t = primero(bvh, px, py * c - pz * q, py * q + pz * c, dx, dy * c - dz * q, dy * q + dz * c, t);
      }
      if (t >= lejos) fuera++;
      else { oc += dorso ? Math.max(0.9, caida(t, D)) : caida(t, D); ju += caida(t, Dj); }
    }
    salida[s * 3] = oc / i; salida[s * 3 + 1] = ju / i; salida[s * 3 + 2] = fuera / i;
  }
}

const compartir = (a) => { const b = new a.constructor(new SharedArrayBuffer(a.byteLength)); b.set(a); return b; };
const compartirBvh = (b) => ({ cajas: compartir(b.cajas), datos: compartir(b.datos), T: compartir(b.T), D: compartir(b.D) });
/** Reparte las muestras en trozos entre los hilos. */
export async function oclusionDe(muestras, { fijo, girados = [], hilos = 2, rayos = 128, D = 0.6, Dj = 0.02, lejos = 6, despegue = 0.0008 }) {
  const n = muestras.length / 6, salida = new Float32Array(new SharedArrayBuffer(n * 12)), turno = new Int32Array(new SharedArrayBuffer(4));
  const datos = { muestras: compartir(muestras), salida, turno, n, fijo: fijo && compartirBvh(fijo), girados: girados.map((g) => ({ ...g, bvh: compartirBvh(g.bvh) })), rayos, D, Dj, lejos, despegue };
  await Promise.all(Array.from({ length: hilos }, () => new Promise((bien, mal) => new Worker(fileURLToPath(import.meta.url), { workerData: datos }).on('exit', (c) => (c ? mal(new Error(`hilo ${c}`)) : bien())).on('error', mal))));
  return salida;
}
if (!isMainThread && workerData?.turno) {
  const d = workerData, TROZO = 512;
  for (let i; (i = Atomics.add(d.turno, 0, TROZO)) < d.n;) trazar({ ...d, desde: i, hasta: Math.min(d.n, i + TROZO) });
  parentPort.close();
}
