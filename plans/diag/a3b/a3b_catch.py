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
cache = {}
res = collections.defaultdict(list)
for (r, kind, idxs, lps, k0, p0), sp in zip(meta, spans):
    n = len(idxs); Vd = {}; wp = [None] * n; ops = [None] * n; pend = [None] * n
    for pi, s in enumerate(sp):
        if s is None: continue
        v = {int(k): x for k, x in s['v'].items()}
        a, b = s['a'], s['b']
        us, own = units_for(idxs, a, b)
        key = (id(lps), pi)
        if key not in cache: cache[key] = lex.group(lps[pi].astype(np.float32))
        Gm, stay, mx = cache[key]
        frw = ctc.forced_words(Gm, stay, mx, lex, us, 3.0, 4.0)
        for k in range(a, b):
            ok = 1 if frw[own[k - a]] is not None else 0
            v[k] = (v.get(k, 0) if str(k) in (s.get('sw') or {}) else max(v.get(k, 0), ok))
            wp[k] = pi; ops[k] = s['op'].get(str(k)); pend[k] = (k == b - 1)
        Vd.update({k: x for k, x in v.items() if x is not None})
    fin = [1 if Vd.get(k) == 1 else 0 for k in range(n)]
    def dele(k): return fin[k] == 0 and (ops[k] == 'd' or wp[k] is None)     # no heard token aligned: rLocal deletion or outside every placed span
    def pe_strict(k): return (k == n - 1) if wp[k] is None else bool(pend[k])
    def pe_broad(k): return pe_strict(k) or (wp[k] is None and k + 1 < n and wp[k + 1] is not None)   # + last word of a gap before the next piece
    def neutral(k, strict=False): return dele(k) and (pe_strict(k) if strict else pe_broad(k)) and ayend(p0 + k)
    d = {'id': r['id'], 'set': r['set'], 'kind': kind, 'fin': fin}
    if kind == 'pos': d['red'] = [k for k in range(n) if fin[k] == 0]; d['neu'] = [k for k in d['red'] if neutral(k)]; d['neu_strict'] = [k for k in d['red'] if neutral(k, True)]
    else:
        k = k0; d.update(k=k, caught=int(fin[k] == 0), del_=int(dele(k)), pend=int(pe_broad(k)), ayend=int(ayend(p0 + k)), neutral=int(neutral(k)), neutral_strict=int(neutral(k, True)))
    res[kind].append(d)
def agg(L):
    o = collections.OrderedDict()
    for s in sorted({x['set'] for x in L}) + ['ALL']:
        X = [x for x in L if s in (x['set'], 'ALL')]
        c = sum(x['caught'] for x in X); u = sum(x['neutral'] for x in X); us = sum(x['neutral_strict'] for x in X)
        o[s] = {'negatives': len(X), 'caught_today': c, 'deletion_type': sum(x['del_'] for x in X), 'neutral_under_A3b': u, 'neutral_strict_clipend_only': us, 'caught_after': c - u,
                'drop_n': u, 'drop_pct_of_caught': round(100 * u / c, 2) if c else 0.0, 'caught_pct_today': round(100 * c / len(X), 2), 'caught_pct_after': round(100 * (c - u) / len(X), 2)}
    return o
out = {k: agg(res[k]) for k in ('neg', 'endA', 'endB') if res[k]}
w = [x for x in res['pos'] if x['set'] == 'ho_retasy_wrong']
out['ho_retasy_wrong_real'] = {'clips': len(w), 'red_words_today': sum(len(x['red']) for x in w), 'red_words_neutral': sum(len(x['neu']) for x in w), 'red_words_neutral_strict': sum(len(x['neu_strict']) for x in w),
    'clips_with_red_today': sum(1 for x in w if x['red']), 'clips_with_red_after': sum(1 for x in w if len(x['red']) > len(x['neu'])), 'clips_with_red_after_strict': sum(1 for x in w if len(x['red']) > len(x['neu_strict']))}
allp = res['pos']; out['positives_check'] = {'final_red_words': sum(len(x['red']) for x in allp), 'neutral_under_A3b': sum(len(x['neu']) for x in allp), 'neutral_strict': sum(len(x['neu_strict']) for x in allp)}
json.dump(out, open(outp, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
json.dump({k: v for k, v in res.items() if k != 'pos'}, open(outp.replace('.json', '_detail.json'), 'w', encoding='utf8'), ensure_ascii=False)
print(json.dumps(out, ensure_ascii=False, indent=1))
