# 5.54 A5: rLocal jobs (piece texts + expected span) of the CORRECT recitations in a bench mode dir (as fr_dump.py builds them).
# Usage: a5_jobs.py <mode dir with rows-s.json> <out jobs json>
import sys, os, json, tempfile, shutil
QT = 'D:/Quran App/qtrain'; QK = 'D:/Quran App/quran-karim'; EV = QK + '/tools/asr/eval'
sys.path.insert(0, EV)
od, outp = sys.argv[1:3]
rowsf = os.path.join(od, 'rows-s.json')
P = QT + '/gpu-train/phone_f1s9w5/gate'
_t = os.path.join(tempfile.mkdtemp(), 'rows.json'); shutil.copy(rowsf, _t)
sys.argv = ['x', _t, os.path.join(od, 'lp'), P + '/model.json', QT + '/eval/quran_words.json', QK + '/data/quran-simple-search.json', '-', '3', '4', '1']
import p1b_verify as V
rows = json.load(open(rowsf, encoding='utf8')); fw = [V.ay[i]['w'][j] for i, j in V.flat]
jobs = []
for r in rows:
    if 'skip' in r: continue
    p0 = V.span_of(r)
    if p0 is None: continue
    jobs.append({'id': r['id'], 'H': r['piece_texts'], 'E': [fw[p0 + k] for k in range(len(r['pos']))]})
json.dump(jobs, open(outp, 'w', encoding='utf8'), ensure_ascii=False)
print(len(jobs), 'jobs')
