# Recitation-recognition benchmark: runs the phone's exact pipeline (NvAsr.java: 100 ms VAD pieces, Java features,
# int8 ONNX, greedy CTC) and the app's word matcher (web/app.js reciteHear/rSame/rSkel) on held-out clips, and reports
#   (a) word verification: each expected word judged right/wrong; positives = clip + its true text, negatives = the same
#       clip with one expected word swapped for another Quran word (the app must flag that word);
#   (b) ayah identification: the heard text -> best ayah, top-1;
#   CER (secondary).
# Usage: python -I bench.py --model <model.int8.onnx> --vocab <model.json> --quran <quran_words.json>
#                          --simple <data/quran-simple-search.json> --sets <manifest.json>... --out <dir> [--decoder greedy]
import sys, os, json, re, random, time, argparse, unicodedata, collections, html
import numpy as np, soundfile as sf, onnxruntime as ort

# ---------- text: ports of web/app.js norm / rSkel / rSame ----------
DIAC = re.compile('[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ‌-‏۝۞۩]')
def norm(t):
    t = unicodedata.normalize('NFKD', t); t = DIAC.sub('', t)
    t = re.sub('[ٱأإآ]', 'ا', t); t = re.sub('[ىی]', 'ي', t); t = t.replace('ة', 'ه').replace('ک', 'ك')
    t = re.sub(r'[^ء-ي\s]', '', t); return re.sub(r'\s+', ' ', t).strip()
def skel(w): return re.sub('[اءؤئوي]', '', norm(w))
def lev(a, b):
    m, n = len(a), len(b); d = list(range(n + 1))
    for i in range(1, m + 1):
        p = d[0]; d[0] = i
        for j in range(1, n + 1):
            t = d[j]; d[j] = min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] != b[j - 1])); p = t
    return d[n]
def rsame(a, b):
    # 5.38 (Sprint 5b B): mirrors web/app.js rSim/rSame: a one-letter swap between the R_PAIRS letter pairs is a
    # recitation mistake, not the same word (plans/sprint5b-B-swap-bench.md). Same DP as swap/strict.py (parity 0 diff).
    if not a or not b: return False
    if a == b: return True
    return _rsame_strict(a, b)

def _make_strict():
    import importlib.util, os
    sp = importlib.util.spec_from_file_location('swap_strict', 'D:/Quran App/quran-karim/tools/asr/eval/swap/strict.py')
    st = importlib.util.module_from_spec(sp); sp.loader.exec_module(st)
    pairs = set()
    for p in 'ضد صس حه قك ذز ثس ظض طت'.split(): pairs.add(p); pairs.add(p[::-1])
    return st.make_rsame(pairs)
_rsame_strict = _make_strict()

REP = 0.2        # the word just matched, said again
MERGE = 0.5      # two heard words read as one expected word: only when it beats aligning them one by one
def recite_dp(heard_pieces, exp, ins=0.5, tail=1.1):
    """Alignment matcher: all heard words vs the expected words in one DP, so an extra (garbage or repeated) heard word
    costs `ins` and is skipped instead of pushing the expected position on. Expected words after the last aligned one are
    unreached (not judged); heard words left after that point cost `tail` (> a wrong word), so a misread word near the end
    is flagged instead of being left unreached. Returns the same verdict list as recite()."""
    H = [skel(w) for t in heard_pieces for w in norm(t).split(' ') if w]; E = exp; n, m = len(E), len(H)
    INF = 1e9
    D = [[INF] * (m + 1) for _ in range(n + 1)]                    # best cost, any last step
    N = [[INF] * (m + 1) for _ in range(n + 1)]                    # best cost whose last step consumed an expected word
    BN = [[None] * (m + 1) for _ in range(n + 1)]
    D[0][0] = N[0][0] = 0
    for j in range(1, m + 1): D[0][j] = j * ins
    for i in range(1, n + 1):
        for j in range(0, m + 1):
            best, b = D[i - 1][j] + 1, 'd'
            if j >= 1:
                ok = rsame(H[j - 1], E[i - 1]); c = D[i - 1][j - 1] + (0 if ok else 1)
                if c <= best: best, b = c, ('m' if ok else 's')
            if j >= 2 and D[i - 1][j - 2] + MERGE < best and rsame(H[j - 2] + H[j - 1], E[i - 1]): best, b = D[i - 1][j - 2] + MERGE, 'j'
            N[i][j], BN[i][j] = best, b
            D[i][j] = min(best, D[i][j - 1] + (REP if rsame(H[j - 1], E[i - 1]) else ins)) if j >= 1 else best
    i, j = min(((i, j) for i in range(n + 1) for j in range(m + 1)), key=lambda t: (N[t[0]][t[1]] + (m - t[1]) * tail, -t[0]))
    v = [None] * n
    while i > 0:
        b = BN[i][j]
        if b == 'd': v[i - 1] = 0; i -= 1
        elif b == 'j': v[i - 1] = 1; i -= 1; j -= 2
        else: v[i - 1] = 1 if b == 'm' else 0; i -= 1; j -= 1
        while i > 0 and j > 0 and N[i][j] > D[i][j]: j -= 1          # undo insertions: walk back to where N is the best
    return v

