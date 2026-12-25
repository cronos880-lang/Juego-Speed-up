"""Pinta la calzada: asfalto, roderas, grietas, parches, líneas gastadas y arcén de grava.

Uso: python3 herramientas/preparar-asfalto.py CARPETA_ORIGINALES [estrecha]

Con `estrecha`, la carretera de montaña: un carril por sentido, más parcheada, y archivos `asfalto-estrecho*`.

En la carpeta: aerial_asphalt_01_diff_1k.jpg, asphalt_01_diff_1k.jpg, asphalt_01_nor_gl_1k.jpg y gravel_floor_02.jpg,
todos CC0 de Poly Haven. Escribe tres imágenes en `src/recursos/decorado/`:
asfalto (color), asfalto-datos (rojo: grava, verde: brillo) y asfalto-grano (rojo y verde: relieve, azul: claridad).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

O = Path(sys.argv[1])
D = Path(__file__).resolve().parent.parent / 'src/recursos/decorado'
ESTRECHA = 'estrecha' in sys.argv[2:]
MEDIO, LARGO = 6.5 if ESTRECHA else 12.2, 48.0  # Metros a cada lado del eje y a lo largo.
BORDE = 4.9 if ESTRECHA else 9.0  # Hasta dónde hay asfalto.
W, H = 1152 if ESTRECHA else 2048, 4096
azar = np.random.default_rng(21)
px = lambda m: (m + MEDIO) / (2 * MEDIO) * W
py = lambda m: m / LARGO * H
X = np.broadcast_to(((np.arange(W) + 0.5) / W * 2 - 1) * MEDIO, (H, W)).astype(np.float32)
Y = np.broadcast_to(((np.arange(H) + 0.5) / H * LARGO)[:, None], (H, W)).astype(np.float32)


def ruido(nx, ny, octavas=4):
    """Ruido suave entre 0 y 1 que se repite sin costura a lo largo."""
    total, peso = np.zeros((H, W), np.float32), 0
    for o in range(octavas):
        a, b = nx * 2 ** o, ny * 2 ** o
        t = azar.random((b, a + 1)).astype(np.float32)
        t = np.vstack([t[-2:], t, t[:3]])
        im = Image.fromarray(t).resize((W, H * (b + 5) // b), Image.BICUBIC)
        corte = round(H * 2.5 / b)
        total += np.asarray(im)[corte:corte + H] * 0.5 ** o
        peso += 0.5 ** o
    return np.clip(total / peso, 0, 1)


def gris(nombre):
    return np.asarray(Image.open(O / nombre).convert('L')).astype(np.float32) / 255


def suave(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def losa(foto, metros):
    """Reparte una foto repetible por toda la calzada; a lo largo cabe un número entero de veces."""
    n = max(1, round(LARGO / metros))
    lado = H // n
    f = np.asarray(Image.fromarray(foto).resize((round(W * (LARGO / n) / (2 * MEDIO)), lado), Image.LANCZOS))
    return np.tile(f, (n + 1, W // f.shape[1] + 2))[:H, :W]


def trazos(lista):
    """Líneas quebradas con su grosor; lo que se sale por un extremo entra por el otro."""
    im = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(im)
    for puntos, grosor, fuerza in lista:
        for k in range(len(puntos) - 1):
            for v in (-H, 0, H):
                (a, b), (c, e) = puntos[k], puntos[k + 1]
                d.line([a, b + v, c, e + v], fill=fuerza, width=grosor)
    return np.asarray(im.filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255


# Asfalto visto desde arriba: dos trozos de la foto, fundidos para que no se note que se repite.
foto = gris('aerial_asphalt_01_diff_1k.jpg')
foto = foto / foto.mean()
a = losa(foto, 24)
b = np.roll(np.roll(a[:, ::-1], W // 3, 1), H // 5, 0)
mezcla = suave(0.42, 0.58, ruido(3, 6, 3))
base = (a * mezcla + b * (1 - mezcla))
grande, medio, fino = ruido(5, 10, 4), ruido(18, 36, 4), ruido(90, 180, 3)
tono = 0.215 * (1 + (base - 1) * 1.15) * (0.86 + 0.28 * grande) * (0.95 + 0.1 * medio)
brillo = 0.24 + 0.16 * medio + (base - 1) * -0.25

# Roderas: el paso de los coches pule y oscurece, pero no igual en todas partes. En medio del carril gotea aceite.
ondula = (ruido(4, 6, 3) - 0.5) * 0.5
for c in (2.0, -2.0) if ESTRECHA else (1.8, 5.4, -1.8, -5.4):
    for l in (-0.8, 0.8):
        r = np.exp(-((X - c - l - ondula * 0.5) / 0.36) ** 2) * (0.35 + 0.95 * ruido(4, 14, 3))
        tono *= 1 - 0.2 * r
        brillo += 0.16 * r
    aceite = np.exp(-((X - c - ondula * 0.4) / 0.24) ** 2) * suave(0.4, 0.75, ruido(10, 40, 3))
    tono *= 1 - 0.26 * aceite
    brillo += 0.12 * aceite

# Parches: cortes rectos con su cordón de brea, de asfalto más nuevo o más viejo que el resto.
PARCHES = ((0.5, 4, 2.9, 7.5, 0.84), (-4.1, 14, 3.4, 9.2, 0.9), (2.9, 21, 1.7, 3.4, 0.8), (-0.6, 29, 1.9, 2.6, 0.88), (0.9, 35, 3.2, 8.5, 0.92), (-4.2, 40, 1.5, 3.8, 0.82)) if ESTRECHA else ((3.95, 5, 2.7, 9.5, 0.86), (-7.05, 15, 3.1, 5.2, 0.88), (0.42, 27.5, 2.2, 3.6, 0.9), (-3.3, 33, 2.9, 11, 0.92), (4.4, 38.5, 1.3, 1.6, 0.8), (-6.6, 1.5, 1.2, 2.1, 0.84))
for x, y, w, l, f in PARCHES:
    d = np.maximum(np.abs(X - x - w / 2) - w / 2, np.abs(Y - y - l / 2) - l / 2) + (fino - 0.5) * 0.05 + (medio - 0.5) * 0.05
    dentro = suave(0.02, -0.02, d)
    tono = tono * (1 - dentro) + (0.215 * f * (0.92 + 0.16 * medio) * (0.45 + 0.55 * base)) * dentro
    cordon = np.exp(-((d - 0.01) / 0.045) ** 2) * (0.35 + 0.65 * suave(0.3, 0.6, medio))
    tono *= 1 - 0.6 * cordon
    brillo = brillo * (1 - 0.35 * dentro) + 0.3 * cordon

# Grietas: una red fina, y unas pocas más gruesas selladas con brea.
grietas, selladas = [], []


def grieta(x, y, rumbo, pasos, grosor, lista, fuerza=230, ramas=0.05):
    p = [(px(x), py(y))]
    for _ in range(pasos):
        rumbo += azar.normal(0, 0.24)
        paso = azar.uniform(5, 15)
        p.append((p[-1][0] + np.cos(rumbo) * paso, p[-1][1] + np.sin(rumbo) * paso))
        if ramas and azar.random() < ramas:
            q = p[-1]
            grieta(q[0] / W * 2 * MEDIO - MEDIO, q[1] / H * LARGO, rumbo + azar.choice([-1, 1]) * azar.uniform(0.6, 1.3), pasos // 3, max(1, grosor - 1), lista, fuerza, 0)
    lista.append((p, grosor, fuerza))


for _ in range(17):
    transversal = azar.random() < 0.55
    grieta(azar.uniform(-BORDE + 0.4, BORDE - 3), azar.uniform(0, LARGO), 0.06 if transversal else 1.55, int(azar.integers(25, 90)), int(azar.integers(1, 3)), grietas)
# Piel de cocodrilo en dos roderas cansadas.
for cx, cy in ((2.9, 13), (-2.9, 26), (-1.2, 44)) if ESTRECHA else ((6.2, 21), (-2.6, 9)):
    for _ in range(46):
        grieta(cx + azar.normal(0, 0.32), cy + azar.normal(0, 1.1), azar.uniform(0, 6.28), 7, 1, grietas, 170, 0.2)
for x, y, r, n in ((-4.6, 10, 0.03, 90), (0.6, 24.5, 0.03, 70), (-1.2, 33, 1.57, 120), (3.4, 28, 1.57, 80)) if ESTRECHA else ((-8.4, 12, 0.02, 150), (0.5, 24.5, 0.03, 70), (-1.0, 40, 1.57, 120), (7.0, 30, 1.57, 80)):
    grieta(x, y, r, n, 6, selladas, 235, 0.02)
g = trazos(grietas)
tono *= 1 - 0.62 * g
brillo -= 0.2 * g
g = trazos(selladas) * (0.6 + 0.4 * medio)
tono = tono * (1 - g * 0.72) + 0.03 * g * 0.72
brillo += 0.34 * g
# Juntas entre pasadas de la extendedora, en la división de los carriles.
for x in (0.0,) if ESTRECHA else (0.0, 3.86, -3.86):
    j = np.exp(-((X - x - (ondula * 0.12)) / 0.022) ** 2) * suave(0.3, 0.7, ruido(3, 24, 3))
    tono *= 1 - 0.42 * j

color = np.stack([tono, tono * 0.985, tono * 0.97], -1)

# Líneas pintadas: saltan antes donde pisan las ruedas y donde el asfalto está más áspero.
desgaste = 0.55 * fino + 0.45 * medio
def linea(x, ancho, rgb, tramos, minimo):
    d = np.abs(X - x) - ancho / 2 + (fino - 0.5) * 0.02
    m = suave(0.008, -0.008, d)
    if tramos:
        cerca = np.zeros_like(m)
        for p, q in tramos:
            cerca = np.maximum(cerca, suave(-0.02, 0.02, np.minimum(Y - p, q - Y)))
        m = m * cerca
    m = m * (0.3 + 0.7 * suave(minimo, minimo + 0.1, desgaste)) * (1 - 0.6 * trazos_todos)
    p = np.array(rgb, np.float32) * (0.82 + 0.3 * (base[..., None] - 0.5)) * (0.9 + 0.16 * medio[..., None])
    color[:] = color * (1 - m[..., None]) + p * m[..., None]
    global brillo
    brillo = brillo * (1 - m * 0.5) + 0.2 * m


trazos_todos = np.clip(trazos(grietas) + trazos(selladas), 0, 1)
blanco, amarillo = (0.76, 0.74, 0.69), (0.8, 0.55, 0.13)
rayas = [(2 + 12 * k, 6 + 12 * k) for k in range(4)]
if ESTRECHA:
    # Aquí se adelanta por el otro carril: la línea del centro va a trazos.
    linea(-3.95, 0.14, blanco, None, 0.34)
    linea(3.95, 0.14, blanco, None, 0.34)
    linea(0, 0.14, blanco, rayas, 0.36)
else:
    linea(-7.2, 0.18, blanco, None, 0.3)
    linea(7.2, 0.18, blanco, None, 0.3)
    linea(-3.6, 0.15, blanco, rayas, 0.36)
    linea(3.6, 0.15, blanco, rayas, 0.36)
    linea(-0.17, 0.13, amarillo, None, 0.36)
    linea(0.17, 0.13, amarillo, None, 0.36)

# El asfalto acaba en un canto roto; la grava y el polvo se meten encima.
grava = gris('gravel_floor_02.jpg')
grava = losa(grava / grava.mean(), 4)
canto = np.abs(X) - BORDE + (ruido(6, 30, 5) - 0.5) * 0.9 + (fino - 0.5) * 0.35
tierra = suave(-0.12, 0.05, canto)
polvo = suave(-1.5, 0.1, canto) * suave(0.35, 0.75, 0.5 * fino + 0.5 * medio) * 0.75
suelto = suave(1.16, 1.5, grava) * suave(-1.3, 0.1, canto) * 0.9
tierra = np.clip(tierra + (1 - tierra) * np.maximum(polvo, suelto), 0, 1)
suelo = 0.5 * (0.35 + 0.65 * grava) * (0.72 + 0.55 * grande) * (0.86 + 0.28 * medio)
# Rodadas en la grava de quien se ha salido.
for x in (5.9, -6.1) if ESTRECHA else (9.9, -10.2):
    suelo *= 1 - 0.2 * np.exp(-((np.abs(X - x - ondula) - 0.0) / 0.2) ** 2)
suelo *= 1 - 0.35 * suave(0.14, 0.02, np.abs(canto - 0.06))
color = color * (1 - tierra[..., None]) + suelo[..., None] * tierra[..., None]
brillo = brillo * (1 - tierra)

guardar = lambda a, n, q: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(D / f'{n}.webp', quality=q, method=6)
nombre = 'asfalto-estrecho' if ESTRECHA else 'asfalto'
guardar(color, nombre, 74)
datos = Image.fromarray((np.clip(np.stack([tierra, brillo, np.zeros_like(tierra)], -1), 0, 1) * 255).astype(np.uint8)).resize((W // 4, 1024), Image.BOX)
datos.save(D / f'{nombre}-datos.webp', quality=80, method=6)
if ESTRECHA:
    sys.exit()  # El grano es el mismo.

# Grano: relieve y claridad de la foto, sin sus manchas grandes para que no se vean repetidas.
n = np.asarray(Image.open(O / 'asphalt_01_nor_gl_1k.jpg').convert('RGB').resize((512, 512), Image.LANCZOS)).astype(np.float32) / 255
im = Image.open(O / 'asphalt_01_diff_1k.jpg').convert('L').resize((512, 512), Image.LANCZOS)
l = np.asarray(im).astype(np.float32) / 255
t = np.tile(l, (3, 3))
fondo = np.asarray(Image.fromarray((t * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(22))).astype(np.float32)[512:1024, 512:1024] / 255
l = 0.5 + (l - fondo) * 3.2
r = np.stack([0.5 + (n[..., 0] - n[..., 0].mean()) * 1.5, 0.5 + (n[..., 1] - n[..., 1].mean()) * 1.5, l], -1)
guardar(r, 'asfalto-grano', 80)
