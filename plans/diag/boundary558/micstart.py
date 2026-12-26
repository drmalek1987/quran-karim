"""5.58 1-b cause A: the reader starts at the tap, the recording starts LATE s after it (measured on the phone: 0.35 warm, 1.7 cold).
How many first words turn red or are never judged? One start per single ayah of the 16 reciters. usage: micstart.py <part> <parts>"""
import sys, collections, bench558 as X
S = [s for s in X.streams() if s['set'] == 'R' and s['t'] == 1.5]; T = [(k, w) for s in S for k, w in zip(s['keys'], s['wav'])][::2][int(sys.argv[1])::int(sys.argv[2])]
N = {t: collections.Counter() for t in (0, 0.35, 1.7)}; jobs, keep = [], []
for k, w in T:
    y = X.load(w, 1.5); y = y * (10 ** (-31 / 20) / float(X.np.sqrt((y * y).mean())))
    for t in N: P = X.run(y[int((t + 0.1 * (t > 0)) * X.SR):].astype(X.np.float32)) if len(y) > (t + 1) * X.SR else []; jobs.append({'keys': [k], 'H': {k2: [p[k2] for p in P] for k2 in ('old', 'new')}}); keep.append((t, P))
for (t, P), J in zip(keep, X.place(jobs)):
    if not P: N[t]['too short'] += 1; continue
    V, _ = X.judge(P, J, J['R']['old']); n = min(4, len(J['W'])); red = sum(V.get(i) == 0 for i in range(n)); N[t]['starts'] += 1; N[t]['starts with a red in the first 4 words'] += red > 0; N[t]['red'] += red; N[t]['yellow'] += sum(V.get(i) == 2 for i in range(n)); N[t]['not judged'] += sum(i not in V for i in range(n)); N[t]['words'] += n
for t in N: print(t, dict(N[t]))
