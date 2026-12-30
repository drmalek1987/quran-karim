"""5.59 research: confusion matrix, precision (Wilson 95%) and coverage of naming rules. usage: types559.py <out dir> <judge*.pkl>..."""
import sys, os, json, pickle, collections, math
out = sys.argv[1]; R = [r for f in sys.argv[2:] for r in pickle.load(open(f, 'rb'))]
KINDS = ['omit-audio', 'omit-text', 'sub', 'letter-pair', 'letter-first', 'letter-inner', 'order-word', 'order-ayah', 'right']
COLS = ['omission', 'substitution', 'letter', 'order', 'just-wrong', 'unsure', 'shown right', 'unjudged']
NAMES = COLS[:4]
TRUTH = {'omission': ('omit',), 'substitution': ('sub',), 'letter': ('letter-pair', 'letter-first', 'letter-inner'), 'order': ('order-word',)}
def dist(a, b):
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1): p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1]
def name(x, thr=('full', 'abs', 1), gom=False, gsub=0, glet=False, order=True):
    v = x['v']
    if v is None: return 'unjudged'
    if v == 1: return 'shown right'
    if v == 2: return 'unsure'
    if 't' not in x: return 'just-wrong'
    if order and x['ord']: return 'order'
    if x['t'] == 'd': return 'omission' if not gom or (x['nb'] and x['spare'] == 0) else 'just-wrong'
    a, b = (x['hw'], x['eu']) if thr[0] == 'full' else (x['h'], x['e'])
    d = dist(a, b); close = d <= thr[2] if thr[1] == 'abs' else d / max(1, len(a), len(b)) <= thr[2]
    if x['sw'] or close: return 'letter' if not glet or x['nb'] else 'just-wrong'
    ok = gsub == 0 or (x['real'] and not x['frag'] and (gsub == 1 or x['nb']))
    return 'substitution' if ok else 'just-wrong'
RULES = {'plain': {}, 'gated': dict(gom=True, gsub=2, glet=True)}
def wilson(p, n, z=1.96):
    if not n: return None
    d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(100 * max(0, c - h), 1), round(100 * min(1, c + h), 1)]
SUB = {'all': lambda r: True, 'reciters 1.0x': lambda r: r['set'] == 'R' and r['t'] == 1.0, 'reciters 1.5x': lambda r: r['set'] == 'R' and r['t'] == 1.5,
       'Dayban 1.5x': lambda r: r['set'] == 'D' and r['t'] == 1.5, 'Dayban 2.0x': lambda r: r['set'] == 'D' and r['t'] == 2.0}
def collect(sel):
    """obs: true kind -> records; near: error variant kind -> right words within 2 of an injected error"""
    obs = collections.defaultdict(list); near = collections.defaultdict(list)
    VK = {'omit': 'omit-audio', 'ins': 'omit-text', 'sub': 'sub', 'letter': 'letter', 'pair': 'letter', 'order': 'order-word', 'ayah': 'order-ayah'}
    for r in R:
        if not sel(r): continue
        for x in r['rec']:
            if x['L']: obs[x['L']].append(x)
            elif r['variant'] == 'clean': obs['right'].append(x)
            elif x['near']: near[VK[r['variant']]].append(x)
    return obs, near
# assumed mix per 100 recited words: E wrong words, split as below; the other 100 - E are right
SHARE = {'omit': 0.40, 'sub': 0.25, 'letter-pair': 0.125, 'letter-first': 0.0625, 'letter-inner': 0.0625, 'order-word': 0.10}
def precision(obs, near, rule, N, om, E, frate=None):
    base = sum(name(x, **rule) == N for x in obs['right']) / max(1, len(obs['right'])); reds = sum(x['v'] == 0 for x in obs['right']) / max(1, len(obs['right']))
    fr = base if frate is None else frate / 100 * (base / reds if reds else 0)      # frate: assumed false reds per 100, named in the measured proportions
    tp = fp = fp_nofr = 0.0; W = []; W0 = []
    for k0, s in SHARE.items():
        k = om if k0 == 'omit' else k0; n = len(obs[k])
        if not n: continue
        w = E * s / n; got = sum(name(x, **rule) == N for x in obs[k]); good = k0 in TRUTH[N]
        if good: tp += w * got
        else: fp_nofr += w * got
        W += [w] * got; W0 += [w] * got
        nk = k if k in near else 'letter' if k.startswith('letter') else k
        if near[nk]:      # right words next to an error that turn red, above the base false-red rate
            per_err = len(near[nk]) / max(1, sum(len(obs[z]) for z in ((k,) if nk != 'letter' else TRUTH['letter'])))
            ex = max(0.0, sum(name(x, **rule) == N for x in near[nk]) / len(near[nk]) - base) * per_err
            fp += E * s * ex
    frw = (100 - E) / max(1, len(obs['right'])); nf = sum(name(x, **rule) == N for x in obs['right'])
    fp_all = fp + fp_nofr + (100 - E) * fr; W += [frw] * nf
    res = {}
    for key, f, w in (('errors_only', fp_nofr, W0), ('with_false_reds', fp_all, W)):
        if tp + f <= 0: res[key] = None; continue
        p = tp / (tp + f); neff = sum(w) ** 2 / sum(a * a for a in w) if w else 0
        res[key] = {'p': round(100 * p, 1), 'ci': wilson(p, neff), 'n_eff': round(neff)}
    cov_k = [k for k in ((om,) if N == 'omission' else TRUTH[N])]; got = sum(name(x, **rule) == N for k in cov_k for x in obs[k]); n = sum(len(obs[k]) for k in cov_k)
    res['coverage'] = {'p': round(100 * got / n, 1), 'ci': wilson(got / n, n), 'got': got, 'n': n} if n else None
    return res
