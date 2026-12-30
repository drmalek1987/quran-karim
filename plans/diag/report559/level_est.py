"""Which number computed from the 100 ms block levels alone separates bad sound from good? Uses the accuracy already measured by level559.py
(same clips, same mixing) and tries estimators with no decoding. usage: level_est.py lv0.json lv1.json"""
import sys, re, json, collections as C, numpy as np
src = open(__file__.replace('level_est', 'level559'), encoding='utf8').read()
rows = [json.load(open(f)) for f in sys.argv[1:]]; ALL = []
for pi, R in enumerate(rows):
    sys.argv = ['x', '', '40', '%d/%d' % (pi, len(rows))]
    pre = src.split('rows = []')[0].replace("M = B.Model", "M = None #"); ns = {'__file__': __file__}; exec(pre, ns)
    B, sf, noise, rms, SR = ns['B'], ns['sf'], ns['noise'], ns['rms'], ns['SR']; ok = {(r['id'], r['c'], r['g'], r['snr']): r for r in R}
    for k, c in enumerate(ns['clips']):
        y0, sr = sf.read(c['wav'], dtype='float32'); y0 = y0.mean(1) if y0.ndim > 1 else y0
        y0 = np.concatenate([np.zeros(SR, np.float32), y0, np.zeros(SR // 2, np.float32)]); r = rms(y0[SR:-SR // 2])
        for name, g, nk, snr in ns['COND']:
            if (c['id'], name, g, snr) not in ok: continue
            y = y0 * (10 ** (g / 20) / r)
            if nk: z = noise(nk, len(y), k); y = y + z * (10 ** (g / 20) / rms(z)) * 10 ** (-snr / 20)
            q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768; n = len(q) // 1600; e = 20 * np.log10(np.sqrt((q[:n * 1600].reshape(n, 1600) ** 2).mean(1)) + 1e-6)
            m = e[10:-5]                                                   # the recitation itself, without the added second of room
            q3 = np.convolve(10 ** (m / 10), np.ones(3) / 3, 'valid'); ALL.append((ok[(c['id'], name, g, snr)], dict(q3=10 * np.log10(q3.min()), sec=len(m) / 10, p10=np.percentile(m, 10), p20=np.percentile(m, 20), lead=np.median(e[:10]), p80=np.percentile(m, 80), p90=np.percentile(m, 90))))
acc = lambda v: round(100 * sum(r['ok'] for r, _ in v) / max(1, sum(r['n'] for r, _ in v)), 1)
print('EST median per condition'); g = C.defaultdict(list)
for x in ALL: g[(x[0]['c'], x[0]['g'], x[0]['snr'])].append(x)
for k, v in g.items(): print(k, acc(v), {n: round(float(np.median([e[n] for _, e in v])), 1) for n in v[0][1]})
D = {'p80-p10': lambda e: e['p80'] - e['p10'], 'p80-p20': lambda e: e['p80'] - e['p20'], 'p90-p10': lambda e: e['p90'] - e['p10'], 'p80-q3': lambda e: e['p80'] - e['q3'], 'p80-lead': lambda e: e['p80'] - e['lead']}
loud = [x for x in ALL if x[0]['g'] >= -45]; good = [x for x in loud if x[0]['c'] == 'clean']; isbad = lambda x: x[0]['ok'] < .8 * x[0]['n']
for n, f in D.items():
    print(n); print('  thr: clean flagged % | bad clips caught % | words ok % under the limit | above it')
    for t in (3, 6, 8, 10, 12, 14, 16, 18, 20, 25): lo = [x for x in loud if f(x[1]) < t]; bad = [x for x in loud if isbad(x)]; print('  %2d: %5.1f | %5.1f | %5.1f | %5.1f' % (t, 100 * sum(f(x[1]) < t for x in good) / len(good), 100 * sum(f(x[1]) < t for x in bad) / len(bad), acc(lo), acc([x for x in loud if f(x[1]) >= t])))
print('limit p80-q3 < t on clips of 8 s or more: clean flagged, then per condition: flagged % (words ok %)')
for t in (6, 8, 10, 12, 14):
    L8 = [x for x in loud if x[1]['sec'] >= 8]; G8 = C.defaultdict(list)
    for x in L8: G8[(x[0]['c'], x[0]['snr'])].append(x)
    print(t, {k: '%d%% of %d (%.0f)' % (100 * sum(D['p80-q3'](x[1]) < t for x in v) / len(v), len(v), acc(v)) for k, v in G8.items()})
print('low voice: p80 limit'); cl = [x for x in ALL if x[0]['c'] == 'clean']
for t in range(-60, -38, 2): lo = [x for x in cl if x[1]['p80'] < t]; print('  %d: flagged at -45: %d/160 | words ok under %.1f, above %.1f' % (t, sum(x[0]['g'] == -45 and x[1]['p80'] < t for x in cl), acc(lo), acc([x for x in cl if x[1]['p80'] >= t])))
