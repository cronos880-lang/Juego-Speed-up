"""Prepara el horizonte de la ruta de montaña a partir de panorámicas CC0 de Poly Haven.

Uso: python3 herramientas/preparar-sierra.py CARPETA_ORIGINALES [paso]

En `cielo/`: alps_field.jpg y lago_disola.jpg. En `tex/`, a 1K: rocky_terrain_02, grass_path_2, old_stone_wall,
weathered_planks y pine_bark. Escribe en `src/recursos/decorado/`.
"""
import importlib.util
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
_e = importlib.util.spec_from_file_location('desierto', Path(__file__).with_name('preparar-desierto.py'))
base = importlib.util.module_from_spec(_e)
_e.loader.exec_module(base)
guardar, borroso, suave, LUM = (getattr(base, k) for k in ('guardar', 'borroso', 'suave', 'LUM'))
O = Path(sys.argv[1])
# El mismo cielo que la ciudad de día, con algo más de bruma azul.
BRUMA = np.array([0.50, 0.61, 0.76])


def cresta(im, aprox, margen):
    """Perfil de la montaña: el camino más continuo por donde el cielo deja de ser cielo, cerca de una línea dibujada a mano."""
    H, W = im.shape[:2]
    cielo = borroso((im[..., 2] - im[..., 0]) * 1.4 + im @ LUM * 0.8, 1.2)
    filo = np.zeros((H, W), np.float32)
    filo[4:-4] = cielo[:-8] - cielo[8:]
    centro = np.interp(np.arange(W), *np.array(aprox).T)
    n = 2 * margen + 1
    coste = np.zeros((W, n))
    filas = (centro[:, None] + np.arange(-margen, margen + 1)).round().astype(int).clip(0, H - 1)
    valor = -filo[filas, np.arange(W)[:, None]]
    paso = np.zeros((W, n), int)
    coste[0] = valor[0]
    salto = 5
    for x in range(1, W):
        opciones = np.stack([np.concatenate([np.full(max(0, -d), 9e9), coste[x - 1][max(0, d):n + min(0, d)], np.full(max(0, d), 9e9)]) + 0.012 * abs(d) for d in range(-salto, salto + 1)])
        k = opciones.argmin(0)
        paso[x] = k - salto
        coste[x] = opciones[k, np.arange(n)] + valor[x]
    j = int(coste[-1].argmin())
    y = np.zeros(W)
    for x in range(W - 1, -1, -1):
        y[x] = filas[x, j]
        j = int(np.clip(j + paso[x, j], 0, n - 1))
    return y


def abrir(nombre):
    """La franja del horizonte, de 30 grados por encima a 5 por debajo, a la mitad de su tamaño."""
    im = Image.open(O / f'cielo/{nombre}.jpg').convert('RGB').resize((4096, 2048), Image.LANCZOS)
    return np.asarray(im).astype(np.float32)[683:1081] / 255


def recorte(im, aprox, margen=16):
    # Las líneas se tomaron en una tira de 2400 puntos que empieza en la fila 700.
    k = 4096 / 2400
    y = cresta(im, [(x * k, v * k + 17) for x, v in aprox], margen)
    alfa = suave(-0.8, 1.2, np.arange(im.shape[0])[:, None] - y[None])
    return im ** 2.2, alfa, y