def recite(heard_pieces, exp):
    """reciteHear over the final pieces, one expected word list. Returns per-word verdict: 1 right, 0 wrong, None unreached."""
    pos, bad = 0, set()
    for text in heard_pieces:
        heard = [skel(w) for w in norm(text).split(' ') if w]
        h = 0
        while h < len(heard) and pos < len(exp):
            if rsame(heard[h], exp[pos]) or (h + 1 < len(heard) and rsame(heard[h] + heard[h + 1], exp[pos]) and [h := h + 1]):
                pos += 1
            elif pos + 1 < len(exp) and rsame(heard[h], exp[pos + 1]): bad.add(pos); pos += 2
            elif pos > 0 and rsame(heard[h], exp[pos - 1]): pass                    # a repeated word
            else: bad.add(pos); pos += 1
            h += 1
    return [None if i >= pos else (0 if i in bad else 1) for i in range(len(exp))]

# ---------- audio: port of NvAsr.java ----------
SR, NF, WIN, HOP, NB, NM = 16000, 512, 400, 160, 257, 80
def _tables():
    win = np.zeros(NF); o = (NF - WIN) // 2; i = np.arange(WIN); win[o:o + WIN] = 0.5 - 0.5 * np.cos(2 * np.pi * i / (WIN - 1))
    hz2mel = lambda f: 3 * f / 200 if f < 1000 else 15 + np.log(f / 1000) / (np.log(6.4) / 27)
    mel2hz = lambda m: 200 * m / 3 if m < 15 else 1000 * np.exp((np.log(6.4) / 27) * (m - 15))
    top = hz2mel(SR / 2.0); pts = [mel2hz(top * i / (NM + 1)) for i in range(NM + 2)]
    fq = np.arange(NB) * SR / NF; mel = np.zeros((NM, NB))
    for m in range(NM):
        lo, c, hi = pts[m], pts[m + 1], pts[m + 2]
        mel[m] = np.maximum(0, np.minimum((fq - lo) / (c - lo), (hi - fq) / (hi - c))) * (2 / (hi - lo))
    return win.astype(np.float32), mel.astype(np.float32)
WINF, MEL = _tables()
def feats(y):
    n, P = len(y), NF // 2; T = n // HOP + 1
    pe = np.zeros(n + 2 * P, np.float32); pe[P] = y[0]; pe[P + 1:P + n] = y[1:] - np.float32(0.97) * y[:-1]
    fr = np.lib.stride_tricks.sliding_window_view(pe, NF)[::HOP][:T] * WINF
    pw = (np.abs(np.fft.rfft(fr, NF)) ** 2).astype(np.float32)
    x = np.log(pw @ MEL.T + 5.960464477539063e-8).T                                      # (NM, T)
    mu = x.mean(1, keepdims=True); sd = np.sqrt(((x - mu) ** 2).sum(1, keepdims=True) / max(1, T - 1)) + 1e-5
    return ((x - mu) / sd).astype(np.float32)

def louder(pc, pgain):
    """NvAsr.louder(): each piece to pgain dBFS (boost only, <= 30x)."""
    if pgain is None: return pc
    r = float(np.sqrt((pc * pc).mean())) or 1e-9; g = 10 ** (pgain / 20) / r
    return np.clip(pc * min(g, 30.0), -1, 1).astype(np.float32) if g > 1 else pc

