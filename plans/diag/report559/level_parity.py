"""Writes sessions for LevelParity.java and checks its answers against exact numpy percentiles (0.5 dB bins: 0.3 dB allowed), and that the page's
rules give the same verdict from both. usage: level_parity.py write <cases> | level_parity.py check <cases> <java output>"""
import sys, json, numpy as np
src = open(__file__.replace('level_parity', 'level_live'), encoding='utf8').read(); mode, f = sys.argv[1], sys.argv[2]; out = sys.argv[3] if mode == 'check' else None
def blocks(y):
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768) / 32768; n = len(q) // 1600; E = np.sqrt((q[:n * 1600].reshape(n, 1600) ** 2).mean(1)); floor, run, r = .004, 0, []
    for e in E:
        f0 = floor; floor = e if e < floor else floor * .995 + e * .005; s = e > max(.0015, floor * 3); run = run + 1 if s else 0
        if s and e >= f0 and run <= 50: floor = f0 * .9995 + e * .0005
        r.append((s, e))
    return r
if mode == 'write':
    exec(src.split('R = {M')[0].replace("'level_live'", "'level_parity'")); L = ['', 's0.5']
    for k, c in enumerate(clips[:80]):
        a = clip(c); a = a / rms(a); y = np.concatenate([np.zeros(SR, np.float32), a, np.zeros(SR // 2, np.float32)])
        for g, kind, snr in ((-31, 'room', 40), (-45, 'room', 20), (-52, 'white', 12), (-55, 'room', 10), (-60, 'room', 8), (-31, 'white', 5), (-31, 'white', 0), (-31, 'room', 0)):
            nz = noise(kind, len(y), k); L.append(' '.join('%s%r' % ('s' if s else '-', float(e)) for s, e in blocks(y * 10 ** (g / 20) + nz / rms(nz) * 10 ** ((g - snr) / 20))))
    open(f, 'w').write('\n'.join(L) + '\n'); print(len(L), 'sessions')
else:
    db = lambda v: 10 * np.log10(np.maximum(v, 0) + 1e-10); worst = {'sp': 0, 'p': 0, 'q': 0}; diff = 0; J = [json.loads(x) for x in open(out, encoding='utf8')]; L = open(f).read().split('\n')[:-1]; assert len(J) == len(L); seen = {}
    ver = lambda x: ('low' if x['sp'] is not None and x['sp'] < -50 and x['s'] >= 2 else '') + ('noise' if x['n'] >= 8 and x['p'] >= -50 and x['p'] - x['q'] < 8 else '')
    for ln, j in zip(L, J):
        b = [(t[0] == 's', float(t[1:]) ** 2) for t in ln.split(' ')] if ln else []; sp = [e for s, e in b if s]; al = [e for _, e in b[10:]]; p = lambda v: float(db(np.array(sorted(v)[int(np.ceil(.8 * len(v))) - 1]))) if v else None
        w = {'s': len(sp) / 10, 'sp': p(sp), 'n': len(al) / 10, 'p': p(al), 'q': float(db(np.convolve(al, np.ones(3) / 3, 'valid').min())) if len(al) > 2 else None}
        assert w['s'] == j['s'] and w['n'] == j['n'], (w, j)
        for k in worst: assert (w[k] is None) == (j[k] is None), (w, j); worst[k] = max(worst[k], abs(w[k] - j[k]) if w[k] is not None else 0)
        diff += ver(w) != ver(j); seen[ver(j)] = seen.get(ver(j), 0) + 1
    print('sessions', len(J), 'largest difference dB', {k: round(v, 2) for k, v in worst.items()}, 'other verdict', diff, 'verdicts', seen); assert max(worst.values()) <= .3
