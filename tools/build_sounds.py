"""Cuts the game's sounds out of the original recordings (all CC0, listed in web/audio/CREDITS.txt).
usage: python3 tools/build_sounds.py FOLDER_WITH_ORIGINALS [ANOTHER_FOLDER]     (files named <freesound id>.mp3; needs ffmpeg and numpy)"""
import json, os, subprocess, sys
import numpy as np
SR, SRC, OUT = 32000, sys.argv[1:], os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'web', 'audio')
find = lambda k: next(p for p in (f'{d}/{k}.mp3' for d in SRC) if os.path.exists(p))
def cut(k, t, l, af='', chan='mono'):
    f = f'aformat=channel_layouts={chan}' + (',' + af if af else ''); r = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(t), '-t', str(l), '-i', find(k), '-af', f, '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True); return np.frombuffer(r.stdout, np.float32).copy()
def shape(x, a=.006, b=.03, peak=.8):
    n, m = int(a * SR), int(b * SR); x = x - x.mean(); x[:n] *= np.linspace(0, 1, n); x[-m:] *= np.linspace(1, 0, m) ** 1.5; return x * (peak / (np.quantile(abs(x), .9995) + 1e-9))
def held(k, start, a, b, total, af, seed=5):
    """A horn held down: the real beginning, then its steady part carried on in small overlapping pieces that never repeat in the same order."""
    r = np.random.default_rng(seed); x = cut(k, start, b - start + .02, af); A = int((a - start) * SR); G = int(.09 * SR); H = G // 2; win = np.hanning(G + 1)[:G]; zone = x[A:]; out = np.zeros(int(total * SR) + G); lvl = np.sqrt((zone ** 2).mean()); head = x[:A + H].copy()
    env = np.sqrt(np.convolve(head ** 2, np.ones(640) / 640, 'same')) + 1e-9; head *= np.minimum(1.25 * lvl / env, 1.6 + 0 * env); fade = np.ones(len(head)); fade[-H:] = win[H:H * 2]; out[:len(head)] += head * fade; at = A
    while at + G < len(out):
        i = int(r.integers(H, len(zone) - G - 425)); ref = out[at:at + H]; best, off = -1e9, 0
        for o in range(0, 420):
            c = float((ref * zone[i + o:i + o + H]).sum())
            if c > best: best, off = c, o
        g = zone[i + off:i + off + G]; g = g * (lvl / (np.sqrt((g ** 2).mean()) + 1e-9)) * (1 + .03 * r.standard_normal()); out[at:at + G] += g * win; at += H
    return out[:int(total * SR)].astype(np.float32)
