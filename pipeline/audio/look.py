"""Draws sounds, because Claude cannot hear them: loudness over time above, pitch (Hz) over time below.

python -I look.py <out.png> <a.wav> [b.wav ...]. Runs in tools/audio/ace, which has matplotlib.
"""
import sys
import wave

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt

out, *files = sys.argv[1:]
columns = min(4, len(files))
rows = -(-len(files) // columns)
figure, axes = plt.subplots(rows * 2, columns, figsize=(columns * 4.2, rows * 3.4), squeeze=False, gridspec_kw={"height_ratios": [1, 2] * rows})
for ax in axes.flat:
    ax.axis("off")
for i, file in enumerate(files):
    with wave.open(file) as w:
        rate = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).reshape(-1, w.getnchannels()).mean(1) / 32768
    row, column = divmod(i, columns)
    top, below = axes[row * 2][column], axes[row * 2 + 1][column]
    for ax in (top, below):
        ax.axis("on")
        ax.tick_params(labelsize=6)
    top.plot(np.arange(len(x)) / rate, x, lw=0.3)
    top.set(ylim=(-1, 1), xlim=(0, len(x) / rate))
    top.set_title(f"{file.split('/')[-1]}  {len(x) / rate:.2f} s", fontsize=8)
    window = 1024 if len(x) < rate * 12 else 4096
    if len(x) > window:
        below.specgram(x + 1e-7 * np.random.randn(len(x)), NFFT=window, Fs=rate, noverlap=window * 3 // 4, vmin=-130, vmax=-40, cmap="magma")
    below.set_yscale("symlog", linthresh=500)
    below.set_ylim(30, 11000)
plt.tight_layout()
plt.savefig(out, dpi=75)
