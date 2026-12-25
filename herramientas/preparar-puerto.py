"""Prepara las fotografías de la ciudad de día y del puerto a partir de los originales CC0 de Poly Haven.

Uso: python3 herramientas/preparar-puerto.py CARPETA_ORIGINALES [paso]

La carpeta contiene `cielo/` (panorámicas), `tex/` (chapas, hormigones y ladrillo) y `zip/` (fachadas de ambientCG). Escribe en `src/recursos/decorado/`.
"""
import importlib.util
import io
import sys
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

_e = importlib.util.spec_from_file_location('desierto', Path(__file__).with_name('preparar-desierto.py'))
base = importlib.util.module_from_spec(_e)
_e.loader.exec_module(base)
guardar, ocho, borroso, muestrear, suave, lineal, viveza, fractal, ruido, LUM = (getattr(base, k) for k in ('guardar', 'ocho', 'borroso', 'muestrear', 'suave', 'lineal', 'viveza', 'fractal', 'ruido', 'LUM'))
D = Path(__file__).resolve().parent.parent / 'src/recursos/decorado'
azar = np.random.default_rng(41)
BRUMA = np.array([0.50, 0.61, 0.76])
# Igual que `sol` y `luz` de la ruta en `rutas.ts`.
SOL_GIRO = 140


def cielo():
    """De 90 grados de altura a 6 bajo el horizonte; el sol, a un cuarto del ancho."""
    q = lineal('cielo/kloofendal_48d_partly_cloudy_puresky.jpg', (4096, 2048))
    l = borroso(q[:1024].sum(-1), 20)
    l[700:] = 0
    sol = (int(l.argmax()) % 4096 + 0.5) / 4096
    W, H = 3072, 819
    u, e = np.meshgrid((np.arange(W) + 0.5) / W - 0.25 + sol, 90 - (np.arange(H) + 0.5) * 96 / H)
    c = muestrear(q, u, np.maximum(e, 0.6))
    # La foto viene muy saturada: el azul se aclara y las nubes ganan luz.
    c = viveza(c ** 0.86, 0.78, (1.12, 1.06, 0.98))
    k = (1 - suave(0.5, 15, e))[..., None] * 0.86
    c = c * (1 - k) + BRUMA * k
    guardar(ocho(c + azar.normal(0, 0.004, (H, W, 1))), 'cielo-dia', 84)
    print(' sol', sol, 'media', c[:760].mean((0, 1)).round(3))
    r = np.zeros((256, 512, 3), np.float32)
    r[:128] = np.roll(np.asarray(ocho(c).resize((512, 137), Image.LANCZOS)).astype(np.float32)[:128] / 255, -round(SOL_GIRO / 360 * 512), 1)
    r[128:] = np.array([0.42, 0.42, 0.43])
    guardar(Image.fromarray((r * 255).astype(np.uint8)), 'reflejo-dia', 88)