def vad_pieces(y, preroll=0, quiet_end=0.6, vmin=0.006, pgain=None, kstart=3.0, kstay=None, frise_sp=None,
               minvoiced=0.3, carry=0.0, capcut=False, raw=False, fwin=0.0, cap_s=12.0, fmin=0.0, fcatch=0.0, ovl=0.0, stats=None, flags=None, split=1.0):
    """NvAsr.listen(): 100 ms blocks; a piece ends after 0.6 s quiet or 12 s; kept if > 0.3 s voiced. 2 s of silence are
    appended (the reader stops, then taps the mic off).
    Experimental (defaults = the phone): kstart/kstay = start / stay-in-speech multiples of the floor (hysteresis);
    frise_sp = floor rise rate on speech blocks (None: 0.005 like any block); minvoiced = voiced seconds to keep a piece;
    carry = a piece too short to keep is held (up to `carry` s) and put in front of the next piece instead of dropped;
    fmin = the floor is never below the quietest block of the last fmin s (a lasting noise jump stops counting as speech);
    fcatch = after fcatch s of speech with no quiet block, the floor rises at the normal rate again (frise_sp off);
    capcut = at the 12 s cap, cut at the quietest block of the last 2 s and start the next piece with the rest.
    ovl = 5.55 A1-b: at a FORCED cut (the 12 s cap, never a quiet end) the next piece starts with the last ovl s of the cut piece
      (NvAsr.OVL_S / keepTail); that tail counts 0 voiced, so it alone never makes a piece. stats['forced'] counts those cuts.
      flags (a list) gets one (cut_end, ov_start) per kept piece: the piece ended at a forced cut / began with the overlap (see trim_text).
    raw=True returns (pieces before louder(), end sample of each piece in the input)."""
    kstay = kstart if kstay is None else kstay
    q = np.round(np.clip(y, -1, 1 - 1 / 32768) * 32768).astype(np.int16) / 32768.0
    q = np.concatenate([q, np.zeros(2 * SR)]); blk = SR // 10
    out, ends, seg, floor, quiet, voiced = [], [], [], 0.004, 0.0, 0.0
    bl = []                                                                 # (energy, speech) of each block in seg (capcut)
    held = None; insp = False; hist = []; ring = []; run = 0; ovs = False
    cap = int(SR * cap_s)
    for b0 in range(0, len(q) - blk + 1, blk):
        b = q[b0:b0 + blk]; e = float(np.sqrt((b * b).mean()))
        f0 = floor
        if fwin:                                                            # floor = quietest block of the last fwin s
            hist.append(e); hist = hist[-int(fwin * 10):]; floor = max(1e-5, min(hist))
        else: floor = e if e < floor else floor * 0.995 + e * 0.005
        m = 0.0
        if fmin:                                                            # quietest block of the last fmin s (once full)
            ring.append(e); ring = ring[-int(round(fmin * 10)):]
            if len(ring) == int(round(fmin * 10)): m = min(ring); floor = max(floor, m)
        speech = e > max(vmin, floor * (kstay if insp else kstart)); dt = 0.1
        run = run + 1 if speech else 0
        if frise_sp is not None and not fwin and speech and e >= f0 and not (fcatch and run > fcatch * 10): floor = max(f0 * (1 - frise_sp) + e * frise_sp, m)
        insp = speech
        ln = sum(len(s) for s in seg)
        if speech and ln == 0 and preroll:                                  # the blocks just before the voice started
            pre = q[max(0, b0 - preroll * blk):b0]
            if len(pre): seg.append(pre); ln = len(pre); bl += [(0.0, False)] * ((len(pre) + blk - 1) // blk)
        if speech or ln > 0: seg.append(b[:max(0, min(blk, cap - ln))]); ln += len(seg[-1]); bl.append((e, speech))
        if speech: voiced += dt; quiet = 0
        elif ln > 0: quiet += dt
        if ln > 0 and (quiet > quiet_end or ln >= cap):
            rest = None; forced = ln >= cap and quiet <= quiet_end
            if capcut and ln >= cap and quiet <= quiet_end and len(bl) > 22:
                w = list(range(len(bl) - 20, len(bl) - 1)); k = min(w, key=lambda i: bl[i][0]) + 1
                pc = np.concatenate(seg); rest = pc[k * blk:]; restbl = bl[k:]; seg = [pc[:k * blk]]
                voiced -= sum(dt for _, s in restbl if s)
            if voiced > minvoiced:
                pc = np.concatenate(seg).astype(np.float32)
                if held is not None: pc = np.concatenate([held, pc]); held = None
                if flags is not None: flags.append((bool(ovl and forced and rest is None), ovs))
                out.append(pc); ends.append(b0 + blk - (len(rest) if rest is not None else 0))
            elif carry > 0:
                pc = np.concatenate(seg).astype(np.float32)
                held = (pc if held is None else np.concatenate([held, pc]))[-int(carry * SR):]
            tail = None
            if ovl and forced and rest is None:
                pc = np.concatenate(seg); nb = int(round(ovl * 10)); tail = pc[len(pc) - nb * blk:]; tailbl = bl[len(bl) - nb:]
                if stats is not None: stats['forced'] = stats.get('forced', 0) + 1
            elif forced and stats is not None: stats['forced'] = stats.get('forced', 0) + 1
            seg, quiet, voiced, bl = [], 0.0, 0.0, []; ovs = tail is not None
            if tail is not None:
                seg, bl = [tail], tailbl
                voiced = sum(dt for _, sp in tailbl[len(tailbl) - int(round(split * 10)):] if sp)   # carry: the speech after the split point is this piece's own, so it is emitted at the next end even with no new speech (NvAsr: same)
            if rest is not None:
                seg, bl = [rest], restbl; voiced = sum(dt for _, s in restbl if s)
    if raw: return out, ends
    return [louder(p, pgain) for p in out]

def word_starts(lp, n_samples, vocab):
    """Greedy CTC words with their START time in s (first non-blank frame of the word's first token), same collapse as Model.greedy.
    NvAsr.words() does the same on the phone."""
    T = lp.shape[0]; fd = n_samples / SR / max(1, T); out = []; cur = ''; st = 0.0; gap = True; prev = -1
    for t, k in enumerate(lp.argmax(-1)):
        if k != prev and k < len(vocab):
            tok = vocab[k]; w = tok.replace('\u2581', '')
            if tok.startswith('\u2581'): gap = True
            if w:
                if gap:
                    if cur: out.append((st, cur))
                    cur = ''; st = t * fd; gap = False
                cur += w
                if tok.endswith('\u2581'): gap = True
        prev = k
    if cur: out.append((st, cur))
    return out

def short_tail(fl, plen, ovl, mintail, margin):
    """5.55 A1-b short tail: when the piece after a forced cut ends by a pause with less than mintail s of its own audio after the
    overlap, it has too little context to judge the edge words. Then the cut piece keeps ALL its words (no split) and the short piece
    keeps only words starting after the cut + margin (dedupe of a word that straddles the cut). Returns (flags, drop overrides)."""
    fl = list(fl); drops = [None] * len(fl)
    if not (ovl and mintail): return fl, drops
    for j in range(1, len(fl)):
        cut_end, ov_start = fl[j]
        if ov_start and not cut_end and plen[j] / SR - ovl < mintail and fl[j - 1][0]:
            fl[j - 1] = (False, fl[j - 1][1]); drops[j] = ovl + margin
    return fl, drops

def trim_text(lp, n_samples, vocab, cut_end, ov_start, ovl, split, drop_over=None):
    """5.55 A1-b (NvAsr.OVL_S / SPLIT_S): a word belongs to one piece by its START time. A piece cut by force keeps words starting
    before (its end - split); a piece that began with the overlap drops words starting before (ovl - split)."""
    keep = n_samples / SR - split if cut_end else 1e9; drop = ovl - split if ov_start else 0.0
    if drop_over is not None: drop = drop_over
    return ' '.join(w for st, w in word_starts(lp, n_samples, vocab) if drop <= st < keep)

def word_delays(lp, n_samples, vocab_len, vocab):
    """Seconds from the end of each greedy word (its last non-blank frame) to the end of the piece."""
    T = lp.shape[0]; fd = n_samples / SR / max(1, T); ids = lp.argmax(-1); ends, prev, cur = [], -1, None
    for t, k in enumerate(ids):
        if k < vocab_len and k != prev:
            if vocab[k].startswith('▁') and cur is not None: ends.append(cur)
            cur = t
        elif k < vocab_len and k == prev: cur = t
        prev = k
    if cur is not None: ends.append(cur)
    return [(T - 1 - f) * fd for f in ends]

class Model:
    def __init__(self, path, vocab_json, threads=0):
        so = ort.SessionOptions(); so.intra_op_num_threads = threads or os.cpu_count() or 4
        self.s = ort.InferenceSession(path, so, providers=['CPUExecutionProvider'])
        self.names = [i.name for i in self.s.get_inputs()]; self.vocab = json.load(open(vocab_json, encoding='utf8'))['vocab']
    def logprobs(self, y):
        f = feats(y); return self.s.run(None, {self.names[0]: f[None], self.names[1]: np.array([f.shape[1]], np.int64)})[0][0]
    def greedy(self, lp):
        out, prev = [], -1
        for t in lp.argmax(-1):
            if t != prev and t < len(self.vocab): out.append(self.vocab[t])
            prev = t
        return re.sub(r'\s+', ' ', ''.join(out).replace('▁', ' ')).strip()


# ---------- 2026-11-24 speed experiments (A1 slow-merge, A2 tempo normalisation); defaults off = the phone ----------
def atempo(p, f):
    """pitch-preserving time-stretch by ffmpeg atempo (WSOLA); f < 1 slows down (longer audio)."""
    import subprocess
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0', '-af', 'atempo=%.4f' % f,
                        '-f', 'f32le', '-ar', str(SR), '-ac', '1', 'pipe:1'], input=np.asarray(p, np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).copy()

