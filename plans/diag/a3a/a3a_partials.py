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
subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../a3b/a3b_spans.js'), QK + '/web/app.js', jf, of], check=True)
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
SR_FRAME = 0.08
def partial_times(T):      # a partial every 0.5 s of new speech, first once > 0.5 s voiced (+0.3 s preroll); finals excluded
    out, t = [], 0.8
    while int(round(t / SR_FRAME)) < T - 1: out.append(int(round(t / SR_FRAME))); t += 0.5
    return out
vocab = V.vocab
import re
def greedy_prefixes(lp, cuts):
    am = lp.argmax(-1); res = []
    for c in cuts:
        out, prev = [], -1
        for t in am[:c]:
            if t != prev and t < len(vocab): out.append(vocab[t])
            prev = t
        res.append(re.sub(r'\s+', ' ', ''.join(out).replace('▁', ' ')).strip())
    return res
pcache = {}
def ptexts(lps, pi):
    key = (id(lps), pi)
    if key not in pcache:
        lp = lps[pi]; cuts = partial_times(len(lp)); pcache[key] = (cuts, greedy_prefixes(lp, cuts))
    return pcache[key]
# partial jobs
pjobs = []
for (r, kind, idxs, lps, k0, p0), sp in zip(meta, spans):
    P = []; ptr = 0
    for pi, s in enumerate(sp):
        cuts, txt = ptexts(lps, pi)
        P += [[t, ptr] for t in txt]
        if s is not None: ptr = s['b']
    pjobs.append({'E': [fw[x] for x in idxs], 'P': P})
jf2, of2 = os.path.join(tmp, 'pj.json'), os.path.join(tmp, 'po.json')
json.dump(pjobs, open(jf2, 'w', encoding='utf8'), ensure_ascii=False)
subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'a3a_partial.js'), QK + '/web/app.js', jf2, of2], check=True)
pres = json.load(open(of2, encoding='utf8'))
def piece_v(idxs, lps, sp, p0):
    """per piece: {k: state} after final ctc_up + S6 (no B), as today"""
    n = len(idxs); outv = []
    for pi, s in enumerate(sp):
        if s is None: outv.append(None); continue
        v = {int(k): x for k, x in s['v'].items()}; a, b = s['a'], s['b']
        us, own = units_for(idxs, a, b)
        key = (id(lps), pi)
        if key not in cache: cache[key] = lex.group(lps[pi].astype(np.float32))
        Gm, stay, mx = cache[key]
        fr = ctc.forced_words(Gm, stay, mx, lex, us, 3.0, 4.0); best = None
        for k in range(a, b):
            ok = 1 if fr[own[k - a]] is not None else 0
            sw = str(k) in (s.get('sw') or {})
            v[k] = (v.get(k, 0) if sw else max(v.get(k, 0), ok))
            if v[k] == 0 and not sw:
                if best is None: best = ctc.best_score(Gm, stay, mx, lex, us, 3.0, 4.0)
                if best - ctc.best_score(Gm, stay, mx, lex, us, 3.0, 4.0, no_skip=own[k - a]) < UNS: v[k] = 2
        outv.append({k: x for k, x in v.items() if x is not None})
    return outv
VAR = ('A', 'N1', 'N2')
res = collections.defaultdict(list)
for (r, kind, idxs, lps, k0, p0), sp, pr in zip(meta, spans, pres):
    n = len(idxs); pv = piece_v(idxs, lps, sp, p0)
    # partials per piece -> held sets per variant, with counts of partials a word was green in
    held = [{x: {} for x in VAR} for _ in sp]; cntp = [collections.Counter() for _ in sp]; j = 0
    for pi, s in enumerate(sp):
        cuts, txt = ptexts(lps, pi); prevg = set()
        for _ in txt:
            q = pr[j]; j += 1
            g = set(); 
            if q:
                g = {int(k) for k, x in q['v'].items() if x == 1 and int(k) != q['b'] - 1}
                late = {k for k in g if k <= q['b'] - 3}
            else: late = set()
            for k in g: cntp[pi][k] += 1
            for k in g: held[pi]['A'][k] = 1
            for k in g & prevg: held[pi]['N1'][k] = 1
            for k in late: held[pi]['N2'][k] = 1
            prevg = g
    def run(var):
        committed = {}; disp = {}; src = {}
        for pi, v in enumerate(pv):
            if v is None: continue
            d = dict(committed); d.update(v)                  # the final writes its verdicts
            if var:                                           # keepGreen: held words and committed greens stay green
                for k in held[pi][var]:
                    if d.get(k) != 1: d[k] = 1; src[k] = ('held', pi)
                for k, x in committed.items():
                    if x == 1 and d.get(k) != 1: d[k] = 1; src.setdefault(k, ('committed', pi))
            committed = d
        # held words of a piece with no final span (v None) are also forced (recite.held applies on the final whatever its placement)
        for pi, v in enumerate(pv):
            if v is None and var:
                for k in held[pi][var]: committed[k] = 1
        return [committed.get(k, 0) for k in range(n)], src
    s0, _ = run(None); d = {'id': r['id'], 'set': r['set'], 'kind': kind, 's0': s0}
    for var in VAR:
        sv, src = run(var); d['s_' + var] = sv; d['src_' + var] = {str(k): v[0] for k, v in src.items()}
    d['cnt'] = [{str(k): c for k, c in cp.items()} for cp in cntp]; d['k'] = k0; d['nparts'] = sum(len(ptexts(lps, pi)[0]) for pi in range(len(sp)))
    # for lost words: was the word green in a final of another piece / in how many partials
    if k0 is not None and s0[k0] == 0:
        d['np'] = max([cp.get(k0, 0) for cp in cntp] + [0])
        d['green_elsewhere'] = int(any(v is not None and v.get(k0) == 1 for v in pv))
    res[kind].append(d)
