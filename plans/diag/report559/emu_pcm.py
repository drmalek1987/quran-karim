"""Makes the sound for emu559.js. emu_pcm.py <out.pcm> <clip> <voice dBFS rms> <white|room|-> <noise dBFS> <seconds>; a quiet room (-72 dBFS) is always under it."""
import sys, glob, numpy as np, soundfile as sf
out, clip, g, nk, ng, sec = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4], float(sys.argv[5]), float(sys.argv[6]); SR = 16000; R = np.random.RandomState(4)
def load(f):
    y, sr = sf.read(f, dtype='float32'); y = y.mean(1) if y.ndim > 1 else y; n = int(len(y) * SR / sr); return np.interp(np.arange(n) * sr / SR, np.arange(len(y)), y).astype(np.float32) if sr != SR else y
at = lambda y, db: y / np.sqrt((y * y).mean()) * 10 ** (db / 20); n = int((sec + 20) * SR); y = at(R.randn(n).astype(np.float32), -72)
v = at(load(clip), g)[:int(sec * SR)]; y[SR:SR + len(v)] += v
if nk != '-': z = R.randn(n).astype(np.float32) if nk == 'white' else np.resize(np.concatenate([load(f) for f in sorted(glob.glob('D:/Quran App/qtrain/g10b/noise/*.wav'))[:12]]), n); y += at(z, ng)
(np.clip(y, -1, 1 - 1 / 32768) * 32768).astype('<i2').tofile(out)
