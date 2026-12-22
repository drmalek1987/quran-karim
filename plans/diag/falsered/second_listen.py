"""Cause 4: decode a short window around a final red again. How many false reds does it clear, how many real mistakes would it hide?
usage: second_listen.py <main|donors> <app.js> <out.json> [neg sample]
Positives = the clip's true words; negatives = one expected word replaced by another Quran word (the reader did not say it).
A = the window's own text judges the word right (rLocal); B = CTC reads the word in the window. Pair-swap reds are left out (own rule)."""
import sys, os, json, random, subprocess, tempfile, shutil, time, collections
import numpy as np, soundfile as sf
ST, APP, OUT = sys.argv[1:4]; NEG = int(sys.argv[4]) if len(sys.argv) > 4 else 600
QT = 'D:/Quran App/qtrain'; QK = 'D:/Quran App/quran-karim'; HERE = os.path.dirname(os.path.abspath(__file__)); SW = os.path.join(HERE, '..', '..', '..', 'tools', 'asr', 'eval', 'swap')
RUN = QK + '/plans/diag/a1a/n2_runs/%s_ovl1.5_mt1.5' % ST; P = QT + '/gpu-train/phone_f1s9w5/gate'
sys.path[:0] = [QK + '/tools/asr/eval', QK + '/plans/diag/a1a']
rowsf = os.path.join(tempfile.mkdtemp(), 'rows.json'); shutil.copy(RUN + '/rows-s.json', rowsf)
sys.argv = ['x', rowsf, RUN + '/lp', P + '/model.json', QT + '/eval/quran_words.json', QK + '/data/quran-simple-search.json', '-', '3', '4', '1']
import p1b_verify as V, bench, ctc, n2_bench as B
WAV = {}
sets = ['%s/eval/heldout/%s.json' % (QT, n) for n in ('test_L1', 'test_L2', 'test_L3', 'ho_reciters', 'ho_retasy', 'ho_retasy_wrong', 'ho_noisy')] if ST == 'main' else [QT + '/eval/donors/donors.json']
for s in sets:
    for c in json.load(open(s, encoding='utf8')): WAV[c['id']] = c['wav']
rows = [r for r in json.load(open(rowsf, encoding='utf8')) if 'skip' not in r]; flat = V.flat; fw = [V.ay[i]['w'][j] for i, j in flat]; fk = V.fk; lex = V.lex
rnd = random.Random(3)

def spans(jobs):
    d = tempfile.mkdtemp(); a, b = d + '/j.json', d + '/o.json'; json.dump(jobs, open(a, 'w', encoding='utf8'), ensure_ascii=False)
    subprocess.run(['node', os.path.join(SW, 'rlocal_spans_a1e.js'), APP, a, b], check=True); return json.load(open(b, encoding='utf8'))
def units(idxs, a, b):
    us, own, prev = [], [], None
    for k in range(a, b):
        t, g = V.unit_at(idxs[k]); key = (flat[idxs[k]][0], g)
        if prev == key and k > a and idxs[k] == idxs[k - 1] + 1: own.append(own[-1]); continue
        us.append(t); own.append(len(us) - 1); prev = key
    return us, own

metas = []
for r in rows:
    p0 = V.span_of(r)
    if p0 is None or r['id'] not in WAV: continue
    metas.append(('pos', r, [p0 + k for k in range(len(r['pos']))], None))
for m in rnd.sample(metas, min(NEG, len(metas))):
    r, idxs = m[1], list(m[2]); j = rnd.randrange(len(idxs))
    for _ in range(5000):
        q = rnd.randrange(len(fk))
        if abs(len(fk[q]) - len(fk[idxs[j]])) <= 1 and len(fk[q]) >= 2 and not bench.rsame(fk[q], fk[idxs[j]]) and V.unit_at(q)[0]: idxs[j] = q; metas.append(('neg', r, idxs, j)); break
SP = spans([{'H': m[1]['piece_texts'], 'E': [fw[x] for x in m[2]]} for m in metas])
M = B.Model(P + '/model.int8.onnx', P + '/model.json', 4); t0 = time.time(); todo = []; ms = []; cache = {}
def pieces(r):      # the same pieces as the bench run, only those with text
    if r['id'] in cache: return cache[r['id']]
    y, sr = sf.read(WAV[r['id']], dtype='float32'); y = y.mean(1) if y.ndim > 1 else y
    g = float(np.sqrt((y * y).mean())) or 1e-9; y = np.clip(y * (10 ** (-31 / 20) / g), -1, 1).astype(np.float32)
    F = []; ps, _ = B.vad_pieces(y, 3, 0.5, 0.0015, -30, 3.0, None, 0.0005, 0.3, 0.0, False, raw=True, fwin=0.0, cap_s=12.0, fmin=0.0, fcatch=5.0, ovl=1.5, stats=collections.Counter(), flags=F, split=1.0)
    cache.clear(); cache[r['id']] = ps; return ps
