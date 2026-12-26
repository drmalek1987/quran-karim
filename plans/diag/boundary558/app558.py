"""5.58 1-c: the APP's own ctcJudge (appjudge.js runs web/app.js) on real pieces: right words, words cut out of the audio, and the second of two equal words cut out.
usage: app558.py <part> <parts> <streams>"""
import sys, json, subprocess, random, collections, time
import numpy as np, bench558 as X, full558 as Y
from bench558 import SR, LEX, ctc
class App:
    def __init__(s, *a): s.p = subprocess.Popen(['node', X.HERE + '/appjudge.js', X.QK + '/web/app.js', *a], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    def io(s, o): s.p.stdin.write(json.dumps(o) + '\n'); s.p.stdin.flush(); return json.loads(s.p.stdout.readline())
    def run(s, keys, P):
        o = s.io({'keys': keys, 'T': [x['new'] for x in P]}); s.n = 0
        while 'ask' in o:
            q, us = o['ask']; G, st, mx = P[q]['G']; f = ctc.forced_words(G, st, mx, LEX, us, 3.0, 4.0); best = None; m = []
            for i in range(len(us)):
                if f[i] is not None: m.append(-1); continue
                if best is None: best = ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0)
                m.append(round(max(0.0, float(best - ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0, no_skip=i))), 2))
            s.n += 1; o = s.io(m)
        return {int(k): v for k, v in o['V'].items()}
app, free = App(), App('noguard'); C = collections.Counter(); part, parts, lim = map(int, sys.argv[1:4]); t0 = time.time()
S = X.streams(); random.Random(5).shuffle(S)
for s in S[part::parts][:lim]:
    y = X.audio(s); P = X.run(y); J = X.place([{'keys': s['keys'], 'H': {k: [x[k] for x in P] for k in ('old', 'new')}}])[0]; py = X.verdicts(P, J); V = app.run(s['keys'], P)
    cu = X.cuts(P, J, random.Random(s['id'])); z = X.omit(y, cu); good = {c[1] for c in Y.checked(y, z, cu, J)}; P2 = X.run(z); J2 = X.place([{'keys': s['keys'], 'H': {k: [x[k] for x in P2] for k in ('old', 'new')}}])[0]; py2 = X.verdicts(P2, J2); V2 = app.run(s['keys'], P2)
    red = lambda v: sum(x == 0 for x in v.values()); C['words'] += len(J['W']); C['red 5.57'] += red(py['old']); C['red python BC3'] += sum(1 for i, x in py['BC3'].items() if x == 0 ); C['red app'] += red(V)
    C['omitted checked'] += len(good); C['checked green 5.57'] += sum(py2['old'].get(i) == 1 for i in good); C['checked green python'] += sum(py2['BC3'].get(i) == 1 for i in good); C['checked green app'] += sum(V2.get(i) == 1 for i in good)
    for c in cu:
        if (V2.get(c[1]) == 1) != (py2['old'].get(c[1]) == 1): print('  differs', s['id'], c[:2], J['W'][c[1] - 1:c[1] + 2], 'checked', c[1] in good, '5.57', py2['old'].get(c[1]), 'python', py2['BC3'].get(c[1]), 'app', V2.get(c[1]), 'back', py2['_B'].get(c[1]))
    C['omitted'] += len(cu); C['omitted green 5.57'] += sum(py2['old'].get(c[1]) == 1 for c in cu); C['omitted green app'] += sum(V2.get(c[1]) == 1 for c in cu)
print(dict(C), round(time.time() - t0), 's', flush=True)
if part == 0:      # the second of two equal words cut out, with a pause there (Dayban)
    D = 'D:/Quran App/dayban/hafs/publish/Dayban_Hafs_96kbps/%03d%03d.mp3'; R = collections.Counter()
    for sr, a, w in ((89, 21, 5), (89, 22, 4), (23, 36, 1)):
        keys = ['%d:%d' % (sr, a), '%d:%d' % (sr, a + 1)]; J = X.place([{'keys': keys, 'H': {}}])[0]
        while w < len(J['U']) - 1 and J['U'][w] != J['U'][w - 1]: w += 1
        y1, y2 = X.load(D % (sr, a), 1.0), X.load(D % (sr, a + 1), 1.0); l = np.asarray(X.M.logprobs(X.B.louder(y1, -30)), np.float32)
        m = next(i for i, x in enumerate(J['last']) if x) + 1; us, own = X.ask(J, 0, m); f = ctc.forced_words(*LEX.group(l), LEX, us, 3.0, 4.0, spans=True); fd = len(y1) / SR / len(l)
        if not f[own[w]] or not f[own[w - 1]]: R['not aligned'] += 1; continue
        a0 = int(f[own[w]][2] * fd * SR); a1 = int(f[own[w] + 1][2] * fd * SR) if own[w] + 1 < len(us) else len(y1); gap = np.random.default_rng(1).normal(0, 1e-4, int(0.8 * SR)).astype(np.float32)
        P = X.run(np.concatenate([gap, y1[:a0], gap, y1[a1:], y2, gap])); g, h = app.run(keys, P), free.run(keys, P); R['cases'] += 1; R['green, guard'] += g.get(w) == 1; R['green, no guard'] += h.get(w) == 1; R['yellow, guard'] += g.get(w) == 2
        J2 = X.place([{'keys': keys, 'H': {k: [x[k] for x in P] for k in ('old', 'new')}}])[0]; print(sr, a, w, '5.57', X.verdicts(P, J2)['old'].get(w), 'guard', g.get(w), 'no guard', h.get(w), [x['new'] for x in P])
    print('repeated', dict(R))
