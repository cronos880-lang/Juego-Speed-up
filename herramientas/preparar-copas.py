"""Techo de copas del bosque visto desde la carretera: abetos fotografiados, apretados y con la luz de arriba. Se repite sin costura.

Uso: python3 herramientas/preparar-copas.py   (parte de arboles.webp y arboles-relieve.webp)
"""
from pathlib import Path
import random
import numpy as np
from PIL import Image

R = Path(__file__).resolve().parent.parent / 'src/recursos/decorado'
N = 1024
color = np.asarray(Image.open(R / 'arboles.webp').convert('RGB')) / 255
relieve = np.asarray(Image.open(R / 'arboles-relieve.webp').convert('RGB')) / 255
lista = []
for col, fila in [(0, 0), (1, 0), (2, 0), (0, 1), (1, 1), (0, 1), (1, 1)]:
    y0, x0 = fila * 1024, col * 512
    c, r = color[y0:y0 + 1024, x0:x0 + 512], relieve[y0:y0 + 1024, x0:x0 + 512]
    # Luz del cielo y del sol según el relieve, y copa clara sobre un pie en sombra.
    luz = 0.55 + 0.9 * np.clip((r[..., 1] - 0.5) * 1.1 + (0.5 - r[..., 0]) * 0.8 + 0.25, 0, 1)
    alto = np.linspace(1.35, 0.3, 1024)[:, None]
    c = np.clip(c * (luz * alto)[..., None] * 1.55, 0, 1)
    a = np.clip((r[..., 2] - 0.25) * 2.2, 0, 1)
    lista.append(Image.fromarray((np.dstack([c, a]) * 255).astype(np.uint8), 'RGBA').crop((0, 0, 512, 760 if fila == 0 else 1000)))

azar = random.Random(12)
lienzo = Image.new('RGB', (N, N), (24, 30, 17))
arboles = []
for i in range(230):
    arboles.append((azar.randrange(N), (i + azar.random()) / 230 * N, azar.choice(lista), azar.uniform(0.24, 0.4), azar.random() < 0.5, azar.uniform(0.72, 1.2)))
# Dos vueltas: la segunda tapa la costura de arriba con lo que ya había abajo.
for vuelta in (-1, 0, 1):
    for x, y, foto, e, espejo, tono in arboles:
        f = foto.resize((int(foto.width * e), int(foto.height * e)), Image.LANCZOS)
        if espejo:
            f = f.transpose(Image.FLIP_LEFT_RIGHT)
        *rgb, a = f.split()
        f = Image.merge('RGBA', [b.point(lambda v, t=tono: min(255, int(v * t))) for b in rgb] + [a])
        for dx in (-N, 0, N):
            lienzo.paste(f, (int(x) - f.width // 2 + dx, int(y) - f.height + vuelta * N), f)
lienzo.save(R / 'copas-bosque.webp', quality=78, method=6)
