"""5.59 piece 6 (A17): from which voice / noise level does the marking really get worse, and can the numbers NvAsr.listen()
already has (block level e, room floor) tell it apart from a good voice? Same VAD and model as the phone (gate_mode.sh settings).
usage: level559.py <out.json> <clips per set> <part i/n>"""
import sys, json, os, glob, random
QK = 'D:/Quran App/quran-karim'; QT = 'D:/Quran App/qtrain'; sys.path.insert(0, QK + '/tools/asr/eval')
import numpy as np, soundfile as sf
import bench as B
SR = B.SR; out, per, part = sys.argv[1], int(sys.argv[2]), sys.argv[3]; pi, pn = map(int, part.split('/'))
M = B.Model(QT + '/gpu-train/phone_G10b/model.int8.onnx', QT + '/gpu-train/phone_G10b/model.json', 3)
Q = B.Quran(QT + '/eval/quran_words.json', QK + '/data/quran-simple-search.json')
clips = []
for s in ('test_L1', 'test_L2', 'ho_reciters', 'ho_retasy'):
    c = json.load(open(QT + '/eval/heldout/%s.json' % s, encoding='utf8')); random.Random(5).shuffle(c); clips += c[:per]
clips = [c for i, c in enumerate(clips) if i % pn == pi]
room = sorted(glob.glob(QT + '/g10b/noise/*.wav'))
def rms(x): return float(np.sqrt((x * x).mean())) or 1e-9
def noise(kind, n, k):
    if kind == 'white': return np.random.RandomState(k).randn(n).astype(np.float32)
    if kind == 'room': z = sf.read(room[k % len(room)], dtype='float32')[0]
    else: z = sf.read(clips[(k + 7) % len(clips)]['wav'], dtype='float32')[0]          # another person reciting
    if z.ndim > 1: z = z.mean(1)
    return np.resize(z, n)
def levels(y):
    """what the page could be told: loudness of the speech blocks (p80, dBFS) and the room (p10 of the other blocks, else the floor)."""
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768.0; blk = SR // 10; floor, run = .004, 0; sp, qu, fl = [], [], []
    for b0 in range(0, len(q) - blk + 1, blk):
        b = q[b0:b0 + blk]; e = float(np.sqrt((b * b).mean())); f0 = floor; floor = e if e < floor else floor * .995 + e * .005
        s = e > max(.0015, floor * 3); run = run + 1 if s else 0
        if s and e >= f0 and run <= 50: floor = f0 * .9995 + e * .0005
        (sp if s else qu).append(e); fl.append(floor)
    db = lambda v: round(20 * float(np.log10(max(v, 1e-6))), 1)
    return {'sp': db(np.percentile(sp, 80)) if sp else None, 'fl': db(np.median(fl)), 'qu': db(np.median(qu)) if qu else None, 'nsp': len(sp), 'n': len(fl)}
COND = [('clean', g, None, None) for g in (-31, -45, -55, -60, -65, -70)] + [(k, -31, k, s) for k in ('white', 'room', 'babble') for s in (20, 15, 10, 5, 0, -5)]
rows = []
for k, c in enumerate(clips):
    if 's' in c: i = Q.idx[(c['s'], c['a'])]; span = (Q.start[i], Q.start[i] + len(Q.ay[i]['k']))
    else: span = Q.locate(c['text'])
    if not span: continue
    exp = Q.fk[span[0]:span[1]]; y0, sr = sf.read(c['wav'], dtype='float32'); y0 = y0.mean(1) if y0.ndim > 1 else y0; assert sr == SR
    y0 = np.concatenate([np.zeros(SR, np.float32), y0, np.zeros(SR // 2, np.float32)])                     # a second of room before the voice
    for name, g, nk, snr in COND:
        r = rms(y0[SR:-SR // 2]); y = y0 * (10 ** (g / 20) / r)
        if nk: z = noise(nk, len(y), k); y = y + z * (10 ** (g / 20) / rms(z)) * 10 ** (-snr / 20)
        y = np.clip(y, -1, 1).astype(np.float32); P = B.vad_pieces(y, 3, .5, .0015, -30, frise_sp=.0005, fcatch=5)
        t = [M.greedy(M.logprobs(p)) for p in P]; pos = B.recite([x for x in t if x], exp)
        rows.append({'id': c['id'], 'set': c['set'], 'c': name, 'g': g, 'snr': snr, 'ok': sum(v == 1 for v in pos), 'n': len(pos), **{'L': levels(y)}})
    if k % 5 == 0: print(k, len(clips), flush=True); json.dump(rows, open(out, 'w'))
json.dump(rows, open(out, 'w')); print('done')
