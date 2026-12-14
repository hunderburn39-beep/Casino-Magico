"""Rainha do Nilo — gera todos os sons do jogo (síntese original, sem samples).
Escala: maqam hijaz em Ré (D Eb F# G A Bb C). Instrumentos: oud, ney, darbuka, gongo, sinos, metais.
Uso: python3 gerar_sons.py  ->  cria os .mp3 nesta pasta (precisa de numpy, scipy e ffmpeg).
"""
import numpy as np, subprocess, os
from scipy.signal import fftconvolve, butter, sosfilt

SR = 44100
OUT = os.path.dirname(os.path.abspath(__file__))
rng = np.random.default_rng(7)

# ---------- utilitários ----------
def t_(d): return np.arange(int(d * SR)) / SR
def env_ad(n, a, d_tau):
    t = np.arange(n) / SR
    e = np.exp(-t / d_tau)
    na = max(1, int(a * SR)); e[:na] *= np.linspace(0, 1, na)
    return e
def lp(x, f, o=2): return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)
def hp(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
def bp(x, lo, hi, o=2): return sosfilt(butter(o, [lo, hi], 'band', fs=SR, output='sos'), x)
def place(buf, x, at):
    i = int(at * SR); j = min(len(buf), i + len(x))
    if i < len(buf): buf[i:j] += x[:j - i]
_ir = None
def reverb(x, wet=0.25, dur=1.8):
    global _ir
    if _ir is None or len(_ir) != int(dur * SR):
        n = int(dur * SR); t = np.arange(n) / SR
        _ir = rng.standard_normal(n) * np.exp(-t / (dur / 5)); _ir = lp(_ir, 6000); _ir /= np.sqrt((_ir ** 2).sum())
    y = fftconvolve(x, _ir)[:len(x)]
    return x * (1 - wet) + y * wet * 2.2
def norm(x, peak=0.89):
    m = np.max(np.abs(x)) or 1; return x / m * peak
def save(name, x, stereo_width=0.0, loop=False):
    x = np.tanh(x * 1.1) / np.tanh(1.1)
    if loop:  # fades minúsculos para não haver clique na volta
        f = int(0.004 * SR); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    else:
        f = int(0.01 * SR); x[-f:] *= np.linspace(1, 0, f)
    d = int(0.011 * SR)
    L = x; R = np.concatenate([np.zeros(d), x[:-d]]) * stereo_width + x * (1 - stereo_width)
    st = np.stack([L, R], 1)
    wav = os.path.join(OUT, name + '.wav')
    import wave
    with wave.open(wav, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(st, -1, 1) * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-b:a', '128k', os.path.join(OUT, name + '.mp3')], check=True)
    os.remove(wav)

# ---------- notas (hijaz em Ré) ----------
def hz(m): return 440 * 2 ** ((m - 69) / 12)
D3 = 50
HIJAZ = [0, 1, 4, 5, 7, 8, 10]  # D Eb F# G A Bb C
def deg(k, base=D3):  # grau da escala (pode passar oitavas)
    o, r = divmod(k, 7); return hz(base + 12 * o + HIJAZ[r])

# ---------- instrumentos ----------
def oud(f, d=1.2, v=1.0):
    n = int(d * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for h in range(1, 14):
        a = (1 / h ** 1.1) * (0.6 if h % 2 == 0 else 1.0)
        tau = 0.9 / (1 + 0.45 * h)
        x += a * np.sin(2 * np.pi * f * h * (1 + 0.0006 * h * h) * t) * np.exp(-t / tau)
    pick = bp(rng.standard_normal(n), 1500, 6000) * np.exp(-t / 0.006) * 0.6
    x = x + pick
    na = int(0.002 * SR); x[:na] *= np.linspace(0, 1, na)
    return x * v * 0.35
def ney(f, d=1.5, v=1.0):
    n = int(d * SR); t = np.arange(n) / SR
    vib = 1 + 0.006 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.4, 0, 1)
    ph = 2 * np.pi * np.cumsum(f * vib) / SR
    tone = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    breath = bp(rng.standard_normal(n), f * 0.8, f * 4) * 0.35
    e = np.minimum(1, t / 0.12) * np.minimum(1, (d - t) / 0.25)
    return (tone + breath) * np.clip(e, 0, 1) * v * 0.25
def dum(v=1.0):
    d = 0.45; n = int(d * SR); t = np.arange(n) / SR
    f = 62 + 70 * np.exp(-t / 0.03)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.16)
    x += lp(rng.standard_normal(n), 900) * np.exp(-t / 0.01) * 0.4
    return x * v * 0.9
def tek(v=1.0):
    d = 0.18; n = int(d * SR); t = np.arange(n) / SR
    x = bp(rng.standard_normal(n), 2500, 9000) * np.exp(-t / 0.018) * 0.8
    x += np.sin(2 * np.pi * 410 * t) * np.exp(-t / 0.03) * 0.5
    return x * v * 0.55
def bell(f, d=2.0, v=1.0):
    n = int(d * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for r, a, tau in [(1, 1, .9), (2.76, .5, .5), (5.4, .3, .25), (8.93, .15, .12), (2.0, .25, .7)]:
        x += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t / tau)
    na = int(0.001 * SR); x[:na] *= np.linspace(0, 1, na)
    return x * v * 0.25
def gong(f=55, d=4.5, v=1.0):
    n = int(d * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for r in [1, 1.48, 1.93, 2.32, 2.88, 3.47, 4.1, 5.2]:
        x += (1 / r) * np.sin(2 * np.pi * f * r * (1 + 0.002 * np.sin(2 * np.pi * 0.7 * r * t)) * t + rng.random() * 6) * np.exp(-t / (1.8 / r ** .3))
    swell = bp(rng.standard_normal(n), 300, 3000) * (np.minimum(1, t / 0.6) * np.exp(-t / 1.0)) * 0.3
    hit = lp(rng.standard_normal(n), 1200) * np.exp(-t / 0.02) * 0.6
    return (x + swell + hit) * v * 0.35
def brass(f, d=0.6, v=1.0):
    n = int(d * SR); t = np.arange(n) / SR; x = np.zeros(n)
    bright = np.minimum(1, t / 0.08)
    for h in range(1, 16):
        x += np.sin(2 * np.pi * f * h * t) / h * (bright if h > 4 else 1)
    e = np.minimum(1, t / 0.03) * np.clip((d - t) / 0.12, 0, 1)
    return lp(x, 3500) * e * v * 0.22
def drone(d, base=hz(38)):
    n = int(d * SR); t = np.arange(n) / SR; x = np.zeros(n)
    for f, a in [(base, 1), (base * 1.5, .6), (base * 2, .5), (base * 3, .2), (base * 4, .12)]:
        x += a * np.sin(2 * np.pi * f * t + 0.3 * np.sin(2 * np.pi * 0.13 * t))
    return lp(x, 900) * (0.75 + 0.25 * np.sin(2 * np.pi * t / d * 2)) * 0.18

# ---------- efeitos ----------
def sfx_click():
    x = np.zeros(int(0.08 * SR)); place(x, tek(0.7), 0); place(x, bell(hz(86), 0.12, 0.3), 0)
    save('click', norm(x, .5))
def sfx_spin():
    d = 0.55; n = int(d * SR); t = np.arange(n) / SR
    noise = rng.standard_normal(n); x = np.zeros(n)
    for i, c in enumerate(np.linspace(600, 3200, 6)):
        seg = slice(int(i * n / 6), int((i + 1) * n / 6)); x[seg] = bp(noise, c * .7, c * 1.4)[seg]
    x = lp(x, 5000) * np.sin(np.pi * t / d) ** 1.5
    place(x, oud(deg(7), 0.5, .5) * 0.6, 0)
    save('girar', norm(reverb(x, .15), .6))
def sfx_stop():
    x = np.zeros(int(0.25 * SR)); place(x, dum(0.8) * 0.7, 0); place(x, tek(0.5) * 0.35, 0)
    save('paragem', norm(x, .6))
def sfx_scatter():
    for i, k in enumerate([7, 9, 11, 14, 16]):  # sinos a subir (cada esfinge mais aguda)
        x = bell(deg(k, 62), 1.8) + bell(deg(k + 2, 62), 1.8, .5) * 0.5
        save(f'esfinge{i + 1}', norm(reverb(x, .3), .75))
def sfx_anticip():
    d = 2.6; n = int(d * SR); t = np.arange(n) / SR; x = np.zeros(n)
    f = deg(7) * 2 ** (t / d * 0.6)
    x += np.sin(2 * np.pi * np.cumsum(f) / SR) * (0.5 + 0.5 * np.sin(2 * np.pi * (8 + 10 * t / d) * t))
    x += bp(rng.standard_normal(n), 2000, 7000) * 0.15
    x *= np.minimum(1, t / 0.3) * np.minimum(1, (d - t) / 0.1)
    save('suspense', norm(reverb(x, .3), .55))
def sfx_win_small():
    x = np.zeros(int(1.3 * SR))
    for i, k in enumerate([7, 9, 11, 14]): place(x, oud(deg(k), 0.9), i * 0.075)
    place(x, bell(deg(14, 62), 1.0, .5), 0.3)
    save('premio', norm(reverb(x, .25), .7))
def sfx_win_mid():
    x = np.zeros(int(2.0 * SR))
    for i, k in enumerate([0, 4, 7, 9, 11, 14, 16, 18]): place(x, oud(deg(k), 0.9), i * 0.07)
    for i, k in enumerate([14, 16, 18, 21]): place(x, bell(deg(k, 62), 1.4, .6), 0.45 + i * 0.09)
    place(x, dum(), 0); place(x, dum(.7), 0.55)
    save('premio_medio', norm(reverb(x, .3), .8))
def sfx_coin():
    x = bell(hz(96), 0.25, 1) + bell(hz(103), 0.25, .6)
    save('moeda', norm(x[:int(0.2 * SR)], .45))
def fanfare(level):
    d = 4.2 + level; x = np.zeros(int(d * SR)); up = [0, 2, 3][level]
    place(x, gong(55 * 2 ** (up / 12), d, 1.0), 0)
    line = [7, 7, 9, 11, 14, 11, 14, 16][:6 + level]
    for i, k in enumerate(line): place(x, brass(deg(k + up, D3), 0.32 if i < len(line) - 1 else 1.6), 0.15 + i * 0.2)
    for i, k in enumerate(line): place(x, brass(deg(k + up - 7, D3), 0.32 if i < len(line) - 1 else 1.6, .6), 0.15 + i * 0.2)
    for b in range(int((d - 1) / 0.25)): place(x, dum(.8) if b % 4 in (0, 3) else tek(.7), b * 0.25)
    for i in range(10 + 6 * level): place(x, bell(deg(14 + (i * 3) % 9 + up, 62), 1.2, .4), 0.6 + i * 0.16)
    save(['grande', 'mega', 'epico'][level], norm(reverb(x, .3), .9))
def sfx_bonus():
    d = 4.5; x = np.zeros(int(d * SR))
    place(x, gong(49, d, 1.2), 0)
    for i, k in enumerate([7, 8, 11, 12, 14]): place(x, ney(deg(k), 0.5 if i < 4 else 2.2, 1.2), 0.35 + i * 0.22)
    for i in range(8): place(x, dum(.8) if i % 2 == 0 else tek(.8), 0.3 + i * 0.13)
    save('bonus', norm(reverb(x, .35), .9))
def sfx_chest():
    d = 2.2; x = np.zeros(int(d * SR)); n = len(x); t = np.arange(n) / SR
    x += hp(rng.standard_normal(n), 5000) * np.exp(-t / 0.5) * np.minimum(1, t / 0.05) * 0.3
    for i in range(14): place(x, bell(hz(84 + (i * 5) % 17), 1.0, .5), i * 0.06)
    place(x, gong(98, 2.0, .4), 0)
    save('caixa', norm(reverb(x, .35), .8))
def sfx_fs_end():
    x = np.zeros(int(3.5 * SR))
    for i, k in enumerate([14, 12, 11, 8, 7]): place(x, oud(deg(k), 1.2), i * 0.16)
    place(x, ney(deg(7), 2.4, 1), 0.8); place(x, gong(55, 3, .5), 0.9)
    save('fim_free_spins', norm(reverb(x, .35), .8))

# ---------- músicas em loop ----------
def music(name, bpm, bars, energy):
    beat = 60 / bpm; L = bars * 4 * beat; n = int(L * SR); tail = int(2 * SR)
    x = np.zeros(n + tail)
    x[:n] += drone(L) * (1.0 if energy == 0 else 0.8)
    # darbuka maqsum: D T . T D . T .
    pat = ['D', 'T', '', 'T', 'D', '', 'T', '']
    for b in range(bars):
        for i, s in enumerate(pat):
            at = b * 4 * beat + i * beat / 2
            vel = (0.45 if energy == 0 else 0.85)
            if s == 'D': place(x, dum(vel), at)
            elif s == 'T': place(x, tek(vel * 0.8), at)
            elif energy and rng.random() < 0.5: place(x, tek(vel * 0.35), at)
    # melodia de oud (frases em hijaz)
    phrases = [[7, 8, 11, 12, 11, 8, 7, None], [11, 12, 14, 12, 11, 8, 7, 8],
               [4, 5, 7, 8, 7, 5, 4, None], [7, 11, 8, 7, 5, 4, 1, 0]]
    for b in range(bars):
        ph = phrases[b % 4]
        step = beat / 2 if energy else beat
        for i, k in enumerate(ph if energy else ph[::2]):
            if k is None: continue
            place(x, oud(deg(k), 1.0, 0.8 if energy else 0.55), b * 4 * beat + i * step)
            if energy and i % 2 == 0: place(x, oud(deg(k - 7), 0.8, .35), b * 4 * beat + i * step)
    # ney em notas longas
    for b in range(0, bars, 2):
        k = [14, 12, 11, 7][(b // 2) % 4]
        place(x, ney(deg(k), 4 * beat * 1.8, 0.7 if energy else 0.55), b * 4 * beat + beat * 0.5)
    if energy:
        for b in range(bars): place(x, bell(deg(14, 62), 1.0, .25), b * 4 * beat)
    x = reverb(x, .28)
    x[:tail] += x[n:n + tail]; x = x[:n]  # dobra a cauda para o loop ficar contínuo
    save(name, norm(x, .8), 0.4, loop=True)

if __name__ == '__main__':
    sfx_click(); sfx_spin(); sfx_stop(); sfx_scatter(); sfx_anticip()
    sfx_win_small(); sfx_win_mid(); sfx_coin()
    for lv in range(3): fanfare(lv)
    sfx_bonus(); sfx_chest(); sfx_fs_end()
    music('musica_base', 88, 8, 0)
    music('musica_freespins', 116, 8, 1)
    print('ok')
