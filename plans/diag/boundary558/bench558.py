"""5.58 item 1-b: words lost at piece boundaries, measured on continuous recitations through the phone's pipeline.
Rules compared on the same audio, pieces and log-probs:
  old  = 5.57            B = short tail keeps its own words when the cut piece withheld none
  C<t> = a red word at the start of a piece is also asked in the piece before it (CTC margin < t -> right)      BC<t> = both
Streams: R = 16 reciters, 20 single ayat each, at 1x and 1.5x; D = whole surahs by Dayban at 1.5x and 2x.
OMIT = the same streams with some words cut OUT of the audio, at piece boundaries and inside pieces: these must stay not green.
usage: bench558.py <part> <parts> <out.pkl> [limit]"""
import sys, os, json, subprocess, tempfile, random, collections, pickle, time
import numpy as np, soundfile as sf
QK = 'D:/Quran App/quran-karim'; QT = 'D:/Quran App/qtrain'; P = QT + '/gpu-train/phone_f1s9w5/gate'; HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [QK + '/tools/asr/eval', QK + '/plans/diag/a1a']
import ctc, n2_bench as B
SR = 16000; OVL, SPLIT, MINTAIL, MARGIN = 1.5, 1.0, 1.5, 0.15; TH = (0, 1, 2, 3, 5)
M = B.Model(P + '/model.int8.onnx', P + '/model.json', 4); LEX = ctc.Lex(M.vocab)

def load(path, tempo):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', 'atempo=%.2f' % tempo, '-ar', str(SR), '-ac', '1', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    y = np.frombuffer(raw, np.float32); e = np.sqrt(np.convolve(y * y, np.ones(1600) / 1600, 'same')); on = np.nonzero(e > e.max() * 0.03)[0]
    return y[max(0, on[0] - 1600):on[-1] + 800]
def streams():
    out = []
    for f in ('heldout/ho_reciters', 'reciters/reciters'):
        by = collections.defaultdict(list)
        for r in json.load(open(QT + '/eval/' + f + '.json', encoding='utf8')): by[r['reciter']].append(r)
        for rec, rs in sorted(by.items()):
            for t in (1.0, 1.5):
                for h in (0, 10): out.append({'id': '%s-%s-%d' % (rec[:12], t, h), 'set': 'R', 't': t, 'keys': ['%d:%d' % (int(r['s']), int(r['a'])) for r in rs[h:h + 10]], 'wav': [r['wav'] for r in rs[h:h + 10]]})
    D = 'D:/Quran App/dayban/hafs/publish/Dayban_Hafs_96kbps/%03d%03d.mp3'
    for s, n, t in ((12, 111, 1.5), (18, 110, 2.0), (20, 135, 1.5), (9, 129, 2.0), (36, 83, 1.5)):
        for a in range(1, n + 1, 14): k = range(a, min(n + 1, a + 14)); out.append({'id': 'dayban-%d-%d' % (s, a), 'set': 'D', 't': t, 'keys': ['%d:%d' % (s, x) for x in k], 'wav': [D % (s, x) for x in k]})
    return out
def audio(s):
    rnd = random.Random(s['id']); y = []
    for w in s['wav']: y += [load(w, s['t']), np.zeros(int(SR * rnd.uniform(0.1, 0.9)), np.float32)]
    y = np.concatenate(y); y = y * (10 ** (-31 / 20) / (float(np.sqrt((y * y).mean())) or 1e-9))
    return np.clip(y + np.random.default_rng(1).normal(0, 1e-4, len(y)), -1, 1).astype(np.float32)

def run(y):
    """the phone: pieces, log-probs, and each piece's text under the old and the new short-tail rule"""
    F = []; ps, ends = B.vad_pieces(y, 3, 0.5, 0.0015, -30, 3.0, None, 0.0005, 0.3, 0.0, False, raw=True, cap_s=12.0, fcatch=5.0, ovl=OVL, stats=collections.Counter(), flags=F, split=SPLIT)
    X = []; held = ''
    for p, e, (cut, ov) in zip(ps, ends, F):
        l = np.asarray(M.logprobs(B.louder(p, -30)), np.float32); n = len(p) / SR; w = B.word_starts(l, len(p), M.vocab)
        take = lambda lo, hi=1e9: ' '.join(x for st, x in w if lo <= st < hi)
        short = ov and not cut and n - OVL < MINTAIL; lo = OVL - SPLIT if ov else 0
        if short: old = (held + ' ' + take(OVL + MARGIN)).strip(); new = old if held else take(lo)
        else: old = new = take(lo, n - SPLIT if cut else 1e9)
        held = take(n - SPLIT) if cut else ''
        X.append({'lp': l, 'G': LEX.group(l), 'n': n, 't0': (e - len(p)) / SR, 'cut': cut, 'ov': ov, 'short': short, 'old': old, 'new': new})
    return X
def ask(J, a, b):
    us, own = [], {}
    for i in range(a, b):
        if J['U'][i] is None: return None
        if i == a or J['G'][i] != J['G'][i - 1]: us.append(J['U'][i])
        own[i] = len(us) - 1
    return us, own
def margins(pc, J, a, b, want):
    q = ask(J, a, b)
    if not q: return {}
    us, own = q; G, st, mx = pc['G']; f = ctc.forced_words(G, st, mx, LEX, us, 3.0, 4.0); best = None; out = {}
    for i in want:
        if f[own[i]] is not None: out[i] = -1.0; continue
        if best is None: best = ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0)
        out[i] = max(0.0, float(best - ctc.best_score(G, st, mx, LEX, us, 3.0, 4.0, no_skip=own[i])))
    return out