def edificios(lienzo, H, capas, suelo, donde=None, talla=1.0):
    """Capas de edificios con fachadas de verdad, cada una con su bruma, y dos caras: una al sol y otra en sombra."""
    W = lienzo.shape[1]
    F = [(np.asarray(Image.open(D / f'fachada-{f}.webp').convert('RGB').resize((1024, 1024), Image.LANCZOS)).astype(np.float32) / 255) ** 2.2 for f in ('021', '022', '023', '025', '020')]
    F[2] = F[2] * [0.8, 0.95, 1.15]
    for alto, bruma, ancho in capas:
        x = 0
        while x < W:
            w = int(azar.uniform(*ancho) * talla)
            densa = 1 if donde is None else float(donde(x / W))
            if azar.random() > densa:
                x += w
                continue
            a = int((alto * 0.25 + azar.random() ** 2.2 * alto) * (0.35 + 0.65 * densa))
            c = F[int(azar.integers(0, len(F)))]
            # La fachada se repite las veces que haga falta: a esa distancia, cada punto abarca más de medio metro.
            e = 14
            i, j = (np.arange(a * e) + azar.integers(0, 1024)) % 1024, (np.arange(w * e) + azar.integers(0, 1024)) % 1024
            r = c[np.ix_(i, j)].reshape(a, e, w, e, 3).mean((1, 3))
            r = np.minimum(r * azar.uniform(1.0, 1.9), 0.6) * np.array([1, azar.uniform(0.94, 1), azar.uniform(0.84, 1.05)])
            corte = int(w * azar.uniform(0.25, 0.75))
            luz = np.where(np.arange(w) < corte, 1.25, 0.5)[None, :, None] * np.array([1, 0.97, 0.92]) + np.array([0.02, 0.03, 0.05])
            r = r * luz
            b = bruma + (1 - bruma) * 0.35 * (1 - np.arange(a)[::-1, None, None] / max(a, 60)).clip(0, 1) ** 2
            r = r * (1 - b) + BRUMA * b
            for (px, pw, py, pa) in [(x, w, suelo - a, a)] + ([(x + w // 4, w // 2, suelo - a - a // 7, a // 7)] if azar.random() < 0.45 else []):
                x1 = min(px + pw, W)
                y0 = max(py, 0)
                trozo = r[:py + pa - y0, :x1 - px]
                lienzo[y0:y0 + trozo.shape[0], px:px + trozo.shape[1], :3] = trozo
                lienzo[y0:y0 + trozo.shape[0], px:px + trozo.shape[1], 3] = 1
            x += int(w * azar.uniform(0.7, 1.25))


def acabar(q, nombre):
    """`q` viene al doble de tamaño: se junta de dos en dos para que los bordes queden lisos."""
    c, a = base.reducir(q[..., :3], q[..., 3], 2)
    guardar(Image.fromarray(np.dstack([np.asarray(ocho(c)), (np.clip(a, 0, 1) * 255).astype(np.uint8)])), nombre, 86)


def horizonte_centro():
    """El perfil de la ciudad a pleno día."""
    W, H = 8192, 512
    q = np.zeros((H, W, 4), np.float32)
    edificios(q, H, ((330, 0.8, (30, 80)), (270, 0.62, (40, 100)), (190, 0.42, (50, 120))), H)
    acabar(q, 'horizonte-centro')


def horizonte_puerto():
    """La bahía: montes bajos en la otra orilla, la ciudad al frente, grúas lejanas y mar abierto a la izquierda."""
    W, H = 8192, 512
    AGUA = round(H * (250 - 45) / 250)
    q = np.zeros((H, W, 4), np.float32)
    u = np.arange(W) / W
    vuelta = lambda n, f: np.sin(2 * np.pi * (u * n + f))
    # Mar abierto entre estas direcciones (0 es el frente; 0,75, la izquierda).
    tierra = 1 - suave(0.62, 0.68, u) * (1 - suave(0.83, 0.9, u))
    y = np.arange(H)[:, None]
    for alto, bruma, semilla in ((95, 0.88, 1), (62, 0.76, 2), (34, 0.6, 3)):
        c = 0.5 + 0.2 * vuelta(3, semilla * 0.37) + 0.16 * vuelta(7, semilla * 0.71) + 0.1 * vuelta(17, semilla * 0.13)
        c += (fractal(u * 90 + semilla * 50, np.zeros(W) + semilla, 5) - 0.5) * 0.35 * np.minimum(1, np.minimum(u, 1 - u) * 60)
        cima = AGUA - np.clip(c, 0.05, 1.2) * alto * tierra
        m = np.clip(y - cima[None], 0, 1) * (y < AGUA) * (tierra > 0.02)
        manchas = 0.6 + 0.8 * fractal(np.broadcast_to(u[None] * 260 + semilla * 9, (H, W)), np.broadcast_to(y / 16 + semilla * 7, (H, W)).astype(np.float64), 4)
        verde = np.array([0.075, 0.105, 0.05]) * manchas[..., None]
        color = verde * (1 - bruma) + BRUMA * 0.96 * bruma
        q[..., :3] = q[..., :3] * (1 - m[..., None]) + color * m[..., None]
        q[..., 3] = np.maximum(q[..., 3], m)
    frente = lambda t: np.clip(1.25 - np.abs(((t + 0.5) % 1) - 0.53) / 0.12, 0, 1)
    edificios(q, H, ((230, 0.74, (16, 42)), (170, 0.6, (18, 48)), (90, 0.5, (20, 60))), AGUA - 3, frente)
    # Grúas del otro muelle y barcos fondeados.
    im = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(im)
    for x in list(range(1500, 2500, 88)) + list(range(5000, 5300, 95)):
        s = 1 if (x // 88) % 3 else -1
        d.line([x, AGUA, x, AGUA - 52], fill=255, width=3)
        d.line([x + 17, AGUA, x + 17, AGUA - 52], fill=255, width=3)
        d.line([x - 34 * s, AGUA - 38, x + 52 * s, AGUA - 38], fill=255, width=3)
        d.line([x + 8, AGUA - 70, x - 30 * s, AGUA - 38], fill=255, width=2)
        d.line([x + 8, AGUA - 70, x + 48 * s, AGUA - 38], fill=255, width=2)
    m = np.asarray(im.filter(ImageFilter.GaussianBlur(0.6))).astype(np.float32)[..., None] / 255
    q[..., :3] = q[..., :3] * (1 - m) + (np.array([0.32, 0.12, 0.08]) * 0.4 + BRUMA * 0.6) * m
    q[..., 3] = np.maximum(q[..., 3], m[..., 0])
    for x, l in ((5480, 150), (6050, 90), (6420, 190), (4700, 120)):
        casco = np.array([0.16, 0.05, 0.05]) * 0.4 + BRUMA * 0.6
        q[AGUA - 9:AGUA, x:x + l] = [*casco, 1]
        for k in range(x + 14, x + l - 34, 9):
            t = np.array([[0.5, 0.15, 0.08], [0.1, 0.2, 0.42], [0.5, 0.5, 0.5], [0.12, 0.3, 0.2]])[int(azar.integers(0, 4))]
            q[AGUA - 9 - int(azar.integers(5, 14)):AGUA - 9, k:k + 8] = [*(t * 0.45 + BRUMA * 0.55), 1]
        q[AGUA - 34:AGUA - 9, x + l - 28:x + l - 14] = [*(np.array([0.8, 0.8, 0.78]) * 0.6 + BRUMA * 0.4), 1]
    acabar(q, 'horizonte-puerto')


def letra(n, estrecha=True):
    for f in ('/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
        if Path(f).exists():
            return ImageFont.truetype(f, n)
    return ImageFont.load_default(n)


def contenedores():
    """Lámina de 1024 × 1024: tres costados de 12,2 × 2,6 m y, abajo, las puertas y el techo. La pintura se tiñe
    después: el canal alfa dice cuánto. Lo rotulado, el óxido y los herrajes conservan su color. Navieras inventadas."""
    L = 1024
    chapa = lineal('tex/container_side.jpg', 1024) @ LUM
    oxido = lineal('tex/rust_coarse_01.jpg', 1024)
    chapa = chapa / borroso(np.tile(chapa, (3, 3)), 120)[L:2 * L, L:2 * L]
    salida, tinte = np.zeros((L, L, 3), np.float32), np.ones((L, L), np.float32)

    def panel(x0, y0, w, h, ondas, marco, rotulo, semilla, techo=False):
        X, Y = np.meshgrid(np.arange(w) + 0.5, np.arange(h) + 0.5)
        # Chapa ondulada: cada onda tiene una cara al sol, otra en sombra y dos llanos.
        t = (X / w * ondas) % 1
        onda = np.interp(t, [0, 0.18, 0.3, 0.5, 0.68, 0.8, 1], [1, 1, 0.52, 0.8, 0.8, 1.28, 1])
        q = 0.62 * onda * (0.4 + 0.6 * np.asarray(Image.fromarray(chapa).resize((w, h))))
        alma = (X > marco) & (X < w - marco) & (Y > marco) & (Y < h - marco)
        q = np.where(alma, q, 0.56)
        borde = np.minimum(np.minimum(X, w - X), np.minimum(Y, h - Y))
        q = q * (0.5 + 0.5 * suave(marco - 1, marco + 4, borde) + 0.5 * (borde < marco - 1))
        c, k = np.repeat(q[..., None], 3, -1).astype(np.float32), np.ones((h, w), np.float32)
        if rotulo:
            im = Image.new('L', (w, h), 0)
            rotulo(ImageDraw.Draw(im), w, h)
            m = np.asarray(im).astype(np.float32) / 255
            m = m * (0.55 + 0.45 * suave(0.35, 0.5, fractal(X / 20 + semilla, Y / 9, 4)))
            c = c * (1 - m[..., None]) + (onda[..., None] * np.array([0.8, 0.8, 0.78])) * m[..., None]
            k = k * (1 - m)
        # Óxido: en los cantos de abajo, en golpes sueltos y en chorretones.
        n = fractal(X / 34 + semilla * 7, Y / 26 + semilla, 5)
        chorro = fractal(X / 5 + semilla * 3, Y / 160 + semilla, 3)
        r = suave(0.72, 0.8, n + 0.12 * (Y / h) ** 3 + 0.16 * np.exp(-borde / 5)) * 0.85 + suave(0.62, 0.8, chorro) * 0.22
        r = np.clip(r, 0, 1)[..., None]
        ox = np.asarray(Image.fromarray((np.clip(oxido, 0, 1) * 255).astype(np.uint8)).resize((w, h))).astype(np.float32) / 255
        c = c * (1 - r) + ox * 1.5 * r
        k = k * (1 - r[..., 0])
        c = c * (0.72 + 0.5 * fractal(X / 90 + semilla, Y / 60, 3))[..., None]
        if techo:
            c = c * 0.9
        salida[y0:y0 + h, x0:x0 + w], tinte[y0:y0 + h, x0:x0 + w] = c, k
        return X, Y

    def codigo(d, x, y, t):
        d.text((x, y), t, font=letra(15), fill=235)

    def a(d, w, h):
        d.text((70, 62), 'NAVIRA', font=letra(120), fill=255)
        codigo(d, 830, 22, 'NVRU 418 207 3'); codigo(d, 905, 40, '45G1')

    def b(d, w, h):
        d.ellipse([92, 74, 202, 184], outline=255, width=16)
        d.polygon([(120, 142), (147, 98), (174, 142)], fill=255)
        d.text((232, 88), 'oceánica', font=letra(78), fill=255)
        codigo(d, 830, 22, 'OCNU 730 552 9'); codigo(d, 905, 40, '45G1')

    def lisa(d, w, h):
        codigo(d, 830, 22, 'TRSU 096 341 0'); codigo(d, 905, 40, '42G1')
        d.rectangle([40, 24, 150, 58], outline=200, width=3)

    for i, r in enumerate((a, b, lisa)):
        panel(0, i * 220, 1024, 220, 40, 8, r, i + 1)
    # Puertas: dos hojas con sus barras de cierre.
    X, Y = panel(0, 660, 256, 272, 2, 10, None, 5)
    z = np.s_[660:932, 0:256]
    c = np.repeat((0.6 * (0.85 + 0.15 * ruido(X / 30, Y / 30)))[..., None], 3, -1)
    c[np.abs(X - 128) < 2.5] = 0.1
    k = np.ones(X.shape, np.float32)
    for x in (42, 92, 164, 214):
        d = np.abs(X - x)
        c = np.where((d < 4)[..., None], 0.42 * (1 - d[..., None] / 9), np.where((d < 7)[..., None], c * 0.45, c))
        k = np.where(d < 4, 0.1, k)
        for y in (70, 200):
            m = (d < 9) & (np.abs(Y - y) < 7)
            c[m] = 0.25
    borde = np.minimum(np.minimum(X, 256 - X), np.minimum(Y, 272 - Y))
    c = c * (0.45 + 0.55 * suave(6, 11, borde) + 0.45 * (borde < 7))[..., None]
    r = suave(0.68, 0.8, fractal(X / 26, Y / 40, 4) + 0.14 * (Y / 272) ** 3)[..., None] * 0.7
    salida[z] = c * (1 - r) + np.array([0.2, 0.085, 0.035]) * r
    tinte[z] = k * (1 - r[..., 0])
    panel(256, 660, 768, 272, 46, 6, None, 9, True)
    q = np.dstack([np.asarray(ocho(salida)), (np.clip(tinte, 0.004, 1) * 255).astype(np.uint8)])
    Image.fromarray(q).save(D / 'contenedores.webp', quality=82, method=6, alpha_quality=80, exact=True)


def suelos():
    """Hormigón del muelle, con juntas, parches y manchas de aceite; y chapa de nave, que se tiñe después."""
    L = 1024
    X, Y = np.meshgrid(np.arange(L) + 0.5, np.arange(L) + 0.5)
    h = lineal('tex/concrete_floor_02.jpg', L)
    l = h @ LUM
    fina = l / borroso(np.tile(l, (3, 3)), 40)[L:2 * L, L:2 * L]
    # Ruido que se repite: se mezcla consigo mismo desplazado media vuelta.
    def cerrado(f):
        v = f(X, Y)
        kx, ky = suave(0, 1, np.abs(X / L - 0.5) * 2), suave(0, 1, np.abs(Y / L - 0.5) * 2)
        k = np.maximum(kx, ky)
        return v * (1 - k) + f((X + L / 2) % L + 3000, (Y + L / 2) % L + 3000) * k
    grande = cerrado(lambda x, y: fractal(x / 190, y / 190, 4))
    q = 0.235 * (0.62 + 0.38 * fina) * (0.72 + 0.56 * grande)
    # Losas de 5 m en un cuadro de 20: cada una fraguó con su tono.
    n = 4
    q = q * (0.9 + 0.2 * np.random.default_rng(4).random((n, n)))[(Y / L * n).astype(int), (X / L * n).astype(int)]
    j = np.minimum(np.abs((X / L * n + 0.5) % 1 - 0.5), np.abs((Y / L * n + 0.5) % 1 - 0.5)) * L / n
    q = q * (1 - 0.6 * np.exp(-(j / 1.6) ** 2)) * (1 - 0.15 * np.exp(-(j / 9) ** 2))
    aceite = suave(0.6, 0.78, cerrado(lambda x, y: fractal(x / 60 + 9, y / 60 + 4, 4)))
    q = q * (1 - 0.5 * aceite)
    guardar(ocho(q[..., None] * np.array([1.05, 1.0, 0.93])), 'hormigon-muelle', 74)
    print(' hormigón', q.mean().round(3))
    c = lineal('tex/corrugated_iron_03.jpg', L)
    lc = c @ LUM
    rel = lc / borroso(np.tile(lc, (3, 3)), 150)[L:2 * L, L:2 * L]
    rel = np.clip(1 + (rel - 1) * 1.7, 0.3, 1.8)[..., None]
    pardo = np.clip((c[..., 0] - c[..., 2] * 0.92) * 9, 0, 1)[..., None]
    guardar(ocho(0.52 * rel * (1 - pardo) + np.array([0.3, 0.14, 0.07]) * pardo), 'chapa-nave', 76)
    b = lineal('tex/factory_brick.jpg', L)
    guardar(ocho(viveza(b, 0.8, (1.25, 1.1, 1.0))), 'ladrillo-nave', 76)


def fachadas():
    """Fachadas a la luz del día. Color, con los cristales oscuros: el reflejo lo pone el juego. Relieve: rojo y verde,
    la pendiente; azul, a dónde llega el sol, porque los huecos de las ventanas se dan sombra a sí mismos."""
    L = 1024
    # Hacia el sol desde la acera de la derecha: por cada metro hacia fuera, cuánto hay que ir atrás y arriba.
    ATRAS, ARRIBA = 1.2, 2.3
    for f, lado, hueco in (('020C', 22, 0.45), ('021C', 42, 0.7), ('022C', 42, 0.6), ('023C', 31, 0.45), ('025C', 42, 0.55), ('018A', 21, 0.4)):
        z = zipfile.ZipFile(base.O / f'zip/Facade{f}-2K.zip')
        abrir = lambda k: Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(f'_{k}.jpg')))))
        leer = lambda k: np.asarray(abrir(k).convert('RGB').resize((L, L), Image.LANCZOS)).astype(np.float32) / 255
        c = leer('Color') ** 2.2
        n = leer('NormalGL')
        a = leer('AmbientOcclusion')[..., 0]
        h = np.asarray(abrir('Displacement').convert('I;16' if abrir('Displacement').mode.startswith('I') else 'L').resize((L, L), Image.BILINEAR)).astype(np.float32)
        h = (h - np.percentile(h, 0.5)) / (np.percentile(h, 99.5) - np.percentile(h, 0.5))
        rug = leer('Roughness')[..., 0]
        lum = c @ LUM
        if f == '020C':
            # Sus ventanas vienen encendidas: de día son cristal, y alguna tiene el estor bajado.
            y, x = np.mgrid[0:L, 0:L] / L * 6 + 0.5
            celda = x.astype(int) % 6 + 6 * (y.astype(int) % 6)
            fx, fy = x % 1, y % 1
            dentro = (np.abs(fx - 0.5) < 0.345) & (fy > 0.17) & (fy < 0.85)
            v = suave(0.16, 0.3, lum) * dentro
            estor = (azar.random(36) < 0.3)[celda] * (fy < azar.uniform(0.35, 0.7, 36)[celda])
            nuevo = np.where(estor[..., None], np.array([0.3, 0.285, 0.25]) * (0.8 + 0.2 * np.cos(fx * 60))[..., None], np.array([0.012, 0.016, 0.02]) * azar.uniform(0.6, 1.8, 36)[celda][..., None])
            c = c * (1 - v[..., None]) + nuevo * v[..., None]
        if f == '018A':
            v = suave(0.0, 0.02, c[..., 2] - c[..., 0] * 1.02) * (lum < 0.13)
            c = c * (1 - 0.8 * borroso(v.astype(np.float32), 1)[..., None])
        sol = np.ones((L, L), np.float32)
        pasos = 26
        for k in range(1, pasos + 1):
            fuera = k / pasos * hueco
            dx, dy = round(ATRAS * fuera / lado * L), round(ARRIBA * fuera / lado * L)
            tapa = np.roll(np.roll(h, dy, 0), -dx, 1) * hueco - h * hueco - fuera
            sol = np.minimum(sol, 1 - suave(0.0, 0.035, tapa))
        c = c * (0.35 + 0.65 * a[..., None])
        guardar(ocho(np.clip(c * 1.35, 0, 1)), f'fachada-{f[:3]}-dia', 78)
        guardar(Image.fromarray((np.clip(np.stack([n[..., 0], n[..., 1], sol], -1), 0, 1) * 255).astype(np.uint8)), f'fachada-{f[:3]}-relieve', 74)
        print(f, 'media', c.mean((0, 1)).round(3), 'rugosidad', rug.min().round(2), 'sol', sol.mean().round(2))


PASOS = [cielo, fachadas, horizonte_centro, horizonte_puerto, contenedores, suelos]
if __name__ == '__main__':
    for paso in PASOS:
        if len(sys.argv) < 3 or paso.__name__ in sys.argv[2:]:
            paso()
