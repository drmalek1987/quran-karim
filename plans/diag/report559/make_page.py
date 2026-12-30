# Builds index.html (one file, pictures inside) for the owner: study, alternatives, numbers, conflicts, questions. usage: py -3.11 -X utf8 make_page.py
import json, base64, subprocess, os
H = os.path.dirname(os.path.abspath(__file__)); os.chdir(H)
N = json.load(open('numbers.json', encoding='utf8')); S = json.load(open('study.json', encoding='utf8'))
ar = lambda x: str(x).translate(str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩'))
def pic(n, cap):
    j = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'shots/{n}.png', '-vf', 'scale=430:-1', '-q:v', '5', '-f', 'mjpeg', '-'], capture_output=True, check=True).stdout
    return f'<figure><img loading="lazy" alt="{cap}" src="data:image/jpeg;base64,{base64.b64encode(j).decode()}"><figcaption>{cap}</figcaption></figure>'
def strip(*p): return '<div class="strip">' + ''.join(pic(*x) for x in p) + '</div>'
link = lambda u, t: f'<a href="{u}">{t}</a>'
def urls(i): return '، '.join(link(u, f'دليل {ar(k + 1)}') for k, u in enumerate(dict.fromkeys(x['url'] for x in [S[i][c] for c in 'abcdef'] if x['verified'])))
ST = json.load(open('study_ar.json', encoding='utf8'))
study = ''.join(f'<tr><th>{r["app"]}<small>{r["rate"]}</small></th><td>{r["does"]}</td><td>{r["take"]}</td><td>{r["avoid"]}</td><td>{urls(r["i"])}</td></tr>' for r in ST)
states = [('none', 'بلا أخطاء'), ('two', 'خطآن'), ('many', '٢٥ خطأ'), ('unsure', 'غير مؤكدة فقط'), ('left', 'جلسة قصيرة فيها كلمات لم تُسمع')]
def cell(V, s, k): o = N[f'{V}-{s}']['open']; return ar(o[k]) + ('٪' if k == 'mushafSeen' else '')
nums = ''.join(f'<tr><th>{t}</th>' + ''.join(f'<td>{cell(V, s, "height")}</td><td>{cell(V, s, "words")}</td><td>{cell(V, s, "mushafSeen")}</td>' for V in 'ABC') + '</tr>' for s, t in states)
types = open('types_block.html', encoding='utf8').read() if os.path.exists('types_block.html') else '<p>القياس لم ينتهِ.</p>'
body = open('page_body.html', encoding='utf8').read()
rep = {'M1': strip(('M-many-1line', '١. بعد التسميع: سطر واحد'), ('M-many-2open', '٢. الضغط على السطر: الملخّص (C)'), ('M-many-3word', '٣. الضغط على «خطأ»: كلماته على المصحف (B)'), ('M-many-5ob', '٤. بعد ثلاثة اعتراضات: ٨١٪ صارت ٨٣٪')),
  'M2': strip(('M-none-2open', 'لم يظهر خطأ'), ('M-two-2open', 'خطآن'), ('M-unsure-3word', 'غير المؤكدة: بلا زر اعتراض'), ('M-left-3word', 'لم تُسمع'), ('M-two-dark-5ob', 'داكن: بعد اعتراض واحد'), ('M-two-dark-6undo', 'داكن: التراجع'), ('M-two-en-5ob', 'الإنجليزية'), ('M-many-en-320-3word', 'شاشة ٣٢٠')),
  'STUDY': study, 'NUMS': nums, 'TYPES': types, 'QS': open('questions.txt', encoding='utf8').read(),
  'ALT': strip(('B-two-1line', 'السطر المختصر، واحد في البدائل الثلاثة'), ('A-two-2open', 'A: قائمة'), ('B-two-2open', 'B: أزرار الأنواع (الموصى به)'), ('C-two-2open', 'C: بطاقة فوق الصفحة')),
  'MANY': strip(('A-many-2open', 'A مع ٢٥ خطأ'), ('B-many-2open', 'B مع ٢٥ خطأ'), ('C-many-2open', 'C مع ٢٥ خطأ')),
  'BST': strip(('B-none-2open', 'بلا أخطاء'), ('B-two-3word', 'خطآن: بعد الضغط على «خطأ»'), ('B-many-3word', '٢٥ خطأ: التنقل بين المواضع'), ('B-unsure-2open', 'غير مؤكدة فقط'), ('B-left-2open', 'جلسة قصيرة فيها كلمات لم تُسمع')),
  'BMODE': strip(('B-two-dark-2open', 'الوضع الداكن'), ('B-two-en-2open', 'الإنجليزية'), ('B-many-dark-en-3word', 'داكن وإنجليزية'), ('B-many-en-320', '') if False else ('B-two-child-2open', 'عبارة الطفل'), ('B-two-dark-4share', '«شارك»: داكن'), ('B-two-en-4share', '«شارك»: إنجليزية')),
  'AST': '<details><summary>حالات A وC الباقية</summary>' + strip(*[(f'{V}-{s}-2open', f'{V}: {t}') for V in 'AC' for s, t in states if s not in ('two', 'many')]) + '</details>'}
for k, v in rep.items(): body = body.replace('{{' + k + '}}', v)
open('index.html', 'w', encoding='utf8').write(body); print(len(body) // 1024, 'KB', '{{' in body)
