# JS twin (rlocal_spans_prefix.js, loads web/app.js read-only) == Python prefix_rule.py on raw word pairs. Also ns/call speed.
import sys, os, json, random, subprocess, tempfile
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); sys.path.insert(0, os.path.dirname(H))
import bench, prefix_rule
q = json.load(open('D:/Quran App/qtrain/eval/quran_words.json', encoding='utf8'))
W = sorted({w for x in q for w in x['w']}); rnd = random.Random(11); L = 'يتنا'; P = []
for _ in range(30000):
    a = rnd.choice(W); b = a; r = rnd.random()
    if r < .45 and len(a) > 1: b = rnd.choice(L) + a[1:]                 # first-letter swap (the thing under test)
    elif r < .56 and len(a) > 1: b = a[0] + rnd.choice(L) + a[1:]           # insert a letter after the first
    elif r < .62: b = rnd.choice(L) + a                                   # first letter added (يايها / ايها shape)
    elif r < .64 and len(a) > 2: b = a[1:]                                  # first letter dropped
    elif r < .7: b = rnd.choice('أإآ') + a[1:] if a[:1] == 'ا' else a
    elif r < .85: b = rnd.choice(W)
    else: i = rnd.randrange(len(a)); b = a[:i] + rnd.choice('ضدصسحهقك') + a[i + 1:]
    P.append((a, b))
tmp = tempfile.mkdtemp(); pf, of = tmp + '/p.json', tmp + '/o.json'; json.dump(P, open(pf, 'w', encoding='utf8'), ensure_ascii=False)
res = {}
for v in ('app', 'P', 'Pb', 'Pe', 'Pbe'):
    subprocess.run(['node', H + '/rlocal_spans_prefix.js', 'D:/Quran App/quran-karim/web/app.js', pf, of, v, 'parity'], check=True)
    js = json.load(open(of)); py = [prefix_rule.rsim(a, b, v) for a, b in P]
    mm = sum(x != y for x, y in zip(js, py))
    res[v] = {'mismatch': mm, 'n': len(P), 'verdict2': sum(x == 2 for x in js), 'verdict1': sum(x == 1 for x in js)}
    print(v, res[v], flush=True)
    if mm: print([ (P[i], js[i], py[i]) for i in range(len(P)) if js[i] != py[i]][:5])
    r = subprocess.run(['node', H + '/rlocal_spans_prefix.js', 'D:/Quran App/quran-karim/web/app.js', pf, of, v, 'speed'], capture_output=True, text=True); print(r.stdout.strip()); res[v]['speed'] = r.stdout.strip()
json.dump(res, open('D:/Quran App/quran-karim/plans/diag/a1e/parity.json', 'w'), indent=1)
