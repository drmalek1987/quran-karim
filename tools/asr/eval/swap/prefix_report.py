# 5.55 A1-e: tables from prefix_eval.py raw records. Usage: py -3.11 -X utf8 -I prefix_report.py <label> <raw.json> <rows-s.json> <out_prefix>
import sys, os, json, collections
H = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, H); sys.path.insert(0, os.path.dirname(H))
import bench, prefix_rule
label, raw, rowsf, outp = sys.argv[1:5]
R = json.load(open(raw, encoding='utf8')); rows = {r['id']: r for r in json.load(open(rowsf, encoding='utf8')) if 'skip' not in r}
VAR = ['app', 'P', 'Pb', 'Pe', 'Pbe']; U = 1.0
def pct(a, b): return '%.2f' % (100 * a / b) if b else '-'
def status(rec, k, mode):
    if mode == 'rl': return 'R' if rec['rl'][k] == 1 else 'W'
    if rec['cu'][k] == 1: return 'R'
    m = rec['M'].get(str(k), rec['M'].get(k)); return 'U' if (m is not None and m < U) else 'W'
res = {'label': label}; md = []
def P(s=''): md.append(s); print(s)
P('#### %s: standard bench' % label)
P('| variant | matcher | right words judged right % | false red % (wrong or unsure) | false red words | neg word caught % (wrong or unsure) |')
P('|---|---|---|---|---|---|')
for var in VAR:
    for mode, name in (('rl', 'rLocal no CTC'), ('cu', 'ctc_up'), ('cuU', 'ctc_up + unsure')):
        tot = bad = nn = nc = 0
        for x in R:
            if x['kind'] == 'pos':
                for k in range(x['n']): tot += 1; bad += (status(x['rec'][var], k, 'cu' if mode == 'cuU' else mode) if mode != 'cu' else ('R' if x['rec'][var]['cu'][k] == 1 else 'W')) != 'R'
            elif x['kind'] == 'neg':
                k = x['j']; nn += 1; nc += (status(x['rec'][var], k, 'cu' if mode == 'cuU' else mode) if mode != 'cu' else ('R' if x['rec'][var]['cu'][k] == 1 else 'W')) != 'R'
        P('| %s | %s | %s | %s | %d / %d | %s |' % (var, name, pct(tot - bad, tot), pct(bad, tot), bad, tot, pct(nc, nn)))
        res.setdefault('standard', {}).setdefault(var, {})[mode] = {'right_pct': 100 * (tot - bad) / tot, 'false_red': bad, 'words': tot, 'neg_caught_pct': 100 * nc / nn, 'neg_n': nn}
# ---- new false reds (cuU: app R -> P/Pb not R) ----
P(); P('#### %s: NEW false reds (word judged right by app, not right by variant; ctc_up + unsure)' % label)
newfr = {v: [] for v in VAR[1:]}
for x in R:
    if x['kind'] != 'pos': continue
    r = rows[x['id']]; ex = r['exp'].split(); ref = r['ref'].split(); heard = ' '.join(r['piece_texts']).split()
    for k in range(x['n']):
        if status(x['rec']['app'], k, 'cu') != 'R': continue
        for var in VAR[1:]:
            if status(x['rec'][var], k, 'cu') != 'R':
                cand = [h for h in heard if prefix_rule.fires(h, ex[k], 4 if 'b' in var[1:] else 0, var.endswith('e'))]
                newfr[var].append({'id': x['id'], 'set': x['set'], 'k': k, 'exp': ex[k], 'ref': ref[k] if len(ref) == len(ex) else None, 'heard_candidates': cand[:4], 'ref_eq_exp': (ref[k] == ex[k]) if len(ref) == len(ex) else None})
for var in VAR[1:]:
    L = newfr[var]; P('%s: %d new false-red words (ref==exp: %d, ref!=exp (reader said another word): %d, unknown: %d)' % (var, len(L), sum(e['ref_eq_exp'] is True for e in L), sum(e['ref_eq_exp'] is False for e in L), sum(e['ref_eq_exp'] is None for e in L)))
    if len(L) <= 40:
        for e in L: P('  - %s k=%d exp=%s ref=%s heard~%s' % (e['id'], e['k'], e['exp'], e['ref'], e['heard_candidates']))
res['new_false_reds'] = newfr
# ---- catch: sw (5b) and px ----
def catch_table(kind, title, groups):
    P(); P('#### %s: %s' % (label, title)); items = [x for x in R if x['kind'] == kind]
    P('| group | n | ' + ' | '.join('%s %s' % (v, m) for v in VAR for m in ('rLocal', 'ctc_up')) + ' |'); P('|---|---|' + '---|' * 2 * len(VAR))
    out = {}
    for g, f in groups:
        S = [x for x in items if f(x['item'])]
        if not S: continue
        cells = []; o = {'n': len(S)}
        for var in VAR:
            a = sum(status(x['rec'][var], x['j'], 'rl') != 'R' for x in S); b = sum(x['rec'][var]['cu'][x['j']] != 1 for x in S); c = sum(status(x['rec'][var], x['j'], 'cu') != 'R' for x in S)
            cells += [pct(a, len(S)), pct(b, len(S))]; o[var] = {'rl': 100 * a / len(S), 'cu': 100 * b / len(S), 'cuU': 100 * c / len(S)}
        out[g] = o; P('| %s | %d | %s |' % (g, len(S), ' | '.join(cells)))
    res[kind] = out
catch_table('sw', '5b swap items (accepted by loose rSame; % caught)', [('ALL', lambda i: True), ('P4 pairs', lambda i: i['cls'] == 'P4'), ('P8-extra', lambda i: i['cls'] == 'P8x')])
catch_table('px', 'prefix swap items (% caught)', [('ALL', lambda i: True), ('norm len >= 4', lambda i: i['long']), ('norm len 3', lambda i: not i['long'])]
            + [('first letter %s' % c, (lambda c: lambda i: i['cls'][0] == c)(c)) for c in 'يتنا'] + [('set ' + s, (lambda s: lambda i: i['set'] == s)(s)) for s in sorted({x['set'] for x in R if x['kind'] == 'px'})])
json.dump(res, open(outp + '.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1); open(outp + '.md', 'w', encoding='utf8').write('\n'.join(md))
