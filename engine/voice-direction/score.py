"""Deterministic instrumental score, effects and two-pass programme loudness."""

import sys, json, math, subprocess, re
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

name = sys.argv[1]
out = Path("public") / name
work = Path("work") / name
work.mkdir(parents=True, exist_ok=True)
clock = json.loads(Path(f"src/films/{name}/clock.json").read_text())
cfg = json.loads(Path("src/style.json").read_text())["production"]["audio"]
R, voice = wavfile.read(out / "voice.wav")
assert R == 48000 and voice.ndim == 1
voice = voice.astype(float) / 32768
N = len(voice)
L = N / R
grid = np.arange(N) / R
rand = np.random.default_rng(269)
music = np.zeros((N, 2))
fx = np.zeros_like(music)


def rms(a):
    return np.sqrt(np.mean(a**2))


def put(track, start, wave, pan=0.0):
    i = max(0, int(start * R))
    n = min(N - i, len(wave))
    if n > 0:
        track[i : i + n] += wave[:n, None] * np.sqrt([1 - pan, 1 + pan])


def sec(d):
    return np.arange(round(d * R)) / R


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


def noise(t, lo, hi):
    a = sosfilt(
        butter(2, [lo, hi], fs=R, btype="bandpass", output="sos"),
        rand.normal(size=len(t)),
    )
    return a / rms(a)


def tone(t, f):
    return np.sin(2 * np.pi * f * t)


def bell(t, f):
    return (
        (
            tone(t, f)
            + 0.32 * tone(t, f * 2.004)
            + 0.13 * tone(t, f * 4.14) * np.exp(-9 * t)
        )
        * np.exp(-4.3 * t)
        * (1 - np.exp(-300 * t))
    )


def at(n):
    if not 0 <= n < len(clock["lines"]):
        raise ValueError(f"Unknown audio cue {n}")
    a = int(n)
    b = clock["lines"] + [L]
    return b[a] + (b[a + 1] - b[a]) * (n - a)


# A six-note broken chord in 6/8, dark minor alternating with a suspended chord.
settings = json.loads(Path(f"src/films/{name}/music.json").read_text())
step = settings["stepSeconds"]
dip, mute, quiet, rise, restore = map(at, settings["dip"])
resolve = at(settings["resolution"])
if not (step > 0 and 0.07 < dip <= mute <= quiet < rise < restore < L - 1.15):
    raise ValueError("Invalid music timing in music.json")
