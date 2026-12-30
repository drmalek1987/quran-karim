"""both.py <part> <parts> <streams> <out.json> <old app.js> <new app.js>: right words, near words put in place, random words put in place; old and new judging on the same pieces."""
import sys, json, random, time, subprocess, os
H = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [H + '/../boundary558']
import bench558 as X; from bench558 import LEX, ctc
class J:
    def __init__(s, js, app): s.p = subprocess.Popen(['node', H + '/' + js, app], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    def io(s, o): s.p.stdin.write(json.dumps(o) + '\n'); s.p.stdin.flush(); return json.loads(s.p.stdout.readline())
    def run(s, o, P, memo):
        o = s.io(o)
        while 'ask' in o:
            q, us = o['ask']; k = (q, tuple(us))
            if k not in memo:
                G, st, mx = P[q]['G']; f = ctc.forced_words(G, st, mx, LEX, us, 3.0, 4.0); b = None; m = []
                for i in range(len(us)):
                    if f[i] is not None: m.append(-1); continue
                    if b is None: b = ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0)
                    m.append(round(max(0.0, float(b - ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0, no_skip=i))), 2))
                memo[k] = m
            o = s.io(memo[k])
        return o
part, parts, lim = map(int, sys.argv[1:4]); old, new, voc = J('both.js', sys.argv[5]), J('both.js', sys.argv[6]), J('near.js', X.QK + '/web/app.js')
S = X.streams(); random.Random(5).shuffle(S); out = []; t0 = time.time()
for s in S[part::parts][:lim]:
    try: P = X.run(X.audio(s))
    except subprocess.CalledProcessError: continue
    T = [x['new'] for x in P]; rnd = random.Random(s['id']); memo = {}; W = voc.run({'keys': s['keys'], 'T': []}, P, {})['W']; n = len(W); ix = list(range(2, n - 1, 5)); c = voc.io({'voc': [W[i] for i in ix], 'r': rnd.randrange(1000)})['near']
    row = {'id': s['id'], 'n': n}; sw = {'right': None, 'near': {i: v for i, v in zip(ix, c) if v}, 'rand': {i: rnd.choice(W) for i in ix}}
    for k, w in sw.items():
        job = {'keys': s['keys'], 'T': T}; job.update({'swap': w} if w else {}); a, b = old.run(job, P, memo), new.run(job, P, memo); row[k] = [a['V'], b['V'], b['no'], sorted(w) if w else None]
    out.append(row); json.dump(out, open(sys.argv[4], 'w'))
print(len(out), round(time.time() - t0), 's')
