"""Prepara las fotografías de la costa a partir de los originales CC0 de Poly Haven.

Uso: python3 herramientas/preparar-costa.py CARPETA_ORIGINALES [paso]

La carpeta contiene las panorámicas (`umhlanga_sunrise.hdr`, `kiara_8_sunset.hdr`), `tex/`
(suelos) y `horno/` (plantas, con herramientas/fotografiar-costa.cjs). Escribe en `src/recursos/decorado/`.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

O = Path(sys.argv[1])
D = Path(__file__).resolve().parent.parent / 'src/recursos/decorado'
azar = np.random.default_rng(11)
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def guardar(im, nombre, calidad=82):
    im.save(D / f'{nombre}.webp', quality=calidad, method=6, alpha_quality=80)
    print(nombre, im.size, (D / f'{nombre}.webp').stat().st_size // 1024, 'KB')


def ocho(q):
    """De luz lineal a los 8 bits de una imagen normal."""
    return Image.fromarray((np.clip(q, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8))


def borroso(a, r):
    k = max(1, round(r))
    a = a.astype(np.float32)
    for eje in (0, 1) * 3:
        c = np.cumsum(np.pad(a, [(k + 1, k) if e == eje else (0, 0) for e in range(a.ndim)], 'edge').astype(np.float64), eje)
        n = a.shape[eje]
        a = ((np.take(c, np.arange(2 * k + 1, n + 2 * k + 1), eje) - np.take(c, np.arange(n), eje)) / (2 * k + 1)).astype(np.float32)
    return a


def leer_hdr(f):
    b = (O / f).read_bytes()
    i = b.index(b'\n\n') + 2
    j = b.index(b'\n', i)
    h, w = int(b[i:j].split()[1]), int(b[i:j].split()[3])
    d, p, o = np.frombuffer(b, np.uint8)[j + 1:], 0, np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        p += 4
        for c in range(4):
            x, fila = 0, o[y, :, c]
            while x < w:
                n = int(d[p])
                p += 1
                if n > 128:
                    fila[x:x + n - 128] = d[p]
                    p += 1
                    x += n - 128
                else:
                    fila[x:x + n] = d[p:p + n]
                    p += n
                    x += n
    return o[..., :3].astype(np.float32) * np.exp2(o[..., 3:].astype(np.float32) - 136)


def muestrear(q, u, alto):
    """Valor de la panorámica en cada giro (0 a 1) y altura en grados."""
    h, w = q.shape[:2]
    x, y = (u % 1) * w - 0.5, np.clip((0.5 - alto / 180) * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    g = lambda a, b: q[np.minimum(a, h - 1), b % w]
    return (g(y0, x0) * (1 - fx) + g(y0, x0 + 1) * fx) * (1 - fy) + (g(y0 + 1, x0) * (1 - fx) + g(y0 + 1, x0 + 1) * fx) * fy


suave = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
SOL_ALTO, SOL_GIRO = 5.5, 9


def cielo():
    """Amanecer sobre el mar visto como puesta de sol. El sol sube hasta la altura que tiene en el juego y se estira la franja de bruma."""
    q = leer_hdr('umhlanga_sunrise.hdr')
    h, w = q.shape[:2]
    y, x = np.unravel_index(q[:h // 2].sum(-1).argmax(), (h // 2, w))
    sol, alto_sol = (x + 0.5) / w, 90 - (y + 0.5) * 180 / h
    print('sol', sol, alto_sol)
    W, H = 3072, 819
    ang, e = np.meshgrid(((np.arange(W) + 0.5) / W - 0.25) * 360, 90 - (np.arange(H) + 0.5) * 96 / H)
    ang = (ang + 180) % 360 - 180
    sube = SOL_ALTO - alto_sol
    de = np.where(e > 4.6, e - sube, 0.75 + (4.6 - sube - 0.75) * np.clip(e / 4.6, 0, 1) ** 1.6)
    c = muestrear(q, sol + ang / 360, de)
    # Lejos del sol la foto tiene dunas y edificios: ahí se repite, en espejo, el trozo de cielo limpio.
    LIBRE = 52
    a = np.abs(ang)
    pl = np.mod(a - LIBRE, 2 * (LIBRE - 16))
    doble = np.where(a > LIBRE, LIBRE - np.minimum(pl, 2 * (LIBRE - 16) - pl), a) * np.sign(ang)
    limpio = muestrear(q, sol + doble / 360, de)
    # Detrás se juntan los dos lados.
    k = suave(120, 180, a)[..., None] * 0.5
    limpio = limpio * (1 - k) + muestrear(q, sol - doble / 360, de) * k
    k = suave(LIBRE - 6, LIBRE + 14, a) * (1 - suave(13, 24, e))
    c = c * (1 - k)[..., None] + limpio * k[..., None]
    cerca = np.cos(np.radians(e)) * np.cos(np.radians(SOL_ALTO)) * np.cos(np.radians(ang)) + np.sin(np.radians(e)) * np.sin(np.radians(SOL_ALTO))
    lejos = np.degrees(np.arccos(np.clip(cerca, -1, 1)))
    # Revelado: más dorado cerca del sol y del horizonte; arriba, un azul algo más hondo.
    oro = np.exp(-(lejos / 38) ** 2) * 0.75 + np.exp(-np.clip(e, 0, 90) / 13) * 0.6
    tinte = np.array([1.12, 0.92, 0.80]) + (np.array([1.62, 0.98, 0.52]) - np.array([1.12, 0.92, 0.80])) * np.clip(oro, 0, 1)[..., None]
    c = c * tinte
    l = (c @ LUM)[..., None]
    c = np.maximum(l + (c - l) * 1.22, 0)
    c *= (0.72 + 0.28 * np.exp(-(lejos / 60) ** 2))[..., None] * 0.235
    # La bruma del horizonte: dorada hacia el sol y malva detrás.
    k = np.exp(-(a / 62) ** 2)[..., None]
    franja = np.array([0.62, 0.30, 0.135]) * k + np.array([0.25, 0.145, 0.125]) * (1 - k)
    k = (1 - suave(3.4, 8.5, e))[..., None]
    c = c * (1 - k) + franja * k
    # Resplandor ancho alrededor del sol, que la bruma dorada reparte.
    c += (np.exp(-lejos / 3.2) * 0.9 + np.exp(-lejos / 11) * 0.3)[..., None] * np.array([1, 0.62, 0.26])
    # La luz que no cabe se comprime sin perder el tono.
    m = c.max(-1, keepdims=True)
    c = c + (np.array([1, 0.86, 0.62]) * m - c) * suave(0.55, 1.6, m)
    c = c / np.maximum(m, 1e-6) * np.where(m < 0.6, m, 0.6 + 0.4 * (1 - np.exp(-(m - 0.6) / 0.4)))
    # Un grano muy fino: sin él, los degradados suaves se ven a franjas.
    grano = azar.normal(0, 0.009, (H, W, 1)) * (1 - suave(5, 12, e))[..., None]
    guardar(ocho(np.maximum(c * (1 + 0.05 * np.sin(e * 1.7 + 0.8 * np.sin(np.radians(ang * 3))) * (1 - suave(3, 9, e)))[..., None] + grano, 0)), 'cielo-costa', 91)
    fila = lambda g: np.array(ocho(c[np.abs(e[:, 0] - g).argmin()][None, :]))[0]
    for g in (0.3, 3, 8, 30):
        print('altura', g, 'al frente', fila(g)[W // 4 - 200:W // 4 + 400].mean(0).astype(int), 'derecha', fila(g)[W // 2 - 50:W // 2 + 50].mean(0).astype(int), 'izquierda', fila(g)[:100].mean(0).astype(int))
    # Copia pequeña y completa para los reflejos, ya girada hacia donde está el sol.
    r = np.zeros((256, 512, 3), np.float32)
    im = np.asarray(ocho(c).resize((512, 137), Image.LANCZOS)).astype(np.float32) / 255
    r[:128] = np.roll(im[:128], -round(SOL_GIRO / 360 * 512), 1)
    t = np.linspace(0, 1, 128)[:, None, None]
    r[128:] = r[127:128] * 0.55 * (1 - suave(0, 0.2, t)) + np.array([0.17, 0.14, 0.135]) * suave(0, 0.2, t)
    guardar(Image.fromarray((r * 255).astype(np.uint8)), 'reflejo-costa', 90)


def horizonte():
    """Sierras de verdad a contraluz, en dos capas, solo a la derecha: a la izquierda está el mar."""
    W, H, GRADOS = 2160, 256, 190
    niebla = np.array([0.60, 0.30, 0.14])
    q = leer_hdr('kiara_8_sunset.hdr')
    n = round(0.47 * 360 / GRADOS * W)
    u, e = np.meshgrid(np.linspace(0.625, 1.095, n), 14 * (1 - (np.arange(H) + 0.5) / H))
    c = muestrear(q, u, e)
    # El azul del cielo cae de golpe al llegar a la roca.
    azul = borroso(c[..., 2], 1)
    s = np.zeros(n)
    for i in range(n):
        ref = azul[:, i]
        medio = np.array([ref[max(0, j - 14):j].mean() if j > 3 else ref[0] for j in range(H)])
        baja = np.nonzero(ref < medio * (0.62 if i > 200 else 0.8))[0]
        s[i] = baja[0] if len(baja) else H
    s = np.array([np.median(s[max(0, i - 3):i + 4]) for i in range(n)])
    a = np.clip(np.arange(H)[:, None] - s[None, :] - 0.5, 0, 1)
    c = np.clip(c * 0.6, 0, 1)

    def capa(c, a, bruma, x0, baja):
        o, oa = np.zeros((H, W, 3)), np.zeros((H, W))
        for i in range(max(0, x0), min(W, x0 + n)):
            d = int(baja(i / W) * H)
            if d < H:
                o[d:, i], oa[d:, i] = c[:H - d, i - x0], a[:H - d, i - x0]
        b = np.clip(bruma + 0.4 * np.clip((np.arange(H) / H - 0.5) / 0.5, 0, 1) ** 1.6, 0, 0.96)[:, None, None]
        # Hacia el sol, la bruma es más clara y espesa.
        b = np.clip(b + 0.3 * (1 - suave(0, 0.3, np.arange(W) / W))[None, :, None], 0, 0.97)
        return o * (1 - b) + niebla * b, oa

    c1, a1 = capa(c[:, ::-1], a[:, ::-1], 0.52, -40, lambda x: 0.16 + 0.6 * (1 - suave(0.0, 0.3, x)))
    c2, a2 = capa(c, a, 0.12, 210, lambda x: 0.10)
    a = np.maximum(a1, a2) * suave(0, 0.02, np.arange(W) / W)[None, :] * suave(0, 0.04, 1 - np.arange(W) / W)[None, :]
    c = np.where(a[..., None] > 0.02, c1 * (1 - a2[..., None]) + c2 * a2[..., None], niebla * 0.9)
    guardar(Image.fromarray(np.dstack([np.asarray(ocho(c)), (a * 255).astype(np.uint8)])), 'horizonte-costa', 86)


def suelos():
    """Hierba seca, tierra con piedras y roca en capas, con los tonos de la costa."""
    for nombre, f, lado, sat, tinte, calidad in (
        ('hierba-costa', 'withered_grass', 1024, 0.7, (0.86, 0.88, 0.74), 74),
        ('tierra-costa', 'dry_ground_rocks', 1024, 0.36, (0.92, 0.94, 0.96), 76),
        ('roca-costa', 'cliff_side', 1024, 0.26, (0.98, 0.99, 0.98), 80),
    ):
        q = (np.asarray(Image.open(O / f'tex/{f}.jpg').convert('RGB').resize((lado, lado), Image.LANCZOS)).astype(np.float32) / 255) ** 2.2
        l = (q @ LUM)[..., None]
        # Sin manchas grandes: al repetirse saltarían a la vista.
        n = lado // 8
        ancha = borroso(np.tile(l[..., 0], (3, 3)), n)[lado:2 * lado, lado:2 * lado, None]
        q = (l + (q - l) * sat) * tinte * (l.mean() / ancha) ** 0.7
        guardar(ocho(q), nombre, calidad)
        print(' media lineal', q.mean((0, 1)).round(3))


def leer_planta(f, i, w, h, luz=1.0, viva=1.0, tinte=(1, 1, 1)):
    """Color con su sombra propia, recorte y relieve de una planta fotografiada, al tamaño pedido."""
    ims = [Image.open(O / f'horno/{f}_{i}_{k}.png').convert('RGBA') for k in range(3)]
    a = np.asarray(ims[0])[..., 3].astype(np.float32) / 255
    r = lambda x: np.asarray(Image.fromarray((x * a).astype(np.float32)).resize((w, h), Image.BOX if ims[0].width >= w else Image.BILINEAR))
    al = np.asarray(Image.fromarray(a).resize((w, h), Image.BOX if ims[0].width >= w else Image.BILINEAR))
    q = [np.stack([r(np.asarray(im)[..., k].astype(np.float32) / 255) for k in range(3)], -1) / np.maximum(al, 1e-3)[..., None] for im in ims]
    c = np.clip(q[0], 0, 1) ** 2.2
    l = (c @ LUM)[..., None]
    c = (l + (c - l) * viva) * tinte * luz * (0.22 + 1.5 * q[2][..., :1])
    return c, al, q[1]


def rellenar(rgb, a):
    c, p = rgb * a[..., None], a.copy()
    sal, w = c.copy(), p.copy()
    for r in (2, 6, 18, 60):
        bc, bp = borroso(c, r), borroso(p, r)
        k = np.where(bp > 1e-3, np.clip(1 - w, 0, 1), 0)
        sal += (bc / np.maximum(bp, 1e-3)[..., None]) * k[..., None]
        w += k
    return sal / np.maximum(w, 1e-3)[..., None]


def tapiz(W, H, piezas):
    """Planta sobre planta, de detrás a delante. Cada una: color, recorte, relieve y esquina."""
    c, a, n = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W, 3), np.float32) + 0.5
    for q, al, m, x, y in piezas:
        h, w = al.shape
        x0, x1, y0, y1 = max(0, x), min(W, x + w), max(0, y), min(H, y + h)
        if x1 <= x0 or y1 <= y0:
            continue
        z, v = np.s_[y0:y1, x0:x1], np.s_[y0 - y:y1 - y, x0 - x:x1 - x]
        t = al[v][..., None]
        c[z], n[z], a[z] = c[z] * (1 - t) + q[v] * t, n[z] * (1 - t) + m[v] * t, np.maximum(a[z], al[v])
    return c, a, n


def info(f):
    import json
    return json.loads((O / f'horno/{f}.json').read_text())


def plantas():
    """Lámina de 2048 × 2048: cuatro palmeras arriba; abajo, dos masas de matorral y ocho matas de hierba alta."""
    L = 2048
    C, A, N = np.zeros((L, L, 3), np.float32), np.zeros((L, L), np.float32), np.zeros((L, L, 3), np.float32) + np.array([0.5, 0.5, 1], np.float32)

    def poner(x, y, w, h, pieza, dura):
        c, a, n = pieza
        # Un margen vacío: las copias reducidas no mezclan plantas vecinas.
        a = a.copy()
        a[:6] = a[:, :6] = a[:, -6:] = 0
        a = np.clip(a, 0, 1) ** dura
        z = np.s_[y:y + h, x:x + w]
        C[z], A[z], N[z] = rellenar(c, a), a, rellenar(n, a)

    P = info('palmeras')
    for i in range(4):
        poner(i * 512, 0, 512, 1024, leer_planta('palmeras', i, 512, 1024, 1.0, 0.72, (1.12, 1.0, 1.0)), 0.6)
        print('palmera', P[str(i)][0], 'medio', round(P[str(i)][1], 2), 'alto', round(P[str(i)][2] + 0.3, 2))

    SEARSIA, LUCIDA, ROOIBOS, HIERBA, ESPIGA = 'searsia_burchellii', 'searsia_lucida', 'wild_rooibos_bush', 'grass_medium_02', 'shrub_03'
    M = {f: info(f) for f in (SEARSIA, LUCIDA, ROOIBOS, HIERBA, ESPIGA)}

    def ejemplar(f, i, e, escala, **k):
        _, medio, alto = M[f][str(i)]
        w, h = max(6, int(2 * medio * e * escala)), max(6, int((alto + 0.3) * e * escala))
        return (*leer_planta(f, i, w, h, **k), w, h, int(0.3 * e * escala))

    def hierbas(W, H, escala, cuantas, talla, centro=0.24, luz=1.0):
        p = []
        for j in range(cuantas):
            lado = azar.normal(0, centro)
            while abs(lado) > 0.43:
                lado = azar.normal(0, centro)
            # Hacia los lados, más baja: la mata no acaba en un corte.
            e = azar.uniform(*talla) * (1 - 1.3 * abs(lado) ** 1.5)
            if azar.random() < 0.13:
                q = ejemplar(ESPIGA, int(azar.integers(0, 4)), e * 0.75, escala, luz=0.42 * luz, viva=0.3, tinte=(1.15, 0.82, 0.5))
            else:
                v = azar.uniform(0.62, 1.05) * luz
                q = ejemplar(HIERBA, int(azar.choice([2, 3, 3, 4, 4, 4])), e, escala, luz=0.8 * v, viva=0.5, tinte=(1.2, 0.92, 0.52) if azar.random() < 0.8 else (0.8, 0.86, 0.45))
            c, a, n, w, h, pie = q
            # Abajo, entre las demás, llega menos luz.
            c = c * np.linspace(1.25, 0.35, h)[:, None, None]
            p.append((c, np.clip(a * 1.6, 0, 1), n, int(W / 2 + lado * W - w / 2), H - h + pie + int(azar.uniform(0, 5))))
        return p

    # Matorral: 6 × 3 m.
    for g, lista in enumerate((
        [(SEARSIA, 0, 0.28, 0.78), (LUCIDA, 0, 0.74, 1.0), (SEARSIA, 1, 0.62, 0.72), (LUCIDA, 2, 0.14, 0.8), (ROOIBOS, 0, 0.42, 1.9), (LUCIDA, 4, 0.86, 1.0), (ROOIBOS, 2, 0.7, 1.7), (ROOIBOS, 1, 0.16, 1.6), (LUCIDA, 3, 0.5, 0.75), (ROOIBOS, 3, 0.3, 1.5), (ROOIBOS, 0, 0.86, 1.3)],
        [(LUCIDA, 1, 0.3, 1.05), (SEARSIA, 0, 0.66, 0.74), (LUCIDA, 0, 0.5, 0.92), (ROOIBOS, 1, 0.2, 2.1), (LUCIDA, 3, 0.8, 1.0), (ROOIBOS, 0, 0.6, 2.0), (LUCIDA, 5, 0.12, 1.1), (ROOIBOS, 2, 0.4, 1.8), (ROOIBOS, 4, 0.9, 1.8), (LUCIDA, 4, 0.72, 0.8), (ROOIBOS, 3, 0.52, 1.4)],
    )):
        W, H, escala = 1024, 512, 1024 / 6
        p = []
        for f, i, x, e in lista:
            v = azar.uniform(0.8, 1.1)
            q = ejemplar(f, i, e, escala, luz=(0.95 if f == ROOIBOS else 0.95) * v, viva=0.8 if f == ROOIBOS else 0.8, tinte=(1.0, 0.95, 0.85))
            c, a, n, w, h, pie = q
            c = c * np.linspace(1.15, 0.5, h)[:, None, None]
            p.append((c, np.clip(a * 1.5, 0, 1), n, int(x * W - w / 2), H - h + pie))
        p += hierbas(W, H, escala, 46, (1.4, 2.4), 0.3, 0.8)
        poner(0, 1024 + g * 512, W, H, tapiz(W, H, p), 0.62)
    # Hierba alta y seca: 2 × 1 m.
    for g in range(8):
        W, H = 512, 256
        p = []
        if g in (3, 6):
            i = [0, 0, 0, 1, 0, 0, 2][g]
            q = ejemplar(ROOIBOS, i, 1.5, 256, luz=0.85, viva=0.7)
            p.append((q[0], np.clip(q[1] * 1.5, 0, 1), q[2], W // 2 - q[3] // 2, H - q[4] + q[5]))
        p += hierbas(W, H, 256, 75 if g not in (3, 6) else 40, (1.3, 2.5))
        poner(1024 + (g % 2) * 512, 1024 + (g // 2) * 256, W, H, tapiz(W, H, p), 0.6)
    guardar(ocho(C), 'plantas-costa', 82)
    b = lambda z: (np.clip(z, 0, 1) * 255).astype(np.uint8)
    guardar(Image.fromarray(np.dstack([b(N[..., 0]), b(N[..., 1]), b(A)])), 'plantas-costa-relieve', 74)


PASOS = [cielo, horizonte, suelos, plantas]
if __name__ == '__main__':
    for paso in PASOS:
        if len(sys.argv) < 3 or paso.__name__ in sys.argv[2:]:
            paso()
