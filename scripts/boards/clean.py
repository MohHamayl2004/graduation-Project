"""Take the steady hiss and hum out of a narration, keeping its length to the sample.

    python scripts/boards/clean.py <recording.mp3> <clean.wav> [strongest cut in dB, 18]

The noise is learned from the pauses around each moment, then removed under the voice as well
(decision-directed Wiener filter), so nothing is generated again. Needs numpy, and ffmpeg on PATH.
"""
import subprocess
import sys

import numpy as np

RATE, SIZE, HOP = 44100, 2048, 512


def main(source, target, cut=18):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", source, "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"], capture_output=True, check=True).stdout
    sound = np.frombuffer(raw, dtype=np.int16).astype("float32") / 32768
    window = np.sqrt(np.hanning(SIZE + 1)[:SIZE]).astype("float32")
    padded = np.r_[np.zeros(SIZE, "float32"), sound, np.zeros(2 * SIZE, "float32")]
    count = (len(padded) - SIZE) // HOP + 1
    freq = np.fft.rfftfreq(SIZE, 1 / RATE)
    level = np.array([10 * np.log10(np.mean(padded[i * HOP:i * HOP + SIZE] ** 2) + 1e-12) for i in range(count)])
    pause = np.flatnonzero((level < -48) & (np.roll(level, 2) < -46) & (np.roll(level, -2) < -46))
    pause = pause[(pause > SIZE // HOP) & (pause < count - 3 * SIZE // HOP)]
    spectrum = lambda i: np.fft.rfft(padded[i * HOP:i * HOP + SIZE] * window)
    quiet = np.array([abs(spectrum(i)) ** 2 for i in pause])
    block = 5 * RATE // HOP  # a new noise sample every five seconds, from the 40 nearest pause frames
    noises = []
    for start in range(0, count, block):
        near = np.argsort(abs(pause - start - block / 2))[:40]
        noises.append(np.median(quiet[near], axis=0) * 1.44 + 1e-9)
    noises = np.array([np.convolve(np.pad(n, 1, "edge"), [.25, .5, .25], "valid") for n in noises])
    floor = 10 ** (-cut / 20)
    rumble = 1 / (1 + (60 / np.maximum(freq, 1)) ** 6)  # nothing of the voice is below 70 Hz
    out, before = np.zeros(len(padded), "float32"), np.zeros(len(freq))
    for i in range(count):
        s = spectrum(i)
        at = min(max(i / block - .5, 0), len(noises) - 1)
        k = min(int(at), len(noises) - 2) if len(noises) > 1 else 0
        noise = noises[k] if len(noises) == 1 else noises[k] * (1 - at + k) + noises[k + 1] * (at - k)
        ratio = abs(s) ** 2 / (noise * 2)
        prior = np.maximum(.96 * before + .04 * np.maximum(ratio - 1, 0), 1e-3)
        gain = prior / (1 + prior)
        before = gain ** 2 * ratio
        # Where a whole neighbourhood is no louder than the noise there is no voice: turn it down evenly, or it warbles.
        around = np.convolve(np.pad(ratio, 12, "edge"), np.ones(25) / 25, "valid")
        voice = np.clip((around - 1.5) / 2.5, 0, 1)
        gain = np.convolve(np.pad(np.maximum(gain, floor), 1, "edge"), [.25, .5, .25], "valid") ** voice * floor ** (1 - voice)
        out[i * HOP:i * HOP + SIZE] += np.fft.irfft(s * gain * rumble).astype("float32") * window * (HOP * 2 / SIZE)
    clean = np.clip(out[SIZE:SIZE + len(sound)], -1, 1)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-", target],
                   input=(clean * 32767).astype("<i2").tobytes(), check=True)
    assert len(clean) == len(sound)


if __name__ == "__main__":
    main(*sys.argv[1:3], *map(float, sys.argv[3:4]))
