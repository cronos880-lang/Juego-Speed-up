"""Prepara los sonidos del juego (golpes y un archivo por motor) y su índice a partir de grabaciones reales CC0 de Freesound.

Uso: python3 herramientas/preparar-sonido.py CARPETA_CON_LOS_MP3 [CARPETA_DE_SALIDA] [--solo-efectos]
La carpeta contiene las grabaciones con su número como nombre (457560.mp3…); la lista está en docs/CREDITOS.md.
Con --solo-efectos se rehacen los golpes y no se tocan los motores ni sus datos en sonidos.json.
Necesita ffmpeg, numpy y scipy.

Motor: se sigue el tono de una aceleración real, se cortan ciclos completos cerca de cada régimen y se
encadenan en desorden, para que el bucle no se note. Todos los bucles empiezan en la misma fase.

Golpes: capas de choques y golpes de coche reales (cuerpo grave, crujido de plástico y chapa, restos). Casi sin
notas sostenidas y con caída rápida: eso es lo que separa un golpe de coche de un cacharro metálico.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
import scipy.signal as S

SR = 48000
SOLO_EFECTOS = '--solo-efectos' in sys.argv
rutas = [a for a in sys.argv[1:] if not a.startswith('--')]
ORIGEN = Path(rutas[0])
SALIDA = Path(rutas[1]) if len(rutas) > 1 else Path(__file__).parent.parent / 'src/recursos'
azar = np.random.default_rng(7)


def cargar(n, a=0.0, b=999.0):
    crudo = subprocess.run(['ffmpeg', '-v', 'error', '-i', ORIGEN / f'{n}.mp3', '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(crudo, np.float32).astype(float)[int(a * SR):int(b * SR)]


def filtro(x, tipo, f, orden=2):
    return S.sosfiltfilt(S.butter(orden, f, tipo, fs=SR, output='sos'), x)


def realce(x, f, q, db):
    """Campana: sube o baja una zona del tono."""
    A = 10 ** (db / 40); w = 2 * np.pi * f / SR; al = np.sin(w) / (2 * q)
    return S.lfilter([1 + al * A, -2 * np.cos(w), 1 - al * A], [1 + al / A, -2 * np.cos(w), 1 - al / A], x)


def nivel(x):
    return np.sqrt(np.mean(x ** 2))


def fase(x, f0, f1, armonicos):
    """Vueltas acumuladas del tono principal en cada muestra: camino óptimo y ajuste fino."""
    paso, win, N = int(.01 * SR), 4096, 32768
    X = np.pad(x, (win // 2, win // 2 + paso)); v = np.hanning(win); T = np.arange(0, len(x), paso)
    M = np.array([np.abs(np.fft.rfft(X[t:t + win] * v, N)) for t in T]); M = np.log(M + 1e-3 * M.max())
    M -= np.array([np.convolve(m, np.ones(301) / 301, 'same') for m in M])
    F = np.arange(f0, f1, .5); E = sum(p * M[:, np.round(F * k * N / SR).astype(int)] for k, p in armonicos)
    K = 6; D = E[0]; R = []
    for i in range(1, len(T)):
        P = np.pad(D, K, constant_values=-1e9)
        V = np.array([P[K + j:K + j + len(F)] - .15 * abs(j) for j in range(-K, K + 1)])
        b = V.argmax(0); R.append(b - K); D = V.max(0) + E[i]
    j = D.argmax(); c = [j]
    for r in R[::-1]:
        j = np.clip(j + r[j], 0, len(F) - 1); c.append(j)
    n = np.arange(len(x)); f = S.savgol_filter(F[c[::-1]], 15, 2)
    ph = 2 * np.pi * np.cumsum(np.interp(n / SR, T / SR, f)) / SR
    for _ in range(2):
        z = x * np.exp(-1j * ph); z = filtro(z.real, 'low', 14) + 1j * filtro(z.imag, 'low', 14)
        ph = ph + filtro(np.unwrap(np.angle(z)), 'low', 7)
    return ph / (2 * np.pi)


def tejer(x, c, ciclo, hz, segundos, margen=.1):
    """Bucle de tono fijo hecho con trozos de ciclos completos alrededor de `hz`."""
    f = np.gradient(c) * SR
    sirve = np.flatnonzero(np.abs(np.log(f / hz)) < margen)
    a, b = np.ceil(c[sirve[0]]), np.floor(c[sirve[-1]])
    # Volumen parejo dentro del trozo usado.
    x = x / np.sqrt(filtro(x ** 2, 'low', 4).clip(1e-9))
    L = round(segundos * SR / 480) * 480
    ciclos = round(L / SR * hz / ciclo); por = L / (ciclos * ciclo)
    pos = np.arange(len(x)); disponibles = int((b - a) // ciclo)
    y = np.zeros(L); hecho = 0; anterior = -9
    cruce = max(1, round(.03 * hz / ciclo))
    while hecho < ciclos:
        largo = int(azar.integers(3, 8)) if disponibles > 9 else max(2, disponibles - cruce - 1)
        if ciclos - hecho - largo < 3: largo = ciclos - hecho
        largo = min(largo, disponibles - cruce)
        opciones = [q for q in range(disponibles - largo - cruce + 1)]
        lejos = [q for q in opciones if abs(q - anterior) > 1] or opciones
        q = int(azar.choice(lejos)); anterior = q
        ini, fin = hecho * ciclo * por, (hecho + largo + cruce) * ciclo * por
        i = np.arange(int(np.ceil(ini)), int(np.ceil(fin))); u = (i - ini) / por
        g = np.interp(np.interp(a + q * ciclo + u, c, pos), pos, x)
        r = cruce * ciclo; sube = np.clip(u / r, 0, 1); baja = np.clip((largo * ciclo + r - u) / r, 0, 1)
        np.add.at(y, i % L, g * np.sin(sube * np.pi / 2) ** 2 * np.sin(baja * np.pi / 2) ** 2)
        hecho += largo
    return y, SR / por, disponibles


def envolvente(y):
    """Nivel en dB por zonas de media octava, de 40 Hz a 10 kHz."""
    Y = np.abs(np.fft.rfft(y)) ** 2; f = np.fft.rfftfreq(len(y), 1 / SR)
    centros = 40 * 2 ** np.arange(0, 8.01, .5)
    return centros, np.array([10 * np.log10(Y[(f > c / 1.42) & (f < c * 1.42)].sum() + 1e-9) for c in centros])


def igualar(bucles, carga, pecho, aire, aspereza):
    """Quita las diferencias de color entre regímenes (ecos del sitio donde se grabó) y da cuerpo.

    Se trabaja sobre el espectro del bucle entero, así que sigue cerrando sin salto."""
    env = np.array([envolvente(y / nivel(y))[1] for y, _ in bucles]); media = env.mean(0); salida = []
    for (y, hz), e in zip(bucles, env):
        Y = np.fft.rfft(y); f = np.fft.rfftfreq(len(y), 1 / SR).clip(1); centros, _ = envolvente(y)
        db = np.interp(np.log2(f), np.log2(centros), np.clip((media - e) * .6, -9, 9))
        # Pecho: las medias órdenes que quedan por debajo del tono principal.
        db += pecho * (1 + np.tanh((np.log2(.72 * hz / f)) * 5)) / 2 + 3.5 * np.exp(-(np.log2(f / 105) / .8) ** 2)
        # A las tomas lejanas y apagadas se les devuelve el aire.
        db += aire * (1 + np.tanh(np.log2(f / 2600) * 2)) / 2 if carga else -2.5 * np.exp(-(np.log2(f / 2100) / .7) ** 2)
        db -= 10 * np.log10(1 + (32 / f) ** 6) + 10 * np.log10(1 + (f / (8000 if carga else 4500)) ** 2)
        z = np.fft.irfft(Y * 10 ** (db / 20), len(y)); z /= nivel(z)
        if carga: z = np.tanh(z * aspereza)  # un poco de aspereza, como un escape cargado
        salida.append(z / nivel(z))
    return salida


def recorte(n, a, b, sube=.002, baja=.35, grave=45, agudo=9000, db=0):
    x = cargar(n, a, b)
    x = filtro(x, 'high', grave); x = filtro(x, 'low', agudo)
    if db: x = realce(x, 90, .8, db)
    k = int(sube * SR); x[:k] *= np.linspace(0, 1, k)
    k = min(int(baja * SR), len(x)); x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    return x


def pico(x, p=.9):
    return x / np.abs(x).max() * p


def bucle_ruido(x, cruce=.4):
    k = int(cruce * SR); L = (len(x) - k) // 480 * 480
    y = x[:L].copy(); t = np.linspace(0, np.pi / 2, k); y[:k] = y[:k] * np.sin(t) + x[L:L + k] * np.cos(t)
    return y


clips = []
def anadir(nombre, x, bucle=False, **mas):
    clips.append((nombre, x, bucle, mas))


# --- Motores -----------------------------------------------------------------
ar10 = [(1, 1), (2, 1), (3, .6), (.6, .4), (.4, .4)]
ar8 = [(1, 1), (2, .7), (3, .5), (4, .4)]
arv = [(1, 1), (2, .6), (1.5, .5), (.5, .3), (3, .3)]
ar6 = [(1, 1), (2, .7), (3, .4), (1.5, .3), (.5, .3)]
ar1 = [(1, 1), (2, .5)]
ar4 = [(1, 1), (.5, .5), (2, .5), (1.5, .3)]
CON = [1900, 2400, 3000, 3700, 4500, 5400, 6400, 7500]
SIN = [1900, 3000, 3700, 4500, 5400, 6400]


def sin_zumbido(x, f):
    """Quita un pitido fijo del sitio donde se grabó."""
    for k in (1, 2, 3): x = S.sosfiltfilt(S.butter(2, [f * k - 2.5, f * k + 2.5], 'bandstop', fs=SR, output='sos'), x)
    return x


# Cada motor: vueltas por Hz del tono principal, periodos de un ciclo completo y tramos (carga, toma, desde, hasta,
# tono mínimo y máximo, armónicos, regímenes que salen de él y, si es otro coche, sus vueltas por Hz). El color va en pecho, aire y aspereza.
MOTORES = {
    'deportivo': dict(por_hz=14, pecho=4, aire=2, aspereza=.55, ralenti=(.95, 75), tramos=[
        ('con', '370278', 7.95, 9.0, 95, 320, arv, 8, CON[:3]),
        ('con', '370278', 141.6, 147.15, 170, 600, arv, 8, CON[3:]),
        ('sin', '370278', 140.05, 141.1, 130, 260, arv, 8, [1900, 3000]),
        ('sin', '370278', 147.55, 150.1, 330, 560, arv, 8, [4500, 5400, 6400])]),
    'grave': dict(por_hz=34, pecho=4, aire=3, aspereza=.7, ralenti=(.8, 60), tramos=[
        ('con', '585215', 8.0, 9.75, 55, 235, arv, 4, CON),
        ('sin', '505321', 3.95, 5.8, 95, 190, ar8, 4, SIN)]),
    'agudo': dict(por_hz=24, pecho=7, aire=6, aspereza=.6, ralenti=(1, 85), tramos=[
        ('con', '457560', .8, 3.6, 60, 345, ar10, 5, CON),
        ('sin', '241083', 18.6, 25.8, 60, 110, ar8, 4, [1900]),
        ('sin', '241083', 8.62, 9.95, 60, 310, ar8, 4, SIN[1:])]),
    'turbo': dict(por_hz=18, pecho=5, aire=3, aspereza=.6, ralenti=(1.05, 80), tramos=[
        ('con', '496171', 2.2, 4.1, 95, 235, ar6, 6, CON[:3]),
        ('con', '496171', 19.0, 25.5, 170, 450, ar6, 6, CON[3:]),
        ('sin', '496171', 25.75, 28.9, 90, 425, ar1, 6, SIN)]),
    'moto': dict(por_hz=17.5, pecho=4, aire=3, aspereza=.5, ralenti=(1.35, 110), tramos=[
        ('con', '181161', 13.2, 14.95, 170, 465, ar4, 4, CON),
        ('sin', '181161', 8.4, 9.5, 50, 175, ar1, 4, [1900, 2800]),
        ('sin', '181161', 83.2, 88, 235, 445, ar4, 4, SIN[3:])]),
    'rally': dict(por_hz=32, pecho=5, aire=2, aspereza=.8, ralenti=(.95, 70), tramos=[
        ('con', '814880', 35.0, 36.0, 50, 250, ar1, 4, [2400, 3000, 3700, 4500]),
        ('con', '814880', 19.1, 20.15, 55, 260, ar4, 4, CON[5:]),
        # Otro coche de la misma toma, con más vueltas por el mismo tono.
        ('sin', '814880', 4.1, 5.75, 175, 335, ar4, 4, SIN, 24)]),
}
ral = None if SOLO_EFECTOS else cargar('857147', 6, 18)


def hacer_motor(nombre):
    m = MOTORES[nombre]; hechos = {'con': [], 'sin': []}
    for carga, toma, a, b, f0, f1, armonicos, ciclo, regimenes, *otro in m['tramos']:
        por_hz = otro[0] if otro else m['por_hz']
        x = cargar(toma, a, b)
        if toma == '585215': x = sin_zumbido(x, 84.6)
        c = fase(x, f0, f1, armonicos); f = np.gradient(c) * SR
        for rpm in regimenes:
            hz = rpm / por_hz
            # Si la toma no llega a ese régimen, se usa el más cercano que tenga y se estira.
            fuente = float(np.clip(hz, np.percentile(f, 4), np.percentile(f, 96))); margen = .1
            while margen < .4 and np.ptp(c[np.abs(np.log(f / fuente)) < margen]) < ciclo * 14: margen += .02
            # Dos regímenes no pueden salir del mismo sitio: sobraría uno.
            if any(abs(np.log(fuente * por_hz / q[2])) < .1 for q in hechos[carga]): continue
            y, real, d = tejer(x, c, ciclo, fuente, 3 if carga == 'con' else 2.4, margen)
            hechos[carga].append((y, real, real * por_hz)); print(f'{nombre} {carga} {rpm} [{f.min():.0f}-{f.max():.0f}]: {real:.1f} Hz (pide {hz:.0f}), {d} ciclos, margen {margen:.2f}')
    clips = []
    for carga, h in hechos.items():
        for i, (z, (_, _, rpm)) in enumerate(zip(igualar([q[:2] for q in h], carga == 'con', m['pecho'], m['aire'], m['aspereza']), h)):
            clips.append((f'{carga}{i}', z, True, dict(rpm=round(rpm, 2))))
    ritmo, tono, *propio = m['ralenti']; base = cargar(*propio) if propio else ral
    n = np.arange(int(len(base) * ritmo)) / ritmo; y = np.interp(n, np.arange(len(base)), base)
    r = bucle_ruido(realce(filtro(filtro(y, 'high', 38), 'low', 3500, 1), tono, .8, 4)[:int(4.4 * SR)])
    clips.append(('ralenti', r / nivel(r), True, dict(rpm=900)))
    return clips


# --- Golpes ------------------------------------------------------------------
def capa(n, a, dura, db=0, cuando=0, grave=40, agudo=14000, baja=.12, rapidez=1, cae=None, quita=()):
    """Un trozo de grabación listo para apilar, con su parte más fuerte (50 ms) a nivel fijo más `db`.

    `cuando`: segundos de retraso. `cae`: (desde, tau), se apaga antes que la grabación. `quita`: (Hz, dB, q) de cada nota que resuena."""
    x = cargar(n, max(a - .003, 0), a + dura)
    x = filtro(filtro(x, 'high', grave), 'low', agudo)
    for f, d, q in quita: x = realce(x, f, q, d)
    if rapidez != 1: x = np.interp(np.arange(0, len(x) - 1, rapidez), np.arange(len(x)), x)
    if cae: x = x * np.exp(-np.clip(np.arange(len(x)) / SR - cae[0], 0, None) / cae[1])
    x[:96] *= np.linspace(0, 1, 96); k = min(int(baja * SR), len(x)); x[-k:] *= np.cos(np.linspace(0, np.pi / 2, k)) ** 2
    fuerte = np.sqrt(np.convolve(x ** 2, np.ones(2400) / 2400).max())
    return round(cuando * SR), x / fuerte * 10 ** (db / 20)


def apilar(*capas):
    y = np.zeros(max(r + len(x) for r, x in capas))
    for r, x in capas: y[r:r + len(x)] += x
    return pico(y)


GOLPES = {
    # Choques: un Peugeot 406 contra un Ford Ka (dentro y fuera), un alcance real a un Skoda, coches de rally, y chapa y plástico partiéndose.
    # Las capas no entran a la vez: un coche tarda unas centésimas en arrugarse, y si todo suena junto parece un disparo.
    'choque': [
        [capa('346300', 3.637, 1.2, cae=(.3, .25)), capa('883453', 14.26, .55, -6, cuando=.02, grave=300, quita=[(3200, -8, .6)]), capa('346301', 3.76, 1, -11, cuando=.1, grave=250, cae=(.2, .3))],
        [capa('346300', 3.637, .5, 1, agudo=500, rapidez=.95), capa('883453', 14.948, .53, cuando=.03, quita=[(3200, -8, .6)]), capa('395040', 1.34, 1, -11, cuando=.12)],
        [capa('449062', .658, 1.1, grave=45, agudo=12000), capa('883453', 13.543, .6, -5, cuando=.05, grave=250, quita=[(3940, -10, 12), (3200, -8, .6)])],
        [capa('385938', .165, .5), capa('883453', 12.914, .6, -2, cuando=.045, grave=150, quita=[(3200, -8, .6)]), capa('397685', 9.191, .4, -1, cuando=.01), capa('346299', 3.79, 1, -17, cuando=.1, grave=200, agudo=6000)],
        [capa('385937', .141, .8, -2, cae=(.05, .09)), capa('883453', 14.26, .55, cuando=.035, grave=150, rapidez=1.05, quita=[(3200, -8, .6)]), capa('395040', 1.34, .9, -10, cuando=.15)],
    ],
    # Toques: puertas y capós golpeados, con el parachoques de plástico que cruje. Ojo con 396686: en muchos golpes el que pega gruñe.
    'toque': [
        [capa('385940', .14, .5), capa('396686', 11.959, .35, -4, agudo=1500), capa('883453', .54, .16, -10, grave=500, baja=.06)],
        [capa('396686', 11.794, .16, -2, baja=.06), capa('385940', .14, .4, -2), capa('883453', 1.99, .3, -7, grave=400)],
        [capa('385938', .165, .35, cae=(.05, .08)), capa('397685', 3.794, .35, -1), capa('883453', .54, .16, -10, cuando=.02, grave=500, baja=.06)],
        [capa('396686', 17.206, .45, -2), capa('136535', .195, .4, -3), capa('883453', .54, .16, -6, grave=400, baja=.06)],
        [capa('396686', 13.445, .4, -2), capa('340539', .1, .34, -2), capa('118515', .028, .3, -9, grave=500)],
    ],
    # Quitamiedos: chapa grande y hueca, grave y corta.
    'valla': [
        [capa('798843', 1.433, .75, cae=(.1, .13), quita=[(340, -8, 9)]), capa('385940', .14, .5, -3), capa('883453', 1.99, .3, -9, cuando=.01, grave=400)],
        [capa('798843', 17.659, .75, cae=(.1, .13), quita=[(254, -8, 9), (340, -8, 9)]), capa('385938', .165, .4, -5, grave=200)],
        [capa('798843', 22.28, .75, cae=(.1, .13), quita=[(637, -8, 9)]), capa('883453', 1.5, .45, -7, cuando=.02, grave=300)],
        [capa('798843', 23.373, .75, cae=(.1, .13), quita=[(340, -8, 9)]), capa('385938', .165, .4, -3), capa('883453', .54, .16, -8, cuando=.02, grave=500, baja=.06)],
    ],
    # Lo que añade un golpe según su fuerza: masa, plástico y chapa que se parten, lunas, y trozos que caen.
    'cuerpo': [[capa('397685', 9.191, .4, agudo=450)], [capa('340539', .1, .34, agudo=450)], [capa('9876', .01, .45, agudo=450)]],
    'crujido': [
        [capa('883453', 12.914, .5, grave=300, quita=[(3200, -8, .6)])],
        [capa('883453', 2.316, .5, grave=300, quita=[(3200, -8, .6)]), capa('883453', 9.77, .4, -3, cuando=.05, grave=300, quita=[(3200, -8, .6)])],
        [capa('385938', .165, .4, grave=180), capa('395040', 1.34, .5, -5, cuando=.04, grave=180)],
    ],
    'cristal': [[capa('118515', .028, .88, grave=300)], [capa('806423', .03, 1.1, grave=300)], [capa('669718', 8.65, .75, grave=300, agudo=11000, quita=[(10280, -24, 10)]), capa('806423', .33, .7, -3, cuando=.03, grave=300)]],
    'resto': [[capa('395040', 1.45, 1.1, grave=150)], [capa('395040', 4.1, 1, grave=150)], [capa('118515', .19, .72, grave=200)]],
}
# Cuánto se aprieta cada uno: acerca el pico al cuerpo del golpe para que llene sin pasar del tope.
APRIETE = {'choque': 1.7, 'toque': 1.4, 'valla': 1.4, 'crujido': 1.4, 'cuerpo': 1.2}
for tipo, tomas in GOLPES.items():
    for i, capas in enumerate(tomas): anadir(f'{tipo}{i}', pico(np.tanh(apilar(*capas) * APRIETE.get(tipo, 1))))
for i, (n, a, b) in enumerate([('385935', .19, .47), ('797835', .3, .62)]):
    anadir(f'petardeo{i}', pico(recorte(n, a, b, baja=.18, agudo=5500, db=5)))


def trenzar(x, segundos, cruce=.07):
    """Bucle de roce hecho con trozos cortos en desorden: sin ritmo ni notas que se repitan."""
    suerte = np.random.default_rng(3)  # el azar de los motores no se toca
    x = x / np.sqrt(filtro(x ** 2, 'low', 5).clip(np.mean(x ** 2) * .05))
    L = round(segundos * SR / 480) * 480; y = np.zeros(L); c = int(cruce * SR); sube = np.sin(np.linspace(0, np.pi / 2, c)); p = 0; antes = -SR
    while p < L:
        n = int(suerte.uniform(.18, .4) * SR)
        if L - p - n < .18 * SR: n = L - p
        q = antes
        while abs(q - antes) < .1 * SR: q = int(suerte.integers(0, len(x) - n - c))
        g = x[q:q + n + c].copy(); g[:c] *= sube; g[-c:] *= sube[::-1]
        y[np.arange(p, p + n + c) % L] += g; p += n; antes = q
    z = np.tile(y, 3); y = y / np.sqrt(filtro(filtro(z, 'high', 250) ** 2, 'low', 4).clip(1e-3))[L:2 * L]
    return y / nivel(y)


# Roce: chapa pesada arrastrada, y encima lo más agudo de un coche de rally contra la valla (abajo ronca como una nota).
anadir('roce', trenzar(filtro(filtro(cargar('452647', .95, 3.9), 'high', 70), 'low', 9000, 1), 3.3) + .5 * trenzar(filtro(cargar('385939', .3, 4), 'high', 700), 3.3), True)

# --- Cada pista: chasquido de referencia, y cada bucle con sus vecinos para que el corte sea limpio -----
G = int(.1 * SR)


def escribir(archivo, clips, tasa='96k'):
    trozos = [np.zeros(SR // 10)]; trozos[0][SR // 20] = .9; pos = SR // 10; indice = {}
    for nombre, x, bucle, mas in clips:
        if bucle:
            x = x * .16 / nivel(x); tope = np.abs(x).max()
            if tope > .95: x = np.tanh(x / .95) * .95
            y = np.concatenate([x[-G:], x, x[:G]])
        else:
            L = int(np.ceil(len(x) / 480)) * 480; x = np.pad(x, (0, L - len(x))); y = np.concatenate([np.zeros(G), x, np.zeros(G)])
        # Segundos desde el chasquido.
        indice[nombre] = {'desde': round((pos + G - SR // 20) / SR, 5), 'dura': round(len(x) / SR, 5), **mas}
        trozos.append(y); pos += len(y)
    pista = np.concatenate(trozos).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', tasa, '-map_metadata', '-1', SALIDA / archivo], input=pista.tobytes(), check=True)
    print(f'{archivo}: {len(pista) / SR:.1f} s, {(SALIDA / archivo).stat().st_size // 1024} KB, {len(indice)} sonidos')
    return indice


SALIDA.mkdir(parents=True, exist_ok=True)
# Los golpes son casi ruido: con 96k el mp3 mete siseo en lo agudo y un soplo antes de cada uno.
efectos = escribir('sonidos.mp3', clips, '128k')
if SOLO_EFECTOS: todo = {**json.loads((SALIDA / 'sonidos.json').read_text()), 'efectos': efectos}
# Los motores nuevos van al final: el azar es común y así los anteriores salen siempre iguales.
else: todo = {'efectos': efectos, **{m: escribir(f'motor-{m}.mp3', hacer_motor(m)) for m in MOTORES}}
(SALIDA / 'sonidos.json').write_text(json.dumps(todo, indent=1) + '\n')
