// Quita los triángulos que no se ven desde ningún lado (forros, piezas dobles, mecánica).
// Dibuja las profundidades desde muchas direcciones, con las mismas caras visibles que el juego.
const DOBLES = new Set(['negro', 'interior', 'cuero']);
export function quitarOcultos(tris, { rueda = false, grueso = false, holgura = 0.003, bajo = 0, minimo = grueso ? 1 : 2, contar = false } = {}) {
  if (!tris.length) return tris;
  if (contar) minimo = 255;
  const N = contar ? 420 : grueso ? 200 : rueda ? 260 : 640, vis = new Uint8Array(tris.length), z = new Float32Array(N * N);
  const b = [0, 1, 2].map((c) => { let [a, d] = [Infinity, -Infinity]; for (const t of tris) for (const i of [c, c + 3, c + 6]) { a = Math.min(a, t.p[i]); d = Math.max(d, t.p[i]); } return [a, d]; });
  const centro = b.map(([a, d]) => (a + d) / 2), R = Math.hypot(...b.map(([a, d]) => d - a)) / 2 + 0.01, esc = N / 2 / R;
  const alturas = rueda ? [-60, -30, 0, 30, 60] : grueso ? [4, 20, 45] : [bajo, 5, 14, 30, 55, 85], vueltas = grueso ? 16 : rueda ? 12 : contar ? 8 : 20;
  const q = new Float32Array(9), P = new Float32Array(tris.length * 9), G = new Float32Array(tris.length * 3), tipo = new Uint8Array(tris.length);
  tris.forEach((t, i) => { for (let v = 0; v < 9; v++) P[i * 9 + v] = t.p[v] - centro[v % 3]; G.set(t.g, i * 3); tipo[i] = t.m === 'cristal' ? 1 : DOBLES.has(t.m) ? 2 : 0; });
  for (const h of alturas) for (let j = 0; j < vueltas; j++) {
    const [a, e] = [((j + (h % 4 ? 0.5 : 0)) / vueltas) * 2 * Math.PI, (h * Math.PI) / 180];
    const D = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)], X = [Math.cos(a), 0, -Math.sin(a)], Y = [-Math.sin(e) * Math.sin(a), Math.cos(e), -Math.sin(e) * Math.cos(a)];
    z.fill(-Infinity);
    for (const pasada of [0, 1]) for (let i = 0; i < tris.length; i++) {
      if (pasada ? vis[i] >= minimo : tipo[i] === 1) continue;
      if (tipo[i] !== 2 && G[i * 3] * D[0] + G[i * 3 + 1] * D[1] + G[i * 3 + 2] * D[2] <= 0) continue;
      for (let v = 0; v < 9; v += 3) {
        const x = P[i * 9 + v], y = P[i * 9 + v + 1], w = P[i * 9 + v + 2];
        q[v] = (x * X[0] + y * X[1] + w * X[2] + R) * esc; q[v + 1] = (x * Y[0] + y * Y[1] + w * Y[2] + R) * esc; q[v + 2] = x * D[0] + y * D[1] + w * D[2];
      }
      const x0 = q[0], y0 = q[1], z0 = q[2], x1 = q[3], y1 = q[4], z1 = q[5], x2 = q[6], y2 = q[7], z2 = q[8], area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (pasada) { // El centro siempre se mira, aunque el triángulo sea menor que un punto.
        const k = Math.floor((y0 + y1 + y2) / 3) * N + Math.floor((x0 + x1 + x2) / 3);
        if ((z0 + z1 + z2) / 3 + (grueso ? 0.02 : holgura) >= z[k]) { vis[i]++; continue; }
      }
      if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.ceil(Math.min(y0, y1, y2) - 0.5); y + 0.5 <= Math.max(y0, y1, y2); y++) for (let x = Math.ceil(Math.min(x0, x1, x2) - 0.5); x + 0.5 <= Math.max(x0, x1, x2); x++) {
        const px = x + 0.5, py = y + 0.5;
        const u = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / area, v = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const w = z0 + u * (z1 - z0) + v * (z2 - z0), k = y * N + x;
        if (!pasada) { if (w > z[k]) z[k] = w; } else if (w + holgura >= z[k]) { vis[i]++; y = Infinity; break; }
      }
    }
  }
  if (contar) return vis;
  if (grueso) return tris.filter((_, i) => vis[i] >= minimo);
  if (process.env.VER) { const c = {}; tris.forEach((t, i) => { const k = `${t.nombre.split("/").pop()} ${t.m}`; c[k] ??= [0, 0]; c[k][0]++; c[k][1] += vis[i] >= minimo; }); console.log(Object.entries(c).map(([k, v]) => `${k} ${v}`).join("\n")); }
  // Se conservan también los vecinos, para no dejar rotos en los bordes.
  const clave = (t, v) => `${Math.round(t.p[v] * 2000)},${Math.round(t.p[v + 1] * 2000)},${Math.round(t.p[v + 2] * 2000)}`, vistos = new Set();
  tris.forEach((t, i) => { if (vis[i] >= minimo) for (const v of [0, 3, 6]) vistos.add(clave(t, v)); });
  return tris.filter((t, i) => vis[i] >= minimo || [0, 3, 6].some((v) => vistos.has(clave(t, v))));
}

/** Modelos con cada cara repetida del revés: separa las dos capas y deja solo la que se ve desde fuera (salvo en los cristales). */
export function quitarGemelos(tris, opciones) {
  const e = (t, v) => `${Math.round(t.p[v] * 5000)},${Math.round(t.p[v + 1] * 5000)},${Math.round(t.p[v + 2] * 5000)}`;
  const [pares, aristas, puntos] = [new Map(), new Map(), tris.map((t) => [e(t, 0), e(t, 3), e(t, 6)])];
  tris.forEach((t, i) => {
    const k = [...puntos[i]].sort().join('|') + t.m; pares.set(k, [...(pares.get(k) ?? []), i]);
    for (let j = 0; j < 3; j++) { const a = `${puntos[i][j]}>${puntos[i][(j + 1) % 3]}${t.m}`; const l = aristas.get(a); if (l) l.push(i); else aristas.set(a, [i]); }
  });
  const gemelo = new Int32Array(tris.length).fill(-1);
  for (const l of pares.values()) if (l.length === 2 && tris[l[0]].m !== 'cristal') [gemelo[l[0]], gemelo[l[1]]] = [l[1], l[0]];
  if (gemelo.filter((x) => x >= 0).length < tris.length * 0.2) return tris;
  // Capas: vecinos que comparten arista en sentido contrario, sin pasar nunca al gemelo.
  const capa = new Int32Array(tris.length).fill(-1), vis = quitarOcultos(tris, { ...opciones, contar: true }), votos = [];
  for (let s = 0; s < tris.length; s++) if (capa[s] < 0) {
    const c = votos.push(0) - 1, cola = [s]; capa[s] = c;
    while (cola.length) {
      const i = cola.pop(); votos[c] += vis[i];
      for (let j = 0; j < 3; j++) {
        const l = (aristas.get(`${puntos[i][(j + 1) % 3]}>${puntos[i][j]}${tris[i].m}`) ?? []).filter((x) => x !== gemelo[i]);
        for (const x of l) if (l.length === 1 && capa[x] < 0 && !(gemelo[x] >= 0 && capa[gemelo[x]] === c)) { capa[x] = c; cola.push(x); }
      }
    }
  }
  return tris.filter((_, i) => { const g = gemelo[i]; if (g < 0) return true; const [a, b] = [votos[capa[i]], votos[capa[g]]]; return a > b || (a === b && i < g); });
}
