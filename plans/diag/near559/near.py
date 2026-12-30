"""near.py <part> <parts> <streams> <out.json>: margins of the near words, for right words and for a near word of the Quran put in place of the expected one."""
import sys, json, random, time, subprocess, os
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)) + '/../boundary558']
import bench558 as X; from bench558 import LEX, ctc
p = subprocess.Popen(['node', os.path.dirname(os.path.abspath(__file__)) + '/near.js', X.QK + '/web/app.js'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
def io(o): p.stdin.write(json.dumps(o) + '\n'); p.stdin.flush(); return json.loads(p.stdout.readline())
def run(o, P):
    o = io(o)
    while 'ask' in o:
        q, us = o['ask']; G, st, mx = P[q]['G']; f = ctc.forced_words(G, st, mx, LEX, us, 3.0, 4.0); b = None; m = []
        for i in range(len(us)):
            if f[i] is not None: m.append(-1); continue
            if b is None: b = ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0)
            m.append(round(max(0.0, float(b - ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0, no_skip=i))), 2))
        o = io(m)
    return o
part, parts, lim = map(int, sys.argv[1:4]); S = X.streams(); random.Random(5).shuffle(S); out = []; t0 = time.time()
for s in S[part::parts][:lim]:
    try: P = X.run(X.audio(s))
    except subprocess.CalledProcessError: continue
    T = [x['new'] for x in P]; g = run({'keys': s['keys'], 'T': T}, P); rnd = random.Random(s['id']); W = g['W']; n = len(W); ix = [i for i in range(2, n - 1, 5)]; c = io({'voc': [W[i] for i in ix], 'r': rnd.randrange(1000)})['near']
    sw = {i: v for i, v in zip(ix, c) if v}; b = run({'keys': s['keys'], 'T': T, 'swap': sw}, P); out.append({'id': s['id'], 'n': n, 'right': g['R'], 'swap': [r for r in b['R'] if r[0] in sw], 'nsw': len(sw), 'said': {i: W[i] for i in sw}}); json.dump(out, open(sys.argv[4], 'w', encoding='utf8'), ensure_ascii=False)
print(len(out), round(time.time() - t0), 's')
