# 5.55 A1-e step 2: the EDITED web/app.js (rSim 3 = prefix swap) == Python twin prefix_rule.py (P-e) on raw word pairs. Exit 1 on any mismatch.
import sys, os, json, random, subprocess, tempfile
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); sys.path.insert(0, os.path.dirname(H))
import bench, prefix_rule
APP = sys.argv[1] if len(sys.argv) > 1 else 'D:/Quran App/quran-karim/web/app.js'
q = json.load(open('D:/Quran App/qtrain/eval/quran_words.json', encoding='utf8'))
W = sorted({w for x in q for w in x['w']}); rnd = random.Random(11); L = 'يتنا'; P = []
for _ in range(30000):
    a = rnd.choice(W); b = a; r = rnd.random()
    if r < .45 and len(a) > 1: b = rnd.choice(L) + a[1:]
    elif r < .56 and len(a) > 1: b = a[0] + rnd.choice(L) + a[1:]
    elif r < .62: b = rnd.choice(L) + a
    elif r < .64 and len(a) > 2: b = a[1:]
    elif r < .7: b = rnd.choice('أإآ') + a[1:] if a[:1] == 'ا' else a
    elif r < .85: b = rnd.choice(W)
    else: i = rnd.randrange(len(a)); b = a[:i] + rnd.choice('ضدصسحهقك') + a[i + 1:]
    P.append((a, b))
tmp = tempfile.mkdtemp(); pf, of = tmp + '/p.json', tmp + '/o.json'; json.dump(P, open(pf, 'w', encoding='utf8'), ensure_ascii=False)
subprocess.run(['node', H + '/rlocal_spans_a1e.js', APP, pf, of, 'parity'], check=True); js = json.load(open(of))
py = []
for a, b in P:
    v = prefix_rule.rsim(a, b, 'app')
    if v == 1 and prefix_rule.fires(a, b, 0, True): v = 3
    py.append(v)
mm = [(P[i], js[i], py[i]) for i in range(len(P)) if js[i] != py[i]]
import collections
print('mismatch', len(mm), 'n', len(P), 'verdicts', dict(collections.Counter(js)), mm[:5])
json.dump({'mismatch': len(mm), 'n': len(P), 'verdicts': dict(collections.Counter(js))}, open('D:/Quran App/quran-karim/plans/diag/a1e/parity2.json', 'w'))
sys.exit(1 if mm else 0)