chords = [
    (38, 45, 53, 57, 64),
    (34, 41, 50, 57, 60),
    (31, 38, 50, 53, 58),
    (33, 40, 49, 55, 58),
]
for bar, a in enumerate(np.arange(0, L, step * 6)):
    c = chords[(bar // 2) % 4]
    if a > resolve:
        c = [(34, 41, 50, 53, 60), (36, 43, 52, 55, 62), (38, 45, 54, 57, 62)][
            min(2, (bar - 27) % 3)
        ]
    for i, key in enumerate(c):
        t = sec(step * 8)
        f = hz(key)
        pad = sum(tone(t, f * r + 0.15 * np.sin(t * 3)) for r in [0.998, 1, 1.003]) / 3
        put(
            music,
            a,
            pad * np.sin(np.pi * t / (step * 8)) ** 1.6 * (0.24 if i < 2 else 0.1),
            0.33 * (-1) ** i,
        )
    for j, idx in enumerate([0, 2, 3, 1, 4, 3] if bar % 2 == 0 else [0, 3, 2, 1, 3, 4]):
        b = a + step * j
        if b > L - 0.62 or mute < b < restore:
            continue
        f = hz(c[idx] + (12 if idx > 1 and bar % 3 == 0 else 0))
        t = sec(1.65)
        put(music, b, bell(t, f) * (0.53 if j % 3 == 0 else 0.19), (-1) ** j * 0.28)
        if j % 3 == 0:
            t = sec(0.5)
            put(music, b, 0.52 * tone(t, 56 - 14 * t) * np.exp(-11 * t))
        else:
            t = sec(0.08)
            put(
                music,
                b,
                0.048 * noise(t, 3000, 7600) * np.exp(-83 * t),
                0.52 * (-1) ** j,
            )
for d, gain in [(0.206, 0.13), (0.413, 0.073), (0.615, 0.055)]:
    k = int(d * R)
    music[k:] += music[:-k, ::-1] * gain
music *= np.interp(
    grid,
    [0, 0.07, dip, quiet, rise, restore, L - 1.15, L],
    [0.78, 1, 1, 0.3, 0.26, 1, 1, 0],
)[:, None]
music *= (
    rms(voice) * 10 ** ((cfg["non_voice_start_db_vs_voice"] - 1.5) / 20) / rms(music)
)
for n, kind, pan in json.loads(Path(f"src/films/{name}/score.json").read_text()):
    b = at(n)
    if kind == "swell":
        t = sec(0.64)
        w = 0.031 * noise(t, 160, 1450) * np.sin(t * np.pi / 0.64) ** 3
        b -= 0.41
    elif kind == "waves":
        t = sec(2.7)
        w = (
            0.011
            * noise(t, 130, 2800)
            * np.sin(t * np.pi / 2.7) ** 2
            * (0.7 + 0.3 * np.sin(6 * t))
        )
    elif kind == "click":
        t = sec(0.14)
        w = (noise(t, 930, 6200) * 0.038 + 0.105 * tone(t, 1320)) * np.exp(-52 * t)
    elif kind == "step":
        t = sec(0.21)
        w = (0.077 * tone(t, 131) + 0.07 * noise(t, 200, 1200)) * np.exp(-22 * t)
    elif kind == "meow":
        t = sec(0.72)
        f = np.interp(
            t, [0, 0.08, 0.19, 0.44, 0.59, 0.72], [495, 695, 761, 620, 450, 350]
        )
        p = np.cumsum(f * 2 * np.pi / R)
        w = (
            (
                np.sin(p)
                + 0.59 * np.sin(2 * p)
                + 0.32 * np.sin(3 * p)
                + 0.21 * np.sin(4 * p)
            )
            * 0.059
            * np.sin(t * np.pi / 0.72) ** 1.4
        )
    elif kind == "radio":
        t = sec(0.31)
        w = 0.027 * noise(t, 1500, 4300) * np.sin(np.pi * t / 0.31) ** 2 + 0.051 * tone(
            t, 940
        ) * (t < 0.092)
    elif kind == "whistle":
        t = sec(1.05)
        p = 2 * np.pi * np.cumsum(721 - 61 * t + 7 * np.sin(27 * t)) / R
        w = (0.055 * np.sin(p) + 0.031 * np.sin(p * 1.25) + 0.013 * noise(t, 850, 2300)) * np.sin(np.pi * t / 1.05) ** 1.3
    elif kind == "chime":
        t = sec(1.6)
        w = 0.056 * bell(t, 880) + 0.035 * bell(t, 1320)
    else:
        raise ValueError(kind)
    put(fx, b, w, pan)
fx *= np.clip((L - grid) * 4, 0, 1)[:, None]
for key, x in [
    ("score", music),
    ("effects", fx),
    ("premix", voice[:, None] + music + fx),
]:
    wavfile.write(work / (key + ".wav"), R, x.astype("float32"))
print("duration", L, "nonvoice", 20 * np.log10(rms(music + fx) / rms(voice)))
if "--stems-only" in sys.argv[2:]:
    sys.exit(0)
args = ["ffmpeg", "-hide_banner", "-y", "-i", str(work / "premix.wav"), "-af"]
flt = f"loudnorm=I={settings.get('lufs', cfg['integrated_lufs'])}:TP={settings.get('peak', cfg['true_peak_ceiling_dbtp'])}:LRA=3:print_format=json"
p = subprocess.run(
    args + [flt, "-f", "null", "-"], stderr=subprocess.PIPE, check=True, text=True
)
d = json.loads(p.stderr[p.stderr.rfind("{") : p.stderr.rfind("}") + 1])
flt += f":linear=true:measured_I={d['input_i']}:measured_TP={d['input_tp']}:measured_LRA={d['input_lra']}:measured_thresh={d['input_thresh']}:offset={d['target_offset']}"
subprocess.run(args + [flt, "-ar", str(R), str(out / "mix.wav")], check=True)
