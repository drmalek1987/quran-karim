import sys, pickle, collections
sys.stdout.reconfigure(encoding='utf-8')
R = [r for f in sys.argv[1:] for r in pickle.load(open(f, 'rb'))]; VAR = [v for v in R[0]['pos'] if v[0] != '_']
for st in ('R', 'D', None):
    Z = [r for r in R if st in (None, r['set'])]; n = sum(r['words'] for r in Z)
    if not n: continue
    print('\n==', st or 'ALL', len(Z), 'streams', n, 'words', round(sum(r['sec'] for r in Z) / 60), 'min | pieces', sum(len(r['pieces']) for r in Z), 'forced', sum(p[1] for r in Z for p in r['pieces']), 'short tails', sum(p[3] for r in Z for p in r['pieces']))
    kinds = sorted({c[0] for r in Z for c in r['cuts']}); N = collections.Counter(c[0] for r in Z for c in r['cuts']); print('rule | red / yellow / not judged on right words | omitted words shown GREEN:', dict(N))
    for v in VAR:
        c = collections.Counter(r['pos'][v].get(i) for r in Z for i in range(r['words'])); g = collections.Counter(k[0] for r in Z for k in r['cuts'] if r['neg'][v].get(k[1]) == 1); red = collections.Counter(k[0] for r in Z for k in r['cuts'] if r['neg'][v].get(k[1]) == 0)
        print('%-4s' % v, c[0], c[2], c[None], '| green', sum(g.values()), dict(g), '| red', sum(red.values()))