def grp(sn):
    if sn == 'donors': return 'donors'
    if sn in ('ho_reciters', 'ho_retasy') or sn.startswith('test_'): return 'clean'
    if sn.startswith('ho_noisy'): return 'noisy'
    return sn
def neg_table(L):
    o = {}
    for g in sorted({grp(x['set']) for x in L}) + ['ALL']:
        X = [x for x in L if g in (grp(x['set']), 'ALL')]; c0 = [x for x in X if x['s0'][x['k']] == 0]
        e = {'negatives': len(X), 'caught_today': len(c0)}
        for var in VAR:
            lost = [x for x in c0 if x['s_' + var][x['k']] == 1]
            e[var] = {'lost': len(lost), 'lost_pct_of_caught': round(100 * len(lost) / max(1, len(c0)), 2), 'lost_by_1_partial': sum(1 for x in lost if x.get('np', 0) == 1),
                      'lost_by_ge2_partials': sum(1 for x in lost if x.get('np', 0) >= 2), 'lost_also_green_in_other_final': sum(1 for x in lost if x.get('green_elsewhere')),
                      'lost_via_committed_green_only': sum(1 for x in lost if x['src_' + var].get(str(x['k'])) == 'committed')}
        o[g] = e
    return o
def pos_table(L):
    o = {}
    for g in sorted({grp(x['set']) for x in L}) + ['ALL']:
        X = [x for x in L if g in (grp(x['set']), 'ALL')]
        e = {'clips': len(X), 'words': sum(len(x['s0']) for x in X), 'red_today': sum(w == 0 for x in X for w in x['s0'])}
        for var in VAR:
            e[var] = {'red_after': sum(w == 0 for x in X for w in x['s_' + var]), 'red_to_green': sum(a == 0 and b == 1 for x in X for a, b in zip(x['s0'], x['s_' + var])),
                      'unsure_to_green': sum(a == 2 and b == 1 for x in X for a, b in zip(x['s0'], x['s_' + var])),
                      'green_to_red_or_unsure': sum(a == 1 and b != 1 for x in X for a, b in zip(x['s0'], x['s_' + var]))}
        o[g] = e
    return o
P = res['pos']; w = [x for x in P if x['set'] == 'ho_retasy_wrong']
out = {'method': 'partials: argmax-greedy of the cached logprobs truncated to frames [0,t) (0.08 s/frame), t = 0.8 + 0.5j s per piece, no freeze (approximation: encoder context is the full piece, so partial text is slightly better than the phone\'s truncated-audio decode); each partial through app rLocal with p0 = previous final span end; held = rLocal v==1 except r.b-1; N1 = green in >=2 consecutive partials; N2 = k <= r.b-3; final = ctc_up + S6 as today; keepGreen also keeps committed greens across pieces.',
       'positives': pos_table(P), 'neg_random_swap': neg_table(res['neg']), 'neg_clip_final_ayah_final': neg_table(res['endA']), 'neg_piece_end_ayah_final': neg_table(res['endB']),
       'real_mistakes_ho_retasy_wrong': {'clips': len(w), 'red_words_today': sum(x['s0'].count(0) for x in w), 'clips_flagged_today': sum(0 in x['s0'] for x in w),
          **{var: {'red_words': sum(x['s_' + var].count(0) for x in w), 'clips_flagged': sum(0 in x['s_' + var] for x in w)} for var in VAR}},
       'held_words_total': {v: sum(len(c) for x in P for c in x['cnt']) for v in ['A']}, 'held_word_instances_A': sum(sum(c.values()) for x in P for c in x['cnt']), 'held_words_wrong_in_final_today': sum(1 for x in P for c in x['cnt'] for k in c if x['s0'][int(k)] != 1), 'avg_partials_per_clip': round(float(np.mean([x['nparts'] for x in P])), 1)}
json.dump(out, open(outp, 'w', encoding='utf8'), ensure_ascii=False, indent=1); print('done')
