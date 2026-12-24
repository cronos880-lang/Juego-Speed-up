"""Prepara las fotografías del decorado a partir de los originales CC0 de ambientCG y Poly Haven.

Uso: python3 herramientas/preparar-decorado.py CARPETA_ORIGINALES

La carpeta contiene `zip/` (fachadas), `horno/` (plantas fotografiadas de lado), `pano/` (panorámicas),
`cielo/` y `suelo/`. Escribe en `src/recursos/decorado/`.
"""
import io
import json
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
O = Path(sys.argv[1])
D = Path(__file__).resolve().parent.parent / 'src/recursos/decorado'
D.mkdir(parents=True, exist_ok=True)
azar = np.random.default_rng(7)


def guardar(im, nombre, calidad=82):
    im.save(D / f'{nombre}.webp', quality=calidad, method=6, alpha_quality=85)


def borroso(a, r):
    """Desenfoque suave: tres medias móviles seguidas en cada dirección."""
    k = max(1, round(r))
    a = a.astype(np.float32)
    for eje in (0, 1) * 3:
        c = np.cumsum(np.pad(a, [(k + 1, k) if e == eje else (0, 0) for e in range(2)], 'edge').astype(np.float64), eje)
        n = a.shape[eje]
        a = ((np.take(c, np.arange(2 * k + 1, n + 2 * k + 1), eje) - np.take(c, np.arange(n), eje)) / (2 * k + 1)).astype(np.float32)
    return a


def rellenar(rgb, a):
    """Extiende el color más allá del recorte: así los bordes no salen oscuros de lejos."""
    c, p = rgb * a[..., None], a.copy()
    sal, w = c.copy(), p.copy()
    for r in (2, 6, 18, 60):
        bc = np.stack([borroso(c[..., k], r) for k in range(3)], -1)
        bp = borroso(p, r)
        falta = np.clip(1 - w, 0, 1)
        k = np.where(bp > 1e-3, falta, 0)
        sal += (bc / np.maximum(bp, 1e-3)[..., None]) * k[..., None]
        w += k
    return sal / np.maximum(w, 1e-3)[..., None]


def planta(nombre, w, h, sombra=0.45):
    """Color, recorte y relieve de una planta, reducidos al tamaño pedido."""
    def leer(modo):
        im = Image.open(O / f'horno/{nombre}_{modo}.png').convert('RGBA')
        a = np.asarray(im)[..., 3:].astype(np.float32) / 255
        q = np.asarray(im)[..., :3].astype(np.float32) / 255 * a
        r = lambda x: np.stack([np.asarray(Image.fromarray(x[..., k]).resize((w, h), Image.BOX if im.width >= w else Image.BILINEAR)) for k in range(x.shape[-1])], -1)
        al = r(a)[..., 0]
        return r(q) / np.maximum(al, 1e-3)[..., None], al
    color, a = leer(0)
    normal, _ = leer(1)
    # El interior de la copa recibe menos luz que las puntas.
    denso = borroso(a, h / 26)
    color = color * (1 - sombra * np.clip(denso * 1.25 - 0.25, 0, 1))[..., None]
    return color, np.clip(a, 0, 1) ** 0.55, normal


def lamina(nombre, W, H, celdas):
    color, recorte = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32)
    normal = np.zeros((H, W, 3), np.float32) + np.array([0.5, 0.5, 1])
    for x, y, w, h, (c, a, n) in celdas:
        # Un margen vacío: las copias reducidas no mezclan plantas vecinas.
        m = 6
        q = lambda z: np.stack([np.asarray(Image.fromarray(z[..., k].astype(np.float32)).resize((w - 2 * m, h - m), Image.BILINEAR)) for k in range(z.shape[-1])], -1)
        a2 = q(a[..., None])[..., 0]
        s = np.s_[y + m:y + h, x + m:x + w - m]
        color[s], recorte[s], normal[s] = q(c), a2, q(n)
        z = np.s_[y:y + h, x:x + w]
        color[z] = rellenar(color[z], recorte[z])
        normal[z] = rellenar(normal[z], recorte[z])
    b = lambda z: (np.clip(z, 0, 1) * 255).astype(np.uint8)
    guardar(Image.fromarray(b(color)), nombre, 86)
    guardar(Image.fromarray(np.dstack([b(normal[..., 0]), b(normal[..., 1]), b(recorte)])), f'{nombre}-relieve', 88)