J = {'mix': {'shares': SHARE, 'errors_per_100_words': [0.5, 2, 5]}, 'subsets': {}}
for sn, sel in SUB.items():
    obs, near = collect(sel); D = J['subsets'][sn] = {'cases': {k: len(obs[k]) for k in KINDS}, 'matrix': {}, 'precision': {}}
    for rn, rule in RULES.items():
        D['matrix'][rn] = {k: dict(collections.Counter(name(x, **rule) for x in obs[k])) for k in KINDS}
        D['precision'][rn] = {N: {'E=%s' % E: precision(obs, near, rule, N, 'omit-audio', E) for E in (0.5, 2, 5)} for N in NAMES}
        D['precision'][rn]['omission (text-inserted)'] = {'E=%s' % E: precision(obs, near, rule, 'omission', 'omit-text', E) for E in (0.5, 2, 5)}
    D['near_right_words'] = {k: {'n': len(v), 'red': sum(x['v'] == 0 for x in v)} for k, v in near.items()}
# threshold and gate sweeps (all data)
obs, near = collect(SUB['all']); J['sweep'] = {}
for metric in ('full', 'skel'):
    for mode, ts in (('abs', (0, 1, 2, 3)), ('rel', (0.25, 0.34, 0.5))):
        for t in ts:
            rule = dict(thr=(metric, mode, t)); J['sweep']['%s %s %s' % (metric, mode, t)] = {N: precision(obs, near, rule, N, 'omit-audio', 2) for N in ('letter', 'substitution')}
J['gates'] = {}
for label, rule, N in (('omission none', {}, 'omission'), ('omission nb+no spare', dict(gom=True), 'omission'), ('sub none', {}, 'substitution'), ('sub real+not fragment', dict(gsub=1), 'substitution'),
                       ('sub real+nofrag+nb', dict(gsub=2), 'substitution'), ('letter none', {}, 'letter'), ('letter nb', dict(glet=True), 'letter'), ('order none', {}, 'order'), ('order off', dict(order=False), 'omission'), ('letter swap-flag only', dict(thr=('full', 'abs', -1)), 'letter')):
    J['gates'][label] = precision(obs, near, rule, N, 'omit-audio', 2)
J['false_red_sensitivity'] = {rn: {N: {str(f): precision(obs, near, rule, N, 'omit-audio', 2, f) for f in (0.5, 1, 3)} for N in NAMES} for rn, rule in RULES.items()}
J['false_red_names'] = {rn: dict(collections.Counter(name(x, **rule) for x in obs['right'] if x['v'] == 0)) for rn, rule in RULES.items()}
# right words: unsure and red per 100 words, per reciter
per = collections.defaultdict(lambda: [0, 0, 0, 0])
for r in R:
    if r['variant'] != 'clean': continue
    for x in r['rec']:
        c = per[r['reciter']]; c[0] += 1; c[1] += x['v'] == 2; c[2] += x['v'] == 0; c[3] += x['v'] is None
