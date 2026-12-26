// Runs in the page, after the app's own showHifzLog: moves the app's own nodes (their handlers stay) into layout A, B or C. A trial only; web/ is not changed.
window.__arr = view => {
  const V = window.__V; if (!V) return;
  const go0 = view.querySelector('#hzWardGo'), $ = s => view.querySelector(s), $$ = s => [...view.querySelectorAll(s)], el = h => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
  const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]), cnt = (n, f) => arCount(n, f);
  const svg = p => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>', I = {
    set: svg('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h9M17 18h3"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="18" r="2"/>'), go: svg('<path d="M15 6l-6 6 6 6"/>'),
    help: svg('<circle cx="12" cy="12" r="9"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.3-2.7 4M12 17.3v.1"/>'), book: go0 ? go0.querySelector('svg').outerHTML : '' };
  const W = hzWard(), hl = $('.hl'), due = $('#hzDue'), free = $('#hzCard'), nav = $('.hz-nav'), res = $('#hzResume'), last = $('.tc-last'), fold = $('#hlFold').closest('section'), go = $('#hzWardGo');
  const rows = $$('.hl-due'), way = $('.hz-wway'), rand = $('.hz-wrand'), daily = $('#hzDaily').closest('.hz-row'), pass = $('#hzPass').closest('.hz-row'), passh = $('.hz-passh'), passw = $('.hz-passw'), enough = $('.hz-enough'), prog = $('#hzProgLine'), more = $('#hzMoreGo');
  if (V === 'A') {   // the same page in another order, the explanations folded
    hl.insertBefore(due, free); const f = el('<details class="rv-exp"><summary>' + I.help + 'شرح ورد المراجعة</summary></details>'); [passh, enough].forEach(x => x && f.append(x)); pass.after(f); return;
  }
  // ---- B and C share the ward card, the rows and the settings sheet
  const PG = ['صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة'], RB = ['ربع واحد', 'ربعان', 'أرباع', 'ربعًا'], SR = ['سورة واحدة', 'سورتان', 'سور', 'سورة'];
  const nr = W.list.filter(x => x.kind !== 's').length, ns = W.list.length - nr, what = [nr && cnt(nr, RB), ns && cnt(ns, SR)].filter(Boolean).join(' و'), all = W.done + W.list.length, rnd = way && way.querySelector('.on').dataset.ww === 'r';
  const card = el('<section class="rv-card" aria-labelledby="rvH"><div class="rv-top"><h3 id="rvH">ورد اليوم</h3><button type="button" class="rv-ib" id="rvSet" aria-label="إعدادات الورد">' + I.set + '</button></div></section>');
  if (W.list.length) {
    card.append(el('<p class="rv-big"><b>' + (W.done ? 'بقي ' : '') + cnt(W.pages, PG) + '</b><span>' + what + '</span></p>'));
    if (W.done) card.append(el('<div class="rv-pr"><i role="progressbar" aria-valuemin="0" aria-valuemax="' + all + '" aria-valuenow="' + W.done + '"><u style="width:' + 100 * W.done / all + '%"></u></i><small>أتممتَ ' + AR(W.done) + ' من ' + AR(all) + '</small></div>'));
    go.innerHTML = I.book + (W.done ? 'تابع المراجعة' : 'ابدأ المراجعة'); go.className = 'rv-main'; card.append(go);
    if (rnd) card.append(el('<p class="rv-warn">اخترت «اختبار عشوائي»: لا يخرج الربع من الورد حتى تُسمَّع آياته كلها.</p>'));
  } else if (W.done) { card.append(el('<p class="rv-big ok" role="status"><b>أتممتَ ورد اليوم ✓</b></p>')); if (more) { more.className = 'rv-sec'; card.append(more); } }
  else card.append(el('<p class="rv-big"><b>لا مراجعة اليوم</b><span>' + (Object.keys(JSON.parse(localStorage.getItem('q.hzSched') || '{}')).length ? 'لم يحن موعد شيء من محفوظك' : 'اختبر ما تحفظه من «اختبار حر». يدخل الربع في وردك إذا بلغت ٨٠٪.') + '</span></p>'));
  const box = el('<div class="rv-rows"></div>');
  rows.forEach(r => {   // the whole row is the button; the exceptions only are written on it
    const id = r.querySelector('button').dataset.test, x = W.list.find(y => y.id === id), nm = r.querySelector('b').textContent, sn = QURAN.s[x.s - 1][0], b = r.querySelector('button');
    const sub = x.kind === 's' ? '' : sn + ' · من الآية ' + AR(x.a), tag = x.lf ? 'بقي ' + cnt(x.lf.left.length, ['آية', 'آيتان', 'آيات', 'آية']) : x.sc != null && x.sc < +$('#hzPass').value ? 'آخر نتيجة ' + AR(x.sc) + '٪' : '';
    b.className = 'rv-row'; b.innerHTML = '<span><b>' + nm + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span>' + (tag ? '<em>' + tag + '</em>' : '') + I.go; box.append(b);
    const stk = r.nextElementSibling; if (stk && stk.classList.contains('hz-stk')) { stk.querySelector('span').textContent = 'تعثّر هذا الربع ٣ أيام متتالية أو أكثر. ماذا تريد؟'; stk.className = 'rv-stk'; box.append(stk); }
  });
  const wait = W.late ? el('<p class="rv-wait">' + 'ينتظر الأيام القادمة: ' + AR(W.late) + (W.over ? '، منها ' + AR(W.over) + (W.over === 1 ? ' متأخر' : ' متأخرة') : '') + '</p>') : null;
  let al = null; if (enough) { const N = hzEnough(); al = el('<div class="rv-al"><span>وردك أقل مما يكفي لمراجعة محفوظك كله في ٣٠ يومًا.</span><button type="button">اجعله تلقائيًا</button></div>'); al.querySelector('button').onclick = () => { const s = document.getElementById('hzDaily'); s.value = '0'; s.dispatchEvent(new Event('change')); }; }
  const sheet = (id, title, kids) => { const d = el('<div class="rv-back" id="' + id + '" hidden><div class="rv-sheet" role="dialog" aria-modal="true" aria-label="' + title + '"><div class="rv-top"><h3>' + title + '</h3><button type="button" class="rv-ib" aria-label="إغلاق">✕</button></div></div></div>'), s = d.firstChild; kids.forEach(k => k && s.append(k));
    const close = () => { d.hidden = true; window.__open = ''; }; d.onclick = e => { if (e.target === d) close(); }; s.querySelector('.rv-ib').onclick = close; d.hidden = window.__open !== id; hl.append(d); return () => { d.hidden = false; window.__open = id; }; };
  const setg = (row, note) => { const g = el('<div class="rv-set"></div>'); g.append(row); (Array.isArray(note) ? note : [note]).forEach(n => { if (!n) return; if (typeof n === 'string') n = el('<p class="hint">' + n + '</p>'); g.append(n); }); return g; };
  // the four marks as a connected button group over the app's own select
  const ps = $('#hzPass'), grp = el('<div class="rv-grp" role="group" aria-label="نسبة الإتقان">' + [...ps.options].map(o => '<button type="button" aria-pressed="' + o.selected + '" data-v="' + o.value + '">' + o.textContent + '</button>').join('') + '</div>'); grp.querySelectorAll('button').forEach(b => { b.onclick = () => { ps.value = b.dataset.v; ps.dispatchEvent(new Event('change')); }; }); ps.hidden = true; pass.append(grp); pass.classList.add('col'); daily.classList.add('col');
  if (way) way.classList.add('rv-grp'); const wr = way ? el('<div class="hz-row hz-daily col"><span>طريقة الاختبار</span></div>') : null; if (wr) wr.append(way);
  passh.textContent = 'إذا بلغتها انتقل الربع إلى موعده التالي، وإلا بقي في وردك وعاد إليك غدًا.';
  const openSet = sheet('rvS1', 'إعدادات الورد', [setg(daily, 'التلقائي يوزّع محفوظك على ٣٠ يومًا. ولا يُقطع الربع، فقد يزيد الورد قليلًا على ما اخترت.'), setg(pass, [passh, passw]), wr && setg(wr, rand)]);
  const rules = el('<ul class="rv-rules"><li>لكل ربع موعد: بعد ١ ثم ٣ ثم ٧ ثم ١٤ ثم ٣٠ يومًا.</li><li>إذا بلغت نسبة الإتقان انتقل إلى موعده التالي، و٩٠٪ أو أكثر تُطيل الفاصل.</li><li>وما دونها يبقى في وردك ويعود غدًا، فإن كثر المتعثّر وُزّع على أيام.</li><li>لا يمر على محفوظك أكثر من ٣٠ يومًا بلا مراجعة ما دمت تُتم وردك «التلقائي».</li><li>تدخل السورة «السور المراجعة» إذا راجعت ٨٠٪ من كلماتها وكان الصواب ٨٠٪ أو أكثر.</li></ul>'), openHelp = sheet('rvS3', 'كيف يعمل الورد؟', [rules]);
  card.querySelector('#rvSet').onclick = openSet; fold.querySelector('.hint').remove();
  const link = (t, s, f) => { const b = el('<button type="button" class="rv-row"><span><b>' + t + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</span>' + I.go + '</button>'); b.onclick = f; return b; };
  fold.classList.add('rv-fold'); free.querySelector('h3').remove(); free.querySelectorAll('.hz-way').forEach(x => x.classList.add('rv-grp'));
  if (V === 'B') {
    const openFree = sheet('rvS2', 'اختبار حر', [free]), g = el('<div class="rv-rows"></div>'); g.append(link('اختبار حر', 'سورة أو جزء أو آيات تختارها', openFree)); g.append(link('كيف يعمل الورد؟', '', openHelp));
    due.replaceWith(card); [al, prog, box.children.length && box, wait, last, g, fold].forEach(x => x && hl.append(x)); if (last) last.classList.add('rv-last');
  } else {
    const T = window.__tab || 'w', tabs = el('<div class="rv-grp rv-tabs" role="tablist">' + [['w', 'ورد اليوم'], ['f', 'اختبار حر'], ['m', 'محفوظي']].map(t => '<button type="button" role="tab" aria-selected="' + (t[0] === T) + '" aria-pressed="' + (t[0] === T) + '" data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>');
    tabs.querySelectorAll('button').forEach(b => { b.onclick = () => { window.__tab = b.dataset.t; window.__again(); }; }); due.remove(); (res || nav).after(tabs);
    const P = { w: [card, al, prog, box, wait, link('كيف يعمل الورد؟', '', openHelp)], f: [free, last], m: [fold] }; [free, fold, last].forEach(x => x && x.remove()); P[T].forEach(x => x && hl.append(x));
  }
};
