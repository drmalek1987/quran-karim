# 5.55 A1-e experiment: Python twin of the "prefix swap" P-rule (web/app.js is NOT edited). Needs strict.py (today's rSim = P8 strict).
# P-rule: on norm()'d words h, e (before the skeleton strip): both start with a letter of S = {ي ت ن ا}, first letters differ, and the
# rests h[1:], e[1:] are the same word by today's rSame on their skeletons -> NOT the same word (rSim 2).
# P-rule-b: the same, only when both words have >= 4 letters after norm.
import sys, os
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); sys.path.insert(0, os.path.dirname(H))
import bench, strict
S = 'يتنا'
_strict = strict.make_rsame(strict.VARIANTS['P8']); _loose = strict.make_rsame(set())
def fires(h, e, minlen=0, exact=False):
    nh, ne = bench.norm(h), bench.norm(e)
    if not nh or not ne or nh[0] not in S or ne[0] not in S or nh[0] == ne[0]: return False
    if minlen and (len(nh) < minlen or len(ne) < minlen): return False
    rh, re_ = bench.skel(nh[1:]), bench.skel(ne[1:])
    if exact and (nh == ne[1:] or ne == nh[1:]): return False
    return bool(rh) and bool(re_) and ((rh == re_) if exact else _strict(rh, re_))
def rsim(h, e, variant='app'):
    """heard word h, expected word e (raw or normalised): 1 same, 0 not, 2 = similar only through a pair swap / prefix swap"""
    a, b = bench.skel(h), bench.skel(e)
    if not a or not b: return 0
    if a != b and not _strict(a, b): return 2 if _loose(a, b) else 0
    if True:
        if variant != 'app' and fires(h, e, 4 if 'b' in variant[1:] else 0, variant.endswith('e')): return 2
        return 1
    return 0
