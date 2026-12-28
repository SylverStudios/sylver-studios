# /// script
# dependencies = ["numpy", "scipy", "soundfile", "pyloudnorm"]
# ///
"""Builds the parts that clicking adds over each era's calm loop: drums, bass and a tune.

    uv run tools/build-music-parts.py [era ...]

Needs ffmpeg. Writes public/audio/music-<era>-<part>.mp3. Everything is synthesized.

The chords, and how late each calm loop's beat falls after its own bar lines, were measured from
the calm loops. `late` and `bars` must match TEMPO and MUSIC in src/audio/music.ts. The tune is an
answer: it plays in the bars where the calm loop's own tune rests.
"""
import subprocess
import sys
import tempfile
import warnings
from pathlib import Path

import numpy as np
import pyloudnorm
import scipy.signal as ss
import soundfile as sf
from scipy.ndimage import minimum_filter1d, uniform_filter1d

OUT = Path(__file__).resolve().parent.parent / "public" / "audio"
SR = 44100
# Wrapped round each end of a file, so that encoding cannot spoil the join. LOOP_LEAD in music.ts.
LEAD = SR // 4
STEPS = 16


def steady(pattern, scale):
    """A bar of sixteenths, or several with "|" between them: "9" is loudest and "." is silent."""
    bars = [[0 if c == "." else int(c) / 9 * scale for c in bar] for bar in pattern.split("|")]
    return lambda bar, step: bars[bar % len(bars)][step]


MAJOR = {"I": (0, 4, 7, 12), "IV": (5, 9, 12, 17), "V": (7, 11, 14, 17)}
beats = lambda text: [
    (bar.split() * 4)[:4] if len(bar.split()) == 1 else bar.split() for bar in text.split("|")
]