HORN, VOICE, DOG = 'highpass=f=260:p=2,afftdn=nr=14:nf=-34', 'highpass=f=240:p=2,lowpass=f=5200,afftdn=nr=12:nf=-34', 'highpass=f=180,afftdn=nr=10:nf=-40'
BOOMS = [(5.44, 1.7), (7.69, 1.7), (28.09, 1.6), (42.02, 1.7), (48.49, .95), (53.19, 1.8), (103.97, 1.9)]
LATER = ('boom', 'cheer', 'drill', 'kids', 'bell') # kept apart: only fetched when an event or a festival is near
BIKE = 'highpass=f=280:p=2,lowpass=f=9500'
# name: [(recording, from, seconds, filter, fade in, fade out)]
C = {
 'horn_car': [(221639, 1.17, .86, HORN), (221639, 8.0, .5, HORN), (221639, 8.7, .62, HORN), (576484, 26.0, .28, HORN), (585731, 57.88, .3, HORN)],
 'horn_auto': [(203177, 126.18, 1.28, HORN), (203177, 125.94, .15, HORN), (576486, 53.7, 1.3, 'highpass=f=900:p=2,afftdn=nr=16:nf=-32'), (221639, 10.62, .7, HORN)],
 'horn_bike': [(378336, .966, .22, BIKE), (378336, 1.366, .33, BIKE), (378336, 2.633, .6, BIKE), (378351, .515, .42, BIKE), (378351, 3.772, .36, BIKE), (576484, .18, .74, HORN), (576484, 2.82, .68, HORN), (576484, 3.94, .34, HORN), (576484, 5.38, .36, HORN), (585731, 101.92, .34, 'highpass=f=1200:p=2,afftdn=nr=16:nf=-32')],
 'horn_bus': [(240560, 57.74, .78, 'highpass=f=150,afftdn=nr=12:nf=-34'), (585731, 2.55, 1.75, HORN)],
 'bark': [(698345, .1, .3, DOG), (698345, .42, .24, DOG), (698345, 3.52, .3, DOG), (698345, 5.3, .45, DOG), (698345, 6.42, .42, DOG), (698345, 7.4, .5, DOG), (698345, 8.85, .4, DOG), (630648, .7, .42, DOG)],
 'yap': [(245114, 2.5, .3, DOG), (245114, 3.15, 1.1, DOG), (245114, 13.8, 1.2, DOG), (245114, 18.4, 1.35, DOG)],
 'moo': [(59245, .02, 1.68, 'highpass=f=70', .08, .25), (437948, 11.7, 1.95, 'highpass=f=110,afftdn=nr=12:nf=-34', .1, .3), (437948, 8.3, 1.9, 'highpass=f=110,afftdn=nr=12:nf=-34', .1, .3)],
 'crow': [(125928, 11.7, 1.6, 'highpass=f=900:p=2,afftdn=nr=14:nf=-38', .05, .2), (125928, 21.0, 2.6, 'highpass=f=900:p=2,afftdn=nr=14:nf=-38', .05, .2), (125928, 29.3, 1.9, 'highpass=f=900:p=2,afftdn=nr=14:nf=-38', .05, .2), (125928, 39.6, 1.7, 'highpass=f=900:p=2,afftdn=nr=14:nf=-38', .05, .2)],
 'koel': [(460466, .1, .8, 'highpass=f=700:p=2', .03, .15), (460466, 2.1, .85, 'highpass=f=700:p=2', .03, .15), (460466, 4.95, .9, 'highpass=f=700:p=2', .03, .15)],
 'parrot': [(327095, 6.9, 1.6, 'highpass=f=1100:p=2,afftdn=nr=12:nf=-40', .04, .15), (327095, 9.0, 2.2, 'highpass=f=1100:p=2,afftdn=nr=12:nf=-40', .04, .2), (327095, 30.6, 2.6, 'highpass=f=1100:p=2,afftdn=nr=12:nf=-40', .04, .2)],
 'song': [(690626, t, l, 'highpass=f=1700:p=2,afftdn=nr=8:nf=-44', .25, .45) for t, l in ((3, 1.8), (9.4, 2.2), (14.2, 1.6), (21.5, 2.4), (31, 1.9), (44, 2.1), (57.6, 2.3))],
 'whistle': [(846254, .4, .4, 'highpass=f=2200:p=2,afftdn=nr=18:nf=-30'), (846254, 2.74, 1.34, 'highpass=f=2200:p=2,afftdn=nr=18:nf=-30'), (846254, 5.02, .86, 'highpass=f=2200:p=2,afftdn=nr=18:nf=-30')],
 'squeal': [(456764, 1.25, .9, 'highpass=f=1800:p=2', .08, .2), (456764, 2.2, .75, 'highpass=f=1800:p=2', .08, .2), (456764, 3.8, .55, 'highpass=f=1800:p=2', .06, .2)],
 'shout': [(576484, 30.72, .72, VOICE), (576484, 29.82, .4, VOICE), (453005, 24.38, 1.12, VOICE), (516655, 33.3, 1.35, VOICE), (453005, 30.7, .75, VOICE)],
 'vendor': [(552692, 71.3, 2.5, VOICE, .03, .12), (552692, 74.1, 2.9, VOICE, .03, .12), (453005, 33.0, 2.1, VOICE, .05, .15), (552692, 23.7, 1.75, VOICE, .04, .12)],
 'talk': [(552692, .3, 1.35, VOICE, .05, .12), (552692, 1.75, 2.1, VOICE, .05, .12), (552692, 3.9, 2.1, VOICE, .05, .12), (453005, 3.2, 2.2, VOICE, .1, .2), (453005, 12.4, 2.4, VOICE, .1, .2), (453005, 19, 2.3, VOICE, .1, .2), (552692, 12, 2.4, VOICE, .08, .2), (552692, 30.5, 2.4, VOICE, .08, .2)],
 'eng_idle': [(158891, 11.6, 5.2, 'highpass=f=45', .001, .001)], 'eng_mid': [(158891, 54.05, 1.55, 'highpass=f=45', .001, .001)], 'eng_rev': [(158891, 177.3, 3.6, 'highpass=f=45', .001, .001)],
 'auto_idle': [(353664, 87.2, 6.4, 'highpass=f=70', .001, .001)], 'auto_pull': [(353664, 13.2, 3.3, 'highpass=f=70,afftdn=nr=8:nf=-42', .001, .001)], 'auto_load': [(723808, 24.0, 1.9, 'highpass=f=70', .001, .001)], 'auto_start': [(339682, 2.45, 1.9, 'highpass=f=90', .02, .25)], 'run_bike': [(405020, 7.2, 4.6, 'highpass=f=50,afftdn=nr=8:nf=-40', .001, .001)], 'run_bus': [(110130, 17.4, 7.4, 'highpass=f=40', .001, .001)],
 'sparrow': [(670176, t, l, 'highpass=f=1800:p=2,afftdn=nr=8:nf=-46', .02, .08) for t, l in ((0, .42), (1.0, .4), (2.45, .95), (6.95, .5), (8.45, .5), (9.4, .55), (10.9, 1.35))],
 'wings': [(689998, .62, 1.5, 'highpass=f=130', .02, .3)], 'bell': [(876449, 9.2, 3.6, 'highpass=f=300', .02, .8), (876449, 10.9, 2.9, 'highpass=f=300', .03, .9)],
 'drill': [(427757, 12.45, 1.6, 'highpass=f=120', .02, .08), (427757, 14.4, 3.2, 'highpass=f=120', .03, .1), (427757, 29.1, 1.8, 'highpass=f=120', .03, .1), (427757, 23.2, 2.4, 'highpass=f=120', .03, .1)],
 'boom': [(843937, t, l, 'highpass=f=60', .01, .5) for t, l in BOOMS], 'cheer': [(843937, t, 3, 'highpass=f=250', .25, .7) for t in (116.4, 122.0, 128.2)],
 'kids': [(530367, t, l, 'highpass=f=350,afftdn=nr=10:nf=-52', .05, .2) for t, l in ((.2, 1.7), (1.9, 1.2), (4.2, 1.7), (15.1, 1.7), (17.2, 1.8), (19.9, 1.9), (30.0, 1.1))],
}
BEDS = {'traffic': (585731, 12, 44, ''), 'lane': (585570, 17, 34, ''), 'market': (453005, 1.5, 21, ''), 'bazaar': (552692, 26, 40, ''), 'street': (516655, 11, 42, ''), 'birds': (690626, 3, 34, 'highpass=f=1200:p=2'), 'rain': (576486, 57, 48, ''), 'quiet': (240560, 1.5, 38, ''),
 # events and festivals: only fetched when one of them is near
 'dhol': (418780, 24, 40, 'highpass=f=60'), 'tasha': (712286, 52, 44, 'highpass=f=60'), 'holi': (728135, .5, 33, 'highpass=f=80'), 'machines': (378103, 52, 30, 'highpass=f=45'),
 # the crowd and loudspeaker of a real street parade, blurred so that no words or names can be made out
 'rally': (451354, 100, 30, 'highpass=f=300,lowpass=f=2600,asetrate=48000*.9,aresample=48000,aecho=.8:.7:90|170|260:.5|.4|.3')}