def _cps(t, sec): return len(re.sub('[^ء-ي]', '', t)) / max(0.5, sec - 0.8)
def _wps(t, sec): return len(t.split()) / max(0.5, sec - 0.8)

def speed_post(y, rp, ends, M, pgain, cap_s=12.0, slowq=0.0, quiet=0.5, slow_wps=0.8, tcps=0.0, ttarget=5.0, tmax=2.0, stats=None):
    """Decode VAD pieces like the phone, plus:
    slowq > 0 (A1): a piece whose own decode is slow (< slow_wps words/s) is not closed at `quiet` s of quiet: it is held and
      joined with the next piece if that starts within slowq - quiet s and the join stays <= cap_s (re-decoded, checked again).
    tcps > 0 (A2): a piece whose decode runs faster than tcps letters/s is time-stretched (atempo 1/f, f = cps/ttarget in
      [1.25, tmax]) and decoded again; the stretched decode replaces it. Returns (lps, plen_samples, extra_ms)."""
    y = np.concatenate([y, np.zeros(2 * SR, np.float32)]).astype(np.float32)
    starts = [e - len(p) for p, e in zip(rp, ends)]; out_l, out_n = [], []; k = 0; extra = 0.0
    while k < len(rp):
        a, b = starts[k], ends[k]; p = rp[k]; l = M.logprobs(louder(p, pgain)); t = M.greedy(l)
        while slowq and t and _wps(t, len(p) / SR) < slow_wps and k + 1 < len(rp) and starts[k + 1] - b <= (slowq - quiet) * SR                 and ends[k + 1] - a <= cap_s * SR:
            k += 1; b = ends[k]; p = y[max(0, a):b] if a >= 0 else np.concatenate([np.zeros(-a, np.float32), y[:b]])
            t0 = time.perf_counter(); l = M.logprobs(louder(p, pgain)); extra += time.perf_counter() - t0; t = M.greedy(l)
            if stats is not None: stats['merged'] = stats.get('merged', 0) + 1
        if tcps and t and _cps(t, len(p) / SR) > tcps:
            f = min(tmax, max(1.25, _cps(t, len(p) / SR) / ttarget)); t0 = time.perf_counter()
            l2 = M.logprobs(louder(atempo(p, 1 / f), pgain)); extra += time.perf_counter() - t0
            if stats is not None: stats['stretched'] = stats.get('stretched', 0) + 1
            if M.greedy(l2): l = l2
        out_l.append(l); out_n.append(len(p)); k += 1
    return out_l, out_n, extra * 1000