ERAS = {
    "trust-fund": dict(
        bpm=124, late=0.018, key=0, bars=(8, 8, 8),
        chords={"C": (0, 4, 7, 12), "Dm": (2, 5, 9, 12), "F": (5, 9, 12, 17), "Em": (4, 7, 11, 14)},
        form=beats("C C C Dm|Dm|F F F Em|Em"),
        drums=dict(
            kick=lambda b, k: 0.95 if k % 8 == 0 else 0.8 if k % 4 == 0 else 0.6 if k == 14 and b % 2 else 0,
            snare=lambda b, k: 0.34 if k in (4, 12) else 0.07 if k in (7, 9) and b % 2
            else {10: 0.1, 13: 0.14, 14: 0.2, 15: 0.26}.get(k, 0) if b == 7 else 0,
            open=lambda b, k: 0.15 if k % 4 == 2 else 0,
            hat=lambda b, k: 0.2 if k % 4 == 0 else 0.115 if k % 2 else 0,
            shaker=lambda b, k: 0.05 + 0.05 * (k % 2 == 0),
        ),
        bass=None,
        arp=dict(order=(0, 1, 2, 3, 4, 3, 2, 1), wave="p12", base=72, thin=64),
        lead=dict(base=72, wave="p25", under=-12, gain=(0.30, 0.13)),
        answer={4: "7 . 4 7 12 . 9 .|9 . 5 9 14 . 12 9|12 . 9 12 16 . 14 .|11 . . 14 11 . 7 ."},
    ),
    # A late lounge on one chord: a lazy kick and a slippery bass.
    "casinos": dict(
        bpm=116.5409, late=-0.002, key=1, bars=(4, 4, 20),
        chords={"i": (0, 3, 7, 10)}, form=beats("i"),
        drums=dict(
            kick=steady("9.....7.8.6.....|9.....7.8.6....5", 0.95),
            snare=steady("....9..2.2..9...|....9..2.2..9..2|....9..2.2..9...|....9..2.2.39.47", 0.34),
            open=steady("......9.......9.", 0.13),
            hat=steady("9595955595959555", 0.2),
            shaker=steady("9696969696969696", 0.1),
        ),
        bass="R..R..r.R.R.5.7r|R..R..r.R.R.r.75",
        arp=dict(order=(0, 2, 3, 1, 4, 2, 3, 2), wave="p12", base=73, thin=None),
        lead=dict(base=73, wave="p25", under=-12, gain=(0.30, 0.13)),
        answer={
            4: "7 . 3 7 12 . 10 .|7 . 5 7 10 . 7 5|7 . 3 7 12 . 15 .|12 . . 10 7 . 5 .",
            12: "12 . 10 12 15 . 12 .|10 . 7 10 12 . 10 7|5 . 3 5 7 . 10 .|12 . . . 7 . 10 .",
            16: "7 . 3 7 12 . 10 .|7 . 5 7 10 . 12 .|15 . 12 . 10 12 10 7|3 . . 5 7 . 10 .",
        },
    ),
    # The boardroom clock, at double time.
    "apprentice": dict(
        bpm=107.7564, late=0.025, key=2, bars=(4, 4, 8),
        chords={"i": (0, 3, 7, 10)}, form=beats("i"),
        dip=-6,
        drums=dict(
            kick=steady("9..5....8..5....|9..5....8..5..5.", 0.95),
            snare=steady("....9.......9..2|....9.......9..2|....9.......9..2|....9..2..239357", 0.34),
            open=steady("..............9.", 0.12),
            hat=steady("9464946494649464", 0.2),
            tick=steady("9.......6.......", 0.3),
            shaker=steady("5959595959595959", 0.09),
        ),
        bass="R.R.R.r.R.R.R.57|R.R.R.r.R.R.r.75",
        arp=dict(order=(0, 2, 4, 2, 1, 2, 3, 2), wave="p12", base=74, thin=None),
        lead=dict(base=74, wave="p25", under=-12, gain=(0.30, 0.14)),
        answer={4: "0 . 12 . 10 . 7 .|5 . 7 5 3 . 0 .|0 . 12 . 10 . 12 .|15 . 12 . 10 . 7 ."},
    ),
    # A marching snare, and a tuba that has somewhere to be.
    "first-term": dict(
        bpm=120.1099, late=0.002, key=3, bars=(4, 20, 20),
        chords=MAJOR,
        form=beats(
            "I|I I I V|I IV V V|I|I|IV|I|I|I|I I I V|I IV V V|I|I|IV|I I V V|I|IV|IV|I|I"
        ),
        drums=dict(
            kick=steady("9...7...9...7...|9...7...9...7.5.", 0.9),
            snare=steady("4.234.238.234.23|4.234.238.234233|4.234.238.234.23|4.238.234.238456", 0.32),
            open=steady("..9...9...9...9.", 0.1),
            hat=steady("9.5.9.5.9.5.9.5.", 0.15),
            shaker=steady("9595959595959595", 0.08),
        ),
        bass="R.f.R.f.R.f.R.fr",
        arp=dict(order=(0, 1, 2, 3), wave="bell", base=75, thin=None),
        lead=dict(base=63, wave="p25", under=12, gain=(0.30, 0.12)),
        answer={
            4: "7 . 7 7 12 . 7 4|9 . 9 9 12 . 9 5|7 . 4 7 12 . 16 .|12 . 7 . 4 . 7 .",
            12: "12 . 12 12 16 . 12 7|9 . 12 9 17 . 12 .|16 . 12 . 14 . 11 .|12 . . 7 12 . . .",
            16: "12 . 9 12 17 . 12 9|5 . 9 . 12 . 9 .|7 . 12 7 16 . 12 7|12 . 7 . 4 . 7 .",
        },
    ),
    # A bossa nova in a hurry.
    "exile": dict(
        bpm=89.0899, late=0.031, key=-2, bars=(4, 20, 20),
        chords=MAJOR,
        form=beats("I|I|I|I|I|I|IV|IV|I|I|I|I|I|I|IV|IV|I|I|I|I"),
        drums=dict(
            kick=steady("9..67..69..67..6", 0.8),
            rim=steady("9..9..9...9..9..|..9.9...9..9..9.", 0.34),
            snare=steady("................|................|................|............3456", 0.3),
            open=steady("......9.......9.", 0.09),
            hat=steady("9595959595959595", 0.17),
            shaker=steady("9797979797979797", 0.13),
        ),
        bass="R..R5..5R..R5.r.",
        arp=dict(order=(0, 2, 1, 3, 2, 4, 3, 1), wave="p12", base=70, thin=None),
        lead=dict(base=70, wave="p25", under=-12, gain=(0.28, 0.14)),
        answer={
            4: "7 . . 4 . . 7 .|9 . . 7 . . 4 .|9 . . 5 . . 9 .|12 . . 9 . . 5 .",
            12: "12 . . 7 . . 12 .|16 . . 12 . . 7 .|17 . . 12 . . 9 .|12 . . 9 . . 5 .",
            16: "7 . 4 7 12 . 9 7|4 . . 7 . . 12 .|16 . 12 . 7 . 4 .|7 . . . 4 . 7 .",
        },
    ),
    # The prowl becomes a gallop.
    "second-term": dict(
        bpm=132.002, late=0.045, key=3, bars=(4, 4, 20),
        # Its third is only clear in the middle, so elsewhere the parts leave it out.
        chords={"i": (0, 3, 7, 12), "5": (0, 7, 12, 19)},
        form=beats("5|5|5|5|5|5|5|5|i|i|i|i|i|i|i|i|5|5|5|5"),
        dip=-6,
        drums=dict(
            kick=steady("9...8...9...8...|9...8...9...8.6.", 0.95),
            snare=steady("....9..2....9...|....9..2....9..2|....9..2....9...|....9..2..2.9468", 0.34),
            open=steady("..9...9...9...9.", 0.13),
            hat=steady("95.595.595.595.5", 0.17),
            shaker=steady("5.595.595.595.59", 0.1),
        ),
        bass="R.RRR.RRR.RRr.57|R.RRR.RRR.RRr.75",
        arp=dict(order=(0, 3, 2, 1, 0, 3, 2, 3), wave="p25", base=63, thin=None),
        lead=dict(base=63, wave="p25", under=12, gain=(0.30, 0.12)),
        answer={
            4: "0 . 0 7 10 . 7 .|0 . 0 7 12 . 10 .|0 . 0 7 10 . 12 .|10 . 7 . 10 . 7 .",
            12: "12 . 12 10 12 . 15 .|12 . 10 . 7 . 10 .|12 . 12 10 12 . 15 .|7 . . . 10 . 7 .",
            16: "0 . 0 7 10 . 7 .|0 . 0 7 12 . 10 .|12 . 10 . 7 . 10 .|7 . 10 . 12 . 10 .",
        },
    ),
}
# LUFS. The calm loops are at -14.
TARGET = {"drums": -19, "bass": -19.5, "tune": -20}


