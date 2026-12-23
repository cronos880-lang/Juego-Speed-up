"""Prepara los sonidos del juego (golpes y un archivo por motor) y su índice a partir de grabaciones reales CC0 de Freesound.

Uso: python3 herramientas/preparar-sonido.py CARPETA_CON_LOS_MP3 [CARPETA_DE_SALIDA]
La carpeta contiene las grabaciones con su número como nombre (457560.mp3…); la lista está en docs/CREDITOS.md.
Necesita ffmpeg, numpy y scipy.

Motor: se sigue el tono de una aceleración real, se cortan ciclos completos cerca de cada régimen y se
encadenan en desorden, para que el bucle no se note. Todos los bucles empiezan en la misma fase.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
import scipy.signal as S

SR = 48000
ORIGEN = Path(sys.argv[1])
SALIDA = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent.parent / 'src/recursos'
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
arv2 = [(1, 1), (.4, .8), (.6, .6), (1.4, .6)]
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
    'custom': dict(por_hz=47, pecho=3, aire=4, aspereza=.8, ralenti=(1, 55, '869327', 8, 18.5), tramos=[
        ('con', '869327', 23.9, 26.2, 65, 180, arv2, 5, CON),
        ('sin', '869327', 26.3, 27.3, 65, 170, arv2, 5, SIN)]),
}
ral = cargar('857147', 6, 18)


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
for i, (n, a, b, baja) in enumerate([('675911', 2.835, 3.66, .5), ('675911', 3.685, 4.9, .8), ('426021', 1.385, 3.2, .8), ('675907', 6.84, 8.1, .7)]):
    anadir(f'choque{i}', pico(recorte(n, a, b, baja=baja, db=5)))
for i, (n, a, b, baja) in enumerate([('674024', 9.42, 10.2, .4), ('674024', 8.37, 9.0, .35), ('674024', 4.52, 5.3, .4), ('675911', 7.02, 7.75, .5)]):
    anadir(f'toque{i}', pico(recorte(n, a, b, baja=baja, db=4)))
for i, (n, a, b, baja) in enumerate([('675907', 7.14, 8.1, .6), ('675913', 1.57, 2.55, .5), ('674024', .33, 1.5, .5)]):
    anadir(f'valla{i}', pico(recorte(n, a, b, baja=baja, db=3)))
for i, (n, a, b, baja) in enumerate([('336425', 0, 3.3, .5), ('758207', 0, 1.6, .4)]):
    anadir(f'cristal{i}', pico(recorte(n, a, b, baja=baja, grave=250, agudo=8500)))
for i, (n, a, b) in enumerate([('385935', .19, .47), ('797835', .3, .62)]):
    anadir(f'petardeo{i}', pico(recorte(n, a, b, baja=.18, agudo=5500, db=5)))
r = bucle_ruido(filtro(filtro(cargar('385939', .3, 4.0), 'high', 90), 'low', 5000, 1))
anadir('roce', r / nivel(r), True)

# --- Cada pista: chasquido de referencia, y cada bucle con sus vecinos para que el corte sea limpio -----
G = int(.1 * SR)


def escribir(archivo, clips):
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
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', '-map_metadata', '-1', SALIDA / archivo], input=pista.tobytes(), check=True)
    print(f'{archivo}: {len(pista) / SR:.1f} s, {(SALIDA / archivo).stat().st_size // 1024} KB, {len(indice)} sonidos')
    return indice


SALIDA.mkdir(parents=True, exist_ok=True)
# Los motores nuevos van al final: el azar es común y así los anteriores salen siempre iguales.
todo = {'efectos': escribir('sonidos.mp3', clips), **{m: escribir(f'motor-{m}.mp3', hacer_motor(m)) for m in MOTORES}}
(SALIDA / 'sonidos.json').write_text(json.dumps(todo, indent=1) + '\n')
