"""5.59 research: runs judge559.js over the cached pieces, answering ctcM with the same CTC code the bench uses.
usage: judge559.py <part> <parts> <cache dir> <out.pkl>"""
import sys, os, json, glob, pickle, subprocess, zlib, time, ctypes
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); QK = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
sys.path.insert(0, os.path.join(QK, 'tools', 'asr', 'eval'))
import ctc
ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x4000)
VOC = json.load(open('D:/Quran App/qtrain/gpu-train/phone_f1s9w5/gate/model.json', encoding='utf8'))['vocab']; LEX = ctc.Lex(VOC)
VARIANTS = ('clean', 'omit', 'ins', 'sub', 'letter', 'pair', 'order', 'ayah')
class Node:
    def __init__(s): s.p = subprocess.Popen(['node', HERE + '/judge559.js', QK + '/web/app.js'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    def io(s, o): s.p.stdin.write(json.dumps(o) + '\n'); s.p.stdin.flush(); return json.loads(s.p.stdout.readline())
    def run(s, job, P, memo):
        o = s.io(job)
        while 'ask' in o:
            q, us = o['ask']; key = (q, tuple(us))
            if key not in memo:
                G, st, mx = P[q]['G']; f = ctc.forced_words(G, st, mx, LEX, us, 3.0, 4.0); best = None; m = []
                for i in range(len(us)):
                    if f[i] is not None: m.append(-1); continue
                    if best is None: best = ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0)
                    m.append(round(max(0.0, float(best - ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0, no_skip=i))), 2))
                memo[key] = m
            o = s.io(memo[key])
        return o['done']
if __name__ == '__main__':
    part, parts, cache, dst = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]; N = Node(); res = []; t0 = time.time()
    for n, f in enumerate(sorted(glob.glob(cache + '/*.pkl'))[part::parts]):
        s = pickle.load(open(f, 'rb')); m1, m2 = {}, {}
        for v in VARIANTS:
            P, memo = (s['P2'], m2) if v == 'omit' else (s['P'], m1)
            job = {'keys': s['keys'], 'T': [x['new'] for x in P], 'variant': v, 'seed': zlib.crc32((s['id'] + v).encode()) ^ 559, 'cuts': [c[1] for c in s['cuts']], 'good': [g[1] for g in s['good']]}
            rec = N.run(job, P, memo)
            rid = 'Dayban' if s['set'] == 'D' else s['id'].rsplit('-', 2)[0]
            res.append({'id': s['id'], 'set': s['set'], 't': s['t'], 'reciter': rid, 'variant': v, 'rec': rec})
        print(n, s['id'], round(time.time() - t0), 's', flush=True)
    pickle.dump(res, open(dst, 'wb')); print('done')