class Track:
    def __init__(self, bpm, bars, late):
        self.step, self.late, self.bars = 240 / bpm / STEPS, late, bars
        self.sound = np.zeros((2, int(round(bars * 240 / bpm * SR))))

    def put(self, wave, step, gain, pan=0):
        """Adds a sound at a sixteenth. Whatever rings past the end goes on at the start."""
        at = int(round((step * self.step + self.late) * SR))
        where = (np.arange(len(wave)) + at) % self.sound.shape[1]
        angle = (pan + 1) * np.pi / 4
        np.add.at(self.sound[0], where, wave * gain * np.cos(angle) * 1.414)
        np.add.at(self.sound[1], where, wave * gain * np.sin(angle) * 1.414)

    def length(self, steps, part=0.9):
        return int(steps * self.step * SR * part)

    def echo(self, steps, gain):
        delay = int(steps * self.step * SR)
        x = self.sound
        return x + gain * np.roll(x[::-1], delay, 1) + gain * gain * np.roll(x, 2 * delay, 1)


def shaped(x, curve):
    return np.fft.irfft(np.fft.rfft(x) * curve(np.fft.rfftfreq(x.shape[-1], 1 / SR)), x.shape[-1])


def band(x, low=None, high=None, order=2):
    def curve(f):
        h = np.ones_like(f)
        if low:
            h /= np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** (2 * order))
        if high:
            h /= np.sqrt(1 + (f / high) ** (2 * order))
        return h

    return shaped(x, curve)


def room_for_his_voice(x, db, low=450, high=2600):
    middle, half = np.sqrt(low * high), np.log2(high / low) / 2
    return shaped(
        x,
        lambda f: 10 ** (db / 20 * np.exp(-0.5 * (np.log2(np.maximum(f, 1) / middle) / half) ** 4)),
    )


def wave(kind, note, count, vibrato=0, detune=0):
    """A chip's waves without its aliasing: summed from partials below 15 kHz."""
    t = np.arange(count) / SR
    f = 440 * 2 ** ((note + detune - 69) / 12)
    phase = f * t
    if vibrato:
        phase = phase + vibrato * f * 0.0009 * (1 - np.cos(2 * np.pi * 5.5 * t))
    if kind == "bell":
        return np.sin(2 * np.pi * phase) + 0.35 * np.sin(8 * np.pi * phase) * np.exp(-t / 0.04)
    duty = {"p50": 0.5, "p25": 0.25, "p12": 0.125}.get(kind)
    out = np.zeros(count)
    for k in range(1, min(60, int(15000 / f)) + 1):
        if duty is None:
            out += 2 / np.pi / k * np.sin(2 * np.pi * k * phase)
        else:
            size = 4 / np.pi / k * np.sin(np.pi * k * duty)
            if size:
                out += size * np.cos(2 * np.pi * k * phase)
    return out