def medidas(m, i):
    medio, alto = json.loads((O / f'horno/{m}.json').read_text())[i]
    return [round(medio * 2, 3), round(alto + 0.3, 3)]


def arboles():
    fir, brote, hoja = 'fir_tree_01', 'fir_sapling_medium', 'tree_small_02'
    P = [(fir, 0, 0), (fir, 0, 1), (fir, 1, 0), (fir, 2, 0), (brote, 0, 0), (brote, 1, 0)]
    celdas = [((k % 4) * 512, (k // 4) * 1024, 512, 1024, planta(f'{m}_{i}_{g}', 512, 1024)) for k, (m, i, g) in enumerate(P)]
    celdas.append((1024, 1024, 1024, 1024, planta(f'{hoja}_0_0', 1024, 1024, 0.6)))
    lamina('arboles', 2048, 2048, celdas)
    print('medidas', [medidas(m, i) for m, i, _ in P + [(hoja, 0, 0)]])


def matas():
    """Cuatro grupos de hierba y helechos de 2 × 1 m."""
    W, H = 512, 256
    celdas = []
    for g in range(4):
        c, a, n = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W, 3), np.float32) + 0.5
        piezas = []
        for _ in range(42):
            i = int(azar.choice([2, 3, 4, 5, 8, 8, 4, 3]))
            piezas.append((f'grass_medium_01_{i}_0', medidas('grass_medium_01', i), azar.uniform(1.7, 3.0)))
        for _ in range([3, 1, 0, 2][g]):
            i = int(azar.integers(0, 4))
            piezas.append((f'fern_02_{i}_0', medidas('fern_02', i), azar.uniform(1.3, 1.9)))
        for f, (w, h), e in piezas:
            pw, ph = max(8, int(w * e * 256)), max(8, int(h * e * 256))
            if pw > W - 20:
                continue
            im = [Image.open(O / f'horno/{f}_{k}.png').convert('RGBA') for k in (0, 1)]
            x = int(np.clip(azar.normal(W / 2, W / 5.2) - pw / 2, 8, W - pw - 8))
            y = H - ph + int(0.3 * e * 256) + 4
            q = [np.asarray(k.resize((pw, ph), Image.LANCZOS)).astype(np.float32) / 255 for k in im]
            y0, y1 = max(0, y), min(H, y + ph)
            v = np.s_[y0 - y:y1 - y]
            t = q[0][v][..., 3:]
            z = np.s_[y0:y1, x:x + pw]
            alto = np.linspace(1, 0, H)[y0:y1, None, None]
            c[z] = c[z] * (1 - t) + q[0][v][..., :3] * (0.55 + alto * 0.7) * t
            n[z] = n[z] * (1 - t) + q[1][v][..., :3] * t
            a[z] = np.maximum(a[z], t[..., 0])
        celdas.append(((g % 2) * W, (g // 2) * H, W, H, (c, np.clip(a * 1.5, 0, 1), n)))
    lamina('matas', 1024, 512, celdas)


def fachadas():
    for f in ('020C', '021C', '022C', '023C', '025C', '018A', '009'):
        z = zipfile.ZipFile(O / f'zip/{f if f.startswith("F") else "Facade" + f}-2K.zip')
        leer = lambda k: Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f'_{k}.jpg'))))).convert('RGB')
        lado = {'023C': 1024, '009': 256}.get(f, 1536)
        color = leer('Color').resize((lado, lado), Image.LANCZOS)
        if f == '009':
            # Rascacielos de cristal: la foto solo trae las luces; el vidrio es casi liso, con el canto de cada piso.
            y = np.mgrid[0:256, 0:256][0] / 16 % 1
            color = Image.fromarray((np.where(y > 0.86, 74, 34)[..., None] * np.array([0.8, 0.95, 1.15])).astype(np.uint8))
        guardar(color, f'fachada-{f[:3]}', 78)
        e = np.asarray(leer('Emission').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255
        if f == '020C':
            # Sus ventanas vienen quemadas: se apaga la mitad y el resto queda cálido, con más luz arriba.
            q = 1024 // 6
            luz = e.max(-1)
            y, x = np.mgrid[0:1024, 0:1024] / 1024
            celda = (np.floor(x * 6 + 0.5).astype(int) % 6) + 6 * (np.floor(y * 6 + 0.5).astype(int) % 6)
            fuerza = np.where(azar.random(36) < 0.42, azar.uniform(0.35, 0.95, 36), 0.02)[celda]
            tono = np.array([[1, 0.72, 0.42], [1, 0.84, 0.62], [0.86, 0.92, 1]])[azar.integers(0, 3, 36)][celda]
            baja = 1.1 - 0.75 * ((y * 6 + 0.5) % 1)
            e = (luz * fuerza * baja)[..., None] * tono
        if f == '018A':
            # Viene sin luces: se encienden algunas ventanas, con visillo y más claras arriba.
            y, x = np.mgrid[0:1024, 0:1024] / 1024 * 6 + 0.5
            celda = x.astype(int) % 6 + 6 * (y.astype(int) % 6)
            fx, fy = np.abs(x % 1 - 0.5), y % 1
            hueco = (fx < 0.325) & (fx > 0.025) & (fy > 0.19) & (fy < 0.8)
            fuerza = np.where(azar.random(36) < 0.45, azar.uniform(0.3, 0.9, 36), 0.02)[celda]
            tono = np.array([[1, 0.7, 0.4], [1, 0.82, 0.6], [0.8, 0.88, 1], [1, 0.62, 0.34]])[azar.integers(0, 4, 36)][celda]
            visillo = np.where(fx > azar.uniform(0.12, 0.4, 36)[celda], 1, 0.55) * (1.15 - 0.7 * fy)
            e = (borroso((hueco * fuerza * visillo).astype(np.float32), 1.5))[..., None] * tono
        guardar(Image.fromarray((np.clip(e, 0, 1) * 255).astype(np.uint8)).resize((768, 768), Image.LANCZOS), f'fachada-{f[:3]}-luz', 80)


def comercios():
    """Bajos iluminados: trozos de panorámicas nocturnas vistos de frente. Sin nombres de negocios."""
    def cuadro(k, u, fov, esquinas, v0=0.05, W=4000, H=1500):
        p = np.asarray(Image.open(O / f'pano/{k}.jpg').convert('RGB'))
        h, w = p.shape[:2]
        # De la esquina del trozo a la vista plana, y de ahí a la panorámica.
        A, b = [], []
        for (X, Y), (x, y) in zip([(0, 0), (1024, 0), (1024, 512), (0, 512)], esquinas):
            A += [[X, Y, 1, 0, 0, 0, -x * X, -x * Y], [0, 0, 0, X, Y, 1, -y * X, -y * Y]]
            b += [x, y]
        m = np.append(np.linalg.solve(np.array(A, float), np.array(b, float)), 1).reshape(3, 3)
        Y, X = np.mgrid[0:512, 0:1024] + 0.5
        q = np.einsum('ij,jyx->iyx', m, np.stack([X, Y, np.ones_like(X)]))
        t = np.tan(np.radians(fov / 2))
        vx, vy = (q[0] / q[2] / 1000 * 2 - 1) * t, (1 - q[1] / q[2] / 375 * 2) * t * 0.375 + v0
        px = (np.arctan2(vx, 1) / (2 * np.pi) + u) % 1 * w
        py = np.clip((0.5 - np.arctan2(vy, np.hypot(vx, 1)) / np.pi) * h, 0, h - 1)
        return p[py.astype(int), px.astype(int) % w].astype(np.float32) / 255
    T = [
        cuadro('golden_bay', .5, 90, [(77, 166), (303, 172), (303, 256), (77, 247)]),
        cuadro('golden_bay', .5, 90, [(490, 176), (700, 181), (700, 248), (490, 258)]),
        cuadro('blaubeuren_church_square', .14, 80, [(96, 116), (515, 106), (515, 306), (96, 268)]),
        cuadro('modern_buildings_night', .5, 90, [(455, 30), (705, -14), (705, 288), (455, 255)]),
    ]
    # Cada foto traía su propia dominante de color.
    T[0], T[1] = T[0] ** 1.7 * [1, 0.9, 0.9], T[1] ** 1.7 * [1, 0.9, 0.9]
    T[2] = T[2] ** 1.6 * [0.9, 0.95, 1.25]
    T[3] = T[3] ** 1.7 * [0.95, 0.86, 1.02]
    for k, gris in ((2, 0.45), (3, 0.6)):
        T[k] = T[k] * (1 - gris) + T[k].mean(-1, keepdims=True) * gris * [1.08, 1, 0.88]
    # Locales fotografiados de frente; ver herramientas/montar-bajos.py. `luz` y `gris` igualan unos con otros.
    def bajo(f, luz, gris, x0=0):
        q = np.asarray(Image.open(O / f'bajos/{f}.png').convert('RGB').crop((x0, 0, 1024, 512)).resize((1024, 512), Image.LANCZOS)).astype(np.float32) / 255
        return (q * (1 - gris) + q.mean(-1, keepdims=True) * gris) ** 1.15 * luz
    B = [
        [bajo('07_cristalera_restaurante', 1.1, 0.15), bajo('06_regalos_guirnaldas', 1.7, 0), bajo('02_bar_madera', 0.95, 0.15), T[2]],
        [bajo('08_arcos_cristal', 1.25, 0.15, 8), bajo('01_boutique_maniquies', 1.05, 0.2), T[3], bajo('09_escaparate_lanas', 0.85, 0.5)],
        [bajo('10_portal_madera', 0.55, 0.6, 240), bajo('03_cafe_puerta_roja', 0.9, 0.15), T[1], bajo('07_cristalera_restaurante', 0.85, 0.55)[:, ::-1]],
    ]
    guardar(Image.fromarray((np.clip(np.concatenate([np.concatenate(f, 1) for f in B], 0), 0, 1) * 255).astype(np.uint8)), 'comercios', 82)


def cielos():
    # `sol`: dónde está el sol en la panorámica. Se guarda de 90 grados de altura a 6 bajo el horizonte.
    for nombre, f, gamma, tinte in (('cielo-bosque', 'kloppenheim_06_puresky', 1.1, (1, 0.97, 0.9)), ('cielo-ciudad', 'industrial_sunset_02_puresky', 1.9, (0.95, 0.92, 1))):
        im = Image.open(O / f'cielo/{f}.jpg').convert('RGB')
        w, h = im.size
        q = np.asarray(im.crop((0, 0, w, int(h * 96 / 180))).resize((4096, 1092), Image.LANCZOS)).astype(np.float32) / 255
        banda = q[930:1024].sum(-1)
        banda = borroso(banda, 12)
        sol = int(banda.max(0).argmax())
        q = np.roll(q, 1024 - sol, 1)
        guardar(Image.fromarray((np.clip(q ** gamma * tinte, 0, 1) * 255).astype(np.uint8)).resize((3072, 819), Image.LANCZOS), nombre, 86)
        print(nombre, 'sol', sol / 4096, 'horizonte', (q[1000:1024].mean((0, 1)) ** gamma * tinte * 255).astype(int))


def suelos():
    for nombre, f in (('suelo-bosque', 'forest_leaves_02'), ('acera', 'concrete_pavement'), ('roca', 'mossy_rock')):
        guardar(Image.open(O / f'suelo/{f}.jpg').convert('RGB').resize((512, 512) if nombre == 'roca' else (1024, 1024), Image.LANCZOS), nombre, 80)


def horizontes():
    """Bandas lejanas: edificios de verdad y laderas de abetos de verdad, en varias capas."""
    W, H = 4096, 256
    ciudad = Image.new('RGBA', (W, H))
    F = [(Image.open(D / f'fachada-{f}.webp').convert('RGB').resize((1024, 1024)), Image.open(D / f'fachada-{f}-luz.webp').convert('RGB').resize((1024, 1024))) for f in ('021', '022', '023', '009', '025')]
    for capa, (alto, bruma) in enumerate(((200, 0.72), (160, 0.5), (110, 0.3))):
        x = 0
        while x < W:
            w, a = int(azar.integers(26, 66)), int(44 + azar.random() ** 2 * alto)
            c, l = F[int(azar.integers(0, 5))]
            e = 3 + capa * 0
            ox, oy = int(azar.integers(0, 1024 - w * e)), int(azar.integers(0, max(1, 1024 - a * e)))
            r = lambda im: np.asarray(im.crop((ox, oy, ox + w * e, oy + a * e)).resize((w, a), Image.LANCZOS)).astype(np.float32)
            q = r(c) * 0.34 + r(l) * 1.0
            q = q * (1 - bruma) + np.array([72, 78, 104]) * bruma
            b = Image.fromarray(np.clip(q, 0, 255).astype(np.uint8)).convert('RGBA')
            ciudad.paste(b, (x, H - a))
            if azar.random() < 0.4:
                ciudad.paste(b.resize((int(w * 0.6), 12)), (x + int(w * 0.2), H - a - 11))
            x += int(w * azar.uniform(0.75, 1.2))
    guardar(ciudad, 'horizonte-ciudad', 82)
    bosque = Image.new('RGBA', (W, H))
    A = [Image.open(O / f'horno/{f}_0.png').convert('RGBA') for f in ('fir_tree_01_0_0', 'fir_tree_01_0_1', 'fir_tree_01_1_0', 'fir_sapling_medium_0_0', 'fir_sapling_medium_1_0')]
    fase = azar.random(8) * 6.28
    for capa, (alto, bruma, talla) in enumerate(((170, 0.8, 17), (125, 0.6, 25), (80, 0.38, 38))):
        niebla = np.array([176, 164, 150])
        x = np.arange(W) / W * 2 * np.pi
        cima = alto * (0.55 + 0.2 * np.sin(3 * x + fase[capa]) + 0.13 * np.sin(7 * x + fase[capa + 2]) + 0.06 * np.sin(17 * x + fase[capa + 4]))
        m = np.zeros((H, W, 4), np.float32)
        y = np.arange(H)[:, None]
        m[..., :3] = np.array([44, 52, 30]) * (1 - bruma) + niebla * bruma
        m[..., 3] = (y > H - cima + 2) * 255
        bosque.alpha_composite(Image.fromarray(m.astype(np.uint8)))
        for fila in range(4):
            for px in np.arange(0, W, talla * 0.24):
                px = int(px + azar.random() * talla * 0.2) % W
                k = A[int(azar.integers(0, len(A)))]
                h = int(talla * azar.uniform(0.7, 1.25))
                q = np.asarray(k.resize((max(4, int(k.width * h / k.height)), h), Image.BOX)).astype(np.float32).copy()
                q[..., :3] = q[..., :3] * 0.62 * (1 - bruma) + niebla * bruma
                q[..., 3] = np.clip(q[..., 3] * 1.7, 0, 255)
                py = int(H - cima[px] + fila * talla * 0.4 - h * 0.75)
                if py >= 0 and px + q.shape[1] <= W and py + h <= H:
                    bosque.alpha_composite(Image.fromarray(q.astype(np.uint8)), (px, py))
    guardar(bosque, 'horizonte-bosque', 84)


PASOS = [arboles, matas, fachadas, comercios, cielos, suelos, horizontes]
for paso in PASOS:
    if len(sys.argv) < 3 or paso.__name__ in sys.argv[2:]:
        paso()