def horizonte():
    W, H, SUELO = 4096, 384, 341
    alpes, alfa, _ = recorte(abrir('alps_field'), [
        (0, 42), (130, 45), (200, 65), (240, 85), (300, 97), (400, 108), (480, 115), (560, 128), (650, 155), (670, 160), (760, 130), (835, 108), (870, 68), (940, 38),
        (1000, 30), (1070, 18), (1150, 25), (1195, 35), (1280, 15), (1370, 8), (1430, 15), (1470, 15), (1540, 50), (1640, 85), (1760, 130), (1800, 133), (1860, 122), (1895, 133),
        (1910, 125), (1960, 103), (2080, 80), (2200, 65), (2320, 40), (2400, 43)])
    lago, alfa2, _ = recorte(abrir('lago_disola'), [
        (0, 47), (1520, 160), (1600, 135), (1700, 100), (1750, 102), (1830, 76), (1950, 52), (1980, 65), (2080, 40), (2130, 30), (2180, 50), (2260, 75), (2340, 45), (2400, 42)], 12)
    fila = np.arange(398)[:, None]
    # El prado del primer término no se verá: lo tapan los árboles. Se funde con la bruma.
    bajo = suave(250, 345, fila)[..., None]
    lum = (alpes @ LUM)[..., None]
    alpes = (alpes * 0.75 + lum * 0.25) * 1.25
    # Más bruma en lo hondo, y también en el macizo que en la foto estaba a contraluz.
    b = 0.2 + 0.5 * bajo
    alpes = alpes * (1 - b) + BRUMA * b * 0.92
    out = np.zeros((398, W, 3))
    a = np.zeros((398, W))
    # Al fondo, los picos nevados: dos veces, asomando por los valles.
    x0, x1 = 2590, 3480
    pico = lago[:, x0:x1]
    borde = suave(0, 130, np.arange(x1 - x0)) * suave(0, 130, (x1 - x0) - 1 - np.arange(x1 - x0))
    for donde, espejo in ((880, False), (2760, True)):
        p, q = pico, alfa2[:, x0:x1] * borde
        if espejo:
            p, q = p[:, ::-1], q[:, ::-1]
        p = p * 0.5 * 1.25 + BRUMA * 0.5
        s = slice(donde, donde + x1 - x0)
        # Los lados se hunden en vez de volverse transparentes.
        hunde = ((1 - borde) * 120).astype(int)
        if espejo:
            hunde = hunde[::-1]
        for i in range(x1 - x0):
            col, al = np.roll(p[:, i], hunde[i], 0), np.roll(alfa2[:, x0:x1][:, ::-1][:, i] if espejo else alfa2[:, x0:x1][:, i], hunde[i])
            al[:hunde[i]] = 0
            out[:, donde + i], a[:, donde + i] = col, al
    m = alfa[..., None]
    out = out * (1 - m) + alpes * m
    a = np.maximum(a, alfa)
    # Un color parecido en lo transparente, para que el filo no quede claro.
    out = np.where(a[..., None] < 0.02, BRUMA * 0.7, out)
    im = np.concatenate([np.clip(out, 0, 1) ** (1 / 2.2), a[..., None]], -1)[:H]
    guardar(Image.fromarray((im * 255).astype(np.uint8), 'RGBA'), 'horizonte-sierra', 84)


def tono(im, color, viveza=1.0, claro=1.0):
    lum = (im @ LUM)[..., None]
    return np.clip((lum + (im - lum) * viveza) * np.array(color) * claro, 0, 1)


def suelos():
    """Prado de altura, grava de la cuneta, muro de piedra, tablas y corteza."""
    def abre(n, w, h=None):
        return (np.asarray(Image.open(O / f'tex/{n}.jpg').convert('RGB').resize((w, h or w), Image.LANCZOS)).astype(np.float32) / 255) ** 2.2

    def guarda(q, n, calidad=78):
        guardar(Image.fromarray((np.clip(q, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)), n, calidad)
    # El verde de la foto es de campo de golf: el de la montaña tira a amarillo y a gris.
    guarda(tono(abre('rocky_terrain_02', 1024), (1.02, 1.12, 1.15), 0.8, 1.5), 'prado-sierra')
    guarda(tono(abre('grass_path_2', 1024), (0.98, 1.0, 1.05), 0.8, 0.95), 'grava-sierra')
    muro = abre('old_stone_wall', 1024)
    guarda(tono(muro[:512], (0.97, 1.0, 1.06), 0.7, 0.95), 'muro-sierra')
    guarda(tono(abre('weathered_planks', 512), (1.25, 1.0, 0.82), 1.1, 2.1), 'tablas-sierra')
    guarda(tono(abre('pine_bark', 512), (1.0, 0.95, 0.9), 0.6, 1.1), 'corteza-sierra')


PASOS = [horizonte, suelos]
if __name__ == '__main__':
    for f in PASOS:
        if len(sys.argv) < 3 or f.__name__ in sys.argv[2:]:
            f()
