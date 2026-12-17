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

UNS = 1.0
cache = {}
def judge(idxs, lps, sp, p0, B):
    """per-word state (1 right, 2 unsure, 0 red, None unjudged) with the app's ctc_up + S6; B adds the trailing unplaced ayah-final word"""
    n = len(idxs); Vd = {}; extra = {'pieces': 0, 'units': 0, 'extra_units': 0, 'extra_letters': 0}; tr = {}
    for pi, s in enumerate(sp):
        if s is None: continue
        v = {int(k): x for k, x in s['v'].items()}; a, b = s['a'], s['b']
        e = 1 if (B and b < n and ayend(p0 + b)) else 0
        us, own = units_for(idxs, a, b + e)
        key = (id(lps), pi)
        if key not in cache: cache[key] = lex.group(lps[pi].astype(np.float32))
        Gm, stay, mx = cache[key]
        fr = ctc.forced_words(Gm, stay, mx, lex, us, 3.0, 4.0)
        best = None
        def margin(k):
            nonlocal best
            if best is None: best = ctc.best_score(Gm, stay, mx, lex, us, 3.0, 4.0)
            return best - ctc.best_score(Gm, stay, mx, lex, us, 3.0, 4.0, no_skip=own[k - a])
        extra['pieces'] += 1; extra['units'] += len(us) - (1 if e and own[b - a] == len(us) - 1 and (b - a == 0 or own[b - a] != own[b - a - 1]) else 0)
        for k in range(a, b):
            ok = 1 if fr[own[k - a]] is not None else 0
            v[k] = (v.get(k, 0) if str(k) in (s.get('sw') or {}) else max(v.get(k, 0), ok))
            if v[k] == 0 and str(k) not in (s.get('sw') or {}) and margin(k) < UNS: v[k] = 2
        if e:
            k = b; extra['extra_letters'] += len(us[own[b - a]]); new = (own[b - a] == len(us) - 1 and (b - a == 0 or own[b - a] != own[b - a - 1]))
            extra['extra_units'] += 1 if new else 0
            ok = 1 if fr[own[b - a]] is not None else 0
            tr[k] = 1 if ok else (2 if margin(k) < UNS else 0)
        Vd.update({k: x for k, x in v.items() if x is not None})
    return Vd, tr, extra
res = collections.defaultdict(list)
for (r, kind, idxs, lps, k0, p0), sp in zip(meta, spans):
    n = len(idxs)
    V0, _, x0 = judge(idxs, lps, sp, p0, False)
    V1, tr, x1 = judge(idxs, lps, sp, p0, True)
    placed = set()
    for s in sp:
        if s:
            placed |= set(range(s['a'], s['b']))
    def st(Vd, k): return Vd.get(k, 0) if Vd.get(k) is not None else 0
    s0 = [st(V0, k) for k in range(n)]
    s1 = [st(V1, k) for k in range(n)]
    for k, t in tr.items():       # trailing verdict only where no later piece placed the word
        if k not in placed: s1[k] = t
    d = {'id': r['id'], 'set': r['set'], 'kind': kind, 's0': s0, 's1': s1, 'x': x1}
    if kind != 'pos': d['k'] = k0
    res[kind].append(d)
def grp(sname):
    if sname == 'donors': return 'donors'
    if sname in ('ho_reciters', 'ho_retasy') or sname.startswith('test_'): return 'clean'
    if sname.startswith('ho_noisy'): return 'noisy'
    return sname
def agg_pos(L):
    o = {}
    for g in sorted({grp(x['set']) for x in L}) + ['ALL']:
        X = [x for x in L if g in (grp(x['set']), 'ALL')]
        red0 = sum(w == 0 for x in X for w in x['s0']); red1 = sum(w == 0 for x in X for w in x['s1'])
        t1 = sum(a == 0 and b == 1 for x in X for a, b in zip(x['s0'], x['s1'])); t2 = sum(a == 0 and b == 2 for x in X for a, b in zip(x['s0'], x['s1']))
        o[g] = {'clips': len(X), 'words': sum(len(x['s0']) for x in X), 'red_today': red0, 'red_B': red1, 'to_right': t1, 'to_unsure': t2,
                'extra_units': sum(x['x']['extra_units'] for x in X), 'pieces': sum(x['x']['pieces'] for x in X), 'units': sum(x['x']['units'] for x in X), 'extra_letters': sum(x['x']['extra_letters'] for x in X)}
    return o
def agg_neg(L):
    o = {}
    for s in sorted({x['set'] for x in L}) + ['ALL']:
        X = [x for x in L if s in (x['set'], 'ALL')]
        c0 = sum(x['s0'][x['k']] == 0 for x in X); c1 = sum(x['s1'][x['k']] == 0 for x in X)
        o[s] = {'negatives': len(X), 'caught_today': c0, 'caught_B': c1, 'drop': c0 - c1, 'drop_pct_of_caught': round(100 * (c0 - c1) / c0, 2) if c0 else 0.0,
                'lost_to_right': sum(x['s0'][x['k']] == 0 and x['s1'][x['k']] == 1 for x in X), 'lost_to_unsure': sum(x['s0'][x['k']] == 0 and x['s1'][x['k']] == 2 for x in X),
                'caught_pct_today': round(100 * c0 / len(X), 2), 'caught_pct_B': round(100 * c1 / len(X), 2)}
    return o
P = res['pos']; w = [x for x in P if x['set'] == 'ho_retasy_wrong']
out = {'positives': agg_pos(P), 'neg_random_swap': agg_neg(res['neg']), 'neg_clip_final_ayah_final': agg_neg(res['endA']), 'neg_piece_end_ayah_final': agg_neg(res['endB']),
       'ho_retasy_wrong_real': {'clips': len(w), 'clips_flagged_today': sum(0 in x['s0'] for x in w), 'clips_flagged_B': sum(0 in x['s1'] for x in w),
                                'red_words_today': sum(x['s0'].count(0) for x in w), 'red_words_B': sum(x['s1'].count(0) for x in w)}}
json.dump(out, open(outp, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('done')
