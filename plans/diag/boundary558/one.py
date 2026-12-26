"""5.58 1-b: the one caught swap that rule C loses, and how long the extra question to the earlier piece takes."""
import sys, time, random, numpy as np, bench558 as X, full558 as F
s = [s for s in X.streams() if s['id'] == 'Muhammad_Jib-1.0-10'][0]; y = X.audio(s); P = X.run(y); H = {k: [p[k] for p in P] for k in ('old', 'new')}
J = X.place([{'keys': s['keys'], 'H': H}])[0]; rnd = random.Random(s['id']); C = X.cuts(P, J, rnd); SW = F.swaps(C, J, rnd); i = 72
print('word', J['W'][i], '| swapped to', SW['rand'][i], '| around', J['W'][i - 8:i + 5]); JR = X.place([{'keys': s['keys'], 'H': H, 'swap': SW['rand']}])[0]
for n, (p, a, b) in enumerate(zip(P, J['R']['old'], JR['R']['old'])):
    if b and b['a'] - 8 <= i <= b['b'] + 3: print(n, 'true', a and (a['a'], a['b']), 'swapped', (b['a'], b['b']), b['v'].get(str(i)), p['old'])
t = []
for n in range(1, len(P)):
    r = J['R']['old'][n]
    if r: q = time.perf_counter(); X.margins(P[n - 1], J, max(0, r['a'] - 6), r['a'] + 1, [r['a']]); t.append(1000 * (time.perf_counter() - q))
print('extra question, python on this PC: median %.0f ms, worst %.0f ms' % (np.median(t), max(t)))
