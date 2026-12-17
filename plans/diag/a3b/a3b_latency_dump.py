# A3-b catch-cost: negatives (swapped word, as p1b_port_eval.py: same Random(1) draw) + real-mistake set + extra ayah-end swaps.
# Usage: a3b_catch.py <mode dir with rows-s.json + lp/> <_fr json (positive spans)> <out json>
import sys, os, json, tempfile, shutil, subprocess, random, collections
import numpy as np
QT = 'D:/Quran App/qtrain'; QK = 'D:/Quran App/quran-karim'; EV = QK + '/tools/asr/eval'
sys.path.insert(0, EV)
od, frj, outp = sys.argv[1:4]
rowsf = os.path.join(od, 'rows-s.json'); lpd = os.path.join(od, 'lp')
P = os.environ.get('MODEL_DIR', QT + '/gpu-train/phone_f1s9w5/gate')
_t = os.path.join(tempfile.mkdtemp(), 'rows.json'); shutil.copy(rowsf, _t)
sys.argv = ['x', _t, lpd, P + '/model.json', QT + '/eval/quran_words.json', QK + '/data/quran-simple-search.json', '-', '3', '4', '1']
import p1b_verify as V
import bench, ctc
rows = json.load(open(rowsf, encoding='utf8')); lex, fk, ay, flat = V.lex, V.fk, V.ay, V.flat
fw = [ay[i]['w'][j] for i, j in flat]
fr = {o['id']: o for o in json.load(open(frj, encoding='utf8'))}
def ayend(g): i, j = flat[g]; return j == len(ay[i]['w']) - 1
def draw(rnd, ref):
    for tries in range(50000):
        q = rnd.randrange(len(fk)); w = fk[q]
        if abs(len(w) - len(fk[ref])) <= (1 if tries < 20000 else 3) and len(w) >= 2 and not bench.rsame(w, fk[ref]) and V.unit_at(q)[0]: return q
    return None
rnd = random.Random(1); rnd2 = random.Random(7); jobs, meta = [], []
for r in rows:
    if 'skip' in r: continue
    p0 = V.span_of(r)
    if p0 is None: continue
    nE = len(r['pos']); j = r.get('neg_j')
    z = np.load(os.path.join(lpd, r['id'] + '.npz')); lps = [z[k] for k in z.files]
    if len(lps) != len(r['piece_texts']): continue
    def add(kind, idxs, k):
        jobs.append({'H': r['piece_texts'], 'E': [fw[x] for x in idxs]}); meta.append((r, kind, idxs, lps, k, p0))
    add('pos', [p0 + k for k in range(nE)], None)
    if j is not None:
        q = draw(rnd, p0 + j)      # same draw order as p1b_port_eval.py
        if q is not None: add('neg', [q if k == j else p0 + k for k in range(nE)], j)
    # extra: swap an ayah-final word that ends a piece (A: the clip's last word; B: a mid-clip piece end)
    f = fr.get(r['id']); ends = set()
    if f:
        for s in f['spans']:
            if s: ends.add(s[1] - 1)
    for k in sorted(ends | {nE - 1}):
        if not ayend(p0 + k): continue
        q = draw(rnd2, p0 + k)
        if q is None: continue
        add('endA' if k == nE - 1 else 'endB', [q if kk == k else p0 + kk for kk in range(nE)], k)
tmp = tempfile.mkdtemp(); jf, of = os.path.join(tmp, 'j.json'), os.path.join(tmp, 'o.json')
json.dump(jobs, open(jf, 'w', encoding='utf8'), ensure_ascii=False)
subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'a3b_spans.js'), QK + '/web/app.js', jf, of], check=True)
spans = json.load(open(of, encoding='utf8'))
def units_for(idxs, a, b):
    us, own, prev = [], [], None
    for k in range(a, b):
        t, gid = V.unit_at(idxs[k]); key = (flat[idxs[k]][0], gid)
        if prev == key and k > a and idxs[k] == idxs[k - 1] + 1: own.append(own[-1]); continue
        us.append(t); own.append(len(us) - 1); prev = key
    return us, own


import struct, random as _r
forms = [V.lex.fold(bench.norm(t.replace('▁', ' ')).replace(' ', '')) for t in V.vocab] if hasattr(V, 'vocab') else None
out_dir = os.path.dirname(outp)
tag = os.path.basename(outp).replace('.txt', '')
bin_f = open(os.path.join(out_dir, tag + '.bin'), 'wb'); off = 0
lines = []; counts = {'finals': 0, 'base_call': 0, 'trail': 0, 'new_call': 0, 'extra_unit': 0, 'final_judged_reds': 0}
rs = _r.Random(3)
for (r, kind, idxs, lps, k0, p0), sp in zip(meta, spans):
    if kind != 'pos': continue
    n = len(idxs)
    for pi, s in enumerate(sp):
        if s is None: continue
        a, b = s['a'], s['b']; counts['finals'] += 1
        red = any(x == 0 for x in s['v'].values()); e = 1 if (b < n and ayend(p0 + b)) else 0
        counts['base_call'] += red; counts['trail'] += e; counts['new_call'] += (e and not red); counts['extra_unit'] += (e and red)
        us, own = units_for(idxs, a, b + e); ub, _ = units_for(idxs, a, b)
        if not (e or (red and rs.random() < 0.15)): continue      # affected pieces + a 15% sample of ordinary base-call pieces
        lp = np.ascontiguousarray(lps[pi].astype(np.float32)); T, W = lp.shape
        bin_f.write(lp.tobytes())
        lines.append('\t'.join([r['id'], str(pi), str(T), str(W), str(off), str(int(red)), str(e), '|'.join(ub), '|'.join(us)])); off += T * W * 4
bin_f.close()
open(outp, 'w', encoding='utf8').write('\n'.join(lines))
json.dump(counts, open(outp + '.counts.json', 'w'))
if forms: open(os.path.join(out_dir, 'forms.txt'), 'w', encoding='utf8').write(str(len(forms)) + '\n' + '\n'.join(forms) + '\n')
print(counts, len(lines))