# ---------- Quran ----------
class Quran:
    def __init__(self, words_json, simple_json):
        self.ay = json.load(open(words_json, encoding='utf8'))
        self.flat = [(i, j) for i, x in enumerate(self.ay) for j in range(len(x['k']))]
        self.fk = [self.ay[i]['k'][j] for i, j in self.flat]
        self.start = {}; n = 0
        for i, x in enumerate(self.ay): self.start[i] = n; n += len(x['k'])
        self.byk = collections.defaultdict(list)
        for p, k in enumerate(self.fk): self.byk[k].append(p)
        self.idx = {(x['s'], x['a']): i for i, x in enumerate(self.ay)}
        simp = json.load(open(simple_json, encoding='utf8'))['quran']
        self.simple = {(v['chapter'], v['verse']): norm(v['text']) for v in simp}
        self.ask = [''.join(x['k']) for x in self.ay]                                   # ayah skeleton strings
        self.tri = collections.defaultdict(set)
        for i, s in enumerate(self.ask):
            for g in range(len(s) - 2): self.tri[s[g:g + 3]].add(i)
    def locate(self, text):
        """Flat word span (p0, p1) where the text's skeleton words match the Quran; exact first, then >= 80% words."""
        ks = [skel(w) for w in norm(text).split(' ') if skel(w)]
        if not ks: return None
        best = None
        for p in self.byk.get(ks[0], []) + ([] if len(ks) < 2 else [q - 1 for q in self.byk.get(ks[1], [])]):
            if p < 0 or p + len(ks) > len(self.fk): continue
            hit = sum(a == b or rsame(a, b) for a, b in zip(ks, self.fk[p:p + len(ks)]))
            if best is None or hit > best[0]: best = (hit, p)
            if hit == len(ks): break
        if best and best[0] >= 0.8 * len(ks): return (best[1], best[1] + len(ks))
        return None
    def span_ayat(self, p0, p1): return sorted({self.flat[p][0] for p in range(p0, p1)})
    def identify(self, text, top=30):
        """Free-text search, the baseline way: hyp skeleton -> ayah with the smallest substring edit distance."""
        h = ''.join(skel(w) for w in norm(text).split(' ') if w)
        if len(h) < 3: return None
        cnt = collections.Counter()
        for g in range(len(h) - 2):
            for i in self.tri.get(h[g:g + 3], ()): cnt[i] += 1
        best = None
        for i, _ in cnt.most_common(top):
            a = self.ask[i]; d = sub_dist(h, a) if len(h) <= len(a) else sub_dist(a, h)
            sc = d / max(1, min(len(h), len(a))) - 0.001 * min(len(h), len(a))
            if best is None or sc < best[0]: best = (sc, i)
        return best[1] if best else None

def sub_dist(p, t):
    """Smallest edit distance between p and any substring of t (Sellers)."""
    d = list(range(len(p) + 1)); best = d[-1]
    for c in t:
        prev, d[0] = d[0], 0
        for i in range(1, len(p) + 1):
            cur = d[i]; d[i] = min(d[i] + 1, d[i - 1] + 1, prev + (p[i - 1] != c)); prev = cur
        best = min(best, d[-1])
    return best

def ed(a, b): return lev(a, b)

# ---------- main ----------
# ---------- n2: first-piece normalisation / pad variants ----------
def _logmel_raw(y):
    n, P = len(y), NF // 2; T = n // HOP + 1
    pe = np.zeros(n + 2 * P, np.float32); pe[P] = y[0]; pe[P + 1:P + n] = y[1:] - np.float32(0.97) * y[:-1]
    fr = np.lib.stride_tricks.sliding_window_view(pe, NF)[::HOP][:T] * WINF
    pw = (np.abs(np.fft.rfft(fr, NF)) ** 2).astype(np.float32)
    return np.log(pw @ MEL.T + 5.960464477539063e-8).T
def _norm(x, sl=None):
    z = x if sl is None else x[:, sl]; T = z.shape[1]
    mu = z.mean(1, keepdims=True); sd = np.sqrt(((z - mu) ** 2).sum(1, keepdims=True) / max(1, T - 1)) + 1e-5
    return ((x - mu) / sd).astype(np.float32), mu, sd
O4 = {'stat': None}   # (mu, sd) each (NM,1), set per clip (W) or once (G) by main()
def clip_stats(pieces):
    """per-feature mean/std over the log-mels of all pieces concatenated in time"""
    x = np.concatenate([_logmel_raw(p) for p in pieces], 1); T = x.shape[1]
    mu = x.mean(1, keepdims=True); sd = np.sqrt(((x - mu) ** 2).sum(1, keepdims=True) / max(1, T - 1)) + 1e-5
    return mu, sd
