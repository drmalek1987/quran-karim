# reads the rows of level559.py: accuracy per condition, and per estimated SNR / level bucket, and the false alarms of candidate limits
import sys, json, collections as C
R = [r for f in sys.argv[1:] for r in json.load(open(f))]
def acc(v): return round(100 * sum(r['ok'] for r in v) / max(1, sum(r['n'] for r in v)), 1)
g = C.defaultdict(list)
for r in R: g[(r['c'], r['g'], r['snr'])].append(r)
med = lambda v: sorted(v)[len(v) // 2] if v else None
for k, v in g.items(): print(k, 'clips', len(v), 'words ok %', acc(v), '| speech dB', med([r['L']['sp'] for r in v if r['L']['sp'] is not None]), 'floor', med([r['L']['fl'] for r in v]), 'SNRfl', med([r['L']['sp'] - r['L']['fl'] for r in v if r['L']['sp'] is not None]), 'no speech', sum(r['L']['sp'] is None for r in v))
print('by estimated SNR (speech p80 - floor)')
b = C.defaultdict(list)
for r in R: b[-99 if r['L']['sp'] is None else min(60, int((r['L']['sp'] - r['L']['fl']) // 3 * 3))].append(r)
for k in sorted(b): print(k, len(b[k]), acc(b[k]))
