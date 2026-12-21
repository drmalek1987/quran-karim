# 5.55 A1-e step 2: old (today's app) vs new (edited app.js, prefix swap = verdict 2 / yellow). Usage: py -3.11 -X utf8 -I prefix_report2.py <label> <raw.json> <rows-s.json> <out.json>
import sys, json, collections
label, raw, rowsf, outp = sys.argv[1:5]
R = json.load(open(raw, encoding='utf8')); rows = {r['id']: r for r in json.load(open(rowsf, encoding='utf8')) if 'skip' not in r}
VAR = ['old', 'new']; U = 1.0
def fin(rec, k):
    """final verdict as the app shows it: R right (1), U yellow (2: rLocal prefix / CTC margin < 1), W red (0)"""
    c = rec['cu'][k]
    if c == 1: return 'R'
    if c == 2: return 'U'
    m = rec['M'].get(str(k), rec['M'].get(k)); return 'U' if (m is not None and m < U) else 'W'
def pct(a, b): return '%.2f' % (100 * a / b) if b else '-'
res = {'label': label}; md = []
def P(s=''): md.append(s); print(s)
P('#### %s: right words (false red = shown RED v==0; false unsure = yellow; wrong-or-unsure = either)' % label)
P('| variant | words | right % | false RED (v==0) | false unsure (yellow) | wrong or unsure | neg caught (red or yellow) % | neg caught RED % |'); P('|---|---|---|---|---|---|---|---|')
new_fr = []
for var in VAR:
    c = collections.Counter(); nn = ncu = ncw = 0
    for x in R:
        if x['kind'] == 'pos':
            for k in range(x['n']): c[fin(x['rec'][var], k)] += 1
        elif x['kind'] == 'neg':
            f = fin(x['rec'][var], x['j']); nn += 1; ncu += f != 'R'; ncw += f == 'W'
    tot = sum(c.values()); res[var] = {'words': tot, 'right': c['R'], 'red': c['W'], 'yellow': c['U'], 'neg_n': nn, 'neg_caught_pct': 100 * ncu / nn, 'neg_caught_red_pct': 100 * ncw / nn}
    P('| %s | %d | %s | %d | %d | %d | %s | %s |' % (var, tot, pct(c['R'], tot), c['W'], c['U'], c['W'] + c['U'], pct(ncu, nn), pct(ncw, nn)))
# yellow words: which are new
for x in R:
    if x['kind'] != 'pos': continue
    r = rows[x['id']]; ex = r['exp'].split(); ref = r['ref'].split()
    for k in range(x['n']):
        if fin(x['rec']['old'], k) == 'R' and fin(x['rec']['new'], k) != 'R':
            new_fr.append({'id': x['id'], 'k': k, 'exp': ex[k], 'ref': ref[k] if len(ref) == len(ex) else None, 'now': fin(x['rec']['new'], k), 'ref_eq_exp': (ref[k] == ex[k]) if len(ref) == len(ex) else None})
        if fin(x['rec']['old'], k) == 'W' and fin(x['rec']['new'], k) == 'W': pass
red_up = [(x['id'], k) for x in R if x['kind'] == 'pos' for k in range(x['n']) if fin(x['rec']['old'], k) != 'W' and fin(x['rec']['new'], k) == 'W']
red_dn = [(x['id'], k) for x in R if x['kind'] == 'pos' for k in range(x['n']) if fin(x['rec']['old'], k) == 'W' and fin(x['rec']['new'], k) != 'W']
P('words turned right->yellow/red by the rule: %d (ref==exp: %d, ref!=exp: %d, unknown: %d); new RED words: %d; red -> not red: %d' % (len(new_fr), sum(e['ref_eq_exp'] is True for e in new_fr), sum(e['ref_eq_exp'] is False for e in new_fr), sum(e['ref_eq_exp'] is None for e in new_fr), len(red_up), len(red_dn)))
for e in new_fr: P('  - %s k=%d exp=%s ref=%s -> %s' % (e['id'], e['k'], e['exp'], e['ref'], e['now']))
res['turned'] = new_fr; res['new_red'] = red_up; res['red_to_notred'] = red_dn
def catch(kind, title, groups):
    P(); P('#### %s: %s (%% caught = red or yellow; red-only in brackets)' % (label, title)); items = [x for x in R if x['kind'] == kind]; out = {}
    P('| group | n | old | new |'); P('|---|---|---|---|')
    for g, f in groups:
        S = [x for x in items if f(x['item'])]
        if not S: continue
        cells = []; o = {'n': len(S)}
        for var in VAR:
            a = sum(fin(x['rec'][var], x['j']) != 'R' for x in S); h = sum(fin(x['rec'][var], x['j']) == 'W' for x in S)
            cells.append('%s (%s)' % (pct(a, len(S)), pct(h, len(S)))); o[var] = {'caught': 100 * a / len(S), 'red': 100 * h / len(S)}
        out[g] = o; P('| %s | %d | %s | %s |' % (g, len(S), cells[0], cells[1]))
    res[kind] = out
catch('sw', '5b swap items', [('ALL', lambda i: True), ('P4 pairs', lambda i: i['cls'] == 'P4'), ('P8-extra', lambda i: i['cls'] == 'P8x')])
catch('px', 'prefix swap items', [('ALL', lambda i: True), ('norm len >= 4', lambda i: i['long']), ('norm len 3', lambda i: not i['long'])] + [('first letter ' + c, (lambda c: lambda i: i['cls'][0] == c)(c)) for c in 'يتنا'])
json.dump(res, open(outp, 'w', encoding='utf8'), ensure_ascii=False, indent=1); open(outp.replace('.json', '.md'), 'w', encoding='utf8').write('\n'.join(md))