def floor_noise(y, ms=100):
    """the quietest 100 ms of the piece (10 ms hop), as a waveform"""
    w = int(SR * ms / 1000); c = np.concatenate([[0], np.cumsum(y.astype(np.float64) ** 2)])
    st = np.arange(0, max(1, len(y) - w + 1), SR // 100); e = c[np.minimum(st + w, len(y))] - c[st]
    i = int(st[int(np.argmin(e))]); return y[i:i + w].copy()
def feats_var(y, var, padms):
    """returns (features (NM, Tp+T), n_pad_samples). N0 = control (no pad)."""
    pn = int(round(padms * SR / 1000))
    if var in ('W', 'G'):   # o4: first piece normalised with FIXED stats: W = whole-clip (all pieces' real audio) mean/std, G = donor-average mean/std
        mu, sd = O4['stat']; x = _logmel_raw(y); return ((x - mu) / sd).astype(np.float32), 0
    if var == 'N0' or pn == 0: return feats(y), 0
    if var == 'N1':
        x = _logmel_raw(y); xn, mu, sd = _norm(x)
        q = np.argsort(x.sum(0))[:max(1, int(round(0.1 * x.shape[1])))]
        sil = ((x[:, q].mean(1, keepdims=True) - mu) / sd).astype(np.float32)
        return np.concatenate([np.repeat(sil, pn // HOP, 1), xn], 1), pn
    nz = floor_noise(y); pad = np.resize(nz, pn).astype(np.float32)
    x = _logmel_raw(np.concatenate([pad, y]).astype(np.float32)); pf = pn // HOP
    xn, _, _ = _norm(x, slice(pf, None)) if var == 'N2' else _norm(x)
    return xn, pn
def model_lp(M, y, var, padms):
    f, pn = feats_var(y, var, padms)
    l = M.s.run(None, {M.names[0]: f[None], M.names[1]: np.array([f.shape[1]], np.int64)})[0][0]
    if pn: l = l[int(round(l.shape[0] * pn / (len(y) + pn))):]
    return l

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--model', required=True); ap.add_argument('--vocab', required=True)
    ap.add_argument('--quran', required=True); ap.add_argument('--simple', required=True)
    ap.add_argument('--sets', nargs='+', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--limit', type=int, default=0); ap.add_argument('--tag', default='greedy')
    ap.add_argument('--preroll', type=int, default=0, help='100 ms blocks kept from before the voice starts (phone: 0)')
    ap.add_argument('--quiet', type=float, default=0.6, help='seconds of quiet that end a piece (phone: 0.6)')
    ap.add_argument('--dump', default='', help='dir: save each clip piece log-probs (float16 npz) for offline decoders (ctc.py)')
    ap.add_argument('--vmin', type=float, default=0.006, help='VAD minimum block RMS (phone 5.3: 0.006)')
    ap.add_argument('--pgain', type=float, default=None, help='raise each piece to this RMS dBFS before the model (phone 5.3: none)')
    ap.add_argument('--noise', default='', help="'white' or 'babble' (another clip of the sets mixed in) at --snr dB")
    ap.add_argument('--snr', type=float, default=10.0)
    ap.add_argument('--gain', default='-31', help="target speech RMS in dBFS before the VAD (the donated phone clip was -31.4), or 'none'")
    # VAD experiments (defaults = today's phone logic; see vad_pieces)
    ap.add_argument('--kstart', type=float, default=3.0, help='speech starts above floor x kstart (phone: 3)')
    ap.add_argument('--kstay', type=float, default=None, help='stays speech above floor x kstay (phone: = kstart)')
    ap.add_argument('--frise_sp', type=float, default=None, help='floor rise rate on speech blocks (phone: 0.005 always)')
    ap.add_argument('--minvoiced', type=float, default=0.3, help='voiced seconds to keep a piece (phone: 0.3)')
    ap.add_argument('--carry', type=float, default=0.0, help='hold a too-short piece (<= s) for the next one (phone: drop)')
    ap.add_argument('--ovl', type=float, default=0.0, help='5.55 A1-b: at a forced (12 s cap) cut the next piece starts with the last ovl s of the cut one and the words are split by start time (phone 5.54: 0, 5.55: 1.5)')
    ap.add_argument('--mintail', type=float, default=0.0, help='5.55 A1-b: a piece after a forced cut that ends by a pause with < mintail s of new audio does not take the edge words (0 = off)')
    ap.add_argument('--tailmargin', type=float, default=0.15, help='5.55 A1-b: with --mintail, the short piece drops words starting before ovl + this')
    ap.add_argument('--split', type=float, default=1.0, help='5.55 A1-b: seconds before the cut where a word changes owner (a forced-cut piece keeps words starting before its end - split; the next one drops those before ovl - split)')
    ap.add_argument('--cap', type=float, default=12.0, help='longest piece in s (phone: 12)')
    ap.add_argument('--fwin', type=float, default=0.0, help='floor = quietest 100 ms block of the last fwin s (phone: 0 = min/rise tracker)')
    ap.add_argument('--fmin', type=float, default=0.0, help='floor >= quietest block of the last fmin s (phone: 0 = off)')
    ap.add_argument('--fcatch', type=float, default=0.0, help='after this many s of unbroken speech the floor rises at the normal rate (phone: 0 = off)')
    ap.add_argument('--capcut', action='store_true', help='at 12 s cut at the quietest block of the last 2 s (phone: hard cut)')
    ap.add_argument('--merge_empty', type=float, default=0.0, help='a piece that decodes empty (<= s) goes in front of the next (phone: drop)')
    ap.add_argument('--dump_nonempty', action='store_true', help='dump only pieces with text (p1b_port_eval then skips no clip)')
    ap.add_argument('--var', default='N0'); ap.add_argument('--cache', default='', help='baseline lp dir: pieces after the first reuse the baseline log-probs (they are unaffected by a first-piece change)')
    ap.add_argument('--padms', type=float, default=0.0, help='FP experiment: zeros prepended to the model input of the FIRST VAD piece only (output pad frames dropped)')
    ap.add_argument('--threads', type=int, default=0, help='onnxruntime intra-op threads (0: all cores)')
    ap.add_argument('--ids', default='', help='json list of clip ids to run (dev/hold split)')
    ap.add_argument('--slowq', type=float, default=0.0, help='A1: slow piece (< --slow_wps) joins the next one within slowq s of quiet (phone: 0 = off)')
    ap.add_argument('--slow_wps', type=float, default=0.8); ap.add_argument('--tcps', type=float, default=0.0, help='A2: re-decode pieces faster than tcps letters/s time-stretched (phone: 0 = off)')
    ap.add_argument('--ttarget', type=float, default=5.0); ap.add_argument('--tmax', type=float, default=2.0); ap.add_argument('--mcap', type=float, default=12.0)
    a = ap.parse_args()
    Qr = Quran(a.quran, a.simple); M = Model(a.model, a.vocab, a.threads); rnd = random.Random(1)
    os.makedirs(a.out, exist_ok=True)
    clips = []
    for m in a.sets: clips += json.load(open(m, encoding='utf8'))
    if a.limit: clips = clips[:a.limit]
    if a.ids: keep = set(json.load(open(a.ids))); clips = [c for c in clips if c['id'] in keep]
    rows, t0 = [], time.time(); NST = collections.Counter(); FST = collections.Counter()   # FST: forced (12 s cap) cuts
    for c in clips:
        # where the clip is in the Quran
        if 's' in c: i = Qr.idx[(c['s'], c['a'])]; span = (Qr.start[i], Qr.start[i] + len(Qr.ay[i]['k']))
        else: span = Qr.locate(c['text'])
        if not span: rows.append({'id': c['id'], 'set': c['set'], 'skip': 'not located'}); continue
        p0, p1 = span; exp = Qr.fk[p0:p1]; ayat = Qr.span_ayat(p0, p1)
        full = len(ayat) == 1 and p0 == Qr.start[ayat[0]] and p1 - p0 == len(Qr.ay[ayat[0]]['k'])
        ref = Qr.simple[(Qr.ay[ayat[0]]['s'], Qr.ay[ayat[0]]['a'])] if full else norm(c.get('text', ''))
        y, sr = sf.read(c['wav'], dtype='float32')
        if y.ndim > 1: y = y.mean(1)
        assert sr == SR, c['wav']
        raw_lost = not vad_pieces(y)
        if a.gain != 'none':
            r = float(np.sqrt((y * y).mean())) or 1e-9; y = np.clip(y * (10 ** (float(a.gain) / 20) / r), -1, 1).astype(np.float32)
        if a.noise:
            if a.noise == 'white': nz = np.random.RandomState(7).randn(len(y)).astype(np.float32)
            else:
                o = clips[(clips.index(c) + 17) % len(clips)]; nz, _ = sf.read(o['wav'], dtype='float32')
                if nz.ndim > 1: nz = nz.mean(1)
                nz = np.resize(nz, len(y))
            ry = float(np.sqrt((y * y).mean())) or 1e-9; rn = float(np.sqrt((nz * nz).mean())) or 1e-9
            y = np.clip(y + nz * (ry / rn) * 10 ** (-a.snr / 20), -1, 1).astype(np.float32)
        FLG = []; fc0 = FST['forced']; rp, pends = vad_pieces(y, a.preroll, a.quiet, a.vmin, a.pgain, a.kstart, a.kstay, a.frise_sp, a.minvoiced,
                               a.carry, a.capcut, raw=True, fwin=a.fwin, cap_s=a.cap, fmin=a.fmin, fcatch=a.fcatch, ovl=a.ovl, stats=FST, flags=FLG, split=a.split)
        cached = None
        if a.ovl and FST['forced'] > fc0: NST['clip_forced'] += 1   # pieces after a forced cut moved: the baseline log-probs do not fit this clip
        elif a.cache and os.path.exists(os.path.join(a.cache, c['id'] + '.npz')):
            z = np.load(os.path.join(a.cache, c['id'] + '.npz')); cached = [z[k].astype(np.float32) for k in z.files]
        ci = 0
        lps, plen, wdel, held, td, fl = [], [], [], None, time.time(), []
        if a.slowq or a.tcps:
            lps, plen, _ = speed_post(y, rp, pends, M, a.pgain, a.mcap, a.slowq, a.quiet, a.slow_wps, a.tcps, a.ttarget, a.tmax)
            for l, n in zip(lps, plen): wdel += word_delays(l, n, len(M.vocab), M.vocab)
            rp = []
        if a.var == 'W' and rp: O4['stat'] = clip_stats([louder(p, a.pgain) for p in rp])
        elif a.var == 'G': O4['stat'] = tuple(np.array(v, np.float32) for v in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'o4_gstats.json'))))
        for pidx, p in enumerate(rp):
            if held is not None: p = np.concatenate([held, p]); held = None
            pin = louder(p, a.pgain)
            if pidx == 0:
                l = model_lp(M, pin, a.var, a.padms)
                ci = 1 if (cached is not None and M.greedy(l)) else 0
            else:
                eT = -(-(len(pin) // HOP + 1) // 8)
                if cached is not None and ci < len(cached) and cached[ci].shape[0] == eT: l = cached[ci]; ci += 1; NST['cached'] += 1
                else: l = M.logprobs(pin); NST['fresh'] += 1
            if a.merge_empty and not M.greedy(l): held = p[-int(a.merge_empty * SR):]; continue   # decoded empty: in front of the next
            lps.append(l); plen.append(len(p)); fl.append(FLG[pidx] if a.ovl and pidx < len(FLG) else (False, False)); wdel += word_delays(l, len(p), len(M.vocab), M.vocab)
        td = time.time() - td
        fl, drops = short_tail(fl, plen, a.ovl, a.mintail, a.tailmargin)
        texts = [trim_text(l, n, M.vocab, f[0], f[1], a.ovl, a.split, dr) if a.ovl and (f[0] or f[1]) and not (a.slowq or a.tcps) else M.greedy(l) for l, n, f, dr in zip(lps, plen, fl, drops)]
        if a.dump:
            os.makedirs(a.dump, exist_ok=True)
            dl = [l for l, t in zip(lps, texts) if t] if a.dump_nonempty else lps
            np.savez_compressed(os.path.join(a.dump, c['id'] + '.npz'), *[l.astype(np.float16) for l in dl])
        pieces = [p for p in texts if p]
        hyp = ' '.join(pieces)
        pos = recite(pieces, exp)
        # negative: one expected word swapped for another Quran word of about the same length that the matcher must reject
        j = rnd.randrange(len(exp)); cand = None
        for _ in range(200):
            w = Qr.fk[rnd.randrange(len(Qr.fk))]
            if abs(len(w) - len(exp[j])) <= 1 and len(w) >= 2 and not rsame(w, exp[j]): cand = w; break
        neg_exp = exp[:j] + [cand] + exp[j + 1:]; neg = recite(pieces, neg_exp)
        guess = Qr.identify(hyp)
        rows.append({'id': c['id'], 'set': c['set'], 'ref': ref, 'hyp': hyp, 'pieces': len(pieces),
                     'exp': ' '.join(Qr.ay[Qr.flat[p][0]]['w'][Qr.flat[p][1]] for p in range(p0, p1)),
                     'pos': pos, 'neg': neg, 'piece_texts': pieces, 'raw_vad_lost': raw_lost,
                     'plen': [n / SR for n in plen], 'wdel': [round(x, 3) for x in wdel], 'dsec': round(td, 3), 'asec': len(y) / SR, 'neg_j': j, 'neg_w': cand,
                     'cer_e': ed(norm(hyp), ref), 'cer_n': len(ref),
                     'ayat': [[Qr.ay[i]['s'], Qr.ay[i]['a']] for i in ayat],
                     'guess': [Qr.ay[guess]['s'], Qr.ay[guess]['a']] if guess is not None else None,
                     'id_ok': guess is not None and (guess in ayat or Qr.ask[guess] in {Qr.ask[i] for i in ayat})})
        if len(rows) % 25 == 0: print('%d/%d  %.0f s' % (len(rows), len(clips), time.time() - t0), flush=True)
    NST['forced_cuts'] = FST['forced']; json.dump(dict(NST), open(os.path.join(a.out, 'cache_stats.json'), 'w'))
    json.dump(rows, open(os.path.join(a.out, 'rows-%s.json' % a.tag), 'w', encoding='utf8'), ensure_ascii=False)
    summ = summarize(rows); summ['tag'] = a.tag; summ['model'] = a.model; summ['sec'] = round(time.time() - t0)
    json.dump(summ, open(os.path.join(a.out, 'summary-%s.json' % a.tag), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    report(rows, summ, os.path.join(a.out, 'report-%s.html' % a.tag))
    print(json.dumps(summ, ensure_ascii=False))

def summarize(rows):
    out = {}
    for s in sorted({r['set'] for r in rows}) + ['ALL']:
        R = [r for r in rows if (s == 'ALL' or r['set'] == s)]; ok = [r for r in R if 'skip' not in r]
        if not ok: continue
        pw = [v for r in ok for v in r['pos']]                                  # truth: all right
        tp = sum(v == 1 for v in pw)
        nw = [(r['neg'][r['neg_j']]) for r in ok]                               # truth: wrong
        tn = sum(v == 0 for v in nw)
        nrest = [v for r in ok for i, v in enumerate(r['neg']) if i != r['neg_j']]
        out[s] = {'clips': len(ok), 'skipped': len(R) - len(ok),
                  'word_accept_correct_%': round(100 * tp / max(1, len(pw)), 1),       # correct words judged right
                  'word_unreached_%': round(100 * sum(v is None for v in pw) / max(1, len(pw)), 1),
                  'wrong_word_caught_%': round(100 * tn / max(1, len(nw)), 1),           # swapped word flagged
                  'verify_acc_%': round(100 * (tp + tn) / max(1, len(pw) + len(nw)), 1),  # metric (a), balanced-ish
                  'clip_perfect_%': round(100 * sum(all(v == 1 for v in r['pos']) for r in ok) / len(ok), 1),
                  'ayah_id_top1_%': round(100 * sum(r['id_ok'] for r in ok) / len(ok), 1),  # metric (b)
                  'vad_lost_raw_level_%': round(100 * sum(r['raw_vad_lost'] for r in ok) / len(ok), 1),
                  'cer_%': round(100 * sum(r['cer_e'] for r in ok) / max(1, sum(r['cer_n'] for r in ok)), 1)}
    return out

def report(rows, summ, path):
    e = html.escape
    h = ['<!doctype html><meta charset="utf-8"><title>ASR bench %s</title><style>body{font-family:Segoe UI,Tahoma;margin:20px}'
         'table{border-collapse:collapse;margin:10px 0}td,th{border:1px solid #ccc;padding:4px 8px}.ar{direction:rtl;font-size:18px}'
         '.ok{color:#080}.bad{color:#c00;font-weight:bold}.un{color:#999}</style>' % e(summ['tag'])]
    h.append('<h2>Benchmark: %s</h2><p>%s · %s s</p><table><tr><th>set</th>' % (e(summ['tag']), e(summ['model']), summ['sec']))
    keys = list(next(v for k, v in summ.items() if isinstance(v, dict)).keys())
    h.append(''.join('<th>%s</th>' % e(k) for k in keys) + '</tr>')
    for s, v in summ.items():
        if isinstance(v, dict): h.append('<tr><td>%s</td>%s</tr>' % (e(s), ''.join('<td>%s</td>' % v[k] for k in keys)))
    h.append('</table><p>verify_acc = (correct words judged right + swapped words flagged) / all judgments. '
             'Unreached words count as not right.</p><h3>Clips</h3><table><tr><th>id</th><th>expected (green right, red wrong, grey unreached)</th><th>heard</th><th>id</th></tr>')
    for r in rows:
        if 'skip' in r: h.append('<tr><td>%s</td><td colspan=3>%s</td></tr>' % (e(r['id']), e(r['skip']))); continue
        ws = r['exp'].split(' ')
        if len(ws) != len(r['pos']): ws = ['?'] * len(r['pos'])
        cells = ' '.join('<span class="%s">%s</span>' % ({1: 'ok', 0: 'bad', None: 'un'}[v], e(w)) for w, v in zip(ws, r['pos']))
        h.append('<tr><td>%s</td><td class="ar">%s</td><td class="ar">%s</td><td>%s</td></tr>' % (e(r['id']), cells, e(r['hyp']), '✓' if r['id_ok'] else '✗ %s' % r['guess']))
    h.append('</table>')
    open(path, 'w', encoding='utf8').write('\n'.join(h))

if __name__ == '__main__':
    main()
