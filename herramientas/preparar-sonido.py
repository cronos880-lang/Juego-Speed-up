"""Prepara src/recursos/sonidos.mp3 y su índice a partir de grabaciones reales CC0 de Freesound.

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
# Vueltas por cada Hz del tono principal: 7800 rpm son 325 Hz.
RPM_POR_HZ = 24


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


def igualar(bucles, carga):
    """Quita las diferencias de color entre regímenes (ecos del sitio donde se grabó) y da cuerpo.

    Se trabaja sobre el espectro del bucle entero, así que sigue cerrando sin salto."""
    env = np.array([envolvente(y / nivel(y))[1] for y, _ in bucles]); media = env.mean(0); salida = []
    for (y, hz), e in zip(bucles, env):
        Y = np.fft.rfft(y); f = np.fft.rfftfreq(len(y), 1 / SR).clip(1); centros, _ = envolvente(y)
        db = np.interp(np.log2(f), np.log2(centros), np.clip((media - e) * .6, -9, 9))
        # Pecho: las medias órdenes que quedan por debajo del tono principal.
        db += 7 * (1 + np.tanh((np.log2(.72 * hz / f)) * 5)) / 2 + 3.5 * np.exp(-(np.log2(f / 105) / .8) ** 2)
        # La toma con gas está algo lejos y apagada: se le devuelve el aire.
        db += 6 * (1 + np.tanh(np.log2(f / 2600) * 2)) / 2 if carga else -2.5 * np.exp(-(np.log2(f / 2100) / .7) ** 2)
        db -= 10 * np.log10(1 + (32 / f) ** 6) + 10 * np.log10(1 + (f / (8000 if carga else 4500)) ** 2)
        z = np.fft.irfft(Y * 10 ** (db / 20), len(y)); z /= nivel(z)
        if carga: z = np.tanh(z * .6)  # un poco de aspereza, como un escape cargado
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


# --- Motor -------------------------------------------------------------------
ar10 = [(1, 1), (2, 1), (3, .6), (.6, .4), (.4, .4)]
ar8 = [(1, 1), (2, .7), (3, .5), (4, .4)]
gas = cargar('457560', .8, 3.6); cgas = fase(gas, 60, 345, ar10)
ral = cargar('857147', 6, 18)
suelto = cargar('241083', 8.62, 9.95); csuelto = fase(suelto, 60, 310, ar8)
quieto = cargar('241083', 18.6, 25.8); cquieto = fase(quieto, 60, 110, ar8)
TOMAS = [('con', gas, cgas, 5, [(1900, .3), (2400, .2), (3000, .12), (3700, .12), (4500, .12), (5400, .12), (6400, .12), (7500, .12)]),
         ('sin', quieto, cquieto, 4, [(1900, .1)]),
         ('sin', suelto, csuelto, 4, [(3000, .2), (3700, .16), (4500, .16), (5400, .16), (6400, .16)])]
for tipo in ('con', 'sin'):
    hechos = []
    for carga, x, c, ciclo, regimenes in TOMAS:
        for rpm, margen in regimenes if carga == tipo else []:
            y, real, d = tejer(x, c, ciclo, rpm / RPM_POR_HZ, 2.4 if carga == 'con' else 1.8, margen)
            hechos.append((y, real, rpm)); print(f'{carga} {rpm}: {real:.1f} Hz, {d} ciclos distintos')
    for z, (_, real, rpm) in zip(igualar([h[:2] for h in hechos], tipo == 'con'), hechos):
        anadir(f'{tipo}{rpm}', z, True, rpm=round(real * RPM_POR_HZ, 2))
r = bucle_ruido(realce(filtro(filtro(ral, 'high', 38), 'low', 3500, 1), 85, .8, 4)[:int(4.4 * SR)])
anadir('ralenti', r / nivel(r), True, rpm=900)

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

# --- Una sola pista: chasquido de referencia, y cada bucle con sus vecinos para que el corte sea limpio -----
G = int(.1 * SR); trozos = [np.zeros(SR // 10)]; trozos[0][SR // 20] = .9; pos = SR // 10; indice = {}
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
SALIDA.mkdir(parents=True, exist_ok=True)
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', '96k', '-map_metadata', '-1', SALIDA / 'sonidos.mp3'], input=pista.tobytes(), check=True)
(SALIDA / 'sonidos.json').write_text(json.dumps(indice, indent=1) + '\n')
print(f'{len(pista) / SR:.1f} s, {(SALIDA / "sonidos.mp3").stat().st_size // 1024} KB, {len(indice)} sonidos')
