"""5.58 1-b, second run: the rules of bench558.py on right words, OMITTED words (each cut checked), SWAPPED words, and with noise.
usage: full558.py <part> <parts> <out.pkl> [limit]"""
import sys, random, pickle, time, subprocess
import numpy as np, bench558 as X
LET = 'بتثجحخدذرزسشصضطظعغفقكلمنه'
def checked(y, z, C, J):
    """a cut counts only when a 5 s window centred on it reads the word in the original audio and no longer reads it after the cut"""
    ok, gone = [], 0.0
    for kind, i, s0, s1 in sorted(C, key=lambda c: c[2]):
        lo, hi = max(0, i - 2), min(len(J['W']), i + 3); r = []
        for a, c in ((y, (s0 + s1) / 2), (z, s0 - gone)):
            w = a[max(0, int((c - 2.5) * X.SR)):int((c + 2.5) * X.SR)]; l = np.asarray(X.M.logprobs(X.B.louder(w, -30)), np.float32); r.append(X.margins({'G': X.LEX.group(l)}, J, lo, hi, [i]).get(i, 0))
        gone += s1 - s0
        if r[0] < 0 and r[1] >= 1: ok.append((kind, i, r[1]))
    return ok
def swaps(C, J, rnd):
    out = {'rand': {}, 'near': {}}
    for _, i, _, _ in C:
        w = J['U'][i]; c = [u for u in J['U'] if u and u != w and abs(len(u) - len(w)) <= 1]
        if len(w) < 3 or not c: continue
        out['rand'][i] = rnd.choice(c); k = rnd.randrange(len(w)); out['near'][i] = w[:k] + rnd.choice([x for x in LET if x != w[k]]) + w[k + 1:]
    return out
if __name__ == '__main__':
    part, parts, dst = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; S = X.streams(); S += [dict(s, id=s['id'] + '-noise', set='N') for s in S if s['set'] == 'R' and s['t'] == 1.5]
    S = S[part::parts]; S = S[:int(sys.argv[4])] if len(sys.argv) > 4 else S; t0 = time.time(); res = []
    H = lambda P: {k: [x[k] for x in P] for k in ('old', 'new')}
    for s in S:
        try: y = X.audio(s)
        except subprocess.CalledProcessError: continue
        if s['set'] == 'N': y = np.clip(y + np.random.default_rng(2).normal(0, 10 ** (-(31 + 12) / 20), len(y)), -1, 1).astype(np.float32)      # white noise, 12 dB
        P = X.run(y); J = X.place([{'keys': s['keys'], 'H': H(P)}])[0]; rnd = random.Random(s['id']); C = X.cuts(P, J, rnd); z = X.omit(y, C); P2 = X.run(z); SW = swaps(C, J, rnd)
        J2, JR, JN = X.place([{'keys': s['keys'], 'H': H(P2)}] + [{'keys': s['keys'], 'H': H(P), 'swap': SW[k]} for k in ('rand', 'near')]); kind = {c[1]: c[0] for c in C}
        res.append({'id': s['id'], 'set': s['set'], 'words': len(J['W']), 'sec': len(y) / X.SR, 'pieces': len(P), 'short': sum(p['short'] for p in P), 'pos': X.verdicts(P, J), 'omit': checked(y, z, C, J), 'cut_n': len(C), 'neg': X.verdicts(P2, J2),
                    'rand': X.verdicts(P, JR), 'near': X.verdicts(P, JN), 'randK': {i: kind[i] for i in SW['rand']}, 'nearK': {i: kind[i] for i in SW['near']}})
        print(s['id'], round(time.time() - t0), 's', flush=True)
    pickle.dump(res, open(dst, 'wb'))