os.makedirs(OUT, exist_ok=True); GAP = np.zeros(int(.2 * SR), np.float32)
def pack(names):
    parts, at, table = [GAP], .2, {}
    def add(name, x):
        nonlocal at, parts; table.setdefault(name, []).append([round(at, 3), round(len(x) / SR, 3)]); parts += [x, GAP]; at += len(x) / SR + int(.2 * SR) / SR
    for name in names:
        if name == 'horn_mine': # the rider's own horn: a real motorcycle horn with the lower note of a second one under it, as on most bikes here
            x = held(378336, 2.634, 2.87, 3.15, 2.9, BIKE); y = held(378351, 3.774, 3.83, 4.03, 2.9, 'highpass=f=280,lowpass=f=1500', 9); n = lambda v: v / np.sqrt((v[SR:2 * SR] ** 2).mean()); add(name, shape(n(x) + .55 * n(y), .003, .02)); continue
        for k, t, d, af, *f in C[name]: add(name, shape(cut(k, t, d, af), *(f or (.006, .03))))
    return np.concatenate(parts), table
def save(x, name, rate, ch=1): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, f'{OUT}/{name}.mp3'], input=np.clip(x, -1, 1).astype(np.float32).tobytes(), check=True)
for file, names in (('bits', ['horn_mine'] + [n for n in C if n not in LATER]), ('more', LATER)):
    x, table = pack(names); save(x, file, '80k'); json.dump(table, open(f'{OUT}/{file}.json', 'w'), separators=(',', ':')); print(file, {k: len(v) for k, v in table.items()}, round(len(x) / SR, 1), 's')
for name, (k, t, d, af) in BEDS.items(): x = cut(k, t, d, af); x = x - x.mean(); x *= .11 / np.sqrt((x ** 2).mean()); save(np.tanh(x * 1.1) / 1.1, name, '56k')
