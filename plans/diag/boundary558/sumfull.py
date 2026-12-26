import sys, pickle, collections
sys.stdout.reconfigure(encoding='utf-8'); R = [r for f in sys.argv[1:] for r in pickle.load(open(f, 'rb'))]; T = (0, 1, 2, 3, 5)
for st in ('R', 'D', 'N', None):
    Z = [r for r in R if st in (None, r['set'])]; 
    if not Z: continue
    om = [(r, k, i) for r in Z for k, i, _ in r['omit']]; ra = [(r, i) for r in Z for i in r['randK']]; ne = [(r, i) for r in Z for i in r['nearK']]
    print('\n==', st or 'ALL', 'words', sum(r['words'] for r in Z), 'min', round(sum(r['sec'] for r in Z) / 60), 'pieces', sum(r['pieces'] for r in Z), 'short tails', sum(r['short'] for r in Z), '| cuts', sum(r['cut_n'] for r in Z), 'checked', len(om), dict(collections.Counter(k for _, k, _ in om)), '| swaps', len(ra), len(ne))
    print('rule | right words: red yellow unjudged | NOT caught: omitted, random swap, near swap | omitted asked in the earlier piece')
    for v in ['old'] + ['C%d' % t for t in T] + ['B'] + ['BC%d' % t for t in T]:
        c = collections.Counter(r['pos'][v].get(i) for r in Z for i in range(r['words'])); b = '_B' if v[0] == 'B' else '_old'
        print('%-4s' % v, c[0], c[2], c[None], '|', sum(r['neg'][v].get(i) == 1 for r, k, i in om), sum(r['rand'][v].get(i) == 1 for r, i in ra), sum(r['near'][v].get(i) == 1 for r, i in ne), '|', sum(i in r['neg'][b] for r, k, i in om), sum(i in r['rand'][b] for r, i in ra), sum(i in r['near'][b] for r, i in ne))
