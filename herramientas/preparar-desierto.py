"""Prepara las fotografías de la carretera del desierto y la nieve a partir de los originales CC0 de Poly Haven.

Uso: python3 herramientas/preparar-desierto.py CARPETA_ORIGINALES [paso]

La carpeta contiene `cielo/` (panorámicas), `tex/` (suelos y rocas) y `horno/` (plantas, con
herramientas/fotografiar-costa.cjs). Escribe en `src/recursos/decorado/`.
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
_e = importlib.util.spec_from_file_location('costa', Path(__file__).with_name('preparar-costa.py'))
costa = importlib.util.module_from_spec(_e)
_e.loader.exec_module(costa)
O, guardar, ocho, borroso, muestrear, suave, LUM = costa.O, costa.guardar, costa.ocho, costa.borroso, costa.muestrear, costa.suave, costa.LUM
azar = np.random.default_rng(23)


def lineal(f, lado=None):
    im = Image.open(O / f).convert('RGB')
    if lado:
        im = im.resize((lado, lado) if isinstance(lado, int) else lado, Image.LANCZOS)
    return (np.asarray(im).astype(np.float32) / 255) ** 2.2


def viveza(q, sat, tinte=(1, 1, 1)):
    l = (q @ LUM)[..., None]
    return np.maximum((l + (q - l) * sat) * np.array(tinte, np.float32), 0)


# --- Relieve lejano: se recorre un terreno calculado desde el centro y se dibuja lo que se ve en cada dirección ---
_P = np.random.default_rng(5).permutation(4096).astype(np.int32)
_G = np.random.default_rng(6).random(4096).astype(np.float32)


def ruido(x, y):
    """Ruido suave de 0 a 1."""
    x0, y0 = np.floor(x), np.floor(y)
    fx, fy = x - x0, y - y0
    i, j = x0.astype(np.int32), y0.astype(np.int32)
    g = lambda a, b: _G[_P[(_P[a & 4095] + b) & 4095]]
    u, v = fx * fx * fx * (fx * (fx * 6 - 15) + 10), fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    a = g(i, j) * (1 - u) + g(i + 1, j) * u
    return a * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v


def fractal(x, y, octavas, crestas=False):
    t, a, s = 0, 1, 0
    peso = 1
    for _ in range(octavas):
        n = ruido(x, y)
        if crestas:
            n = (1 - np.abs(2 * n - 1)) ** 2 * peso
            peso = np.clip(n * 1.8, 0, 1)
        t, s, a = t + n * a, s + a, a * 0.5
        x, y = x * 1.97 + 17.3, y * 2.03 - 9.1
    return t / s


def ver(terreno, W, H, bajo, alto, cerca, lejos, pasos, ojo):
    """Punto del terreno que se ve en cada píxel: x, y, altura, distancia y si hay algo."""
    az = ((np.arange(W) + 0.5) / W - 0.25) * 2 * np.pi
    r = np.geomspace(cerca, lejos, pasos)
    e = np.radians(alto + (bajo - alto) * (np.arange(H) + 0.5) / H)
    D, hay = np.zeros((H, W), np.float32), np.zeros((H, W), bool)
    for k in range(0, W, 512):
        a = az[k:k + 512]
        X, Y = np.sin(a)[:, None] * r, np.cos(a)[:, None] * r
        z = terreno(X, Y)
        m = np.maximum.accumulate(np.arctan2(z - ojo, r), 1)
        for c in range(len(a)):
            i = np.searchsorted(m[c], e)
            hay[:, k + c] = i < pasos
            i = np.clip(i, 1, pasos - 1)
            t = np.clip((e - m[c, i - 1]) / np.maximum(m[c, i] - m[c, i - 1], 1e-9), 0, 1)
            D[:, k + c] = r[i - 1] + (r[i] - r[i - 1]) * t
    X, Y = np.sin(az) * D, np.cos(az) * D
    return X, Y, ojo + np.tan(e)[:, None] * D, D, hay


def normales(terreno, X, Y, d):
    n = np.stack([terreno(X - d, Y) - terreno(X + d, Y), terreno(X, Y - d) - terreno(X, Y + d), np.full(X.shape, 2 * d, np.float32)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def reducir(q, a, k):
    """Junta de `k` en `k` puntos: bordes lisos."""
    h, w = a.shape
    f = lambda z: z.reshape(h // k, k, w // k, k, -1).mean((1, 3))
    al = f(a[..., None].astype(np.float32))
    c = f(q * a[..., None]) / np.maximum(al, 1e-3)
    # Debajo del recorte sigue el color de abajo: los bordes no salen oscuros.
    for i in range(h // k - 2, -1, -1):
        c[i] = np.where(al[i] > 0.02, c[i], c[i + 1])
    return c, al[..., 0]


SOL = np.array([-0.45, 0.72, 0.62])
SOL /= np.linalg.norm(SOL)


def horizonte_desierto():
    """Mesetas y agujas de arenisca, con la roca fotografiada por capas."""
    W, H, K = 4096, 256, 2
    M = []
    for i in range(46):
        a, d = azar.uniform(0, 2 * np.pi), 2600 * (4.2 ** azar.random())
        aguja = azar.random() < 0.35
        M.append((np.sin(a) * d, np.cos(a) * d, d * (azar.uniform(0.012, 0.03) if aguja else azar.uniform(0.05, 0.19)), d * azar.uniform(0.045, 0.105) + 40, azar.uniform(0.5, 1), azar.uniform(0, np.pi)))

    def terreno(x, y):
        x, y = x.astype(np.float32), y.astype(np.float32)
        z = fractal(x / 900 + 31, y / 900 + 7, 4) * 60 - 20
        borde = (fractal(x / 170 + 5, y / 170 + 3, 5) - 0.5)
        for mx, my, R, h, f, g in M:
            dx, dy = x - mx, y - my
            u, v = dx * np.cos(g) + dy * np.sin(g), (dy * np.cos(g) - dx * np.sin(g)) / f
            d = np.sqrt(u * u + v * v) / R + borde * min(0.9, 260 / R)
            # Cima llana, dos escalones de pared y una falda de derrubios.
            p = np.where(d < 1, 1, np.where(d < 1.05, 1 - (d - 1) / 0.05 * 0.38, np.where(d < 1.16, 0.62 - (d - 1.05) * 0.5, np.where(d < 1.2, 0.565 - (d - 1.16) / 0.04 * 0.2, 0.365 * np.clip(1 - (d - 1.2) / (0.55 + 90 / R), 0, 1) ** 1.35))))
            z = np.maximum(z, p * h + z * (1 - p))
        return z

    X, Y, Z, D, hay = ver(terreno, W * K, H * K, -2.7, 12.63, 1500, 13000, 1300, 14)
    n = normales(terreno, X, Y, D * 0.0012)
    roca = lineal('tex/cliff_side.jpg')
    arena = lineal('tex/rocky_trail_02.jpg', 512).mean((0, 1))
    s = roca.shape[0]
    u = (np.arctan2(X, Y) * D / 260 * s).astype(int) % s
    c = roca[(-Z / 210 * s).astype(int) % s, u]
    capa = 0.7 + 0.6 * ruido(Z / 17 + 40, np.zeros_like(Z) + 3)
    c = viveza(c, 0.9, (1.5, 1.12, 0.9)) * capa[..., None]
    pared = np.clip((0.80 - n[..., 2]) * 5, 0, 1)[..., None]
    manchas = 0.7 + 0.6 * fractal(X / 60, Y / 60, 4)[..., None]
    c = c * pared + arena * np.array([1.45, 1.1, 0.85]) * manchas * (1 - pared)
    luz = np.clip(n @ SOL, 0, 1)[..., None] * np.array([1.9, 1.7, 1.4]) + np.array([0.36, 0.42, 0.55]) * (0.6 + 0.4 * n[..., 2:])
    c = c * luz
    b = 1 - np.exp(-D / 9500)[..., None]
    bruma = np.array([0.50, 0.55, 0.64])
    q, a = reducir(c * (1 - b) + bruma * b, hay, K)
    guardar(Image.fromarray(np.dstack([np.asarray(ocho(q)), (a * 255).astype(np.uint8)])), 'horizonte-desierto', 86)


def horizonte_nieve():
    """Sierra nevada: nieve donde se sostiene y roca en lo más empinado."""
    W, H, K = 4096, 320, 2

    def terreno(x, y):
        x, y = x.astype(np.float32), y.astype(np.float32)
        d = np.hypot(x, y)
        wx, wy = fractal(x / 2600 + 3, y / 2600 + 11, 3) * 900, fractal(x / 2600 + 71, y / 2600 + 5, 3) * 900
        m = fractal((x + wx) / 4300 + 13, (y + wy) / 4300 + 27, 9, True)
        grande = ruido(x / 7000 + 9.4, y / 7000 + 2.2)
        z = m ** 1.25 * 3300 * (0.42 + grande * 0.75) * suave(1800, 7000, d)
        # Las más cercanas no se salen por arriba de la foto.
        tope = d * 0.62
        return tope * (1 - np.exp(-z / tope)) - 60

    X, Y, Z, D, hay = ver(terreno, W * K, H * K, -2.7, 19.8, 1800, 16000, 1500, 20)
    n = normales(terreno, X, Y, D * 0.0006)
    fina = fractal(X / 90, Y / 90, 4)
    roca = lineal('tex/rock_face_03.jpg', 512)
    r = viveza(roca[(-Z / 300 * 512).astype(int) % 512, (np.arctan2(X, Y) * D / 340 * 512).astype(int) % 512], 0.25, (0.8, 0.86, 1)) ** 1.5 * 2.2
    nieva = suave(0.50, 0.64, n[..., 2] + (fina - 0.5) * 0.42 + np.clip((Z - 300) / 9000, 0, 0.08))[..., None]
    # Abajo, manchas oscuras de abetos.
    abetos = (suave(0.44, 0.6, fractal(X / 420 + 7, Y / 420, 5)) * suave(650, 250, Z))[..., None]
    c = r * (0.35 + 0.8 * fractal(X / 40, Y / 40, 3)[..., None]) * (1 - nieva) + np.array([0.86, 0.9, 0.97]) * nieva
    c = c * (1 - abetos * 0.9) + np.array([0.035, 0.05, 0.055]) * abetos * 0.9
    luz = np.clip(n @ SOL, 0, 1)[..., None] * np.array([0.72, 0.69, 0.64]) + np.array([0.2, 0.235, 0.29]) * (0.7 + 0.5 * n[..., 2:])
    c = c * luz
    b = 1 - np.exp(-(D / 30000) - np.clip(1 - Z / 900, 0, 1) * D / 24000)[..., None]
    q, a = reducir(c * (1 - b) + np.array([0.52, 0.56, 0.62]) * b, hay, K)
    guardar(Image.fromarray(np.dstack([np.asarray(ocho(q)), (a * 255).astype(np.uint8)])), 'horizonte-nieve', 86)


def cielos():
    """De 90 grados de altura a 6 bajo el horizonte; el sol, a un cuarto del ancho."""
    for nombre, f, suelo, ajuste in (('desierto', 'clarens_midday', 7.6, (1.05, 1.12)), ('nieve', 'snow_field_puresky', 0, (1.0, 0.7))):
        q = lineal(f'cielo/{f}.jpg', (4096, 2048))
        l = borroso(q[:1024].sum(-1), 20)
        sol = (int(l.argmax()) % 4096 + 0.5) / 4096
        W, H = 3072, 819
        u, e = np.meshgrid((np.arange(W) + 0.5) / W - 0.25 + sol, 90 - (np.arange(H) + 0.5) * 96 / H)
        # Por debajo de `suelo` la foto tiene montes: se estira hasta el horizonte el cielo que hay justo encima.
        c = muestrear(q, u, np.where(e < 17, suelo + np.clip(e, 0, 17) * (1 - suelo / 17), e) if suelo else np.maximum(e, 0.6))
        gamma, sat = ajuste
        c = viveza(c ** gamma, sat)
        franja = np.array([0.56, 0.62, 0.72]) if suelo else np.array([0.52, 0.56, 0.62])
        k = (1 - suave(1.5 if suelo else 0.5, 12 if suelo else 16, e))[..., None] * (0.92 if suelo else 0.8)
        c = c * (1 - k) + franja * k
        if not suelo:
            c = np.clip(0.42 + (c - 0.42) * 1.35, 0, 1) * np.array([0.97, 1.0, 1.06])
        guardar(ocho(c + azar.normal(0, 0.004, (H, W, 1))), f'cielo-{nombre}', 84)
        print(' sol', sol, 'media', c[:760].mean((0, 1)).round(3))
        if not suelo:
            continue  # El reflejo es el del principio de la ruta.
        r = np.zeros((256, 512, 3), np.float32)
        r[:128] = np.roll(np.asarray(ocho(c).resize((512, 137), Image.LANCZOS)).astype(np.float32)[:128] / 255, -13, 1)
        r[128:] = np.array([0.55, 0.42, 0.32])
        guardar(Image.fromarray((r * 255).astype(np.uint8)), f'reflejo-{nombre}', 88)


def suelos():
    """Tierra con piedras, barro cuarteado, arenisca por capas, nieve limpia y nieve pisada."""
    for nombre, f, lado, sat, tinte, calidad in (
        ('tierra-desierto', 'rocky_trail_02', 1024, 0.85, (2.1, 1.75, 1.5), 76),
        ('barro-desierto', 'mud_cracked_dry_03', 1024, 0.8, (0.78, 0.66, 0.6), 72),
        ('roca-canon', 'cliff_side', 1024, 0.88, (1.35, 1.02, 0.86), 82),
        ('nieve', 'snow_02', 1024, 0.3, (1.5, 1.52, 1.56), 78),
        ('nieve-hierba', 'snow_03', 1024, 0.6, (1.25, 1.25, 1.28), 74),
    ):
        q = lineal(f'tex/{f}.jpg', lado)
        # Sin manchas grandes: al repetirse saltarían a la vista.
        l = q @ LUM
        n = lado // 8
        ancha = borroso(np.tile(l, (3, 3)), n)[lado:2 * lado, lado:2 * lado, None]
        q = viveza(q, sat, tinte) * (l.mean() / ancha) ** 0.7
        guardar(ocho(q), nombre, calidad)
        print(' media lineal', q.mean((0, 1)).round(3))


def plantas():
    """Lámina de 2048 × 2048. Arriba, ocho columnas: tres saguaros y un ocotillo, y luego dos árboles de Josué de doble
    ancho. Abajo, a la izquierda, dos matorrales de 5 × 2,5 m; a la derecha, ocho matas de 2 × 1 m."""
    L = 2048
    C, A, N = np.zeros((L, L, 3), np.float32), np.zeros((L, L), np.float32), np.zeros((L, L, 3), np.float32) + np.array([0.5, 0.5, 1], np.float32)

    def poner(x, y, w, h, pieza, dura):
        c, a, n = pieza
        # Un margen vacío: las copias reducidas no mezclan plantas vecinas.
        a = a.copy()
        a[:6] = a[:, :6] = a[:, -6:] = 0
        a = np.clip(a, 0, 1) ** dura
        z = np.s_[y:y + h, x:x + w]
        C[z], A[z], N[z] = costa.rellenar(c, a), a, costa.rellenar(n, a)

    I = {f: costa.info(f) for f in ('desierto', 'searsia_burchellii', 'searsia_lucida', 'wild_rooibos_bush', 'grass_medium_02', 'shrub_03')}
    for x, w, i, viva, tinte in ((0, 256, 0, 0.62, (1.25, 1.1, 1.15)), (256, 256, 1, 0.62, (1.25, 1.1, 1.15)), (512, 256, 2, 0.62, (1.25, 1.1, 1.15)), (768, 256, 7, 0.8, (1.7, 1.5, 1.4)), (1024, 512, 3, 0.8, (1.9, 1.75, 1.6)), (1536, 512, 4, 0.8, (1.9, 1.75, 1.6))):
        poner(x, 0, w, 1024, costa.leer_planta('desierto', i, w, 1024, 1.0, viva, tinte), 0.6)
        print('planta', I['desierto'][str(i)][0], 'medio', round(I['desierto'][str(i)][1], 2), 'alto', round(I['desierto'][str(i)][2] + 0.3, 2))

    def ejemplar(f, i, e, escala, **k):
        _, medio, alto = I[f][str(i)]
        w, h = max(6, int(2 * medio * e * escala)), max(6, int((alto + 0.3) * e * escala))
        c, a, n = costa.leer_planta(f, i, w, h, **k)
        return c * np.linspace(1.15, 0.6, h)[:, None, None], a, n, w, h, int(0.3 * e * escala)

    def colocar(q, x, W, H, dura=1.5):
        c, a, n, w, h, pie = q
        return c, np.clip(a * dura, 0, 1), n, int(x * W - w / 2), H - h + pie

    def hierbas(W, H, escala, cuantas, talla, ancho):
        p = []
        for _ in range(cuantas):
            x = float(np.clip(azar.normal(0, ancho), -0.42, 0.42))
            e = azar.uniform(*talla) * (1 - 1.3 * abs(x) ** 1.5)
            p.append(colocar(ejemplar('grass_medium_02', int(azar.choice([2, 3, 3, 4, 4])), e, escala, luz=azar.uniform(0.9, 1.4), viva=0.4, tinte=(1.35, 1.05, 0.66)), x + 0.5, W, H, 1.6))
        return p

    SECO, OLIVA = dict(viva=0.55, tinte=(1.5, 1.2, 0.85)), dict(viva=0.6, tinte=(1.35, 1.2, 0.8))
    B, U, R = 'searsia_burchellii', 'searsia_lucida', 'wild_rooibos_bush'
    for g, lista in enumerate((
        [(B, 0, 0.30, 0.55, OLIVA), (R, 0, 0.62, 2.1, SECO), (U, 0, 0.74, 0.8, OLIVA), (R, 1, 0.16, 1.5, SECO), (R, 2, 0.86, 1.3, SECO), (R, 3, 0.46, 1.4, SECO)],
        [(R, 0, 0.34, 2.4, OLIVA), (R, 1, 0.6, 2.3, SECO), (B, 1, 0.52, 0.5, OLIVA), (R, 2, 0.8, 1.9, OLIVA), (R, 4, 0.2, 1.5, SECO), (R, 3, 0.7, 1.4, SECO)],
    )):
        p = [colocar(ejemplar(f, i, e, 1024 / 5, luz=azar.uniform(1.0, 1.3), **k), x, 1024, 512) for f, i, x, e, k in lista]
        poner(0, 1024 + g * 512, 1024, 512, costa.tapiz(1024, 512, p + hierbas(1024, 512, 1024 / 5, 16, (1.0, 1.7), 0.3)), 0.62)
    M = [
        [colocar(ejemplar('desierto', 5, 0.78, 256, luz=1.0, viva=0.6, tinte=(1.7, 1.5, 1.4)), 0.5, 512, 256, 1.2)],
        [colocar(ejemplar('desierto', 6, 0.66, 256, luz=1.0, viva=0.65, tinte=(1.4, 1.25, 1.2)), 0.5, 512, 256, 1.1)],
        [colocar(ejemplar(R, 0, 1.75, 256, luz=1.2, **SECO), 0.5, 512, 256)],
        [colocar(ejemplar(R, 1, 1.7, 256, luz=1.2, **OLIVA), 0.45, 512, 256), colocar(ejemplar(R, 3, 1.1, 256, luz=1.2, **SECO), 0.72, 512, 256)],
        hierbas(512, 256, 256, 30, (1.2, 2.2), 0.14), hierbas(512, 256, 256, 22, (1.0, 2.0), 0.2),
        hierbas(512, 256, 256, 38, (1.3, 2.5), 0.17),
        [colocar(ejemplar(R, 2, 1.5, 256, luz=1.2, **SECO), 0.4, 512, 256)] + hierbas(512, 256, 256, 14, (1.0, 1.8), 0.2),
    ]
    for g, p in enumerate(M):
        poner(1024 + (g % 2) * 512, 1024 + (g // 2) * 256, 512, 256, costa.tapiz(512, 256, p), 0.6)
    guardar(ocho(C), 'plantas-desierto', 82)
    b = lambda z: (np.clip(z, 0, 1) * 255).astype(np.uint8)
    guardar(Image.fromarray(np.dstack([b(N[..., 0]), b(N[..., 1]), b(A)])), 'plantas-desierto-relieve', 74)


PASOS = [cielos, horizonte_desierto, horizonte_nieve, suelos, plantas]
if __name__ == '__main__':
    for paso in PASOS:
        if len(sys.argv) < 3 or paso.__name__ in sys.argv[2:]:
            paso()