n = collections.Counter()
for (kind, r, idxs, j), sp in zip(metas, SP):
    if not any(s and any(v == 0 for v in s['v'].values()) for s in sp): continue
    z = np.load(os.path.join(RUN, 'lp', r['id'] + '.npz')); lps = [z[k].astype(np.float32) for k in z.files]
    if len(lps) != len(r['piece_texts']): n['pieces?'] += 1; continue
    ps = pieces(r); full = [i for i, l in enumerate(r['plen'])]
    if len(ps) != len(lps): n['vad?'] += 1; continue      # a piece without text was dropped: the audio index is not certain
    fin = {}
    for pi, s in enumerate(sp):
        if not s: continue
        a, b = s['a'], s['b']; us, own = units(idxs, a, b); G, stay, mx = lex.group(lps[pi]); fr = ctc.forced_words(G, stay, mx, lex, us, 3.0, 4.0, spans=True)
        for k in range(a, b):
            ok = fr[own[k - a]] is not None; v = s['v'].get(str(k))
            if v == 1 or v == 2 or ok and not (s.get('sw') or {}).get(str(k)): fin[k] = None; continue
            if (s.get('sw') or {}).get(str(k)): fin[k] = None; continue
            m = ctc.best_score(G, stay, mx, lex, us, 3.0, 4.0) - ctc.best_score(G, stay, mx, lex, us, 3.0, 4.0, no_skip=own[k - a])
            if m < 1: fin[k] = None; continue
            L = [fr[own[x - a]] for x in range(a, k) if fr[own[x - a]] is not None]; R = [fr[own[x - a]] for x in range(k + 1, b) if fr[own[x - a]] is not None]
            sec = len(ps[pi]) / 16000 / lps[pi].shape[0]; fin[k] = (pi, (L[-1][3] + 1) * sec if L else 0.0, R[0][2] * sec if R else len(ps[pi]) / 16000, m)
    for k, w in fin.items():
        if w is None or (kind == 'neg' and k != j): continue
        pi, x0, x1, m = w; c = (x0 + x1) / 2; half = max(2.0, (x1 - x0) / 2 + 1.0); y = ps[pi]; seg = y[max(0, int((c - half) * 16000)):int((c + half) * 16000)]
        t1 = time.time(); l = M.logprobs(B.louder(seg, -30)); ms.append((time.time() - t1) * 1000); txt = M.greedy(l)
        a, b = max(0, k - 1), min(len(idxs), k + 2); us, own = units(idxs, a, b); G, stay, mx = lex.group(np.asarray(l, np.float32)); f2 = ctc.forced_words(G, stay, mx, lex, us, 3.0, 4.0)
        lo, hi = max(0, k - 8), min(len(idxs), k + 9); todo.append({'kind': kind, 'id': r['id'], 'k': k, 'w': fw[idxs[k]], 'm': round(m, 2), 'txt': txt, 'full': r['piece_texts'][pi], 'B': f2[own[k - a]] is not None, 'H': [txt], 'E': [fw[x] for x in idxs[lo:hi]], 'at': k - lo})
    n['done'] += 1
    if n['done'] % 100 == 0: print(n['done'], 'clips,', len(todo), 'reds', round(time.time() - t0), 's', flush=True)
for t, s in zip(todo, spans([{'H': t['H'], 'E': t['E']} for t in todo])): t['A'] = bool(s[0] and s[0]['v'].get(str(t['at'])) == 1)
json.dump(todo, open(OUT, 'w', encoding='utf8'), ensure_ascii=False)
print(ST, 'skipped', dict(n), 'decode ms median', round(float(np.median(ms))))
for kind in ('pos', 'neg'):
    X = [t for t in todo if t['kind'] == kind]; print(kind, 'final reds', len(X), '| cleared by A', sum(t['A'] for t in X), '| by B', sum(t['B'] for t in X), '| by A and B', sum(t['A'] and t['B'] for t in X))