def stat(i, sel=None):
    a = sorted(100 * c[i] / c[0] for c in per.values()); n = sum(c[0] for c in per.values())
    return {'min': round(a[0], 2), 'median': round((a[(len(a) - 1) // 2] + a[len(a) // 2]) / 2, 2), 'max': round(a[-1], 2), 'pooled': round(100 * sum(c[i] for c in per.values()) / n, 2)}
J['right_words'] = {'reciters': len(per), 'words': sum(c[0] for c in per.values()), 'unsure_per_100': stat(1), 'red_per_100': stat(2), 'unjudged_per_100': stat(3),
                    'per_reciter': {k: {'words': c[0], 'unsure': c[1], 'red': c[2], 'unjudged': c[3]} for k, c in sorted(per.items())}}
J['streams'] = len({r['id'] for r in R})
json.dump(J, open(os.path.join(out, 'types.json'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
# ---- markdown
M = ['# 5.59 research: can the app name the kind of error? (generated by types559.py)', '']
def fp(v): return '-' if not v else '%.1f [%.1f-%.1f]' % (v['p'], v['ci'][0], v['ci'][1])
def matrix(sn, rn):
    m = J['subsets'][sn]['matrix'][rn]
    M.extend(['', '### %s, %s rules (%% of row)' % (sn, rn), '| true kind | n | ' + ' | '.join(COLS) + ' |', '|---' * (len(COLS) + 2) + '|'])
    for k in KINDS:
        n = J['subsets'][sn]['cases'][k]
        if n: M.append('| %s | %d | ' % (k, n) + ' | '.join('%.1f' % (100 * m[k].get(c, 0) / n) for c in COLS) + ' |')
def prec(sn, rn, E):
    M.extend(['', '### %s, %s, %s errors per 100 words' % (sn, rn, E), '| named | precision, errors only | precision, with false + collateral reds | n_eff | coverage (right name / all errors of that kind) |', '|---|---|---|---|---|'])
    for N, v in J['subsets'][sn]['precision'][rn].items():
        d = v['E=%s' % E]; w = d['with_false_reds']
        M.append('| %s | %s | %s | %s | %s |' % (N, fp(d['errors_only']), fp(w), w['n_eff'] if w else 0, fp(d['coverage'])))
RW = J['right_words']
M += ['Streams %d, reciters %d, right words %d (clean audio, shipped app.js rLocal + ctcJudge, soft=false).' % (J['streams'], RW['reciters'], RW['words']),
      'Mix assumption: E wrong words per 100 recited; of them omission 40%, substitution 25%, letter 25% (half pair-swap, a quarter first-letter, a quarter inner-letter), neighbouring-word order 10%. Ayah exchange is not in the mix. Cases are words. Intervals: Wilson 95% (Kish n_eff for mixes); they treat words as independent, so they are too narrow.',
      'Only real-audio omissions use cut audio; the other kinds change the EXPECTED text against correct audio.', '',
      '## Right words per 100 (final verdicts)', '| | pooled | min | median | max (per reciter) |', '|---|---|---|---|---|']
for k in ('unsure_per_100', 'red_per_100', 'unjudged_per_100'): M.append('| %s | %s | %s | %s | %s |' % (k, RW[k]['pooled'], RW[k]['min'], RW[k]['median'], RW[k]['max']))
M += ['', '## Confusion matrices']
for sn in SUB:
    for rn in RULES:
        if rn == 'gated' and sn != 'all': continue
        matrix(sn, rn)
M += ['', '## Precision and coverage', 'Omission rows use real-audio cuts unless marked text-inserted. plain = d->omission, s+sw or full-spelling edit distance<=1 ->letter, else substitution, adjacent cross-match->order. gated = omission only if both neighbours right and no spare heard word; substitution only if heard word is a real Quran word, not a neighbour fragment, both neighbours right; letter only if both neighbours right.']
for sn in SUB:
    for rn in RULES: prec(sn, rn, 2)
for E in (0.5, 5): prec('all', 'gated', E)
M += ['', '## Edit-distance threshold sweep (all data, E=2, full = simple spelling, skel = app skeleton)', '| threshold | letter precision | letter coverage | substitution precision | substitution coverage |', '|---|---|---|---|---|']
for k, v in J['sweep'].items(): M.append('| %s | %s | %s | %s | %s |' % (k, fp(v['letter']['with_false_reds']), fp(v['letter']['coverage']), fp(v['substitution']['with_false_reds']), fp(v['substitution']['coverage'])))
M += ['', '## Gates (all data, E=2)', '| gate (name measured) | precision errors only | with false reds | coverage |', '|---|---|---|---|']
for k, v in J['gates'].items(): M.append('| %s | %s | %s | %s |' % (k, fp(v['errors_only']), fp(v['with_false_reds']), fp(v['coverage'])))
M += ['', '## Sensitivity: more false reds than on these clean recordings (all data, E=2)', 'Measured false reds by name: %s. Assumes the same proportions at higher rates (few cases, rough).' % J['false_red_names'], '| rules, name | 0.5 false reds per 100 | 1 | 3 |', '|---|---|---|---|']
for rn, d in J['false_red_sensitivity'].items():
    for N, v in d.items(): M.append('| %s, %s | ' % (rn, N) + ' | '.join(fp(v[f]['with_false_reds']) for f in ('0.5', '1', '3')) + ' |')
open(os.path.join(out, 'types.md'), 'w', encoding='utf8').write('\n'.join(M) + '\n')
print('ok', J['subsets']['all']['cases'])