def judge(X, J, R):
    """page verdicts (ctcJudge + keepGreen) -> V, and for each red at the start of a piece its margin in the piece before"""
    V, back, prev = {}, {}, None
    for n, (pc, r) in enumerate(zip(X, R)):
        if r:
            v = {int(k): x for k, x in r['v'].items()}; red = [i for i in v if v[i] == 0 and i not in r['sw']]; a, b = r['a'], r['b']
            tail = [b] if b < len(J['W']) and J['last'][b] and b not in v else []
            if red or tail:
                m = margins(pc, J, a, b + len(tail), red + tail)
                for i, x in m.items():
                    y = 1 if x < 0 else 2 if x < 1 else 0
                    if y or i in v: v[i] = y
            green = [i for i in v if v[i]]; lead = [i for i in red if v.get(i) == 0 and i < min(green, default=0)]
            for i, x in v.items():
                if V.get(i) != 1: V[i] = x; back.pop(i, None)
            lead = [i for i in lead if V[i] == 0 and prev is not None and i >= prev]      # not the words the earlier piece judged itself
            if lead and n and prev is not None and lead[0] - prev <= 2:          # the words right after where the reader was
                lo = max(0, lead[0] - 6); back.update(margins(X[n - 1], J, lo, lead[-1] + 1, lead))
            prev = b
    return V, back
def verdicts(X, J):
    out = {}
    for var, key in (('old', 'old'), ('B', 'new')):
        V, back = judge(X, J, J['R'][key]); out[var] = V; out['_' + var] = back
        for t in TH: out[('C%d' if var == 'old' else 'BC%d') % t] = {i: 1 if i in back and x == 0 and back[i] < t else x for i, x in V.items()}
    return out
def place(jobs):
    d = tempfile.mkdtemp(); json.dump(jobs, open(d + '/j.json', 'w', encoding='utf8')); subprocess.run(['node', HERE + '/spans.js', QK + '/web/app.js', d + '/j.json', d + '/o.json'], check=True)
    return json.load(open(d + '/o.json', encoding='utf8'))
def cuts(X, J, rnd):
    """words to cut out: the first word of a piece, the last one, or one inside; at least two pieces apart. -> [(kind, word, from s, to s)]"""
    out = []; n = 1; kinds = ['first', 'last', 'inside']
    while n < len(X):
        kind = kinds[len(out) % 3]; k = n - 1 if kind == 'last' else n; r = J['R']['old'][k]
        if r and r['b'] - r['a'] >= 5 and all(x == 1 for x in r['v'].values()):
            a, b = r['a'], r['b']; q = ask(J, a, b)
            if q:
                us, own = q; f = ctc.forced_words(*X[k]['G'], LEX, us, 3.0, 4.0, spans=True); fd = X[k]['n'] / len(X[k]['lp']); i = a if kind == 'first' else b - 1 if kind == 'last' else (a + b) // 2
                alone = sum(own[x] == own[i] for x in range(a, b)) == 1; nx = f[own[i] + 1] if i < b - 1 else None
                if alone and f[own[i]] and (i == b - 1 or nx):
                    s0 = X[k]['t0'] + f[own[i]][2] * fd; s1 = X[k]['t0'] + (nx[2] * fd if nx else (f[own[i]][3] + 1) * fd + (0.0 if X[k]['cut'] else 0.35)); out.append((kind + ('-cut' if (X[k]['cut'] if kind == 'last' else X[k]['ov']) else ''), i, s0, s1)); n += 2; continue
        n += 1
    return out
def omit(y, C):
    e = np.abs(y); keep = []; at = 0; snap = lambda s: (lambda p: p + int(np.argmin(np.convolve(e[p:p + 2560], np.ones(320), 'valid'))) + 160)(max(0, int((s - 0.1) * SR)))
    for _, _, s0, s1 in sorted(C, key=lambda c: c[2]):
        a, b = snap(s0), min(len(y), snap(s1) if s1 * SR < len(y) - 4000 else len(y))
        if a > at and b > a: keep.append(y[at:a]); at = b
    return np.concatenate(keep + [y[at:]])

if __name__ == '__main__':
    part, parts, dst = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]; S = streams(); S = S[part::parts]; S = S[:int(sys.argv[4])] if len(sys.argv) > 4 else S; t0 = time.time(); res = []
    for s in S:
        try: y = audio(s)
        except subprocess.CalledProcessError: print('no audio', s['id']); continue
        X = run(y); J = place([{'keys': s['keys'], 'H': {k: [x[k] for x in X] for k in ('old', 'new')}}])[0]
        C = cuts(X, J, random.Random(s['id'])); z = omit(y, C); X2 = run(z); J2 = place([{'keys': s['keys'], 'H': {k: [x[k] for x in X2] for k in ('old', 'new')}}])[0]
        res.append({'id': s['id'], 'set': s['set'], 't': s['t'], 'sec': len(y) / SR, 'words': len(J['W']), 'W': J['W'], 'pieces': [(x['n'], x['cut'], x['ov'], x['short'], x['old'], x['new']) for x in X], 'pos': verdicts(X, J), 'cuts': C, 'neg': verdicts(X2, J2), 'short2': sum(x['short'] for x in X2)})
        print(s['id'], len(J['W']), 'w', len(X), 'pieces', len(C), 'cuts', round(time.time() - t0), 's', flush=True)
    pickle.dump(res, open(dst, 'wb'))
