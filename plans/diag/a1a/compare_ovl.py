# usage: compare_ovl.py <variant tag, e.g. ovl1.5> [more tags]   compares n2_runs/{main,donors}_<tag> with {main,donors}_N0_0 (5.54)
import json, sys
R = 'D:/Quran App/quran-karim/plans/diag/a1a/n2_runs/'
L = lambda f: json.load(open(R + f, encoding='utf8'))
def row(st, tag):
    s = L('%s_%s/summary-s.json' % (st, tag))['ALL']; c = L('catch_%s_%s.json' % (st, tag)); p = c['positives']['ALL']
    r = dict(accept=s['word_accept_correct_%'], caught=s['wrong_word_caught_%'], perfect=s['clip_perfect_%'], cer=s['cer_%'], id1=s['ayah_id_top1_%'],
             falsered='%d/%d=%.2f%%' % (p['red_B'], p['words'], 100 * p['red_B'] / p['words']))
    for k, v in c.items():
        if k.startswith('neg_'): a = v.get('ALL') or {}; r[k] = a.get('caught_pct_B', '%d/%d' % (sum(x['caught_B'] for x in v.values()), sum(x['negatives'] for x in v.values())))
    r['retasy_wrong_flagged'] = c['ho_retasy_wrong_real']['clips_flagged_B']
    return r
for st in ('main', 'donors'):
    rows = {t: row(st, t) for t in ['N0_0'] + sys.argv[1:]}
    print('==', st)
    for k in rows['N0_0']: print('  %-28s' % k + ' '.join('%s=%-14s' % (t, r.get(k)) for t, r in rows.items()))