def envelope(count, attack, decay, sustain, release):
    t = np.arange(count) / SR
    e = np.minimum(1, t / attack) * (
        sustain + (1 - sustain) * np.exp(-np.maximum(0, t - attack) / decay)
    )
    last = min(int(release * SR), count)
    e[count - last :] *= np.linspace(1, 0, last) ** 1.5
    return e


def drums(era, track):
    rng = np.random.default_rng(1968)

    def noise(count, high_pass, decay, tone=0):
        x = ss.sosfilt(ss.butter(3, high_pass, "high", fs=SR, output="sos"), rng.normal(size=count))
        t = np.arange(count) / SR
        y = x * np.exp(-t / decay)
        if tone:
            body = np.sin(2 * np.pi * (tone * t + 1.8 * (1 - np.exp(-t * 40))))
            y += 1.3 * body * np.exp(-t / 0.05)
        return y * np.minimum(1, t / 0.0005)

    t = np.arange(int(0.22 * SR)) / SR
    kick = np.sin(2 * np.pi * (50 * t + 110 / 30 * (1 - np.exp(-30 * t))))
    kick *= np.exp(-t / 0.055) * np.minimum(1, t / 0.001)
    kick[-400:] *= np.linspace(1, 0, 400)
    hats = [noise(int(0.05 * SR), 7500, 0.011) for _ in range(6)]
    opens = [noise(int(0.17 * SR), 6500, 0.055) for _ in range(3)]
    snares = [noise(int(0.2 * SR), 1300, 0.045, 190) for _ in range(4)]
    shakers = [noise(int(0.07 * SR), 4200, 0.02) for _ in range(4)]
    s = np.arange(int(0.05 * SR)) / SR
    rim = (np.sin(2 * np.pi * 1720 * s) + 0.6 * np.sin(2 * np.pi * 830 * s)) * np.exp(-s / 0.009)
    tick = np.sin(2 * np.pi * 2600 * s) * np.exp(-s / 0.006)
    for step in range(track.bars * STEPS):
        bar, k = divmod(step, STEPS)
        gain = {name: play(bar, k) for name, play in era["drums"].items()}
        if gain.get("kick"):
            track.put(kick, step, gain["kick"])
        if gain.get("snare"):
            track.put(snares[step % 4], step, gain["snare"])
        if gain.get("rim"):
            track.put(rim, step, gain["rim"], -0.2)
        if gain.get("tick"):
            track.put(tick, step, gain["tick"], -0.35)
        if gain.get("open"):
            track.put(opens[step % 3], step, gain["open"], 0.25)
        else:
            which = rng.integers(6)
            if gain.get("hat"):
                track.put(hats[which], step, gain["hat"], 0.25)
        if gain.get("shaker"):
            track.put(shakers[step % 4], step, gain["shaker"], -0.45)
    return track.sound


def bass(era, track, chord):
    base = 48 + era["key"]

    def tone(note, steps):
        n = track.length(steps, 0.95)
        y = 0.75 * wave("p50", note, n) + 0.35 * wave("saw", note, n, detune=0.06)
        y = y * envelope(n, 0.002, 0.09, 0.45, 0.012)
        # A filter that closes as the note dies.
        dark = ss.sosfilt(ss.butter(2, 700, fs=SR, output="sos"), y)
        bright = 0.6 * np.exp(-np.arange(n) / SR / 0.05)
        return dark * (1 - bright) + y * bright

    if era["bass"] is None:
        # Octaves in eighths, with a sixteenth-note push into each new chord.
        for bar in range(track.bars):
            for e in range(8):
                step = bar * STEPS + e * 2
                root = chord(step)[0]
                if e == (7 if bar % 2 else 5):
                    after = chord(step + 2)[0]
                    push = (root + after) / 2 if abs(after - root) == 2 else after + (7 if after < root else -5)
                    track.put(tone(base + root + 12, 1), step, 0.5)
                    track.put(tone(base + round(push), 1), step + 1, 0.5)
                elif e % 2:
                    track.put(tone(base + root + 12, 1.3), step, 0.5)
                else:
                    track.put(tone(base + root, 1.7), step, 0.62)
    else:
        # R root, r an octave up, 5 the fifth, f the fifth below, 7 the seventh.
        bars = era["bass"].split("|")
        up = {"R": 0, "r": 12, "5": 7, "f": -5, "7": 10}
        for step in range(track.bars * STEPS):
            bar, k = divmod(step, STEPS)
            line = bars[bar % len(bars)]
            if line[k] == ".":
                continue
            rest = next((i for i in range(1, STEPS - k) if line[k + i] != "."), STEPS - k)
            note = base + chord(step)[0] + up[line[k]]
            loud = 0.62 if k % 8 == 0 else 0.55 if k % 2 == 0 else 0.46
            track.put(tone(note, min(rest, 2) * 0.88), step, loud)
    return band(track.sound, low=70, high=2600, order=1)


def tune(era, track, chord):
    lead = Track(240 / track.step / STEPS, track.bars, track.late)
    arp, voice = era["arp"], era["lead"]
    for step in range(track.bars * STEPS):
        c = chord(step)
        if arp["thin"] is not None and step >= arp["thin"] and step % 4 == 1:
            continue
        note = [c[0], c[1], c[2], c[3], c[0] + 12][arp["order"][step % len(arp["order"])]]
        n = track.length(1, 0.95)
        shape = envelope(n, 0.002, 0.04, 0.25, 0.02)
        loud = 0.30 if step % 4 == 0 else 0.22
        track.put(wave(arp["wave"], arp["base"] + note, n) * shape, step, loud, 0.5 if step % 2 else -0.5)
    for bar, words in era["answer"].items():
        played = [x for part in words.split("|") for x in part.split()]
        for i, x in enumerate(played):
            if x == ".":
                continue
            held = next((j for j in range(1, len(played) - i) if played[i + j] != "."), len(played) - i)
            n = track.length(held * 2, 0.9)
            at, note = bar * STEPS + i * 2, voice["base"] + int(x)
            shape = envelope(n, 0.003, 0.12, 0.6, 0.03)
            first, second = voice["gain"]
            lead.put(wave(voice["wave"], note, n, vibrato=held > 1) * shape, at, first)
            lead.put(wave("p50", note + voice["under"], n, detune=0.05) * shape, at, second, -0.3)
    return band(track.echo(3, 0.25) + lead.echo(3, 0.28), low=250, high=7500)


def loudness(x):
    return pyloudnorm.Meter(SR).integrated_loudness(np.concatenate([x, x], 1).T)


def limit(x, db):
    window = int(0.0025 * SR)
    gain = np.minimum(1, 10 ** (db / 20) / np.maximum(np.abs(x).max(0), 1e-9))
    gain = minimum_filter1d(gain, 2 * window + 1, mode="wrap")
    for _ in range(2):
        gain = uniform_filter1d(gain, window, mode="wrap")
    return x * gain


def level(x, part):
    target = TARGET[part]
    for _ in range(3):
        x = x * 10 ** ((target - loudness(x)) / 20)
        x = limit(x, target + (12 if part == "drums" else 13))
    return x * 10 ** ((target - loudness(x)) / 20)


def write(x, name, rate):
    wrapped = np.concatenate([x[:, -LEAD:], x, x[:, :LEAD]], 1)
    with tempfile.NamedTemporaryFile(suffix=".wav") as raw:
        sf.write(raw.name, wrapped.T.astype(np.float32), SR, subtype="FLOAT")
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", raw.name, "-c:a", "libmp3lame", "-b:a", rate, "-ar", str(SR), str(OUT / name)],
            check=True,
        )


def main(names):
    warnings.filterwarnings("ignore", message="Possible clipped samples")
    for name in names or ERAS:
        era = ERAS[name]
        form, chords = era["form"], era["chords"]
        chord = lambda step: chords[form[(step // STEPS) % len(form)][(step % STEPS) // 4]]
        for part, bars in zip(TARGET, era["bars"]):
            track = Track(era["bpm"], bars, era["late"])
            x = drums(era, track) if part == "drums" else (bass if part == "bass" else tune)(era, track, chord)
            x = level(x if part == "drums" else room_for_his_voice(x, era.get("dip", -3.5)), part)
            write(x, f"music-{name}-{part}.mp3", "64k" if part == "bass" else "96k")
            print(f"{name} {part}: {bars} bars, {loudness(x):.1f} LUFS, peak {20 * np.log10(np.abs(x).max()):.1f} dB")


main(sys.argv[1:])
