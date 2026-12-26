(function () {
  "use strict";

  var Q = window.QURAN;
  // The text marks open dammatan with U+065E, which Amiri Quran lacks (it showed as a box); Unicode's own code for it is U+08F1.
  Q.t = Q.t.map(function (su) { return su.map(function (t) { return t.replace(/\u065E/g, "\u08F1"); }); });
  var view = document.getElementById("view");
  var titleEl = document.getElementById("title");
  var btnBack = document.getElementById("btnBack");

  // Start of each juz as [surah, ayah].
  var JUZ = [[1,1],[2,142],[2,253],[3,93],[4,24],[4,148],[5,82],[6,111],[7,88],[8,41],
    [9,93],[11,6],[12,53],[15,1],[17,1],[18,75],[21,1],[23,1],[25,21],[27,56],
    [29,46],[33,31],[36,28],[39,32],[41,47],[46,1],[51,31],[58,1],[67,1],[78,1]];
  var JUZ_NAMES = ["الأول","الثاني","الثالث","الرابع","الخامس","السادس","السابع","الثامن","التاسع","العاشر",
    "الحادي عشر","الثاني عشر","الثالث عشر","الرابع عشر","الخامس عشر","السادس عشر","السابع عشر","الثامن عشر","التاسع عشر","العشرون",
    "الحادي والعشرون","الثاني والعشرون","الثالث والعشرون","الرابع والعشرون","الخامس والعشرون","السادس والعشرون","السابع والعشرون","الثامن والعشرون","التاسع والعشرون","الثلاثون"];
  var BASMALA = "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ";

  // ---------- storage (works without it, e.g. private mode) ----------
  function load(k, d) { try { var v = localStorage.getItem("q." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  // A short buzz on taps (buttons, ayahs), not on page turns. Strength from Settings: 0 off, 1 light (default), 2 medium, 3 strong.
  var lastTick = 0;
  function hapticLevel() { return load("hapticLevel", load("haptic", true) ? 1 : 0); }
  function tick() {
    var lv = hapticLevel(), now = Date.now();
    if (!lv || now - lastTick < 60) return;
    lastTick = now;
    try { if (window.AppBridge && AppBridge.buzz) AppBridge.buzz(lv); else if (window.AppBridge && AppBridge.tick) AppBridge.tick(); else if (navigator.vibrate) navigator.vibrate([0, 8, 15, 25][lv]); } catch (e) {}
  }
  // 5 wrong / skipped words in a row (at least one of them wrong) while reciting: a long buzz plus a short beep (Settings: errAlert).
  // AppBridge.buzzPattern prepends the 0 delay itself, so the CSV starts with the first ON duration.
  var alertN = 0;   // E: counts the buzz + beep alerts: a clip recorded while one sounded is not donated (reciteDonate / rdDonate)
  function errAlert() {
    alertN++;
    try { if (window.AppBridge && AppBridge.buzzPattern) AppBridge.buzzPattern("300,120,300"); else if (navigator.vibrate) navigator.vibrate([300, 120, 300]); } catch (e) {}
    try { var C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 660; g.gain.value = 0.15; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.25);
      setTimeout(function () { c.close(); }, 600); } catch (e) {}
  }
  // 5.26 #29: a skip of 5 or more words at once in a hifz test / review: one buzz and a short soft beep
  function skipAlert() {
    alertN++;
    try { if (window.AppBridge && AppBridge.buzzPattern) AppBridge.buzzPattern("120,60,120"); else if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) {}
    try { var C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 520; g.gain.value = 0.06; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.12);
      setTimeout(function () { c.close(); }, 400); } catch (e) {}
  }
  function save(k, v) { try { localStorage.setItem("q." + k, JSON.stringify(v)); } catch (e) {} keepNote(k); }

  // ---------- النسخ التلقائي (5.57) ----------
  // Only the hifz / review, reading, khatma, marks and notes data is copied to a small native file (KeepStore.java), which is all
  // that Android's own backup takes: it comes back by itself on a new phone or after a reinstall. A list of what is ALLOWED, so a
  // key added later (a name, the location, a consent) stays out until someone puts it here.
  // Every change raises q.keepN, and each file carries the number it was written at: at start the higher number is the newer data.
  var KEEP = {}, KEEP_MAX = 1000000, keepN = load("keepN", 0), keepT = 0, keepLT = 0, keepHa = {}, keepLiveAt = 0, keepEnd = false, keepBack = "";
  ("hifzAyat hifzLog hifzScores hifzTest hifzFlip hzRev hzSched hzDay hzOut hzProg hzProgOld hzResume hzDaily hzPass hzWardWay hzScope hzWordMap lastTest reciteLog " +
    "talqin tqPg stats statsWL goal rewards last marks notes edition lastPage khatma").split(" ").forEach(function (k) { KEEP[k] = 1; });
  ["kfgqpc", "kfold", "shamarly"].forEach(function (e) { KEEP["lastPage." + e] = KEEP["khatma." + e] = 1; });   // edKey()
  function keepReady() { try { return !!(window.AppBridge && AppBridge.keepWrite && AppBridge.keepRead); } catch (e) { return false; } }
  function keepSetN(n) { keepN = n; try { localStorage.setItem("q.keepN", String(n)); } catch (e) {} }
  // a kept key changed: the running test goes to the small file at once, the rest to the whole copy shortly after
  function keepNote(k) {
    if (!KEEP[k] || !keepReady()) return;
    keepSetN(keepN + 1);
    if (k === "hzResume") keepLive(); else keepSoon(2000);
  }
  function keepSoon(ms) { if (keepEnd) return; clearTimeout(keepT); keepT = setTimeout(keepDue, ms); }
  // a test has ended: its results are saved in this same turn, and the whole copy follows them at once (nothing may put it off)
  function keepAtEnd() { if (!keepReady()) return; keepSetN(keepN + 1); keepEnd = true; clearTimeout(keepT); keepT = setTimeout(keepNow, 0); }
  // while words are being recited the whole copy waits (its cost must not touch the verdict); the small file has the news meanwhile
  function keepDue() { if (Date.now() - keepLiveAt < 3000) keepSoon(2000); else keepNow(); }
  // localStorage reaches the disk about a second late, so a sudden kill lost the last word: the running test and the ayat judged since the last whole copy
  // (written once this turn is over: after the verdict is on the screen, and one write for the word and its ayah)
  function keepLive() { keepLiveAt = Date.now(); if (!keepT) keepSoon(2000); if (!keepLT) keepLT = setTimeout(keepLiveNow, 0); }
  function keepLiveNow() {
    keepLT = 0;
    try { AppBridge.keepWrite("live", '{"n":' + keepN + ',"r":' + (localStorage.getItem("q.hzResume") || "null") + ',"ha":' + JSON.stringify(keepHa) + "}"); } catch (e) {}
  }
  function keepAyat(ks, H) { if (!keepReady()) return; ks.forEach(function (k) { keepHa[k] = H[k]; }); keepLive(); }
  function keepBytes(s) { try { return s.length * 3 <= KEEP_MAX ? s.length : unescape(encodeURIComponent(s)).length; } catch (e) { return s.length * 3; } }
  // all the kept keys as they are stored. Over 1 MB the oldest reading days are left out, never the hifz (cut = those keys are not whole)
  function keepText() {
    var keys = {}, cut = {}, txt;
    Object.keys(KEEP).forEach(function (k) { var v = null; try { v = localStorage.getItem("q." + k); } catch (e) {} if (v !== null) keys[k] = v; });
    function make() { txt = '{"n":' + keepN + ',"v":1,"at":' + JSON.stringify(new Date().toISOString()) + ',"cut":' + JSON.stringify(cut) + ',"keys":' + JSON.stringify(keys) + "}"; return keepBytes(txt) > KEEP_MAX; }
    while (make() && keys.stats) {
      var st = JSON.parse(keys.stats), days = Object.keys(st).sort(function (a, b) { return parseDay(a) - parseDay(b); });
      days.slice(0, Math.ceil(days.length / 4)).forEach(function (d) { delete st[d]; });
      cut.stats = 1; if (days.length > 1) keys.stats = JSON.stringify(st); else delete keys.stats;
    }
    return txt;
  }
  function keepNow() {
    clearTimeout(keepT); keepT = 0; keepEnd = false; if (!keepReady()) return;
    try { AppBridge.keepWrite("hifz", keepText()); keepHa = {}; save("keepAt", Date.now()); paintKeep(); } catch (e) {}
  }
  // at start, before anything is read: take what is newer in the files than in the page's storage
  function keepTake() {
    if (!keepReady()) return;
    var first = load("keepN", null) === null, own = Object.keys(KEEP).some(function (k) { return load(k, null) !== null; }), f, m;
    try {
      m = /^\{"n":(\d+)/.exec(AppBridge.keepRead("hifz", 64));
      if (m && +m[1] > keepN && !(first && own)) {   // data on the phone from before 5.57 is never replaced
        f = JSON.parse(AppBridge.keepRead("hifz", 0));
        Object.keys(KEEP).forEach(function (k) {
          if (f.cut[k] && !first) return;   // not whole in the file: the phone's own is better
          if (typeof f.keys[k] === "string") localStorage.setItem("q." + k, f.keys[k]); else localStorage.removeItem("q." + k);
        });
        if (first && ["hifzAyat", "last", "marks", "notes", "stats"].some(function (k) { return f.keys[k]; })) keepBack = f.at;
        keepSetN(f.n);
      }
    } catch (e) {}
    try {
      f = JSON.parse(AppBridge.keepRead("live", 0) || "null");
      if (f && f.n > keepN) {
        if (f.r) localStorage.setItem("q.hzResume", JSON.stringify(f.r));
        var H = load("hifzAyat", {}); Object.keys(f.ha).forEach(function (k) { H[k] = f.ha[k]; }); if (Object.keys(f.ha).length) localStorage.setItem("q.hifzAyat", JSON.stringify(H));
        keepSetN(f.n);
      }
    } catch (e) {}
    if (!keepN) keepSetN(1);   // so that a copy made before the first change is still newer than an empty phone
    keepSoon(4000);
  }
  // the month by name: ٢٤/١٢/٢٠٢٦ can be read from either end
  function keepDay(t) { var d = new Date(t); return window.LANG === "en" ? d.getDate() + " " + PL_GM_EN[d.getMonth()] + " " + d.getFullYear() : ar(d.getDate()) + " " + PL_GM_AR[d.getMonth()] + " " + ar(d.getFullYear()); }
  function paintKeep() {   // Settings: what is kept, and honestly what may be lost
    var b = document.getElementById("keepBox"), t = load("keepAt", 0); if (!b) return;
    b.hidden = !keepReady(); if (b.hidden) return;
    var d = new Date(t), p2 = function (n) { return ar((n < 10 ? "0" : "") + n); };
    document.getElementById("keepAge").textContent = !t ? "" : window.LANG === "en" ? "Last automatic save on the phone: " + keepDay(t) + ", " + en(p2(d.getHours()) + ":" + p2(d.getMinutes())) :
      "آخر حفظ تلقائي على الهاتف: " + keepDay(t) + "، " + p2(d.getHours()) + ":" + p2(d.getMinutes());
  }
  window.QA_keep = { keys: KEEP, now: keepNow, text: keepText, n: function () { return keepN; }, max: function (n) { KEEP_MAX = n; },
    test: function (k, v) { if (k === "hzResume" && !v) hzResumeClear(); else save(k, v); }, mark: function (k, ok) { hifzMark(k, ok); } };
  keepTake();

  // ---------- helpers ----------
  function ar(n) { return String(n).replace(/\d/g, function (d) { return "٠١٢٣٤٥٦٧٨٩"[d]; }); }
  // C17: Arabic count + noun agreement. f = [singular, dual, plural, accusative singular]: 1 -> the singular alone, 2 -> the dual,
  // 3-10 -> digits + plural, 11+ -> digits + accusative singular. «منذ » + arCount(n, ["يوم", "يومين", "أيام", "يومًا"]) -> منذ يومين / منذ ٣ أيام / منذ ١٥ يومًا
  function arCount(n, f) { return n === 1 ? f[0] : n === 2 ? f[1] : n <= 10 ? ar(n) + " " + f[2] : ar(n) + " " + f[3]; }
  window.arCount = arCount;   // QA
  function en(s) { return s.replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }).replace(/[۰-۹]/g, function (d) { return "۰۱۲۳۴۵۶۷۸۹".indexOf(d); }); }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  // Stroke icons (Lucide-style, 24px grid).
  var IC = {
    more: '<circle cx="5" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.8" fill="currentColor" stroke="none"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    text: '<path d="M21 6H3M21 12H9M21 18H7"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    play: '<path d="M19 12H5M11 5l-7 7 7 7"/>',
    wave: '<path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/><path d="M2 18c2-4 4-4 6 0s4 4 6 0 4-4 6 0" opacity=".5"/><path d="M2 6c2-4 4-4 6 0s4 4 6 0 4-4 6 0" opacity=".5"/>',
    aplay: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>',
    apause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/>',
    astop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
    anext: '<path d="M16 6 8 12l8 6z" fill="currentColor"/><path d="M6 6v12"/>',
    aprev: '<path d="m8 6 8 6-8 6z" fill="currentColor"/><path d="M18 6v12"/>',
    mark: '<path d="M6 3h12v18l-6-4.5L6 21z"/>',
    medal: '<circle cx="12" cy="15" r="6"/><path d="M8.5 10 5 3h4l3 6M15.5 10 19 3h-4l-1.6 3.2"/><path d="m12 12.6.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3z" fill="currentColor" stroke="none"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.3 10.8 7.4-4.4M8.3 13.2l7.4 4.4"/>',
    home: '<path d="M3 11 12 3l9 8M5 9.5V21h14V9.5"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    hands: '<path d="M7 21v-6l-3-4V6a1.5 1.5 0 0 1 3 0v4M17 21v-6l3-4V6a1.5 1.5 0 0 0-3 0v4M7 10l3 3v3M17 10l-3 3v3"/>',
    tune: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h9M17 18h3"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="18" r="2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0"/>',
    beads: '<circle cx="12" cy="4.5" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="18" cy="15" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="6" cy="15" r="2"/><circle cx="6" cy="8" r="2"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeoff: '<path d="M3 3l18 18M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    rep: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    check: '<path d="m5 12 5 5 9-10"/>',
    dl: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>'
  };
  function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + "</svg>"; }
  function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d; }
  function pageOf(s, a) { return Q.p[s - 1][a - 1]; }
  function surahOfPage(n) { var r = 1; for (var i = 0; i < 114; i++) if (Q.p[i][0] <= n) r = i + 1; return r; }
  function juzOfPage(n) { var r = 1; for (var i = 0; i < 30; i++) if (pageOf(JUZ[i][0], JUZ[i][1]) <= n) r = i + 1; return r; }
  function juzOf(s, a) { var j = 0; for (var i = 0; i < 30; i++) { var p = JUZ[i]; if (s > p[0] || (s === p[0] && a >= p[1])) j = i; } return j + 1; }

  // Strip tashkeel and Quranic marks and unify letter forms so plain typing matches.
  function norm(t) {
    return t.normalize("NFKD")
      .replace(/[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ‌-‏۝۞۩]/g, "")
      .replace(/[ٱأإآ]/g, "ا")
      .replace(/[ىی]/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ک/g, "ك")
      .replace(/[^ء-ي\s]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  var index = null; // built lazily on first search
  function buildIndex() {
    index = [];
    for (var s = 0; s < 114; s++)
      for (var a = 0; a < Q.t[s].length; a++)
        index.push([s + 1, a + 1, " " + norm(Q.t[s][a]) + " ", " " + norm(Q.q[s][a]) + " "]);
  }

  // Wraps the words of ayah (s, a) that contain the normalized query nq in <mark>.
  // First tries plain normalized words; if the spelling differs (الصلاة vs ٱلصَّلَوٰةَ,
  // يا أيها vs يَٰٓأَيُّهَا) it compares consonant skeletons without spaces instead.
  function skel(t) { return norm(t).replace(/[اويء\s]/g, ""); }
  function wordHits(words, q, f, sep) {
    var joined = "", spans = [];
    words.forEach(function (w, i) {
      var n = f(w); if (!n) return;
      if (joined) joined += sep;
      spans.push([joined.length, joined.length + n.length, i]);
      joined += n;
    });
    var hit = {}, from = 0, k, any = false;
    while (q && (k = joined.indexOf(q, from)) >= 0) {
      spans.forEach(function (sp) { if (sp[0] < k + q.length && sp[1] > k) { hit[sp[2]] = true; any = true; } });
      from = k + 1;
    }
    return any ? hit : null;
  }
  // nq can hold several search terms separated by | (a search with conditions); every one is marked.
  function hitSet(words, nq) {
    var hit = null;
    (nq || "").split("|").forEach(function (t) {
      var h = t && (wordHits(words, t, norm, " ") || wordHits(words, skel(t), skel, ""));
      if (h) { hit = hit || {}; for (var i in h) hit[i] = true; }
    });
    return hit;
  }
  // W6b: the matched words of ayah (s, a) as rWords indexes (rWords skips tokens with no letters); [] when none.
  function searchWordIdx(s, a, nq) {
    try {
      var words = Q.t[s - 1][a - 1].split(" "), hit = hitSet(words, nq), out = [], j = 0;
      if (!hit) return out;
      words.forEach(function (w, i) { if (!norm(w).replace(/\s/g, "")) return; if (hit[i]) out.push(j); j++; });
      return out;
    } catch (e) { return []; }
  }
  function highlight(s, a, nq) {
    var words = Q.t[s - 1][a - 1].split(" "), hit = hitSet(words, nq);
    if (!hit) return words.join(" ");
    return words.map(function (w, i) { return hit[i] ? "<mark>" + w + "</mark>" : w; }).join(" ");
  }

  function toast(msg) {
    var t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 1800);
  }

  // ---------- settings ----------
  var root = document.documentElement;
  var fontSize = load("font", 28);
  var theme = load("theme", "auto");
  var mode = load("mode", "pages");
  // ---------- طبعات المصحف ----------
  // Each edition: its page images (dir), the page of every ayah (p) and the ayah's boxes on its page (r: [page, x0, y0, x1, y1]
  // in per-mille of the page), the pages of the Quran text (first..last) and the page numbers that exist (min..count-1).
  // طبعة الحرمين = the scanned PDF (web/pages, data in quran-data.js); طبعة الملك فهد = drawn from the King Fahd Complex
  // and طبعة الشمرلي = the printed PDFs (web/editions/<id>, data in editions/<id>.js; Shamarly pages 2..522), downloaded per edition.
  var EDS = {
    harmain: { name: "طبعة الحرمين", dir: "pages/", tj: "tjpages/", p: Q.p, r: Q.r, first: Q.first, last: Q.last, count: Q.count, min: 0, w: "editions/harmain-w/" }   // w: measured word boxes (5.19, aligned in the straightened photo frame)
  };
  if (window.ED_KFGQPC) EDS.kfgqpc = Object.assign({ name: "طبعة الملك فهد", dir: "editions/kfgqpc/", tj: "editions/kfgqpc-tj/", min: 1, w: "editions/kfgqpc-w/" }, window.ED_KFGQPC);   // w: measured word boxes (5.19)
  // طبعة الملك فهد القديمة = the scanned older Madinah print (HA's PDF, PDF page = page + 3). Its lines are the same as the
  // King Fahd edition's, so its ayah boxes were those boxes moved onto the scan's text frame (tools/kfold/make_edition.py);
  // since W5 they are laid out again between the medallions on the scan (tools/page_geometry/ayah_circles.py --rebuild),
  // as some lines break differently. w: measured word boxes (W5).
  if (window.ED_KFOLD) EDS.kfold = Object.assign({ name: "مصحف المدينة", dir: "editions/kfold/", tj: "editions/kfold-tj/", min: 1, w: "editions/kfold-w/" }, window.ED_KFOLD);
  // Shamarly: its ayah boxes too are laid out between the ayah-end marks on the scan since W5 (ayah_circles.py --rebuild);
  // w: measured word boxes (W5).
  if (window.ED_SHAMARLY) EDS.shamarly = Object.assign({ name: "طبعة الشمرلي", dir: "editions/shamarly/", tj: "editions/shamarly-tj/", min: 2, w: "editions/shamarly-w/" }, window.ED_SHAMARLY);
  // crop: [top, right, bottom, left] in % of the page image that is empty margin (measured on sample pages of each edition with the
  // ink threshold, then rounded down a little); showPage hides it so the text block fills the page box. ar = image height / width.
  // cropFrom: the first page it is safe on (Shamarly pages 2-3 are full-bleed ornament). The scans (harmain) are uneven, so no crop.
  // The two King Fahd editions are cut to the page's ornamental frame (5.5): the header line, the page number and the
  // juz/hizb marks in the outer margin go. Their outer margin swaps sides with the page, so crop is for an even page
  // (marks on the left) and mirror flips it on odd pages. Measured with a percent ruler on pages 42/43 (frame edge
  // kfgqpc 8.3/3.2/9.0/15.2, kfold 5.7/5.2/6.7/13.5), about 2 px of white left outside the frame (the user asked for a small margin). Pages 1-2 differ.
  if (EDS.kfgqpc) { EDS.kfgqpc.crop = [7.7, 2.6, 8.4, 14.6]; EDS.kfgqpc.mirror = true; EDS.kfgqpc.cropFrom = 3; EDS.kfgqpc.ar = 1.437; }
  if (EDS.kfold) { EDS.kfold.crop = [5.1, 4.6, 6.1, 12.9]; EDS.kfold.mirror = true; EDS.kfold.cropFrom = 3; EDS.kfold.ar = 1.435; }
  if (EDS.shamarly) { EDS.shamarly.crop = [3, 2, 6, 8.5]; EDS.shamarly.ar = 1.414; EDS.shamarly.cropFrom = 4; }
  // The Google Play build leaves out the scanned edition, which has no publishing licence (build.sh with PLAY=1 sets this in flags.js).
  if (window.NO_HARMAIN) { delete EDS.harmain; document.querySelectorAll('[data-ed="harmain"]').forEach(function (x) { x.remove(); }); }
  // Owner decision 2026-12-14: the Play build holds back the hifz programme «مجلسك» (#/talqin/p, hzprog.js) until the owner says; build-win.py sets NO_MAJLIS in flags.js.
  // The code and q.hzProg stay untouched; with the flag the programme is simply absent (home card, hub card, reminders, route, invitation).
  function majlisOn() { return !window.NO_MAJLIS; }
  var edition = load("edition", "kfgqpc");
  if (!EDS[edition]) edition = EDS.kfgqpc ? "kfgqpc" : "harmain";
  function useEdition(id) {
    var e = EDS[id]; edition = id;
    Q.p = e.p; Q.r = e.r; Q.first = e.first; Q.last = e.last; Q.count = e.count; Q.min = e.min;
    byPage = null;
  }
  // Reading place and khatma plan are kept per edition (page numbers differ); the scanned edition keeps the old keys.
  function edKey(k) { return edition === "harmain" ? k : k + "." + edition; }
  useEdition(edition);
  // Page turn effect: "curl" (the sheet folds like paper), "slide" (pages slide sideways) or "off".
  var flipMode = load("flipMode", load("flip", true) ? "curl" : "off");
  // Page turning: "h" = sideways like a book (with or without the curl), "v" = all pages in one vertical scroll.
  var turnMode = load("turn", "h");
  // English translation (Saheeh International) under each ayah in the text view and in the ayah bar.
  var trOn = load("translation", false);
  // Reading background of the mushaf pages only; the app theme (light / dark) does not change it.
  var PAPER = "#fbf7ee", NIGHT = "#12161a";
  var pageBg = load("pageBg", PAPER);
  if (pageBg === "auto") pageBg = isDarkTheme() ? NIGHT : PAPER;
  // 5.27: how the hidden words look in hifz / review masks (root class mask-<id>, a colour panel in settings)
  var MASKS = ["def", "comp", "anal"];   // 5.28: haze, dots and gold removed after the phone test
  var maskStyle = load("maskStyle", "def"); if (MASKS.indexOf(maskStyle) < 0) maskStyle = "def";
  var tjOn = load("tajweed", true);
  // One switch for the tajweed colours everywhere: the text view and the pages of the editions that have them.
  var tjPg = tjOn;
  var tapMark = load("tapMark", true);       // 5.34 #20: a tap on the page marks an ayah (off: reading only, ?a= highlights still show)
  var FS_FITS = ["width", "stretch", "text"];   // smallest to biggest, the order of the pinch steps
  var fsFit = load("fsFit", "width");        // 5.35 #19: "width" = the page fits the screen in full screen, "stretch" = it fills the whole screen (not keeping its ratio), "text" = the text block alone fills it
  if (FS_FITS.indexOf(fsFit) < 0) fsFit = "width";
  var spineOn = load("spine", true);         // 5.35 #13: the shadow along the page's binding edge
  var brightSwipe = load("brightSwipe", false);   // #18: a vertical drag on the left edge of the mushaf sets the in-app brightness (AppBridge.setBrightness)
  var brightVal = load("bright", 1); if (typeof brightVal !== "number" || !(brightVal >= 0.02)) brightVal = 1; brightVal = Math.min(1, brightVal);
  var keepOn = load("keepOn", false);       // 5.34 #15: the screen stays lit while the app is open (AppBridge.keepOn)
  var fsStatus = load("fsStatus", false);    // 5.34 #14: true = full screen keeps the phone's status bar (AppBridge.fsStatus), false = hides it as before
  var errAlertOn = load("errAlert", true);  // 5.36 #28: buzz + short beep on 5 wrong words in a row while reciting
  var asrPace = (function (v) { return v === "slow" || v === "normal" ? v : "auto"; })(load("asrPace", "auto"));   // 5.43: default «تلقائي» (5.38 phone test passed); a saved manual choice is kept. 5.36: "slow" = NvAsr holds a piece through 2 s of quiet (mujawwad, long madd); "auto" = only a piece that decodes slow (< 1 word/s)
  var micId = load("micId", 0);              // 5.34 #39: the recitation mic (NvBridge.mics() id), 0 = automatic
  var openAt = load("openAt", "home");       // 5.34 #41: "home" | "last" (the mushaf at the last page, on launch only)
  var spreadPref = load("spread", true);  // Reading background: the chosen colour, or one that follows the light / dark theme.
  function luminance(hex) {
    var n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) {
      v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  // "sun": dark from maghrib to sunrise at the saved location (the phone's setting when no location is saved).
  function sunDark() {
    try {
      var loc = load("qiblaLoc", null); if (!loc) throw 0;
      if (typeof PR_METHODS === "undefined") return load("themeNow", "") === "dark";   // too early in start-up for the prayer code: keep the last look until sunCheck() runs
      var now = new Date(), c = prayerCfg(), t = prayerTimes(now, loc[0], loc[1], c.method, c.hanafi);
      return now < t.sunrise || now >= t.maghrib;
    } catch (e) { return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches); }
  }
  function themeDark(t) { return t === "dark" || (t === "auto" && window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) || (t === "sun" && sunDark()); }
  function isDarkTheme() { return themeDark(load("theme", "auto")); }
  function pageIsDark() { return luminance(pageBg) < 0.18; }
  // Remembers the last light and last dark reading colour, so the moon / sun button under the page swaps between them.
  function setPageBg(v) {
    pageBg = v; save("pageBg", v); save(luminance(v) < 0.18 ? "pageBgNight" : "pageBgDay", v); applySettings();
  }
  // Moves the reading place, the open page and the khatma plan to the same ayah in the other edition.
  var switchedFrom = null;
  function switchEdition(id) {
    if (!EDS[id]) return;
    var lp = load(edKey("lastPage"), null), k = load(edKey("khatma"), null), hm = location.hash.match(/^#\/p\/(\d+)(.*)$/);
    function ayahAt0(p) { return firstAyahOfPage(p) || [surahOfPage(p), 1]; }
    var at = lp !== null ? ayahAt0(lp) : null, open = hm ? ayahAt0(+hm[1]) : null, back = switchedFrom;
    // Switching straight back (without turning a page) returns to the exact page left, not the page of its first ayah.
    switchedFrom = hm ? { ed: edition, page: +hm[1], to: id } : null;
    var kk = k ? { from: k.from <= Q.first ? null : ayahAt0(k.from), done: k.done < Q.first ? null : ayahAt0(k.done) } : null;
    useEdition(id); save("edition", id);
    if (at && load(edKey("lastPage"), null) === null) save(edKey("lastPage"), pageOf(at[0], at[1]));
    if (k && !load(edKey("khatma"), null)) {
      var from = kk.from ? pageOf(kk.from[0], kk.from[1]) : Q.first;
      save(edKey("khatma"), { start: k.start, days: k.days, from: from, to: Q.last, done: kk.done ? pageOf(kk.done[0], kk.done[1]) : from - 1 });
    }
    if (open) {
      var np = back && back.ed === id && back.to === switchedFrom.ed && +hm[1] === back.landed ? back.page : pageOf(open[0], open[1]);
      switchedFrom.landed = np;
      history.replaceState(null, "", "#/p/" + np + (hm[2] && /a=/.test(hm[2]) ? hm[2] : ""));
    }
  }
  // Hands a setting to the Android shell; nothing happens in a plain browser or an older app without that method.
  function tailMs() { return asrPace === "normal" ? 3000 : 5000; }   // the flush judge window after stop: a held (slow) piece is up to 30 s to decode
  function bridgeSet(bridge, fn, v) { try { if (bridge && bridge[fn]) bridge[fn](v); } catch (e) {} }
  function applySettings() {
    root.style.setProperty("--quran-size", fontSize + "px");
    if (theme === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme === "sun" ? (sunDark() ? "dark" : "light") : theme);
    try { localStorage.setItem("q.themeNow", JSON.stringify(root.getAttribute("data-theme") || "")); } catch (e) {}   // the head script starts from it after a reload (language change)
    try { if (window.AppBridge && AppBridge.setThemeDark) { AppBridge.setThemeAuto(theme === "auto"); AppBridge.setThemeDark(root.getAttribute("data-theme") === "dark"); } } catch (e) {}   // the native splash colour
    document.querySelectorAll("#theme button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === theme); });
    document.querySelectorAll("#mode button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === (mode === "text" ? "text" : edition)); });
    document.querySelectorAll("#flip button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === (turnMode === "v" ? "v" : flipMode)); });
    document.querySelectorAll("#tjSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === tjOn); });
    document.querySelectorAll("#thmSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === thmOn); });
    document.querySelectorAll("#trSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === trOn); });
    document.querySelectorAll("#langSet button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === (window.LANG || "ar")); });
  document.querySelectorAll("#hapticSet button").forEach(function (b) { b.classList.toggle("on", +b.dataset.v === hapticLevel()); });
    document.querySelectorAll("#spreadSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === spreadPref); });
    document.querySelectorAll("#tapSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === tapMark); });
    document.querySelectorAll("#fsFitSet button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === fsFit); });
    root.classList.toggle("fsfit-stretch", fsFit !== "width");   // "text" is "stretch" with a deeper crop (style.css)
    root.classList.toggle("fsfit-text", fsFit === "text");
    root.classList.toggle("nospine", !spineOn);
    document.querySelectorAll("#spineSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === spineOn); });
    document.querySelectorAll("#keepSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === keepOn); });
    document.querySelectorAll("#paceSet button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === asrPace); });
    document.querySelectorAll("#errAlertSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === errAlertOn); });
    document.querySelectorAll("#adhanLoudSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === load("adhanLoud", false)); });
    document.querySelectorAll("#fsStatSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === fsStatus); });
    bridgeSet(window.AppBridge, "keepOn", keepOn); bridgeSet(window.AppBridge, "fsStatus", fsStatus); bridgeSet(window.NvBridge, "setMic", micId);
    document.querySelectorAll("#brightSet button").forEach(function (b) { b.classList.toggle("on", (b.dataset.v === "on") === brightSwipe); });
    if (window.brightSync) window.brightSync(true);
    document.querySelectorAll("#openSet button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === openAt); });    root.classList.toggle("tjpg", tjPg);
    var bg = pageBg, dark = luminance(bg) < 0.18;
    root.style.setProperty("--pbg", bg);
    root.style.setProperty("--pink", dark ? "#ece6d8" : "#1d1a14");
    root.classList.toggle("pdark", dark);
    MASKS.forEach(function (m) { root.classList.toggle("mask-" + m, m === maskStyle); });
    document.querySelectorAll("#maskSet button").forEach(function (b) { var on = b.dataset.v === maskStyle; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
    var preset = false;
    document.querySelectorAll("#pageBg button").forEach(function (b) { var on = b.dataset.v === pageBg; preset = preset || on; b.classList.toggle("on", on); });
    var pick = document.getElementById("pageBgPick");
    pick.parentNode.classList.toggle("on", !preset);
    if (!preset) { pick.parentNode.style.background = pageBg; pick.value = pageBg; }
  }
  document.querySelectorAll("#langSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.dataset.v === (window.LANG || "ar")) return;
      save("lang", b.dataset.v); location.reload();
    });
  });
  var CHEV = '<svg class="ic set-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  // 5.43: Settings sections fold like an accordion: one open at a time (the user's ask), opening with a short height glide,
  // and all of them fold again when Settings closes. Every on/off pair of buttons draws as a switch.
  // The buttons stay in the DOM and keep their own handlers; the switch only restyles them and clicks the other one on tap or Space.
  (function () {
    var body = document.querySelector("#settings .sheet-body"), heads = [], folds = [];
    var qaAll = !!window.QA_NOFS;   // the UI checks click rows in every section, so there they all start open
    var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    Array.prototype.slice.call(body.children).forEach(function (h) { if (h.tagName === "H3" && h.classList.contains("set-group")) heads.push(h); });
    // Glide a section's height between 0 and its content (or jump when motion is reduced / not wanted).
    function glide(sec, on, anim) {
      sec.style.transition = ""; sec.style.height = ""; sec.style.overflow = "";
      if (!anim || calm) { sec.hidden = !on; return; }
      sec.hidden = false; var full = sec.scrollHeight;
      sec.style.overflow = "hidden"; sec.style.height = (on ? 0 : full) + "px";
      sec.offsetHeight;   // commit the start height before the transition
      sec.style.transition = "height .26s ease"; sec.style.height = (on ? full : 0) + "px";
      sec.addEventListener("transitionend", function end(e) {
        if (e.target !== sec) return; sec.removeEventListener("transitionend", end);
        sec.style.transition = ""; sec.style.height = ""; sec.style.overflow = ""; if (!on) sec.hidden = true;
      });
    }
    heads.forEach(function (h, i) {
      var sec = document.createElement("div"), nx = h.nextElementSibling, label = h.textContent;
      sec.className = "set-sec"; sec.id = "sec" + i;
      // a <details> row (التعرّف على التلاوة) stays in its section; a <details> group (التحميلات، الخصوصية، حول) ends it
      while (nx && !(nx.tagName === "H3" && nx.classList.contains("set-group")) && !(nx.tagName === "DETAILS" && !nx.classList.contains("row"))) { var n2 = nx.nextElementSibling; sec.appendChild(nx); nx = n2; }
      h.after(sec);
      var b = document.createElement("button"); b.type = "button"; b.className = "set-tg"; b.setAttribute("aria-controls", sec.id);
      b.innerHTML = '<span></span>' + CHEV; b.firstChild.textContent = label;
      h.textContent = ""; h.appendChild(b);
      var f = { el: h, isOpen: function () { return h.classList.contains("open"); },
        set: function (on, anim) { b.setAttribute("aria-expanded", on ? "true" : "false"); h.classList.toggle("open", on); glide(sec, on, anim); } };
      folds.push(f); f.set(qaAll, false);
      b.onclick = function () { var on = !f.isOpen(); if (on) foldOthers(f); f.set(on, true); };
    });
    // The <details> groups (التحميلات، الخصوصية، حول التطبيق) join the same accordion and wear the same chevron.
    Array.prototype.slice.call(body.querySelectorAll(":scope > details:not(.row)")).forEach(function (d) {
      var sm = d.querySelector(":scope > summary"); if (!sm) return;
      sm.classList.add("set-sum"); sm.insertAdjacentHTML("beforeend", CHEV);
      var f = { el: d, isOpen: function () { return d.open; }, set: function (on) { d.open = on; } };
      folds.push(f);
      d.addEventListener("toggle", function () { if (d.open) foldOthers(f); });
    });
    function foldOthers(keep) { if (qaAll && !window.QA_FOLD) return; folds.forEach(function (f) { if (f !== keep && f.isOpen()) f.set(false, true); }); }
    // Settings closed: everything folds (the user opens the one he needs next time). The UI checks keep them open.
    window.setFoldAll = function () { if (!qaAll || window.QA_FOLD) folds.forEach(function (f) { if (f.isOpen()) f.set(false, false); }); };
    // Open whatever holds el (a folded section or a closed <details>) so it can be scrolled to or lit up.
    window.setOpenFor = function (el) {
      if (!el) return;
      var d = el.closest("#settings details"); if (d) d.open = true;
      var sec = el.closest(".set-sec"), t = sec ? sec.previousElementSibling.querySelector(".set-tg") : el.querySelector && el.querySelector(".set-tg");
      if (t && t.getAttribute("aria-expanded") !== "true") t.click();
    };
    body.querySelectorAll(".seg").forEach(function (seg) {
      var bs = seg.querySelectorAll("button"), row = seg.closest(".row");
      if (bs.length !== 2 || !row) return;
      var k = [bs[0].dataset.v, bs[1].dataset.v].sort().join();
      if (k !== "off,on" && k !== "0,1" && k !== "false,true") return;
      if (seg.dataset.sw) return;   // already a switch: a second set of listeners would flip it twice, i.e. not at all
      seg.dataset.sw = "1";
      var onB = /^(on|1|true)$/.test(bs[0].dataset.v) ? bs[0] : bs[1], offB = onB === bs[0] ? bs[1] : bs[0], t = "";
      seg.classList.add("seg-sw"); row.classList.add("row-sw"); row.classList.remove("row-col");
      row.childNodes.forEach(function (c) { if (c.nodeType === 3) t += c.nodeValue; });
      seg.setAttribute("aria-label", t.trim()); seg.setAttribute("role", "switch"); seg.tabIndex = 0;
      Array.prototype.forEach.call(bs, function (x) { x.tabIndex = -1; x.setAttribute("aria-hidden", "true"); });
      function sync() { var on = onB.classList.contains("on"); seg.setAttribute("aria-checked", on ? "true" : "false"); seg.classList.toggle("is-on", on); }
      new MutationObserver(sync).observe(seg, { subtree: true, attributes: true, attributeFilter: ["class"] }); sync();
      // 5.43 (user): a tap anywhere on the switch, or anywhere on its row, flips it. Before, the switch was two transparent
      // halves and a tap on the half of the button already on did nothing, so about every other tap was lost.
      var flipping = false;
      function flip() { flipping = true; try { (onB.classList.contains("on") ? offB : onB).click(); } finally { flipping = false; } }
      seg.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } });
      // the half that is not on sets its own value as before; the half already on (or the track around them) flips it
      seg.addEventListener("click", function (e) { var t = e.target.closest && e.target.closest("button"); if (flipping || (t && !t.classList.contains("on"))) return; e.stopPropagation(); e.preventDefault(); flip(); }, true);
      row.addEventListener("click", function (e) { if (!seg.contains(e.target) && !e.target.closest("a, button, select, input, details, summary")) flip(); });
    });
  })();
  (function () {
    var body = document.querySelector("#settings .sheet-body"), h2 = body.querySelector("h2"), groups = body.querySelectorAll(".set-group");
    var j = document.createElement("div"); j.className = "set-jump";
    // A group inside a closed <details> (التحميلات, الخصوصية) opens it; data-chip gives a short chip name.
    groups.forEach(function (g, i) { g.id = g.id || "sg" + i; var b = document.createElement("button"); b.textContent = g.dataset.chip || g.textContent; b.onclick = function () { setOpenFor(g); g.scrollIntoView({ behavior: "smooth", block: "start" }); }; j.appendChild(b); });
    h2.after(j);
    var fs = document.getElementById("fontSize").closest(".row"), pv = document.createElement("div"); pv.className = "set-prev";
    pv.innerHTML = Q.t[0][1] + ' <span class="ayah-no">﴿' + ar(2) + "﴾</span>"; fs.after(pv);
  })();
  var fontInput = document.getElementById("fontSize");
  fontInput.value = fontSize;
  fontInput.addEventListener("input", function () { fontSize = +fontInput.value; save("font", fontSize); applySettings(); });
  document.querySelectorAll("#theme button").forEach(function (b) {
    b.addEventListener("click", function () { theme = b.dataset.v; save("theme", theme); applySettings(); });
  });
  document.querySelectorAll("#pageBg button").forEach(function (b) {
    b.addEventListener("click", function () { setPageBg(b.dataset.v); });
  });
  document.getElementById("pageBgPick").addEventListener("input", function () { setPageBg(this.value); });
  document.querySelectorAll("#maskSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      maskStyle = b.dataset.v; save("maskStyle", maskStyle); applySettings();
      if (hifz && hifz.on && hifz.paint) hifz.paint();   // an open hifz page repaints live
    });
  });
  setInterval(function () { if (theme === "sun") applySettings(); }, 60000);
  // The timer sleeps while the app is in the background, so check again when it comes back (and right now, at start-up:
  // the cached q.themeNow the head script paints from may be from before maghrib).
  function sunCheck() { if (theme === "sun") applySettings(); }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) sunCheck(); });
  window.addEventListener("focus", sunCheck); window.addEventListener("pageshow", sunCheck);
  if (window.matchMedia) {
    var mq = matchMedia("(prefers-color-scheme: dark)");
    if (mq.addEventListener) mq.addEventListener("change", applySettings); else if (mq.addListener) mq.addListener(applySettings);
  }
  document.querySelectorAll("#flip button").forEach(function (b) {
    // One setting for how pages turn: a sideways effect (curl / slide / none) switches to sideways turning, or the vertical scroll.
    b.addEventListener("click", function () {
      var v = b.dataset.v, was = turnMode;
      if (v === "v") turnMode = "v"; else { turnMode = "h"; flipMode = v; save("flipMode", flipMode); }
      save("turn", turnMode); capHoldOff(); applySettings();
      if (was !== turnMode && /^#\/p\//.test(location.hash)) routeKeepSheet();
    });
  });
  // A setting that re-renders the page behind the open Settings sheet: the sheet stays where it was (same scroll, no
  // slide-up replay). route() hides it, and showing it again restarted its animation and reset its scroll (5.11 G1.5).
  function routeKeepSheet(keepPage) {
    var sb = sheet.querySelector(".sheet-body"), st = sb ? sb.scrollTop : 0, y = window.scrollY;
    route();
    if (sb) sb.classList.add("still");
    sheet.hidden = false;
    if (sb) { sb.scrollTop = st; requestAnimationFrame(function () { sb.scrollTop = st; }); }
    if (keepPage) window.scrollTo(0, y);
  }
  // Mushaf page images are downloaded per edition (EdStore.java), not shipped in the app; the web build has them all.
  var ED_BASE = "https://raw.githubusercontent.com/drmalek1987/quran-karim/editions/";
  function edReady(id) { return !window.EdBridge || EdBridge.state(id) === "ready"; }
  // A download starts at once and runs in the background; Settings › التحميلات shows its progress. One at a time
  // (EdStore), so later picks wait in a queue. When the pages arrive, the pick that asked for them goes on.
  var edQ = [], edPct = {}, edThen = {};
  // The recitation models (asr.js) are downloaded the same way, each as the shared runtime plus two packs.
  // Only NVIDIA's model is left (NvAsr.java, its own runtime in the pack). The whisper models (asrbase, asrft) and the
  // web runtime they needed (asrrt) were dropped in 5.4: their files are removed from phones that still have them.
  var ASRM = { asrnv: { name: "نموذج التعرّف على التلاوة", mb: 93, ver: 5 } };   // v5 (5.36): G10d_f1s9w5 = G10b + Deban hadr fine-tune, WiSE 0.5 (plans/asr-speed-bench/phase4.md); v4 (5.22): G10b, Z1 layout
  function asrPacks(m) { return [m, m + "p"]; }
  // Model versions are separate files (asrnv2.zip …); v1 (asrnv.zip, the 5.7 model) stays on the server for rollback.
  // The pack carries asr/<m>/ver.txt; a phone without it has v1 and is offered «تحديث» in Settings › Downloads.
  function edUrl(id) { var m = id.replace(/p$/, ""); return ED_BASE + id + (ASRM[m] && ASRM[m].ver > 1 ? ASRM[m].ver : "") + ".zip"; }
  var asrHave = {}, asrTried = {};
  function asrVerCheck(m, then) {
    // Only a real answer counts: 404 = the pack has no ver.txt (v1); any other failure or a network error says nothing, so the model is never offered «تحديث» on a guess.
    asrTried[m] = 1;
    fetch("https://asr.app/" + m + "/ver.txt").then(function (r) { return r.ok ? r.text() : r.status === 404 ? "1" : null; })
      .then(function (t) { if (t !== null) asrHave[m] = parseInt(t, 10) || 1; }, function () {}).then(then || function () {});
  }
  function asrOld(m) { return asrReady(m) && asrHave[m] !== undefined && asrHave[m] < ASRM[m].ver; }
  // Update in place: the packs are fetched over the old ones (the old model keeps working until both have arrived).
  function asrUpdate(m) {
    asrPacks(m).forEach(function (k) { if (edQ.indexOf(k) < 0) edQ.push(k); });
    edThen[m + "p"] = function () { asrPick(m); asrVerCheck(m, paintEdDl); if (window.NvBridge && NvBridge.reload) NvBridge.reload(); toast(window.LANG === "en" ? "Finished updating the " + T(ASRM[m].name) : "اكتمل تحديث " + ASRM[m].name); };
    toast(window.LANG === "en" ? "Updating the " + T(ASRM[m].name) + ". Follow it in Settings › Downloads." : "بدأ تحديث " + ASRM[m].name + "، يمكنك متابعته من الإعدادات › التحميلات");
    edNext(); paintEdDl();
  }
  if (window.EdBridge) {
    ["asrbase", "asrbasep", "asrft", "asrftp", "asrrt"].forEach(function (k) { var st = EdBridge.state(k); if (st === "ready" || st === "part") EdBridge.remove(k); });
    if (/^(asrbase|asrft)$/.test(load("asr", "phone"))) save("asr", asrReady("asrnv") ? "asrnv" : "phone");
  }
  // A finished download or update also makes that model the recogniser (a phone left on «الموبايل» would never use it).
  function asrPick(m) { save("asr", m); asrBtn(); }
  // 5.11: NVIDIA's model is the only recogniser. Settings › «التعرّف على التلاوة» is a closed box: its title line shows the
  // state, and a tap opens the model card (download / delete, paintAsrDl).
  function asrBtn() {
    var b = document.getElementById("asrSum"); if (!b) return;
    var q = asrPacks("asrnv").some(function (k) { return edQ.indexOf(k) >= 0; });
    b.textContent = asrReady("asrnv") ? "✓ جاهز على الهاتف" : q ? "جاري التحميل…" : "غير منزّل · " + ar(ASRM.asrnv.mb) + " ميجا";
  }
  // 5.11 G3.8: the model works only after its terms are accepted once (q.modelConsent). The voice donation is a separate
  // optional box, unticked by default, never bundled with the terms.
  function modelOk() { return !!load("modelConsent", null); }
  // E: q.donateV is the version of the donation consent: 2 = covers the mic reading on the mushaf too (5.43+), 1 = an older
  // consent the reader declined to widen (hifz clips only), 0/absent = none or an older consent not asked yet. Every place
  // that turns donation on saves 2 (the text they showed already names the reading); turning it off clears it.
  function donateSet(v) { save("donate", v ? 1 : 0); save("donateV", v ? 2 : 0); }
  // An older consent (donate 1, no donateV) is asked once, the first time the mic reading starts. donateV 1 is saved before
  // the question shows, so any way of closing it counts as «no» and it is never asked again.
  function donateV2Ask(then) {
    save("donateV", 1);
    askYes((window.T || String)("نسعى لتحسين تجربة التلاوة بمساعدتك: هل توافق على حفظ مقاطع قصيرة من قراءتك بالمايك وإرسالها دون أي بيانات شخصية؟"),
      function () { save("donateV", 2); then(); }, "أوافق", false, then, "لا، شكرًا");
  }
  function consentDlg(then) {
    var d = el('<div class="dlg-back"><div class="dlg cs-dlg"><b>نموذج التعرّف على التلاوة</b><p class="hint">يعمل على الهاتف بدون إنترنت، وصوتك لا يخرج من الجهاز أثناء التعرّف. ' +
      "هو أداة مساعدة للمراجعة والحفظ وقد يخطئ، خصوصًا مع الضوضاء. التفاصيل في الإعدادات › حول التطبيق › الخصوصية.</p>" +
      '<label class="rem-row"><span class="rem-sw"><input type="checkbox" id="cTerms"><span></span>موافق على شروط استخدام النموذج وسياسة الخصوصية</span></label>' +
      '<label class="rem-row"><span class="rem-sw"><input type="checkbox" id="cDonate"><span></span>ساعد في تحسين التعرّف على التلاوة بتسجيلات صوتك أثناء التسميع والقراءة بالمايك (اختياري)</span></label>' +
      '<div class="dlg-btns"><button class="dlg-no">ليس الآن</button><button class="dlg-ok" disabled>موافق</button></div></div></div>').firstChild;
    document.body.appendChild(d);
    var t = d.querySelector("#cTerms"), ok = d.querySelector(".dlg-ok");
    t.onchange = function () { ok.disabled = !t.checked; };
    d.querySelector(".dlg-no").onclick = function () { d.remove(); };
    ok.onclick = function () {
      save("modelConsent", { v: 1, t: Date.now() }); donateSet(d.querySelector("#cDonate").checked ? 1 : 0);
      d.remove(); donatePaint(); if (then) then();
    };
  }
  // On the phone without the model, a voice feature offers the download instead of starting.
  // 5.11 G3.9: the first time the mic would start, tips + an on-phone mic test (q.micTips); «ابدأ» runs `again`.
  function micTips(again) {
    var d = el('<div class="dlg-back"><div class="dlg mt-dlg"><b>نصائح قبل أن تبدأ</b><ul class="hint mt-tips">' +
      "<li>اجلس في مكان هادئ قدر الإمكان</li><li>اجعل الهاتف على بعد ٢٠–٣٠ سم من فمك</li>" +
      "<li>اقرأ بصوت واضح وثابت</li><li>تأكّد أن الميكروفون غير مغطّى بيدك أو بالغلاف</li></ul>" +
      '<p class="hint" id="mtRes"></p><div class="dlg-btns"><button class="dlg-no" id="mtGo">اختبر الميكروفون</button><button class="dlg-ok">ابدأ</button></div></div></div>').firstChild;
    document.body.appendChild(d);
    d.querySelector("#mtGo").onclick = function () { micTest(d.querySelector("#mtRes"), this); };
    d.querySelector(".dlg-ok").onclick = function () { save("micTips", 1); d.remove(); if (again) again(); };
  }
  // 2 s quiet -> noise floor, 4 s reciting -> speech level (RMS dBFS, WebAudio, nothing leaves the phone); SNR rates it.
  function micTest(out, btn) {
    if (window.NvBridge && NvBridge.micTest) return micTestNative(out, btn);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { out.textContent = "الميكروفون غير متاح هنا"; return; }
    if (btn) btn.disabled = true;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
      var AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(), buf = new Float32Array(2048);
      an.fftSize = 2048; ac.createMediaStreamSource(st).connect(an);
      var lv = [], t0 = Date.now(), noise = null;
      out.textContent = "اصمت ثانيتين…";
      var iv = setInterval(function () {
        an.getFloatTimeDomainData(buf); var e = 0; for (var i = 0; i < buf.length; i++) e += buf[i] * buf[i];
        lv.push(10 * Math.log10(e / buf.length + 1e-10));
        var dt = Date.now() - t0;
        if (noise === null && dt >= 2000) { lv.sort(function (a, b) { return a - b; }); noise = lv[Math.floor(lv.length / 2)]; lv = []; out.textContent = "اقرأ آية بصوتك المعتاد ٤ ثواني…"; }
        if (dt >= 6000) {
          clearInterval(iv); st.getTracks().forEach(function (k) { k.stop(); }); try { ac.close(); } catch (e2) {}
          micTestScore(out, btn, noise, lv);
        }
      }, 50);
    }).catch(function () { out.textContent = "تعذّر فتح الميكروفون، تأكّد من الإذن"; if (btn) btn.disabled = false; });
  }
  // noise: the quiet level (dBFS), lv: the levels while reciting. Saves and shows the verdict.
  function micTestScore(out, btn, noise, lv) {
    lv.sort(function (a, b) { return a - b; }); var sp = lv.length ? lv[Math.floor(lv.length * 0.8)] : noise, snr = Math.round(sp - noise);
    save("micTest", { snr: snr, noise: Math.round(noise), speech: Math.round(sp), t: Date.now() });
    var r = snr >= 25 ? "ممتاز" : snr >= 15 ? "جيد" : "ضعيف";
    out.textContent = "النتيجة: " + r + " (" + ar(snr) + " dB)" + (r === "ضعيف" ? (noise > -45 ? " · المكان فيه ضوضاء، جرّب مكانًا أهدأ" : " · قرّب الهاتف أو ارفع صوتك قليلًا") : "");
    out.dataset.snr = snr; if (btn) btn.disabled = false; micTestRow();
  }
  // 5.34 #39: in the app the test records natively (NvAsr.micTest) from the mic chosen in Settings, the same routing as the
  // recitation, and shows which device the recorder really got. The WebView's getUserMedia above stays for the plain browser.
  var micTestCb = null;
  function micTestNative(out, btn) {
    if (btn) btn.disabled = true;
    out.textContent = "اصمت ثانيتين…";
    var t = setTimeout(function () { out.textContent = "اقرأ آية بصوتك المعتاد ٤ ثواني…"; }, 2000);
    micTestCb = function (kind, text) {
      if (kind === "testretry") return NvBridge.micTest(micId);   // the permission was just granted
      clearTimeout(t); micTestCb = null;
      if (kind === "testfail") { out.textContent = text === "busy" ? "الميكروفون يعمل الآن، أوقف التسميع أولًا" : "تعذّر فتح الميكروفون، تأكّد من الإذن"; if (btn) btn.disabled = false; return; }
      var r = {}; try { r = JSON.parse(text); } catch (e) {}
      var lv = r.levels || [], quiet = lv.slice(0, 40).sort(function (a, b) { return a - b; });
      micTestScore(out, btn, quiet.length ? quiet[Math.floor(quiet.length / 2)] : -90, lv.slice(40));
      var d = document.createElement("div"), lab = document.createElement("span"), nm = document.createElement("span");
      lab.textContent = "الميكروفون المستخدم:"; nm.textContent = micRoutedLabel(r.routed);
      d.appendChild(lab); d.appendChild(document.createTextNode(" ")); d.appendChild(nm);
      if (r.gone) { var g = document.createElement("div"); g.textContent = "الميكروفون المختار غير متصل، تم التسجيل من ميكروفون الهاتف"; d.appendChild(g); }
      out.appendChild(d);
      console.log("[mic] test routed=" + r.routed + " gone=" + r.gone + " note=" + r.note + " asked=" + micId);
    };
    NvBridge.micTest(micId);
  }
  // the kind only (the user asked for no device model names such as "sdk_gphone…" in the result line)
  function micRoutedLabel(routed) { var k = (routed || "").split(":")[0]; return k ? MIC_KIND[k] || k : "?"; }
  function micTestRow() {
    var b = document.getElementById("micTestSum"); if (!b) return; var m = load("micTest", null);
    b.textContent = m ? (m.snr >= 25 ? "ممتاز" : m.snr >= 15 ? "جيد" : "ضعيف") + " · " + ar(m.snr) + " dB" : "";
  }
  function micGate(again) {
    if (window.EdBridge && !modelOk()) {
      consentDlg(function () {
        if (window.NvBridge && NvBridge.ready()) return toast("حسنًا، اضغط على الميكروفون وابدأ");
        needAsr("asrnv", function () { asrPick("asrnv"); paintEdDl(); toast("اكتمل تنزيل نموذج التعرّف على التلاوة"); }); asrBtn();
      });
      return false;
    }
    if (!window.EdBridge || (window.NvBridge && NvBridge.ready())) { if (!load("micTips", 0)) { micTips(again); return false; } return true; }
    if (asrPacks("asrnv").some(function (k) { return edQ.indexOf(k) >= 0; })) { toast("نموذج التعرّف على التلاوة قيد التنزيل، تابعه من الإعدادات › التحميلات"); return false; }
    askYes(window.LANG === "en" ? "This feature needs the recitation recognition model (" + ASRM.asrnv.mb + " MB). Download it now?" : "هذه الميزة تحتاج نموذج التعرّف على التلاوة (" + ASRM.asrnv.mb + " ميجا). تنزّله الآن؟", function () { needAsr("asrnv", function () { asrPick("asrnv"); paintEdDl(); toast("اكتمل تنزيل نموذج التعرّف على التلاوة"); }); }, "تنزيل");
    return false;
  }
  function asrReady(m) { return !!window.EdBridge && asrPacks(m).every(function (k) { return EdBridge.state(k) === "ready"; }); }
  function needAsr(m, then) {
    var ps = asrPacks(m), i = 0;
    toast(window.LANG === "en" ? "Downloading the " + T(ASRM[m].name) + ". Follow it in Settings › Downloads." : "بدأ تنزيل " + ASRM[m].name + "، يمكنك متابعته من الإعدادات › التحميلات");
    (function go() { if (i >= ps.length) return then(); needEd(ps[i++], go, true); })();
  }
  function needEd(id, then, quiet) {
    if (id === "text" || !(EDS[id] || /^(asr|thm)/.test(id)) || edReady(id)) { then(); return; }
    edThen[id] = then;
    if (edQ.indexOf(id) < 0) edQ.push(id);
    if (!quiet) toast(window.LANG === "en" ? "Downloading " + T(EDS[id].name) + ". Follow it in Settings › Downloads." : "بدأ تنزيل " + EDS[id].name + "، يمكنك متابعته من الإعدادات › التحميلات");
    edNext(); paintEdDl();
  }
  function edNext() {
    if (!edQ.length || edQ.some(function (k) { return EdBridge.state(k) === "busy"; })) return;
    edPct[edQ[0]] = 0; EdBridge.download(edQ[0], edUrl(edQ[0]));
  }
  // Paused downloads (Settings › Downloads) stay paused across restarts until «استئناف».
  function edPaused() { return load("edPaused", []); }
  window.onEdSpace = function (id) { toast(window.LANG === "en" ? "Not enough space on the phone to download " + (EDS[id] ? T(EDS[id].name) : "the file") : "لا توجد مساحة كافية على الهاتف لتحميل " + ((EDS[id] && EDS[id].name) || "الملف")); };
  window.onEdDl = function (e, v) {
    if (v === "paused") { edQ = edQ.filter(function (k) { return k !== e; }); paintEdDl(); edNext(); return; }
    if (v === "done" || v === "error") {
      edQ = edQ.filter(function (k) { return k !== e; }); delete edPct[e];
      var th = edThen[e]; delete edThen[e];
      if (v === "done") { if (!/^(asr|thm)/.test(e) || th) { if (!/^(asr|thm)/.test(e)) toast(window.LANG === "en" ? T(EDS[e].name) + " is ready" : "اكتمل تنزيل " + EDS[e].name); } if (th) th(); }
      else { edPct[e] = -1; toast(window.LANG === "en" ? "The download failed. Check the internet and try again." : "فشل التنزيل. تأكّد من الإنترنت وحاول مرة أخرى."); }
      paintEdDl(); edNext(); return;
    }
    var s = document.querySelector('[data-dlp="' + e + '"]');
    if (v === "wait") { if (s) s.nextElementSibling.textContent = "انقطع الإنترنت، سيُستأنف التنزيل تلقائيًا…"; return; }
    edPct[e] = v;
    var am = e.replace(/p$/, "");
    if (ASRM[am]) { var aps = asrPacks(am); v = Math.round((aps.indexOf(e) * 100 + +v) / aps.length); }
    if (s) { s.querySelector("i").style.width = v + "%"; s.nextElementSibling.textContent = v + "%"; }
  };
  // A download cut off when the app was closed goes on by itself from where it stopped.
  setTimeout(function () { if (window.EdBridge) ["kfgqpc", "kfold", "shamarly", "harmain"].forEach(function (k) { if (EDS[k] && EdBridge.state(k) === "part" && edPaused().indexOf(k) < 0) needEd(k, function () {}, true); }); }, 1500);
  // Settings: each edition with its download state, to fetch or free it.
  function paintEdDl() {
    asrBtn(); var box = document.getElementById("edDl"); if (!box) return;
    if (!window.EdBridge) { ["dlGroup", "dlRow"].forEach(function (id) { document.getElementById(id).hidden = true; });
      var ab = document.getElementById("asrDl"); if (ab) ab.innerHTML = '<p class="hint">تنزيل النموذج يعمل في تطبيق الهاتف فقط.</p>'; return; }
    var ids = ["kfgqpc", "kfold", "shamarly", "harmain"].filter(function (k) { return EDS[k]; }), any = false;
    var nm = function (k) { return EDS[k].name; };
    paintAsrDl();
    box.innerHTML = ids.map(function (k) {
      var st = EdBridge.state(k); if (st === "ready" && EDS[k]) any = true;
      var wait = st !== "ready" && edQ.indexOf(k) >= 0, p = edPct[k] || 0, held = st === "part" && !wait;
      return '<div class="dl-item"><div><b>' + nm(k) + "</b>" + (wait ? '<span class="dl-p" data-dlp="' + k + '"><i style="width:' + p + '%"></i></span><small>' + (st === "busy" ? p + "%" : "في الانتظار…") + "</small>" :
        "<small>" + (st === "ready" ? "✓ على الهاتف · " + ED_MB[k] + " ميجا" : edPct[k] === -1 ? "فشل التنزيل · " + ED_MB[k] + " ميجا" : held ? "متوقف مؤقتًا، سيُستأنف من حيث توقف · " + ED_MB[k] + " ميجا" : "غير منزّلة · " + ED_MB[k] + " ميجا") + "</small>") + "</div>" +
        (wait ? (st === "busy" ? '<button class="btn" data-pause="' + k + '">إيقاف مؤقت</button>' : "") :
          '<button class="btn" data-dl="' + k + '">' + (st === "ready" ? "حذف" : held ? "استئناف" : edPct[k] === -1 ? "حاول مرة أخرى" : "تنزيل") + "</button>") + "</div>";
    }).join("");
    document.getElementById("dlAll").hidden = !any;
    box.querySelectorAll("[data-dl]").forEach(function (b) { b.onclick = function () {
      var k = b.dataset.dl, st = EdBridge.state(k);
      if (st === "ready") { askYes(window.LANG === "en" ? "Delete the " + T(nm(k)) + " from the phone?" : "تحذف " + (EDS[k] ? "صفحات " : "") + nm(k) + " من الهاتف؟", function () { EdBridge.remove(k); edGone(k); }, "حذف", true); }
      else if (st !== "busy") { delete edPct[k]; save("edPaused", edPaused().filter(function (x) { return x !== k; })); needEd(k, function () {}); }
    }; });
    box.querySelectorAll("[data-pause]").forEach(function (b) { b.onclick = function () {
      var k = b.dataset.pause; save("edPaused", edPaused().concat([k])); EdBridge.pause(k); b.disabled = true; b.textContent = "جارٍ الإيقاف…";
    }; });
  }
  // A deleted edition that is open: the reader goes on in the text until another edition is chosen.
  function edGone(k) {
    if (k === edition && mode === "pages") { mode = "text"; save("mode", "text"); applySettings(); if (/^#\/p\//.test(location.hash)) location.hash = "#/"; }
    paintEdDl();
  }
  document.getElementById("dlAll").onclick = function () {
    if (!window.EdBridge) return;
    askYes((window.T || String)("تحذف صفحات كل الطبعات من الهاتف؟ يمكنك تنزيلها مرة أخرى من هنا."), function () {
      ["kfgqpc", "kfold", "shamarly", "harmain"].forEach(function (k) { if (EDS[k] && EdBridge.state(k) === "ready") { EdBridge.remove(k); edGone(k); } });
    }, "حذف", true);
  };
  var ED_MB = { kfgqpc: 52, kfold: 46, shamarly: 39, harmain: 46 };
  // 5.13: the thematic-margin images are gone from the app; free them on phones that fetched them.
  setTimeout(function () { try { if (window.EdBridge && EdBridge.state("thmnotes") === "ready") EdBridge.remove("thmnotes"); } catch (e) {} }, 3000);
  // Settings › Downloads: each recitation model, to fetch or free it.
  function paintAsrDl() {
    var box = document.getElementById("asrDl"); if (!box) return;
    box.innerHTML = Object.keys(ASRM).map(function (m) {
      var ps = asrPacks(m), ok = asrReady(m), q = ps.filter(function (k) { return edQ.indexOf(k) >= 0; });
      var cur = q.filter(function (k) { return EdBridge.state(k) === "busy"; })[0], p = cur ? edPct[cur] || 0 : 0;
      var step = cur ? ps.indexOf(cur) + 1 : 0;
      if (cur) p = Math.round(((step - 1) * 100 + p) / ps.length);   // one bar for the whole model, so it never jumps back to 0
      return '<div class="dl-item"><div><b>' + ASRM[m].name + "</b>" + (q.length ? '<span class="dl-p" data-dlp="' + (cur || q[0]) + '"><i style="width:' + p + '%"></i></span><small>' + (cur ? "جزء " + step + " من " + ps.length + " · " + p + "%" : "في الانتظار…") + "</small>" :
        "<small>" + (ok ? "✓ على الهاتف · " : "غير منزّل · ") + ASRM[m].mb + " ميجا" + (asrOld(m) ? " · توجد نسخة جديدة أدق" : "") + "</small>") + "</div>" +
        (q.length ? "" : (asrOld(m) ? '<button class="btn" data-asrup="' + m + '">تحديث</button>' : "") + '<button class="btn" data-asrdl="' + m + '">' + (ok ? "حذف" : "تنزيل") + "</button>") + "</div>";
    }).join("");
    box.querySelectorAll("[data-asrup]").forEach(function (b) { b.onclick = function () { asrUpdate(b.dataset.asrup); }; });
    Object.keys(ASRM).forEach(function (m) { if (asrReady(m) && asrHave[m] === undefined && !asrTried[m]) asrVerCheck(m, paintEdDl); });
    box.querySelectorAll("[data-asrdl]").forEach(function (b) { b.onclick = function () {
      var m = b.dataset.asrdl;
      if (asrReady(m)) {
        askYes(window.LANG === "en" ? "Delete the " + T(ASRM[m].name) + " from the phone?" : "تحذف " + ASRM[m].name + " من الهاتف؟", function () {
          EdBridge.remove(m); EdBridge.remove(m + "p"); delete asrHave[m]; delete asrTried[m];
          paintEdDl();
        }, "حذف", true);
      } else { var go = function () { needAsr(m, function () { asrPick(m); paintEdDl(); }); }; if (modelOk()) go(); else consentDlg(go); }
    }; });
  }
  // Without the pages of the chosen edition (skipped download, or deleted) the reader opens the text until one is fetched.
  if (mode === "pages" && !edReady(edition) && load("onboarded", false)) mode = "text";
  // A tap on an edition not yet on the phone downloads it first, then goes on as a normal tap.
  document.getElementById("mode").addEventListener("click", function (ev) {
    var b = ev.target.closest("button"); if (!b || edReady(b.dataset.v) || b.dataset.v === "text") return;
    ev.stopPropagation(); ev.preventDefault();
    var mb = { kfgqpc: 52, kfold: 46, shamarly: 39, harmain: 46 }[b.dataset.v], st = window.EdBridge && EdBridge.state(b.dataset.v);
    var ev0 = b.dataset.v;
    function fetchEd() { needEd(ev0, function () { if (!sheet.hidden) b.click(); }); }   // Settings closed meanwhile: onEdDl's "download done" toast is enough, no switch behind the reader's back
    if (st !== "busy" && edQ.indexOf(b.dataset.v) < 0) return askYes(window.LANG === "en" ? T(EDS[b.dataset.v].name) + " is not on the phone yet. Download it (about " + mb + " MB)?" : EDS[b.dataset.v].name + " غير منزّلة على الهاتف. تنزّلها؟ (حوالي " + mb + " ميجا)", fetchEd, "تنزيل");
    fetchEd();
  }, true);
  document.querySelectorAll("#mode button").forEach(function (b) {
    b.addEventListener("click", function () {
      var v = b.dataset.v;
      var h = location.hash, sm = h.match(/^#\/s\/(\d+)\/(\d+)/), pm = h.match(/^#\/p\/(\d+)/);
      // The ayah being read, to open the same place in the new edition or in the text.
      var at = sm ? [+sm[1], +sm[2]] : pm ? (h.match(/[?&]a=(\d+):(\d+)/) || []).slice(1).map(Number) : null;
      if (pm && (!at || !at.length)) at = firstAyahOfPage(vCur && turnMode === "v" ? vCur : +pm[1]) || [surahOfPage(+pm[1]), 1];
      if (v !== "text" && v !== edition) switchEdition(v);
      mode = v === "text" ? "text" : "pages"; save("mode", mode); applySettings();
      // Show the change at once: the reading screen is redrawn behind the settings, which close so it can be seen.
      if (at && (sm || pm)) {
        var to = mode === "pages" ? "#/p/" + pageOf(at[0], at[1]) : "#/s/" + at[0] + "/" + at[1];
        if (pm && mode === "pages") to = location.hash;
        if (to === location.hash) route(); else location.hash = to;
        sheet.hidden = true;
      }
    });
  });
  document.querySelectorAll("#tjSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      tjOn = tjPg = b.dataset.v === "on"; save("tajweed", tjOn); applySettings();
      if (/^#\/(s|a)\//.test(location.hash)) routeKeepSheet(true);
    });
  });
  document.querySelectorAll("#thmSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      thmOn = b.dataset.v === "on"; save("thematic", thmOn); applySettings();
      if (/^#\/p\//.test(location.hash)) routeKeepSheet();
    });
  });
  setTimeout(function () {
    var lg = document.getElementById("thmLegend"); if (!lg) return;
    lg.innerHTML = THM_NAMES.map(function (t, i) { return '<li><i style="background:linear-gradient(90deg,' + THM_COL[i][0] + " 50%," + THM_COL[i][1] + ' 50%)"></i>' + t + "</li>"; }).join("");
  }, 0);
  document.querySelectorAll("#trSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      trOn = b.dataset.v === "on"; save("translation", trOn); applySettings();
      if (/^#\/s\//.test(location.hash)) routeKeepSheet(true);
    });
  });
  // Training clips are only kept after an explicit yes; switching it off stops new clips, and «امسح كل تسجيلاتي» also deletes
  // the ones already sent (NvBridge.forget, via the relay). The phone (Donations.java) keeps its own random id; q.donateId
  // is the id 4.8 made here, kept only so those older clips can be deleted too.
  // Recognition stats kept on the phone only (q.asrStats, last 30 days): u utterances heard, w words heard, ok/bad words
  // judged in voice tests, rh/rm words followed/missed while reading a page aloud, loc/lost ayat found or not by the
  // index and search mics. Shown in Settings, to see where recognition is weak (quiet, noise, another reader).
  function asrStat(k, n) {
    var S = load("asrStats", {}), d = todayStr(), e = S[d] = S[d] || {}; e[k] = (e[k] || 0) + (n == null ? 1 : n);
    var ks = Object.keys(S); if (ks.length > 30) ks.sort(function (x, y) { return parseDay(x) - parseDay(y); }).slice(0, ks.length - 30).forEach(function (x) { delete S[x]; });
    save("asrStats", S);
  }
  function asrStatsText() {
    var S = load("asrStats", {}), t = {}, today = dayNum(new Date());
    Object.keys(S).forEach(function (d) { if (today - parseDay(d) < 7) for (var k in S[d]) t[k] = (t[k] || 0) + S[d][k]; });
    if (!t.u) return "";
    var pc = function (a, b) { return a + b ? ar(Math.round(a * 100 / (a + b))) + "٪" : "—"; };
    return "آخر ٧ أيام: " + ar(t.u) + " مقطع، " + ar(t.w || 0) + " كلمة · التسميع صح " + pc(t.ok || 0, t.bad || 0) +
      " · المتابعة في الصفحة " + pc(t.rh || 0, t.rm || 0) + " · الفهرس والبحث وجدا الآية " + pc(t.loc || 0, t.lost || 0) + (t.ctc ? " · كلمات صحّحها فحص النموذج " + ar(t.ctc) : "");
  }
  function donatePaint() {
    var ase = document.getElementById("asrStats"); if (ase) ase.textContent = asrStatsText();
    var v = load("donate", 0), mob = load("donateMobile", 0);
    document.querySelectorAll("#donateSet button").forEach(function (b) { b.classList.toggle("on", +b.dataset.v === v); });
    document.querySelectorAll("#donateMob button").forEach(function (b) { b.classList.toggle("on", +b.dataset.v === mob); });
    var el = document.getElementById("donateStats"), st = {};
    try { st = JSON.parse(NvBridge.donateStats()); } catch (e) {}
    var rej = 0, why = [], WHY = { quiet: "صوت منخفض", noisy: "ضوضاء", clipped: "صوت مرتفع جدًا", length: "قصير أو طويل", full: "المساحة ممتلئة", error: "خطأ", gone: "ضاع" };
    for (var k in st.rejected || {}) { rej += st.rejected[k]; why.push((WHY[k] || (k.indexOf("srv:") === 0 ? "الخادم: " + k.slice(4) : k)) + " " + ar(st.rejected[k])); }
    // rejected = not kept when recorded (or refused by the server), not a network problem: the waiting ones go out later
    if (el) el.textContent = st.waiting == null ? "" : "بانتظار الرفع: " + ar(st.waiting) + " مقطع · لم يُحفظ: " + ar(rej) + (why.length ? " (" + why.join("، ") + ")" : "");
  }
  document.querySelectorAll("#donateSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      function setDonate() { donateSet(+b.dataset.v); donatePaint(); donateSend(); }
      if (b.dataset.v === "1") return askYes((window.T || String)("أوافق على أن يحفظ التطبيق مقاطع من صوتي أثناء التسميع والقراءة بالمايك ويرسلها دون أي بيانات شخصية لتحسين التعرّف على التلاوة."), setDonate, "أوافق");
      setDonate();
    });
  });
  document.querySelectorAll("#donateMob button").forEach(function (b) {
    b.addEventListener("click", function () { save("donateMobile", +b.dataset.v); donatePaint(); donateSend(); });
  });
  // 5.11: the delete button is a small link inside the privacy policy (ar + en «About»), not in the general settings.
  document.querySelectorAll("[data-donatedel]").forEach(function (b) { b.onclick = donateDelete; });
  function donateDelete() {
    if (!window.NvBridge || !NvBridge.forget) return toast("المسح متاح في تطبيق الهاتف فقط");
    askYes((window.T || String)("تمسح كل المقاطع التي أُرسلت من هذا الجهاز والتي لم تُرسل بعد؟ وسيتوقف التبرّع أيضًا."), function () {
      donateSet(0); donatePaint(); toast("جارٍ المسح…");
      try { NvBridge.forget(load("donateId", "")); } catch (e) { toast("فشل المسح، جرّب مرة أخرى"); }
    }, "حذف", true);
  }
  window.onDonateForget = function (ok) {
    if (ok) save("donateId", "");
    toast(ok ? "تم مسح كل تسجيلاتك" : "فشل المسح، تأكّد من الإنترنت وجرّب مرة أخرى"); donatePaint();
  };
  donatePaint();
  // Waiting clips go out in the background (DonateJob): on Wi-Fi, or any network if the reader allowed mobile data.
  function donateSend() {
    if (load("donate", 0) !== 1 || !window.NvBridge || !NvBridge.sendDonations) return;
    try { NvBridge.sendDonations(load("donateMobile", 0) === 1); } catch (e) {}
  }
  setTimeout(donateSend, 5000);
  document.querySelectorAll("#hapticSet button").forEach(function (b) {
    b.addEventListener("click", function () { save("hapticLevel", +b.dataset.v); applySettings(); });
  });
  document.querySelectorAll("#spreadSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      spreadPref = b.dataset.v === "on"; save("spread", spreadPref); applySettings();
      if (/^#\/p\//.test(location.hash)) routeKeepSheet();
    });
  });
  document.querySelectorAll("#tapSet button").forEach(function (b) {
    b.addEventListener("click", function () {
      tapMark = b.dataset.v === "on"; save("tapMark", tapMark); applySettings();
      if (!tapMark) abClose();   // 5.43: switching marking off also clears the ayah chosen before (else nothing could clear it)
      if (/^#\/p\//.test(location.hash)) routeKeepSheet();   // the tip under the page depends on it
    });
  });
  document.querySelectorAll("#fsFitSet button").forEach(function (b) {
    b.addEventListener("click", function () { fsFitSwitch(b.dataset.v); });
  });
  document.querySelectorAll("#spineSet button").forEach(function (b) {
    b.addEventListener("click", function () { spineOn = b.dataset.v === "on"; save("spine", spineOn); applySettings(); });
  });
  document.querySelectorAll("#paceSet button").forEach(function (b) {
    b.addEventListener("click", function () { asrPace = b.dataset.v === "slow" || b.dataset.v === "auto" ? b.dataset.v : "normal"; save("asrPace", asrPace); applySettings(); });
  });
  document.querySelectorAll("#errAlertSet button").forEach(function (b) {
    b.addEventListener("click", function () { errAlertOn = b.dataset.v === "on"; save("errAlert", errAlertOn); applySettings(); });
  });
  // The adhan as an alarm clock: rings even when the phone is on silent (native AdhanService; off by default). The adhan
  // events carry loud:1 (syncAlarms), so the change reaches the scheduled alarms at once.
  document.querySelectorAll("#adhanLoudSet button").forEach(function (b) {
    b.addEventListener("click", function () { save("adhanLoud", b.dataset.v === "on"); applySettings(); syncAlarms(); });
  });
  document.querySelectorAll("#keepSet button").forEach(function (b) {
    b.addEventListener("click", function () { keepOn = b.dataset.v === "on"; save("keepOn", keepOn); applySettings(); });
  });
  document.querySelectorAll("#fsStatSet button").forEach(function (b) {
    b.addEventListener("click", function () { fsStatus = b.dataset.v === "on"; save("fsStatus", fsStatus); applySettings(); });
  });
  document.querySelectorAll("#brightSet button").forEach(function (b) {
    b.addEventListener("click", function () { brightSwipe = b.dataset.v === "on"; save("brightSwipe", brightSwipe); applySettings(); });
  });
  document.querySelectorAll("#openSet button").forEach(function (b) {
    b.addEventListener("click", function () { openAt = b.dataset.v; save("openAt", openAt); applySettings(); });
  });
  // Every button and link answers a tap with the chosen buzz, except page turns (asked) and the azkar counter (its own vibration).
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("button, a, select, label.row, .swatches label");
    if (t && !t.closest(".z-count, #tsbBtn")) tick();
  });
  var sheet = document.getElementById("settings");
  // Open drop-downs (downloads, colour key, about) fold again whenever Settings closes; the page mic hides under it.
  new MutationObserver(function () {
    document.body.classList.toggle("sheet-open", !sheet.hidden);
    if (sheet.hidden) { sheet.querySelectorAll("details[open]").forEach(function (d) { d.open = false; }); if (window.setFoldAll) setFoldAll(); }
  }).observe(sheet, { attributes: true, attributeFilter: ["hidden"] });
  document.getElementById("btnSettings").onclick = function () { var sb = sheet.querySelector(".sheet-body"); if (sb) sb.classList.remove("still"); sheet.hidden = false; paintEdDl(); paintBk(); micPaint(); donatePaint(); };
  document.getElementById("closeSettings").onclick = function () { sheet.hidden = true; };
  sheet.addEventListener("click", function (e) { if (e.target === sheet) sheet.hidden = true; });
  document.getElementById("btnSearch").onclick = function () { location.hash = "#/search"; };
  // Elastic ends: pulling past the top or bottom of a scrolled screen stretches it a little, and it springs back on release.
  // The same on every list that scrolls by itself: Settings, the index, any sheet.
  function elastic(v, own, mv) {
    var y0 = null, edge = 0; mv = mv || v;
    function atEnd(dir) {
      if (own) return dir > 0 ? v.scrollTop <= 0 : v.scrollTop + v.clientHeight >= v.scrollHeight - 1;
      return dir > 0 ? window.scrollY <= 0 : window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;
    }
    v.addEventListener("touchstart", function (e) {
      y0 = e.touches.length === 1 && (own || !/^#\/p\//.test(location.hash)) && !e.target.closest("input[type=range]") ? e.touches[0].clientY : null; edge = 0;
      mv.classList.remove("springback");
    }, { passive: true });
    v.addEventListener("touchmove", function (e) {
      if (y0 === null) return;
      var y = e.touches[0].clientY;
      if (!edge) { var dir = y > y0 ? 1 : -1; if (y === y0 || !atEnd(dir)) return; edge = dir; y0 = y; }
      var d = (y - y0) * edge;
      if (d < 0) { edge = 0; mv.style.transform = ""; return; }
      if (e.cancelable) e.preventDefault();
      mv.style.transform = "translateY(" + (edge * 110 * (1 - Math.exp(-d / 260))).toFixed(1) + "px)";
    }, { passive: false });
    function release() { if (edge) { mv.classList.add("springback"); mv.style.transform = ""; } y0 = null; edge = 0; }
    v.addEventListener("touchend", release); v.addEventListener("touchcancel", release);
  }
  elastic(document.getElementById("view"), false);
  document.querySelectorAll(".sheet-body").forEach(function (el) { elastic(el, true); });
  elastic(document.getElementById("index"), true, document.getElementById("indexBody"));
  window.qBack = function () {
    if (tour.active()) { tour.close(); return true; }   // C5: Back closes the tour (marks it done)
    var ds = document.querySelectorAll(".dlg-back"), d = ds[ds.length - 1];   // the topmost one (a confirm can sit over the note dialog)
    if (d) { if (d._dismiss) d._dismiss(); else d.remove(); return true; }   // C14b: the home question saves q.uiAsk on any dismissal
    if (!sheet.hidden) { sheet.hidden = true; return true; }
    if (!indexSheet.hidden) { indexSheet.hidden = true; blurIn(indexSheet); return true; }
    var x = document.querySelector('#ayahBar button[data-c="x"]');
    if (x) { x.click(); return true; }
    if (/^#\/p\//.test(location.hash) && document.body.classList.contains("fs") && !pgFromHome) { fsSet(false); return true; }   // from home: straight home, not one back to leave full screen
    return navBack(true);
  };
  // Back (5.6): the first back goes one screen back, the next one home; two backs within 1.5 s anywhere leave the app
  // ("exit" tells MainActivity to finish). qBackN counts backs since the last screen the reader opened.
  var qBackN = 0, qBacking = false, qExitAt = 0;
  window.addEventListener("hashchange", function () { if (qBacking) qBacking = false; else qBackN = 0; });
  // 5.23 #5: the mushaf was opened from home: back goes straight home, however many in-mushaf hash moves (index sheet,
  // reading-by-voice jumps) were pushed since. Kept while moving between #/p/ and #/s/, cleared on any other screen.
  var pgFromHome = false;
  window.addEventListener("hashchange", function (e) {
    var o = (e.oldURL || "").split("#")[1] || "", n = location.hash;
    if (/^#\/(p|s)\//.test(n)) { if (o === "" || o === "/") pgFromHome = true; else if (!/^\/(p|s)\//.test(o)) pgFromHome = false; }
    else pgFromHome = false;
  });
  function navBack(hw) {
    var home = !location.hash || location.hash === "#/" || location.hash === "#", now = Date.now();
    if (HZPG && /^#\/(p|s)\//.test(location.hash)) { qBackN = 0; hzPgAbandon(); return true; }   // C12b: a programme piece on the page: back = «رجوع», to the station
    if (hzFrom && /^#\/(p|s|hifztest)\//.test(location.hash)) {
      hzFrom = false; qBackN = 0; location.hash = "#/hifzlog"; setTimeout(function () { window.scrollTo(0, 0); }, 0); return true;
    }
    if (location.hash === "#/hifzlog") { qBackN = 0; location.replace("#/"); return true; }   // 5.15c item 2
    if (hw && now - qExitAt < 1500) return "exit";
    if (hw) qExitAt = now;
    if (home) { if (hw) toast(window.LANG === "en" ? "Press back again to exit" : "اضغط رجوع مرة أخرى للخروج"); return true; }
    if (pgFromHome && /^#\/(p|s)\//.test(location.hash)) { pgFromHome = false; qBackN = 0; fsSet(false); location.replace("#/"); return true; }
    if (qBackN < 1 && history.length > 1) { qBackN++; qBacking = true; history.back(); }
    else { qBackN = 0; location.replace("#/"); }
    return true;
  }
  btnBack.onclick = function () { navBack(false); };
  // Before 3.0 there was only the scanned edition: carry its reading place and khatma over to the new default edition.
  if (EDS.harmain && load("edition", null) === null && edition !== "harmain" && (load("lastPage", null) !== null || load("khatma", null))) {
    var to = edition; useEdition("harmain"); switchEdition(to);
  }
  var thmOn = load("thematic", false);
  applySettings();

  // ---------- views ----------
  var homeTab = load("tab", "surah");

  var homeShown = false;   // true while the current screen is home, so a re-render on home keeps its scroll
  function showHome() {
    if (!homeShown) { window.scrollTo(0, 0); requestAnimationFrame(function () { if (homeShown) window.scrollTo(0, 0); }); }   // once more after layout / a keyboard resize
    homeShown = true;
    titleEl.textContent = "لوْح";
    btnBack.hidden = true;
    var last = load("last", null), lastPage = load(edKey("lastPage"), null);
    var html = "", hf = load("uiFocus", "r") === "h";   // C14b: «الحفظ والمراجعة» = the hifz card first and «متابعة القراءة» as one compact line; unset / «القراءة والأذكار» = the order as it was
    // 5.16 U5: with a memorised surah, «هدف اليوم» lives inside the «النهارده» card (one card, no repeat)
    // 5.26 #1: the resume button now lives only in «المراجعة»; C12b: «أكمل المقطع» of a programme piece left on the page; C14b: ONE hifz card (homeHifzCard), after the khatma card, or first with the hifz focus
    var td = todayCard(), hc = homeHifzCard(td), tdIn = !!td && hc === td && !hf;   // the goal ring lives in «اليوم» only when that card is the one shown
    // C18 (Q4): the FIRST card on the home takes the «متابعة القراءة» hero look: with the hifz focus that is the hifz card (hc, else the talqin resume card); «متابعة القراءة» then stays a compact line only while a hifz card is first
    var tq = tqPgCard(), hz = hf ? (hc ? heroCard(hc) + tq : heroCard(tq)) : hc + tq, compact = hf && !!(hc || tq);
    if (mode === "pages" && lastPage) {
      html += hero("سورة " + Q.s[surahOfPage(lastPage) - 1][0], "صفحة " + ar(lastPage) + " · الجزء " + JUZ_NAMES[juzOfPage(lastPage) - 1], compact);
    } else if (last) {
      html += hero("سورة " + Q.s[last[0] - 1][0], "الآية " + ar(last[1]), compact);
    } else html += hero("سورة الفاتحة", "ابدأ القراءة من أول المصحف", compact);
    var hj = hijri(new Date()), fs = fastOf(new Date());
    if (hj) html += '<div class="hj-bar">' + ic("moon") + "<span>" + new Date().toLocaleDateString(window.LANG === "en" ? "en-GB" : "ar-EG", { weekday: "long" }) + " " + hj.text + "</span>" + (fs ? "<small>يُستحب صيامه: " + fs + "</small>" : "") + "</div>";
    html += '<div class="home-row' + (tdIn ? " one" : "") + '"><button class="mini" id="tPrayer">' + ic("clock") + "<span>" + prayerTileText() + "</span></button>" + (tdIn ? "" : goalCard()) + "</div>";
    html = hf ? hz + html + khatmaCard() : html + khatmaCard() + hz;
    // 5.13 P2.2: the mic is always on the home screen: it finds the ayah being recited anywhere in the Quran, opens its
    // page and follows the reading there (the same rdToggle / rdHear as the mic on the mushaf)
    rdPage = null;
    view.innerHTML = html + '<div id="idx"></div>' + rdMicHtml();
    document.getElementById("kCard").onclick = function () { location.hash = "#/khatma"; };
    var tdG = document.getElementById("tdGo"); if (tdG) tdG.onclick = function (ev) { ev.stopPropagation(); hzWardTest(); };
    var tdC = document.getElementById("tdCard"); if (tdC) tdC.onclick = function () { location.hash = "#/hifzlog"; };
    var hpR = document.getElementById("hzPgRes"); if (hpR) hpR.onclick = hzPgResume;
    var tpR = document.getElementById("tqPgRes"); if (tpR) tpR.onclick = tqPgResume;
    document.getElementById("tPrayer").onclick = function () { location.hash = "#/prayer"; };
    document.getElementById("tGoal").onclick = function (ev) { ev.stopPropagation(); goalDialog(); };
    if (mode === "pages" && lastPage) document.getElementById("cont").onclick = function () { openPage(lastPage); };
    else if (last) document.getElementById("cont").onclick = function () { go(last[0], last[1]); };
    else document.getElementById("cont").onclick = function () { mode === "pages" ? openPage(pageOf(1, 1)) : go(1, 1); };
    var hzC = document.getElementById("hzHC"); if (hzC) {
      hzC.onclick = function () { location.hash = "#/talqin/p"; };
      var hzG = document.getElementById("hzHCGo"); if (hzG) hzG.onclick = function (ev) { ev.stopPropagation(); location.hash = "#/talqin/p"; };
      var hzX = document.getElementById("hzHCx"); if (hzX) hzX.onclick = function (ev) { ev.stopPropagation(); save("hzHomeX", 1); showHome(); };
    }
    mountIndex(document.getElementById("idx"), 0);
    focusQ.soon();
  }

  // C14b: the home's ONE hifz card, read from the stored fields only (no hzprog.js, no HZP.*):
  // a programme (st on/pause) -> «أكمل المقطع» if a piece was left on the page, else «مجلسك اليوم» + p.sum + the minutes; else «النهارده» (td) when something is memorised; else the invitation (hidden by its ✕ = q.hzHomeX)
  function homeHifzCard(td) {
    var p = load("hzProg", null), en = hzEn();
    if (majlisOn() && p && (p.st === "on" || p.st === "pause")) {
      var pc = hzPgCard(); if (pc) return pc;
      var sm = (en && p.sumEn) || p.sum, mn = p.sumM > 0 ? p.sumM : 0;
      return '<div class="kcard hz-hc" id="hzHC" role="button" tabindex="0"><span class="kc-txt"><small>' + (en ? "Today's session" : "مجلسك اليوم") + "</small>" + (sm ? "<b>" + esc(sm) + "</b>" : "") +
        (mn ? "<small>" + (en ? "The session takes about " + hzCnt(mn, "min") : "المجلس نحو " + hzCnt(mn, "min")) + "</small>" : "") + '</span><button type="button" class="td-go" id="hzHCGo">' + (en ? "Enter the session" : "ادخل المجلس") + "</button></div>";
    }
    if (td) return td;
    if (!majlisOn() || load("hzHomeX", 0)) return "";
    return '<div class="kcard hz-hc" id="hzHC" role="button" tabindex="0"><span class="kc-txt"><small>' + (en ? "Memorisation" : "برنامج الحفظ") + "</small><b>" + (en ? "Start the memorisation programme" : "ابدأ برنامج الحفظ") + "</b><small>" +
      (en ? "Your session: a daily plan the shaykh follows with you" : "مجلسك: خطة يومية يتابعك فيها الشيخ") + '</small></span><button type="button" class="td-go" id="hzHCGo">' + (en ? "Start" : "ابدأ") +
      '</button><button type="button" class="hz-hcx" id="hzHCx" aria-label="' + (en ? "Hide" : "إخفاء") + '">' + ic("x") + "</button></div>";
  }

  // C18: the card gets the .hero look (gradient, round button) by one extra class on its first element
  // C18b (owner): as the hero it is ONE tap target like «متابعة القراءة»: no inner buttons (✕, «ابدأ» / «ادخل المجلس», the goal ring, «اختبرني»), the round arrow instead, and the aria-label is the action
  function heroCard(h) {
    var lab = "", m = /<button[^>]*id="hzHCGo"[^>]*>([^<]*)<\/button>/.exec(h), b = /<b>([^<]*)<\/b>/.exec(h);
    if (m) lab = /^(ابدأ|Start)$/.test(m[1]) && b ? b[1] : m[1]; else if (/id="tdCard"/.test(h) && b) lab = b[1];
    h = h.replace(/<button[^>]*class="[^"]*(?:td-go|hz-hcx|td-goal)[^"]*"[^>]*>[\s\S]*?<\/button>/g, "").replace(/<svg class="ic[^>]*>[\s\S]*?<\/svg>(?=<\/div>$)/, "");
    h = h.replace(/<\/(div|button)>$/, '<span class="hero-go">' + ic("play") + "</span></$1>");
    return h.replace('class="', (lab ? 'aria-label="' + esc(lab) + '" ' : "") + 'class="hero hero-card ');
  }
  function hero(title, sub, compact) {
    return '<button class="hero' + (compact ? " hero-s" : "") + '" id="cont"><div class="hero-txt"><small>متابعة القراءة</small><b>' + title + "</b><span>" + sub +
      '</span></div><span class="hero-go">' + ic("play") + "</span></button>";
  }

  // Surah / juz index (فهرس), used on the home screen and in the index sheet.
  // current = surah to highlight and scroll to (0 for none).
  function mountIndex(box, current) {
    box.innerHTML = '<div class="tabs"><button data-t="surah">السور</button><button data-t="juz">الأجزاء</button></div>' +
      '<input class="input idx-filter" placeholder="ابحث عن سورة بالاسم أو الرقم"><ul class="list"></ul>';
    var list = box.querySelector(".list"), filter = box.querySelector(".idx-filter"), tabs = box.querySelectorAll(".tabs button");
    function render() {
      tabs.forEach(function (b) { b.classList.toggle("on", b.dataset.t === homeTab); });
      filter.hidden = homeTab !== "surah";
      var out = "";
      if (homeTab === "surah") {
        var raw = en(filter.value.trim()), f = norm(raw), lat = raw.toLowerCase();
        Q.s.forEach(function (s, i) {
          if (raw) {
            var ok = /^\d+$/.test(raw) ? +raw === i + 1
              : (f && norm(s[0]).indexOf(f) >= 0) || s[1].toLowerCase().indexOf(lat) >= 0;
            if (!ok) return;
          }
          out += '<li data-s="' + (i + 1) + '"' + (i + 1 === current ? ' class="cur"' : "") + '><div class="num"><span>' + ar(i + 1) +
            '</span></div><div class="name">' + s[0] + '</div><div class="meta">' + (s[2] ? "مدنية" : "مكية") + " · " + ar(s[3]) +
            " آية<br>صفحة " + ar(Q.p[i][0]) + "</div></li>";
        });
      } else {
        JUZ.forEach(function (p, i) {
          var txt = Q.t[p[0] - 1][p[1] - 1].split(" ").slice(0, 4).join(" ");
          out += '<li data-s="' + p[0] + '" data-a="' + p[1] + '"><div class="num"><span>' + ar(i + 1) + '</span></div><div class="name">الجزء ' +
            JUZ_NAMES[i] + '</div><div class="meta">' + Q.s[p[0] - 1][0] + " " + ar(p[1]) + " · صفحة " + ar(pageOf(p[0], p[1])) + "<br>" + '<span class="qq">' + esc(txt) + "…</span></div></li>";
        });
      }
      list.innerHTML = out;
    }
    tabs.forEach(function (b) {
      b.onclick = function () { homeTab = b.dataset.t; save("tab", homeTab); render(); };
    });
    filter.addEventListener("input", render);
    list.addEventListener("click", function (e) {
      var li = e.target.closest("li"); if (li) { filter.blur(); go(+li.dataset.s, li.dataset.a ? +li.dataset.a : 1); }
    });
    render();
    var cur = list.querySelector(".cur");
    if (cur) cur.scrollIntoView({ block: "center" });
  }

  var indexSheet = document.getElementById("index");
  var currentSurah = 0;
  document.getElementById("btnIndex").onclick = function () {
    indexSheet.hidden = false;
    mountIndex(document.getElementById("indexBody"), currentSurah);
  };
  document.getElementById("closeIndex").onclick = function () { indexSheet.hidden = true; blurIn(indexSheet); };
  // a field left focused in a closed sheet keeps the keyboard up and its later resize can scroll the screen underneath
  function blurIn(box) { var a = document.activeElement; if (a && box.contains(a) && a.blur) a.blur(); }

  function withTranslation(done) {
    if (window.TR_EN) { done(); return; }
    need("tr", "translation-en.js", function () { if (window.TR_EN) done(); });
  }
  function trOf(s, a) { return trOn && window.TR_EN ? '<span class="tr-en" dir="ltr">' + esc(TR_EN[s - 1][a - 1]) + "</span>" : ""; }
  function showSurah(s, a, nq) {
    if (tjOn && !nq && !window.TAJWEED) { withTajweed(function () { if (location.hash.indexOf("#/s/" + s + "/") === 0) route(); }); }
    if (trOn && !window.TR_EN) { withTranslation(function () { if (location.hash.indexOf("#/s/" + s + "/") === 0) route(); }); }
    var meta = Q.s[s - 1];
    currentSurah = s;
    titleEl.textContent = "سورة " + meta[0];
    btnBack.hidden = false;
    var html = '<div class="surah-head">سورة ' + meta[0] + "<small>" + (meta[2] ? "مدنية" : "مكية") + " · " + ar(meta[3]) +
      " آية · " + esc(meta[1]) + "</small></div>";
    if (s !== 1 && s !== 9) html += '<div class="basmala">' + BASMALA + "</div>";
    if (nq && mode === "pages") {
      html += '<button class="continue" id="toPage">افتح الآية ' + ar(a) + " في صفحة المصحف (صفحة " + ar(pageOf(s, a)) + ")" +
        "<small>الآية مظللة بالأصفر في صفحة المصحف</small></button>";
    }
    html += '<div class="page-tools"><button id="sHifz" aria-label="' + (hifz.on ? "إنهاء وضع الحفظ" : "وضع الحفظ والمراجعة") + '">' + ic(hifz.on ? "eye" : "eyeoff") + "</button></div>";
    html += '<div class="quran">';
    Q.t[s - 1].forEach(function (t, i) {
      var n = i + 1;
      for (var j = 0; j < 30; j++) if (JUZ[j][0] === s && JUZ[j][1] === n && n !== 1) html += '<span class="juz-mark">الجزء ' + JUZ_NAMES[j] + "</span>";
      html += '<span class="ayah' + (trOn ? " with-tr" : "") + '" id="a' + n + '" data-a="' + n + '">' + (nq ? highlight(s, n, nq) : ayahHtml(s, n)) + ' <span class="ayah-no">﴿' + ar(n) + "﴾</span>" + trOf(s, n) + "</span> ";
    });
    html += "</div>";
    html += '<div class="nav-row">' +
      (s < 114 ? '<button id="next">السورة التالية: ' + Q.s[s][0] + "</button>" : "") +
      (s > 1 ? '<button id="prev">السورة السابقة: ' + Q.s[s - 2][0] + "</button>" : "") + "</div>";
    view.innerHTML = html;

    if (nq && mode === "pages") document.getElementById("toPage").onclick = function () { openAyahPage(s, a, nq); };
    if (s < 114) document.getElementById("next").onclick = function () { go(s + 1, 1); };
    if (s > 1) document.getElementById("prev").onclick = function () { go(s - 1, 1); };

    document.getElementById("sHifz").onclick = function () { hifzToggle(); };
    if (hifz.on) { hifz.pages = null; hifz.box = null; }   // the text view: no page to turn or follow
    if (hifz.on) hifzMount(Q.t[s - 1].map(function (t, i) { return s + ":" + (i + 1); }), function () {
      view.querySelectorAll(".ayah").forEach(function (x) {
        var k = s + ":" + x.dataset.a, bad = hifz.shown[k] ? reciteBad(k) : [], sig = bad.join(",");
        x.classList.toggle("hid", !hifz.shown[k]);
        // back from a cut session (5.57 A7-b): the words said last, faded; in a hidden ayah all its words said before the cut
        var pw = hzPrevWords().filter(function (y) { return y.indexOf(k + ":") === 0; }).length, said = pw && !hifz.shown[k] ? +hifz.test.at.split(":")[2] : 0;
        x.classList.toggle("hz-prevay", !!pw && !said);
        if (said && !bad.length) sig = "at" + said;
        // a recited ayah with wrong words: its words written plainly with those in red
        if (sig !== (x.dataset.rc || "")) {
          x.dataset.rc = sig; var ws = rWords(k);
          x.innerHTML = (said ? '<span class="hz-said">' + ws.slice(0, said).join(" ") + "</span> " + ws.slice(said).join(" ") : sig ? ws.map(function (w, i) { return bad.indexOf(i) >= 0 ? '<span class="rc-bad">' + w + "</span>" : w; }).join(" ") : ayahHtml(s, +x.dataset.a)) +
            ' <span class="ayah-no">﴿' + ar(+x.dataset.a) + "﴾</span>" + trOf(s, +x.dataset.a);
        }
      });
    });
    var lp = null, lpDone = 0, qv = view.querySelector(".quran");
    qv.addEventListener("pointerdown", function (e) {
      if (hifz.on || e.button) return; var x0 = e.clientX, y0 = e.clientY, sp = e.target.closest(".ayah"); if (!sp) return;
      clearTimeout(lp); lp = setTimeout(function () {
        lp = null; var n = rWords(s + ":" + sp.dataset.a).length, wi = wordAt(sp, x0, y0); if (wi < 0) return;
        lpDone = Date.now(); if (navigator.vibrate) try { navigator.vibrate(15); } catch (er) {}
        wi = Math.min(wi, n - 1); wordSheet(s, +sp.dataset.a, wi, rWords(s + ":" + sp.dataset.a)[wi]);
      }, 480);
      sp._lpMove = function (ev) { if (Math.abs(ev.clientX - x0) > 10 || Math.abs(ev.clientY - y0) > 10) { clearTimeout(lp); lp = null; } };
      qv._lpSp = sp;
    });
    qv.addEventListener("pointermove", function (e) { if (lp && qv._lpSp && qv._lpSp._lpMove) qv._lpSp._lpMove(e); });
    ["pointerup", "pointercancel"].forEach(function (t) { qv.addEventListener(t, function () { clearTimeout(lp); lp = null; }); });
    qv.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    qv.addEventListener("click", function (e) {
      var sp = e.target.closest(".ayah"); if (!sp) return;
      if (Date.now() - lpDone < 700) return;   // the click that ends a long press
      if (hifz.on) return hifzFlip(s + ":" + sp.dataset.a);
      view.querySelectorAll(".ayah.sel").forEach(function (x) { x.classList.remove("sel"); });
      sp.classList.add("sel");
      save("last", [s, +sp.dataset.a]);
      ayahBar(s, +sp.dataset.a, function () { sp.classList.remove("sel"); });
    });

    var target = document.getElementById("a" + a);
    if (a > 1 && target) {
      target.classList.add("sel");
      setTimeout(function () { scrollUnderBar(target); }, 0);   // the ayah sits at the top, just under the bar
    } else {
      window.scrollTo(0, 0);
    }
    player.paint();
    var last = load("last", null);
    if (!last || last[0] !== s) save("last", [s, a]);
  }

  var lastQuery = "";
  // Search with conditions, as in Google: words separated by spaces must all be in the ayah; OR (or | or أو) between
  // words means either; a minus before a word (-word) leaves out ayat that have it; "words in quotes" must come together
  // in that order; brackets group, e.g. (موسى OR هارون) فرعون -السحرة. Each word matches anywhere in a word of the ayah,
  // as the plain search does. Returns {test(indexRow), marks: [the words to mark]} or null when there is nothing to look for.
  var SEARCH_HELP = '<div class="s-help"><b>البحث بالشروط</b>' +
    '<p><code>الصلاة الزكاة</code> الآيات التي فيها الكلمتان معًا</p>' +
    '<p><code>موسى OR هارون</code> أيٌّ منهما، ويصلح <code>|</code> أو <code>أو</code> مكان OR</p>' +
    '<p><code>الجنة -الأنهار</code> فيها الجنة وليس فيها الأنهار</p>' +
    '<p><code>"رب العالمين"</code> الكلمات متتالية بنفس الترتيب</p>' +
    '<p><code>(موسى OR هارون) فرعون</code> الأقواس لتجميع الشروط</p></div>';
  function parseQuery(raw) {
    var toks = [], re = /\s*(?:("[^"]*"?)|(\()|(\))|(\|)|(-?)([^\s()"|]+))/g, m, marks = [];
    while ((m = re.exec(raw))) {
      if (m[1] !== undefined) toks.push({ t: "w", v: norm(m[1].replace(/"/g, "")), not: false });
      else if (m[2]) toks.push({ t: "(" }); else if (m[3]) toks.push({ t: ")" }); else if (m[4]) toks.push({ t: "or" });
      else if (/^(OR|or|أو)$/.test(m[6]) && !m[5] && toks.length && toks[toks.length - 1].t !== "or") toks.push({ t: "or" });
      else toks.push({ t: "w", v: norm(m[6]), not: m[5] === "-" });
      if (re.lastIndex === m.index) re.lastIndex++;
    }
    toks = toks.filter(function (x) { return x.t !== "w" || x.v; });
    if (toks.length && toks[toks.length - 1].t === "or") toks.pop();
    var i = 0;
    function term(v, not) { return function (r) { return (r[2].indexOf(v) >= 0 || r[3].indexOf(v) >= 0) !== not; }; }
    function orExpr() {
      var parts = [andExpr()];
      while (i < toks.length && toks[i].t === "or") { i++; parts.push(andExpr()); }
      parts = parts.filter(Boolean);
      return parts.length < 2 ? parts[0] || null : function (r) { return parts.some(function (f) { return f(r); }); };
    }
    function andExpr() {
      var parts = [];
      while (i < toks.length && toks[i].t !== "or" && toks[i].t !== ")") {
        var x = toks[i++], f = null;
        if (x.t === "(") { f = orExpr(); if (i < toks.length && toks[i].t === ")") i++; }
        else if (x.t === "w") {
          f = term(x.v, x.not);
          if (!x.not && x.v.replace(/ /g, "").length >= 2) marks.push(x.v);
        }
        if (f) parts.push(f);
      }
      return !parts.length ? null : function (r) { return parts.every(function (f) { return f(r); }); };
    }
    var test = orExpr();
    // The one-word search keeps its old rule of two letters at least.
    if (!test || !marks.length) return null;
    return { test: test, marks: marks };
  }
  function showSearch(q) {
    titleEl.textContent = "البحث";
    btnBack.hidden = false;
    view.innerHTML = '<div class="q-row"><div class="q-wrap"><input id="q" class="input" type="search" placeholder="ابحث في الآيات والسور، أو ٢:٢٥٥" autocomplete="off"><button id="qClr" class="q-clr" aria-label="مسح" hidden>×</button></div>' +
      '<button id="qMic" class="q-mic" aria-label="أوامر صوتية">' + ic("mic") + "</button></div>" + '<p class="hint q-mic-hint" hidden></p><div id="res"></div>';
    var input = document.getElementById("q"), res = document.getElementById("res");
    input.value = q || lastQuery;
    var timer, hq = "";
    function run() {
      if (!input.isConnected) return;
      hq = "";
      var raw = input.value.trim(); lastQuery = raw;
      history.replaceState(null, "", "#/search?q=" + encodeURIComponent(raw));
      if (!raw) { res.innerHTML = '<p class="hint">ابحث بالكلمات دون تشكيل، مثل: الصلاة، يؤمنون، الرحمن. أو اكتب رقم السورة والآية مثل 2:255.</p>' +
        '<p class="hint">🎤 اضغط على الميكروفون وقل أمرًا: «افتح سورة الكهف»، «صفحة خمسين»، «الجزء الثلاثين»، «سورة البقرة آية مائة»، «آية الكرسي»، «شغّل»، «وقف»، «الصفحة التالية»، «مواقيت الصلاة»، «أذكار الصباح». أو اقرأ آية وسيظهر لك مكانها.</p>' + SEARCH_HELP; return; }
      var m = en(raw).match(/^(\d{1,3})\s*[:\/\-\s]\s*(\d{1,3})$/);
      if (m) {
        var s = +m[1], a = +m[2];
        if (s >= 1 && s <= 114 && a >= 1 && a <= Q.s[s - 1][3]) {
          res.innerHTML = item(s, a); return;
        }
      }
      var qx = parseQuery(raw);
      if (!qx) { res.innerHTML = '<p class="hint">اكتب حرفين على الأقل.</p>'; return; }
      hq = qx.marks.join("|");
      if (!index) buildIndex();
      var hits = [];
      for (var i = 0; i < index.length; i++) if (qx.test(index[i])) hits.push(index[i]);
      var nr = norm(raw), extra = "";
      if (nr.length >= 2) {
        var sur = []; for (var si = 0; si < 114; si++) if (norm(Q.s[si][0]).indexOf(nr) >= 0) sur.push(si + 1);
        if (sur.length) extra += '<div class="sr-sec"><b>السور</b><div class="sr-chips">' + sur.slice(0, 12).map(function (x) { return '<a href="#/s/' + x + '/1">' + ar(x) + ". " + Q.s[x - 1][0] + "</a>"; }).join("") + "</div></div>";
        // The search is the Quran's: ayahs and surah names only (adhkar and duas have their own screens).
      }
      var html = extra + '<p class="hint">' + (hits.length ? "عدد النتائج: " + ar(hits.length) + (hits.length > 300 ? " (تُعرض أول ٣٠٠)" : "") : "لا توجد نتائج") + "</p>";
      hits.slice(0, 300).forEach(function (r) { html += item(r[0], r[1]); });
      res.innerHTML = html;
    }
    function item(s, a) {
      return '<div class="result" data-s="' + s + '" data-a="' + a + '"><div class="ref">سورة ' + Q.s[s - 1][0] + " · الآية " + ar(a) +
        " · الجزء " + ar(juzOf(s, a)) + " · صفحة " + ar(pageOf(s, a)) + '</div><div class="txt">' + highlight(s, a, hq) + "</div></div>";
    }
    var clr = document.getElementById("qClr");
    function syncClr() { clr.hidden = !input.value; }
    input.addEventListener("input", function () { syncClr(); clearTimeout(timer); timer = setTimeout(run, 200); });
    // Own clear button: the native one is a tiny target in the Android WebView and left the old query in place.
    clr.addEventListener("mousedown", function (e) { e.preventDefault(); });
    clr.onclick = function () { clearTimeout(timer); input.value = ""; syncClr(); run(); input.focus(); };
    syncClr();
    var mic = document.getElementById("qMic"), mh = view.querySelector(".q-mic-hint");
    mic.onclick = function () {
      voiceListen(function (text, kind) {
        if (!input.isConnected) return;
        if (kind === "listening") { mic.classList.add("on"); mh.hidden = false; mh.textContent = "أسمعك… قل أمرًا مثل «افتح سورة الكهف» أو «صفحة خمسين»، أو اقرأ آية."; return; }
        if (kind === "end") { mic.classList.remove("on"); return; }
        input.value = text; syncClr(); mic.classList.toggle("on", kind !== "final");
        if (kind !== "final") return;
        mh.hidden = true;
        var got = voiceLocate(text), near = voiceAyahs(text);
        asrStat(got ? "loc" : "lost");
        if (got) near = [[1, got.s, got.a]].concat(near.filter(function (x) { return x[1] !== got.s || x[2] !== got.a; })).slice(0, 5);
        if (!(got || (near.length && near[0][0] >= 0.85)) && voiceRun(text)) return;
        run();
        if (near.length) res.insertAdjacentHTML("afterbegin", '<div class="sr-sec"><b>أقرب آيات لقراءتك</b></div>' + near.map(function (x) { return item(x[1], x[2]); }).join(""));
      });
    };
    // Opens the ayah highlighted on its mushaf page (or in the text view), with the search word marked.
    res.addEventListener("click", function (e) {
      var d = e.target.closest(".result"); if (!d) return;
      var s = +d.dataset.s, a = +d.dataset.a;
      if (mode === "pages") openAyahPage(s, a, hq);
      else location.hash = "#/s/" + s + "/" + a + (hq ? "?h=" + encodeURIComponent(hq) : "");
    });
    run();
    if (!input.value) input.focus();
  }

  // Tajweed colours on the scan: a transparent layer with the ink of each tajweed letter recoloured
  // (tools/page_geometry/tajweed_pages.py). Shown when the setting is on (CSS, :root.tjpg).
  function tjLayer(n) {
    return (EDS[edition].tj && n >= Q.first && n <= Q.last ? '<img class="tjo" alt="" loading="lazy" src="' + EDS[edition].tj + pad(n) + '.webp" onerror="this.remove()">' : "") + thmLayer(n);
  }
  // «التفصيل الموضوعي» colours (thematic.js, Dar al-Fajr al-Islami): each ayah's boxes tinted by its topic colour.
  var thmPages = null, thmEd = null;
  var THM_COL = [["#e6f6fa", "#c9ebf2"], ["#e9f5e6", "#cfeac6"], ["#f8dde0", "#efbfc3"], ["#fdf8dc", "#fbefaa"], ["#ece3f0", "#d8c9e8"], ["#fee4d4", "#fdcdb0"], ["#fde3ef", "#f9cadf"]];
  var THM_NAMES = ["آيات الله في الكون والأنفس، وفضله على عباده", "النبي ﷺ والمؤمنون وجزاؤهم والجنة", "آيات الأحكام", "قصص الرسل والأنبياء والأمم السابقة", "القرآن الكريم، وصفات الإنسان، والرد على المشركين، وسنة الله في خلقه", "يوم القيامة وعلاماته، والموت والقبر والحساب والحشر والبعث", "جهنم وأوصافها، وعذاب المشركين والكافرين فيها"];
  function thmLayer(n) {
    if (!thmOn || !window.THEMATIC || !Q.r) return "";
    if (thmEd !== edition || !thmPages) {
      thmPages = {}; thmEd = edition;
      Q.r.forEach(function (sur, si) { sur.forEach(function (bs, ai) { (bs || []).forEach(function (b) { (thmPages[b[0]] = thmPages[b[0]] || []).push([si, ai, b]); }); }); });
    }
    return (thmPages[n] || []).map(function (x) {
      var k = THEMATIC[x[0]].charCodeAt(x[1]) - 97, b = x[2]; if (!(k >= 0)) return "";
      return '<i class="thm" style="background:' + THM_COL[k >> 1][k & 1] + ";left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + '%"></i>';
    }).join("");
  }
  // Tablet held sideways: two pages side by side like an open mushaf (the even page on the right, as printed: 2-3, 4-5, ...).
  // Width >= 800 also covers fold inner screens (about 841 wide in landscape).
  function spreadOn() { return mode === "pages" && spreadPref && window.innerWidth > window.innerHeight && window.innerWidth >= 800 && window.innerHeight >= 500; }
  var lastSpread = null;
  window.addEventListener("resize", function () {
    if (turnMode === "v") return;
    if (/^#\/p\//.test(location.hash) && lastSpread !== null && spreadOn() !== lastSpread) route();
  });
  // ---------- vertical reading: every page of the edition in one scroll ----------
  // vAddr: the address this view opened with or wrote itself. An address that differs was asked for by something else (the next place of
  // a test, a button) and waits for its hashchange: the scroll watcher must not write the page on screen over it (5.57: the next
  // place of a random review was lost when the page was still moving).
  var vAddr = "";
  function vUrl(h) { history.replaceState(null, "", h); vAddr = location.hash; }
  var vCur = 0, vHold = false, vHz = null, vGen = 0, vObs = null;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  function pageRatio() { return edition === "harmain" ? 160.6 : edition === "kfgqpc" ? 143.7 : edition === "kfold" ? 143.5 : 141.4; }   // page image height as % of its width
  function showPagesV(n, hl) {
    var ed = EDS[edition], ratio = pageRatio(), html = '<div class="vpages">';
    vAddr = location.hash;
    btnBack.hidden = false;
    document.body.classList.add("vread");
    for (var p = Q.min; p < Q.count; p++) {
      // vp-c is the visible (cropped) part; the .page-box inside keeps the whole image's coordinates, so ayah boxes,
      // taps and masks stay aligned (the same crop as showPage, 5.6)
      var vc = ed.crop && p >= (ed.cropFrom || 0) ? ed.crop : null, vl = vc ? (ed.mirror && p % 2 ? vc[1] : vc[3]) : 0, vr = vc ? (ed.mirror && p % 2 ? vc[3] : vc[1]) : 0;
      var cw = vc ? 1 - (vl + vr) / 100 : 1, ch = vc ? 1 - (vc[0] + vc[2]) / 100 : 1;
      html += '<div class="vp-c" style="padding-top:' + ratio * ch / cw + '%"><div class="page-box vp ' + pgSide(p) + '" data-p="' + p + '" style="width:' + 100 / cw + "%;height:" + 100 / ch + "%;left:" + (-vl / cw) + "%;top:" + (vc ? -vc[0] / ch : 0) + '%"><img loading="lazy" alt="صفحة ' + p + '" src="' + ed.dir + pad(p) + '.avif">' + tjLayer(p) + "</div></div>";
    }
    view.innerHTML = html + "</div>" + rdMicHtml() + rdTestHtml() + '<div class="vbar"><button id="vPlay" class="dark-btn play-btn" aria-label="استماع">' + ic("aplay") +
      '</button><button id="vDark" class="dark-btn" aria-label="قراءة ليلية">' + ic(pageIsDark() ? "sun" : "moon") + "</button></div>";
    var list = view.querySelector(".vpages"), hl0 = hl;
    // 5.36 #25: loading="lazy" only fetches; the AVIF was still decoded at raster time (~60 ms), so fast scrolling showed blank pages.
    // Decode each page (and its tajweed layer) while it is still about 1.5 screens away, once per box.
    if (vObs) vObs.disconnect();
    if ("IntersectionObserver" in window) {
      vObs = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          vObs.unobserve(e.target);
          e.target.querySelectorAll("img").forEach(function (im) { if (im.decode) im.decode().catch(function () {}); });
        });
      }, { rootMargin: "150% 0px" });
      list.querySelectorAll(".vp-c").forEach(function (b) { vObs.observe(b); });
    }
    var vbar =document.querySelector(".bar"); if (vbar) root.style.setProperty("--barh", vbar.offsetHeight + "px");
    function boxOf(p) { return list.querySelector('.page-box[data-p="' + p + '"]'); }
    // An image that is not the usual page shape: set its real height, keeping the place being read still.
    list.addEventListener("load", function (e) {
      var im = e.target; if (im.tagName !== "IMG" || im.classList.contains("tjo")) return;
      var bx = im.parentNode.parentNode, r = im.naturalHeight / im.naturalWidth * 100;
      if (Math.abs(r - ratio) < 0.3 || EDS[edition].crop) return;
      var top = bx.getBoundingClientRect().top, h0 = bx.offsetHeight;
      bx.style.paddingTop = r + "%";
      if (top < 0) window.scrollBy(0, bx.offsetHeight - h0);
    }, true);
    function setCur(p) {
      if (p === vCur) return;
      vCur = p;
      titleEl.textContent = "صفحة " + ar(p);
      currentSurah = p >= Q.first && p <= Q.last ? surahOfPage(p) : 0;
      if (!hl0) vUrl("#/p/" + p);
      save(edKey("lastPage"), p);
      mkPaint();
      trackPage(p);
      if (hifz.on) vHifz(p);
    }
    // Memorisation / recitation in the scroll view: the page on screen is masked; finishing it scrolls to the next one,
    // which then becomes the masked page.
    function vHifz(p) {
      hifzPagesMount([p], boxOf);
      vHide(p);
      hifz.next = function () {
        var b = p + 1 <= Q.last && boxOf(p + 1); if (!b) return;
        hifz.vgo = p + 1;
        var bar = document.querySelector(".bar").offsetHeight, gap = 0;
        // 5.37 #27: while reciting / reading the line is kept in capKeep's band (30% of the free space under the bar); go straight there,
        // so capKeep (700 ms later) finds the line in place and does not scroll back up: one scroll owner, one movement.
        if (recite.on || rd.on) { var lim = capTop() - 12; gap = Math.max(0, (lim - bar - 8 - 40) * 0.3) + 8; capBusy = Date.now(); capHoldOff(); }
        window.scrollTo({ top: b.getBoundingClientRect().top + window.scrollY - bar - gap, behavior: "smooth" });
      };
    }
    // The scroll watcher found another page across the screen (5.11 phone #19: the page reached used to stay blank,
    // since only setCur masked a page). While reciting, the masked page is kept until the turn to the next one
    // (hifz.next) or until it has gone off the top, so a page edge passing 40% does not open its unrecited ayat.
    vHz = function (p) {
      var cur = hifz.pages && hifz.pages[0]; if (!hifz.on || p === cur) return;
      if (recite.on && p !== hifz.vgo && cur) {
        var cb = boxOf(cur), bh = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight;
        if (cb && cb.getBoundingClientRect().bottom > bh) return;
      }
      hifz.vgo = null; vHifz(p);
    };
    rdPage = { pages: null, mark: function (s, a) { mark(s, a); ayahBar(null); var b = Q.r[s - 1][a - 1][0], bx = b && boxOf(b[0]);
      // a far ayah (found anywhere in the Quran) is jumped to at once and put in place again once the pages around it
      // have loaded; a near one scrolls smoothly
      function go(smooth) { if (!bx.isConnected) return; var r = bx.getBoundingClientRect(), y = r.top + r.height * b[2] / 1000; if (y < 80 || y > innerHeight * 0.7) window.scrollBy({ top: y - innerHeight * 0.3, behavior: smooth ? "smooth" : "auto" }); }
      if (bx) { var far = Math.abs(bx.getBoundingClientRect().top) > innerHeight * 2; go(!far); if (far) { setTimeout(go, 400); setTimeout(go, 1200); } setCur(+bx.dataset.p); vUrl("#/p/" + bx.dataset.p + "?a=" + s + ":" + a); } }, box: boxOf, turn: null };
    function mark(s, a) {
      list.querySelectorAll(".ayah-box").forEach(function (x) { x.remove(); });
      hl0 = s ? { s: s, a: a } : null;
      if (!s) { ayahBar(null); vUrl("#/p/" + vCur); return; }
      vUrl("#/p/" + vCur + "?a=" + s + ":" + a);
      ((Q.r && Q.r[s - 1] && Q.r[s - 1][a - 1]) || []).forEach(function (b) {
        var bx = boxOf(b[0]); if (!bx) return;
        var d = document.createElement("div"); d.className = "ayah-box";
        d.style.cssText = "left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + "%";
        bx.appendChild(d);
      });
      ayahBar(s, a, function () { mark(null); }, function () { location.hash = "#/s/" + s + "/" + a; });
    }
    pageWordPress(list);
    list.addEventListener("click", function (e) {
      if (Date.now() - lpPageAt < 700 || Date.now() - pinchAt < 500) return;   // the click that ends a long press (word meaning)
      if (!tapMark) { abClose(); return; }   // marking is off: a tap only clears a choice left from before
      var bx = e.target.closest(".page-box"); if (!bx) return;
      var r = bx.getBoundingClientRect(), hit = ayahAt(+bx.dataset.p, (e.clientX - r.left) / r.width * 1000, (e.clientY - r.top) / r.height * 1000);
      if (!hit || (hl0 && hl0.s === hit[0] && hl0.a === hit[1])) mark(null); else mark(hit[0], hit[1]);
    });
    document.getElementById("vPlay").onclick = function () {
      if (hl0) { var t = hl0; mark(null); player.play(t.s, t.a); return; }
      var f = firstAyahOfPage(vCur); if (f) player.play(f[0], f[1]);
    };
    document.getElementById("vDark").onclick = function () {
      setPageBg(pageIsDark() ? load("pageBgDay", PAPER) : load("pageBgNight", NIGHT));
      this.innerHTML = ic(pageIsDark() ? "sun" : "moon");
    };
    player.paint();
    vCur = 0;
    var start = boxOf(n) || boxOf(Q.first);
    setCur(n);
    if (hl) mark(hl.s, hl.a);
    hmHlDraw(boxOf);
    // Right after the app opens the first scroll can be ignored, which used to reopen the vertical reading at page 1.
    // Keep placing the page until it holds, and let the scroll watcher wait meanwhile.
    vHold = true;
    var g = ++vGen;
    (function place(k) {
      if (g !== vGen) return;   // a newer render owns the hold
      if (!document.body.contains(start)) { vHold = false; return; }
      // An ayah opened from search or a link goes to the top of the screen, just under the bar.
      var f = (hl || hmR) && list.querySelector(".ayah-box, .hm-hl"), y = (f || start).getBoundingClientRect().top + window.scrollY - document.querySelector(".bar").offsetHeight - (f ? 8 + hzBarH() : 0);
      window.scrollTo(0, y);
      // The browser may also put the scroll back to the top when the app finishes loading, so hold on until then.
      if ((Math.abs(window.scrollY - y) > 2 || document.readyState !== "complete" || k < 3) && k < 600) return requestAnimationFrame(function () { place(k + 1); });
      vHold = false;
    })(0);
    if (hmR) hmKeep(function () { return list.querySelector(".hm-hl"); });   // 5.26 #48
    setCur(n);
  }
  // Which page is being read: the one across the upper part of the screen.
  window.addEventListener("scroll", function () {
    var list = view.querySelector(".vpages"); if (!list || vHold || location.hash !== vAddr) return;
    var el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight * 0.4), bx = el && el.closest(".page-box");
    if (bx && bx.dataset.p) {
      var p = +bx.dataset.p;
      if (p !== vCur) { vCur = p; titleEl.textContent = "صفحة " + ar(p); currentSurah = p >= Q.first && p <= Q.last ? surahOfPage(p) : 0;
        vUrl("#/p/" + p + ((/\?a=.*$/.exec(location.hash) || [""])[0])); save(edKey("lastPage"), p); trackPage(p); mkPaint(); }
      if (hifz.on && vHz) vHz(p);
    }
  }, { passive: true });

  // Scrolls so that el's top edge sits just under the sticky bar (not in full screen, where the bar is gone).
  function scrollUnderBar(el) {
    var bar = document.querySelector(".bar"), h = bar && !document.body.classList.contains("fs") ? bar.offsetHeight : 0;
    window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.pageYOffset - h - hzBarH() - 8));
  }
  // C17: the programme's fixed session bar (#hzPgBar, 58 px since C17b: 44 px buttons; the header sits under it, body.has-hzpg .bar) is not drawn yet when the page first scrolls
  function hzBarH() { return HZPG ? (document.getElementById("hzPgBar") || { offsetHeight: 58 }).offsetHeight : 0; }
  // ---------- auto scroll (text view and vertical pages) at a chosen speed ----------
  var SPEEDS = [8, 14, 22, 34, 50, 75, 110];   // px a second
  var auto = { on: false, speed: Math.min(SPEEDS.length - 1, load("autoSpeed", 2)), t: 0, acc: 0 };
  function autoStep(ts) {
    if (!auto.on) return;
    if (auto.t) {
      auto.acc += (ts - auto.t) / 1000 * SPEEDS[auto.speed];
      var px = Math.floor(auto.acc);
      if (px) { window.scrollBy(0, px); auto.acc -= px; }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) { autoSet(false); return; }
    }
    auto.t = ts; requestAnimationFrame(autoStep);
  }
  // Three seconds after auto-scroll starts (and after the last tap on its bar) the screen goes full screen by itself.
  var autoFsT = 0, autoFs = false;
  function autoFsArm() {
    clearTimeout(autoFsT);
    autoFsT = setTimeout(function () { if (auto.on && !window.QA_NOFS && !document.body.classList.contains("fs")) { autoFs = true; fsSet(true); } }, 3000);
  }
  function autoSet(on) {
    auto.on = on; auto.t = 0; auto.acc = 0;
    document.body.classList.toggle("autoing", on);
    var bar = document.getElementById("autoBar");
    clearTimeout(autoFsT);
    if (!on) { if (bar) bar.remove(); if (autoFs) { autoFs = false; if (!/^#\/p\//.test(location.hash) || turnMode === "v") fsSet(false); } return; }
    autoFsArm();
    if (!bar) {
      bar = document.createElement("div"); bar.id = "autoBar"; bar.className = "auto-bar";
      bar.innerHTML = '<button data-c="slow" aria-label="أبطأ">−</button><span class="auto-sp"></span><button data-c="fast" aria-label="أسرع">+</button><button data-c="stop" class="auto-stop">إيقاف</button>';
      bar.onclick = function (e) {
        var c = (e.target.closest("button") || {}).dataset; c = c && c.c; if (!c) return;
        if (c === "stop") return autoSet(false);
        autoFsArm();
        auto.speed = Math.max(0, Math.min(SPEEDS.length - 1, auto.speed + (c === "fast" ? 1 : -1))); save("autoSpeed", auto.speed);
        bar.querySelector(".auto-sp").textContent = "السرعة " + ar(auto.speed + 1);
      };
      document.body.appendChild(bar);
    }
    bar.querySelector(".auto-sp").textContent = "السرعة " + ar(auto.speed + 1);
    requestAnimationFrame(autoStep);
  }
  document.getElementById("btnAuto").onclick = function () { autoSet(!auto.on); };
  // Leaving the app holds the scroll where it is; coming back carries on from there at the same speed (no jump).
  document.addEventListener("visibilitychange", function () { auto.t = 0; auto.acc = 0; if (!document.hidden && auto.on) toast("استؤنف التمرير التلقائي"); });

  // Memorisation masks over mushaf pages (page view and scroll view): the ayat printed on `pages`, masked line by line.
  function hifzPagesMount(pages, boxOf) {
    var items = [];
    for (var hs = surahOfPage(pages[0] - 1); hs <= surahOfPage(pages[pages.length - 1]) && hs <= 114; hs++)
      for (var ha = 1; ha <= Q.s[hs - 1][3]; ha++) {
        var rs = (Q.r && Q.r[hs - 1] && Q.r[hs - 1][ha - 1]) || [];
        if (rs.some(function (b) { return pages.indexOf(b[0]) >= 0; })) items.push(hs + ":" + ha);
      }
    hifz.pages = pages; hifz.box = boxOf;
    hifzMount(items, function () {
      view.querySelectorAll(".hifz-mask, .rc-badw, .rc-unsw, .rc-skipw, .hz-prevw").forEach(function (x) { x.remove(); });
      // 5.26 #11: the 5.24 look: ONE rounded grey box per run of hidden words on a line (measured word boxes, else the letter-count
      // estimate); a word shows once it is judged, tapped / «فكّرني» or its ayah is revealed. Ayah markers are not words: never covered.
      var V = hzV();
      hzPrevWords().forEach(function (x) { var q = x.split(":"), k = q[0] + ":" + q[1]; wordBoxes(+q[0], +q[1], rWords(k), +q[2], boxOf, "hz-prevw", k); });
      items.forEach(function (k) {
        var sa = k.split(":"), wl = rWords(k), rs0 = Q.r[sa[0] - 1][sa[1] - 1];
        var shownAy = !!hifz.shown[k], wb = shownAy ? null : hzWb(k);
        var cls = function (i) {
          var x = k + ":" + i, v = V[x];
          if (hzLive() && recite.skp && recite.skp[x] && !(x in V)) return "rc-skipw";   // #29: skipped, violet until read
          if (shownAy) return (recite.disp || recite.V || {})[x] === 0 ? "rc-badw" : null;
          return v === 0 ? "rc-badw" : v === 2 ? "rc-unsw" : null;
        };
        wl.forEach(function (w, i) { var c = cls(i); if (c && (shownAy || !hzHidden(k, i, V) || c === "rc-skipw")) wordBoxes(+sa[0], +sa[1], wl, i, boxOf, c, k); });
        if (shownAy) return;
        var lw = function (w) { return norm(w).length + 1; }, tot = wl.reduce(function (t, w) { return t + lw(w); }, 0);
        var span = rs0.reduce(function (t, r) { return t + r[3] - r[1]; }, 0), acc = 0, cs = [], mids = [], c0 = 0;
        wl.forEach(function (w) { cs.push(c0); mids.push((c0 + lw(w) / 2) / tot * span); c0 += lw(w); });
        rs0.forEach(function (b, li) {
          var x0 = acc, x1 = acc + b[3] - b[1]; acc = x1;
          var mine = [];
          if (wb) wb.forEach(function (ps, i) { if (ps.some(function (q) { return q[0] === li; })) mine.push(i); });
          else mids.forEach(function (m, i) { if (m >= x0 && m < x1) mine.push(i); });
          var bx = boxOf(b[0]); if (!bx || !mine.length) return;
          // runs of consecutive hidden words on this line
          var runs = [], cur = null;
          mine.forEach(function (i) { if (hzHidden(k, i, V)) { if (cur) cur.push(i); else runs.push(cur = [i]); } else cur = null; });
          runs.forEach(function (run) {
            var R;
            if (wb) R = hzWbMask(wb, li, run, mine.filter(function (i) { return run.indexOf(i) < 0; }));
            else {   // letter-count estimate: the run's span along the line (right to left)
              var a0 = x0 / span * tot, a1 = x1 / span * tot, W = b[3] - b[1];
              var pos = function (c) { return b[3] - (Math.min(a1, Math.max(a0, c)) - a0) / (a1 - a0) * W; };
              var last = run[run.length - 1], l = last === mine[mine.length - 1] ? b[1] : pos(cs[last] + lw(wl[last]));
              R = [l, b[2] + 5, pos(cs[run[0]]), b[4] - 4];
            }
            if (!R) return;
            var d = document.createElement("div"); d.className = "hifz-mask"; d.dataset.k = k;
            d.style.cssText = "left:" + R[0] / 10 + "%;top:" + R[1] / 10 + "%;width:" + (R[2] - R[0]) / 10 + "%;height:" + (R[3] - R[1]) / 10 + "%";
            bx.appendChild(d);
          });
        });
      });
    });
  }
  // Sprint 2 #11/#42: the words judged so far (only while the mic is on), and whether word i of ayah k is still hidden
  // (or back from a cut session, until its first word: the words said before the cut show where to go on, 5.57 A7-b)
  function hzLive() { return recite.on || hzBackOn(); }
  function hzV() { return hzLive() ? (recite.disp || recite.V || {}) : {}; }
  function hzHidden(k, i, V) {
    var x = k + ":" + i;
    return !hifz.shown[k] && !hifz.wsh[x] && !(x in V) && !(hzLive() && recite.skp && recite.skp[x]);
  }
  // W3: ayah k's measured word boxes by word (rWords numbering): per word its pieces [li, x0, y0, x1, y1], li = the ayah's
  // line rect (Q.r) nearest the piece's centre. Null (the estimate is used) when the edition has no boxes, a page's boxes
  // are not loaded yet (asked for; QWB repaints) or a word has no box.
  function hzWb(k) {
    if (!EDS[edition] || !EDS[edition].w) return null;
    var sa = k.split(":"), s = +sa[0], a = +sa[1], rs = (Q.r[s - 1] && Q.r[s - 1][a - 1]) || [], out = [], ok = true, pgs = [];
    rWords(k).forEach(function () { out.push([]); });
    rs.forEach(function (r) { if (pgs.indexOf(r[0]) < 0) pgs.push(r[0]); });
    pgs.forEach(function (p) {
      var rows = wbRows(p); if (!rows) { ok = false; wbNeed(p, function () {}); return; }
      rows.forEach(function (r) {
        if (r[0] !== s || r[1] !== a || !out[r[2]]) return;
        var cx = (r[3] + r[5]) / 2, cy = (r[4] + r[6]) / 2, li = -1, bd = 1e9;
        rs.forEach(function (q, j) {
          if (q[0] !== p) return;
          var dx = cx < q[1] ? q[1] - cx : cx > q[3] ? cx - q[3] : 0, dy = cy < q[2] ? q[2] - cy : cy > q[4] ? cy - q[4] : 0, d = dx + 3 * dy;
          if (d < bd) { bd = d; li = j; }
        });
        out[r[2]].push([li, r[3], r[4], r[5], r[6]]);
      });
    });
    return ok && out.length && out.every(function (x) { return x.length; }) ? out : null;
  }
  // W3: the mask over the hidden words `hid` on line li: their boxes' union, 2‰ wider each side so the ink is covered, but
  // not past halfway to the nearest shown word `shw` on its right. Null when none of them is on the line.
  function hzWbMask(wb, li, hid, shw) {
    var u = null, rv = 1e9, P = 2;
    hid.forEach(function (i) { wb[i].forEach(function (q) { if (q[0] === li) u = u ? [Math.min(u[0], q[1]), Math.min(u[1], q[2]), Math.max(u[2], q[3]), Math.max(u[3], q[4])] : q.slice(1); }); });
    if (!u) return null;
    shw.forEach(function (i) { wb[i].forEach(function (q) { if (q[0] === li && q[1] >= u[2]) rv = Math.min(rv, q[1]); }); });
    var LW = 8, VP = 4;   // widened toward the ayah marker (left) by 8 permille and 4 permille above/below, so no letter tail shows
    return [Math.max(0, u[0] - P - LW), Math.max(0, u[1] - VP), Math.min(1000, u[2] + P, Math.max(u[2], (u[2] + rv) / 2)), Math.min(1000, u[3] + VP)];
  }
  // vertical hifz: the pages after the one being recited show nothing until they are reached (5.11 G7)
  function vHide(p) {
    var st = document.getElementById("vhzSt"); if (!st) { st = document.createElement("style"); st.id = "vhzSt"; document.head.appendChild(st); }
    st.textContent = p && hifz.on ? ".vpages > .vp-c:nth-child(n+" + (p - Q.min + 2) + ") > .page-box > *:not(.hifz-mask) { visibility: hidden; }" : "";
  }
  // any word of an ayah after k (on the pages being recited) judged
  var lhV = null, lhMax = 0;
  function laterHeard(k, V) {
    if (V !== lhV) {
      lhV = V; lhMax = 0; var on = {}; hifz.items.forEach(function (x) { on[x] = 1; }); if (hifz.look) on[hifz.look] = 1;
      for (var x in V) { var p = x.split(":"), ka = p[0] + ":" + p[1]; if (on[ka]) lhMax = Math.max(lhMax, +p[0] * 1000 + +p[1]); }
    }
    var sa = k.split(":"); return lhMax > +sa[0] * 1000 + +sa[1];
  }
  var shownPage = 0;
  // 5.34 #13: the printed book's sides (same rule as the spread below): the first page is the right one, then they alternate.
  // pg-r / pg-l drive the spine shadow, in every mode.
  function pgSide(p) { return ((p - Q.first) % 2 + 2) % 2 === 0 ? "pg-r" : "pg-l"; }
  // 5.35 #19 «النص فقط»: ONE rectangle per edition = the block of text lines inside the decorative frame, as inset fractions
  // [top, right, bottom, left] of the page image for an even page (an odd page of a mirrored edition swaps right and left, like ed.crop).
  // Taken from the ayah line boxes (ed.r, per-mille of the page): each page's extent first, then the 2nd / 98th percentile over the pages, so
  // a short page or a stray box does not move it, and the size does not jump from page to page. Pages up to the Fatiha / start of Baqarah
  // spread and the ones after the Quran are left out. A little padding keeps the first and last lines off the screen edge.
  function textBlock(ed) {
    if (ed.tb) return ed.tb;
    var ext = {}, PAD = 15;
    (ed.r || []).forEach(function (sur) { (sur || []).forEach(function (bs) { (bs || []).forEach(function (b) {
      var p = b[0]; if (p < ed.first + 2 || p > ed.last) return;
      var odd = ed.mirror && p % 2, x0 = odd ? 1000 - b[3] : b[1], x1 = odd ? 1000 - b[1] : b[3], e = ext[p] || (ext[p] = [1e9, 1e9, -1e9, -1e9]);   // an odd page is mirrored onto an even one
      e[0] = Math.min(e[0], x0); e[1] = Math.min(e[1], b[2]); e[2] = Math.max(e[2], x1); e[3] = Math.max(e[3], b[4]);
    }); }); });
    var pg = Object.keys(ext).map(function (k) { return ext[k]; });
    function pct(i, q) { var a = pg.map(function (e) { return e[i]; }).sort(function (x, y) { return x - y; }); return a[Math.round(q * (a.length - 1))]; }
    var c = ed.crop || [0, 0, 0, 0], l = pct(0, 0.02) - PAD, t = pct(1, 0.02) - PAD, r = pct(2, 0.98) + PAD, b = pct(3, 0.98) + PAD;
    // never outside the edition's own crop (the text mode is a deeper crop of the same picture)
    l = Math.max(l, c[3] * 10); t = Math.max(t, c[0] * 10); r = Math.min(r, 1000 - c[1] * 10); b = Math.min(b, 1000 - c[2] * 10);
    return ed.tb = pg.length ? [t / 1000, (1000 - r) / 1000, (1000 - b) / 1000, l / 1000] : [0, 0, 0, 0];
  }
  window.QA_textBlock = function () { return textBlock(EDS[edition]); };
  window.QA_edCrop = function () { return EDS[edition].crop || null; };
  // --tt/--tr/--tb/--tl: the text block's insets, read by style.css in full screen «النص فقط»; odd = the mirrored side of a mirrored edition
  function textVars(ed, odd) {
    var t = textBlock(ed); return "--tt:" + t[0] + ";--tr:" + t[odd ? 3 : 1] + ";--tb:" + t[2] + ";--tl:" + t[odd ? 1 : 3] + ";";
  }
  function showPage(n, hl) {
    if (turnMode === "v") return showPagesV(n, hl);
    shownPage = n;
    if (EDS[edition].w) [n, n + 1].forEach(function (p) { if (p >= Q.min && p < Q.count) wbNeed(p, function () {}); });
    // Two pages open like the printed book: the Fatiha page on the right (2-3 in the scans, 1-2 in the King Fahd print).
    var sur = surahOfPage(n), sp = lastSpread = spreadOn(), base = n - (((n - Q.first) % 2) + 2) % 2;
    var pages = sp ? [base, base + 1].filter(function (p) { return p >= Q.min && p < Q.count; }) : [n];
    currentSurah = n >= Q.first && n <= Q.last ? sur : 0;
    titleEl.textContent = "صفحة " + ar(pages[0]) + (pages.length > 1 ? " – " + ar(pages[1]) : "");
    btnBack.hidden = false;
    var info = n >= Q.first && n <= Q.last ? "سورة " + Q.s[sur - 1][0] + " · الجزء " + JUZ_NAMES[juzOfPage(n) - 1] : "";
    // hl = {s, a, q}: the ayah drawn in yellow over the scan, from its measured line boxes.
    var cap = "", qs = "";
    if (hl && hl.q) cap = '<div class="page-cap"><div class="cap-head"><span>سورة ' + Q.s[hl.s - 1][0] + " · الآية " + ar(hl.a) +
      '</span></div><div class="txt">' + highlight(hl.s, hl.a, hl.q) + "</div></div>";
    var ced = EDS[edition], cv = ced.crop && pages.every(function (p) { return p >= (ced.cropFrom || 0); }) ? ced.crop : null;
    view.innerHTML = cap + '<div class="page-wrap' + (sp ? " spread" : "") + (cv ? " crop" : "") + '"' +
      ' style="' + (cv ? "--ct:" + cv[0] / 100 + ";--cr:" + cv[1] / 100 + ";--cb:" + cv[2] / 100 + ";--cl:" + cv[3] / 100 + ";--R:" + ced.ar + ";" : "") + textVars(ced, false) + '">' + (sp ? '<div class="spread-row">' : "") + pages.map(function (p) {
        var odd = ced.mirror && p % 2, cs = ' style="' + (cv && odd ? "--cl:" + cv[1] / 100 + ";--cr:" + cv[3] / 100 + ";" : "") + (odd ? textVars(ced, true) : "") + '"';
        return '<div class="page-box ' + pgSide(p) + '" data-p="' + p + '"' + cs + '><img' + (p === n ? ' id="pg"' : "") + ' alt="صفحة ' + p + '" src="' + EDS[edition].dir + pad(p) + '.avif">' + tjLayer(p) + "</div>";
      }).join("") + (sp ? "</div>" : "") + "</div>" +
      // the surah / juz line leads the row (it was a line of its own below); the page is marked from the corner #qMk or the ayah bar
      '<div class="page-tools"><span class="page-info">' + info + '</span><a class="tj-key" href="#/tajweed" aria-label="دليل ألوان التجويد">' + ic("book") + "</a></div>" +
      '<div class="page-nav"><input id="pNum" type="number" inputmode="numeric" min="' + Q.min + '" max="' + (Q.count - 1) +
      '" value="' + n + '">' +
      '<button id="pPlay" class="dark-btn play-btn" aria-label="استماع">' + ic("aplay") + "</button>" +
      '<button id="pDark" class="dark-btn" aria-label="قراءة ليلية">' + ic(pageIsDark() ? "sun" : "moon") + "</button></div>" +
      (cap || rdTestHtml() || !tapMark ? "" : '<p class="hint page-tip">اضغط على أي آية في الصفحة لتظليلها ونسخها.</p>') + rdMicHtml() + rdTestHtml();
    var box = view.querySelector('.page-box[data-p="' + n + '"]'), boxes = view.querySelectorAll(".page-box");
    function boxOf(p) { return view.querySelector('.page-box[data-p="' + p + '"]'); }
    rdPage = { pages: pages, mark: function (s, a) { mark(s, a); ayahBar(null); }, box: boxOf, turn: function () { if (n + (sp ? 2 : 1) < Q.count) turn(1); }, turnBy: turn };
    // reading by voice went on to this page (turned with the page effect): light the ayah being read
    if (rd.on && rd.s && ((Q.r[rd.s - 1] && Q.r[rd.s - 1][rd.a - 1]) || []).some(function (b) { return pages.indexOf(b[0]) >= 0; })) setTimeout(function () { if (rdPage && rdPage.pages === pages) { rdPage.mark(rd.s, rd.a); rdPaint(); } }, 0);
    function mark(s, a, q) {
      view.querySelectorAll(".ayah-box:not(.play), .srch-w").forEach(function (x) { x.remove(); });
      hl = s ? { s: s, a: a, q: q || "" } : null;
      qs = hl ? "?a=" + s + ":" + a + (hl.q ? "&h=" + encodeURIComponent(hl.q) : "") : "";
      history.replaceState(null, "", "#/p/" + n + qs);
      if (!hl) { ayahBar(null); var c = view.querySelector(".page-cap"); if (c) c.remove(); return; }
      ((Q.r && Q.r[s - 1] && Q.r[s - 1][a - 1]) || []).forEach(function (b) {
        var bx = boxOf(b[0]); if (!bx) return;
        var d = document.createElement("div"); d.className = "ayah-box";
        d.style.cssText = "left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + "%";
        bx.appendChild(d);
      });
      if (q) srchWords(s, a, q, boxOf);
      ayahBar(s, a, function () { mark(null); }, function () { location.hash = "#/s/" + s + "/" + a + (hl && hl.q ? "?h=" + encodeURIComponent(hl.q) : ""); });
    }
    // W6b: the searched words drawn over their measured boxes (.srch-w); nothing when there are no boxes / no match / an error
    function srchWords(s, a, q, boxOf, again) {
      try {
        var idx = searchWordIdx(s, a, q); if (!idx.length) return;
        var wb = hzWb(s + ":" + a);
        if (!wb) {
          if (!again && EDS[edition] && EDS[edition].w) {   // boxes not loaded yet: ask for the ayah's pages, draw when they arrive
            var rs = (Q.r[s - 1] && Q.r[s - 1][a - 1]) || [], pg = [], left = 0;
            rs.forEach(function (r) { if (pg.indexOf(r[0]) < 0) pg.push(r[0]); });
            left = pg.length;
            pg.forEach(function (p) { wbNeed(p, function () { if (--left === 0 && hl && hl.s === s && hl.a === a) srchWords(s, a, q, boxOf, true); }); });
          }
          return;
        }
        var rs2 = Q.r[s - 1][a - 1];
        view.querySelectorAll(".srch-w").forEach(function (x) { x.remove(); });
        idx.forEach(function (i) {
          (wb[i] || []).forEach(function (b) {
            var r = rs2[b[0]], bx = r && boxOf(r[0]); if (!bx) return;
            var d = document.createElement("div"); d.className = "srch-w";
            d.style.cssText = "left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + "%";
            bx.appendChild(d);
          });
        });
      } catch (e) {}
    }
    window.scrollTo(0, 0);
    if (hl) mark(hl.s, hl.a, hl.q); else ayahBar(null);
    hmHlDraw(boxOf);
    var first = view.querySelector(".ayah-box, .hm-hl");
    // a jump to ayah 1 also shows the surah title and basmala over it (about a tenth of the page)
    if (first) scrollUnderBar(first);   // an ayah opened from search / a link goes to the top of the screen, under the bar
    if (hmR) hmKeep(function () { return view.querySelector(".hm-hl"); });   // 5.26 #48
    save(edKey("lastPage"), n);
    trackPage(pages[0]);
    (sp ? [base - 2, base - 1, base + 2, base + 3] : [n - 1, n + 1]).forEach(function (k) { if (k >= Q.min && k < Q.count) new Image().src = EDS[edition].dir + pad(k) + ".avif"; });

    // Tapping the scan picks the ayah under the finger, using the same measured boxes.
    boxes.forEach(function (bx) {
      bx.addEventListener("click", function (e) {
        if (Date.now() - dragEnd < 400 || Date.now() - lpPageAt < 700 || Date.now() - pinchAt < 500) return;
        var r = bx.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 1000, y = (e.clientY - r.top) / r.height * 1000;
        var hit = ayahAt(+bx.dataset.p, x, y);
        if (hifz.on) { hzTap(+bx.dataset.p, x, y, hit); return; }
        if (!tapMark) { abClose(); return; }   // marking is off: a tap only clears a choice left from before
        if (!hit || (hl && hl.s === hit[0] && hl.a === hit[1])) mark(null); else mark(hit[0], hit[1]);
      });
    });
    if (hifz.on) {
      hifzPagesMount(pages, boxOf);
      // Revealing the page's last ayah turns to the next page by itself.
      hifz.next = function () { if (n + (sp ? 2 : 1) <= Q.last) turn(1); };   // Q.last, not Q.count: no turning into the du'a/index pages after the Quran (Haramain, Shamarly)
    }

    // The highlight follows when an ayah runs onto the next page.
    function goTo(k) { history.replaceState(null, "", "#/p/" + k + qs); route(); }
    function turn(d) {
      var k = sp ? base + 2 * d : n + d; if (sp && k < Q.min && k + 1 >= Q.min) k = Q.min; if (k < Q.min || k >= Q.count || curling) return;
      if (sp) return goTo(k);
      var pl = hzPlaceNo(), c = flipMode !== "off" && pageTurnFx(box, n, k, function () { if (hzPlaceNo() === pl) goTo(k); });   // the curl takes 0.8 s: the test may have opened its next place meanwhile
      if (c) { c.grab(box.getBoundingClientRect().height); c.finish(null); } else goTo(k);
    }
    window.qkTurn = turn;   // 5.43: a sideways swipe that starts on the brightness strip still turns the page
    document.getElementById("pPlay").onclick = function () {
      if (hl) { var t = hl; mark(null); player.play(t.s, t.a); return; }
      var f = firstAyahOfPage(n); if (f) player.play(f[0], f[1]);
    };
    player.paint();
    document.getElementById("pDark").onclick = function () {
      setPageBg(pageIsDark() ? load("pageBgDay", PAPER) : load("pageBgNight", NIGHT));
      this.innerHTML = ic(pageIsDark() ? "sun" : "moon");
    };
    document.getElementById("pNum").onchange = function () {
      var k = parseInt(en(this.value), 10);
      if (k >= Q.min && k < Q.count) { history.replaceState(null, "", "#/p/" + k); route(); }
    };
    // Arabic mushaf: the next page comes from the left, so dragging to the right turns forward.
    // With the page-turn effect on, the sheet follows the finger; otherwise a swipe turns the page when lifted.
    var wrap = view.querySelector(".page-wrap"), g = null;
    pageWordPress(wrap);
    pageFitPinch(wrap);
    if (EDS[edition].w) pages.forEach(function (p) { wbNeed(p, function () {}); });   // exact word boxes for this page, ahead of use
    wrap.addEventListener("pointerdown", function (e) {
      var zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
      g = e.isPrimary && !zoomed && !curling && !pinching ? { x: e.clientX, y: e.clientY, lx: e.clientX, lt: e.timeStamp, v: 0, c: null } : null;
    });
    wrap.addEventListener("pointermove", function (e) {
      if (!g || !e.isPrimary || pinching) return;
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.c) {
        if (flipMode === "off" || sp || Math.abs(dx) < 12 || Math.abs(dx) < 1.3 * Math.abs(dy)) return;
        var k = n + (dx > 0 ? 1 : -1);
        if (k < Q.min || k >= Q.count) return;
        g.c = pageTurnFx(box, n, k, function () { goTo(k); });
        if (!g.c) return;
        g.c.grab(g.y - box.getBoundingClientRect().top);
        try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      }
      var dt = e.timeStamp - g.lt;
      if (dt > 0) { g.v = 0.6 * g.v + 0.4 * (e.clientX - g.lx) / dt; g.lx = e.clientX; g.lt = e.timeStamp; }
      g.c.drag(dx, dy);
    });
    function release(e, cancel) {
      if (!g) return;
      if (pinching || Date.now() - pinchAt < 500) { g = null; return; }   // a pinch (or its last finger lifting) is not a swipe
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (g.c) { dragEnd = Date.now(); g.c.finish(cancel ? false : e.timeStamp - g.lt > 120 ? 0 : g.v); }
      else if (!cancel && (flipMode === "off" || sp) && Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) turn(dx > 0 ? 1 : -1);
      g = null;
    }
    wrap.addEventListener("dragstart", function (e) { e.preventDefault(); });
    wrap.addEventListener("pointerup", function (e) { release(e, false); });
    wrap.addEventListener("pointercancel", function (e) { release(e, true); });
    // 5.43: a turn left half-way (the page stayed folded) if the lift never reached wrap: the capture was lost, or the window
    // lost focus mid-drag (app switch, a system sheet). Either one now lays the page back flat.
    // Only wrap's own capture: on touch the page image holds the implicit capture until wrap takes it (setPointerCapture
    // above), and the image's lostpointercapture bubbles up here; taking that for a lost turn cancelled every touch flip.
    wrap.addEventListener("lostpointercapture", function (e) { if (e.target === wrap && g && g.c) release(e, true); });
    window.addEventListener("blur", function () { if (g && g.c) { g.c.finish(false); g = null; } });
  }

  // ---------- #18: brightness by swipe ----------
  // A transparent strip on the left physical edge of the mushaf (pages and vertical modes): a vertical drag on it sets the app's own
  // window brightness (AppBridge.setBrightness, no system setting). The strip takes its pointer, so page turns / curl / pinch never see it;
  // a second finger anywhere cancels the drag. Android's back gesture is kept off the strip by AppBridge.brightStrip (the rect).
  var brightEl = null, brightPill = null, brightPct = null, brightSent = null, brightKey = "", brightHideT = 0;
  var brightDrag = null, brightDown = {}, brightDownN = 0, brightLastT = 0, brightPendT = 0;
  function brightBridge(fn, a) { try { var B = window.AppBridge; if (B && B[fn]) B[fn].apply(B, a); } catch (e) {} }
  function brightSend(v, force) {
    if (!force && v === brightSent) return;
    brightSent = v; brightBridge("setBrightness", [v]);
  }
  function brightRect() {
    var show = !!(brightEl && !brightEl.hidden), key;
    var h = Math.min(window.innerHeight * 0.6, 200), top = (window.innerHeight - h) / 2;
    if (show) { brightEl.style.top = top + "px"; brightEl.style.height = h + "px"; }
    key = show ? [0, Math.round(top), 40, Math.round(h)].join() : "0,0,0,0";
    if (key === brightKey) return;
    brightKey = key; brightBridge("brightStrip", show ? [0, top, 40, h] : [0, 0, 0, 0]);
  }
  function brightShowPill(v) {
    if (!brightPill) return;
    brightPct.textContent = ar(Math.round(v * 100)) + "٪";
    var r = brightEl.getBoundingClientRect(); brightPill.style.top = (r.top + r.height / 2) + "px";
    brightPill.classList.add("show");
    clearTimeout(brightHideT);
    if (!brightDrag) brightHideT = setTimeout(function () { brightPill.classList.remove("show"); }, 800);
  }
  function brightEnd(cancel) {
    var d = brightDrag; if (!d) return;
    brightDrag = null; clearTimeout(brightPendT);
    brightSend(brightVal); save("bright", brightVal);
    brightShowPill(brightVal);
    try { brightEl.releasePointerCapture(d.id); } catch (e) {}
  }
  function brightMake() {
    brightEl = document.createElement("div"); brightEl.id = "brightStrip"; brightEl.className = "bright-strip"; brightEl.hidden = true;
    brightPill = document.createElement("div"); brightPill.id = "brightPill"; brightPill.className = "bright-pill"; brightPill.setAttribute("aria-hidden", "true");
    brightPill.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg><span></span>';
    brightPct = brightPill.querySelector("span");
    document.body.appendChild(brightEl); document.body.appendChild(brightPill);
    // every pointer on the screen, to see a second finger anywhere
    document.addEventListener("pointerdown", function (e) {
      brightDown[e.pointerId] = 1; brightDownN = Object.keys(brightDown).length;
      if (brightDrag && e.pointerId !== brightDrag.id) brightEnd(true);
    }, true);
    function up(e) { delete brightDown[e.pointerId]; brightDownN = Object.keys(brightDown).length; }
    document.addEventListener("pointerup", up, true); document.addEventListener("pointercancel", up, true);
    brightEl.addEventListener("pointerdown", function (e) {
      e.stopPropagation(); e.preventDefault();
      if (!e.isPrimary || brightDownN > 1 || brightDrag) return;
      var h = brightEl.getBoundingClientRect().height || 200;
      brightDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, v: brightVal, h: h, mode: "" };   // mode: "" until it moves, then v (brightness) or h (page turn)
      try { brightEl.setPointerCapture(e.pointerId); } catch (err) {}
      brightShowPill(brightVal);
    });
    brightEl.addEventListener("pointermove", function (e) {
      e.stopPropagation();
      var d = brightDrag; if (!d || e.pointerId !== d.id) return;
      // 5.43 (phone): in RTL the next page is a left-to-right swipe that often starts at the left edge, right on the strip.
      // The first 12 px decide: mostly sideways = a page turn (brightness untouched), mostly up/down = brightness.
      var ax = Math.abs(e.clientX - d.x), ay = Math.abs(e.clientY - d.y);
      if (!d.mode) { if (ax < 12 && ay < 12) return; d.mode = ay >= ax ? "v" : "h"; if (d.mode === "h") brightPill.classList.remove("show"); }
      if (d.mode === "h") return;
      brightVal = Math.max(0.02, Math.min(1, d.v + (d.y - e.clientY) / d.h));
      brightShowPill(brightVal);
      var now = Date.now(), wait = 33 - (now - brightLastT);
      if (wait <= 0) { brightLastT = now; brightSend(brightVal); }
      else if (!brightPendT) brightPendT = setTimeout(function () { brightPendT = 0; brightLastT = Date.now(); if (brightDrag) brightSend(brightVal); }, wait);
    });
    brightEl.addEventListener("pointerup", function (e) {
      e.stopPropagation(); e.preventDefault(); var d = brightDrag; if (!d || e.pointerId !== d.id) return;
      if (d.mode === "h") {   // a sideways swipe: turn the page like a swipe on the page itself, leave the brightness as it was
        brightDrag = null; try { brightEl.releasePointerCapture(d.id); } catch (err) {}
        var dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy) && window.qkTurn) window.qkTurn(dx > 0 ? 1 : -1);
        return;
      }
      brightEnd(false);
    });
    brightEl.addEventListener("pointercancel", function (e) { e.stopPropagation(); if (brightDrag && e.pointerId === brightDrag.id) brightEnd(true); });
    brightEl.addEventListener("click", function (e) { e.stopPropagation(); e.preventDefault(); });
    window.addEventListener("resize", brightRect);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) brightSync(true); });
  }
  // force: the setting changed or the app came back: send the brightness again (the saved one while on, -1 = the system's while off)
  function brightSync(force) {
    if (!brightEl) { if (!brightSwipe) { if (force || brightSent === null) brightSend(-1, !!force); return; } brightMake(); }
    var on = brightSwipe && document.body.classList.contains("pgview");
    brightEl.hidden = !on;
    if (!on) { if (brightDrag) brightEnd(true); brightPill.classList.remove("show"); }
    brightRect();
    if (force || brightSent === null) brightSend(brightSwipe ? brightVal : -1, !!force);
  }
  window.brightSync = brightSync;
  function pad(n) { return ("00" + n).slice(-3); }

  // ---------- 5.35 #19: pinch = the next full screen page size ----------
  // In full screen on a mushaf page the page area is touch-action: pan-y (style.css), so the WebView's own pinch zoom does not take the
  // two-finger gesture and its pointer events arrive: fingers apart (distance over 1.25 x the start) = the next bigger size
  // (width > stretch > text, stops at text), together (under 0.8 x) = the next smaller one (stops at width), at most one step per gesture.
  // Outside full screen the native zoom stays. `pinching` keeps the one-finger swipe from turning the page, `pinchAt` keeps the click that
  // ends the pinch from marking an ayah.
  var pinching = false, pinchAt = 0;
  var FS_NAMES = { width: "على عرض الشاشة", stretch: "ملء الشاشة", text: "النص فقط" };
  // Switch the full screen page size; on screen in full screen the page glides to the new size (FLIP, see fsFlip).
  function fsFitSwitch(v) {
    if (v === fsFit || FS_FITS.indexOf(v) < 0) return false;
    var fl = document.body.classList.contains("fs") ? fsFlipStart() : null;
    fsFit = v; save("fsFit", fsFit); applySettings();
    if (fl) fsFlip(fl);
    return true;
  }
  function pageFitPinch(wrap) {
    var pts = {}, d0 = 0, last = 0, armed = false;
    function nativeZoomed() { return window.visualViewport && window.visualViewport.scale > 1.05; }
    function gap() { var k = Object.keys(pts); return Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y); }
    // the size step the fingers ask for: +1 apart, -1 together, 0 not yet
    function wanted() { var q = d0 > 0 ? last / d0 : 1; return !armed || nativeZoomed() ? 0 : q > 1.25 ? 1 : q < 0.8 ? -1 : 0; }
    function step(d) {
      armed = false;   // one pinch, at most one step
      var to = FS_FITS[Math.max(0, Math.min(FS_FITS.length - 1, FS_FITS.indexOf(fsFit) + d))];
      if (fsFitSwitch(to)) toast(FS_NAMES[fsFit]);
    }
    function judge() { var d = wanted(); if (d) step(d); }
    wrap.addEventListener("pointerdown", function (e) {
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(pts).length !== 2) return;
      pinching = true; pinchAt = Date.now();
      d0 = last = gap(); armed = document.body.classList.contains("fs") && !nativeZoomed() && !curling;
    });
    wrap.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (!pinching || Object.keys(pts).length !== 2) return;
      last = gap(); pinchAt = Date.now();
      judge();
    });
    function lift(e) {
      if (!pts[e.pointerId]) return;
      // the gesture may end (or be cancelled) before the fingers have moved much: judge by the last distance seen
      if (pinching && Object.keys(pts).length === 2) judge();
      if (pinching) pinchAt = Date.now();
      delete pts[e.pointerId];
      if (!Object.keys(pts).length) pinching = false;
    }
    wrap.addEventListener("pointerup", lift);
    wrap.addEventListener("pointercancel", lift);
  }

  // ---------- معنى الكلمة على صفحات المصحف (5.19) ----------
  // Word boxes measured on the scan (tools/page_geometry/word_boxes.py): editions/<id>-w/NNN.js calls QWB(id, page, rows),
  // rows [s, a, w, x0, y0, x1, y1] per mille, w = the word's place in rWords(). Loaded per page when needed.
  window.QWB = function (ed, n, rows) {
    store["wb/" + ed + "/" + n] = rows;
    // bug #14: boxes that arrive late repaint the overlays drawn from the letter-count estimate (rows are stored now, so no loop)
    if (ed !== edition) return;
    try { if (hifz.on && hifz.paint) hifz.paint(); if (rd.on) rdPaint(); } catch (e) {}
  };
  function wbNeed(p, done) { var ed = EDS[edition]; if (!ed || !ed.w) return done(null); need("wb/" + edition + "/" + p, ed.w + pad(p) + ".js", done); }
  function wbRows(p) { return EDS[edition] && EDS[edition].w ? store["wb/" + edition + "/" + p] || null : null; }
  // The word under (x, y) per mille of page p: [s, a, w] from the measured boxes, else estimated from the ayah's line
  // boxes by letter count (the inverse of wordBoxes()).
  function pageWordAt(p, x, y, done) {
    wbNeed(p, function (rows) {
      if (rows && rows.length) {
        var best = null, bd = 1e9;
        rows.forEach(function (r) { var dx = x < r[3] ? r[3] - x : x > r[5] ? x - r[5] : 0, dy = y < r[4] ? r[4] - y : y > r[6] ? y - r[6] : 0, d = dx + 3 * dy; if (d < bd) { bd = d; best = r; } });
        if (best && bd < 20) return done([best[0], best[1], best[2]]);
      }
      var hit = ayahAt(p, x, y, true); if (!hit) return done(null);
      var s = hit[0], a = hit[1], ws = rWords(s + ":" + a), rs = Q.r[s - 1][a - 1], len = function (w) { return norm(w).length + 1; };
      var total = ws.reduce(function (t, w) { return t + len(w); }, 0), span = rs.reduce(function (t, r) { return t + r[3] - r[1]; }, 0), acc = 0, pos = -1;
      rs.forEach(function (r) {
        var w = r[3] - r[1];
        if (pos < 0 && r[0] === p && r[1] === hit[2] && r[2] === hit[3]) pos = (acc + Math.min(w, Math.max(0, r[3] - x))) / span * total;
        acc += w;
      });
      var from = 0; for (var i = 0; i < ws.length; i++) { from += len(ws[i]); if (pos < from) return done([s, a, i]); }
      done([s, a, ws.length - 1]);
    });
  }
  window.QA_pageWordAt = pageWordAt;
  window.QA_wb = function (p, cb) { wbNeed(p, function () { cb(wbRows(p)); }); };
  window.QA_rect = function (s, a) { return Q.r[s - 1][a - 1]; };
  window.QA_pageOf = pageOf; window.QA_ix = function (s, a) { return gIdx(s, a); };
  // Long press (480 ms, one finger, no move) on a mushaf page opens the word's meaning. Taps, swipes, the page curl,
  // pinch zoom, the hifz reveal and reciting are left as they are.
  var lpPageAt = 0;
  function pageWordPress(root) {
    var t = null, st = null, fingers = 0;
    function stop() { clearTimeout(t); t = null; }
    root.addEventListener("pointerdown", function (e) {
      fingers++; stop();
      if (fingers > 1 || hifz.on || recite.on || rd.on || curling) return;
      var bx = e.target.closest(".page-box"); if (!bx) return;
      st = { x: e.clientX, y: e.clientY };
      t = setTimeout(function () {
        t = null; var r = bx.getBoundingClientRect();
        pageWordAt(+bx.dataset.p, (st.x - r.left) / r.width * 1000, (st.y - r.top) / r.height * 1000, function (h) {
          if (!h) return; lpPageAt = Date.now();
          try { if (window.AppBridge && AppBridge.buzz) AppBridge.buzz(1); else if (navigator.vibrate) navigator.vibrate(15); } catch (er) {}
          wordSheet(h[0], h[1], h[2], rWords(h[0] + ":" + h[1])[h[2]]);
        });
      }, 480);
    });
    root.addEventListener("pointermove", function (e) { if (t && st && (Math.abs(e.clientX - st.x) > 10 || Math.abs(e.clientY - st.y) > 10)) stop(); });
    ["pointerup", "pointercancel"].forEach(function (k) { root.addEventListener(k, function () { fingers = Math.max(0, fingers - 1); stop(); }); });
    root.addEventListener("contextmenu", function (e) { if (e.target.closest(".page-box")) e.preventDefault(); });
  }
  // 5.27 #1: long press on the hifz screens' boxes / links / bar shows no callout, link preview or menu
  document.addEventListener("contextmenu", function (e) { if (e.target.closest && e.target.closest(".hm-grid, .hm a, .hz-nav, .ht-mini, .hifz-bar")) e.preventDefault(); });

  // Ayah boxes grouped by page, built on first use: byPage[n] = [[s, a, x0, y0, x1, y1], ...].
  var byPage = null;
  function ayahAt(n, x, y, lines) {
    if (!Q.r) return null;
    var wr = !lines && wbRows(n);   // measured word boxes: nearest word's ayah
    if (wr && wr.length) {
      var wb = null, wd = 1e9;
      wr.forEach(function (r) { var dx = x < r[3] ? r[3] - x : x > r[5] ? x - r[5] : 0, dy = y < r[4] ? r[4] - y : y > r[6] ? y - r[6] : 0, d = dx + 3 * dy; if (d < wd) { wd = d; wb = r; } });
      if (wb && wd < 25) return [wb[0], wb[1], wb[3], wb[4], wb[5], wb[6]];
    }
    if (!byPage) {
      byPage = {};
      Q.r.forEach(function (sur, si) { sur.forEach(function (rs, ai) { rs.forEach(function (b) {
        (byPage[b[0]] = byPage[b[0]] || []).push([si + 1, ai + 1, b[1], b[2], b[3], b[4]]);
      }); }); });
    }
    var best = null, bd = 1e9;
    (byPage[n] || []).forEach(function (b) {
      var dx = x < b[2] ? b[2] - x : x > b[4] ? x - b[4] : 0, dy = y < b[3] ? b[3] - y : y > b[5] ? y - b[5] : 0;
      var d = dx + 3 * dy; if (d < bd) { bd = d; best = b; }
    });
    return best && bd < 25 ? best : null;
  }

  // Book-style page curl. The turning sheet is folded along the perpendicular bisector of its free corner C and the
  // point P it is pulled to (the finger): the part on the spine side stays flat, the cut-off corner is reflected across
  // the fold and shows the back of the paper, with the next page uncovered underneath. Page coordinates, spine on the
  // right (x = W) as in a right-to-left mushaf. t is how far the sheet has turned: 0 = lying flat, 1 = gone over the spine.
  // Going forward the sheet is the current page (t 0 → 1); going back it is the previous page laid back down (t 1 → 0).
  var curling = false, dragEnd = 0;
  // The crop the pages are cut by right now, in % for an even page: the edition's, or the text block's in full screen «النص فقط»
  // (which also exists on an uncropped edition). Null = the whole image.
  function curCrop(box, k) {
    var ed = EDS[edition];
    if (fsFit === "text" && document.body.classList.contains("fs") && box.closest(".page-wrap")) return textBlock(ed).map(function (v) { return v * 100; });
    return ed.crop && box.closest(".page-wrap.crop") && k >= (ed.cropFrom || 0) ? ed.crop : null;
  }
  // The turning effect works on the whole image's rectangle; on a cropped page the layer is clipped to the same visible part.
  // The page turning in: its frame is put where the current page's frame is (mirrored margins differ on odd pages),
  // so the turn shows no margin and nothing moves when the new page settles.
  function cropDx(box, k, W) {
    var ed = EDS[edition], c = curCrop(box, k); if (!c) return 0;
    var cl = function (p) { return (ed.mirror && p % 2 ? c[1] : c[3]) / 100; };
    return (cl(+box.dataset.p) - cl(k)) * W;
  }
  // The crop of page k inside its box, as fractions [top, right, bottom, left] (mirrored editions swap the sides).
  function cropIns(box, k) {
    var ed = EDS[edition], c = curCrop(box, k); if (!c) return [0, 0, 0, 0];
    var m = ed.mirror && k % 2; return [c[0] / 100, (m ? c[3] : c[1]) / 100, c[2] / 100, (m ? c[1] : c[3]) / 100];
  }
  function cropClip(box) {
    var ins = cropIns(box, +box.dataset.p); if (!ins.some(Boolean)) return "";
    return ";clip-path:inset(" + ins.map(function (v) { return (v * 100) + "%"; }).join(" ") + ")";
  }
  // Shift a turning page sideways by dx px. Not margin-left: .curl-page is absolute with inset:0 and a fixed width, so in the
  // RTL document left/margin-left are dropped and the box sits on the right — the shift was ignored and the cut margin showed (5.11 G2).
  function curlShift(e, dx) { e.style.left = dx + "px"; e.style.right = -dx + "px"; }
  function pageTurnFx(box, n, k, commit) { return flipMode === "slide" ? pageSlide(box, n, k, commit) : pageCurl(box, n, k, commit); }
  // Sideways slide: the page moves with the finger and the next one comes in beside it (from the left going forward,
  // as the mushaf reads right to left). Same controls as pageCurl.
  function pageSlide(box, n, k, commit) {
    var r = box.getBoundingClientRect(), W = r.width, H = r.height;
    if (curling || !W || !H) return null;
    curling = true;
    var fwd = k > n, GAP = 16;
    var layer = document.createElement("div"); layer.className = "curl slide";
    layer.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + W + "px;height:" + H + "px" + cropClip(box);
    var cur = box.cloneNode(true), nxt = el('<div class="page-box ' + pgSide(k) + '"><img alt="" src="' + EDS[edition].dir + pad(k) + '.avif">' + tjLayer(k) + "</div>").firstChild;
    cur.classList.add("curl-page"); nxt.classList.add("curl-page");
    var cdx = cropDx(box, k, W); curlShift(nxt, cdx);
    // each page is clipped to its own frame, so the cut-off white margins never slide into view between the pages;
    // D is how far the pages travel so that the two frames meet GAP apart and the new one ends where it belongs
    var ic = cropIns(box, n), ik = cropIns(box, k), pct = function (v) { return (v * 100).toFixed(2) + "%"; };
    var ins = function (a) { return "inset(" + a.map(pct).join(" ") + ")"; };
    if (ic.some(Boolean) || ik.some(Boolean)) { cur.style.clipPath = ins(ic); nxt.style.clipPath = ins(ik); }
    var D = fwd ? W * (1 - ik[1] - ic[3]) + cdx + GAP : W * (1 - ic[1] - ik[3]) - cdx + GAP;
    layer.appendChild(cur); layer.appendChild(nxt); document.body.appendChild(layer);
    box.style.visibility = "hidden";
    var x = 0, dir = fwd ? 1 : -1;   // x: how far the current page has moved, in the turning direction
    function draw() {
      cur.style.transform = "translateX(" + (dir * x).toFixed(1) + "px)";
      nxt.style.transform = "translateX(" + (dir * (x - D)).toFixed(1) + "px)";
    }
    var raf = 0, done = false;
    function animate(to, dur, then) {
      cancelAnimationFrame(raf);
      var x0 = x, start = 0;
      function step(now) {
        if (!start) start = now;
        var u = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - u, 3);
        x = x0 + (to - x0) * e; draw();
        if (u < 1) raf = requestAnimationFrame(step); else then();
      }
      raf = requestAnimationFrame(step);
    }
    function end(ok) {
      if (done) return; done = true;
      if (ok) commit(); else box.style.visibility = "";
      var im = ok && view.querySelector("#pg"), p = im && im.decode ? im.decode() : Promise.resolve();
      p.catch(function () {}).then(function () { requestAnimationFrame(function () { layer.remove(); curling = false; }); });
    }
    draw();
    return {
      grab: function () {},
      drag: function (dx) { x = Math.max(0, Math.min(D, dir * dx)); draw(); },
      finish: function (v) {
        var sp = v ? dir * v : 0, ok = v === null || (v !== false && (sp > 0.3 || (x > W * 0.3 && sp > -0.2)));
        var to = ok ? D : 0;
        animate(to, v === null ? 380 : 140 + 300 * Math.abs(to - x) / W, function () { end(ok); });
      }
    };
  }
  function pageCurl(box, n, k, commit) {
    var r = box.getBoundingClientRect(), W = r.width, H = r.height;
    if (curling || !W || !H) return null;
    curling = true;
    var fwd = k > n;
    function sheetOf(m) {
      var b = m === n ? box.cloneNode(true) : el('<div class="page-box ' + pgSide(m) + '"><img alt="" src="' + EDS[edition].dir + pad(m) + '.avif">' + tjLayer(m) + '</div>').firstChild;
      b.classList.add("curl-page"); if (m !== n) curlShift(b, cropDx(box, m, W)); return b;
    }
    function shade(cls, parent) { var d = document.createElement("div"); d.className = "curl-shade " + cls; parent.appendChild(d); return d; }
    var layer = document.createElement("div"); layer.className = "curl";
    layer.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;width:" + W + "px;height:" + H + "px" + cropClip(box);
    var under = sheetOf(fwd ? k : n), sheet = sheetOf(fwd ? n : k), flap = sheet.cloneNode(true), wrapF = document.createElement("div");
    flap.classList.add("curl-back"); wrapF.className = "curl-flap";
    flap.insertAdjacentHTML("beforeend", '<div class="curl-paper"></div>');
    var us = shade("curl-ushade", under), fs = shade("curl-fshade", sheet), bs = shade("curl-bshade", flap);
    wrapF.appendChild(flap); layer.appendChild(under); layer.appendChild(sheet); layer.appendChild(wrapF);
    document.body.appendChild(layer);

    // The fold works on the turning sheet's visible frame (its crop, in its own coordinates), not the whole image:
    // folding the whole image carried the cut white margin into view at the fold (5.11 G2). No crop: the whole image.
    var ins = cropIns(box, fwd ? n : k), L = ins[3] * W, R = W * (1 - ins[1]), T = ins[0] * H, B = H * (1 - ins[2]);
    var shS = fwd ? 0 : cropDx(box, k, W), shU = fwd ? cropDx(box, k, W) : 0;   // sideways shift of the sheet / the page under
    var cy = B, t = fwd ? 0 : 1, dy = 0, RECT = [[L, T], [R, T], [R, B], [L, B]];
    function cut(nx, ny, c, side) {
      var out = [];
      for (var i = 0; i < 4; i++) {
        var a = RECT[i], b = RECT[(i + 1) % 4], fa = side * (a[0] * nx + a[1] * ny - c), fb = side * (b[0] * nx + b[1] * ny - c);
        if (fa >= 0) out.push(a);
        if ((fa >= 0) !== (fb >= 0)) { var u = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
      }
      return out.length < 3 ? "polygon(0 0,0 0,0 0)" : "polygon(" + out.map(function (q) { return q[0].toFixed(1) + "px " + q[1].toFixed(1) + "px"; }).join(",") + ")";
    }
    function place(d, x, y, deg) { d.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) rotate(" + deg.toFixed(2) + "deg) translateY(-50%)"; }
    function draw() {
      // The corner rises a little as it travels, like paper lifted by its edge.
      var px = L + 2 * (R - L) * t, py = cy + dy - (cy === T ? -1 : 1) * Math.sin(Math.PI * t) * (B - T) * 0.07;
      // The sheet stays bound at the spine: P can't be farther from the spine corners than the paper reaches.
      [[R, cy, R - L], [R, T + B - cy, Math.sqrt((R - L) * (R - L) + (B - T) * (B - T))]].forEach(function (a) {
        var ex = px - a[0], ey = py - a[1], d = Math.sqrt(ex * ex + ey * ey);
        if (d > a[2]) { px = a[0] + ex * a[2] / d; py = a[1] + ey * a[2] / d; }
      });
      var vx = px - L, vy = py - cy, len = Math.sqrt(vx * vx + vy * vy);
      if (len < 0.5) { sheet.style.clipPath = sheet.style.webkitClipPath = ""; wrapF.style.display = "none"; us.style.opacity = 0; return; }
      wrapF.style.display = "";
      var nx = vx / len, ny = vy / len, mx = (L + px) / 2, my = (cy + py) / 2, c = mx * nx + my * ny, deg = Math.atan2(ny, nx) * 180 / Math.PI;
      sheet.style.clipPath = sheet.style.webkitClipPath = cut(nx, ny, c, 1);
      flap.style.clipPath = flap.style.webkitClipPath = cut(nx, ny, c, -1);
      flap.style.transform = "matrix(" + [1 - 2 * nx * nx, -2 * nx * ny, -2 * nx * ny, 1 - 2 * ny * ny, 2 * c * nx, 2 * c * ny].map(function (v) { return v.toFixed(4); }).join(",") + ")";
      var s = Math.min(1, len / 90);
      place(us, mx + shS - shU, my, deg + 180); us.style.opacity = s;
      place(fs, mx, my, deg); fs.style.opacity = s;
      place(bs, mx, my, deg + 180);
    }
    var raf = 0, done = false;
    function animate(to, dur, then) {
      cancelAnimationFrame(raf);
      var t0 = t, d0 = dy, start = 0;
      function step(now) {
        if (!start) start = now;
        var u = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - u, 3);
        t = t0 + (to - t0) * e; dy = d0 * (1 - e); draw();
        if (u < 1) raf = requestAnimationFrame(step); else then();
      }
      raf = requestAnimationFrame(step);
    }
    function end(ok) {
      if (done) return; done = true;
      if (ok) commit();
      var im = ok && view.querySelector("#pg"), p = im && im.decode ? im.decode() : Promise.resolve();
      p.catch(function () {}).then(function () { requestAnimationFrame(function () { layer.remove(); curling = false; }); });
    }
    draw();
    return {
      // Which corner is pulled: the bottom one unless the finger is in the top half.
      grab: function (y) { cy = y < H / 2 ? T : B; draw(); },
      drag: function (dx, ddy) {
        var u = Math.max(0, Math.min(1, (fwd ? dx : -dx) / (W * 0.85)));
        t = fwd ? u : 1 - u; dy = ddy * 0.5; draw();
      },
      // v: finger speed in px/ms (0 = let go still, null = turned by a button, false = cancelled).
      finish: function (v) {
        var moved = fwd ? t : 1 - t, sp = v ? (fwd ? v : -v) : 0;
        var ok = v === null || (v !== false && (sp > 0.3 || (moved > 0.35 && sp > -0.2)));
        var to = ok === fwd ? 1 : 0;
        animate(to, v === null ? 820 : 180 + 520 * Math.abs(to - t), function () { end(ok); });
      }
    };
  }

  // Bottom bar for a chosen ayah: copy with or without tashkeel, open in the text view, close.
  function ayahBar(s, a, onClose, onText) {
    var bar = document.getElementById("ayahBar");
    if (bar) bar.remove();
    document.body.classList.toggle("has-bar", !!s);
    if (!s) return;
    tick();
    bar = document.createElement("div"); bar.id = "ayahBar"; bar.className = "ayah-bar";
    if (trOn && !window.TR_EN) withTranslation(function () { var b2 = document.getElementById("ayahBar"); if (b2 && !b2.querySelector(".tr-en")) b2.querySelector(".ab-ref").insertAdjacentHTML("afterend", trOf(s, a)); });
    bar.innerHTML = '<div class="ab-ref">سورة ' + Q.s[s - 1][0] + " · الآية " + ar(a) + "</div>" + trOf(s, a) + '<div class="ab-btns">' +
      '<button data-c="f">' + ic("book") + "تفسير وإعراب ومعاني</button>" +
      '<button data-c="l">' + ic("aplay") + "استماع</button>" + '<button data-c="r">' + ic("rep") + "تكرار مقطع</button>" + '<button data-c="b"' + (isMarked(s, a) ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + ">" + ic("mark") + "علامة</button>" +
      '<button data-c="sh">' + ic("share") + "مشاركة</button>" + '<button data-c="tq">' + ic("rep") + "لقّنّي هذه الآية</button>" +
      '<button data-c="x" aria-label="إغلاق">' + ic("x") + "</button></div>";   // 5.43: copying is in «مشاركة»; «في النص» removed (user)
    document.body.appendChild(bar);
    bar.onclick = function (e) {
      var b = e.target.closest("button"), c = b && b.dataset.c; if (!c) return;
      if (c === "x") { ayahBar(null); if (onClose) onClose(); }
      else if (c === "f") location.hash = "#/a/" + s + "/" + a;
      else if (c === "l") { ayahBar(null); if (onClose) onClose(); player.play(s, a); }
      else if (c === "r") { ayahBar(null); if (onClose) onClose(); rangeDialog(s, a); }
      else if (c === "b") { var on = toggleBookmark(s, a); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); }
      else if (c === "sh") shareDialog(s, a);
      else if (c === "tq") { ayahBar(null); if (onClose) onClose(); save("talqin", { s: s, a: a, b: a, n: load("talqin", { n: 3 }).n || 3 }); location.hash = "#/talqin/" + s; }   // C12c: the simple talqin at this ayah
    };
  }
  // With tashkeel: the Uthmani text as printed. Without: the standard spelling with every mark removed.
  function plain(t) { return t.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "").replace(/\s+/g, " ").trim(); }
  function ayahForCopy(s, a, tashkeel) {
    var t = tashkeel ? Q.t[s - 1][a - 1] : plain(Q.q[s - 1][a - 1]);
    return t + " ﴿" + ar(a) + "﴾\n[سورة " + Q.s[s - 1][0] + "، الآية " + ar(a) + "]";
  }
  function copyText(t, msg) {
    var ok = false;
    try { if (window.AppBridge) { window.AppBridge.copy(t); ok = true; } } catch (e) {}
    if (!ok) {
      var ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;opacity:0"; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      if (!ok && navigator.clipboard) { navigator.clipboard.writeText(t); ok = true; }
    }
    toast(ok ? msg : "تعذّر النسخ");
  }
  function openPage(n) { location.hash = "#/p/" + n; }
  function openAyahPage(s, a, q) { location.hash = "#/p/" + pageOf(s, a) + "?a=" + s + ":" + a + (q ? "&h=" + encodeURIComponent(q) : ""); }
  // Sprint 2 #48: a hifz-map box opens the mushaf on its first ayah, ALL its ayat lit in .hm-hl (hash param r=S:A1-A2, no yellow ayah)
  var hmR = null;   // {s, a1, a2} of the route being shown, set by the router
  function openAyahRange(s, a1, a2) { location.hash = "#/p/" + pageOf(s, a1) + "?r=" + s + ":" + a1 + "-" + a2; }
  // 5.26 #48: a range opened from the map must end up fully under the top bar, even when the page images load (and move the layout)
  // after the first scroll: re-fit on every image load for 3 s, until the reader touches / scrolls the page
  var hmKeepGen = 0;
  function hmKeep(getEl) {
    var gen = ++hmKeepGen, t0 = Date.now(), evs = ["touchstart", "wheel", "mousedown", "keydown"];
    function fit() {
      if (gen !== hmKeepGen) return done();
      var f = getEl(); if (!f || Date.now() - t0 > 3000) return done();
      var bar = document.querySelector(".bar"), h = bar && !document.body.classList.contains("fs") ? bar.offsetHeight : 0;
      var top = f.getBoundingClientRect().top - h - 8;
      if (Math.abs(top) > 3) window.scrollTo(0, Math.max(0, window.pageYOffset + top));
    }
    function done() { document.removeEventListener("load", fit, true); evs.forEach(function (x) { document.removeEventListener(x, stop, true); }); clearInterval(iv); }
    function stop() { hmKeepGen++; done(); }
    document.addEventListener("load", fit, true); evs.forEach(function (x) { document.addEventListener(x, stop, { capture: true, passive: true }); });
    var iv = setInterval(fit, 250);
  }
  function hmHlDraw(boxOf) {
    if (!hmR) return;
    for (var i = gIdx(hmR.s, hmR.a1), e = gIdx(hmR.s2, hmR.a2); i <= e; i++) { var x = gAy(i); ((Q.r && Q.r[x[0] - 1] && Q.r[x[0] - 1][x[1] - 1]) || []).forEach(function (b) {
      var bx = boxOf(b[0]); if (!bx) return;
      var d = document.createElement("div"); d.className = "hm-hl";
      d.style.cssText = "left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + "%";
      bx.appendChild(d);
    }); }
  }

  function go(s, a) {
    if (mode === "pages") openPage(pageOf(s, a));
    else location.hash = "#/s/" + s + "/" + a;
  }

  // ---------- التلاوة الصوتية ----------
  // Ayah-by-ayah recordings from everyayah.com, plus Lawh-hosted recordings (Sheikh Ahmed Dayban, and Al-Husary's Egyptian Radio murattal cut per ayah) (optional 3rd element = audio base URL). In the app, MainActivity serves these URLs from its own copy once an ayah
  // has been heard (or the surah saved), so listening works offline afterwards; the fetched blob is what gets played.
  var RECITERS = [
    ["Alafasy_128kbps", "مشاري راشد العفاسي"], ["Husary_128kbps", "محمود خليل الحصري"], ["Husary_Muallim_128kbps", "الحصري (المصحف المعلم)"],
    ["Husary_Radio_Hafs_96kbps", "الحصري (الإذاعة المصرية)", "https://lawh-audio.pages.dev/"],
    ["Minshawy_Murattal_128kbps", "محمد صديق المنشاوي (مرتل)"], ["Minshawy_Mujawwad_192kbps", "محمد صديق المنشاوي (مجود)"],
    ["Abdul_Basit_Murattal_192kbps", "عبد الباسط عبد الصمد (مرتل)"], ["Abdul_Basit_Mujawwad_128kbps", "عبد الباسط عبد الصمد (مجود)"],
    ["Mohammad_al_Tablaway_128kbps", "محمد محمود الطبلاوي"], ["Mustafa_Ismail_48kbps", "مصطفى إسماعيل"], ["mahmoud_ali_al_banna_32kbps", "محمود علي البنا"],
    ["Abdurrahmaan_As-Sudais_192kbps", "عبد الرحمن السديس"], ["Saood_ash-Shuraym_128kbps", "سعود الشريم"], ["MaherAlMuaiqly128kbps", "ماهر المعيقلي"],
    ["Ghamadi_40kbps", "سعد الغامدي"], ["Yasser_Ad-Dussary_128kbps", "ياسر الدوسري"], ["Abu_Bakr_Ash-Shaatree_128kbps", "أبو بكر الشاطري"],
    ["Hudhaify_128kbps", "علي الحذيفي"], ["Nasser_Alqatami_128kbps", "ناصر القطامي"], ["Muhammad_Ayyoub_128kbps", "محمد أيوب"],
    ["Muhammad_Jibreel_128kbps", "محمد جبريل"], ["Ali_Jaber_64kbps", "علي جابر"],
    ["Dayban_Hafs_96kbps", "أحمد ديبان", "https://lawh-audio.pages.dev/"]
  ];
  var reciter = load("reciter", RECITERS[0][0]);
  if (!RECITERS.some(function (r) { return r[0] === reciter; })) reciter = RECITERS[0][0];
  function reciterName() { for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i][0] === reciter) return RECITERS[i][1]; return ""; }
  function audioBase(id) { for (var i = 0; i < RECITERS.length; i++) if (RECITERS[i][0] === id && RECITERS[i][2]) return RECITERS[i][2]; return "https://everyayah.com/data/"; }
  function firstAyahOfPage(n) {
    for (var s = 1; s <= 114; s++) for (var a = 1; a <= Q.s[s - 1][3]; a++) if (Q.p[s - 1][a - 1] >= n) return Q.p[s - 1][a - 1] === n ? [s, a] : null;
    return null;
  }
  var player = (function () {
    var audio = new Audio(), cur = null, playing = false, bar = null, urls = {}, seq = 0;
    // How many times each ayah is recited before moving on (0 = keep repeating it).
    var REPS = [1, 2, 3, 5, 7, 10, 0], reps = load("repeat", 1), heard = 0;
    // A passage played on its own (a chosen range of ayat, or a Quranic zikr): {s, from, to, times, done}; times 0 = keep repeating.
    var range = null;
    // Recitation speed, 0.25x to 4x (pitch kept).
    var RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4], rate = load("rate", 1), ratesOpen = false;
    function setRate() { audio.defaultPlaybackRate = rate; audio.playbackRate = rate; }
    function url(s, a) { return audioBase(reciter) + reciter + "/" + pad(s) + pad(a) + ".mp3"; }
    // In the app the fetch is answered from the saved copy (or downloads and saves it); in a browser the URL plays directly.
    function get(s, a) {
      var u = url(s, a);
      if (!window.AppBridge) return Promise.resolve(u);
      if (urls[u]) return urls[u];
      urls[u] = fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(function (b) { return URL.createObjectURL(b); }, function (e) { delete urls[u]; throw e; });
      return urls[u];
    }
    function rateText(r) { return String(r).replace(/^0\./, ".") + "×"; }
    function next(s, a) { return a < Q.s[s - 1][3] ? [s, a + 1] : s < 114 ? [s + 1, 1] : null; }
    function prev(s, a) { return a > 1 ? [s, a - 1] : s > 1 ? [s - 1, Q.s[s - 2][3]] : null; }
    function hasBasmala(s, a) { return a === 1 && s !== 1 && s !== 9; }
    // step: "b" = the basmala before ayah 1, "a" = the ayah itself
    function start(s, a, step) {
      var my = ++seq;
      if (!cur || cur.s !== s || cur.a !== a) heard = 0;
      cur = { s: s, a: a, step: step || (hasBasmala(s, a) ? "b" : "a") };
      playing = true; show(); paint(true);
      var src = cur.step === "b" ? get(1, 1) : get(s, a);
      src.then(function (u) {
        if (my !== seq) return;
        audio.src = u; setRate(); return audio.play();
      }).then(function () {
        // Fetch what plays next while this plays, so an unsaved ayah does not leave a silence: during the basmala that is the
        // ayah itself; during an ayah it is the next one, plus the basmala when the next one opens a surah.
        var n = cur.step === "b" ? [s, a] : next(s, a), skip = function () {};
        if (n) get(n[0], n[1]).catch(skip);
        if (n && cur.step === "a" && hasBasmala(n[0], n[1])) get(1, 1).catch(skip);
      }).catch(function () {
        if (my !== seq) return;
        playing = false; show();
        toast(navigator.onLine === false ? "لا يوجد اتصال بالإنترنت، وهذه الآية غير محفوظة" : "تعذّر تشغيل التلاوة");
        if (range && range.onErr) { var er = range.onErr; range = null; er(); }
      });
    }
    audio.addEventListener("ended", function () {
      if (!cur) return;
      if (sleep && !sleep.sura && Date.now() >= sleep.at) return sleepEnd();
      if (cur.step === "b") return start(cur.s, cur.a, "a");
      heard++;
      if (reps === 0 || heard < reps) { audio.currentTime = 0; audio.play().catch(function () {}); return show(); }
      if (range && cur.s === range.s && cur.a === range.to) {
        range.done++; if (range.onRep) range.onRep();
        if (range.times === 0 || range.done < range.times) return start(range.s, range.from);
        var done = range.onDone; range = null; stop(); if (done) done();
        return;
      }
      var n = next(cur.s, cur.a);
      if (sleep && sleep.sura && (!n || n[0] !== cur.s)) return sleepEnd();
      Object.keys(urls).forEach(function (k) { if (k !== url(cur.s, cur.a) && (!n || k !== url(n[0], n[1])) && k !== url(1, 1)) { urls[k].then(URL.revokeObjectURL, function () {}); delete urls[k]; } });
      if (n) start(n[0], n[1]); else stop();
    });
    function toggle() {
      if (!cur) return;
      if (playing) { audio.pause(); playing = false; } else { playing = true; audio.play().catch(function () { start(cur.s, cur.a); }); }
      show();
    }
    function stop() { seq++; audio.pause(); cur = null; playing = false; range = null; ratesOpen = false; show(); paint(); }
    // Keeps the reciting ayah in view: on the mushaf page (turning to its page when it moves on) or in the text view.
    function paint(follow) {
      document.querySelectorAll(".ayah-box.play").forEach(function (x) { x.remove(); });
      document.querySelectorAll(".ayah.playing").forEach(function (x) { x.classList.remove("playing"); });
      if (!cur) return;
      var s = cur.s, a = cur.a, h = location.hash, m;
      if ((m = h.match(/^#\/p\/(\d+)/))) {
        var p = pageOf(s, a), box = document.querySelector('.page-box[data-p="' + p + '"]'), y = 1e9;
        if (!box) { if (follow) { history.replaceState(null, "", "#/p/" + p); route(); } return; }
        if (cur.step === "b") return;
        ((Q.r && Q.r[s - 1] && Q.r[s - 1][a - 1]) || []).forEach(function (b) {
          if (b[0] !== p) return;
          var d = document.createElement("div"); d.className = "ayah-box play";
          d.style.cssText = "left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + "%";
          box.appendChild(d); y = Math.min(y, b[2]);
        });
        if (follow && y < 1e9) {
          var img = box.querySelector("img"), go = function () { scrollInto(box.getBoundingClientRect().top + window.scrollY + box.offsetHeight * y / 1000); };
          if (img && !img.complete) img.addEventListener("load", go, { once: true }); else go();
        }
      } else if ((m = h.match(/^#\/s\/(\d+)/))) {
        if (+m[1] !== s) { if (follow) { history.replaceState(null, "", "#/s/" + s + "/" + a); route(); } return; }
        var e = document.getElementById("a" + a);
        if (e && cur.step === "a") { e.classList.add("playing"); if (follow) scrollInto(e.getBoundingClientRect().top + window.scrollY); }
      } else if (cur.step !== "b") {   // C21: the talqin's cropped page(s): the same highlight as on the mushaf
        document.querySelectorAll(".tq-crops .page-box").forEach(function (box) {
          ((Q.r && Q.r[s - 1] && Q.r[s - 1][a - 1]) || []).forEach(function (b) {
            if (b[0] !== +box.dataset.p) return;
            var d = document.createElement("div"); d.className = "ayah-box play";
            d.style.cssText = "left:" + b[1] / 10 + "%;top:" + b[2] / 10 + "%;width:" + (b[3] - b[1]) / 10 + "%;height:" + (b[4] - b[2]) / 10 + "%";
            box.appendChild(d);
          });
        });
      }
    }
    function scrollInto(top) {
      var vh = window.innerHeight, rel = top - window.scrollY;
      if (rel < 70 || rel > vh - 220) window.scrollTo({ top: Math.max(0, top - vh / 3), behavior: "smooth" });
    }
    function show() {
      document.body.classList.toggle("has-player", !!cur);
      if (!cur) { if (bar) { bar.remove(); bar = null; } return; }
      if (!bar) {
        bar = document.createElement("div"); bar.id = "player"; bar.className = "player";
        document.body.appendChild(bar);
        bar.onclick = function (e) {
          var b = e.target.closest("button"), c = b && b.dataset.c; if (!c || !cur) return;
          if (c === "pp") toggle();
          else if (c === "st") stop();
          else if (c === "nx") { var n = next(cur.s, cur.a); if (n) start(n[0], n[1], "a"); }
          else if (c === "pv") { var p = prev(cur.s, cur.a); if (p) start(p[0], p[1], "a"); }
          else if (c === "dl") listenDlg();
          else if (c === "sp") { ratesOpen = !ratesOpen; show(); }
          else if (c === "r") { rate = +b.dataset.r; save("rate", rate); setRate(); ratesOpen = false; show(); }
          else if (c === "rp") { reps = REPS[(REPS.indexOf(reps) + 1) % REPS.length]; save("repeat", reps); show(); toast(reps === 1 ? "بدون تكرار" : reps ? "تكرار كل آية " + ar(reps) + " مرات" : "تكرار الآية بلا توقف"); }
        };
      }
      bar.classList.toggle("rates", ratesOpen);
      bar.innerHTML = '<div class="pl-info"><b>' + Q.s[cur.s - 1][0] + " · " + (cur.step === "b" ? "البسملة" : "آية " + ar(cur.a)) + (reps !== 1 && cur.step === "a" ? " · " + ar(Math.min(heard + 1, reps || heard + 1)) + (reps ? "/" + ar(reps) : "") : "") + "</b><span>" + (sleep ? "<em>" + (sleep.sura ? "النوم آخر السورة" : "النوم بعد " + ar(Math.max(1, Math.ceil((sleep.at - Date.now()) / 60000))) + " د") + "</em> · " : "") + (range ? "<bdi>المقطع " + ar(range.from) + "–" + ar(range.to) + "</bdi>" +
        (range.times !== 1 ? " · <bdi>" + (range.times ? ar(range.done + 1) + "/" + ar(range.times) : "∞") + "</bdi>" : "") + " · " : "") + "<bdi>" + reciterName() + "</bdi></span></div>" +   // 5.43: each part its own node, so the English page translates them
        (ratesOpen ? '<div class="pl-rates">' + RATES.map(function (r) { return '<button data-c="r" data-r="' + r + '"' + (r === rate ? ' class="on"' : "") + ">" + rateText(r) + "</button>"; }).join("") + "</div>" : "") +
        '<div class="pl-btns"><button data-c="sp" class="pl-sp' + (rate !== 1 ? " on" : "") + '" aria-label="سرعة التلاوة">' + rateText(rate) + "</button>" +
        '<button data-c="rp" class="pl-rep' + (reps !== 1 ? " on" : "") + '" aria-label="تكرار الآية">' + ic("rep") + (reps === 1 ? "" : "<i>" + (reps ? ar(reps) : "∞") + "</i>") + "</button>" +
        '<button data-c="pv" aria-label="الآية السابقة">' + ic("aprev") + '</button><button data-c="pp" class="pl-main" aria-label="' + (playing ? "إيقاف مؤقت" : "تشغيل") + '">' +
        ic(playing ? "apause" : "aplay") + '</button><button data-c="nx" aria-label="الآية التالية">' + ic("anext") + "</button>" +
        '<button data-c="dl" class="pl-zz' + (sleep ? " on" : "") + '" aria-label="الاستماع بدون إنترنت ومؤقت النوم">' + ic(sleep ? "clock" : "dl") + "</button>" +
        '<button data-c="st" aria-label="إيقاف">' + ic("astop") + "</button></div>";
    }
    // 5.17 S8: a surah or a juz saved for listening without internet. Each ayah is fetched once: in the app the fetch goes
    // through AudioCache (MainActivity.shouldInterceptRequest), which keeps the file; 3 at a time, with progress and cancel.
    var dl = null;
    function dlList(kind, s, a) {
      var L = [], p, e;
      if (kind === "s") { p = [s, 1]; e = [s, Q.s[s - 1][3]]; }
      else { var j = juzOf(s, a); p = JUZ[j - 1].slice(); e = j < 30 ? prev(JUZ[j][0], JUZ[j][1]) : [114, 6]; }
      for (; p; p = next(p[0], p[1])) { L.push(p); if (p[0] === e[0] && p[1] === e[1]) break; }
      if (L.some(function (x) { return x[1] === 1 && x[0] !== 1 && x[0] !== 9; }) && !L.some(function (x) { return x[0] === 1 && x[1] === 1; })) L.unshift([1, 1]);   // the basmala
      return L;
    }
    function dlStart(kind, s, a) {
      if (dl && !dl.end && !dl.stop) return toast("يوجد تحميل جارٍ");
      var L = dlList(kind, s, a), rec = reciter, d = { kind: kind, name: kind === "s" ? "سورة " + Q.s[s - 1][0] : "الجزء " + JUZ_NAMES[juzOf(s, a) - 1], n: L.length, done: 0, failed: 0, i: 0, stop: false, end: false };
      dl = d;
      function one() {
        if (d.stop || d.i >= L.length) return;
        var x = L[d.i++];
        fetch(audioBase(rec) + rec + "/" + pad(x[0]) + pad(x[1]) + ".mp3").then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function () { d.done++; }, function () { d.failed++; })
          .then(function () {
            if (d.done + d.failed >= d.n && !d.end) {
              d.end = true;
              toast(d.failed ? "تعذّر حفظ " + ar(d.failed) + " آية، حاول مرة أخرى" : "حُفظت " + d.name + " للاستماع بدون إنترنت");
            } else one();
            dlPaint();
          });
      }
      one(); one(); one();
      dlPaint();
    }
    function dlPaint() {
      var b = document.getElementById("dlBox"); if (!b) return;
      if (!dl) { b.hidden = true; return; }
      b.hidden = false;
      var pc = dl.n ? Math.round((dl.done + dl.failed) / dl.n * 100) : 0;
      b.querySelector("i").style.width = pc + "%";
      b.querySelector("span").innerHTML = "<b>" + dl.name + "</b> <em>" + ar(dl.done) + " من " + ar(dl.n) + "</em>" + (dl.failed ? " <em>فشل " + ar(dl.failed) + "</em>" : "") + (dl.stop ? " <em>أُلغي</em>" : dl.end ? " <em>اكتمل</em>" : "");
      b.querySelector("button").hidden = dl.end || dl.stop;
    }
    // Sleep timer: stops the reciter after 15/30/60 minutes, or at the end of the surah playing now.
    var sleep = null, sleepT = 0, sleepTick = 0;
    function sleepSet(m) {
      clearTimeout(sleepT); clearInterval(sleepTick); sleep = null;
      if (m === "s") sleep = { sura: true };
      else if (m) { sleep = { at: Date.now() + m * 60000 }; sleepT = setTimeout(sleepEnd, m * 60000); sleepTick = setInterval(show, 30000); }
      show();
    }
    function sleepEnd() { clearTimeout(sleepT); clearInterval(sleepTick); var was = !!sleep && !!cur; sleep = null; stop(); if (was) toast("أُوقفت التلاوة، تصبح على خير"); }
    function listenDlg() {
      var s = cur ? cur.s : 1, a = cur ? cur.a : 1, j = juzOf(s, a), kind = "s";
      var d = el('<div class="dlg-back"><div class="dlg ls-dlg">' +
        (window.AppBridge ? '<b>الاستماع بدون إنترنت</b><p class="hint">' + reciterName() + '</p><div class="z-sort dl-pick"><button data-k="s" class="on">سورة ' + Q.s[s - 1][0] + '</button><button data-k="j">الجزء ' + JUZ_NAMES[j - 1] + "</button></div>" +
          '<button class="continue" id="dlGo">' + ic("dl") + ' حمّل</button><div id="dlBox" hidden><div class="dl-bar"><i></i></div><span class="hint"></span> <button class="continue" id="dlStop">' + ic("x") + " إلغاء التحميل</button></div><hr>" : "") +
        '<b>مؤقت النوم</b><div class="zz-opts">' + [[15, "١٥ دقيقة"], [30, "٣٠ دقيقة"], [60, "ساعة"], ["s", "آخر السورة"]].map(function (x) {
          return '<button class="continue' + (x[0] === "s" && sleep && sleep.sura ? " on" : "") + '" data-z="' + x[0] + '">' + x[1] + "</button>"; }).join("") + "</div>" +
        (sleep ? '<button class="continue" data-z="0">' + ic("x") + " إلغاء المؤقت</button>" : "") +
        '<div class="dlg-btns"><button type="button" class="dlg-no">إغلاق</button></div></div></div>').firstChild;
      document.body.appendChild(d);
      d.querySelector(".dlg-no").onclick = function () { d.remove(); };
      d.onclick = function (e) { if (e.target === d) d.remove(); };
      d.querySelectorAll(".dl-pick button").forEach(function (b) { b.onclick = function () { kind = b.dataset.k; d.querySelectorAll(".dl-pick button").forEach(function (x) { x.classList.toggle("on", x === b); }); }; });
      if (window.AppBridge) {
        d.querySelector("#dlGo").onclick = function () { dlStart(kind, s, a); };
        d.querySelector("#dlStop").onclick = function () { if (dl) { dl.stop = true; dlPaint(); toast("أُلغي التحميل"); } };
        dlPaint();
      }
      d.querySelectorAll("[data-z]").forEach(function (b) { b.onclick = function () {
        var z = b.dataset.z; sleepSet(z === "s" ? "s" : +z); d.remove();
        toast(z === "0" ? "أُلغي مؤقت النوم" : z === "s" ? "ستتوقف التلاوة في آخر السورة" : "ستتوقف التلاوة بعد " + ar(+z) + " دقيقة");
      }; });
    }
    return { play: function (s, a) { range = null; start(s, a); },
      // onDone: called when the passage has finished by itself (not when it is stopped).
      // onRep: after each time through the passage.
      playRange: function (s, a, b, times, onDone, onRep, onErr) { range = { s: s, from: a, to: b, times: times === undefined ? 1 : times, done: 0, onDone: onDone, onRep: onRep, onErr: onErr }; start(s, a); }, paint: function () { paint(false); }, stop: stop,
      listenDlg: listenDlg, sleepSet: sleepSet, dlList: dlList,
      isPlaying: function () { return !audio.paused && !audio.ended; },   // E: the reciter is audible (a mic reading clip must hold only the reader's voice)
      reciterChanged: function () { if (cur) start(cur.s, cur.a, "a"); } };
  })();

  var recSel = document.getElementById("reciter");
  recSel.innerHTML = RECITERS.map(function (r) { return '<option value="' + r[0] + '">' + r[1] + "</option>"; }).join("");
  recSel.value = reciter;
  recSel.onchange = function () { reciter = recSel.value; save("reciter", reciter); player.reciterChanged(); };

  // ---------- الحفظ والمراجعة ----------
  // Memorisation mode in the page and text views: every ayah is hidden; tapping one shows or hides it again,
  // and the bar shows the next one in order, shows all, or hides all. What is shown resets when the page changes.
  var hifz = { on: false, shown: {}, wsh: {}, items: [], paint: null, next: null };   // Sprint 2 #11/#42: wsh = words revealed by a tap / «فكّرني» ("s:a:w" -> 1)
  var HZPG = null, hzPgRet = null, hzPgAuto = false;   // C12b: HZPG = the programme piece open on the mushaf page; hzPgRet = what the station restores when the page hands back; hzPgAuto = reopen it by itself (the home card)
  window.hifzToggle = function () { hifzToggle(); };
  function hifzToggle() { hifz.on = !hifz.on; hzFsPend = hifz.on; if (!hifz.on) hzFs = false; hifz.shown = {}; hifz.wsh = {}; recite.skp = {}; recite.skC = {}; recite.alerted = {}; recite.V = {}; recite.held = {}; recite.pend = null; recite.disp = null; recite.ptr = null; recite.ok = recite.words = 0; recite.wrong = []; if (!hifz.on) { hifz.test = null; reciteStop(); } var y = window.scrollY; route(); hifzBar(); window.scrollTo(0, y); }
  function hifzMount(items, paint) { hifz.items = items; hifz.shown = {}; hifz.fk = null;
    // a test that starts at a chosen ayah (map › «ابدأ من الآية», 5.11 G6): the ayat before it stay open as context
    // (and in a random test, 5.14, the ayat before the place being tested)
    var T0 = hifz.test; if (T0 && (T0.a > 1 || T0.pn > 1 || T0.end)) items.forEach(function (k) { var p = k.split(":"); if (+p[0] < T0.s || (+p[0] === T0.s && +p[1] < T0.a)) hifz.shown[k] = true; });
    // (5.15b item 4) and the ayat after the place's end
    if (T0 && T0.end) { var ep = T0.end.split(":"); items.forEach(function (k) { var p = k.split(":"); if (+p[0] > +ep[0] || (+p[0] === +ep[0] && +p[1] > +ep[1])) hifz.shown[k] = true; }); }
    // back from a cut session: what was finished before the cut stays open, also past a place the reader jumped over (5.57 A7-b)
    if (T0 && T0.res) { items.forEach(function (k) { if (T0.seen[k]) hifz.shown[k] = true; }); if (hzBackOn()) setTimeout(hzBackView, 60); }
    // a new page while reciting: ayat already recited (one split over the page end) stay open, and the words heard so
    // far in this utterance belong to the last page, so the matcher skips them
    if (recite.on) { items.forEach(function (k) { if ((k + ":" + (rWords(k).length - 1)) in (recite.V || {})) hifz.shown[k] = true; }); if (!recite.cmt) recite.skip = recite.heard || 0; recite.cmt = false; recite.base = null; } hifz.paint = paint; hifz.next = null; hifz.ending = null; paint(); hifzBar();
    if (hzAutoMic) { hzAutoMic = false; setTimeout(function () { if (hifz.on && hifz.test && !recite.on) reciteToggle(); }, 0); } }
  function hifzFlip(k) {
    if (hifz.test && hifz.test.hz) return;   // C12b: a programme piece on the page opens a word only through «ذكِّرني»
    hifz.shown[k] = !hifz.shown[k];
    if (hifz.test) rWords(k).forEach(function (w, i) { if (hifz.shown[k]) hifz.wsh[k + ":" + i] = 1; else delete hifz.wsh[k + ":" + i]; });   // Sprint 2 #29: not "skipped"
    // In a test on the mushaf, an ayah tapped open counts as forgotten (as «فكّرني», Sprint 2 #42).
    if (hifz.test && hifz.shown[k]) { hifz.test.seen[k] = 1; hifz.test.miss[k] = 1; (hifz.test.fg = hifz.test.fg || {})[k] = rWords(k).length; hzRemAdd(hifz.test, k); }
    hifz.paint(); hifzBar(); hifzRevealed(k);
  }
  // The hifz test on the pages of the chosen edition: whole ayat are hidden, and the score is the share remembered.
  function hifzTestPages(s, a, rep) {
    hzResumeClear(); hzFsPend = true;   // Sprint 2 #1/#35 a new test replaces the old resume; #26 fullscreen
    hifz.on = true; hifz.shown = {}; hifz.wsh = {}; recite.skp = {}; recite.skC = {}; recite.alerted = {}; hifz.test = { s: s, a: a, seen: {}, miss: {} };
    recite.ok = recite.words = 0; recite.wrong = []; recite.k = null; recite.base = null; recite.V = {}; recite.held = {}; recite.pend = null; recite.disp = null; recite.ptr = null;
    var h = mode === "pages" ? "#/p/" + pageOf(s, a) : "#/s/" + s + "/" + a;
    if (location.hash === h) setTimeout(route, 0); else if (rep) location.replace(h); else location.hash = h;   // 5.26: the vertical reader already rewrote ?r= away: the same hash must still re-render, after the caller set hifz.test.end (async like a hashchange)
  }
  window.hifzTestPages = hifzTestPages;   // QA: a whole-page test without an end (no UI path any more)
  function reciteHistory() {
    var log = load("reciteLog", []); if (!log.length) return "";
    var w = 0, b = 0; log.forEach(function (x) { w += x.w; b += x.bad; });
    return '<div class="rc-hist"><b>إحصائية التسميع بالصوت</b><p class="hint">' + ar(log.length) + " مرة · " + ar(w) + " كلمة · الدقة " + ar(Math.round((w - b) / w * 100)) + "٪</p>" +
      log.slice(0, 5).map(function (x) { return "<div><span>" + Q.s[x.s - 1][0] + "</span><small>" + x.d.split("-").reverse().map(function (n) { return ar(+n); }).join("/") + " · " + ar(x.ay) + " آية · " + ar(x.bad) + " خطأ</small></div>"; }).join("") + "</div>";
  }
  // Words of a recitation ("s:a:w" keys) for its result: [["s:a", the words]] in reading order; neighbouring ayat taken whole are one row
  // [first, null, last]
  function hzWordRows(keys) {
    var by = {}, out = [];
    keys.forEach(function (x) { var i = x.lastIndexOf(":"), k = x.slice(0, i); (by[k] = by[k] || []).push(+x.slice(i + 1)); });
    Object.keys(by).sort(akCmp).forEach(function (k) {
      var w = rWords(k), q = k.split(":"), l = out[out.length - 1], e = l && !l[1] && l[2].split(":");
      if (by[k].length < w.length) out.push([k, by[k].sort(function (a, b) { return a - b; }).map(function (i) { return w[i]; })]);
      else if (e && e[0] === q[0] && +e[1] + 1 === +q[1]) l[2] = k; else out.push([k, null, k]);
    });
    return out;
  }
  function hzWordList(keys, cls, title, whole) {
    var num = hzEn() ? String : ar;   // "2–3" is not a number the page translator knows
    return '<p class="hint">' + title + '</p><div class="rc-wrong ' + cls + '">' + hzWordRows(keys).map(function (r) {
      var a = r[0].split(":"), z = r[2] && r[2] !== r[0] ? "–" + num(+r[2].split(":")[1]) : "";
      return "<div><small><span>" + Q.s[a[0] - 1][0] + "</span> " + num(+a[1]) + z + "</small>" + (r[1] ? '<span class="ay-q">' + r[1].join(" · ") + "</span>" : '<span class="rc-whole">' + whole + "</span>") + "</div>";
    }).join("") + "</div>";
  }
  // the words skipped (sk) and the words the app reminded the reader of (rm), each in its own list; bad = the number of wrong words
  function hzLeftHtml(sk, rm, bad) {
    var h = "", en = hzEn(), no = bad ? "" : en ? "No wrong words. " : "لا توجد كلمة خاطئة. ", n = sk.length;
    if (n) { h = hzWordList(sk, "rc-left", no + (en ? "You skipped " + n + (n === 1 ? " word:" : " words:") : "تركتَ " + arCount(n, ["كلمة واحدة", "كلمتين", "كلمات", "كلمة"]) + ":"), "تُركت كاملة"); no = ""; }
    n = rm.length;
    if (n) h += hzWordList(rm, "rc-rem", no + (en ? "You were reminded of " + n + (n === 1 ? " word:" : " words:") : "ما ذُكِّرتَ به: " + arCount(n, ["كلمة واحدة", "كلمتان", "كلمات", "كلمة"])), "كاملة");
    return h;
  }
  // Which words of a mushaf test were opened by «ذكِّرني» or a tap: T.rm {"s:a": 1 = the whole ayah | [word indexes]}. T.fg holds only their number,
  // and hifz.wsh loses a word that was read after it once the session is resumed. Only the result screen reads it
  function hzRemAdd(T, k, i) {
    var m = T.rm = T.rm || {};
    if (i == null) m[k] = 1; else if (m[k] !== 1 && (m[k] = m[k] || []).indexOf(i) < 0) m[k].push(i);
  }
  function hzRemKeys(T) {
    var o = [], m = T.rm || {};
    Object.keys(m).forEach(function (k) { (m[k] === 1 ? rWords(k).map(function (w, i) { return i; }) : m[k]).forEach(function (i) { o.push(k + ":" + i); }); });
    return o;
  }
  // how many of the seen ayat were read, at least in part: not the ones skipped whole or only opened
  function hzReadN(T, sk, rm) {
    var V = recite.V || {}, no = {};
    sk.concat(rm).forEach(function (x) { if (!(x in V)) no[x] = 1; });
    return Object.keys(T.seen).filter(function (k) { return !rWords(k).every(function (w, i) { return no[k + ":" + i]; }); }).length;
  }
  function reciteSummary(r) {
    var g = {}; r.wrong.forEach(function (x) { (g[x[0]] = g[x[0]] || []).push(x[1]); });
    var left = hzLeftHtml(r.skp || [], r.rem || [], r.bad);
    var d = el('<div class="dlg-back"><div class="dlg rc-dlg"><b>نتيجة التسميع</b><div class="rc-stats"><span><b>' + ar(r.ay) + "</b>آية</span><span><b>" + ar(r.w - r.bad) + "</b>كلمة صح</span><span><b>" + ar(r.bad) + "</b>كلمة خاطئة</span></div>" +
      (r.bad || left ? '<div class="rc-lists">' + (r.bad ? '<p class="hint">الكلمات التي قيلت خطأً أو نُسيت:</p><div class="rc-wrong">' + Object.keys(g).map(function (k) { var sa = k.split(":"); return "<div><small>" + Q.s[sa[0] - 1][0] + " " + ar(+sa[1]) + '</small><span class="ay-q">' + g[k].join(" · ") + "</span></div>"; }).join("") + "</div>" : "") + left + "</div>"
        : '<p class="hint">ما شاء الله، لا توجد أي كلمة خاطئة.</p>') +
      (r.kept ? '<p class="hint hz-kept">' + r.kept + "</p>" : "") +
      '<p class="hint">قد يخطئ التعرّف على الكلام في التلاوة المجوّدة، فإن كانت كلمة معلّمة وأنت متأكد منها فلا تقلق.</p><div class="dlg-btns"><button class="dlg-ok">تم</button></div></div></div>').firstChild;
    document.body.appendChild(d); d.querySelector(".dlg-ok").onclick = function () { d.remove(); }; d.onclick = function (e) { if (e.target === d) d.remove(); };
  }
  // Every ayah recited (or revealed in a test) goes on the hifz map by itself: q.hifzAyat {"s:a": {d: day, ok: 1|0}}.
  // one q.hifzAyat entry: b = the wrong words of this test (kept only on a wrong ayah whose count is known)
  function hzAyatEntry(ok, bad) { var n = { d: todayStr(), ok: ok ? 1 : 0 }; if (!ok && bad > 0) n.b = bad; return n; }
  // a live mark (reciting, talqin, a mutashabihat question) over the entry h: the days a finished TEST wrote (rv, t, tb = its wrong words, tw = its tested words: hzRecord only) are never touched
  function hzLiveEntry(h, ok, bad) { var n = hzAyatEntry(ok, bad); if (h && h.rv) n.rv = h.rv; if (h && h.t) { n.t = h.t; if (h.tb) n.tb = h.tb; if (h.tw != null) n.tw = h.tw; } return n; }
  function hifzMark(k, ok, bad) {
    var H = load("hifzAyat", {}); H[k] = hzLiveEntry(H[k], ok, bad); save("hifzAyat", H); keepAyat([k], H);
  }
  function hifzMarks(m, bad) {
    var ks = Object.keys(m); if (!ks.length) return;
    var H = load("hifzAyat", {}); ks.forEach(function (k) { H[k] = hzLiveEntry(H[k], m[k], bad && bad[k]); }); save("hifzAyat", H); keepAyat(ks, H);
  }
  // Sprint 2 #29/#42: at the session end the words still skipped, and the ayat with a word revealed by «فكّرني» / a tap, count as
  // forgotten ayat (seen + missed), so the score is honest
  function hzFlush(t) {
    if (!t) return;
    t.sw = {};   // skipped words per ayah, rebuilt each time: the flush can run twice at the end of a session
    Object.keys(recite.skp || {}).forEach(function (x) { var k = x.split(":").slice(0, 2).join(":"); t.seen[k] = 1; t.miss[k] = 1; t.sw[k] = (t.sw[k] || 0) + 1; });
    Object.keys(t.miss).forEach(function (k) { t.seen[k] = 1; });
  }
  // the wrong words of each missed ayah of a mushaf test: judged wrong (bw) + revealed (fg) + skipped (sw), at least 1, at most its words
  function hzBadWords(t) {
    var out = {};
    Object.keys(t.miss).forEach(function (k) {
      var n = ((t.bw || {})[k] || 0) + (+(t.fg || {})[k] || 0) + ((t.sw || {})[k] || 0);
      out[k] = Math.min(rWords(k).length, Math.max(1, n));
    });
    return out;
  }
  // Sprint 2 #29: the words of this page (keys, in reading order) that are unjudged but before the furthest judged one are the skipped
  // ones (recite.skp), kept per word until they are judged; the first time a short legend says what the violet words are
  // only the ayat the test covers (its start to its end: a range / place test leaves the others open as context) are looked at
  function hzScope(keys) {
    var T = hifz.test, lo = T ? gIdx(T.s, T.a) : 0, hi = T && T.end ? gIdx.apply(null, T.end.split(":").map(Number)) : 1e9;
    return keys.filter(function (x) { var p = x.split(":"), g = gIdx(+p[0], +p[1]); return g >= lo && g <= hi; });
  }
  // 5.36 #28: a run of 5+ consecutive error words (judged wrong or skipped), at least one of them judged wrong, in reading order up to the
  // furthest judged word: one errAlert per run (remembered by the run's first word in recite.alerted). Skips alone are skipAlert's.
  function hzErrRun(disp, keys) {
    var ks = hzScope(keys), sk = recite.skp || {}, al = recite.alerted = recite.alerted || {}, l = -1, i, run = 0, bad = 0, first = null, fired = false;
    for (i = 0; i < ks.length; i++) if (ks[i] in disp) l = i;
    for (i = 0; i <= l; i++) {
      var x = ks[i];
      if (disp[x] === 0 || sk[x]) {
        if (!run++) { first = x; bad = 0; }
        if (disp[x] === 0) bad++;
        if (run >= 5 && bad && !al[first]) { al[first] = 1; fired = true; }
      } else run = 0;
    }
    return fired;
  }
  // returns the number of words newly skipped since the last final step (0 on a partial: it judges only right words, so wrong words look skipped)
  function hzSkips(disp, keys, fin) {
    var sk = recite.skp = recite.skp || {}, f = -1, l = -1, i, add = 0;
    keys = hzScope(keys);
    for (i = 0; i < keys.length; i++) if (keys[i] in disp) { if (f < 0) f = i; l = i; }
    var was = {}; keys.forEach(function (x) { if (sk[x]) was[x] = 1; delete sk[x]; });
    var fresh = 0, wc = recite.skC = recite.skC || {};   // 5.36 #29: words newly skipped since the last final step (wc = the skipped words as of then)
    for (i = f + 1; f >= 0 && i < l; i++) if (!(keys[i] in disp) && !hifz.wsh[keys[i]]) { sk[keys[i]] = 1; add++; if (!wc[keys[i]]) fresh++; }
    if (fin) keys.forEach(function (x) { if (sk[x]) wc[x] = 1; else delete wc[x]; });
    if (add && !load("skipTip", false)) { save("skipTip", true); toast("الكلمات التي تخطّيتها معلّمة بلون بنفسجي، ارجع واقرأها"); }
    return fin ? fresh : 0;
  }
  // Sprint 2 #42: «فكّرني» / a tap on a masked word reveals that ONE word and counts its ayah as forgotten; the ayah shows (and is
  // seen) once none of its words is hidden any more
  function hzForget(k, i) {
    var T = hifz.test, wl = rWords(k), V = hzV();
    hifz.wsh[k + ":" + i] = 1;
    if (T) { (T.fg = T.fg || {})[k] = (+T.fg[k] || 0) + 1; T.miss[k] = 1; hzRemAdd(T, k, i); }
    if (wl.every(function (w, j) { return !hzHidden(k, j, V); })) { hifz.shown[k] = true; if (T) T.seen[k] = 1; }
    if (recite.on && i + 1 < wl.length) recite.ptr = k + ":" + (i + 1);
    hifz.paint(); hifzBar();
    if (hifz.shown[k]) hifzRevealed(k);
  }
  // the next hidden word in reading order, from the reader's place (recite.ptr, else the first hidden ayah of rNext())
  function hzNextWord() {
    var V = hzV(), list = [], from = 0, j, e;
    hifz.items.forEach(function (k) { rWords(k).forEach(function (w, i) { list.push([k, i]); }); });
    var ix = recite.ptr ? list.findIndex(function (e) { return e[0] + ":" + e[1] === recite.ptr; }) : -1, nk = rNext();
    if (ix >= 0) from = ix; else if (nk) { ix = list.findIndex(function (e) { return e[0] === nk; }); if (ix >= 0) from = ix; }
    for (j = from; j < list.length; j++) { e = list[j]; if (hzHidden(e[0], e[1], V)) return e; }
    for (j = 0; j < from; j++) { e = list[j]; if (hzHidden(e[0], e[1], V)) return e; }
    return null;
  }
  // a tap on a mushaf page in memorisation mode: in a test, the masked word nearest the finger shows (forgotten); a shown ayah tapped
  // hides again; outside a test (plain memorisation mode) the ayah flips as before
  function hzTap(n, x, y, hit) {
    var T = hifz.test;
    if (T && T.hz) return;   // C12b: no tap opens a word of a programme piece
    if (!T || !hifz.box) { if (hit) hifzFlip(hit[0] + ":" + hit[1]); return; }
    var rows = wbRows(n), V = hzV(), best = null, bd = 25;
    if (rows) rows.forEach(function (r) {
      var k = r[0] + ":" + r[1]; if (hifz.items.indexOf(k) < 0 || !hzHidden(k, r[2], V)) return;
      var dx = x < r[3] ? r[3] - x : x > r[5] ? x - r[5] : 0, dy = y < r[4] ? r[4] - y : y > r[6] ? y - r[6] : 0, d = dx + 3 * dy;
      if (d < bd) { bd = d; best = [k, r[2]]; }
    });
    else if (hit && hifz.items.indexOf(hit[0] + ":" + hit[1]) >= 0) rWords(hit[0] + ":" + hit[1]).some(function (w, i) { if (hzHidden(hit[0] + ":" + hit[1], i, V)) { best = [hit[0] + ":" + hit[1], i]; return true; } });
    if (best) return hzForget(best[0], best[1]);
    if (hit && hifz.shown[hit[0] + ":" + hit[1]]) hifzFlip(hit[0] + ":" + hit[1]);
  }
  // now: the reader ended the test (✕), so nothing is waited for
  function hifzTestDone(now) {
    var t = hifz.test; if (t && t.hz) return hzPgDone();   // C12b: the programme's piece ends in its station (no hzRecord / lastTest / hifzScores / summary here)
    // 5.56: the test ended on a partial with reds still pending (recPendAdd): the score is saved after the final has judged them again (about 1 s
    // after the reader stops), at most 3 s later; without a final they count as wrong, as before
    if (!now && t && recite.on && recPendLive()) {
      t.waitTo = t.waitTo || Date.now() + 3000;
      if (Date.now() < t.waitTo) { setTimeout(function () { if (hifz.on && hifz.test === t) hifzTestDone(); }, 100); return; }
    }
    hzFlush(t);
    var seen = Object.keys(t.seen).length;
    if (!seen) return toast("اكشف آية واحدة على الأقل أولًا");
    hzResumeClear();   // Sprint 2 #1/#35: the session is over, nothing to resume
    var r = hzSaveTest(t), rem = hzRemKeys(t), skp = Object.keys(recite.skp || {}).filter(function (x) { return rem.indexOf(x) < 0; }), read = hzReadN(t, skp, rem);   // before hifzToggle clears them
    hifzToggle();
    if (r.rw) reciteSummary({ ay: read, w: r.rw, bad: r.wrongW.length, wrong: r.wrongW, skp: skp, rem: rem, kept: hzKeptLine() });
    else cheer(ar(r.score) + "٪: تذكّرت " + ar(r.words - r.wrong) + " من " + ar(r.words) + " كلمة");
    if (!r.rw && hzKeptLine()) toast(hzKeptLine());
  }
  // writes the result of the mushaf test t (its seen / missed ayat, recite.words / wrong) once: the marks, the dates, the logs and the last test
  function hzSaveTest(t) {
    var seen = Object.keys(t.seen).length;
    // the score is by words: (words of the seen ayat - wrong words) / words, for the session and for each surah
    var bad = hzBadWords(t), ts = {}, words = 0, wrong = 0;
    Object.keys(t.seen).forEach(function (k) {
      var x = k.split(":")[0], e = ts[x] = ts[x] || { n: 0, w: 0, bad: 0 }, w = rWords(k).length, b = t.miss[k] ? bad[k] : 0;
      e.n++; e.w += w; e.bad += b; words += w; wrong += b;
    });
    var score = words ? Math.round((words - wrong) / words * 100) : 0, s = t.s, rw = recite.words, rb = recite.wrong.slice();
    var mk = {}; Object.keys(t.seen).forEach(function (k) { mk[k] = !t.miss[k]; });
    if (rw) { asrStat("ok", recite.ok); asrStat("bad", rw - recite.ok); }
    if (rw) { var log = load("reciteLog", []); log.unshift({ d: todayStr(), s: s, ay: seen, w: rw, bad: rb.length, wrong: rb.slice(0, 40) }); save("reciteLog", log.slice(0, 60)); }
    // the surahs tested get today as their review date (the surah joins hzRev / hifzLog at 80%, in hzRecord)
    // Sprint 2 #47/#49: ONE call per finished session (ayat marks + rv + surah-level review/memo)
    var res = load("hifzScores", {}), sps = {};
    Object.keys(ts).forEach(function (x) { var e = ts[x], sp = sps[x] = e.w ? Math.round((e.w - e.bad) / e.w * 100) : 0; res[x] = { d: todayStr(), score: sp }; });
    hzRecord(mk, score, { bad: bad, rev: !!t.end, rvw: hzFrom, memo: function (x) { return ts[x].n >= Q.s[+x - 1][3]; }, sp: sps });
    save("hifzScores", res); syncAlarms();
    var sk = Object.keys(t.seen).sort(akCmp);
    lastTestSave({ k: "m", r: [sk[0], sk[sk.length - 1]], sc: score, ay: seen, miss: Object.keys(t.miss).sort(akCmp), w: rw, bad: rb.length });
    return { score: score, words: words, wrong: wrong, rw: rw, wrongW: rb };
  }
  // On a mushaf page, once the last ayah is revealed (and so every ayah is), the next page comes after a moment to read it.
  // While reciting into the mic, the page turns once its last ayah is recited, even if the reader started further down.
  // The index of the last word of ayah k that is printed on the given pages (an ayah can run onto the next page).
  function lastWordOnPages(k, pages) {
    var sa = k.split(":"), rs = (Q.r && Q.r[sa[0] - 1] && Q.r[sa[0] - 1][sa[1] - 1]) || [], wl = rWords(k);
    // W4: the last measured word box of the ayah on these pages, when every one of them has its boxes loaded
    if (EDS[edition] && EDS[edition].w) {
      var ok = true, lb = -1;
      pages.forEach(function (p) { var rows = wbRows(p); if (!rows) { ok = false; return; } rows.forEach(function (r) { if (r[0] === +sa[0] && r[1] === +sa[1] && r[2] > lb) lb = r[2]; }); });
      if (ok && (lb >= 0 || !rs.some(function (r) { return pages.indexOf(r[0]) >= 0; }))) return Math.min(lb, wl.length - 1);
    }
    var lw = function (w) { return norm(w).length + 1; }, tot = wl.reduce(function (t, w) { return t + lw(w); }, 0);
    var span = rs.reduce(function (t, r) { return t + r[3] - r[1]; }, 0), c0 = 0, last = -1, ends = [], acc = 0;
    rs.forEach(function (b) { acc += b[3] - b[1]; ends.push([acc, b[0]]); });
    wl.forEach(function (w, i) {
      var m = (c0 + lw(w) / 2) / tot * span; c0 += lw(w);
      for (var j = 0; j < ends.length; j++) if (m < ends[j][0]) { if (pages.indexOf(ends[j][1]) >= 0) last = i; break; }
    });
    return last;
  }
  // While reciting, the page turns once the last word printed on it is heard, not when its (possibly split) ayah ends,
  // or once 2+ words of the next page's first ayah are heard right (the last word was misheard). True = the page is done.
  function hifzPageEnd(disp, keys, nOwn) {
    var items = hifz.items, next = hifz.next; if (!recite.on || !next || !items || !items.length || !hifz.pages || hifz.ending === next) return false;
    var k = items[items.length - 1], i = lastWordOnPages(k, hifz.pages);
    if (i >= 0 && disp[k + ":" + i] === 1) return true;
    if (i >= 0 && (k + ":" + i) in disp && disp[k + ":" + i] === 0) return true;
    // 5.26 #27: an ayah that runs onto the next page: a word of it past the page end heard right means the reader is already there
    for (var q = i + 1; i >= 0 && q < rWords(k).length; q++) if (disp[k + ":" + q] === 1) return true;
    var ahead = 0; for (var j = nOwn; keys && j < keys.length; j++) if (disp[keys[j]] === 1) ahead++;
    return ahead >= 2;
  }
  // the page is done: turn now («قلب تلقائي»), or end the test there
  // 5.15b item 5 / 5.16d: a test from «المراجعة» always turns the page (hifz.test.rv, the toggle shown faded);
  // a test from the map (or anywhere else) follows the «قلب تلقائي» toggle, on and off
  function hzFlipOn() { return !!(hifz.test && hifz.test.rv) || load("hifzFlip", true); }
  function hifzPageGo() {
    var next = hifz.next; if (!next || hifz.ending === next) return; hifz.ending = next;
    var pl = hzPlaceNo();
    setTimeout(function () {
      if (!hifz.on || hifz.next !== next || hzPlaceNo() !== pl) return;
      if (hifz.test && hifz.test.fin) return;      // the place / test is over: the next place or the result opens in a moment, no page turn before it
      if (hzFlipOn()) { next(); setTimeout(capKeep, 700); } else if (hifz.test) hifzTestDone();
    }, 150);
  }
  // the next page's first ayah (or nothing: the last page, auto flip off, or the page's last ayah runs on there anyway)
  function hifzLook() {
    if (!hifz.next || !hifz.pages || !hifz.items.length || !hzFlipOn()) return null;
    var k = hifz.items[hifz.items.length - 1], sa = k.split(":"), s = +sa[0], a = +sa[1];
    if (lastWordOnPages(k, hifz.pages) < rWords(k).length - 1) return null;
    if (a < Q.s[s - 1][3]) a++; else if (s < 114) { s++; a = 1; } else return null;
    return hifz.items.indexOf(s + ":" + a) >= 0 ? null : s + ":" + a;
  }
  // the place of the running test (0 = none): a page turn set for one place must not land after the next place opened (5.57:
  // the turn at the end of a place ran away from the next one)
  function hzPlaceOver() { var T = hifz.test; return !!(T && T.fin && T.pc && T.pc.length); }   // the next place opens in a moment
  function hzPlaceNo() { return hifz.test ? hifz.test.pn || 1 : 0; }
  function hifzRevealed(k) {
    var items = hifz.items, next = hifz.next, T9 = hifz.test, pl = hzPlaceNo();
    if ((!next && !T9) || !hifz.shown[k] || k !== items[items.length - 1] || (!recite.on && items.some(function (x) { return !hifz.shown[x]; }))) return;
    // Sprint 2 #43: no «خلصت» button: a test with no set end (a range test ends in hifzBar) finishes by itself once the last ayah of its
    // last page (or of the text view) is revealed
    if (T9 && !T9.end && !T9.fin && (!next || (hifz.pages && hifz.pages[hifz.pages.length - 1] >= Q.last))) {
      T9.fin = 1; setTimeout(function () { if (hifz.test === T9 && hifz.on) hifzTestDone(); }, 1200); return;
    }
    if (!next) return;
    // «قلب تلقائي» off (5.11 G6): the page's last ayah ends a test right there; outside a test the page just stays
    if (!hzFlipOn()) {
      setTimeout(function () { if (!hifz.on || hifz.next !== next || !hifz.shown[k]) return; if (hifz.test) hifzTestDone(); else toast("انتهت الصفحة"); }, 1200);
      return;
    }
    setTimeout(function () { if (hifz.on && hifz.next === next && hifz.shown[k] && hzPlaceNo() === pl) { next(); setTimeout(capKeep, 700); } }, 1200);
  }
  // While reciting a test on the pages, the next hidden ayah is kept in view (between the bar and 70% of the screen).
  function hifzFollow() {
    if (!hifz.on || !recite.on || !hifz.box || (capHold && turnMode === "v")) return;   // 5.53 A9: the reader dragged up: no second auto-scroller either
    var k = hifz.items.filter(function (x) { return !hifz.shown[x]; })[0]; if (!k || k === hifz.fk) return; hifz.fk = k;
    var sa = k.split(":"), b = Q.r[sa[0] - 1] && Q.r[sa[0] - 1][sa[1] - 1] && Q.r[sa[0] - 1][sa[1] - 1][0], bx = b && hifz.box(b[0]); if (!bx) return;
    var r = bx.getBoundingClientRect(), y = r.top + r.height * b[2] / 1000, top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8;
    if (y < top || y > innerHeight * 0.7) window.scrollBy({ top: y - Math.max(top, innerHeight * 0.3), behavior: "smooth" });
  }
  // the mic opens in a test on the pages: the view goes to the top of the page being tested
  function hifzPageTop() {
    if (!hifz.on || !hifz.box) return;
    if (hzBackOn()) return hzBackView();
    var k = hifz.items.filter(function (x) { return !hifz.shown[x]; })[0] || hifz.items[0], sa = k && k.split(":");
    var b = sa && Q.r[sa[0] - 1] && Q.r[sa[0] - 1][sa[1] - 1] && Q.r[sa[0] - 1][sa[1] - 1][0], bx = hifz.box(b ? b[0] : hifz.pages[0]); if (!bx) return;
    var c = bx.closest(".vp-c") || bx.closest(".page-wrap") || bx, top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight;
    window.scrollTo({ top: Math.max(0, c.getBoundingClientRect().top + window.scrollY - top - 4), behavior: "auto" });
    hifz.fk = null;
  }
  // Sprint 2 #1/#35: q.hzResume = {kind: "w"|"m", label, hash, state} is written at every step of a hifz / review session and
  // cleared when it ends; a button at the top of «اختبار الحفظ» / «المراجعة» / home brings the session back (localStorage only).
  var hzResLast = "", hzNoBtn = false, hzResT = 0;
  function hzResumeGet() { var r = load("hzResume", null); return r && r.kind && r.hash && r.state ? r : null; }
  function hzResumeClear() { hzResLast = ""; try { localStorage.removeItem("q.hzResume"); } catch (e) {} keepAtEnd(); }
  function hzResumeSet(r) { r.d = r.d || todayStr(); var j = JSON.stringify(r); if (j === hzResLast) return; hzResLast = j; save("hzResume", r); }
  function hzResumeLabel(s, a) { return "سورة " + Q.s[s - 1][0] + " · الآية " + ar(a); }
  function hzResumeBtn() {
    var r = hzResumeGet(); if (!r || hzNoBtn) return "";
    return '<button class="continue hz-resume" id="hzResume">' + ic("rep") + '<span class="hzr-t"><span>استئناف من المرة الماضية</span><b>' + r.label + "</b></span></button>";   // Sprint 2 #46: two clean lines, no trailing «·»
  }
  function hzResumeBind() { var b = document.getElementById("hzResume"); if (b) b.onclick = hzResumeAsk; }
  // ---- 5.57 A7-c: an unfinished test is never dropped without asking, and what was finished of it is recorded ----
  var HZ_ASK_DAYS = 3;   // left this long: the reader chooses between going on and starting it again
  function hzResumeAge(r) { return r.d ? Math.max(0, dayNum(new Date()) - parseDay(r.d)) : 0; }
  function hzAgoText(n) { return hzEn() ? (n === 0 ? "today" : n === 1 ? "yesterday" : n + " days ago") : n === 0 ? "اليوم" : n === 1 ? "أمس" : "منذ " + arCount(n, AR_DAY); }
  function hzPlaceAgo(r) { return "<span>" + r.label + "</span> · <span>" + hzAgoText(hzResumeAge(r)) + "</span>"; }   // two nodes: each is translated by itself
  // two named choices; Back, a tap outside or «إلغاء» = cancel, nothing changes. yes / no = [label, what it does]
  function hzChoice(title, place, hint, yes, no, cancel) {
    var d = el('<div class="dlg-back"><div class="dlg hz-choice" role="dialog" aria-modal="true"><b>' + title + '</b><p class="hz-chp">' + place + '</p><p class="hint">' + hint + '</p><div class="dlg-btns">' +
      '<button type="button" class="dlg-ok">' + yes[0] + '</button><button type="button" class="dlg-no">' + no[0] + '</button></div><button type="button" class="hz-chx">إلغاء</button></div></div>').firstChild;
    d._dismiss = function () { d.remove(); if (cancel) cancel(); };
    d.querySelector(".dlg-ok").onclick = function () { d.remove(); yes[1](); };
    d.querySelector(".dlg-no").onclick = function () { d.remove(); no[1](); };
    d.querySelector(".hz-chx").onclick = d._dismiss;
    d.onclick = function (e) { if (e.target === d) d._dismiss(); };
    document.body.appendChild(d); d.querySelector(".dlg-ok").focus();
  }
  // go() starts another test: with an unfinished one waiting, the reader chooses first
  function hzAskLeave(go, cancel, ward) {
    var r = hzResumeGet(); if (!r) return go();
    if (ward) return hzAskWard(r, go);
    hzChoice("لديك اختبار لم يكتمل", hzPlaceAgo(r), "إن بدأتَ الجديد سُجِّلت الآيات التي أتممتَها من السابق.",
      ["أكمل السابق", function () { if (cancel) cancel(); hzResumeGo(); }], ["ابدأ الجديد", function () { hzSettle(); go(); }], cancel);
  }
  // ✕ in a test on the mushaf: with something to record, the reader chooses between going on later (the resume point stays, nothing is
  // recorded) and ending now. The mic waits meanwhile, and «إلغاء» opens it again. hzFlush only on ending: it would count what was
  // jumped over as finished, and the resumed test would not ask for it
  // the same question before today's ward (approved text): the buttons say what each one opens
  function hzAskWard(r, go) {
    var m = r.state, w = r.kind === "w", q = w ? [r.hash.split("/")[2], en(r.label).replace(/\D/g, "")] : (m.at || m.s + ":" + m.a).split(":"), n = hzSn(+q[0]);
    var one = w || Object.keys(m.seen || {}).concat(Object.keys(m.v || {})).every(function (k) { return k.split(":")[0] === String(q[0]); });   // all of it from this surah
    if (hzEn()) hzChoice("You have an unfinished test", "You stopped in Surah " + n + ", ayah " + (+q[1]) + ". What would you like to do now?",
      "If you go to today's review, the result of what you read " + (one ? "of " + n : "in that test") + " is recorded" + (w ? "." : ", and what you skipped counts as forgotten."),
      ["Continue " + n, hzResumeGo], ["Go to today's review", function () { hzSettle(); go(); }]);
    else hzChoice("لديك اختبار لم يكتمل", "توقفتَ في سورة " + n + " عند الآية " + ar(+q[1]) + ". ماذا تريد الآن؟",
      "إن انتقلتَ إلى ورد اليوم، سُجِّلت نتيجة ما قرأتَه من " + (one ? n : "ذلك الاختبار") + (w ? "." : "، وما تخطّيتَه يُحسب منسيًّا."),
      ["أكمل سورة " + n, hzResumeGo], ["انتقل إلى ورد اليوم", function () { hzSettle(); go(); }]);
  }
  function hzCloseAsk(mic0) {
    if (document.querySelector(".hz-choice")) return;
    var T = hifz.test, mic = mic0 || recite.on, same = function () { return hifz.on && hifz.test === T && !T.fin; };
    if (T.fin && T.pc && T.pc.length && !T.hz) return;   // between two places: the next one opens in a moment, and ✕ asks there
    if (T.fin) return hzLeftAsk() || hifzTestDone(true);   // over already: its result opens now
    if (recite.on) reciteToggle();
    var r = hzResumeGet(), any = [T.seen, T.miss, recite.skp || {}].some(function (o) { return Object.keys(o).length; });
    var later = function () { hzTailThen(function () { if (!same()) return; hzResumeM(); hifzToggle(); toast("حُفظ موضعك. تجد زر الاستئناف في «المراجعة»."); }); };
    var end = function () { hzTailThen(function () { if (same()) { hzCountSaid(T); hifzTestDone(true); } else if (hifz.test === T && T.fin) hzLeftAsk(); }); };
    if (!any) return hzTailThen(function () { if (!same()) return; if (Object.keys(T.seen).length) hzCloseAsk(mic); else if (hzResumeGet()) later(); else hifzToggle(); });
    if (!r) return end();
    hzChoice("أتُكمل لاحقًا أم تُنهي الآن؟", "<span>" + r.label + "</span>", "«أكمل لاحقًا» يحفظ موضعك، و«أنهِ الآن» يسجّل نتيجة ما أتممتَه.",
      ["أكمل لاحقًا", later], ["أنهِ الآن", end], function () { if (mic && same() && !recite.on) reciteToggle(); });
  }
  // The mic has just stopped with words heard only as a partial: their final comes about a second later (reciteHear «tail») and only then are they
  // judged and counted. fn runs after it, or after tailMs() when it never comes
  function hzTailThen(fn) {
    if (!recite.on && recite.stopAt && recite.heard > 0 && Date.now() - recite.stopAt < tailMs()) return void setTimeout(function () { hzTailThen(fn); }, 100);
    fn();
  }
  // Ayat said to their last word whose final never came (the app was closed, or it was too late) count as finished. A word not heard right in
  // them is in recite.skp (hzSkips), so hzFlush still marks them
  function hzCountSaid(T) {
    var D = recite.disp || {}, V = recite.V = Object.assign({}, recite.V), x;
    for (x in D) if (D[x] === 1) V[x] = 1;
    var by = reciteTally(V);
    Object.keys(by).forEach(function (k) {
      if (T.seen[k]) return;
      var n = by[k].filter(function (w) { return w[1] === 0; }).length;
      T.seen[k] = 1; if (n) { T.miss[k] = 1; (T.bw = T.bw || {})[k] = n; }
    });
  }
  // The ayat of the running place (T.s:T.a to T.end) not finished yet. A review lets the reader jump, so some can be left when its last ayah is read
  function hzUnread(T) {
    var o = [], hi = gIdx.apply(null, T.end.split(":").map(Number)), k;
    for (var g = gIdx(T.s, T.a); g <= hi; g++) { k = gAy(g).join(":"); if (!T.seen[k]) o.push(k); }
    return o;
  }
  // the place is over with its last ayah; once the reader chose «أكمل الباقي» (T.all), when nothing of it is left
  function hzTestOver(T) { return !!(T.end && T.seen[T.end] && !(T.all && hzUnread(T).length)); }
  function hzTestNext(now) { var T = hifz.test; if (T.pc && T.pc.length) hifzNextPlace(); else hifzTestDone(now); }
  // The last ayah of a review is read and others before it are not: ask before the result is recorded. True = asked. Nothing is recorded until the
  // reader ends it; Back or a tap outside = «أكمل الباقي». Not for a programme piece (T.hz): its station decides
  function hzLeftAsk() {
    var T = hifz.test, mic = recite.on;
    if (!T.end || !T.rw || T.hz || T.all || !hzUnread(T).length) return false;
    T.all = T.res = 1; T.fin = 0;   // T.res: ayat finished before stay open on every page
    if (mic) reciteToggle();
    var same = function () { return hifz.on && hifz.test === T && !T.fin; };
    hzTailThen(function () {
      if (!same()) return;
      hzResumeM();
      var L = hzUnread(T), n = L.length, q = n && L[0].split(":"), more = !!(T.pc && T.pc.length); if (!n) return hifzBar();
      var go = function () { if (same()) { hzAutoMic = mic; hzGoUnread(T); } };
      var end = function () { if (!same()) return; T.fin = 1; hzAutoMic = mic && more; hzTestNext(true); };
      hzChoice(hzEn() ? n + (n === 1 ? " ayah is" : " ayat are") + " still unread" : n === 1 ? "بقيت آية لم تقرأها" : n === 2 ? "بقيت آيتان لم تقرأهما" : "بقيت " + arCount(n, ["", "", "آيات", "آية"]) + " لم تقرأها",
        "<span>" + hzResumeLabel(+q[0], +q[1]) + "</span>", more ? "«أكمل الباقي» يفتح أول آية تركتَها، و«الموضع التالي» ينتقل إلى ما بعدها." : "«أكمل الباقي» يفتح أول آية تركتَها، و«أنهِ الآن» يُظهر نتيجتك.",
        ["أكمل الباقي", go], [more ? "الموضع التالي" : "أنهِ الآن", end], go);
      document.querySelector(".hz-choice .hz-chx").remove();
    });
    return true;
  }
  // opens the first ayah left, and the matcher goes on from it
  function hzGoUnread(T) {
    var k = hzUnread(T)[0]; if (!k) return hifzBar();
    recite.ptr = T.at = k + ":0"; recite.k = null; recite.pos = 0;
    var h = hzAtHash(T.at); if (location.hash === h) route(); else location.hash = h;
  }
  // after «أكمل الباقي»: this page has nothing left, so the next ayah left opens (a page turn, if there is one, comes first)
  function hzHopLeft() {
    var T = hifz.test; if (!T || !T.all || T.fin) return;
    clearTimeout(hzHopT); hzHopT = setTimeout(function () {
      if (recite.on && hifz.on && hifz.test === T && !T.fin && !hifz.items.some(function (k) { return !hifz.shown[k]; })) hzGoUnread(T);
    }, 900);
  }
  var hzHopT = 0;
  // «استئناف»: at once, or with a question when the test was left for days
  function hzResumeAsk() {
    var r = hzResumeGet(); if (!r) return; if (hzResumeAge(r) < HZ_ASK_DAYS) return hzResumeGo();
    hzChoice("أتُكمل هذا الاختبار؟", hzPlaceAgo(r), "إن بدأتَه من جديد سُجِّلت الآيات التي أتممتَها منه.",
      ["أكمل", hzResumeGo], ["بداية جديدة", function () { hzSettle(); hzRestart(r); }]);
  }
  // the unfinished test ends here: its finished ayat are recorded once, on the day they were recited, and nothing is left to resume
  function hzSettle() {
    var r = hzResumeGet(), d0 = hzAsOf; if (!r) return;
    hzResumeClear(); hzAsOf = r.d || null;
    try { (r.kind === "w" ? hzSettleW : hzSettleM)(r.state); } finally { hzAsOf = d0; }
  }
  // an ayah heard again since (or a unit reviewed since) keeps its newer result
  function hzNewer(k) {
    var p = k.split(":"), h = load("hifzAyat", {})[k], e = load("hzSched", {})[hzUnitOf(+p[0], +p[1])], d = parseDay(todayStr());
    return !!((h && h.d && parseDay(h.d) > d) || (e && (e.r || e.m) && parseDay(e.r || e.m) > d));
  }
  // the mushaf test: the same as ✕ in the middle of it (hzFlush + hzSaveTest), without its screens
  function hzSettleM(m) {
    var t = { s: m.s, a: m.a, end: m.end, seen: m.seen || {}, miss: m.miss || {}, fg: m.fg || {}, bw: m.bw || {} }, T0 = hifz.test;
    hifz.test = t; hzUnpackV(m.v); recite.disp = null; hzCountSaid(t); hzFlush(t);
    Object.keys(t.seen).forEach(function (k) { if (hzNewer(k)) { delete t.seen[k]; delete t.miss[k]; } });
    if (Object.keys(t.seen).length) hzSaveTest(t);
    hifz.test = T0; hzUnpackV({});
  }
  // the word test: the parts before are recorded already (hzRecord at the end of each); here the finished ayat of the cut part, from its letters
  // (htPack): an ayah counts when none of its hidden words is left, or when the reader opened a word of it
  function hzSettleW(st) {
    if (!st.w || !st.w.v) return;
    var q = st.w.k.split(",").map(Number), s = q[0], i = 0, mk = {}, bad = {}, tw = {}, h = 0, x = 0, hi = 0;
    for (var a = q[1]; a <= q[2]; a++) {
      var n = Q.t[s - 1][a - 1].split(" ").filter(function (w) { return /[ء-يٱ]/.test(w); }).length, k = s + ":" + a;
      var v = st.w.v.slice(i, i + n).replace(/[vo]/g, ""), said = v.replace(/\./g, "").length, miss = v.replace(/[^0t]/g, "").length; i += n;
      if (!said || (said < v.length && v.indexOf("t") < 0) || hzNewer(k)) continue;
      mk[k] = !miss; bad[k] = miss; tw[k] = said; h += said; x += miss; hi = a;
    }
    if (!h) return;
    var ht = st.ht || {}, ss = ht.ss && ht.ss.s === s && ht.ss.to === q[1] - 1 ? ht.ss : { a1: q[1], h: 0, m: 0 }, sps = {}, sp = sps[s] = Math.round((ss.h + h - ss.m - x) * 100 / (ss.h + h));
    asrStat("ok", h - x); asrStat("bad", x);
    hzRecord(mk, Math.round((h - x) * 100 / h), { bad: bad, tw: tw, rev: ht.end != null, rvw: !!st.hzFrom, sp: sps, parts: ht.pa || {}, last: true });
    var res = load("hifzScores", {}); res[s] = { d: todayStr(), score: sp }; save("hifzScores", res); syncAlarms();
    lastTestSave({ k: "w", r: [s + ":" + ss.a1, s + ":" + hi], sc: sp, wh: ss.h + h, wm: ss.m + x });
  }
  // the same test from its first word: the whole plan of places (pl), or the range the reader chose
  function hzRestart(r) {
    var m = r.state, ht = m.ht || {}, from = !!m.hzFrom;
    if (r.kind === "m") return hzTestBegin(m.pl || [[gIdx(m.s, m.a), m.end ? gIdx.apply(null, m.end.split(":").map(Number)) : gIdx(m.s, Q.s[m.s - 1][3])]].concat(m.pc || []), "m", m.rw, from, 0, m.wd);
    if (ht.pl) return hzTestBegin(ht.pl, "w", 0, from, ht.n);
    hzFrom = from; save("hifzTest", { lv: ht.lv, s: ht.s, from: ht.ss && ht.ss.s === ht.s ? ht.ss.a1 : ht.from, to2: ht.to2 });
    if (location.hash === "#/hifztest/" + ht.s) route(); else location.hash = "#/hifztest/" + ht.s;
  }
  // 5.57 A7-a: every word's state goes into the resume point, so a cut session (call, app killed) keeps its words and mistakes and none is
  // counted twice. One letter per word of an ayah: 1 right, 0 wrong, 2 not sure, s skipped, r revealed by «ذكِّرني» / a tap, . nothing yet
  // The judged words (recite.V) change only when a piece is committed, always as a new object: their letters are built once per piece
  var hzPackC = { V: null, o: null };
  function hzPackV() {
    var V = recite.V || {}, D = recite.disp || {}, o, x;
    var put = function (o, x, c) {
      var i = x.lastIndexOf(":"), k = x.slice(0, i), n = +x.slice(i + 1), t = o[k] || ""; while (t.length < n) t += ".";
      o[k] = t.slice(0, n) + c + t.slice(n + 1);
    };
    if (hzPackC.V !== V) { o = {}; for (x in V) put(o, x, V[x]); hzPackC = { V: V, o: o }; }
    o = Object.assign({}, hzPackC.o);
    for (x in hifz.wsh) if (!(x in V)) put(o, x, "r");
    for (x in recite.skp) if (!(x in V)) put(o, x, "s");
    // the piece still being heard: only its right words, as on the screen
    for (x in D) if (D[x] === 1 && V[x] !== 1) put(o, x, 1);
    return o;
  }
  function hzUnpackV(o) {
    recite.V = {}; recite.skp = {}; hifz.wsh = {};
    Object.keys(o || {}).forEach(function (k) { o[k].split("").forEach(function (c, i) {
      var x = k + ":" + i; if (c === "r") hifz.wsh[x] = 1; else if (c === "s") recite.skp[x] = 1; else if (c !== ".") recite.V[x] = +c;
    }); });
    reciteTally(recite.V);
  }
  // the mushaf test: the first ayah not yet revealed, the range's end / places, and the seen / missed ayat so far (for the score)
  function hzResumeM() {
    var T = hifz.test; if (!hifz.on || !T || T.hz || T.fin) return;
    var v = hzPackV(); if (!Object.keys(T.seen).length && !Object.keys(v).length) return;
    var i = gIdx(T.s, T.a), lim = T.end ? gIdx.apply(null, T.end.split(":").map(Number)) : 6235;
    while (i <= lim && T.seen[gAy(i).join(":")]) i++;
    if (i > lim) return;
    var x = gAy(i), at = T.at = hzResumeAt(T, v, x, lim), q = at.split(":");
    if (T.back) recite.ptr = at;
    hzResumeSet({ kind: "m", d: T.back && T.d, label: hzResumeLabel(+q[0], +q[1]), hash: hzAtHash(at),
      state: { s: x[0], a: x[1], at: at, pl: T.pl, end: T.end, pc: T.pc, pn: T.pn, pt: T.pt, rv: T.rv, rw: T.rw, wd: T.wd, all: T.all, seen: T.seen, miss: T.miss, fg: T.fg, rm: T.rm, bw: T.bw, v: v, hzFrom: hzFrom } });
  }
  // 5.57 A7-b: the word to go on from ("s:a:w"). In a strict test: the first word not said yet of its first unfinished ayah x. In a review the
  // reader may jump, so it is the word after the last one heard (recite.k / pos; T.at when the mic was reopened since, which clears them)
  function hzResumeAt(T, v, x, lim) {
    var lo = gIdx(T.s, T.a), st = x[0] + ":" + x[1] + ":0", said = function (k, i) { return ((v[k] || "")[i] || ".") !== "."; };
    if (hzFreeJump()) {
      var inR = function (k) { var p = k.split(":"), g = gIdx(+p[0], +p[1]); return g >= lo && g <= lim; };
      if (recite.k && recite.pos && inR(recite.k) && said(recite.k, recite.pos - 1)) st = recite.k + ":" + recite.pos;
      else if (T.at && inR(T.at.slice(0, T.at.lastIndexOf(":")))) st = T.at;
    }
    var q = st.split(":"), g = gIdx(+q[0], +q[1]), i = +q[2], k;
    for (; g <= lim; g++, i = 0) { k = gAy(g).join(":"); if (T.seen[k]) continue; for (var n = rWords(k).length; i < n; i++) if (!said(k, i)) return k + ":" + i; }
    // nothing left after the last word: what was jumped over
    k = x.join(":"); for (i = 0; said(k, i);) i++; return k + ":" + Math.min(i, rWords(k).length - 1);
  }
  // the screen of the word at ("s:a:w") in the edition and view of now
  function hzAtHash(at) { var q = at.split(":"); return mode === "pages" ? "#/p/" + hzWordPage(q[0] + ":" + q[1], +q[2]) : "#/s/" + q[0] + "/" + q[1]; }
  // the page word i of ayah k is printed on (an ayah can run onto the next page)
  function hzWordPage(k, i) {
    var sa = k.split(":"), rs = (Q.r && Q.r[sa[0] - 1] && Q.r[sa[0] - 1][sa[1] - 1]) || [];
    for (var j = 0; j < rs.length; j++) if (lastWordOnPages(k, [rs[j][0]]) >= i) return rs[j][0];
    return pageOf(+sa[0], +sa[1]);
  }
  // back from a cut session and nothing heard yet (T.back is dropped at the first word placed, or at the next place)
  function hzBackOn() { return !!(hifz.on && hifz.test && hifz.test.back); }
  // the last words said before the cut (about one line), oldest first: shown faded, so the reader finds the place at a glance
  var HZ_PREV_WORDS = 8;
  function hzPrevWords() {
    if (!hzBackOn()) return [];
    var q = hifz.test.at.split(":"), g = gIdx(+q[0], +q[1]), i = +q[2] - 1, out = [], V = recite.V || {}, T = hifz.test;
    while (out.length < HZ_PREV_WORDS) {
      if (i < 0) { if (--g < 0) break; i = rWords(gAy(g).join(":")).length - 1; }
      var k = gAy(g).join(":"), x = k + ":" + i; if (!T.seen[k] && !(x in V) && !hifz.wsh[x] && !(recite.skp || {})[x]) break;
      out.unshift(x); i--;
    }
    return out;
  }
  // the place to go on from is brought into view (the vertical view, or a page taller than the screen)
  function hzBackView() {
    if (!hzBackOn()) return;
    var e = [].slice.call(view.querySelectorAll(".hz-prevw, .hz-said, .hz-prevay")).pop() || view.querySelector(".hifz-mask, .ayah.hid"); if (!e) return;
    var r = e.getBoundingClientRect(), top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8;
    if (r.top < top || r.bottom > innerHeight * 0.7) window.scrollBy({ top: r.top - Math.max(top, innerHeight * 0.3), behavior: "auto" });
  }
  function hzResumeGo() {
    var r = hzResumeGet(); if (!r) return;
    hzFrom = !!r.state.hzFrom;
    if (hifz.on) { hifz.on = false; hifz.test = null; reciteStop(); hifzBar(); }
    if (r.kind === "w") { save("hifzTest", r.state.ht); htWords = r.state.w || null; hzNoBtn = true; }
    else {
      var m = r.state;
      hifz.on = true; hifz.shown = {}; hifz.wsh = {}; recite.skp = {}; recite.skC = {}; recite.alerted = {}; hifz.test = { s: m.s, a: m.a, seen: m.seen || {}, miss: m.miss || {}, fg: m.fg || {}, rm: m.rm || {}, bw: m.bw || {}, end: m.end, pc: m.pc || [], pn: m.pn, pt: m.pt, rv: m.rv, rw: m.rw, wd: m.wd, all: m.all };
      recite.ok = recite.words = 0; recite.wrong = []; recite.k = null; recite.base = null; recite.V = {}; recite.held = {}; recite.pend = null; recite.disp = null; recite.ptr = null;
      hzUnpackV(m.v);
      hzCountSaid(hifz.test);
      hifz.test.pl = m.pl; hifz.test.d = r.d;   // until a word is said the session keeps the day it was cut on
      hifz.test.at = recite.ptr = m.at || m.s + ":" + m.a + ":0"; hifz.test.res = hifz.test.back = 1;   // 5.57 A7-b: the matcher goes on from the next word
      r.hash = hzAtHash(hifz.test.at);   // not the saved page: the edition or the view may have changed since
      hzFsPend = true;
    }
    if (location.hash === r.hash) route(); else location.hash = r.hash;
  }
  function hifzBar() {
    var bar = document.getElementById("hifzBar");
    // a test with a range (المراجعة › اختبرني, 5.13 P2.6) ends by itself once its last ayah is recited or opened
    if (hifz.test && !hifz.test.fin && hzTestOver(hifz.test)) { hifz.test.fin = 1; setTimeout(function () { if (hifz.test && hifz.test.fin && !hzLeftAsk()) hzTestNext(); }, hifz.test.pc && hifz.test.pc.length ? 300 : 900); }
    // while reciting, the words are painted first and saved right after (5.57 A7-a: the save must not delay a verdict)
    if (recite.on) { clearTimeout(hzResT); hzResT = setTimeout(hzResumeM, 0); } else hzResumeM();
    document.body.classList.toggle("has-hifz", hifz.on);
    if (!hifz.on || !document.body.classList.contains("vread")) vHide(0);
    if (!hifz.on) { if (bar) bar.remove(); document.body.style.removeProperty("--hzbar"); return; }
    if (!bar) {
      bar = document.createElement("div"); bar.id = "hifzBar"; bar.className = "hifz-bar"; document.body.appendChild(bar);
      bar.onclick = function (e) {
        var b = e.target.closest("button"), c = b && b.dataset.c; if (!c) return;
        var k;
        if (c === "mic") return reciteToggle();
        if (c === "nx" && hifz.test && hifz.test.hz) return hzPgRemind();   // C12b: «ذكِّرني» of a programme piece also counts through its station
        if (c === "nx" && hifz.test && hifz.box) {
          // Sprint 2 #42: «فكّرني» reveals ONE word (the next hidden one) and counts its ayah as forgotten
          var nw = hzNextWord(); if (nw) return hzForget(nw[0], nw[1]);
          if (hzPlaceOver() || hifz.test.fin) return;   // the test is over and its result opens in a moment: a further press must not turn the page
          if (hifz.next) { hifz.next(); return; } toast("كُشفت كل الآيات"); }
        else if (c === "nx") { k = hifz.items.filter(function (x) { return !hifz.shown[x]; })[0]; if (k) { hifz.shown[k] = true; if (hifz.test) { hifz.test.seen[k] = 1; hifz.test.miss[k] = 1; (hifz.test.fg = hifz.test.fg || {})[k] = rWords(k).length; hzRemAdd(hifz.test, k); } } else if (hifz.next) { hifz.next(); return; } else toast("كُشفت كل الآيات"); }
        else if (c === "pv") { var sh = hifz.items.filter(function (x) { return hifz.shown[x]; }); if (sh.length) hifz.shown[sh[sh.length - 1]] = false; }
        else if (c === "all") hifz.items.forEach(function (x) { hifz.shown[x] = true; });
        else if (c === "none") hifz.shown = {};
        else if (c === "x") return hifz.test ? hzCloseAsk() : hifzToggle();
        else if (c === "flip") { var fo = !load("hifzFlip", true); save("hifzFlip", fo); toast(fo ? "ستُقلب الصفحة تلقائيًا في آخرها" : "لن تُقلب الصفحة: ينتهي الاختبار في آخر الصفحة"); }
        hifz.paint(); hifzBar();
        if (c === "nx" && k) hifzRevealed(k);
      };
    }
    var n = hifz.items.filter(function (x) { return hifz.shown[x]; }).length, fl = load("hifzFlip", true);
    hifzFollow();
    var T = hifz.test, tm = T ? Object.keys(T.miss).filter(function (x) { return T.seen[x]; }).length : 0, ts = T ? Object.keys(T.seen).length : 0;   // Sprint 2 #42: an ayah with a word revealed counts as forgotten once it is all shown
    bar.innerHTML = (T ? '<div class="hz-info"><b>' + (recite.on ? "جارٍ الاستماع…" : "اختبار الحفظ") + '</b><span class="hz-cnt">' + (recite.words ? '<i class="hz-bad">✗ ' + ar(recite.wrong.length) + "</i> · ✓ " + ar(recite.words - recite.wrong.length) : "تذكّرت " + ar(ts - tm) + " · نسيت " + ar(tm)) + "</span></div>" :
      '<div class="hz-info"><b>وضع الحفظ</b><span>' + ar(n) + " من " + ar(hifz.items.length) + " آية ظاهرة</span></div>") +
      '<div class="hz-btns"><button data-c="nx" class="hz-main">' + ic("eye") + (T ? (T.hz ? hzPgRemLbl() : "ذكِّرني") : "اكشف التالية") + "</button>" + (T ? '<button data-c="mic"' + (recite.on ? ' class="rec"' : "") + ' aria-label="سمّع بصوتك">' + ic("mic") + "</button>" : "") + (T ? "" : '<button data-c="pv" aria-label="أخفِ آخر آية">' + ic("eyeoff") + "</button>") +
      (T ? "" : '<button data-c="all">الكل</button><button data-c="none">إخفاء</button>') + (hifz.pages ? '<button data-c="flip" class="hz-flip' + (fl || (T && T.rv) ? " on" : "") + '" aria-pressed="' + !!(fl || (T && T.rv)) + '"' + (T && T.rv ? " disabled" : "") + ' aria-label="قلب الصفحة تلقائي">' + ic("book") + "<small>قلب تلقائي</small></button>" : "") + (T && T.hz ? "" : '<button data-c="x" aria-label="إنهاء وضع الحفظ">' + ic("x") + "</button>") + "</div>";   // C12b: no ✕ in a programme piece (the top bar has «رجوع» and «انتهيت»)
    if (hzGlowOn) { var gb = bar.querySelector(".hz-main"); if (gb) gb.classList.add("hz-glow"); }   // 5.54 A5: innerHTML was rebuilt
    document.body.style.setProperty("--hzbar", bar.offsetHeight + "px");   // 5.27 #2: the page keeps this much room under it
  }
  window.QA_hifzBar = hifzBar; window.QA_hifz = hifz; window.QA_nextWord = hzNextWord; window.QA_hifzTest = function () { return hifz.test; };

  // ---------- التسميع بالصوت ----------
  // In the hifz test, the reader recites from memory and the phone's speech recogniser (ReciteBridge) hears it. Each heard
  // word is matched to the next hidden ayah's words; an ayah shows once its last word is reached, wrong or skipped words are
  // kept for the summary, and the page turns by itself after its last ayah (hifzRevealed). q.reciteLog keeps every session.
  var recite = { on: false, k: null, pos: 0, ok: 0, words: 0, base: null, wrong: [], V: {}, disp: null, ptr: null, skp: {} }; window.__rec = recite;   // Sprint 2 #29: skp = skipped words ("s:a:w" -> 1)
  function rSkel(w) { return norm(w).replace(/[اءؤئوي]/g, ""); }
  // 5.55 أ1-هـ: prefix swap (يعلمون / تعلمون, نعلم / أعلم). rSkel throws away ا ي, so a word whose first letter is one of ي ت ن ا
  // is a skeleton the other prefix matches. rSkelP = rSkel + (only for those words) the norm word between two private chars,
  // so rSim can still see the first letter. Used ONLY for words that go into rLocal (heard and expected); quranFlat / quranLocate
  // index plain skeletons, and a tagged-vs-plain pair simply skips the rule. rSim strips the tag again.
  var R_PS = "يتنا", R_PM = /\uE000[^\uE001]*\uE001/g;
  // 5.56: a ص printed with the small seen above it (2:245 وَيَبْصُۜطُ, 7:69, 52:37) is read with س (Hafs), which R_PAIRS took for a swap: such a
  // word ends in \uE002 and rSim also takes it with س. 88:22 بِمُصَيْطِرٍ has no such mark and stays ص only.
  var R_SAD = /\u0635[\u064B-\u0652\u06E1]*\u06DC/;
  function rSkelP(w) { var n = norm(w), s = n.replace(/[اءؤئوي]/g, ""); return (n && (!s || R_PS.indexOf(n.charAt(0)) >= 0) ? s + "\uE000" + n + "\uE001" : s) + (R_SAD.test(w) ? "\uE002" : ""); }
  // the norm word inside the tag, null for a plain word and for two heard words joined (rLocal's «j»: the string is not one word)
  function rPN(x) {
    // a heard «و» / «أو» joined to its neighbour adds no letters: it must not hide the neighbour's own tag (else a prefix swap passes as right)
    if (x.charAt(0) === "\uE000" || x.indexOf("\uE001\uE000") >= 0) x = x.replace(/(^|\uE001)\uE000[^\uE001]*\uE001/g, "$1") || x;
    var i = x.indexOf("\uE000"); if (i < 0 || x.charAt(x.length - 1) !== "\uE001" || x.indexOf("\uE000", i + 1) >= 0) return null;
    var n = x.slice(i + 1, -1); return x.slice(0, i) === n.replace(/[اءؤئوي]/g, "") ? n : null;
  }
  // Sprint 5b B: a one-letter swap between these letter pairs (ض/د ص/س ح/ه ق/ك ذ/ز ث/س ظ/ض ط/ت) in a word of 3+ letters is a
  // recitation mistake, not a model slip, so it is NOT the same word (plain rSame >= 0.6 let it through; bench
  // plans/sprint5b-B-swap-bench.md: 6% -> 99% of such swaps caught, 0 of 11,779 right words changed). rSim: 1 same, 0 not,
  // 2 = similar enough but only through a pair swap (rLocal marks those words so ctcJudge never rescues them).
  var R_PAIRS = {}; "ضد صس حه قك ذز ثس ظض طت".split(" ").forEach(function (p) { R_PAIRS[p] = R_PAIRS[p[1] + p[0]] = 1; });
  function rSim0(a, b) {
    if (!a || !b) return 0; if (a === b) return 1;
    var m = a.length, n = b.length, d = [], f = [], i, j;
    // most pairs are far apart: the distance is never less than the difference of the lengths, nor than the letters of one word that the
    // other does not have, so those stop here (5.57: same answers, less time)
    var x = 0, y = 0; for (i = 0; i < m; i++) if (b.indexOf(a[i]) < 0) x++; for (j = 0; j < n; j++) if (a.indexOf(b[j]) < 0) y++;
    if (1 - Math.max(x, y, Math.abs(m - n)) / Math.max(m, n) < 0.6) return 0;
    for (j = 0; j <= n; j++) { d[j] = j; f[j] = false; }
    for (i = 1; i <= m; i++) {
      var pd = d[0], pf = f[0]; d[0] = i; f[0] = false;
      for (j = 1; j <= n; j++) {
        var td = d[j], tf = f[j], ne = a[i - 1] !== b[j - 1], best = pd + (ne ? 1 : 0), bf = pf || (ne && R_PAIRS[a[i - 1] + b[j - 1]] === 1), u = td + 1, l = d[j - 1] + 1;
        if (u < best) { best = u; bf = tf; } else if (u === best) bf = bf || tf;       // f: some best alignment has a pair swap
        if (l < best) { best = l; bf = f[j - 1]; } else if (l === best) bf = bf || f[j - 1];
        d[j] = best; f[j] = bf; pd = td; pf = tf;
      }
    }
    return 1 - d[n] / Math.max(m, n) < 0.6 ? 0 : f[n] ? 2 : 1;
  }
  // 5.55 أ1-هـ: rSim0, then: both words start with a letter of ي ت ن ا, the first letters differ and the rest of the words
  // is the same (skeleton equal) = another word (يعلمون / تعلمون): 3 = «not sure» (yellow, rLocal gives verdict 2), never right
  // and never rescued by CTC. Not when one word is the other without its first letter (the ASR writes «أيها» for «يايها»).
  // bench: plans/diag/a1e/report.md (variant P-e: catch 5.7 -> 94.7 %, false red unchanged)
  // 5.57: every partial compares the same heard words with the same page again, and that was most of the verdict's time. The answer
  // depends on the two words alone, so it is kept (rSimC[heard][expected]) and worked out once; emptied when it grows large.
  var rSimC = Object.create(null), rSimN = 0;
  function rSim(a, b) {
    var c = rSimC[a]; if (c && c[b] !== undefined) return c[b];
    if (++rSimN > 40000) { rSimC = Object.create(null); rSimN = 1; c = null; }
    if (!c) c = rSimC[a] = Object.create(null);
    return (c[b] = rSimOf(a, b));
  }
  function rSimOf(a, b) {
    var a0 = a, b0 = b, sad = b.charAt(b.length - 1) === "\uE002"; if (sad) b0 = b = b.slice(0, -1);
    if (a.indexOf("\uE000") >= 0) a = a.replace(R_PM, ""); if (b.indexOf("\uE000") >= 0) b = b.replace(R_PM, "");
    if (sad && a === b.replace("ص", "س")) return 1;
    var r = rSim0(a, b); if (r !== 1 && (a || b)) return r;      // the tags are read only when they can change the answer (most pairs stop here)
    var na = rPN(a0), nb = rPN(b0);
    if (!a && !b) return na !== null && na === nb ? 1 : 0;      // 5.56: «أو», «أي»…: all their letters are dropped by rSkel, so only the whole word can match
    if (na === null || nb === null || na.charAt(0) === nb.charAt(0)) return r;
    if (na === nb.slice(1) || nb === na.slice(1)) return r;
    var ra = rSkel(na.slice(1)), rb = rSkel(nb.slice(1));
    return ra && ra === rb ? 3 : r;
  }
  function rSame(a, b) { return rSim(a, b) === 1; }
  // Heard words (rSkel) against expected words (rSkel), aligned in one go: an extra heard word (misheard, a model
  // slip at a pause) costs INS and is skipped instead of pushing the expected place on; the word just matched said
  // again costs REP; two heard words read as one expected word cost 0.5; a skipped or wrong expected word costs 1.
  // Expected words past the last aligned one are not judged yet (null); heard words left after that point cost TAIL
  // (more than a wrong word), so a wrong word near the end is flagged and not left waiting.
  // Returns { v: [1 right | 0 wrong | null], j: heard words used, hj: heard words used up to each expected word }.
  // Tuned with tools/asr/eval/bench.py (recite_dp); tools/asr/eval/parity.js checks both give the same verdicts.
  function rAlign(H, E) {
    var INS = 1.0, REP = 0.2, TAIL = 1.1, n = E.length, m = H.length, i, j, D = [], N = [], B = [];
    for (i = 0; i <= n; i++) { D.push(new Array(m + 1).fill(1e9)); N.push(new Array(m + 1).fill(1e9)); B.push(new Array(m + 1)); }
    D[0][0] = N[0][0] = 0; for (j = 1; j <= m; j++) D[0][j] = j * INS;
    for (i = 1; i <= n; i++) for (j = 0; j <= m; j++) {
      var best = D[i - 1][j] + 1, b = "d";
      if (j >= 1) { var ok = rSame(H[j - 1], E[i - 1]), c = D[i - 1][j - 1] + (ok ? 0 : 1); if (c <= best) { best = c; b = ok ? "m" : "s"; } }
      if (j >= 2 && D[i - 1][j - 2] + 0.5 < best && rSame(H[j - 2] + H[j - 1], E[i - 1])) { best = D[i - 1][j - 2] + 0.5; b = "j"; }   // two heard words as one
      N[i][j] = best; B[i][j] = b; D[i][j] = j >= 1 ? Math.min(best, D[i][j - 1] + (rSame(H[j - 1], E[i - 1]) ? REP : INS)) : best;
    }
    var bi = 0, bj = 0, bc = 1e18;
    for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) { var cc = N[i][j] + (m - j) * TAIL; if (cc < bc || (cc === bc && i > bi)) { bc = cc; bi = i; bj = j; } }
    var v = new Array(n).fill(null), hj = new Array(n).fill(null), used = bj; i = bi; j = bj;
    while (i > 0) {
      b = B[i][j]; hj[i - 1] = j;
      if (b === "d") { v[i - 1] = 0; i--; } else if (b === "j") { v[i - 1] = 1; i--; j -= 2; } else { v[i - 1] = b === "m" ? 1 : 0; i--; j--; }
      while (i > 0 && j > 0 && N[i][j] > D[i][j]) j--;          // walk back over skipped heard words
    }
    return { v: v, j: used, hj: hj };
  }
  // One piece of speech (heard words H, rSkel) placed anywhere in a longer text E (rSkel words: the whole test or page).
  // Going on from where the last piece ended (p0) is free; starting elsewhere costs JUMP (+ a little per word away), so
  // the reader may start from the middle or go back and repeat, and the words are followed there. Heard words before
  // the first matched one (a slip at the start, «أعوذ بالله») cost INS0. Inside, the costs are rAlign's.
  // Returns { v: {index: 1 right | 0 wrong}, a: first judged index, b: index after the last judged one } or null.
  function rLocal(H, E, p0) {
    var INS = 1.0, INS0 = 1.0, REP = 0.2, TAIL = 1.1, JUMP = 2.0, n = E.length, m = H.length, i, j, D = [], N = [], B = [], W = [], S = [], MD = [], MN = [];
    if (!m || !n) return null;
    // starting up to 2 words back is free too: after a pause the reader often says the last words again, and a word
    // a slip at the end of the last piece was taken for gets judged again
    var st = function (i) { return i <= p0 && i >= p0 - 2 ? 0 : JUMP + 0.01 * Math.min(100, Math.abs(i - p0)); };
    for (i = 0; i <= n; i++) {
      D.push(new Array(m + 1)); N.push(new Array(m + 1).fill(1e9)); B.push(new Array(m + 1)); W.push(new Array(m + 1)); MD.push(new Array(m + 1)); MN.push(new Array(m + 1));
      if (i) { S.push(new Array(m)); for (j = 0; j < m; j++) S[i - 1][j] = rSame(H[j], E[i - 1]); }
    }
    for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) {
      if (i) {
        var best = D[i - 1][j] + 1, b = "d";
        if (j >= 1) { var ok = S[i - 1][j - 1], c = D[i - 1][j - 1] + (ok ? 0 : 1); if (c <= best) { best = c; b = ok ? "m" : "s"; } }
        // two heard words as one expected word, only when neither is that word by itself («الذين»+«آمنوا» is not «الذين»)
        if (j >= 2 && D[i - 1][j - 2] + 0.5 < best && !S[i - 1][j - 2] && !S[i - 1][j - 1] && rSame(H[j - 2] + H[j - 1], E[i - 1])) { best = D[i - 1][j - 2] + 0.5; b = "j"; }
        N[i][j] = best; B[i][j] = b; MN[i][j] = b === "m" || b === "j" || (b === "d" ? MD[i - 1][j] : MD[i - 1][j - 1]);
      }
      var d = N[i][j], w = "n", s0 = st(i) + j * INS0;
      if (j >= 1 && i >= 1) { var c2 = D[i][j - 1] + (S[i - 1][j - 1] ? REP : INS); if (c2 < d) { d = c2; w = "i"; } }
      if (s0 <= d) { d = s0; w = "s"; }
      D[i][j] = d; W[i][j] = w; MD[i][j] = w === "n" ? MN[i][j] : w === "i" ? MD[i][j - 1] : false;      // path has a right word
    }
    var bi = 0, bj = 0, bc = m * TAIL;
    for (i = 1; i <= n; i++) for (j = 1; j <= m; j++) { if (!MN[i][j]) continue; var cc = N[i][j] + (m - j) * TAIL; if (cc < bc || (cc === bc && i > bi)) { bc = cc; bi = i; bj = j; } }
    if (!bi) return null;
    var v = {}, sw = {}, ps = {}, a = bi; i = bi; j = bj;
    // walk back from the end: N steps judge words, D steps over extra heard words, until the start cell
    while (true) {
      b = B[i][j];
      if (b === "d") { v[i - 1] = 0; i--; } else if (b === "j") { v[i - 1] = 1; i--; j -= 2; } else {
        v[i - 1] = b === "m" ? 1 : 0;
        if (b === "s") { var sm = rSim(H[j - 1], E[i - 1]); if (sm === 2) sw[i - 1] = 1; else if (sm === 3) { v[i - 1] = 2; ps[i - 1] = 1; } }      // red only because of a pair swap / 5.55 أ1-هـ: a prefix swap is «not sure» (2), not red
        i--; j--;
      }
      a = i;
      while (W[i][j] === "i") j--;
      if (W[i][j] === "s") break;
    }
    // a piece with no right word at all (a model slip, a cough, «نهاية» at a pause) judges nothing
    if (!Object.keys(v).some(function (x) { return v[x] === 1; })) return null;
    return { v: v, a: a, b: bi, sw: sw, ps: ps };
  }
  // 5.54 A5+A13: «لا كشف ولا انتقال قبل أول كلمة مخفية». A piece placed by rLocal whose first judged word (r.a) lies after the
  // first word still hidden (fh) is a jump ahead: it is dropped (null = judges, reveals and moves nothing, as rLocal's own
  // null). Not in review (free = true), where the reader may jump. rLocal itself stays unchanged: reading mode and the
  // placement sweep still jump.
  function rNoAhead(r, fh, free) { return r && !free && fh >= 0 && r.a > fh ? null : r; }
  // index (in keys) of the first word still hidden among the own page's words (i < nOwn), -1 if none
  function hzFirstHidden(keys, nOwn) {
    var V = recite.V || {};
    for (var i = 0; i < nOwn; i++) { var q = keys[i].lastIndexOf(":"); if (hzHidden(keys[i].slice(0, q), +keys[i].slice(q + 1), V)) return i; }
    return -1;
  }
  // the test is a review (mushaf test from the review page / majlis review): the reader may jump
  function hzFreeJump() { return !!(hifz.test && (hifz.test.rw || (hifz.test.hz && hifz.test.hz.k === "rev"))); }
  // 5.54 A5: «ذكِّرني» breathes (class hz-glow) after ~3 s of silence at a hidden word while the mic listens in a strict mode.
  // hzGlowArm restarts the count (mic start, any heard text, a press of the button); hzGlowStop ends it (mic stop). The state is
  // checked when the timer fires; hifzBar() re-applies hzGlowOn after each repaint of its buttons.
  var hzGlowT = 0, hzGlowOn = false;
  function hzGlowBtns() { return document.querySelectorAll("#hifzBar .hz-main, #tqRemind"); }
  function hzGlowStop() { clearTimeout(hzGlowT); hzGlowT = 0; hzGlowOn = false; [].forEach.call(hzGlowBtns(), function (b) { b.classList.remove("hz-glow"); }); }
  function hzGlowArm() {
    hzGlowStop();
    hzGlowT = setTimeout(function () {
      hzGlowT = 0;
      var strictBar = recite.on && hifz.on && hifz.test && !hzFreeJump(), strictHtv = htv.on && !htv.free && htv.btn && document.body.contains(htv.btn);
      if (!(strictBar && hzNextWord()) && !(strictHtv && htvFirstHidden() >= 0)) return;
      hzGlowOn = true; [].forEach.call(hzGlowBtns(), function (b) { b.classList.add("hz-glow"); });
    }, 3000);
  }
  // 5.54 A1-a: how many LEADING heard words (rSkel) are an isti'adha and/or a basmala, to drop before rLocal (else they get
  // aligned to the ayah's first words and one lucky match reddens the rest). Words in order, at most 1 misheard; a partial
  // holding only part of it drops all it has (judges nothing). Not dropped when E near p0 starts with the same two words
  // (1:1, 27:30 «بسم الله الرحمن الرحيم»), nor for a basmala anywhere in E in full. «فاستعذ بالله» (16:98) never matches «أعوذ».
  function rDropOpening(h, E, p0) {
    var P = ["أعوذ بالله من الشيطان الرجيم", "بسم الله الرحمن الرحيم"].map(function (s) { return s.split(" ").map(rSkel); }), at = 0;
    P.forEach(function (ph, pi) {
      var k = 0, bad = 0, m = 0; if (at >= h.length) return;
      for (; k < ph.length && at + k < h.length; k++) if (rSim(h[at + k], ph[k]) === 0 && ++bad > 1) return;
      if (k < 2 || rSim(h[at], ph[0]) !== 1 || rSim(h[at + 1], ph[1]) !== 1) return;
      for (var p = pi ? 0 : Math.max(0, p0 - 2); p <= (pi ? E.length - ph.length : p0 + 2); p++) {
        for (m = 0; m < (pi ? ph.length : 2) && rSame(E[p + m], ph[m]); m++);
        if (m === (pi ? ph.length : 2) || (pi && p >= p0 - 2 && p <= p0 + 2 && m >= 2)) return;
      }
      at += k;
    });
    return at;
  }
  // P1b: a final piece from the NVIDIA model is also checked on the model's own output (CTC forced alignment, NvBridge.ctc
  // on the piece's log-probs): the words of the stretch rLocal placed it on are read in the simple spelling the model
  // learnt, and a word rLocal judged wrong (a garbled or cut word in the greedy text) turns right when the model's output
  // does read it there. Bench tools/asr/eval/p1b_port_eval.py: word verdicts 94.7% -> 96.9%. Any problem -> rLocal's verdicts.
  var CTCU = {}, ctcOk = null;
  // An ayah's Uthmani words (rWords) -> per word [simple-spelling letters, group]: words of one group share one simple
  // word (or a word splits in two). Port of p1b_verify.py units().
  function ctcUnits(k) {
    if (CTCU[k]) return CTCU[k];
    var sa = k.split(":"), U = rWords(k).map(rSkel), S = Q.q[sa[0] - 1][sa[1] - 1].split(" ").filter(function (w) { return norm(w); }), Sk = S.map(rSkel);
    var n = U.length, m = S.length, D = [], B = [], x, y, mv = [[1, 1], [1, 2], [1, 3], [2, 1], [3, 1]];
    var lev = function (a, b) { var d = [], i, j; for (j = 0; j <= b.length; j++) d[j] = j; for (i = 1; i <= a.length; i++) { var p = d[0]; d[0] = i; for (j = 1; j <= b.length; j++) { var t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } } return d[b.length]; };
    for (x = 0; x <= n; x++) { D.push(new Array(m + 1).fill(1e9)); B.push(new Array(m + 1).fill(null)); } D[0][0] = 0;
    for (x = 0; x <= n; x++) for (y = 0; y <= m; y++) {
      if (D[x][y] >= 1e9) continue;
      mv.forEach(function (q) {
        if (x + q[0] > n || y + q[1] > m) return;
        var a = U.slice(x, x + q[0]).join(""), b = Sk.slice(y, y + q[1]).join(""), c = D[x][y] + lev(a, b) / Math.max(1, a.length, b.length) + 0.3 * (q[0] + q[1] - 2);
        if (c < D[x + q[0]][y + q[1]]) { D[x + q[0]][y + q[1]] = c; B[x + q[0]][y + q[1]] = q; }
      });
    }
    var out = new Array(n).fill(null); x = n; y = m;
    if (!B[n][m]) return (CTCU[k] = rWords(k).map(function (w, i) { return [norm(w).replace(/ /g, ""), i]; }));
    while (x > 0) {
      var q = B[x][y], t = norm(S.slice(y - q[1], y).join(" ")).replace(/ /g, "");
      for (var i = x - q[0]; i < x; i++) out[i] = [t, x - q[0]];
      x -= q[0]; y -= q[1];
    }
    return (CTCU[k] = out);
  }
  function ctcReady() {
    if (ctcOk !== null) return ctcOk;
    try {
      var v = JSON.parse(NvBridge.vocab());
      if (!v.length) return false;                                  // the model is not loaded yet: ask again later
      ctcOk = !!NvBridge.ctcSetup(JSON.stringify(v.map(function (t) { return norm(t.replace(/▁/g, " ")).replace(/ /g, ""); })));
    } catch (e) { ctcOk = false; }
    return ctcOk;
  }
  // r = rLocal's result on a final piece; key(i) = "s:a:w" (w = place in rWords) of expected word i. Turns r.v's wrong
  // words right where CTC reads them. Returns the number of words turned.
  var CTC_UNSURE = 1.0;
  // 5.53 A3-b: nOwn (optional) = number of the page's own keys. A FINAL piece whose last placed word is followed by the LAST word of
  // an ayah of the page (the ASR often drops a piece's tail word, so rLocal's span stops before it) judges that one word too:
  // CTC read it (margin < 0) -> right, nearly (margin < CTC_UNSURE) -> unsure, otherwise it stays unjudged as before.
  // soft (5.56, owner's decision): in «المراجعة» (its own page, and the majlis review) a pair-swap red that CTC reads right shows «not sure» (yellow, not counted wrong) (the model writes أحسرتم for a right أُحۡصِرۡتُمۡ); in every other
  // recitation (hifz tests, talqin, the majlis) the swap rule stays strict. Yellow, not right: CTC
  // also reads 13-19 % of real swaps right (plans/diag/falsered/README.md). Review = the same sessions where the reader may jump (hzFreeJump / htv.free).
  // 5.58: then the red words at the START of the piece are also asked in the piece before it (ctcBack).
  function ctcJudge(r, key, nOwn, soft) {
    var n = ctcOwn(r, key, nOwn, soft) + ctcBack(r, key);
    if (r) ctcPrev = { k: key(r.b - 1), n: window.nvSeq };
    return n;
  }
  // 5.58: a word read across a pause or a forced cut can sit at the end of the piece before while the page places it at the start of this one, where it
  // is not heard: red for a word that was read. Its margin in the piece before decides: < 0 read there -> right, < CTC_BACK -> «not sure», else red as it was.
  // ctcPrev = the last word judged (k "s:a:w", in piece n), null at the start of a mic session. Asked only when the red words come straight after that word
  // in the mushaf (at most 2 lost between them): an ayah read again (talqin) must not be answered from its earlier reading. Never for a pair swap, nor a word
  // equal to the one before it (دكا دكا: the first would answer for the second).
  // Bench plans/diag/boundary558 (16,745 right words): false reds 93 -> 72; words left out and shown right 58 -> 58; lowest margin of a real error 4.7.
  var CTC_BACK = 3.0, ctcPrev = null;
  // up to n words before word k in the mushaf, nearest first
  function wordsBefore(k, n) {
    var p = k.split(":").map(Number), out = [];
    while (out.length < n) {
      if (p[2] > 0) p[2]--;
      else { if (p[1] > 1) p[1]--; else if (p[0] > 1) { p[0]--; p[1] = Q.s[p[0] - 1][3]; } else break; p[2] = rWords(p[0] + ":" + p[1]).length - 1; }
      out.push(p.join(":"));
    }
    return out;
  }
  function ctcUnitOf(k) { var p = k.split(":"), u = ctcUnits(p[0] + ":" + p[1])[+p[2]]; return u && { t: u[0], id: p[0] + ":" + p[1] + "/" + u[1] }; }
  function ctcBack(r, key) {
    if (!r || !ctcPrev || !(window.nvSeq > ctcPrev.n) || (Mic.cur || Mic.last) !== "nv" || !window.NvBridge || !NvBridge.ctcM || !ctcReady()) return 0;
    var red = [], i, far = 0;
    for (i = r.a; i < r.b && !r.v[i]; i++) if (r.v[i] === 0) red.push(i);
    if (i === r.b) return 0;                                                       // nothing right after them: the place itself is not sure
    while (red.length && wordsBefore(key(red[0]), 3).indexOf(ctcPrev.k) < 0) red.shift();
    if (!red.length) return 0;
    var ks = wordsBefore(key(red[0]), 6).reverse(), us = [], at = {}, last = null, same = {}, turned = 0, uns = 0, res;
    for (i = red[0]; i <= red[red.length - 1]; i++) ks.push(key(i));
    for (i = 0; i < ks.length; i++) {      // the words of one group (ctcUnits) are one unit
      var u = ctcUnitOf(ks[i]); if (!u) return 0;
      if (!last || u.id !== last.id) { same[ks[i]] = !!last && u.t === last.t; us.push(u.t); } else same[ks[i]] = true;
      at[ks[i]] = us.length - 1; last = u;
    }
    red = red.filter(function (x) { return !same[key(x)] && !(r.sw && r.sw[x]); });
    if (!red.length) return 0;
    try { res = JSON.parse(NvBridge.ctcM(window.nvSeq - 1, JSON.stringify(us)) || "null"); } catch (e) { res = null; }
    if (!res || res.length !== us.length) return 0;
    red.forEach(function (x) {
      var m = res[at[key(x)]];
      if (m < 0) { r.v[x] = 1; turned++; } else if (m < CTC_BACK) { r.v[x] = 2; uns++; }
    });
    if (turned) asrStat("ctc", turned);
    if (uns) asrStat("unsure", uns);
    return turned;
  }
  function ctcOwn(r, key, nOwn, soft) {
    if (!r || (Mic.cur || Mic.last) !== "nv" || !window.NvBridge || !NvBridge.ctc || window.nvSeq == null || !ctcReady()) return 0;
    var tr = null;    // the trailing candidate: key + unit
    if (nOwn != null && r.b < nOwn && r.v[r.b] == null) { var tp = key(r.b).split(":"), tk = tp[0] + ":" + tp[1]; if (+tp[2] === rWords(tk).length - 1) tr = [tp, tk]; }
    if (!tr && !Object.keys(r.v).some(function (i) { return r.v[i] === 0; })) return 0;
    var us = [], own = {}, prev = null, i, turned = 0, hasTr = false;
    for (i = r.a; i < r.b + (tr ? 1 : 0); i++) {
      var p = i < r.b ? key(i).split(":") : tr[0], k = p[0] + ":" + p[1], u = ctcUnits(k)[+p[2]], id = k + "/" + (u ? u[1] : "x" + i);
      if (!u) { if (i === r.b) break; return 0; }
      if (i === r.b) hasTr = true;
      if (id === prev) { own[i] = us.length - 1; continue; }
      us.push(u[0]); own[i] = us.length - 1; prev = id;
    }
    if (!hasTr && !Object.keys(r.v).some(function (i) { return r.v[i] === 0; })) return 0;
    // S6 (5.16d): ctcM gives a skipped word's margin (best path - best path that reads it); a small one = the model
    // nearly read it, so the word shows «مش متأكد» (2, yellow) instead of red and is not counted wrong. Calibrated on the
    // L2 bench (s6_calib.py): m < 1 turns 10% of false reds, 1.9% of caught wrong words become yellow (not green).
    var M = !!NvBridge.ctcM, res, uns = 0;
    try { res = JSON.parse((M ? NvBridge.ctcM : NvBridge.ctc).call(NvBridge, window.nvSeq, JSON.stringify(us)) || "null"); } catch (e) { res = null; }
    if (!res || res.length !== us.length) return 0;
    for (i = r.a; i < r.b; i++) if (r.v[i] === 0 && (soft || !(r.sw && r.sw[i]))) {      // a pair-swap red (rSim 2) is a mistake: no rescue, no «unsure» (but in a review: soft) (5.55 أ1-هـ: a prefix swap is already v 2 here, so this loop never sees it)
      var x = res[own[i]];
      if (r.sw && r.sw[i]) { if (M ? x < 0 : x === 1) { r.v[i] = 2; uns++; } }
      else if (M ? x < 0 : x === 1) { r.v[i] = 1; turned++; }
      else if (M && x < CTC_UNSURE) { r.v[i] = 2; uns++; }
    }
    if (hasTr) {      // 5.53 A3-b: the trailing ayah-final word; only a verdict of right / unsure is written, and recite.ptr moves past it (r.b + 1)
      var xt = res[own[r.b]], vt = (M ? xt < 0 : xt === 1) ? 1 : (M && xt < CTC_UNSURE) ? 2 : 0;
      if (vt) { r.v[r.b] = vt; r.b++; if (vt === 1) turned++; else uns++; }
    }
    if (turned) asrStat("ctc", turned);
    if (uns) asrStat("unsure", uns);
    return turned;
  }
  function rWords(k) { var sa = k.split(":"); return Q.t[sa[0] - 1][sa[1] - 1].split(" ").filter(function (w) { return norm(w).replace(/\s/g, ""); }); }
  // The whole Quran as one list of words (rSkel), built once: QF.k skeletons, QF.s/a/w the word's surah, ayah and
  // place in the ayah, QF.by skeleton -> its positions.
  var QF = null;
  function quranFlat() {
    if (QF) return QF;
    QF = { k: [], s: [], a: [], w: [], by: {} };
    for (var s = 1; s <= 114; s++) for (var a = 1; a <= Q.s[s - 1][3]; a++) rWords(s + ":" + a).forEach(function (w, i) {
      var k = rSkel(w), p = QF.k.length; QF.k.push(k); QF.s.push(s); QF.a.push(a); QF.w.push(i);
      if (k) (QF.by[k] = QF.by[k] || []).push(p);
    });
    return QF;
  }
  // Where in the whole Quran the heard words (rSkel) are being read, from any surah and any ayah. Every heard word
  // votes for the places it occurs at (exact skeleton), the places with most votes in a row are checked with rLocal
  // (misheard, extra and missing words allowed), and the one with clearly most right words wins. The same words in
  // two places (a repeated phrase) go to the one nearest page `near`. Returns { p: flat index after the last word
  // read, right: words right } or null while it is not clear yet.
  function quranLocate(H, near) {
    var F = quranFlat(), votes = {}, m = H.length;
    if (m < 3) return null;
    H.forEach(function (h, k) {
      var ps = h && h.length >= 2 && F.by[h]; if (!ps || ps.length > 2500) return;
      for (var i = 0; i < ps.length; i++) { var d = ps[i] - k; votes[d] = (votes[d] || 0) + 1; }
    });
    // a start counts the votes a few words either side (words missed or added shift it)
    var sc = {}; Object.keys(votes).forEach(function (d) { d = +d; for (var e = -2; e <= 2; e++) sc[d + e] = (sc[d + e] || 0) + votes[d]; });
    var cand = Object.keys(sc).map(Number).filter(function (d) { return sc[d] >= 2; }).sort(function (x, y) { return sc[y] - sc[x]; }), picked = [];
    for (var c = 0; c < cand.length && picked.length < 12; c++) if (!picked.some(function (q) { return Math.abs(q - cand[c]) < 6; })) picked.push(cand[c]);
    var res = picked.map(function (d) {
      var from = Math.max(0, d - 3), E = F.k.slice(from, Math.min(F.k.length, d + m + 6)), r = rLocal(H, E, d - from);
      if (!r) return null;
      var right = 0, wrong = 0, f = 1e9; Object.keys(r.v).forEach(function (i) { if (r.v[i]) { right++; f = Math.min(f, +i); } else wrong++; });
      return { p: from + r.b, a0: from + r.a, f: from + f, right: right, sc: right - 0.5 * wrong, txt: F.k.slice(from + r.a, from + r.b).join(" ") };
    }).filter(Boolean).sort(function (x, y) { return y.sc - x.sc; });
    if (!res.length || res[0].right < 3 || res[0].right < 0.5 * m) return null;
    var best = res[0], rival = res.filter(function (x) { return x.txt !== best.txt; })[0];
    if (rival && best.sc - rival.sc < 2) return null;                        // not clear yet: wait for more words
    if (near) {                                                               // the same words elsewhere: the nearest
      var same = res.filter(function (x) { return x.txt === best.txt && x.sc === best.sc; });
      same.sort(function (x, y) { return Math.abs(pageOf(F.s[x.a0], F.a[x.a0]) - near) - Math.abs(pageOf(F.s[y.a0], F.a[y.a0]) - near); });
      best = same[0];
    }
    return best;
  }
  // The next hidden ayah from where the test started (ayat of an earlier surah on the same page are left alone).
  function rNext() {
    var t = hifz.test, st = t ? t.s * 1000 + (t.a || 1) : 0, hid = hifz.items.filter(function (x) { return !hifz.shown[x]; });
    return hid.filter(function (x) { var sa = x.split(":"); return sa[0] * 1000 + +sa[1] >= st; })[0] || hid[0] || null;
  }
  // Each utterance is placed anywhere in the words of the page's ayat (rLocal): on from where the last one ended, or
  // where the reader started, went back or repeated. recite.V keeps every judged word ("s:a:w" -> 1 right, 0 wrong); an
  // ayah shows once its last word is judged, and its wrong words are marked red. While an utterance is still being
  // heard only right words count, so nothing turns red (or shows) ahead of the reader.
  // 5.33: a mushaf test marks / counts only its own ayat (the place's first..last ayah, or ayat of an earlier place already seen). The matcher aligns the
  // heard words against ALL ayat of the page (+ the next page's first ayah), so a reading that went on past the unit's end, or an alignment that landed on the
  // context ayat before its start, used to mark those ayat (and add them to seen / the score / the unit tallies of hzRecord).
  function hzInTest(k) {
    var T = hifz.test; if (!T || T.seen[k]) return true;
    var p = k.split(":"), g = gIdx(+p[0], +p[1]);
    return g >= gIdx(T.s, T.a || 1) && (!T.end || g <= gIdx.apply(null, T.end.split(":").map(Number)));
  }
  // 5.56: a page (or place) that ends while a piece is still being heard is committed from the PARTIAL text, which the CTC check never saw, so
  // right words turned red. The turn still happens at once, but those reds are only pending:
  // shown «not sure», and judged again when the final of the same piece arrives. No final in time (mic stopped): they stay red, as before.
  // recite.pend = { ks, E, p0, n: what that piece was matched against; s: its words that belonged to an earlier page; h: the red words; t: when }
  var REC_PEND_MS = 20000;   // a piece is at most 12 s + its decoding
  function recPendAdd(r, keys, E, p0, nOwn, skip) {
    var h = Object.keys(r.v).filter(function (i) { return r.v[i] === 0 && +i < nOwn; }).map(function (i) { return keys[i]; });
    recite.pend = h.length ? { ks: keys, E: E, p0: p0, n: nOwn, s: skip, h: h, t: Date.now() } : null;
  }
  function recPendLive() { return recite.pend && Date.now() - recite.pend.t < REC_PEND_MS ? recite.pend : null; }
  // what the screen shows: a pending red as «not sure». Not for a programme piece: its station counts straight from recite.disp.
  function recPendView(d) {
    var P = recPendLive(); if (!P || (hifz.test && hifz.test.hz)) return d;
    var o = Object.assign({}, d); P.h.forEach(function (x) { if (o[x] === 0) o[x] = 2; }); return o;
  }
  function recPendSettle(hw) {
    var P = recPendLive(); recite.pend = null; recite.pendT = null; if (!P) return;
    var hs = hw.slice(P.s).map(rSkelP), r = rLocal(hs.slice(rDropOpening(hs, P.E, P.p0)), P.E, P.p0); if (!r) return;
    ctcJudge(r, function (i) { return P.ks[i]; }, P.n, hzFreeJump());
    P.h.forEach(function (x) {
      var v = r.v[P.ks.indexOf(x)]; if (recite.V[x] !== 0 || (v !== 1 && v !== 2)) return;
      recite.V[x] = v; (recite.pendT = recite.pendT || {})[x.split(":").slice(0, 2).join(":")] = 1;
    });
  }
  // the word counts of the session (recite.words / ok / wrong) from the judged words V, for the ayat that are done and in the test.
  // Returns those ayat: { "s:a": [[word, verdict], ...] }
  function reciteTally(V) {
    var by = {}, out = {}; recite.ok = recite.words = 0; recite.wrong = [];
    Object.keys(V).forEach(function (x) { var sa = x.split(":"), k = sa[0] + ":" + sa[1]; (by[k] = by[k] || []).push([+sa[2], V[x]]); });
    Object.keys(by).forEach(function (k) {
      var ws = rWords(k); if (!((k + ":" + (ws.length - 1)) in V) || !hzInTest(k)) return;
      var bad = by[k].filter(function (x) { return x[1] === 0; }); out[k] = by[k];
      recite.words += by[k].length; recite.ok += by[k].length - bad.length;
      bad.sort(function (x, y) { return x[0] - y[0]; }).forEach(function (x) { recite.wrong.push([k, ws[x[0]]]); });
    });
    return out;
  }
  function reciteHear(text, fin) {
    // NvAsr flushes the piece open when the mic stopped as one last final (just after state:stopped): judge it once
    var tail = fin && !recite.on && recite.stopAt && Date.now() - recite.stopAt < tailMs(); if (tail) recite.stopAt = 0;
    if ((!recite.on && !tail) || !hifz.on) return;
    if (text && text.trim()) hzGlowArm();   // 5.54 A5: speech restarts the 3 s count
    if (!recite.base) recite.base = { shown: JSON.stringify(hifz.shown) };
    var shownBefore = JSON.parse(recite.base.shown), keys = [], E = [];
    hifz.items.forEach(function (x) { hifz.shown[x] = !!shownBefore[x]; });
    hifz.items.forEach(function (k) { rWords(k).forEach(function (w, i) { keys.push(k + ":" + i); E.push(rSkelP(w)); }); });
    // 5.11 G7: the matcher also sees the next page's first ayah, so words read there count at once (and show after the
    // turn), and reading that went on past a misheard last word still turns the page
    var nOwn = keys.length, look = hifz.look = hifzLook();
    if (look) rWords(look).forEach(function (w, i) { keys.push(look + ":" + i); E.push(rSkelP(w)); });
    var p0 = keys.indexOf(recite.ptr); if (p0 < 0) { var nk = rNext(); p0 = nk ? keys.indexOf(nk + ":0") : 0; }
    var hw = norm(text).split(" ").filter(Boolean); recite.heard = hw.length;
    if (fin && recite.pend) recPendSettle(hw);
    var skip0 = recite.skip || 0;
    if (recite.skip) { hw = hw.slice(recite.skip); if (fin) recite.skip = recite.heard = 0; } else if (fin) recite.heard = 0;
    var hs = hw.map(rSkelP), hr = hs.slice(rDropOpening(hs, E, p0)), r = hr.length ? rNoAhead(rLocal(hr, E, p0), hifz.test ? hzFirstHidden(keys, nOwn) : -1, hzFreeJump()) : null, disp = {}, revealed = [];   // 5.54 A1-a, A5+A13
    if (fin) ctcJudge(r, function (i) { return keys[i]; }, nOwn, hzFreeJump());   // 5.54 A3-b: also judge the piece's trailing ayah-final word (own page only)
    Object.keys(recite.V).forEach(function (x) { disp[x] = recite.V[x]; });
    // 5.53 A3-a: a word already shown green stays green: a partial's greens (not its last word, which may be cut mid-word)
    // are held until the piece is committed, and committed greens (recite.V) are kept too; a later re-judge or the final
    // ASR text may not turn them red/unsure (new reds on words never green are untouched)
    function keepGreen(d) {
      var h = recite.held || {};
      Object.keys(h).forEach(function (x) { if (d[x] !== 1) d[x] = 1; });
      Object.keys(recite.V).forEach(function (x) { if (recite.V[x] === 1 && d[x] !== 1) d[x] = 1; });
    }
    if (r && !fin) { recite.held = recite.held || {}; Object.keys(r.v).forEach(function (i) { if (r.v[i] === 1 && +i !== r.b - 1) recite.held[keys[i]] = 1; }); }
    if (r) Object.keys(r.v).forEach(function (i) { if (fin || r.v[i] === 1) disp[keys[i]] = r.v[i]; });
    keepGreen(disp);
    hifz.items.forEach(function (k) { if (!hifz.shown[k] && (k + ":" + (rWords(k).length - 1)) in disp) { hifz.shown[k] = true; revealed.push(k); } });
    if (r && hzBackOn()) hifz.test.back = 0;
    if (r) { var last = keys[r.b - 1].split(":"); recite.k = last[0] + ":" + last[1]; recite.pos = +last[2] + 1; }
    var skFresh = (recite.disp = recPendView(disp), hzSkips(disp, keys, fin)), errFired = false;
    if (fin) reciteCommit(disp, r, keys);
    if (fin && skFresh >= 5 && hifz.on && !errFired) skipAlert();   // Android vibrate() replaces a running pattern: not both in one step
    function reciteCommit(disp, r, keys) {
      keepGreen(disp); recite.V = disp; recite.held = {}; recite.base = null;
      // a judged word is not a skipped one: a partial lists its reds as skipped (hzSkips), and hzFlush would count such a word twice
      Object.keys(disp).forEach(function (x) { if (recite.skp) delete recite.skp[x]; });
      if (r) recite.ptr = r.b < keys.length ? keys[r.b] : null;
      // the score: every judged word of the ayat that are done
      var by = reciteTally(disp);
      // only the ayat this piece judged are (re)marked and alerted: re-marking every ayah of the session on each piece
      // read and wrote the whole q.hifzAyat again and again, slower the longer the session (5.11 G7)
      var touched = null, marks = {}, wrongN = {};
      if (load("errAlert", true) && hzErrRun(recPendView(disp), keys)) { errFired = true; errAlert(); }   // 5.36 #28
      if (r) { touched = {}; Object.keys(r.v).forEach(function (i) { var pk = keys[i].split(":"); touched[pk[0] + ":" + pk[1]] = 1; }); }
      if (touched && recite.pendT) Object.assign(touched, recite.pendT); recite.pendT = null;
      Object.keys(by).forEach(function (k) {
        var ws = rWords(k), bad = by[k].filter(function (x) { return x[1] === 0; });
        if (touched && !touched[k]) return;
        var fg = !!(hifz.test && hifz.test.fg && hifz.test.fg[k]);   // Sprint 2 #42: a word revealed by «فكّرني» / a tap keeps its ayah forgotten
        if (hifz.test) {
          var bw = hifz.test.bw = hifz.test.bw || {};
          hifz.test.seen[k] = 1;
          if (bad.length || fg) { hifz.test.miss[k] = 1; bw[k] = bad.length; } else { delete hifz.test.miss[k]; delete bw[k]; }
        }
        marks[k] = !bad.length && !fg;
        if (!marks[k]) wrongN[k] = Math.min(ws.length, bad.length + (fg ? +hifz.test.fg[k] : 0));
      });
      if (!(hifz.test && hifz.test.hz)) hifzMarks(marks, wrongN);   // C12b: a programme piece on the page writes only through its station
    }
    // the end of the page heard while the piece is still going on: what was heard so far counts as final (the rest of
    // the piece is for the next page) and the page turns now, not after the piece ends + 700 ms (5.11 G7)
    var pe = hifzPageEnd(disp, keys, nOwn);
    if (!fin && pe && r) {
      // the page's own words get their verdicts; words already in the next page only when right (a partial's last word
      // can be cut in the middle, and the rest of this piece is skipped there)
      Object.keys(r.v).forEach(function (i) { if (+i < nOwn || r.v[i] === 1) disp[keys[i]] = r.v[i]; });
      keepGreen(disp);
      recPendAdd(r, keys, E, p0, nOwn, skip0);
      fin = true; recite.disp = recPendView(disp); reciteCommit(disp, r, keys); recite.skip = recite.heard; recite.cmt = true;
      hifz.items.forEach(function (k) { if (!hifz.shown[k] && (k + ":" + (rWords(k).length - 1)) in disp) { hifz.shown[k] = true; revealed.push(k); } });
    }
    // 5.16 U4: the last word of a place heard right while the piece goes on: the place is done now (no wait for the
    // pause + final), the rest of this piece is skipped in the next place
    var T4 = hifz.test;
    if (!fin && r && T4 && T4.end && !T4.fin && T4.pc && T4.pc.length && disp[T4.end + ":" + (rWords(T4.end).length - 1)] === 1) {
      Object.keys(r.v).forEach(function (i) { disp[keys[i]] = r.v[i]; });
      keepGreen(disp);
      recPendAdd(r, keys, E, p0, keys.length, skip0);
      fin = true; recite.disp = recPendView(disp); reciteCommit(disp, r, keys); recite.skip = recite.heard; recite.cmt = true;
      hifz.items.forEach(function (k) { if (!hifz.shown[k] && (k + ":" + (rWords(k).length - 1)) in disp) { hifz.shown[k] = true; revealed.push(k); } });
    }
    hifz.paint(); hifzBar(); reciteCap();
    if (fin) revealed.forEach(hifzRevealed);
    if (fin && r) hzHopLeft();
    if (pe && recite.on) hifzPageGo();      // no page turn after the mic stopped
  }
  // The words of the ayah being recited, only as far as they were heard (red = wrong), under the corner mic.
  function reciteCap() {
    var b = document.getElementById("rdMic"); if (b) b.classList.toggle("on", recite.on || rd.on);
    var c = document.querySelector(".rd-cap"); if (c && !rd.on) c.remove();
    if (!recite.on || !b || rd.on) return;
    var k = recite.k, h = '<div class="rd-cap"><small>' + (k ? "سورة " + Q.s[k.split(":")[0] - 1][0] + " · الآية " + ar(+k.split(":")[1]) : recite.live ? "أسمعك… سمّع من حفظك" : "جارٍ فتح الميكروفون…") + "</small>";
    if (k) h += "<div>" + rWords(k).slice(0, recite.pos).map(function (w, i) { var x = (recite.disp || {})[k + ":" + i]; return x === 0 ? '<span class="rc-bad">' + w + "</span>" : x === 2 ? '<span class="rc-uns">' + w + "</span>" : w; }).join(" ") + "</div>";
    b.insertAdjacentHTML("afterend", h + "</div>");
    capFollow(true); capKeep();
  }
  // Sprint 2 #38: the screen rect of the line(s) being recited (the last word recited and the next one: their line rects from the
  // measured word boxes, else the ayah's rects on the mounted pages). Null when nothing is placed on screen yet.
  function reciteLineRect() {
    var k = recite.k; if (!k || !hifz.on || !hifz.box) return null;
    var sa = k.split(":"), s = +sa[0], a = +sa[1];
    // 5.29: after «الموضع اللي بعده» recite.k is still the last ayah of the old place until the first word of the new one is heard:
    // no line to follow then, else every mic result scrolls the vertical view back to the old place
    var T = hifz.test; if (T && T.end) { var te = T.end.split(":"), g = gIdx(s, a); if (g < gIdx(T.s, T.a) || g > gIdx(+te[0], +te[1])) return null; }
    var rs = (Q.r[s - 1] && Q.r[s - 1][a - 1]) || [], n = rWords(k).length, top = 1e9, bot = -1e9;
    var add = function (bx, y0, y1) { var r = bx.getBoundingClientRect(); top = Math.min(top, r.top + r.height * y0 / 1000); bot = Math.max(bot, r.top + r.height * y1 / 1000); };
    [recite.pos - 1, recite.pos].forEach(function (wi) {
      if (wi < 0 || wi >= n) return;
      var got = false;
      rs.forEach(function (b) {
        var bx = hifz.box(b[0]), rows = bx && wbRows(b[0]); if (!rows) return;
        rows.forEach(function (r) {
          if (r[0] !== s || r[1] !== a || r[2] !== wi) return;
          var cy = (r[4] + r[6]) / 2; if (cy < b[2] - 8 || cy > b[4] + 8) return;   // the line rect (of this ayah) the word is on
          add(bx, b[2], b[4]); got = true;
        });
      });
      if (!got) rs.forEach(function (b) { var bx = hifz.box(b[0]); if (bx) add(bx, b[2], b[4]); });   // no word boxes: the whole ayah's rects
    });
    return bot > top ? { top: top, bottom: bot } : null;
  }
  // 5.26 #38 (redesign): the caption stays where it is. In the vertical scroll view the page scrolls along with the reading so the
  // line being read (recite: its line rect; normal mic reading: the boxed word) is always above the caption; smooth, one scroll at a
  // time, and paused ~2 s after the reader's own touch / wheel. In the page-flip view the caption may cover the page's bottom.
  var capUser = 0, capBusy = 0, capTimer = 0, capHold = false, capY0 = 0;
  // 5.53 A9: dragging the page UP (to look back at a missed ayah) holds the auto-scroll until «تابِع» is tapped or the reading
  // reaches the bottom of the screen; capY0 = scrollY where the current drag began (a new gesture = touchstart / mousedown / 400 ms gap)
  ["touchstart", "touchmove", "wheel", "mousedown", "keydown"].forEach(function (ev) { window.addEventListener(ev, function (e) {
    var n = Date.now(); if (e.type === "touchstart" || e.type === "mousedown" || n - capUser > 400) capY0 = window.scrollY; capUser = n; }, { passive: true, capture: true }); });
  window.addEventListener("scroll", function () {
    var n = Date.now(); if (turnMode !== "v" || (!recite.on && !rd.on)) return;
    if (!capHold && n - capUser < 800 && n - capBusy > 600 && capY0 - window.scrollY >= 40) { capHold = true; capHoldBtn(); }
    else if (capHold && n - capUser > 2000) capKeep();   // the reading line was brought into the bottom band by a drag down: release
  }, { passive: true });
  function capHoldOff() { capHold = false; var g = document.getElementById("capGo"); if (g) g.remove(); }
  function capHoldBtn() {   // floating «تابِع» just above the caption (or the mic), centred, never over the caption text
    var g = document.getElementById("capGo");
    if (!g) {
      g = document.createElement("button"); g.id = "capGo"; g.className = "cap-go"; g.setAttribute("aria-label", "تابِع"); g.textContent = "تابِع";
      g.addEventListener("click", function () { capHoldOff(); capUser = 0; capBusy = 0; capKeep(); });
      document.body.appendChild(g);
    }
    g.style.top = Math.max(60, capTop() - 52) + "px";
  }
  function capTop() {   // the screen y where the caption (or, with none, the mic) starts
    var c = document.querySelector(".rd-cap") || document.getElementById("rdMic");
    return c ? c.getBoundingClientRect().top : innerHeight;
  }
  window.reciteLineRect = function () { return curLineRect(); };   // QA
  function curLineRect() {
    if (rd.on) { var w = document.querySelector(".rd-word"); if (!w) return null; var r = w.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
    return recite.on ? reciteLineRect() : null;
  }
  function capKeep() {
    if (turnMode !== "v" || (!recite.on && !rd.on)) { if (capHold) capHoldOff(); return; }
    var lr = curLineRect(); if (!lr) return;
    if (capHold) {   // 5.53 A9: held by the reader's drag up; released when the reading reaches the bottom band of the screen
      if (lr.bottom >= capTop() - 12 && lr.top < innerHeight) capHoldOff(); else { capHoldBtn(); return; }
    }
    var wait = capUser + 2000 - Date.now(), now = Date.now();
    if (wait > 0 || now - capBusy < 450) { clearTimeout(capTimer); capTimer = setTimeout(capKeep, Math.max(wait, capBusy + 450 - now) + 30); return; }
    var bar = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8, lim = capTop() - 12;
    if (lr.bottom <= lim && lr.top >= bar) return;
    // bring the line to ~30% of the free band below the bar, so the next lines need no scroll for a while
    var want = bar + Math.max(0, (lim - bar - (lr.bottom - lr.top)) * 0.3);
    window.scrollBy({ top: lr.top - want, behavior: "smooth" }); capBusy = now;
    clearTimeout(capTimer); capTimer = setTimeout(capKeep, 520);
  }
  function capFollow(toEnd) {   // the caption's text shows at most 2 lines (CSS); the latest words / the word being read stay in them
    var c = document.querySelector(".rd-cap"), d = c && c.querySelector(":scope > div"); if (!d) return;
    var m = d.querySelector("mark"), lh = parseFloat(getComputedStyle(d).lineHeight) || 34;
    if (m && !toEnd) d.scrollTop += m.getBoundingClientRect().top - d.getBoundingClientRect().top - d.clientHeight / 2 + m.offsetHeight / 2;
    else d.scrollTop = d.scrollHeight;
    d.scrollTop = Math.round(d.scrollTop / lh) * lh;
  }
  // The wrong words of a recited ayah ("s:a" -> word numbers), for marking them red.
  function reciteBad(k) {
    var V = recite.disp || recite.V || {}, out = [];
    rWords(k).forEach(function (w, i) { if (V[k + ":" + i] === 0) out.push(i); });
    return out;
  }
  window.onRecite = function (text, kind) {
    if (kind.indexOf("state:") === 0) {
      var st = kind.slice(6);
      if (st === "busy") return;      // 5.58: the caption says it (recite.live): the mic opens at once and the model loads meanwhile
      if (st === "noperm") toast("يلزم إذن الميكروفون للتسميع");
      else if (st === "none") toast("لا تتوفر في الهاتف خدمة التعرّف على الكلام");
      else if (st.indexOf("error") === 0) toast(window.LANG === "en" ? "Recitation stopped (" + st.slice(6) + "), tap the mic again" : "توقّف التسميع (" + st.slice(6) + ")، اضغط على الميكروفون مرة أخرى");
      recite.live = st === "listening"; if (recite.live && Mic.cur === "nv") ctcReady();
      if (st !== "listening") { recite.on = false; recite.base = null; } hifzBar(); reciteCap(); return;
    }
    reciteHear(text, kind === "final");
  };
  function reciteToggle() {
    if (recite.on) { recite.on = false; recite.base = null; recite.stopAt = Date.now(); Mic.stop(); hifzBar(); reciteCap(); return; }
    if (!window.ReciteBridge) return toast("التسميع بالصوت يعمل في تطبيق الهاتف فقط");
    if (!micGate(reciteToggle)) return;
    // a new mic session has no open piece: what the last one left when it ended without its final (words to skip, pending reds) would swallow
    // the first piece of this one
    recite.skip = recite.heard = 0; recite.cmt = false; recite.pend = null;
    recite.on = true; recite.k = null; recite.pos = 0; recite.base = null; hifzPageTop(); Mic.start(); hifzBar(); reciteCap();
    if (hifz.on && /^#\/p\//.test(location.hash) && !document.body.classList.contains("fs")) hifzFsLater(3000);   // Sprint 2 #26: the mic starts, full screen again after 3 s
  }
  function reciteStop() { if (recite.on) { recite.on = false; recite.stopAt = Date.now(); Mic.stop(); reciteCap(); } }

  // ---------- القراءة بالصوت على صفحات المصحف ----------
  // The mic in the corner of the mushaf pages: the reader recites, the ayah is found from the words heard (voiceAyahs) and
  // opened, then followed word by word as the reading goes on: the ayah is lit on the scan, the word being read is shown
  // in a caption and boxed on the scan (its place estimated from the letters of the ayah's line pieces, as the scans have
  // no word boxes), and at the end of the page the page is turned.
  var rdPage = null;
  var rd = { on: false, s: 0, a: 0, w: 0, heard: [], done: 0 };
  // 5.26 #47: «اختبرني» next to the mic while a hifz-map range (#/p/N?r=...) is shown
  function rdTestHtml() { return hmR && !hifz.on && /[?&]r=/.test(location.hash) ? '<button id="rdTest" class="rd-test">' + ic("eyeoff") + "اختبرني</button>" : ""; }
  function rdMicHtml() { return '<button id="rdMic" class="rd-mic' + (rd.on ? " on" : "") + '" aria-label="القراءة بالصوت">' + ic("mic") + "</button>" + (rd.on ? rdCapHtml() : ""); }
  function rdWords(s, a) { return Q.t[s - 1][a - 1].split(" "); }
  function rdCapHtml() {
    if (!rd.s && !rd.live) return '<div class="rd-cap"><small>جارٍ فتح الميكروفون…</small></div>';
    if (!rd.s) return '<div class="rd-cap"><small>أسمعك… ابدأ القراءة من أي آية' + (rd.heard.length ? " · بدوّر على الآية" : "") + "</small>" + (rd.heard.length ? "<div>" + esc(rd.heard.join(" ")) + "</div>" : "") + "</div>";
    return '<div class="rd-cap"><small>سورة ' + Q.s[rd.s - 1][0] + " · الآية " + ar(rd.a) + "</small><div>" + rdWords(rd.s, rd.a).map(function (w, i) {
      return i === rd.w ? "<mark>" + w + "</mark>" : w; }).join(" ") + "</div></div>";
  }
  function rdPaint() {
    var b = document.getElementById("rdMic"); if (b) b.classList.toggle("on", rd.on);
    var c = document.querySelector(".rd-cap"); if (c) c.remove();
    if (rd.on && b) { b.insertAdjacentHTML("afterend", rdCapHtml()); capFollow(false); if (rd.s) ayahBar(null); }
    document.querySelectorAll(".rd-word").forEach(function (x) { x.remove(); });
    if (!rd.on || !rd.s || !rdPage) return;
    wordBoxes(rd.s, rd.a, rdWords(rd.s, rd.a), rd.w, rdPage.box, "rd-word");
    rdFollow();
  }
  // Boxes for word w of an ayah on the scan: the ayah's letters spread over its line pieces (right to left, in reading
  // order), as the scans have no word boxes. box(page) gives the page's element.
  function wordBoxes(s, a, ws, wi, box, cls, dk) {
    var rs = (Q.r[s - 1] && Q.r[s - 1][a - 1]) || [], len = function (w) { return norm(w).length + 1; };
    // 5.19: the measured word boxes when this edition has them (wi counted among the real words, as rWords)
    if (EDS[edition] && EDS[edition].w) {
      var ri = 0, got = false, pgs = [];
      for (var k = 0; k < wi; k++) if (norm(ws[k]).replace(/\s/g, "")) ri++;
      rs.forEach(function (r) { if (pgs.indexOf(r[0]) < 0) pgs.push(r[0]); });
      pgs.forEach(function (p) {
        var rows = wbRows(p); if (!rows) { wbNeed(p, function () {}); return; }
        rows.forEach(function (r) {
          if (r[0] !== s || r[1] !== a || r[2] !== ri) return; var bx = box(p); if (!bx) return; got = true;
          var d = document.createElement("div"); d.className = cls; if (dk) d.dataset.k = dk;
          d.style.cssText = "left:" + r[3] / 10 + "%;top:" + r[4] / 10 + "%;width:" + (r[5] - r[3]) / 10 + "%;height:" + (r[6] - r[4]) / 10 + "%";
          bx.appendChild(d);
        });
      });
      if (got) return;
    }
    var total = ws.reduce(function (t, w) { return t + len(w); }, 0), from = 0;
    for (var i = 0; i < wi; i++) from += len(ws[i]);
    var to = from + len(ws[wi] || ""), span = rs.reduce(function (t, r) { return t + r[3] - r[1]; }, 0), acc = 0;
    rs.forEach(function (r) {
      var w = r[3] - r[1], a0 = acc / span * total, a1 = (acc + w) / span * total; acc += w;
      var x0 = Math.max(from, a0), x1 = Math.min(to, a1); if (x1 <= x0) return;
      var bx = box(r[0]); if (!bx) return;
      var right = r[3] - (x0 - a0) / (a1 - a0) * w, left = r[3] - (x1 - a0) / (a1 - a0) * w;
      var d = document.createElement("div"); d.className = cls; if (dk) d.dataset.k = dk;
      d.style.cssText = "left:" + left / 10 + "%;top:" + r[2] / 10 + "%;width:" + (right - left) / 10 + "%;height:" + (r[4] - r[2]) / 10 + "%";
      bx.appendChild(d);
    });
  }
  function rdSame(x, y) {
    if (x === y) return true;
    if (x.length < 3 || y.length < 3) return false;
    var sx = skel(x), sy = skel(y); if (sx === sy) return true;
    if (Math.abs(x.length - y.length) > 1) return false;
    var d = 0, i = 0, j = 0;
    while (i < x.length && j < y.length) { if (x[i] === y[j]) { i++; j++; continue; } if (++d > 1) return false; if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; } }
    return d + (x.length - i) + (y.length - j) <= 1;
  }
  function rdGo(s, a) {
    var p = pageOf(s, a); rd.s = s; rd.a = a;
    // heard from the home screen while reading in the text view: open the ayah there (following runs on the mushaf only)
    if (!rdPage && mode !== "pages") { location.hash = "#/s/" + s + "/" + a; return; }
    if (rdPage && (rdPage.pages ? rdPage.pages.indexOf(p) >= 0 : rdPage.box(p))) { rdPage.mark(s, a); rdPaint(); return; }
    // the next page: turned with the effect chosen in Settings (curl / slide), like a tap on the next-page button
    if (rdPage && rdPage.pages && rdPage.turn && p === rdPage.pages[rdPage.pages.length - 1] + 1) { rdPage.turn(); return; }
    location.hash = "#/p/" + p + "?a=" + s + ":" + a;
  }
  function rdNext() {
    var s = rd.s, a = rd.a + 1;
    if (a > Q.s[s - 1][3]) { s++; a = 1; }
    if (s > 114) { rdStop(); toast("صدق الله العظيم"); return; }
    rd.w = 0; rdGo(s, a);
  }
  // Words heard since the last call, matched forward in the ayah (a few may be missed or misheard).
  // ---------- E: training clips from the mic reading (src "recite"), under the hifz test's rules (htvDonate) ----------
  // A piece = one NvAsr decoded piece (partials + its final). rd.pc follows it: the first / last word read (surah, ayah, token),
  // the number of words, and `bad` once anything makes the label doubtful. Only a piece that is clean from start to end is donated.
  function rdLetter(t, j) { for (; j < t.length; j++) if (/[ء-يٱ]/.test(t[j])) return j; return -1; }
  // the word read right after p (the next token with letters, in the ayah or at the start of the next one); null past the Quran's end
  function rdSucc(p) {
    var j = rdLetter(rdWords(p.s, p.a), p.j + 1); if (j >= 0) return { s: p.s, a: p.a, j: j };
    var s = p.s, a = p.a + 1; if (a > Q.s[s - 1][3]) { s++; a = 1; } if (s > 114) return null;
    return { s: s, a: a, j: rdLetter(rdWords(s, a), 0) };
  }
  // something other than the reader's voice may be sounding: the reciter or the radio (the clip would hold their audio too)
  function rdLoud() {
    if (player.isPlaying()) return true;
    var rs = radioSt; try { var b = radioBridge(); if (b) rs = JSON.parse(b.radioState()); } catch (e) {}
    return rs.st === "playing" || rs.st === "loading";
  }
  // a re-anchor (first place found, relocated, lost): this piece and the next one are not donated, so the label never starts
  // from a guessed place
  function rdAnchor() { rd.settle = 2; if (rd.pc) rd.pc.bad = true; }
  // word j of ayah (s,a) was heard (hw) as the expected word (ew)
  function rdPcHit(s, a, j, hw, ew) {
    var pc = rd.pc; if (!pc) return;
    // it must be exactly the word after the last one read (or after where the previous piece ended): a skipped word inside
    // the piece or between the pieces, or a jump, would make the label longer than what was said
    var exp = pc.l ? rdSucc(pc.l) : pc.from && rdSucc({ s: pc.from.s, a: pc.from.a, j: pc.from.j - 1 });
    if (!exp || exp.s !== s || exp.a !== a || exp.j !== j) pc.bad = true;
    // «uncertain»: rdSame also accepts a one-letter difference; for training the word must be the same up to the vowels
    if (hw !== ew && skel(hw) !== skel(ew)) pc.bad = true;
    if (pc.f && pc.f.s !== s) pc.bad = true;      // the clip label has one surah only
    pc.l = { s: s, a: a, j: j }; if (!pc.f) pc.f = pc.l; pc.n++;
  }
  function rdHear(text, fin) { rdHear1(text, fin); if (fin) rdDonate(text); }
  function rdDonate(hyp) {
    var pc = rd.pc; rd.pc = null;
    if (rd.settle > 0) { rd.settle--; return; }
    if (!pc || pc.bad || pc.n < 3) return;                               // too short to be a useful clip
    var hn = norm(hyp).split(/\s+/).filter(Boolean).length;
    if (hn < pc.n * 0.65 || hn > pc.n * 1.35) return;                    // the model heard much more / less than the label
    if (rdLoud() || alertN !== pc.al) return;
    reciteDonate({ f: pc.f, l: pc.l, seq: window.nvSeq, hyp: hyp });
  }
  function reciteDonate(p) {
    // same gate as htvDonate, plus the reading consent (donateV 2: the text the reader agreed to names the mic reading)
    if (Mic.cur !== "nv" || load("donate", 0) !== 1 || load("donateV", 0) !== 2 || !window.NvBridge || !NvBridge.donate2 || p.seq == null) return;
    var out = [], s = p.f.s, a = p.f.a;
    for (;;) {   // the words of [first, last] as the mushaf prints them (the hifz test's label source: Q.t tokens with letters)
      var t = rdWords(s, a), j0 = a === p.f.a ? p.f.j : 0, j1 = a === p.l.a ? p.l.j : t.length - 1;
      for (var j = j0; j <= j1; j++) if (/[ء-يٱ]/.test(t[j])) out.push(t[j]);
      if (a === p.l.a) break; a++;
    }
    var meta = { v: 2, text: out.join(" "), s: s, a0: p.f.a, w0: p.f.j, a1: p.l.a, w1: p.l.j,
      kind: "auto", hyp: p.hyp, src: "recite", model: "nv-fc-large-pcd-v1.0", app: window.AppBridge && AppBridge.version ? AppBridge.version() : "" };
    try { NvBridge.donate2(JSON.stringify(meta), p.seq); } catch (e) {}
  }
  function rdHear1(text, fin) {
    var pc = rd.pc || (rd.pc = { n: 0, f: null, l: null, bad: false, al: alertN, from: rd.s ? { s: rd.s, a: rd.a, j: rd.w } : null });
    if (!rd.s || rdLoud() || alertN !== pc.al) pc.bad = true;            // not anchored yet / other sound / an alert beep during the piece
    var ws = norm(text).split(/\s+/).filter(Boolean), fresh = ws.slice(rd.done);
    rd.done = fin ? 0 : ws.length;
    if (!rd.s) {
      rd.heard = rd.heard.concat(fresh).slice(-14);
      rdPaint();                                     // the words heard so far, while the ayah is looked for
      // the place is looked for in the whole Quran from the words heard (quranLocate: any surah, any ayah, misheard
      // words allowed); the open page only settles the same words found in two places
      var m = /^#\/p\/(\d+)/.exec(location.hash), op = m ? +m[1] : 0, got = quranLocate(rd.heard.map(rSkel), op);
      if (!got) return;
      var F = quranFlat(), q = got.p - 1, all, cnt = -1;
      rd.s = F.s[q]; rd.a = F.a[q]; rd.w = 0; all = rdWords(rd.s, rd.a);
      for (var i = 0; i < all.length; i++) if (norm(all[i]).replace(/\s/g, "") && ++cnt === F.w[q]) { rd.w = i + 1; break; }   // after the last word read
      fresh = []; rd.heard = []; rd.miss = 0;
      toast("سورة " + Q.s[rd.s - 1][0] + " · الآية " + ar(rd.a));
      rdGo(rd.s, rd.a); rdHints(); rdAnchor();
    }
    fresh.forEach(function (hw) {
      var aw = rdWords(rd.s, rd.a).map(norm), hit = false;
      for (var j = rd.w; j < Math.min(aw.length, rd.w + 4); j++) if (rdSame(hw, aw[j])) { rdPcHit(rd.s, rd.a, j, hw, aw[j]); rd.w = j + 1; hit = true; break; }
      // the reader may already be in the next ayah (the end of this one was missed)
      if (!hit && rd.w >= aw.length - 3 && rd.a < Q.s[rd.s - 1][3]) {
        var nw = rdWords(rd.s, rd.a + 1).map(norm);
        for (var k = 0; k < Math.min(3, nw.length); k++) if (rdSame(hw, nw[k])) { rdNext(); rdPcHit(rd.s, rd.a, k, hw, nw[k]); rd.w = k + 1; hit = true; break; }
      }
      if (!hit && rd.pc) rd.pc.bad = true;      // a heard word that fits nowhere: the label may not match what was said
      // a short word (في، ما، أن) fits almost anywhere: it does not prove the reader is still here (5.11 G7)
      var strong = hit && hw.length > 2;
      rd.miss = strong ? 0 : hit ? (rd.miss || 0) : (rd.miss || 0) + 1; asrStat(hit ? "rh" : "rm");
      if (strong) rd.lost = []; else (rd.lost = rd.lost || []).push(hw);     // the words since the last one that surely fitted
      if (!hit && rd.miss >= 4 && rd.miss < 8 && rd.lost.length >= 4 && rdRelocate()) return;
      if (rd.w >= aw.length && hit) rdNext();
    });
    if (rd.miss >= 8) { rd.s = 0; rd.heard = []; rd.miss = 0; rdAnchor(); }
    if (rd.s && rd.w >= rdWords(rd.s, rd.a).length) rdNext();
    rdSplitTurn();
    rdPaint();
  }
  // a few words that fit nowhere near: the reader may have jumped (the next page, another ayah). The words heard since the
  // last sure fit are looked for around this page (quranLocate) after 4 misses, before the 8-miss start from scratch (5.11 G7)
  function rdRelocate() {
    var mp = /^#\/p\/(\d+)/.exec(location.hash), g = quranLocate(rd.lost.map(rSkel), mp ? +mp[1] : 0); if (!g) return false;
    var F = quranFlat(), q = g.p - 1, s = F.s[q], a = F.a[q]; if (s === rd.s && a === rd.a) return false;
    rd.s = s; rd.a = a; rd.w = rdTok(s, a, F.w[q] + 1); rd.miss = 0; rd.lost = []; rd.split = null; rdAnchor();
    rdGo(s, a); rdHints(); return true;
  }
  // tokens of the ayah (rdWords) that hold the first n real words (rWords skips tokens with no letters)
  function rdTok(s, a, n) { var t = rdWords(s, a), c = 0; for (var i = 0; i < t.length; i++) { if (norm(t[i]).replace(/\s/g, "")) c++; if (c >= n) return i + 1; } return t.length; }
  // an ayah that runs on to the next page: the page turns when its last word printed here is read (5.11 G7)
  function rdSplitTurn() {
    if (!rd.s || !rdPage || !rdPage.pages || !rdPage.turn) return;
    var k = rd.s + ":" + rd.a, li = lastWordOnPages(k, rdPage.pages), real = rWords(k).length;
    if (li < 0 || li >= real - 1 || rd.split === k + "@" + rdPage.pages[0]) return;
    var t = rdWords(rd.s, rd.a), c = 0; for (var i = 0; i < rd.w && i < t.length; i++) if (norm(t[i]).replace(/\s/g, "")) c++;
    if (c - 1 >= li) { rd.split = k + "@" + rdPage.pages[0]; rdPage.turn(); }
  }
  // the word being read stays in view (portrait and landscape, single page and vertical), between the bar and 70%
  function rdFollow() {
    var w = document.querySelector(".rd-word"); if (!w) return;
    var r = w.getBoundingClientRect(), top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8;
    if (turnMode === "v") { capKeep(); return; }   // 5.26 #38: the vertical view keeps the word above the caption
    if (r.top < top || r.bottom > innerHeight * 0.7) window.scrollBy({ top: r.top - Math.max(top, innerHeight * 0.35), behavior: "smooth" });
  }
  // Of the recogniser's guesses, the one that fits the ayah being read best (or, before it is found, any ayah best).
  function rdPick(alts) {
    if (alts.length < 2) return alts[0];
    var best = alts[0], bs = -1;
    alts.forEach(function (t) {
      var ws = norm(t).split(/\s+/).filter(Boolean), sc = 0;
      if (rd.s) { var aw = rdWords(rd.s, rd.a).concat(rd.a < Q.s[rd.s - 1][3] ? rdWords(rd.s, rd.a + 1) : []).map(norm); ws.forEach(function (w) { if (aw.some(function (x) { return rdSame(w, x); })) sc++; }); }
      else { var n = voiceAyahs(rd.heard.concat(ws).join(" ")); sc = n.length ? n[0][0] : 0; }
      if (sc > bs) { bs = sc; best = t; }
    });
    return best;
  }
  // Once the ayah being read is found, its page's ayahs are given to the recogniser so it expects these words; before
  // that it gets none, so it hears freely and the ayah can be anywhere in the Quran.
  function rdHints() {
    if (!window.ReciteBridge || !ReciteBridge.setHints) return;
    var m = /^#\/p\/(\d+)/.exec(location.hash), p = rd.s ? pageOf(rd.s, rd.a) : 0, out = [];
    if (!p) { try { ReciteBridge.setHints(""); } catch (e) {} return; }
    for (var si = 0; si < 114; si++) for (var ai = 0; ai < Q.s[si][3]; ai++) { var r = Q.r[si] && Q.r[si][ai]; if (r && r.some(function (b) { return b[0] === p || b[0] === p + 1; })) out.push(norm(Q.q[si][ai])); }
    try { ReciteBridge.setHints(out.join("\n")); } catch (e) {}
  }
  // The recogniser: the phone's own (ReciteBridge), or a Quran model run on the phone (asr.js), chosen in Settings.
  asrBtn(); micTestRow();
  document.getElementById("micTestBtn").onclick = function () { micTest(document.getElementById("micTestSum"), this); };
  function asrModel() { return null; }   // the whisper models (asr.js) are gone since 5.4; NvAsr or the phone's recogniser
  // The microphone behind every voice feature: NVIDIA's model on the phone (NvAsr.java) when it is chosen and downloaded,
  // else the phone's own recogniser (ReciteBridge). Both answer through window.onRecite.
  var Mic = {
    cur: null,
    nv: function () { return !!window.NvBridge && NvBridge.ready(); },
    last: null,          // the engine of the session just stopped: its flushed final is still judged on that engine (ctcJudge)
    start: function () { ctcPrev = null; recite.live = rd.live = false; recite.stopAt = htv.stopAt = mtv.stopAt = 0; Mic.last = null; Mic.cur = Mic.nv() ? "nv" : "phone"; hzGlowArm(); if (Mic.cur === "nv") { if (window.NvBridge && NvBridge.setPace) NvBridge.setPace(asrPace); NvBridge.start(); } else ReciteBridge.start(); },
    stop: function () { var c = Mic.cur; Mic.last = c || Mic.last; Mic.cur = null; hzGlowStop(); try { if (c === "nv") NvBridge.stop(); else if (window.ReciteBridge) ReciteBridge.stop(); } catch (e) {} }
  };
  // ---------- 5.34 #39: the recitation mic. Only NvAsr records from a chosen input; the phone's own recogniser (ReciteBridge,
  // Google) takes whatever the system gives it, and the mic test uses the WebView's default mic. ----------
  var MIC_KIND = { builtin: "ميكروفون الهاتف", wired: "سماعة سلكية", usb: "ميكروفون USB", bt: "سماعة بلوتوث" };
  // A phone has several built-in mics (bottom, back) that all read «مايك الهاتف»: one entry per kind + name, the first id kept;
  // `ids` lists every id the entry stands for, so a saved id of the hidden twin still finds it (micPaint).
  function micDevices() {
    var raw = []; try { var l = JSON.parse(NvBridge.mics()); if (Array.isArray(l)) raw = l; } catch (e) {}
    var seen = {}, out = [];
    raw.forEach(function (d) {
      var key = d.type + "|" + (d.type === "builtin" ? "" : d.name || "");   // a built-in mic's name is not shown, so it does not tell them apart
      if (seen[key]) { seen[key].ids.push(d.id); return; }
      seen[key] = { id: d.id, type: d.type, name: d.name, ids: [d.id] }; out.push(seen[key]);
    });
    return out;
  }
  function micLabel(d) { return (MIC_KIND[d.type] || d.type) + (d.type !== "builtin" && d.name ? " · " + d.name : ""); }
  // Rebuilt each time Settings opens: a headset plugged in a minute ago shows up. A saved mic that is gone goes back to automatic.
  function micPaint() {
    var row = document.getElementById("micRow"), sel = document.getElementById("micSel");
    if (!row || !sel) return;
    var paceRow = document.getElementById("paceRow"); if (paceRow) paceRow.hidden = !(window.NvBridge && NvBridge.setPace);   // 5.36: the reading pace needs the native recorder
    row.hidden = !(window.NvBridge && NvBridge.mics);
    if (row.hidden) return;
    var list = micDevices();
    if (micId) {   // the saved id may be the hidden twin of a shown mic: use the shown one; a mic that is gone goes back to automatic
      var own = list.filter(function (d) { return d.ids.indexOf(micId) >= 0; })[0], to = own ? own.id : 0;
      if (to !== micId) { micId = to; save("micId", to); applySettings(); }
    }
    sel.innerHTML = "";
    [{ id: 0, type: "auto", name: "" }].concat(list).forEach(function (d) {
      var o = document.createElement("option"); o.value = d.id; o.textContent = d.id === 0 ? "تلقائي" : micLabel(d); o.selected = d.id === micId; sel.appendChild(o);
    });
  }
  document.getElementById("micSel").onchange = function () { micId = +this.value || 0; save("micId", micId); applySettings(); micPaint(); };
  // NvAsr: "fallback" = the chosen mic is not connected (it records from the phone), "routed" = the input the recorder really got
  window.onMicInfo = function (kind, text) {
    console.log("[mic] " + kind + " " + text);
    if (kind.indexOf("test") === 0) { if (micTestCb) micTestCb(kind, text); return; }   // read over CDP on a phone: what was asked, how it was routed, what the recorder got
    if (kind === "fallback") toast("الميكروفون المختار غير متصل، سيُستخدم ميكروفون الهاتف");
    else if (kind === "routed") window.micRouted = text;
  };
  function rdStop() { if (!rd.on) return; rd.on = false; capHoldOff(); try { if (window.Asr) Asr.stop(); } catch (e) {} Mic.stop(); rdPaint(); setTimeout(function () { donateSend(); donatePaint(); }, 1000); }
  function rdToggle() {
    if (rd.on) return rdStop();
    if (hifz.on) return reciteToggle();          // ayat hidden: recite from memory, they show as they are said
    if (load("donate", 0) === 1 && load("donateV", 0) === 0) return donateV2Ask(rdToggle);   // E: an older consent, asked once
    var m = Mic.nv() ? null : asrModel();
    if (!micGate(rdToggle)) return;
    if (!m && !window.ReciteBridge) return toast("القراءة بالصوت تعمل في تطبيق الهاتف فقط");
    reciteStop(); player.stop();
    rd = { on: true, s: 0, a: 0, w: 0, heard: [], done: 0, lost: [], split: null };
    if (m) {
      Asr.start(m, function (t, k) {
        if (k === "final") { if (window.onRecite) onRecite(t, "final"); return; }
        if (k === "state:busy") toast("جارٍ تجهيز النموذج…");
        else if (k === "state:listening") toast("ابدأ القراءة");
        else if (k === "state:noperm") { toast("يلزم إذن الميكروفون"); rdStop(); }
        else if (k.indexOf("state:error") === 0) { toast((window.LANG === "en" ? "Model stopped: " : "توقّف النموذج: ") + k.slice(12)); rdStop(); }
      });
    } else { rdHints(); Mic.start(); }
    rdPaint();
  }
  document.addEventListener("click", function (e) { if (e.target.closest("#rdMic")) rdToggle(); });
  // 5.26 #47: «اختبرني» on a hifz-map range (#/p/N?r=S:A1-A2): the same path as «المراجعة» › range (hifz.test.end = A2), then the mic starts
  var hzAutoMic = false;
  document.addEventListener("click", function (e) {
    if (!e.target.closest("#rdTest") || !hmR) return;
    var r = hmR; rdStop(); hzAutoMic = true;
    hzTestStart(r.s2 === r.s ? { k: "a", s: r.s, a1: r.a1, a2: r.a2, w: "o" } : { k: "g", i0: gIdx(r.s, r.a1), i1: gIdx(r.s2, r.a2), w: "o" }, "m", null, function () { hzAutoMic = false; });
  });
  window.addEventListener("hashchange", function () { if (rd.on && !/^#\/p\//.test(location.hash)) rdStop(); else { setTimeout(rdPaint, 50); if (rd.on) rdHints(); } });

  // ---------- الأوامر الصوتية ----------
  // The mic on the search screen hears one sentence with the phone's speech recogniser (ReciteBridge, shared with the
  // hifz test). A command («افتح سورة الكهف»، «صفحة خمسين»، «آية الكرسي»، «شغّل»…) is carried out; anything else is
  // written in the search box, and words recited from the Quran also list the closest ayahs.
  var voice = { on: false, cb: null };
  var NUM_W = { "صفر": 0, "واحد": 1, "واحده": 1, "اول": 1, "اولي": 1, "اثنين": 2, "اتنين": 2, "اثنان": 2, "ثاني": 2, "ثانيه": 2, "ثلاث": 3, "ثلاثه": 3, "تلاته": 3, "تلات": 3, "ثالث": 3, "اربع": 4, "اربعه": 4, "رابع": 4,
    "خمس": 5, "خمسه": 5, "خامس": 5, "ست": 6, "سته": 6, "سادس": 6, "سبع": 7, "سبعه": 7, "سابع": 7, "ثمان": 8, "ثماني": 8, "ثمانيه": 8, "تمانيه": 8, "تمن": 8, "ثامن": 8, "تسع": 9, "تسعه": 9, "تاسع": 9,
    "عشر": 10, "عشره": 10, "عاشر": 10, "حداشر": 11, "اتناشر": 12, "تلتاشر": 13, "اربعتاشر": 14, "خمستاشر": 15, "ستاشر": 16, "سبعتاشر": 17, "تمنتاشر": 18, "تسعتاشر": 19,
    "عشرين": 20, "عشرون": 20, "ثلاثين": 30, "تلاتين": 30, "اربعين": 40, "خمسين": 50, "ستين": 60, "سبعين": 70, "ثمانين": 80, "تمانين": 80, "تسعين": 90,
    "ميه": 100, "مائه": 100, "مية": 100, "ميتين": 200, "مئتين": 200, "مائتين": 200, "تلتميه": 300, "ثلاثمائه": 300, "ربعميه": 400, "اربعمائه": 400, "خمسميه": 500, "خمسمائه": 500, "ستميه": 600, "ستمائه": 600 };
  // The first number in the words, from digits or from Arabic number words («مية وخمسة وعشرين» = 125).
  function voiceNum(words) {
    var n = 0, got = false;
    for (var i = 0; i < words.length; i++) {
      var w = en(words[i]);
      if (/^\d+$/.test(w)) return +w;
      var x = w.replace(/^و/, ""), v = NUM_W[x];
      if (v === undefined && /^(ال)/.test(x)) v = NUM_W[x.slice(2)];
      if (v === undefined) { if (got) break; continue; }
      if (v === 10 && got && n % 10 && n < 10) n += 10; else n += v;
      got = true;
    }
    return got ? n : null;
  }
  function voiceSurah(t) {
    var best = 0, bl = 0;
    for (var i = 0; i < 114; i++) {
      var nm = norm(Q.s[i][0]).replace(/^ال/, "");
      if (nm.length > bl && (" " + t + " ").replace(/ ال/g, " ").indexOf(" " + nm + " ") >= 0) { best = i + 1; bl = nm.length; }
    }
    return best;
  }
  window.voiceRun = function (t) { return voiceRun(t); };   // QA: page turns by voice command
  function voiceRun(raw) {
    var t = norm(raw).replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim(), w = t.split(" ");
    var has = function (re) { return re.test(t); }, num = voiceNum(w), go = function (h, msg) { toast(msg); location.hash = h; return true; };
    if (has(/^(شغل|اقرا|استمع|سمعني|ابدا القراءه)/)) {
      var f = /^#\/p\/(\d+)/.exec(location.hash), pg = f ? +f[1] : 0, fa = pg ? firstAyahOfPage(pg) : null;
      var sm = /^#\/s\/(\d+)/.exec(location.hash);
      if (fa) player.play(fa[0], fa[1]); else if (sm) player.play(+sm[1], 1); else return false;
      toast("تشغيل التلاوة"); return true;
    }
    if (has(/^(وقف|اسكت|ايقاف|اقف)/)) { player.stop(); toast("تم الإيقاف"); return true; }
    // page turns go through the page view's own turn(), the same path as a swipe (rdPage.turnBy is only set by the single / spread view)
    var pgTurn = /^#\/p\//.test(location.hash) && rdPage && rdPage.turnBy;
    if (has(/(الصفحه )?(التاليه|اللي بعدها|بعدها|الجايه)$/) && pgTurn) { pgTurn(1); return true; }
    if (has(/(الصفحه )?(السابقه|اللي قبلها|قبلها)$/) && pgTurn) { pgTurn(-1); return true; }
    if (has(/ايه الكرسي/)) return go("#/p/" + pageOf(2, 255) + "?a=2:255", "آية الكرسي");
    if (has(/صفح/) && num) { if (num >= Q.min && num < Q.count) return go("#/p/" + num, "صفحة " + ar(num)); toast(window.LANG === "en" ? "This edition has pages up to " + (Q.count - 1) : "صفحات هذه الطبعة حتى " + ar(Q.count - 1)); return true; }
    if (has(/(جزء|الجزء)/) && num >= 1 && num <= 30) {
      for (var p = Q.min; p < Q.count; p++) if (juzOfPage(p) === num) return go("#/p/" + p, "الجزء " + ar(num));
    }
    var pl = [[/مواقيت|الاذان|اوقات الصلاه/, "#/prayer", "مواقيت الصلاة"], [/القبله/, "#/qibla", "القبلة"], [/اذكار الصباح/, "#/azkar/m", "أذكار الصباح"], [/اذكار المساء/, "#/azkar/e", "أذكار المساء"],
      [/الاذكار|اذكار/, "#/azkar", "الأذكار"], [/الختمه/, "#/khatma", "الختمة"], [/التسبيح|السبحه/, "#/tasbih", "التسبيح"], [/الامساكيه/, "#/imsakia", "الإمساكية"], [/التجويد/, "#/tajweed", "دليل التجويد"], [/الرئيسيه|البدايه/, "#/", "الرئيسية"]];
    for (var i = 0; i < pl.length; i++) if (pl[i][0].test(t)) return go(pl[i][1], pl[i][2]);
    var sur = voiceSurah(t);
    if (sur && (has(/سوره|افتح|اقرا/) || w.length <= 2)) {
      var am = /(ايه|الايه|ايات)\s+(.*)$/.exec(t), a = am ? voiceNum(am[2].split(" ")) : null;
      if (!a && has(/ايه/) && num) a = num;
      a = a && a <= Q.s[sur - 1][3] ? a : 1;
      if (mode === "pages") return go("#/p/" + pageOf(sur, a) + (a > 1 ? "?a=" + sur + ":" + a : ""), "سورة " + Q.s[sur - 1][0] + (a > 1 ? " · الآية " + ar(a) : ""));
      return go("#/s/" + sur + "/" + a, "سورة " + Q.s[sur - 1][0]);
    }
    if (has(/الاعدادات/)) { document.getElementById("btnSettings").click(); return true; }
    return false;
  }
  // Recited words: the ayahs whose words they share most, in order (the recogniser may drop or change a few).
  function voiceAyahs(raw) {
    var ws = norm(raw).split(/\s+/).filter(function (x) { return x.length > 1; });
    if (ws.length < 3) return [];
    if (!index) buildIndex();
    // words heard in order in a text; a short ayah is also read on into the next two, as one recites them together
    function hits(tx) { var h = 0, pos = 0; for (var k = 0; k < ws.length; k++) { var j = tx.indexOf(" " + ws[k], pos); if (j >= 0) { h++; pos = j + 1; } } return h; }
    var out = [];
    for (var i = 0; i < index.length; i++) {
      var best = 0, own = 0;
      [2, 3].forEach(function (c) {
        var tx = index[i][c];
        own = Math.max(own, hits(tx));
        for (var d = 1; d <= 2; d++) { var r = index[i + d]; if (r && r[0] === index[i][0]) tx += r[c]; }
        best = Math.max(best, hits(tx));
      });
      // the ayah where the recitation starts: its own first heard word counts most
      if (best / ws.length >= 0.6) out.push([best / ws.length, index[i][0], index[i][1], own, index[i][2].indexOf(" " + ws[0] + " ") >= 0 || index[i][3].indexOf(" " + ws[0] + " ") >= 0 ? 1 : 0]);
    }
    return out.sort(function (x, y) { return y[0] - x[0] || y[4] - x[4] || y[3] - x[3]; }).slice(0, 5);
  }
  // Recited words -> the ayah where they start, from anywhere in the Quran (quranLocate), or null while not clear.
  function voiceLocate(raw) {
    var got = quranLocate(norm(raw || "").split(/\s+/).filter(Boolean).map(rSkel), 0);
    if (!got) return null;
    var F = quranFlat(); return { s: F.s[got.f], a: F.a[got.f] };       // the ayah of the first word heard right
  }
  // A command that stops on a word that needs more after it (افتح، سورة، صفحة، الجزء، آية …) or is empty: wait for the rest.
  function voicePending(raw) {
    var t = norm(raw || "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
    return !t || /(^|\s)(افتح|روح|وديني|اعرض|سوره|صفحه|الصفحه|جزء|الجزء|ايه|الايه|رقم)$/.test(t);
  }
  function voiceListen(cb) {
    if (!window.ReciteBridge) return toast("الأوامر الصوتية تعمل في تطبيق الهاتف فقط");
    voice.buf = ""; clearTimeout(voice.t);
    if (voice.on) { voice.on = false; Mic.stop(); var im = document.getElementById("idxMic"); if (im) im.classList.remove("on"); return; }
    if (!micGate(function () { voiceListen(cb); })) return;
    reciteStop(); voice.on = true; voice.cb = cb; Mic.start();
  }
  // The index mic: recite an ayah and its page opens in the chosen edition, the ayah highlighted.
  (function () {
    var b = document.getElementById("idxMic"); if (!b) return;
    b.hidden = !window.ReciteBridge;
    // Words of several utterances add up (from any surah and any ayah, quranLocate) until the place is clear; the old
    // word-overlap search (voiceAyahs) is the fallback when the mic ends without a clear place.
    b.onclick = function () {
      var heard = [], done = false, finals = 0;
      function open(s, a, guess) {
        asrStat(guess ? "lost" : "loc");
        done = true; b.classList.remove("on"); voice.on = false; Mic.stop(); indexSheet.hidden = true;
        if (mode === "pages") openAyahPage(s, a, ""); else location.hash = "#/s/" + s + "/" + a;
      }
      voiceListen(function (text, kind) {
        if (done) return;
        if (kind === "listening") { b.classList.add("on"); toast("اقرأ آية…"); return; }
        var ws = norm(text || "").split(/\s+/).filter(Boolean), all = heard.concat(ws).slice(-20);
        if (kind === "end") {
          b.classList.remove("on");
          var near = all.length ? voiceAyahs(all.join(" ")) : [];
          if (near.length) open(near[0][1], near[0][2], 1); else if (all.length) { asrStat("lost"); toast("لم أتعرّف على الآية، اقرأ بضع كلمات أخرى"); }
          return;
        }
        var got = voiceLocate(all.join(" "));
        if (got) return open(got.s, got.a);
        if (kind !== "final") return;
        heard = all; finals++;
        if (finals >= 3) {                                    // three utterances and still not clear: best guess
          var nr = voiceAyahs(heard.join(" "));
          if (nr.length) return open(nr[0][1], nr[0][2], 1);
          asrStat("lost"); done = true; b.classList.remove("on"); voice.on = false; Mic.stop();
          return toast("لم أتعرّف على الآية، اقرأ بضع كلمات أخرى");
        }
        toast("أكمل القراءة…");
      });
    };
  })();
  var reciteOnRecite = window.onRecite;
  window.onRecite = function (text, kind) {
    var alts = (text || "").split("\n"); text = alts[0];
    if (kind === "final" && text) { asrStat("u"); asrStat("w", norm(text).split(/\s+/).filter(Boolean).length); }
    // NvAsr tells how long each decode took (5.11 G7): the stats show the average, for the phone's real numbers
    if (window.nvMs != null && (kind === "final" || kind === "partial")) { asrStat("dms", window.nvMs); asrStat("dn"); if (window.nvLen) asrStat("dlen", window.nvLen); window.nvMs = window.nvLen = null; }
    if (rd.on) {
      if (kind.indexOf("state:") === 0) {
        var st0 = kind.slice(6);
        if (st0 === "busy") return;
        if (st0 === "listening") { rd.live = true; rdPaint(); }
        if (st0 === "listening" && Mic.cur === "nv") { toast("ابدأ القراءة"); return; }
        if (st0 === "noperm") toast("يلزم إذن الميكروفون للقراءة بالصوت");
        if (st0.indexOf("error") === 0 && Mic.cur === "nv") { toast((window.LANG === "en" ? "Model stopped: " : "توقّف النموذج: ") + st0.slice(6)); Mic.stop(); }
        if (st0 !== "listening" && (st0.indexOf("error") !== 0 || Mic.cur === null)) { rd.on = false; rdPaint(); }
        return;
      }
      return rdHear(rdPick(alts), kind === "final");
    }
    if (!voice.on) return reciteOnRecite(text, kind);
    if (kind.indexOf("state:") === 0) {
      var st = kind.slice(6);
      if (st === "busy") { toast("جارٍ فتح الميكروفون…"); return; }
      if (st === "noperm") toast("يلزم إذن الميكروفون للأوامر الصوتية");
      else if (st === "none") toast("لا تتوفر في الهاتف خدمة التعرّف على الكلام");
      if (st !== "listening") {
        voice.on = false; clearTimeout(voice.t);
        if (voice.buf) { var vb = voice.buf; voice.buf = ""; voice.cb && voice.cb(vb, "final"); }   // the mic stopped mid-command
        voice.cb && voice.cb(null, "end");
      } else voice.cb && voice.cb(null, "listening");
      return;
    }
    // 5.22: the mic ends a piece after 0.5 s of quiet, so «افتح سورة … الكهف» arrives as two finals. A final that is
    // clearly unfinished (ends on a command word) keeps the mic open for the rest; a complete one acts at once.
    if (kind === "final") {
      var full = (voice.buf ? voice.buf + " " : "") + text; clearTimeout(voice.t);
      if (voicePending(full)) {
        voice.buf = full; voice.cb && voice.cb(full, "partial");
        voice.t = setTimeout(function () { if (!voice.on || !voice.buf) return; var bt = voice.buf; voice.buf = ""; voice.on = false; Mic.stop(); voice.cb && voice.cb(bt, "final"); }, 2500);
        return;
      }
      voice.buf = ""; voice.on = false; Mic.stop(); text = full;
    } else if (voice.buf && text) text = voice.buf + " " + text;
    voice.cb && voice.cb(text, kind);
  };

  // ---------- العلامات وخطة الختمة ----------
  // Bookmarks: [{n: name, s, a, t: time}]. The khatma plan reads the mushaf pages Q.first..Q.last in `days` days:
  // {start: "YYYY-MM-DD", days, from, to, done}, done = the last page read (moves on as pages are turned in order).
  function dayNum(d) { return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  var hzAsOf = null;   // C12: hzRecord(o.d) stamps a pending result with the day it was made, not the day it is flushed
  function todayStr() { if (hzAsOf) return hzAsOf; var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  function parseDay(t) { var p = t.split("-"); return dayNum(new Date(+p[0], +p[1] - 1, +p[2])); }
  function marks() { return load("marks", []); }
  // 5.43 (user): one tap saves the bookmark at once, named after the ayah, with no name dialog; tapping again on the same ayah
  // does not add a copy.
  function isMarked(s, a) { return marks().some(function (x) { return x.s === s && x.a === a && !x.p; }); }
  // 5.43 (user): the ayah bar's «علامة» is a toggle: a tap saves the bookmark at once (named after the ayah, no dialog) and the
  // button turns on; a tap on a bookmarked ayah removes it. Page bookmarks of the corner button (x.p) are left alone.
  function toggleBookmark(s, a) {
    var m = marks();
    if (isMarked(s, a)) {
      save("marks", m.filter(function (x) { return !(x.s === s && x.a === a && !x.p); }));
      toast(window.LANG === "en" ? "Bookmark removed" : "أُزيلت العلامة"); return false;
    }
    m.unshift({ n: "سورة " + Q.s[s - 1][0] + " · الآية " + ar(a), s: s, a: a, t: Date.now() }); save("marks", m);
    toast(window.LANG === "en" ? "Bookmark saved" : "حُفظت العلامة"); return true;
  }
  // Close the ayah bar through its own ✕, so the screen's onClose clears the highlight and ?a= as usual.
  function abClose() { var x = document.querySelector('#ayahBar button[data-c="x"]'); if (x) x.click(); }
  // 5.23 #16: a corner button on the mushaf: one tap bookmarks / un-bookmarks the page on screen, no dialog. Its entries
  // carry p (the page) so only these are toggled off, never a bookmark the reader named by hand.
  var mkBtn = document.createElement("button");
  mkBtn.id = "qMk"; mkBtn.className = "q-mk"; mkBtn.hidden = true; mkBtn.setAttribute("aria-label", "علامة على هذه الصفحة");
  // Sprint 2 #44 / 5.26: the button lives in a thin transparent bar over the page frame (#qBar); the juz/hizb label was removed.
  // The bar is fixed under the app bar's height (the same spot in normal, fullscreen and hifz mode, so the first tap never lands on the page);
  // only its button and label take taps, and those stop the click so the page's fs / auto-scroll handlers never see it.
  var mkBar = document.createElement("div");
  mkBar.id = "qBar"; mkBar.className = "q-bar"; mkBar.hidden = true;
  mkBar.appendChild(mkBtn);
  document.body.appendChild(mkBar);
  mkBar.addEventListener("click", function (e) { e.stopPropagation(); });
  function mkPage() { var m = /^#\/p\/(\d+)/.exec(location.hash); return m ? +m[1] : 0; }
  function mkPaint() {
    var pg = mkPage(), on = pg && marks().some(function (x) { return x.p === pg; });
    mkBar.hidden = !pg; mkBtn.hidden = !pg; mkBtn.classList.toggle("on", !!on); mkBtn.innerHTML = ic("mark");
  }
  mkBtn.onclick = function () {
    var pg = mkPage(), M = marks(), i = -1; if (!pg) return;
    M.forEach(function (x, k) { if (i < 0 && x.p === pg) i = k; });
    if (i >= 0) { M.splice(i, 1); save("marks", M); mkPaint(); toast(window.LANG === "en" ? "Bookmark removed" : "أُزيلت العلامة"); return; }
    var f = firstAyahOfPage(pg); if (!f) return toast("لا توجد آيات في هذه الصفحة");
    M.unshift({ n: (window.LANG === "en" ? "Page " : "صفحة ") + ar(pg), s: f[0], a: f[1], t: Date.now(), p: pg }); save("marks", M); mkPaint();
    toast(window.LANG === "en" ? "Bookmarked page " + ar(pg) : "سُجّلت علامة على الصفحة " + ar(pg));
  };
  // A small sheet with one text field (prompt() does nothing inside the Android WebView).
  // Repeat a chosen group of ayat: from, to, and how many times the whole group is recited (0 = until stopped).
  function rangeDialog(s, a) {
    var n = Q.s[s - 1][3], TIMES = [1, 2, 3, 5, 7, 10, 0], times = load("rangeTimes", 3);
    var d = el('<div class="dlg-back"><form class="dlg rg-dlg"><b>تكرار مجموعة آيات · سورة ' + Q.s[s - 1][0] + "</b>" +
      '<div class="rg-row"><label>من الآية<input class="input" id="rgFrom" type="number" inputmode="numeric" min="1" max="' + n + '" value="' + a + '"></label>' +
      '<label>إلى الآية<input class="input" id="rgTo" type="number" inputmode="numeric" min="1" max="' + n + '" value="' + Math.min(n, a + 4) + '"></label></div>' +
      '<div class="rg-lbl">عدد مرات تكرار المجموعة</div><div class="rg-times">' + TIMES.map(function (t) {
        return '<button type="button" data-t="' + t + '"' + (t === times ? ' class="on"' : "") + ">" + (t ? ar(t) : "∞") + "</button>"; }).join("") + "</div>" +
      '<div class="dlg-btns"><button type="submit" class="dlg-ok">تشغيل</button><button type="button" class="dlg-no">إلغاء</button></div></form></div>').firstChild;
    document.body.appendChild(d);
    d.querySelectorAll(".rg-times button").forEach(function (b) { b.onclick = function () {
      times = +b.dataset.t; d.querySelectorAll(".rg-times button").forEach(function (x) { x.classList.toggle("on", x === b); }); }; });
    d.querySelector(".dlg-no").onclick = function () { d.remove(); };
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    d.querySelector("form").onsubmit = function (e) {
      e.preventDefault();
      var f = Math.round(+d.querySelector("#rgFrom").value), t = Math.round(+d.querySelector("#rgTo").value);
      if (!(f >= 1 && f <= n && t >= 1 && t <= n)) return toast("رقم آية غير صحيح");
      if (t < f) { var x = f; f = t; t = x; }
      d.remove(); save("rangeTimes", times); player.playRange(s, f, t, times);
    };
  }
  // ---------- personal notes on an ayah (kept on the phone, shown on the ayah screen) ----------
  function noteDialog(s, a, done) {
    var notes = load("notes", {}), k = s + ":" + a;
    var d = el('<div class="dlg-back"><form class="dlg"><b>ملاحظتي على سورة ' + Q.s[s - 1][0] + " · الآية " + ar(a) + "</b>" +
      '<textarea class="input note-in" rows="5" maxlength="4000" placeholder="اكتب ملاحظتك…"></textarea><div class="dlg-btns">' +
      '<button type="submit" class="dlg-ok">حفظ</button>' + (notes[k] ? '<button type="button" class="dlg-del">حذف</button>' : "") +
      '<button type="button" class="dlg-no">إلغاء</button></div></form></div>').firstChild;
    document.body.appendChild(d);
    var inp = d.querySelector("textarea"); inp.value = notes[k] || ""; inp.focus();
    function put(v) { notes = load("notes", {}); if (v) notes[k] = v; else delete notes[k]; save("notes", notes); d.remove(); toast(v ? "حُفظت الملاحظة" : "حُذفت الملاحظة"); if (done) done(); }
    d.querySelector(".dlg-no").onclick = function () { d.remove(); };
    if (d.querySelector(".dlg-del")) d.querySelector(".dlg-del").onclick = function () { askYes((window.T || String)("تحذف الملاحظة؟"), function () { put(""); }, "حذف", true); };
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    d.querySelector("form").onsubmit = function (e) { e.preventDefault(); put(inp.value.trim()); };
  }

  // ---------- share an ayah: as text with tashkeel and its reference, or as a picture in the mushaf font ----------
  function shareDialog(s, a) {
    var d = el('<div class="dlg-back"><div class="dlg"><b>مشاركة سورة ' + Q.s[s - 1][0] + " · الآية " + ar(a) + "</b>" +
      '<div class="sh-opts"><button data-k="txt">' + ic("text") + "نص بالتشكيل</button><button data-k=\"plain\">" + ic("text") + "نص بدون تشكيل</button><button data-k=\"img\">" + ic("share") + "صورة بخط المصحف</button></div>" +
      '<div class="dlg-btns"><button type="button" class="dlg-no">إلغاء</button></div></div></div>').firstChild;
    document.body.appendChild(d);
    d.querySelector(".dlg-no").onclick = function () { d.remove(); };
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    d.querySelectorAll(".sh-opts button").forEach(function (b) { b.onclick = function () {
      d.remove();
      if (b.dataset.k === "txt" || b.dataset.k === "plain") return shareText(ayahForCopy(s, a, b.dataset.k === "txt"));   // 5.43: «بدون تشكيل» moved here from the ayah bar
      ayahImage(s, a, function (url) { shareImage(url, "ayah-" + s + "-" + a + ".png"); });
    }; });
  }
  function shareText(t) {
    try { if (window.AppBridge && AppBridge.shareText) return AppBridge.shareText(t); } catch (e) {}
    if (navigator.share) return navigator.share({ text: t }).catch(function () {});
    copyText(t, "نُسخت الآية، الصقها حيث تريد");
  }
  function shareImage(url, name) {
    try { if (window.AppBridge && AppBridge.shareImage) return AppBridge.shareImage(url.split(",")[1], name); } catch (e) {}
    var link = document.createElement("a"); link.href = url; link.download = name; document.body.appendChild(link); link.click(); link.remove();
  }
  // Draws the ayah on a mushaf-like card (Amiri Quran, the reading background colour) and returns a PNG data URL.
  function ayahImage(s, a, done) {
    var font = '"Amiri Quran"', go = function () {
      var W = 1080, P = 90, fs = 58, lh = fs * 2.05, c = document.createElement("canvas"), x = c.getContext("2d");
      var words = (Q.t[s - 1][a - 1] + " \uFD3F" + ar(a) + "\uFD3E").split(" "), lines = [], cur = "";
      x.font = fs + "px " + font;
      words.forEach(function (w) { var t = cur ? cur + " " + w : w; if (x.measureText(t).width > W - 2 * P && cur) { lines.push(cur); cur = w; } else cur = t; });
      if (cur) lines.push(cur);
      var H = Math.round(P * 2 + 110 + lines.length * lh + 30);
      c.width = W; c.height = H;
      var bg = pageBg, dark = luminance(bg) < 0.18, ink = dark ? "#ece6d8" : "#1d1a14", gold = dark ? "#d8b25a" : "#9a7420";
      x.fillStyle = bg; x.fillRect(0, 0, W, H);
      x.strokeStyle = gold; x.lineWidth = 4; x.strokeRect(28, 28, W - 56, H - 56); x.lineWidth = 1.5; x.strokeRect(40, 40, W - 80, H - 80);
      x.direction = "rtl"; x.textAlign = "center"; x.fillStyle = gold;
      x.font = "600 34px Cairo, sans-serif"; x.fillText("سورة " + Q.s[s - 1][0], W / 2, P + 40);
      x.fillStyle = ink; x.font = fs + "px " + font;
      lines.forEach(function (l, i) { x.fillText(l, W / 2, P + 130 + i * lh + fs * 0.4); });
      x.fillStyle = gold; x.font = "400 26px Cairo, sans-serif";
      x.fillText("سورة " + Q.s[s - 1][0] + " · الآية " + ar(a) + " · تطبيق لوْح", W / 2, H - P + 20);
      done(c.toDataURL("image/png"));
    };
    if (document.fonts && document.fonts.load) Promise.all([document.fonts.load("58px " + font, Q.t[s - 1][a - 1]), document.fonts.load("600 34px Cairo")]).then(go, go); else go();
  }

  function askText(title, value, done, max) {
    var d = el('<div class="dlg-back"><form class="dlg"><b>' + title + '</b><input class="input" maxlength="60"><div class="dlg-btns">' +
      '<button type="submit" class="dlg-ok">حفظ</button><button type="button" class="dlg-no">إلغاء</button></div></form></div>').firstChild;
    document.body.appendChild(d);
    var inp = d.querySelector("input"); if (max) inp.maxLength = max; inp.value = value; inp.focus(); inp.select();
    d.querySelector(".dlg-no").onclick = function () { d.remove(); };
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    d.querySelector("form").onsubmit = function (e) { e.preventDefault(); var v = inp.value.trim(); d.remove(); if (v) done(v); };
  }
  function askYes(text, done, okLabel, danger, cancel, noLabel) {
    var d = el('<div class="dlg-back"><div class="dlg"><p class="dlg-msg"></p><div class="dlg-btns">' +
      '<button type="button" class="' + (danger ? "dlg-del" : "dlg-ok") + ' dlg-yes"></button><button type="button" class="dlg-no">إلغاء</button></div></div></div>').firstChild;
    d.querySelector(".dlg-msg").textContent = text;
    d.querySelector(".dlg-yes").textContent = okLabel || "حسنًا";
    if (noLabel) d.querySelector(".dlg-no").textContent = noLabel;
    document.body.appendChild(d);
    function no() { d.remove(); if (cancel) cancel(); }
    d.querySelector(".dlg-yes").onclick = function () { d.remove(); done(); };
    d.querySelector(".dlg-no").onclick = no;
    d.onclick = function (e) { if (e.target === d) no(); };
    d.querySelector(".dlg-no").focus();
  }
  function plan() {
    var k = load(edKey("khatma"), null); if (!k) return null;
    var total = k.to - k.from + 1, per = total / k.days, day = Math.max(0, dayNum(new Date()) - parseDay(k.start));
    var dueEnd = day >= k.days ? k.to : Math.min(k.to, k.from + Math.round((day + 1) * per) - 1);
    var dueStart = day >= k.days ? k.from : k.from + Math.round(day * per);
    var read = Math.max(0, k.done - k.from + 1);
    return { k: k, total: total, day: day, per: per, dueStart: dueStart, dueEnd: dueEnd, read: read,
      finished: k.done >= k.to, behind: Math.max(0, dueStart - 1 - k.done), left: Math.max(0, dueEnd - k.done) };
  }
  // A page turned past (in order) is read; the page the reader stays on (the wird's last page, before closing the app)
  // counts once it has been open for 20 s.
  var wirdT = 0;
  function trackPage(n) {
    statPage(n);
    clearTimeout(wirdT);
    var k = load(edKey("khatma"), null);
    if (!k) return;
    if (n - 1 >= k.from && n - 1 > k.done && n - 1 <= k.done + 2) { k.done = Math.min(k.to, n - 1); save(edKey("khatma"), k); rewardCheck(); }
    // 5.43 (user): the page that completes today's wird or the khatma counts after 5 s (last pages are often short);
    // every other page keeps the 20 s rule against quick paging.
    var P0 = plan(), lastOfWird = P0 && (n === P0.dueEnd || n === k.to);   // exactly the closing page: pages read ahead of the plan keep 20 s
    if (n >= k.from && n === k.done + 1 && n <= k.to) wirdT = setTimeout(function () {
      var k2 = load(edKey("khatma"), null), m = /^#\/p\/(\d+)/.exec(location.hash);
      if (!k2 || k2.done !== n - 1 || !m || Math.abs(+m[1] - n) > 1 || document.hidden) return;
      k2.done = n; save(edKey("khatma"), k2); rewardCheck();
    }, lastOfWird ? 5000 : 20000);
    // 5.43: a day with nothing left to read (khatma finished, or ahead of the plan) still counts once a page is opened
    var P3 = plan();
    if (P3 && !P3.left) rewardCheck();
  }
  // A short burst of stars and a message, for a reached goal or a finished wird.
  function cheer(msg) {
    var d = document.createElement("div"); d.className = "cele";
    var html = ""; for (var i = 0; i < 24; i++) html += '<i style="--x:' + (Math.random() * 2 - 1).toFixed(2) + ";--y:" + (Math.random() * -1 - .3).toFixed(2) + ";--d:" + (Math.random() * .3).toFixed(2) + 's;--c:' + ["#e0b44a", "#1e3a5f", "#23a079", "#f0d488"][i % 4] + '">✦</i>';
    d.innerHTML = html + "<b>" + msg + "</b>"; document.body.appendChild(d);
    try { if (window.AppBridge && AppBridge.buzzPattern) AppBridge.buzzPattern("60,80,60"); } catch (e) {}
    setTimeout(function () { d.remove(); }, 2600);
  }

  // ---------- إحصائيات القراءة ----------
  // What was read each day, as ayahs (q.stats = {"Y-M-D": [s*1000+a, ...]}, the last 120 days kept): opening a page again
  // adds nothing, and switching editions does not count the same ayahs twice. Days saved before 4.6 hold page numbers.
  // Shown as pages of the King Fahd mushaf: words read / 128 (77,430 words on 604 pages).
  var ayWords = null;
  // words holding an Arabic letter (a lone waqf mark is not a word). A character scan, not split + regex: the hifz map counts the whole Quran at once (3x faster)
  function countWords(text) {
    var n = 0, counted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c === 32 || (c >= 0x2000 && c <= 0x200A)) counted = false;
      else if (!counted && ((c >= 0x621 && c <= 0x64A) || c === 0x671)) { counted = true; n++; }
    }
    return n;
  }
  function ayW(id) {
    if (!ayWords) { ayWords = {}; for (var s = 0; s < 114; s++) for (var x = 0; x < Q.t[s].length; x++) ayWords[(s + 1) * 1000 + x + 1] = countWords(Q.t[s][x]); }
    return ayWords[id] || 0;
  }
  function dayPages(arr) {
    if (!arr) return 0;
    var w = 0, old = 0; arr.forEach(function (v) { if (v > 1000) w += ayW(v); else old++; });
    return old + (w ? Math.max(1, Math.round(w / 128)) : 0);
  }
  function statPage(n) {
    var st = load("stats", {}), d = todayStr(), a = st[d] || (st[d] = []), before = dayPages(a), add = [];
    for (var s = 0; s < 114; s++) for (var x = 0; x < Q.p[s].length; x++) if (Q.p[s][x] === n) { var id = (s + 1) * 1000 + x + 1; if (a.indexOf(id) < 0) add.push(id); }
    if (!add.length) return;
    a.push.apply(a, add);
    var now = dayPages(a), g = load("goal", { pages: 0 });
    if (g.pages && before < g.pages && now >= g.pages) setTimeout(function () { cheer("حققت هدف اليوم: " + ar(g.pages) + " صفحة"); }, 400);
    var wl = load("statsWL", {}), x2 = wl[d] || (wl[d] = [0, 0]);
    add.forEach(function (id) { var t = Q.t[Math.floor(id / 1000) - 1][id % 1000 - 1]; x2[0] += ayW(id); x2[1] += (t.match(/[\u0621-\u064A\u0671]/g) || []).length; });
    Object.keys(wl).forEach(function (k) { if (!st[k] && k !== d) delete wl[k]; }); save("statsWL", wl);
    var keys = Object.keys(st); if (keys.length > 120) keys.sort(function (x, y) { return parseDay(x) - parseDay(y); }).slice(0, keys.length - 120).forEach(function (k) { delete st[k]; });
    save("stats", st);
  }
  function wlSum(from, days) { var wl = load("statsWL", {}), r = [0, 0]; for (var i = 0; i < days; i++) { var t = new Date((from - i) * 864e5), k = t.getUTCFullYear() + "-" + (t.getUTCMonth() + 1) + "-" + t.getUTCDate(); if (wl[k]) { r[0] += wl[k][0]; r[1] += wl[k][1]; } } return r; }
  function statsHtml() {
    var st = load("stats", {}), today = dayNum(new Date()), cnt = function (dn) { var t = new Date(dn * 864e5), k = t.getUTCFullYear() + "-" + (t.getUTCMonth() + 1) + "-" + t.getUTCDate(); return dayPages(st[k]); };
    var week = 0, bars = "", max = 1, days = [], i;
    for (i = 6; i >= 0; i--) { var c = cnt(today - i); days.push(c); week += c; max = Math.max(max, c); }
    var run = 0, best = 0, cur = 0;
    for (i = 0; i < 120; i++) { if (cnt(today - i) > 0) run++; else if (i > 0) break; }
    for (i = 119; i >= 0; i--) { if (cnt(today - i) > 0) { cur++; best = Math.max(best, cur); } else cur = 0; }
    var month = 0; for (i = 0; i < 30; i++) month += cnt(today - i);
    var names = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
    days.forEach(function (c, j) {
      var wd = new Date((today - 6 + j) * 864e5).getUTCDay();
      bars += '<div class="st-bar"><i style="height:' + Math.round(c / max * 100) + '%"></i><b>' + (c ? ar(c) : "") + "</b><small>" + (j === 6 ? "اليوم" : names[wd]) + "</small></div>";
    });
    return '<section class="kh-sec"><h3>' + ic("chart") + "إحصائيات القراءة</h3>" +
      '<div class="st-nums"><div><b>' + ar(cnt(today)) + "</b><small>صفحة اليوم</small></div><div><b>" + ar(week) + "</b><small>آخر ٧ أيام</small></div><div><b>" + ar(month) +
      "</b><small>آخر ٣٠ يوم</small></div><div><b>" + ar(run) + "</b><small>أيام قراءة متتالية</small></div><div><b>" + ar(best) + "</b><small>أطول مدة</small></div></div>" +
      '<div class="st-wl"><span>' + ic("book") + "اليوم: <b>" + ar(wlSum(today, 1)[0]) + "</b> كلمة و<b>" + ar(wlSum(today, 1)[1]) + "</b> حرف</span><span>آخر ٣٠ يوم: <b>" + ar(wlSum(today, 30)[0]) + "</b> كلمة و<b>" + ar(wlSum(today, 30)[1]) + "</b> حرف</span></div>" +
      '<div class="st-bars">' + bars + '</div><p class="hint">تُحسب الصفحات التي فتحتها في المصحف (كل صفحة مرة واحدة في اليوم).</p></section>';
  }

  // ---------- الإحصائيات (5.11 G5): القراءة والحفظ والتعرّف على التلاوة وتسجيلات الصوت في شاشة واحدة ----------
  function dayKey(dn) { var t = new Date(dn * 864e5); return t.getUTCFullYear() + "-" + (t.getUTCMonth() + 1) + "-" + t.getUTCDate(); }
  // the khatma screen keeps a one-line card that opens the stats
  function statsLink() {
    // 5.13 P2.10: a link only; the numbers live in More › Stats
    return '<a class="kh-sec st-link" href="#/stats">' + ic("chart") + "<span><b>الإحصائيات</b></span><i>←</i></a>";
  }
  // a % ring with its label under it (the label carries the meaning, never the colour alone)
  function stRing(p, label) {
    return '<div class="st-ring"><div class="hl-ring" style="--p:' + (p == null ? 0 : p) + '"><b>' + (p == null ? "—" : ar(p) + "٪") + "</b></div><small>" + label + "</small></div>";
  }
  function hifzStatsHtml() {
    var pc = hifzPageColors(), tot = Q.last - Q.first + 1, pct = pc.pct, HA = load("hifzAyat", {}), rv = 0, n = 0;
    Object.keys(HA).forEach(function (k) { if (HA[k]) { n++; if (HA[k].ok === 0) rv++; } });
    var log = load("reciteLog", []), w = 0, b = 0; log.forEach(function (x) { w += x.w; b += x.bad; });
    return '<section class="kh-sec st-hifz"><h3>' + ic("eyeoff") + "الحفظ</h3>" +
      '<div class="st-hz">' + stRing(pct, "كلمات محفوظة") + '<div class="st-nums n2"><div><b>' + ar(n) + "</b><small>آية سُمعت</small></div><div><b>" + ar(rv) + "</b><small>آية للمراجعة</small></div><div><b>" + ar(log.length) +
      "</b><small>اختبار بالصوت</small></div><div><b>" + (w ? ar(Math.round((w - b) / w * 100)) + "٪" : "—") + "</b><small>دقة التسميع</small></div></div></div>" +
      (log.length ? reciteHistory().replace(/^<div class="rc-hist"><b>[^<]*<\/b><p class="hint">[^<]*<\/p>/, '<div class="rc-hist st-hist"><b>آخر الاختبارات</b>') : "") +
      '<div class="st-go"><a href="#/hifztest">اختبار الحفظ</a><a href="#/hifzmap">خريطة الحفظ</a></div></section>';
  }
  function asrStatsHtml() {
    var S = load("asrStats", {}), t = {}, today = dayNum(new Date()), days = [], max = 1, i;
    Object.keys(S).forEach(function (d) { if (today - parseDay(d) < 7) for (var k in S[d]) t[k] = (t[k] || 0) + S[d][k]; });
    var h = '<section class="kh-sec st-asr"><h3>' + ic("mic") + "التعرّف على التلاوة</h3>";
    if (!t.u) return h + '<p class="hint">لا توجد قراءة بالميكروفون بعد في آخر ٧ أيام. تُحسب هذه الأرقام على الهاتف فقط.</p></section>';
    var pc = function (a, c) { return a + c ? Math.round(a * 100 / (a + c)) : null; };
    for (i = 6; i >= 0; i--) { var e = S[dayKey(today - i)] || {}; days.push(e.w || 0); max = Math.max(max, e.w || 0); }
    var names = ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"], bars = "";
    days.forEach(function (c, j) {
      var wd = new Date((today - 6 + j) * 864e5).getUTCDay(), nm = j === 6 ? "اليوم" : names[wd];
      bars += '<div class="st-bar" title="' + ar(c) + '"><i style="height:' + Math.round(c / max * 100) + '%"></i><b>' + (c ? ar(c) : "") + "</b><small>" + nm + "</small></div>";
    });
    var lat = t.dn ? '<div><b>' + ar(Math.round(t.dms / t.dn)) + "</b><small>ملي ثانية لكل فك" + (t.dlen ? " (" + ar(Math.round(t.dlen / t.dn / 100) / 10) + " ث صوت)" : "") + "</small></div>" : "";
    return h + '<div class="st-nums ' + (lat ? "n3" : "n2") + '"><div><b>' + ar(t.u) + "</b><small>مقطع سُمع</small></div><div><b>" + ar(t.w || 0) + "</b><small>كلمة سُمعت</small></div>" + lat + "</div>" +
      '<div class="st-rings">' + stRing(pc(t.ok || 0, t.bad || 0), "التسميع صح") + stRing(pc(t.rh || 0, t.rm || 0), "المتابعة في الصفحة") + stRing(pc(t.loc || 0, t.lost || 0), "الفهرس والبحث وجدا الآية") + "</div>" +
      '<p class="st-cap">الكلمات المسموعة كل يوم</p><div class="st-bars">' + bars + "</div>" +
      '<p class="hint">آخر ٧ أيام، على الهاتف فقط. إذا كانت النسبة منخفضة فجرّب مكانًا أهدأ أو «اختبار الميكروفون» في الإعدادات.</p></section>';
  }
  function donateStatsHtml() {
    if (!(window.NvBridge && NvBridge.donateStats)) return "";
    var st = {}; try { st = JSON.parse(NvBridge.donateStats()); } catch (e) {}
    var rej = 0; for (var k in st.rejected || {}) rej += st.rejected[k];
    return '<section class="kh-sec st-don"><h3>' + ic("wave") + "تسجيلات الصوت</h3>" +
      '<div class="st-nums n3"><div><b>' + (load("donate", 0) ? "مفعّلة" : "معطّلة") + "</b><small>المساعدة في التحسين</small></div><div><b>" + ar(st.waiting || 0) + "</b><small>بانتظار الرفع</small></div><div><b>" + ar(rej) +
      '</b><small>لم يُحفظ</small></div></div><div class="st-go"><button id="stPriv">الخصوصية وتسجيلات الصوت</button></div></section>';
  }
  function showStats() {
    titleEl.textContent = "الإحصائيات";
    btnBack.hidden = false;
    view.innerHTML = '<div class="stats">' + statsHtml() + rewardsHtml() + hifzStatsHtml() + asrStatsHtml() + donateStatsHtml() + "</div>";
    var pb = document.getElementById("stPriv");
    if (pb) pb.onclick = function () {
      // The sheet opens already scrolled to the privacy box: it slides up there, with no jump after it shows (5.13 P2.4).
      var g = document.getElementById("privGroup"), sb = sheet.querySelector(".sheet-body");
      if (g) g.open = true;
      document.getElementById("btnSettings").click();
      var at = function () { if (!g || !sb) return; var jb = sb.querySelector(".set-jump"); sb.scrollTop = g.getBoundingClientRect().top - sb.getBoundingClientRect().top + sb.scrollTop - (jb ? jb.offsetHeight : 0) - 8; };
      at(); requestAnimationFrame(at);
    };
  }

  // ---------- المكافآت ----------
  // Badges for keeping to the khatma plan's daily portion (days in a row), and for completed khatmas. Kept for all editions
  // together in q.rewards = {days: {"Y-M-D": 1}, khatmas: n, got: [badge ids]}.
  var BADGES = [
    ["d1", "أول ورد", "أتممت ورد اليوم لأول مرة"], ["s3", "ثلاثة أيام", "التزمت بالورد ٣ أيام متتالية"],
    ["s7", "أسبوع كامل", "التزمت بالورد ٧ أيام متتالية"], ["s14", "أسبوعان", "التزمت بالورد ١٤ يومًا متتالية"],
    ["s30", "شهر من الالتزام", "التزمت بالورد ٣٠ يومًا متتالية"], ["k1", "أول ختمة", "أتممت ختمة كاملة"],
    ["k3", "ثلاث ختمات", "أتممت ٣ ختمات"], ["k5", "خمس ختمات", "أتممت ٥ ختمات"], ["k10", "عشر ختمات", "أتممت ١٠ ختمات"],
    // #32 C7: the badges of the memorisation programme (ids start with "p"; they are awarded by hzEnd, never by rewardCheck)
    ["p1", "أول ورد محفوظ", "اجتزت أول ورد في برنامج الحفظ"], ["p7", "سبعة مجالس متتالية", "حضرت سبعة مجالس حفظ متتالية"],
    ["p30", "ثلاثون مجلسًا", "حضرت ثلاثين مجلسًا من برنامج الحفظ"], ["pq", "عشرة أوراد من أول محاولة", "عشرة أوراد من أول محاولة بإتقان ٩٥٪ أو أكثر"],
    ["pend", "ختم المقدار", "أتممت حفظ مقدار الخطة كله"]];
  // Play without the programme (NO_MAJLIS): its badges ("p…") would only advertise a session the reader cannot open.
  if (!majlisOn()) BADGES = BADGES.filter(function (b) { return b[0].charAt(0) !== "p"; });
  function rewards() { var r = load("rewards", null) || {}; r.days = r.days || {}; r.khatmas = r.khatmas || 0; r.got = r.got || []; return r; }
  // Days in a row the portion was read, up to today (or yesterday, while today's is still to read).
  function streak(r) {
    var d = dayNum(new Date()), n = 0, has = function (x) { var t = new Date(x * 864e5); return r.days[t.getUTCFullYear() + "-" + (t.getUTCMonth() + 1) + "-" + t.getUTCDate()]; };
    if (!has(d)) d--;
    while (has(d)) { n++; d--; }
    return n;
  }
  function rewardCheck() {
    var P = plan(); if (!P) return;
    var r = rewards();
    if (!P.left) r.days[todayStr()] = 1;
    if (P.finished && !P.k.counted) { r.khatmas++; var k = load(edKey("khatma")); k.counted = true; save(edKey("khatma"), k); }
    var st = streak(r), total = Object.keys(r.days).length, fresh = [];
    BADGES.forEach(function (b) {
      if (b[0][0] === "p") return;   // the programme's badges (#32) are given by hzEnd; "p1" must not read as «khatmas >= 1»
      var c = b[0][0], v = +b[0].slice(1);
      var ok = c === "d" ? total >= v : c === "s" ? st >= v : r.khatmas >= v;
      if (ok && r.got.indexOf(b[0]) < 0) { r.got.push(b[0]); fresh.push(b); }
    });
    save("rewards", r);
    if (fresh.length) celebrate(fresh[fresh.length - 1]);
  }
  function celebrate(b) {
    var d = el('<div class="reward-pop"><span class="rw-ic">' + ic("medal") + "</span><small>مكافأة جديدة</small><b>" + b[1] + "</b><span>" + b[2] + "</span></div>").firstChild;
    document.body.appendChild(d); tick();
    setTimeout(function () { d.classList.add("out"); setTimeout(function () { d.remove(); }, 400); }, 2600);
  }
  function rewardsHtml() {
    var r = rewards(), st = streak(r);
    return '<section class="kh-sec"><h3>' + ic("medal") + "المكافآت</h3>" +
      '<div class="rw-stats"><div><b>' + ar(st) + "</b><small>أيام ورد متتالية</small></div><div><b>" + ar(Object.keys(r.days).length) +
      "</b><small>أيام التزام</small></div><div><b>" + ar(r.khatmas) + "</b><small>ختمات</small></div></div>" +
      (plan() ? '<p class="hint rw-note">تُحتسب أيام الورد حين تُتمّ ورد اليوم.</p>' : '<p class="hint">تُحتسب الأيام والمكافآت مع خطة الختمة: ابدأ خطة من «الختمة والعلامات».</p>') +
      '<div class="rw-grid">' + BADGES.map(function (b) {
        var got = r.got.indexOf(b[0]) >= 0;
        return '<div class="rw' + (got ? " got" : "") + '"><span class="rw-ic">' + ic("medal") + "</span><b>" + b[1] + "</b><small>" + b[2] + "</small></div>";
      }).join("") + "</div></section>";
  }
  function pageLabel(p) { return "صفحة " + ar(p) + " (سورة " + Q.s[surahOfPage(p) - 1][0] + ")"; }
  // 5.15 S7: «النهارده» on home: the khatma ward and the review ward in one place, the test one tap away.
  // Shown once there is a memorised surah (the khatma card above stays for readers who do not memorise).
  function todayCard() {
    if (!Object.keys(hzRevData()).length && !Object.keys(hzSchedData()).length) return "";
    var P = plan(), W = hzWard(), kh = !P || P.finished ? "" : P.left ? "ورد الختمة: " + ar(P.left) + " صفحة" : "اكتمل ورد الختمة ✓";
    var rv = W.list.length ? "مراجعة: " + ar(W.list.length) + " ربع/سورة ("+ ar(W.pages) + " صفحة)" : W.done ? "أنهيت مراجعة اليوم ✓" : "لا توجد مراجعة مستحقة ✓";
    // 5.16 U5: the reading goal is the card's ring (tap: set the goal); the lines: reading, khatma ward, review ward
    var g = goalCfg(), n = todayPages(), pct = g.pages ? Math.min(100, Math.round(n / g.pages * 100)) : 0, ok = g.pages && n >= g.pages;
    var ring = '<button class="td-goal g-ring' + (ok ? " done" : "") + '" id="tGoal" style="--p:' + pct + '" aria-label="هدف القراءة اليومي"><b>' + (!g.pages ? ic("target") : ok ? "✓" : ar(pct) + "٪") + "</b></button>";
    var rd = g.pages ? "القراءة: " + ar(Math.min(n, g.pages)) + " من " + ar(g.pages) + " صفحة" : "حدّد هدفًا يوميًا";
    return '<div class="kcard td-card" id="tdCard" role="button" tabindex="0">' + ring + '<span class="kc-txt"><b>اليوم</b><small>' +
      [rd, kh, rv].filter(Boolean).map(function (x) { return "<span>" + x + "</span>"; }).join(" · ") + "</small></span>" + (W.list.length ? '<button class="td-go" id="tdGo">اختبرني</button>' : ic("left")) + "</div>";
  }
  function khatmaCard() {
    var P = plan(), m = marks().length, sub;
    if (!P) sub = hzEn() && m ? "Start a khatma plan · " + m + (m === 1 ? " bookmark" : " bookmarks") : "ابدأ خطة ختمة" + (m ? " · " + arCount(m, ["علامة واحدة", "علامتان", "علامات", "علامة"]) : " واحفظ علاماتك");
    else if (P.finished) sub = "تمت الختمة، ما شاء الله";
    else if (!P.left) sub = "أنهيت ورد اليوم ✓ · " + ar(Math.round(P.read / P.total * 100)) + "٪ من الختمة";
    else sub = "ورد اليوم: " + ar(P.left) + " صفحة، من صفحة " + ar(P.k.done + 1) + " إلى " + ar(P.dueEnd);
    return '<button class="kcard" id="kCard"><span class="tile-ic kh">' + ic("target") + '</span><span class="kc-txt"><b>الختمة والعلامات</b><small>' + sub + "</small>" +
      (P ? '<i class="kbar"><i style="width:' + Math.round(P.read / P.total * 100) + '%"></i></i>' : "") + "</span>" + ic("left") + "</button>";
  }
  function openForReading(p) {
    if (mode === "pages") openPage(p); else { var f = firstAyahOfPage(p) || [surahOfPage(p), 1]; go(f[0], f[1]); }
  }
  function showKhatma() {
    titleEl.textContent = "الختمة";
    btnBack.hidden = false;
    var P = plan(), html = '<section class="kh-sec"><h3>' + ic("target") + "خطة الختمة</h3>";
    if (!P) {
      var lp = load(edKey("lastPage"), null);
      html += '<p class="hint">اختر في كم يوم تريد أن تختم القرآن، ويحسب لك التطبيق ورد كل يوم ويتابع تقدمك وأنت تقلب الصفحات.</p>' +
        '<div class="chips" id="kDays">' + [7, 10, 15, 20, 30, 40, 60].map(function (d) { return '<button data-d="' + d + '"' + (d === 30 ? ' class="on"' : "") + ">" + ar(d) + " يومًا</button>"; }).join("") + "</div>" +
        '<label class="kh-own">أو عدد آخر من الأيام: <input id="kOwn" class="input" type="number" inputmode="numeric" min="1" max="365"></label>' +
        '<div class="chips" id="kFrom"><button data-f="first" class="on">من أول المصحف</button>' +
        (lp && lp > Q.first && lp <= Q.last ? '<button data-f="last">من آخر صفحة قرأتها (' + ar(lp) + ")</button>" : "") + "</div>" +
        '<button class="kh-main" id="kStart">ابدأ الختمة</button>';
    } else if (P.finished) {
      html += '<div class="kh-card done"><b>تمت الختمة، تقبّل الله منك</b><span>بدأتها في ' + ar(P.k.days) + " يومًا وقرأت " + ar(P.total) + ' صفحة.</span></div>' +
        '<button class="kh-main" id="kNew">ابدأ ختمة جديدة</button>';
    } else {
      var pct = Math.round(P.read / P.total * 100), dayN = Math.min(P.day + 1, P.k.days);
      var status = P.left === 0 ? "أنهيت ورد اليوم" + (P.k.done > P.dueEnd ? "، وأنت متقدم " + ar(P.k.done - P.dueEnd) + " صفحة" : "") + "."
        : P.behind ? "عليك " + ar(P.behind) + " صفحة متأخرة من الأيام السابقة، وهي داخلة في ورد اليوم." : "ورد اليوم حوالي " + ar(Math.round(P.per * 10) / 10) + " صفحة.";
      if (P.day >= P.k.days && P.left) status = "انتهت مدة الخطة، والباقي " + ar(P.left) + " صفحة.";
      if (parseDay(P.k.start) > dayNum(new Date())) status = "الخطة تبدأ يوم " + new Date(parseDay(P.k.start) * 864e5).toLocaleDateString("ar-EG", { day: "numeric", month: "long", timeZone: "UTC" }) + " (أول رمضان). يمكنك بدء القراءة الآن.";
      html += '<div class="kh-card"><div class="kh-top"><span>اليوم ' + ar(dayN) + " من " + ar(P.k.days) + "</span><span>" + ar(pct) + "٪</span></div>" +
        '<i class="kbar"><i style="width:' + pct + '%"></i></i>' +
        '<div class="kh-wird">' + (P.left ? "<small>ورد اليوم</small><b>من " + pageLabel(P.k.done + 1) + "</b><b>إلى " + pageLabel(P.dueEnd) + "</b>" : "<b>أنهيت ورد اليوم ✓</b>") + "</div>" +
        '<p class="kh-status">' + status + " قرأت " + ar(P.read) + " من " + ar(P.total) + ' صفحة.</p></div>' +
        '<button class="kh-main" id="kRead">' + ic("book") + (P.left ? "اقرأ ورد اليوم" : "تابع القراءة") + "</button>" +
        '<div class="kh-btns">' + (P.left ? '<button id="kDone">' + ic("check") + "قرأت ورد اليوم</button>" : "") +
        '<button id="kAt">' + ic("edit") + "تعديل موضعي</button>" + '<button id="kStop" class="danger">' + ic("trash") + "إلغاء الخطة</button></div>";
    }
    html += ramadanHtml() + "</section>" + statsLink() +
      '<section class="kh-sec"><h3>' + ic("check") + 'المراجعة</h3><button class="kh-main" id="kHifz">' + ic("book") + hifzSummary() + "</button></section>" +
      '<section class="kh-sec"><h3>' + ic("mark") + "العلامات</h3>";
    var M = marks();
    if (!M.length) html += '<p class="hint">لا توجد علامات بعد. اضغط على أي آية في المصحف واختر «علامة»، أو زر العلامة تحت الصفحة.</p>';
    else html += '<ul class="marks">' + M.map(function (m, i) {
      return '<li data-i="' + i + '"><button class="mk-go"><b>' + esc(m.n) + "</b><small>سورة " + Q.s[m.s - 1][0] + " · الآية " + ar(m.a) + " · صفحة " + ar(pageOf(m.s, m.a)) + "</small></button>" +
        '<button class="mk-ed" aria-label="إعادة التسمية">' + ic("edit") + '</button><button class="mk-del" aria-label="حذف">' + ic("trash") + "</button></li>";
    }).join("") + "</ul>";
    view.innerHTML = html + "</section>";
    window.scrollTo(0, 0);
    function chips(id) { var c = document.getElementById(id); if (c) c.onclick = function (e) { var b = e.target.closest("button"); if (!b) return; c.querySelectorAll("button").forEach(function (x) { x.classList.toggle("on", x === b); }); }; }
    chips("kDays"); chips("kFrom");
    var q = function (id) { return document.getElementById(id); };
    if (q("kOwn")) q("kOwn").oninput = function () { q("kDays").querySelectorAll("button").forEach(function (x) { x.classList.remove("on"); }); };
    if (q("kStart")) q("kStart").onclick = function () {
      var own = parseInt(en(q("kOwn").value || ""), 10), on = q("kDays").querySelector(".on");
      var days = own >= 1 && own <= 365 ? own : on ? +on.dataset.d : 30;
      var fromLast = q("kFrom").querySelector(".on").dataset.f === "last", from = fromLast ? load(edKey("lastPage"), Q.first) : Q.first;
      save(edKey("khatma"), { start: todayStr(), days: days, from: from, to: Q.last, done: from - 1 });
      showKhatma();
    };
    if (q("kHifz")) q("kHifz").onclick = function () { location.hash = "#/hifzlog"; };
    if (q("kRamadan")) q("kRamadan").onclick = function () {
      var r = ramadanInfo();
      save(edKey("khatma"), { start: r.startStr, days: r.days, from: Q.first, to: Q.last, done: Q.first - 1, ramadan: true });
      toast(r.now ? "بدأت ختمة رمضان، ورد كل يوم حوالي " + ar(Math.round((Q.last - Q.first + 1) / r.days)) + " صفحة" : "ستبدأ الخطة في أول رمضان");
      syncAlarms(); showKhatma();
    };
    if (q("kNew")) q("kNew").onclick = function () { save(edKey("khatma"), null); showKhatma(); };
    if (q("kRead")) q("kRead").onclick = function () { openForReading(Math.min(P.k.done + 1, P.k.to)); };
    if (q("kDone")) q("kDone").onclick = function () { var k = load(edKey("khatma")); k.done = Math.max(k.done, P.dueEnd); save(edKey("khatma"), k); rewardCheck(); showKhatma(); };
    if (q("kAt")) q("kAt").onclick = function () {
      askText("آخر صفحة قرأتها في الختمة", ar(P.k.done), function (v) {
        var n = parseInt(en(v), 10); if (!(n >= P.k.from - 1 && n <= P.k.to)) return toast("رقم صفحة غير صحيح");
        // 5.43 (user): a typed position only moves the plan. It marks no wird day and counts no khatma; reaching the end this
        // way sets `counted`, so the khatma can't be counted later either (a khatma counts only when its last page is read).
        var k = load(edKey("khatma")); k.done = n; if (n >= k.to) k.counted = true; save(edKey("khatma"), k); showKhatma();
      });
    };
    if (q("kStop")) q("kStop").onclick = function () {
      if (this.dataset.sure) { save(edKey("khatma"), null); showKhatma(); } else { this.dataset.sure = 1; this.lastChild.textContent = "اضغط مرة أخرى للتأكيد"; }
    };
    var list = view.querySelector(".marks");
    if (list) list.onclick = function (e) {
      var li = e.target.closest("li"); if (!li) return; var i = +li.dataset.i, M = marks(), m = M[i];
      if (e.target.closest(".mk-go")) { if (mode === "pages") openAyahPage(m.s, m.a); else go(m.s, m.a); }
      else if (e.target.closest(".mk-ed")) askText("اسم العلامة", m.n, function (v) { M[i].n = v; save("marks", M); showKhatma(); });
      else if (e.target.closest(".mk-del")) { askYes((window.T || String)("تحذف العلامة؟"), function () { M.splice(i, 1); save("marks", M); showKhatma(); toast("حُذفت العلامة"); }, "حذف", true); }
    };
  }

  // ---------- أذكار الصباح والمساء ----------
  // Counts are kept per day, so each morning and evening starts fresh.
  function today() { var d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
  var zOrder = load("azkarOrder", "book");
  // Reading a zikr aloud: the app's own TTS bridge (Android TextToSpeech, Arabic voice), or the browser's speech synthesis.
  var zikrSpeech = (function () {
    var card = null, id = 0, after = null;
    function mark(c) {
      if (card) { card.classList.remove("speaking"); var b = card.querySelector(".z-play"); if (b) b.innerHTML = ic("aplay"); }
      card = c;
      if (c) { c.classList.add("speaking"); c.querySelector(".z-play").innerHTML = ic("astop"); }
    }
    window.onSpeech = function (sid, state) {
      if (+sid !== id) return;
      if (state === "done" || state === "error" || state === "nolang") { mark(null); var f = after; after = null; if (state === "done" && f) f(); }
      if (state === "nolang") toast("لا يوجد صوت عربي على الهاتف. ثبّت «الصوت العربي» من إعدادات تحويل النص إلى كلام");
      else if (state === "error") toast("تعذّر تشغيل الصوت");
    };
    function stop() {
      id++; mark(null); after = null;
      if (window.SpeechBridge) SpeechBridge.stop(); else if (window.speechSynthesis) speechSynthesis.cancel();
    }
    function toggle(c, text, onDone) {
      if (card === c) return stop();
      stop(); mark(c); after = onDone || null;
      text = text.replace(/\s+/g, " ").trim();
      var r = Math.max(0.5, Math.min(2, load("rate", 1)));
      if (window.SpeechBridge) return SpeechBridge.speak(text, r, String(id));
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { mark(null); return toast("تعذّر تشغيل الصوت"); }
      var u = new SpeechSynthesisUtterance(text), my = id; u.lang = "ar"; u.rate = r;
      u.onend = function () { window.onSpeech(my, "done"); }; u.onerror = function () { window.onSpeech(my, "error"); };
      speechSynthesis.speak(u);
    }
    return { toggle: toggle, stop: stop };
  })();
  function showAzkar(kind) {
    if (kind !== "m" && kind !== "e") { var h = new Date().getHours(); kind = h >= 15 || h < 3 ? "e" : "m"; }
    titleEl.textContent = kind === "m" ? "أذكار الصباح" : "أذكار المساء";
    btnBack.hidden = false;
    var key = "azkar." + kind, saved = load(key, null);
    var items = window.AZKAR.filter(function (z) { return !z.only || z.only === kind; });
    // The zikrs said 10 or 100 times can be given another number; saved by their place in AZKAR, for both morning and evening.
    var custom = load("azkarN", {});
    function N(z) { return custom[window.AZKAR.indexOf(z)] || z.n; }
    var left = saved && saved.d === today() && saved.c.length === items.length ? saved.c : items.map(N);
    function text(z) {
      if (z.q) {
        var out = z.pre ? '<div class="z-pre">' + z.pre + "</div>" : "";
        if (z.basmala) out += '<div class="z-pre">' + BASMALA + "</div>";
        for (var a = z.q[1]; a <= z.q[2]; a++) out += Q.t[z.q[0] - 1][a - 1] + ' <span class="ayah-no">﴿' + ar(a) + "﴾</span> ";
        return '<div class="z-text z-quran">' + out + "</div>";
      }
      return '<div class="z-text">' + (z.t || z[kind]) + "</div>";
    }
    var html = '<div class="tabs"><button data-k="m"' + (kind === "m" ? ' class="on"' : "") + '>الصباح</button><button data-k="e"' +
      (kind === "e" ? ' class="on"' : "") + ">المساء</button></div>" +
      // Order: as in the book, or by how many times each zikr is said.
      '<div class="z-sort"><span>الترتيب</span>' + [["book", "كما في الكتاب"], ["asc", "الأقل تكرارًا"], ["desc", "الأكثر تكرارًا"]].map(function (o) {
        return '<button data-o="' + o[0] + '"' + (o[0] === zOrder ? ' class="on"' : "") + ">" + o[1] + "</button>"; }).join("") + "</div>" +
      (items.some(function (z) { return z.q; }) ? '<button class="z-all" id="zAll">' + ic("aplay") + "استمع للآيات</button>" : "") +
      '<p class="hint z-progress"></p>';
    var order = items.map(function (z, i) { return i; });
    if (zOrder !== "book") order.sort(function (x, y) { return (zOrder === "asc" ? 1 : -1) * (N(items[x]) - N(items[y])) || x - y; });
    order.forEach(function (i) {
      var z = items[i];
      var ref = z.q ? "سورة " + Q.s[z.q[0] - 1][0] + (z.q[1] === z.q[2] ? " · الآية " + ar(z.q[1]) : "") : "";
      html += '<div class="zikr" data-i="' + i + '">' + text(z) +
        (z.note ? '<div class="z-note">' + z.note + "</div>" : "") + (z.fadl ? '<div class="z-fadl">' + z.fadl + "</div>" : "") +
        '<div class="z-foot"><span class="z-src">' + (ref || "رواه " + z.src) + "</span>" +
        (z.n >= 10 ? '<button class="z-nbtn" aria-label="تخصيص العدد">' + ic("edit") + "</button>" : "") +
        // Only the adhkar that are Quran ayahs are read aloud (by the chosen reciter); the others have no audio.
        (z.q ? '<button class="z-play" aria-label="استماع">' + ic("aplay") + "</button>" : "") + '<button class="z-count" aria-label="عدّ">' +
        '<b></b><small>من ' + ar(N(z)) + "</small></button></div></div>";
    });
    html += '<button class="continue z-reset" id="zReset">ابدأ العدّ من جديد</button>' +
      '<p class="about">المصدر: «حصن المسلم» لسعيد بن وهف القحطاني. الآيات من نص المصحف نفسه المستخدم في التطبيق.</p>';
    view.innerHTML = html;
    window.scrollTo(0, 0);
    var cards = [], prog = view.querySelector(".z-progress");
    view.querySelectorAll(".zikr").forEach(function (c) { cards[+c.dataset.i] = c; });
    view.querySelectorAll(".z-sort button").forEach(function (b) {
      b.onclick = function () { zOrder = b.dataset.o; save("azkarOrder", zOrder); var y = window.scrollY; route(); window.scrollTo(0, y); };
    });
    function paint(i) {
      cards[i].classList.toggle("done", left[i] === 0);
      cards[i].querySelector(".z-count b").textContent = left[i] === 0 ? "✓" : ar(left[i]);
    }
    function progress() {
      var done = left.filter(function (c) { return c === 0; }).length;
      prog.textContent = done === left.length ? "أتممت الأذكار، تقبّل الله منك." : "أتممت " + ar(done) + " من " + ar(left.length) + " · اضغط على الذكر لتعدّه";
      save(key, { d: today(), c: left });
    }
    for (var i = 0; i < cards.length; i++) paint(i);
    progress();
    view.querySelectorAll(".tabs button").forEach(function (b) {
      b.onclick = function () { history.replaceState(null, "", "#/azkar/" + b.dataset.k); route(); };
    });
    // On each card, not on #view: a listener on #view would outlive this screen and count again on the next visit.
    cards.forEach(function (c) { c.addEventListener("click", function (e) {
      // The verses of a Quranic zikr are recited by the chosen reciter (the same recordings as the mushaf).
      // The others are read by the phone's Arabic voice.
      if (e.target.closest(".z-play")) {
        if (allOn) allSet(false);
        var z = items[+c.dataset.i];
        if (z.q) { zikrSpeech.stop(); return player.playRange(z.q[0], z.q[1], z.q[2]); }
        player.stop(); return zikrSpeech.toggle(c, (c.querySelector(".z-text") || c).textContent);
      }
      if (e.target.closest(".z-nbtn")) return nPick(c);
      if (e.target.closest(".z-nset")) return;
      if (window.getSelection().toString()) return;
      var i = +c.dataset.i; if (left[i] === 0) return;
      left[i]--; paint(i); progress();
      if (navigator.vibrate) navigator.vibrate(left[i] === 0 ? 60 : 15);
      // When a zikr is finished, bring the next unfinished one into view.
      if (left[i] === 0) for (var k = order.indexOf(i) + 1; k < order.length; k++) if (left[order[k]] > 0) { cards[order[k]].scrollIntoView({ behavior: "smooth", block: "center" }); break; }
    }); });
    // Choose how many times a 10/100 zikr is said: preset chips or any number, and «الأصلي» returns to the book's number.
    function nPick(c) {
      var open = c.querySelector(".z-nset");
      if (open) return open.remove();
      var i = +c.dataset.i, z = items[i], g = window.AZKAR.indexOf(z), cur = N(z);
      var opts = [1, 3, 7, 10, 33, 50, 100, 200, 300, 500, 1000].filter(function (v) { return v !== z.n; });
      var box = document.createElement("div");
      box.className = "z-nset";
      box.innerHTML = '<span>عدد مرات الذكر</span><div class="z-nopts"><button data-v="' + z.n + '"' + (cur === z.n ? ' class="on"' : "") + "><span>الأصلي</span> " + ar(z.n) + "</button>" +
        opts.map(function (v) { return '<button data-v="' + v + '"' + (v === cur ? ' class="on"' : "") + ">" + ar(v) + "</button>"; }).join("") + "</div>" +
        '<div class="z-nown"><input class="input" type="number" inputmode="numeric" min="1" max="10000" placeholder="عدد آخر"><button class="continue">حفظ</button></div>';
      c.querySelector(".z-foot").before(box);
      function set(v) {
        v = Math.max(1, Math.min(10000, Math.round(v) || 0)); if (!v) return;
        if (v === z.n) delete custom[g]; else custom[g] = v;
        save("azkarN", custom);
        left[i] = v; c.querySelector(".z-count small").textContent = "من " + ar(v);
        box.remove(); paint(i); progress();
      }
      box.querySelectorAll(".z-nopts button").forEach(function (b) { b.onclick = function () { set(+b.dataset.v); }; });
      var inp = box.querySelector("input");
      box.querySelector(".z-nown button").onclick = function () { set(+inp.value); };
      inp.onkeydown = function (e) { if (e.key === "Enter") set(+inp.value); };
    }
    // Listen to all: every zikr in the order shown, each repeated its number of times, then the next one by itself.
    var allBtn = document.getElementById("zAll") || document.createElement("button"), allOn = false;
    function allSet(on) {
      allOn = on; allBtn.classList.toggle("on", on);
      allBtn.innerHTML = ic(on ? "astop" : "aplay") + (on ? "إيقاف الاستماع" : "استمع للآيات");
      if (!on) { view.querySelectorAll(".zikr.speaking").forEach(function (x) { x.classList.remove("speaking"); }); }
    }
    function playAt(pos) {
      view.querySelectorAll(".zikr.speaking").forEach(function (x) { x.classList.remove("speaking"); });
      if (!allOn || !document.body.contains(allBtn)) return;
      if (pos >= order.length) return allSet(false);
      // Each zikr as many times as it is still to be said (or its full number if already done), counting down as it goes.
      var i = order[pos], z = items[i], c = cards[i], reps = left[i] > 0 ? left[i] : N(z), nx = function () { playAt(pos + 1); };
      function said(k) { if (!cards[0] || !cards[0].isConnected) return; if (left[i] > 0) { left[i] = Math.max(0, left[i] - k); paint(i); progress(); } }
      c.scrollIntoView({ behavior: "smooth", block: "center" });
      if (z.q) { zikrSpeech.stop(); c.classList.add("speaking"); player.playRange(z.q[0], z.q[1], z.q[2], reps, nx, function () { said(1); }); return; }
      nx();   // no audio for adhkar that are not ayahs
    }
    allBtn.onclick = function () {
      if (allOn) { allSet(false); zikrSpeech.stop(); player.stop(); return; }
      allSet(true); playAt(0);
    };
    document.getElementById("zReset").onclick = function () {
      left = items.map(N);
      for (var k = 0; k < cards.length; k++) paint(k);
      progress(); window.scrollTo(0, 0);
    };
  }

  // ---------- رمضان ----------
  // Days until / left in Ramadan by the Umm al-Qura calendar: {now, startStr, days, start (Date)}.
  function ramadanInfo() {
    var d = new Date(), h = hijri(d), i;
    if (!h) return null;
    if (h.month === 9) {
      var left = 0; for (i = 0; i < 31; i++) { var x = hijri(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)); if (x.month !== 9) break; left++; }
      return { now: true, startStr: todayStr(), days: left, start: d, dayOf: h.day };
    }
    for (i = 1; i < 390; i++) {
      var t = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i), y = hijri(t);
      if (y.month === 9 && y.day === 1) {
        var n = 0; for (var j = 0; j < 31; j++) { if (hijri(new Date(t.getFullYear(), t.getMonth(), t.getDate() + j)).month !== 9) break; n++; }
        return { now: false, startStr: t.getFullYear() + "-" + (t.getMonth() + 1) + "-" + t.getDate(), days: n, start: t, inDays: i };
      }
    }
    return null;
  }
  function ramadanHtml() {
    var r = ramadanInfo(), k = load(edKey("khatma"), null);
    if (!r || (k && k.ramadan)) return "";
    return '<div class="rm-card">' + ic("moon") + "<div><b>" + (r.now ? "ختمة رمضان: باقي " + ar(r.days) + " يوم" : "ختمة رمضان") + "</b><small>" +
      (r.now ? "ورد كل يوم حوالي " + ar(Math.round((Q.last - Q.first + 1) / r.days)) + " صفحة حتى آخر رمضان." : "رمضان بعد " + ar(r.inDays) + " يوم (" + r.start.toLocaleDateString("ar-EG", { day: "numeric", month: "long" }) + ")، الخطة " + ar(r.days) + " يوم تبدأ أوله.") +
      '</small></div><button id="kRamadan">' + (k ? "استبدل الخطة" : "ابدأ") + "</button></div>";
  }

  // ---------- المراجعة (5.13 P2.6, was متابعة الحفظ) ----------
  // q.hifzLog = {surah: {m: "Y-M-D" memorised, r: "Y-M-D" last revised}}. The one revised longest ago comes up for revision.
  function hifzLogData() { return load("hifzLog", {}); }
  // 5.15c item 3: «السور المراجعة» q.hzRev {surah: {m, r, iv, score}}, apart from the memorised list q.hifzLog. The first
  // time (no q.hzRev yet) it starts as a copy of q.hifzLog, so the review dates kept until 5.15b carry over.
  function hzRevData() {
    var R = load("hzRev", null);
    if (!R) { R = hifzLogData(); save("hzRev", R); }
    return R;
  }
  window.hzRevData = hzRevData;   // QA
  function hifzSummary() { return "المراجعة واختبار الحفظ"; }   // 5.13 P2.10: no numbers outside More › Stats
  // Sprint 4 (#51): spaced review by rub' al-hizb (240 units, Q.h), not by surah: a long surah no longer swells the ward and a pass on
  // one quarter does not postpone the rest. q.hzSched = {unit id (rub index, or "s<n>" for a short surah, 5.31): {r: "Y-M-D" last review, iv: days, res: last score, lp: lapses, piv: gap before the
  // last lapse}}, written only by hzRecord (and the one-time fill from q.hzRev in hzSchedData). Ladder 1, 3, 7, 14, 30: the cap is a monthly
  // cycle for everything memorised. ow: 1 = it was due and its last result is below the mark, so it stays in the ward of that day.
  var HZ_LADDER = [1, 3, 7, 14, 30], HZ_PASS = 80;
  // 5.57: the user's mastery mark (q.hzPass, default 85). It decides only the next date and whether a due unit leaves today's ward; the map colours,
  // the surah lists and the entries already written keep HZ_PASS
  var HZ_MARKS = [80, 85, 90, 95];
  function hzMark() { var v = +load("hzPass", 85); return HZ_MARKS.indexOf(v) >= 0 ? v : 85; }
  function hzFloorStep(x) { var r = 1; HZ_LADDER.forEach(function (v) { if (v <= x) r = v; }); return r; }
  // the rub' an ayah (index in the whole Quran) falls in, from the 240 starts
  var RUBOF = null;
  function rubOf(i) {
    if (!RUBOF) { RUBOF = []; for (var k = 0; k < 240; k++) for (var x = rubIdx(k), e = rubIdx(k + 1); x < e; x++) RUBOF[x] = k; }
    return RUBOF[i];
  }
  // pages (current edition) a rub' covers
  function hzRubPages(k) { var a = gAy(rubIdx(k)), b = gAy(rubIdx(k + 1) - 1), r = []; for (var p = pageOf(a[0], a[1]); p <= pageOf(b[0], b[1]); p++) r.push(p); return r; }
  // the new entry after a pass of score p on a rub' (e = its entry or null; age = days since e.r, default from e.r); null = not added (a rub' joins
  // on its first pass, from 80). mk = hzMark(). >= 90 (or mk if higher): the next step above max(gap, real age) (a late pass counts the longer time);
  // from mk: same gap; < mk: 1 day and a lapse, and a due unit stays in today's ward (ow);
  // 5.58: a 1-day gap goes to 3 from mk (the mark is reached, so not every day); a pass before half of the gap has passed does not lengthen it;
  // f = the days in a row it was below mk (hzStuck).
  // first pass after a lapse: half the gap before it (not back to zero); a second pass the same day is not spacing, so no step
  function hzNextIv(e, p, age) {
    var t = todayStr(), mk = hzMark(), up = Math.max(90, mk);
    // a new unit below the mark still joins, due tomorrow: with no entry the rv fill (hzSchedData) would give it 7 days
    if (!e) return p >= up ? { r: t, iv: 3, res: p, lp: 0 } : p >= HZ_PASS ? { r: t, iv: 1, res: p, lp: 0 } : null;
    var iv = e.iv || 1, lp = e.lp || 0, piv = e.piv, r0 = e.r || e.m;
    if (age == null) age = parseDay(t) - parseDay(r0);
    var ow = p < mk && (e.ow || age >= iv);
    if (p < mk) { if (iv > 1) piv = iv; lp++; iv = 1; }
    else if (r0 === t) { /* same day */ }
    else if (iv === 1 && piv) { iv = hzFloorStep(Math.max(3, piv / 2)); piv = 0; }
    else if (age * 2 < iv) iv = Math.min(iv, 30);   // too early to prove a longer gap
    else if (iv === 1 && p < up) iv = 3;
    else if (p >= up) { var m = Math.max(iv, age); iv = 30; for (var i = 0; i < HZ_LADDER.length; i++) if (HZ_LADDER[i] > m) { iv = HZ_LADDER[i]; break; } }
    var n = { r: t, iv: iv, res: p, lp: lp }; if (piv) n.piv = piv; if (ow) n.ow = 1; if (p < mk) n.f = r0 === t && e.f ? e.f : (e.f || 0) + 1; return n;
  }
  window.hzNextIv = hzNextIv; window.hzRubOf = rubOf;   // QA
  function hzScoreOf(sc, s) { return sc[s] && sc[s].score != null ? sc[s].score : null; }
  // 5.31 scheduling units. Letters of an ayah = Arabic letters only (U+0621-063A, U+0641-064A, U+0671; no spaces, diacritics, tatweel or marks), counted
  // from Q.t. avg = all letters / 240 = the letters of an average rub'. Juz 1-27 are scheduled ONLY by rub' (unit id = the rub' index as a string, 216 units);
  // juz 28-30 ONLY by surah (surah >= 58: ONE unit "s<n>", one map square, 57 units; those juz have no rub' units, hzShort(s) = s >= 58). w = unit letters / avg (its weight in rub's).
  var HZ_P = null, HZ_SH = null, HZ_U = null, HZ_UB = null;
  function hzLetP() {
    if (HZ_P) return HZ_P;
    var re = /[ء-غف-يٱ]/g, P = [0];
    for (var s = 0; s < 114; s++) for (var a = 0; a < Q.s[s][3]; a++) { var m = Q.t[s][a].match(re); P.push(P[P.length - 1] + (m ? m.length : 0)); }
    return (HZ_P = P);
  }
  function hzAvg() { return hzLetP()[6236] / 240; }
  function hzShortMap() {
    if (HZ_SH) return HZ_SH;
    HZ_SH = {};
    // 5.31: juz 1-27 go ONLY by rub', juz 28-30 (Al-Mujadila 58 .. An-Nas 114; juz 28 starts exactly at 58:1) ONLY by surah, whatever its length
    for (var s = 1; s <= 114; s++) HZ_SH[s] = s >= 58;
    return HZ_SH;
  }
  // the units in mushaf order: {id, kind "r"|"s", s0, a0, s1, a1 (range), n (ayat), w, juz, rub (rub' index of the first ayah), st (index of the first ayah)}
  function hzUnits() {
    if (HZ_U) return HZ_U;
    var P = hzLetP(), avg = hzAvg(), sh = hzShortMap(), U = [], A = ayStart();
    for (var k = 0; k < 240; k++) {
      var s = Q.h[k][0], a = Q.h[k][1], f = null, l = null, n = 0, lt = 0;
      for (var i = rubIdx(k), e = rubIdx(k + 1); i < e; i++) {
        if (!sh[s]) { if (!f) f = [s, a]; l = [s, a]; n++; lt += P[i + 1] - P[i]; }
        if (++a > Q.s[s - 1][3]) { s++; a = 1; }
      }
      if (f) U.push({ id: String(k), kind: "r", s0: f[0], a0: f[1], s1: l[0], a1: l[1], n: n, w: lt / avg, juz: Math.floor(k / 8) + 1, rub: k, st: gIdx(f[0], f[1]) });
    }
    for (var t = 1; t <= 114; t++) if (sh[t]) { var i0 = A[t - 1], r = rubOf(i0); U.push({ id: "s" + t, kind: "s", s0: t, a0: 1, s1: t, a1: Q.s[t - 1][3], n: Q.s[t - 1][3], w: (P[A[t]] - P[i0]) / avg, juz: Math.floor(r / 8) + 1, rub: r, st: i0 }); }
    U.sort(function (x, y) { return x.st - y.st; });
    HZ_UB = {}; U.forEach(function (u) { HZ_UB[u.id] = u; });
    return (HZ_U = U);
  }
  function hzUnit(id) { hzUnits(); return HZ_UB[id]; }
  // the "s:a" keys of the unit's ayat (a rub' unit skips short surahs lying inside its range)
  function hzUAyat(u) {
    if (u.ks) return u.ks;
    var ks = [], sh = hzShortMap();
    for (var s = u.s0; s <= u.s1; s++) {
      if (u.kind === "r" && sh[s]) continue;
      for (var a = s === u.s0 ? u.a0 : 1, hi = s === u.s1 ? u.a1 : Q.s[s - 1][3]; a <= hi; a++) ks.push(s + ":" + a);
    }
    return (u.ks = ks);
  }
  function hzUnitOf(s, a) { return hzShortMap()[s] ? "s" + s : String(rubOf(gIdx(s, a))); }
  function hzURange(u) { return [gIdx(u.s0, u.a0), gIdx(u.s1, u.a1)]; }
  function hzUPages(u) { var r = []; for (var p = pageOf(u.s0, u.a0), e = pageOf(u.s1, u.a1); p <= e; p++) r.push(p); return r; }
  window.hzShort = function (s) { return !!hzShortMap()[s]; }; window.hzUnits = hzUnits; window.hzAvg = hzAvg;   // QA
  // q.hzSched, with the idempotent fill from the old data (no flag; nothing old is deleted from hzRev / hifzLog / hifzAyat):
  // (1) 5.30 upgrade: an existing rub' key whose rub' holds short surahs copies its entry to each of those short-surah units that has no entry and
  //     whose surah is in hzRev (not nf) or has every ayah reviewed (rv); then a rub' key with no rub' unit is dropped.
  // (2) a short-surah unit with no entry takes its surah's hzRev entry (not nf): last review, gap = largest ladder step <= min(gap, 30), 1 if its
  //     score was < 80; else, with every ayah reviewed >= 80% (rv): the latest rv, gap 7.
  // (3) a rub' unit with no entry and >= 50% of its ayat in hzRev surahs (not nf) takes the older review and the smaller gap of those surahs; else
  //     the same rv rule. Short surahs no longer add up to fill a rub'.
  // (4) 5.58: a unit with no entry whose words were TESTED (>= HZ_COVER of them, over any number of sessions) with >= 80% of them right enters from
  //     the day of its last test: everything memorised is in the review. What was only heard (talqin has its own «أضِفه إلى مراجعتي») does not enter.
  //     A unit sent back to memorising (q.hzOut) is filled by this rule only, from its tests after that day.
  function hzSchedData(heardAyat) {   // heardAyat: q.hifzAyat when the caller has already parsed it
    var S = load("hzSched", {}), RV = hzRevData(), sc = load("hifzScores", {}), HA = heardAyat || load("hifzAyat", {}), U = hzUnits(), sh = hzShortMap(), ch = false, OUT = load("hzOut", {}), heard;
    var dstr = function (n) { var d = new Date(n * 864e5); return d.getUTCFullYear() + "-" + (d.getUTCMonth() + 1) + "-" + d.getUTCDate(); };
    var allRv = function (u) { var last = -1, ks = hzUAyat(u); for (var i = 0; i < ks.length; i++) { var h = HA[ks[i]]; if (!h || !h.rv) return -1; last = Math.max(last, parseDay(h.rv)); } return last; };
    Object.keys(S).forEach(function (key) {
      if (!/^\d+$/.test(key) || +key > 239) return;
      var k = +key, g0 = gAy(rubIdx(k)), g1 = gAy(rubIdx(k + 1) - 1);
      for (var s = g0[0]; s <= g1[0]; s++) {
        if (!sh[s] || S["s" + s]) continue;
        var r = RV[s], ok = r && !r.nf && (r.r || r.m);
        if (ok || allRv(HZ_UB["s" + s]) >= 0) { S["s" + s] = JSON.parse(JSON.stringify(S[key])); ch = true; }
      }
      if (!HZ_UB[key]) { delete S[key]; ch = true; }
    });
    // (0) 5.31: an "s<n>" key of a surah < 58 (s1, s52, ...) moves to the rub' units covering its ayat that have no entry (older r / smaller iv when
    //     several such keys feed one unit), then the key is dropped (idempotent; hzRev / hifzLog / hifzAyat untouched)
    var fresh = {};
    Object.keys(S).forEach(function (key) {
      var m = /^s(\d+)$/.exec(key), n = m ? +m[1] : 0;
      if (!n || n > 114 || HZ_UB[key]) return;
      var e = S[key], A = ayStart();
      for (var i = A[n - 1]; i < A[n]; i++) {
        var id = String(rubOf(i)); if (!HZ_UB[id]) continue;
        if (!S[id]) { S[id] = JSON.parse(JSON.stringify(e)); fresh[id] = 1; }
        else if (fresh[id]) { var c0 = S[id]; if (parseDay(e.r) < parseDay(c0.r)) c0.r = e.r; if ((e.iv || 1) < (c0.iv || 1)) c0.iv = e.iv; }
      }
      delete S[key]; ch = true;
    });
    heard = hzHeard(HA, function (k, e) { return hzTestDay(e) && !hzSentBack(k, e, OUT); });
    U.forEach(function (u) {
      if (S[u.id]) return;
      var h = heard[u.id], own = h && h.own >= HZ_COVER * hzUnitWords(u);   // tested by itself: its own words decide (rule 4), not its surah or the session's average
      if (own || OUT[u.id]) { /* only its new tests count: rule 4 */ }
      else if (u.kind === "s") {
        var e = RV[u.s0], r0 = e && !e.nf && (e.r || e.m);
        if (r0) {
          var sv = hzScoreOf(sc, u.s0), n = { r: r0, iv: sv != null && sv < HZ_PASS ? 1 : hzFloorStep(Math.min(e.iv || 7, 30)), lp: 0 };
          if (sv != null) n.res = sv; S[u.id] = n; ch = true; return;
        }
      } else {
        var ov = 0, c = null;
        for (var s = u.s0; s <= u.s1; s++) {
          var e2 = RV[s], q0 = e2 && !e2.nf && (e2.r || e2.m); if (sh[s] || !q0) continue;
          var sv2 = hzScoreOf(sc, s), iv = sv2 != null && sv2 < HZ_PASS ? 1 : hzFloorStep(Math.min(e2.iv || 7, 30));
          ov += (s === u.s1 ? u.a1 : Q.s[s - 1][3]) - (s === u.s0 ? u.a0 : 1) + 1;
          if (!c) c = { r: q0, iv: iv, res: sv2 };
          else { if (parseDay(q0) < parseDay(c.r)) c.r = q0; if (iv < c.iv) c.iv = iv; if (sv2 != null && (c.res == null || sv2 < c.res)) c.res = sv2; }
        }
        if (c && ov * 2 >= u.n) { var n2 = { r: c.r, iv: c.iv, lp: 0 }; if (c.res != null) n2.res = c.res; S[u.id] = n2; ch = true; return; }
      }
      var last = own || OUT[u.id] ? -1 : allRv(u); if (last >= 0) { S[u.id] = { r: dstr(last), iv: 7, lp: 0 }; ch = true; return; }
      var sc4 = h && h.n ? Math.round((h.n - h.bad) * 100 / h.n) : 0;   // as hzRecord: right / asked
      if (!h || sc4 < (OUT[u.id] ? hzMark() : HZ_PASS) || h.hw < HZ_COVER * hzUnitWords(u)) return;
      var d4 = hzUAyat(u).reduce(function (m, k) { var y = hzTestDay(HA[k]); return y ? Math.max(m, parseDay(y)) : m; }, -1);
      if (d4 >= 0) { S[u.id] = { r: dstr(d4), iv: sc4 >= Math.max(90, hzMark()) ? 3 : 1, res: sc4, lp: 0 }; ch = true;
        if (own && h.own < hzUnitWords(u)) S[u.id].pt = { d: dstr(d4), m: hzPartKnown(u, HA, {}, OUT[u.id]).m, b: OUT[u.id] || 0 };   // the rest of it is judged with these words (hzRecord0)
        if (OUT[u.id]) { delete OUT[u.id]; save("hzOut", OUT); } }
    });
    if (ch) save("hzSched", S);
    return S;
  }
  window.hzSchedData = hzSchedData;   // QA
  // the day of the last finished test of an ayah (entries from before 5.58 have only rv), "" = never tested
  function hzTestDay(h) { return (h && (h.t || h.rv)) || ""; }
  // the wrong words of an ayah of w words: as last marked, or (test) as its last test left it: reading it again by talqin does not turn a failed test into a pass
  function hzWrongIn(h, w, test) { return test && h.t ? Math.min(w, h.tb || 0) : h.ok === 0 ? Math.min(w, h.b > 0 ? h.b : 1) : 0; }
  // the words of an ayah of w words that its last test asked (a test hides 25 % to 100 % of them)
  function hzAskedIn(h, w) { return h.t && h.tw != null ? Math.min(w, h.tw) : w; }
  // the score of the tests of unit u, ayah by ayah (each by its last one), or null when under HZ_COVER of its words were tested
  function hzTestPct(u, HA) {
    var hw = 0, n = 0, bad = 0;
    hzUAyat(u).forEach(function (k) { var x = k.split(":"), h = HA[k], w = ayW(+x[0] * 1000 + +x[1]); if (hzTestDay(h)) { hw += w; n += hzAskedIn(h, w); bad += hzWrongIn(h, w, true); } });
    return n && hw >= HZ_COVER * hzUnitWords(u) ? Math.round((n - bad) * 100 / n) : null;
  }
  // the ayah k belongs to a unit sent back to memorising (q.hzOut) and was not tested on a later day: it is not memorised now
  function hzSentBack(k, h, OUT) {
    var x = k.split(":"), d = OUT[hzUnitOf(+x[0], +x[1])], y = d && hzTestDay(h);
    return !!d && !(y && parseDay(y) > parseDay(d));
  }
  // the legacy surah-level info (map colour of a surah with no rub' entry and no tested ayah)
  function hzDueInfo(e, sc) {
    var age = dayNum(new Date()) - parseDay(e.r || e.m), iv = e.iv || (sc != null && sc < HZ_PASS ? 1 : 7);
    return { age: age, iv: iv, due: age >= iv, over: age - iv };
  }
  // a test of the surah (q.hzRev, the «السور المراجعة» list) ended with score p: the same ladder, review date today
  function hzReviewed(e, p) {
    var n = hzNextIv({ r: e.r || e.m, iv: e.iv || 7, lp: 0 }, p);
    e.iv = n.iv; e.r = n.r; e.score = p;
  }
  window.hzDueInfo = hzDueInfo; window.hzReviewed = hzReviewed;   // QA
  // the due units (age >= gap), unsorted; d = days from today (for the alarms of the coming days). ratio = age / gap: a 1-day unit 2 days
  // late is more urgent than a 30-day one 2 days late. Items: {id, kind, k (rub' of the first ayah), s, a (first ayah), u (the unit), age, over, iv, sc, ratio}
  function hzIsDue(e, d) { return !!e.ow || dayNum(new Date()) + (d || 0) - parseDay(e.r) >= (e.iv || 1); }
  function hzDueList(d, S, every) {   // every: all the scheduled units, due or not
    var today = dayNum(new Date()) + (d || 0), out = [];
    hzUnits().forEach(function (u) {
      var e = S[u.id]; if (!e) return;
      var iv = e.iv || 1, age = today - parseDay(e.r);
      if (every || hzIsDue(e, d)) out.push({ id: u.id, kind: u.kind, k: u.rub, s: u.s0, a: u.a0, u: u, age: age, over: age - iv, iv: iv, sc: e.res != null ? e.res : null, ratio: e.ow ? Math.max(1, age / iv) : age / iv, lf: hzLeft(u, e) });
    });
    return out;
  }
  // the daily review ward. q.hzDaily = pages a day; 0 = auto: budget = ceil(sum of w over the scheduled units / 30) + 2 rub's (w = unit letters / an
  // average rub's letters, so a short surah costs a fraction of a rub'), units added in priority order while the summed w stays <= budget (always at
  // least one; the first unit that does not fit ends the list). The failed (gap 1) first, up to half the budget, then by ratio. What does not fit
  // waits for tomorrow, no penalty (late). With a pages budget (> 0) units are added while the pages counted so far are under it (a page shared
  // by two units counts once). per (pages, optional) replaces q.hzDaily: the programme's review station asks for prog.rev * 20 pages (#32 C5).
  // 5.58: the ward of today is chosen ONCE a day (hzDayIds) and stays until all of it is mastered: what was done leaves it, what was failed stays,
  // nothing late takes its place the same day. hzMore adds to it on request. The order: the failed (gap 1), up to half; then the 30-day limit
  // (hzMonthly); then by ratio. per / keep (the programme) and the coming days (d > 0) are computed, never kept.
  function hzWard(d, per, keep, S) {   // keep (optional, C12): a filter of the due items, the programme's review keeps the units in its scope only; S: the ledger, when the caller has it
    S = S || hzSchedData(); var all = hzDueList(d, S), n = per > 0 ? per : +load("hzDaily", 0) || 0, own = !(per > 0) && !keep;
    if (keep) all = all.filter(keep);
    if (d || !own || hzAsOf) {
      var k = hzWardPick(d, S, all, n, own, []);
      return { list: k.out, pages: k.pages, all: all.length, per: n, late: all.length - k.out.length, budget: k.cap, w: k.w };
    }
    var ids = hzDayIds(S, all, n), left = {}, pg = {}, w = 0;
    var list = hzDueList(0, S, 1).filter(function (x) { return ids.indexOf(x.id) >= 0 && !hzPassedToday(S[x.id]); });
    list.sort(function (a, b) { return ids.indexOf(a.id) - ids.indexOf(b.id); });
    list.forEach(function (x) { left[x.id] = 1; w += hzLeftW(x); hzLeftPages(x).forEach(function (p) { pg[p] = 1; }); });
    var wait = all.filter(function (x) { return ids.indexOf(x.id) < 0; });
    return { list: list, pages: Object.keys(pg).length, all: all.length, per: n, late: wait.length, over: wait.filter(function (x) { return x.over > 0; }).length, budget: hzBudget(S), w: w, done: ids.length - list.length };
  }
  // reviewed today and not below the mark (a unit below it keeps its parts, pt); a mark lowered later the same day counts at once
  function hzPassedToday(e) { return e.r === todayStr() && (!e.pt || e.res >= hzMark()); }
  // a unit recited in part weighs, and fills pages, by what is left of it
  function hzLeftW(x) { return x.lf ? x.u.w * x.lf.left.length / hzUAyat(x.u).length : x.u.w; }
  function hzLeftPages(x) { return x.lf ? x.lf.left.map(function (y) { var z = y.split(":"); return pageOf(+z[0], +z[1]); }) : hzUPages(x.u); }
  function hzBudget(S) { var W = 0; hzUnits().forEach(function (u) { if (S[u.id]) W += u.w; }); return Math.ceil(W / 30) + 2; }
  // q.hzDay = {d: the day, n: q.hzDaily it was chosen with, ids}. Another amount the same day: what was touched today stays, the rest is chosen again
  function hzDayIds(S, all, n) {
    var D = load("hzDay", null), t = todayStr(), same = D && D.d === t && D.ids.every(function (id) { return S[id]; });
    if (same && D.n === n && D.ids.length) return D.ids;
    var pre = same ? D.ids.filter(function (id) { return S[id].r === t || (S[id].pt && S[id].pt.d === t); }) : [];
    var ids = pre.concat(hzWardPick(0, S, all, n, true, pre).out.map(function (x) { return x.id; }));
    if (ids.length) save("hzDay", { d: t, n: n, ids: ids });
    return ids;
  }
  // chooses among the due units `all`; pre = the ids already in the ward (they fill it, and are not chosen again); own = with the 30-day limit
  function hzWardPick(d, S, all, n, own, pre) {
    var out = [], pg = 0, ws = 0, seen = {}, used = {}, cap = hzBudget(S), half = n ? Math.ceil(n / 2) : cap / 2, i;
    var add = function (x, w, pages) { used[x] = 1; ws += w; pages.forEach(function (p) { if (!seen[p]) { seen[p] = 1; pg++; } }); };
    pre.forEach(function (id) { var u = hzUnit(id); add(id, u.w, hzUPages(u)); });
    var full = function (x, lim) { return (out.length || pre.length) && (n ? pg >= lim : ws + hzLeftW(x) > lim); };
    var take = function (x) { out.push(x); add(x.id, hzLeftW(x), hzLeftPages(x)); };
    all = all.slice().sort(function (a, b) { return b.ratio - a.ratio || a.u.st - b.u.st; });
    for (i = 0; i < all.length; i++) { if (all[i].iv !== 1 || used[all[i].id]) continue; if (full(all[i], half)) break; take(all[i]); }
    if (own) {
      var M = hzMonthly(d, S, used), w0 = ws;
      if (!n) cap = Math.max(cap, Math.min(M.need + w0, cap * HZ_CATCH));   // after a long absence all of it is past 30 days: it comes back over some days, not in one
      M.list.forEach(function (x) { if (ws - w0 + hzLeftW(x) / 2 <= M.need + 1e-9 && !full(x, n || cap)) take(x); });   // half: a need of a tenth of a rub' does not bring a whole one early
    }
    for (i = 0; i < all.length; i++) { if (used[all[i].id]) continue; if (full(all[i], n || cap)) break; take(all[i]); }
    return { out: out, pages: pg, cap: cap, w: ws };
  }
  // the owner's rule: every memorised unit is reviewed within 30 days. need = the weight to review today so that no coming day has more than its
  // share (the units by their last day, over the days left); a monthly unit may come early for it, from HZ_EARLY days on
  var HZ_MONTH = 30, HZ_EARLY = 10, HZ_CATCH = 1.5;
  function hzMonthly(d, S, used) {
    var need = 0, sum = 0, L = hzDueList(d, S, 1).filter(function (x) { return !used[x.id] && x.age >= HZ_EARLY && (x.over >= 0 || x.iv >= HZ_MONTH); });
    L.sort(function (a, b) { return b.age - a.age || a.u.st - b.u.st; });
    L.forEach(function (x) { sum += hzLeftW(x); need = Math.max(need, sum / Math.max(1, HZ_MONTH - x.age)); });
    return { list: L, need: need };
  }
  // «أريد المزيد»: once today's ward is done, one more amount of what waits
  function hzMore() {
    var S = hzSchedData(), all = hzDueList(0, S), n = +load("hzDaily", 0) || 0, ids = hzDayIds(S, all, n);
    var more = hzWardPick(0, S, all.filter(function (x) { return ids.indexOf(x.id) < 0; }), n, false, []).out.map(function (x) { return x.id; });
    if (more.length) save("hzDay", { d: todayStr(), n: n, ids: ids.concat(more) });
    return more.length;
  }
  // the pages a day that keep the 30-day limit: the pages under review / 30, and half as much for the units with shorter gaps (measured: plans/diag/ward558)
  function hzEnough() {
    var S = hzSchedData(), pg = {}; hzUnits().forEach(function (u) { if (S[u.id]) hzUPages(u).forEach(function (p) { pg[p] = 1; }); });
    var c = Object.keys(pg).length; return { pages: c, day: Math.ceil(c / HZ_MONTH * 1.5) };
  }
  // below the mark on 3 days in a row: the reader is asked whether it stays in the review or goes back to memorising (q.hzOut; it returns by a passed test)
  var HZ_STUCK = 3;
  function hzStuck(e) { return !!e && (e.f || 0) >= HZ_STUCK; }
  function hzStuckSet(id, out) {
    var S = hzSchedData(), O = load("hzOut", {}); if (!S[id]) return;
    if (out) { O[id] = todayStr(); delete S[id]; save("hzOut", O); var D = load("hzDay", null); if (D && D.ids) { D.ids = D.ids.filter(function (x) { return x !== id; }); save("hzDay", D); } }
    else delete S[id].f;
    save("hzSched", S);
  }
  window.hzMore = hzMore; window.hzEnough = hzEnough; window.hzStuckSet = hzStuckSet;   // QA
  window.hzWard = hzWard;   // QA
  function hifzDue(d, S) { var w = hzWard(d, 0, null, S); return w.list.length ? { s: w.list[0].s, n: w.list.length, kind: w.list[0].kind } : null; }
  // 5.11 G6: the hifz test, the map and the log, one tap from each other (the test is the main tool)
  function hzNav(cur) {
    return '<nav class="z-sort hz-nav">' + [["#/hifztest", "اختبار الحفظ"], ["#/hifzmap", "خريطة الحفظ"], ["#/hifzlog", "المراجعة"]].map(function (x) {
      return '<a href="' + x[0] + '"' + (x[0] === cur ? ' class="on" aria-current="page"' : "") + ">" + x[1] + "</a>"; }).join("") + "</nav>" +
      (cur === "#/hifzlog" ? hzResumeBtn() : "");
  }
  // ---------- 5.13 P2.6: «المراجعة» ----------
  // A surah is memorised when the app heard 80% of its ayat right in tests (q.hifzAyat, ok = 1), never by a tap:
  // hzRecord puts it on the lists at 80%. Old marks of surahs with no tested ayah stay.
  // 5.58 (owner: the word is the unit of judgement): a surah is on «السور المراجعة» by its own words, never by one rub' of it. An entry a test wrote
  // (nf) counts once >= HZ_COVER of the surah's words were heard with >= 80% of them right; a mark from before 5.30 stays as it is
  // words of a unit sent back to memorising do not count, in both lists («السور المراجعة», «السور المحفوظة»)
  function hzSurahOn(s, e, HA) {
    if (!e) return false;
    var OUT = load("hzOut", {}), all = 0, hw = 0, n = 0, bad = 0, back = 0;
    if (!e.nf && !Object.keys(OUT).length) return true;
    for (var a = 1; a <= Q.s[s - 1][3]; a++) {
      var k = s + ":" + a, h = HA[k], w = ayW(s * 1000 + a); all += w;
      if (hzSentBack(k, h, OUT)) back += w;
      else if (hzTestDay(h)) { hw += w; n += hzAskedIn(h, w); bad += hzWrongIn(h, w, true); }   // tested, not only heard
    }
    if (!e.nf) return back <= (1 - HZ_COVER) * all;
    return hw >= HZ_COVER * all && (n - bad) * 100 >= HZ_PASS * n;
  }
  window.hzSurahOn = hzSurahOn;   // QA
  function hifzPct(s, HA) {
    var n = Q.s[s - 1][3], ok = 0, any = 0;
    for (var a = 1; a <= n; a++) { var h = HA[s + ":" + a]; if (h) { any++; if (h.ok) ok++; } }
    return { p: Math.floor(ok * 100 / n), any: any };
  }
  // 5.15b item 8 / 5.15c item 3: a whole-surah test p from «اختبار الحفظ» marks the surah memorised at 80% and takes
  // the mark off below (q.hifzLog, «السور المحفوظة»)
  function hzSetMemo(s, p) {
    var D = hifzLogData();
    if (p >= 80) D[s] = { m: (D[s] && D[s].m) || todayStr(), d: todayStr(), score: p };
    else if (D[s]) delete D[s];
    else return D;
    save("hifzLog", D); return D;
  }
  // a test from «المراجعة» with p on surah s: at 80% the surah is on «السور المراجعة» (q.hzRev); below it STAYS on the list
  // and comes back tomorrow (Sprint 2 #47: iv = 1); a surah on the list gets its next review date (hzReviewed)
  function hzSetRev(s, p) {
    var R = hzRevData();
    // nf: a surah added from 5.30 on never feeds the hzSched fill (only its tested rub's are scheduled, by hzRecord), else a pass on one
    // range of al-Baqarah would mark all its quarters as reviewed today
    if (p >= 80 && !R[s]) R[s] = { m: todayStr(), r: todayStr(), iv: 7, nf: 1 };
    if (R[s]) { hzReviewed(R[s], p); if (p < 80) R[s].iv = 1; }
    save("hzRev", R); return R;
  }
  // Sprint 2 #47/#49: the ONE place a finished session (word test, mushaf test, sard / random review) is recorded.
  // marks = {"s:a": true|false}, p = the session score 0..100. rv (the day the ayah was last reviewed with >= 80%) is written
  // only here. o = {rev: bool, memo: fn(s) -> whole surah covered, sp: {s: surah score}, bad: {"s:a": wrong words}, tw: {"s:a": tested words},
  // parts: the accumulator of a session recorded part by part (hzPartsAdd; the caller keeps it between the calls), last: its last part}
  function hzRecord(marks, p, o) {
    var d0 = hzAsOf; if (o && o.d) hzAsOf = o.d;   // o.d (a pend flushed on a later day): every date written below is that day
    var d = hzAsOf;
    try { return hzRecord0(marks, p, o); } finally { hzAsOf = d0; if (d) hzDayDrop(d); }
  }
  // 5.58: a result of an earlier day d recorded after today's ward was chosen: the units mastered then leave the ward
  function hzDayDrop(d) {
    var D = load("hzDay", null), S = load("hzSched", {}); if (!D || !D.ids || D.d === d) return;
    var ids = D.ids.filter(function (id) { return !(S[id] && S[id].r === d && !S[id].pt); });
    if (ids.length < D.ids.length) { D.ids = ids; save("hzDay", D); }
  }
  function hzRecord0(marks, p, o) {
    o = o || {};
    if (!hzAsOf) hzWard();   // 5.58: today's ward is chosen before this session changes the ledger
    var S = hzSchedData(), H = load("hifzAyat", {}), t = todayStr(), ss = {}, again = {}, OUT = load("hzOut", {});   // S first: the fill must not see this session's own rv; again: units with an ayah already tested today
    Object.keys(marks).forEach(function (k) {
      var h = H[k] || {}, n = hzAyatEntry(marks[k], o.bad && o.bad[k]);
      n.d = n.t = t;   // t: the day of its last finished test, whatever the score (rv: only from 80); tb: its wrong words in it, tw: its tested words when some were not hidden (as in hzTally)
      var x = k.split(":"), all = ayW(+x[0] * 1000 + +x[1]), tw = o.tw && o.tw[k] != null ? o.tw[k] : all;
      if (h.t === t) again[hzUnitOf(+x[0], +x[1])] = 1;
      if (!marks[k]) n.tb = Math.min(tw, o.bad && o.bad[k] != null ? o.bad[k] : tw);
      if (tw < all) n.tw = tw;
      Object.keys(h).forEach(function (f) { if (f !== "b" && f !== "tb" && f !== "tw" && !(f in n)) n[f] = h[f]; });   // an old wrong-word count never outlives a new mark
      if (p >= 80) n.rv = t;
      H[k] = n; ss[k.split(":")[0]] = 1;
    });
    save("hifzAyat", H);
    var pa = o.parts; if (pa) hzPartsAdd(pa, marks, o);
    // Sprint 4 #51 / 5.31: a NEW unit (a rub' unit or a short surah) is scheduled only if its marked ayat hold >= 50% of its words (3 ayat must not
    // postpone a whole quarter); its score = right words / tested words. 5.57: a unit already on the ledger keeps the last result of each ayah (pt)
    // and moves to its next date only when all of it is recited and the total reaches the mark; until then only its mastered ayat leave the ward
    var ses = pa ? { m: pa.m, o: { bad: pa.bad, tw: pa.tw } } : { m: marks, o: o }, units = hzTally(ses.m, ses.o), sch = false, wkR = [];
    hzKept = null;
    Object.keys(units).forEach(function (k) {
      var u = hzUnit(k), c = units[k]; if (!u || !c.tested) return;
      var full = hzUnitWords(u), half = c.cover * 2 >= full, base = S[k], was = pa && pa.u[k];
      // a later part of the session steps from the entry of before the session, not from what the earlier part wrote (unless it was changed since)
      if (was && JSON.stringify(S[k] || null) === JSON.stringify(was[1])) base = was[0] ? JSON.parse(JSON.stringify(was[0])) : undefined;
      if (!half && !base) return;
      // 5.58: judged by all that was recited of it, not by this session alone: the same words on one day give the same date, at once or in parts, in any order.
      // pt.b = the entry before today's first part (0: it had none, a day: it was sent back that day), used once the whole is recited, unless an ayah was repeated today (that is no spacing)
      var b0 = base && base.pt && base.pt.d === t && !again[k] ? base.pt.b : undefined, pt = base && hzPartOf(k, base, ses.m, ses.o);
      if (base && (b0 === 0 || typeof b0 === "string") && pt.cover >= full) { base = undefined; if (b0) OUT[k] = b0; }   // it came in today by a part of it: now all of it decides
      if (!base) pt = hzPartKnown(u, H, ses.m, OUT[k]);
      var whole = pt.cover >= full, mk = hzMark(), nx, pc = function (z) { return z.tested ? Math.round((z.tested - z.wrong) * 100 / z.tested) : 0; }, sc0 = pc(pt);
      if (!base) {
        nx = OUT[k] && (sc0 < mk || pt.cover < HZ_COVER * full) ? null : hzNextIv(null, sc0);   // sent back for being below the mark: it returns from the mark, by a test of the unit, not of a half
        if (nx && !whole) nx.pt = { d: t, m: pt.m, b: OUT[k] || 0 };
      } else if (whole && sc0 >= mk) nx = hzNextIv(b0 || base, sc0);
      else {
        var td = hzPartSum(pt.m, function (y) { return (H[y] || {}).t === t; });   // today's words: only they can be a failure of today
        var keep = td.cover < full && (td.cover * 2 < full || pc(td) >= mk);   // a part, not a weak half: the date stays
        if (!keep) sc0 = pc(td);
        nx = keep ? JSON.parse(JSON.stringify(base)) : hzNextIv(base, sc0);
        nx.pt = { d: t, m: pt.m };
        if (b0 !== undefined) nx.pt.b = b0;
        else if (!keep && base.r !== t && !again[k]) { nx.pt.b = JSON.parse(JSON.stringify(base)); delete nx.pt.b.pt; }
      }
      // C22: a unit the placement test brings in has no ledger entry, and a first score below 80 gives none: it still enters, due tomorrow
      if (!nx && !base && o.seed && o.seed.indexOf(k) >= 0) nx = { r: t, iv: 1, res: sc0, lp: 1 };
      // 5.58: the same for a unit tested from «المراجعة» (o.rvw): the weakest must come back too
      if (!nx && !base && o.rvw && !OUT[k]) nx = { r: t, iv: 1, res: sc0, lp: 1, f: 1 };
      if (nx) { S[k] = nx; sch = true; if (OUT[k]) { delete OUT[k]; save("hzOut", OUT); } }
      else if (!base && S[k]) { delete S[k]; sch = true; if (OUT[k]) save("hzOut", OUT); }   // an earlier part brought the unit in; the whole of it does not pass
      if (pa) pa.u[k] = [base || null, nx];
      if (nx && nx.pt && hzIsDue(nx, 0)) { var lf = hzLeft(u, nx); if (lf) hzKept = { ok: (hzKept && hzKept.ok) || lf.left.length < hzUAyat(u).length, weak: (hzKept && hzKept.weak) || lf.weak.length > 0 }; }
      if ((half || (base && whole)) && (!pa || o.last || c.cover >= full)) wkR.push([k, sc0]);   // the weak queue takes the unit's settled score, not a running one
    });
    if (sch) save("hzSched", S);
    // C25: the programme's weak queue (HZP.weakResult): one load / save per hzRecord, after the ledger above; callers reload hzProg afterwards (hzPendFlush does)
    if (wkR.length && window.HZP) {
      var WP = load("hzProg", null), tp = t.split("-").map(Number), tn = Math.floor(Date.UTC(tp[0], tp[1] - 1, tp[2]) / 864e5);   // todayStr() is not zero-padded: the engine takes a day number
      if (WP && WP.st === "on") { wkR.forEach(function (x) { WP = HZP.weakResult(WP, x[0], x[1], tn).prog; }); save("hzProg", WP); }
    }
    Object.keys(ss).forEach(function (x) {
      var s = +x, sp = o.sp && o.sp[x] != null ? o.sp[x] : p;
      if (sp >= 80) { if (o.rev) hzSetRev(s, sp); else if (o.memo && o.memo(x)) hzSetMemo(s, sp); }
      else {   // below 80: a review session keeps the surah on hzRev, due again tomorrow; a whole-surah test still takes it off hifzLog
        var R = hzRevData(); if (R[s]) { R[s].iv = 1; save("hzRev", R); }
        if (!o.rev && o.memo && o.memo(x)) hzSetMemo(s, sp);
      }
    });
    return H;
  }
  // 5.57: the word test records a session in parts of 10 ayat, too few each to reach half a rub'. pa = {d: day of the last part, m: marks,
  // bad, tw (as in hzRecord's o), u: {unit id: [entry before the session, entry it wrote]}}. A part done again replaces its ayat (not counted
  // twice); only the ayat and units this part touched are kept, so q.hifzTest stays small.
  var HZ_STALE_DAYS = 3;   // an accumulator left longer than this is another session
  function hzPartsAdd(pa, marks, o) {
    var ids = {}, unit = function (k) { var x = k.split(":"); return hzUnitOf(+x[0], +x[1]); };
    ["m", "bad", "tw", "u"].forEach(function (f) { pa[f] = pa[f] || {}; });
    Object.keys(marks).forEach(function (k) {
      ids[unit(k)] = 1;
      pa.m[k] = marks[k];
      if (!marks[k] && o.bad && o.bad[k] != null) pa.bad[k] = o.bad[k]; else delete pa.bad[k];
      if (o.tw && o.tw[k] != null) pa.tw[k] = o.tw[k]; else delete pa.tw[k];
    });
    Object.keys(pa.m).forEach(function (k) { if (!ids[unit(k)]) { delete pa.m[k]; delete pa.bad[k]; delete pa.tw[k]; } });
    Object.keys(pa.u).forEach(function (k) { if (!ids[k]) delete pa.u[k]; });
    pa.d = todayStr();
  }
  // the ayat of unit k recited since its last date: {m: {"s:a": [tested words, wrong words]}, cover, tested, wrong}. An ayah recited again replaces its result
  var HZ_PART_DAYS = 7;   // older parts are no longer fresh: the unit is asked whole again
  function hzPartFresh(e) { return !!(e.pt && dayNum(new Date()) - parseDay(e.pt.d) <= HZ_PART_DAYS); }
  function hzPartOf(k, e, marks, o) {
    var r = { m: hzPartFresh(e) ? JSON.parse(JSON.stringify(e.pt.m)) : {}, cover: 0, tested: 0, wrong: 0 };
    Object.keys(marks).forEach(function (y) {
      var x = y.split(":"); if (hzUnitOf(+x[0], +x[1]) !== k) return;
      var one = {}; one[y] = marks[y]; var c = hzTally(one, o)[k]; r.m[y] = [c.tested, c.wrong];
    });
    r = hzPartSum(r.m); return r;
  }
  // the sums of {"s:a": [tested words, wrong words]}; only(y): of these ayat alone
  function hzPartSum(m, only) {
    var r = { m: m, cover: 0, tested: 0, wrong: 0 };
    Object.keys(m).forEach(function (y) { if (only && !only(y)) return; var x = y.split(":"); r.cover += ayW(+x[0] * 1000 + +x[1]); r.tested += m[y][0]; r.wrong += m[y][1]; });
    return r;
  }
  // the same for a unit not on the ledger: this session's ayat (marks) and the last tests of its other ayat; out = the day it was sent back: older tests do not count
  function hzPartKnown(u, H, marks, out) {
    var m = {};
    hzUAyat(u).forEach(function (y) {
      var h = H[y]; if (!h || !h.t || !(y in marks) && out && parseDay(h.t) <= parseDay(out)) return;
      var x = y.split(":"), w = ayW(+x[0] * 1000 + +x[1]); m[y] = [hzAskedIn(h, w), hzWrongIn(h, w, true)];
    });
    return hzPartSum(m);
  }
  // what is left of a unit recited in part: left = its ayat not mastered yet, weak = those of them recited below the mark; null = all of it
  function hzLeft(u, e) {
    if (!e || !hzPartFresh(e)) return null;
    var mk = hzMark(), weak = [], left = hzUAyat(u).filter(function (y) {
      var r = e.pt.m[y]; if (!r) return true;
      if ((r[0] - r[1]) * 100 >= mk * r[0]) return false;
      weak.push(y); return true;
    });
    return left.length ? { left: left, weak: weak } : null;
  }
  // the line after a session that leaves a due unit in the ward ("" = nothing left): the effort is kept
  var hzKept = null;   // set by hzRecord: {ok: some of it was mastered, weak: some of it was recited below the mark}
  function hzKeptLine() {
    return !hzKept ? "" : hzKept.ok && !hzKept.weak ? "جهدك محفوظ: ما أتقنتَه خرج من وردك، وما بقي ينتظرك."
      : hzKept.ok ? "جهدك محفوظ: ما أتقنتَه خرج من وردك، وما بقي ينتظرك، وأوّله ما تعثّرتَ فيه." : "جهدك محفوظ لا يضيع، وما تعثّرتَ فيه أوّل ما ينتظرك في وردك.";
  }
  // per unit of a session: cover = the words of its marked ayat, tested = the words actually tested (o.tw, else the whole ayah), wrong = of those
  function hzTally(marks, o) {
    var out = {};
    Object.keys(marks).forEach(function (k) {
      var x = k.split(":"), id = hzUnitOf(+x[0], +x[1]), c = out[id] = out[id] || { cover: 0, tested: 0, wrong: 0 };
      var all = ayW(+x[0] * 1000 + +x[1]), w = o.tw && o.tw[k] != null ? o.tw[k] : all;
      c.cover += all; c.tested += w;
      if (!marks[k]) c.wrong += Math.min(w, o.bad && o.bad[k] != null ? o.bad[k] : w);
    });
    return out;
  }
  // C11: one hzRecord per attempt. The programme keeps the attempt's result as p.day.pend (in q.hzProg, so it survives closing the app)
  // while an objection («قرأت بشكل صحيح») can still replace it; hzPendFlush writes it once, when the result is settled. (prog.pend is the engine's.)
  function hzPendSet(k, A, ms) {
    var p = load("hzProg", null); if (!p || !p.day) return;
    p.day.pend = { k: k, d: todayStr(), marks: A.marks, bad: A.bad, p: A.p, sp: A.sp, rev: k === "rev", ms: ms || [], sd: k === "rev" && p.day.ad && p.day.ad.length ? p.day.ad.slice() : undefined }; save("hzProg", p);
  }
  // C20: day.sl = today's stumbled ayat (keys «s:a»), for the closing screen. The last mark of an ayah decides: wrong adds it, right in a later attempt removes it.
  function hzSlipNote(D, marks) {
    var sl = D.sl || [];
    Object.keys(marks || {}).forEach(function (k) { var i = sl.indexOf(k); if (marks[k]) { if (i >= 0) sl.splice(i, 1); } else if (i < 0) sl.push(k); });
    D.sl = sl.slice(0, 60);
  }
  function hzPendFlush() {
    try {
      var s = localStorage.getItem("q.hzProg"); if (!s || s.indexOf('"pend":{') < 0) return;   // cheap check: parse only when something is pending
      var p = JSON.parse(s), e = p && p.day && p.day.pend; if (!e) return;
      hzRecord(e.marks, e.p, { bad: e.bad, rev: !!e.rev, sp: e.sp, d: e.d, seed: e.sd, memo: function (x) { return (e.ms || []).indexOf(+x) >= 0; } });
      p = load("hzProg", null); if (p && p.day) { if (e.d === todayStr()) hzSlipNote(p.day, e.marks); delete p.day.pend; save("hzProg", p); }
    } catch (e) {}
  }
  window.hzSetMemo = hzSetMemo; window.hzSetRev = hzSetRev; window.hzRecord = hzRecord; window.hzPendSet = hzPendSet; window.hzPendFlush = hzPendFlush;   // QA
  // No flush on visibilitychange / pagehide: going to the background (a call) must not settle an attempt the user may still object to.
  // day.pend is already in localStorage, and route() flushes it at the next app start.
  // test ranges: ayat by their place in the whole Quran (0..6235); quarters and halves from the 240 rub' al-hizb (QURAN.h)
  var AY0 = null;
  function ayStart() { if (!AY0) { AY0 = [0]; for (var i = 0; i < 114; i++) AY0.push(AY0[i] + Q.s[i][3]); } return AY0; }
  function gIdx(s, a) { return ayStart()[s - 1] + a - 1; }
  function gAy(i) { var A = ayStart(), s = 1; while (s < 114 && A[s] <= i) s++; return [s, i - A[s - 1] + 1]; }
  function rubIdx(k) { return k >= 240 ? 6236 : gIdx(Q.h[k][0], Q.h[k][1]); }
  function hzRange(c) {
    var j = (c.n - 1) * 8;
    if (c.k === "s") return [gIdx(c.s, 1), gIdx(c.s, Q.s[c.s - 1][3])];
    if (c.k === "a") { var n = Q.s[c.s - 1][3], a1 = Math.min(n, c.a1), a2 = Math.min(n, Math.max(a1, c.a2)); return [gIdx(c.s, a1), gIdx(c.s, a2)]; }
    if (c.k === "rb") return [rubIdx(c.n), rubIdx(c.n + 1) - 1];   // one rub' (the whole rub')
    if (c.k === "u") return hzURange(hzUnit(c.id));   // one scheduling unit (the review ward, 5.31)
    if (c.k === "g") return [c.i0, c.i1];   // ayat from index i0 to i1 (a map unit over two surahs)
    if (c.k === "j") return [rubIdx(j), rubIdx(j + 8) - 1];
    if (c.k === "jq") return [rubIdx(j + (c.q - 1) * 2), rubIdx(j + c.q * 2) - 1];
    if (c.k === "jh") return [rubIdx(j + (c.q - 1) * 4), rubIdx(j + c.q * 4) - 1];
    if (c.k === "mq") return [rubIdx((c.q - 1) * 60), rubIdx(c.q * 60) - 1];
    if (c.k === "mh") return [rubIdx((c.q - 1) * 120), rubIdx(c.q * 120) - 1];
    return [0, 6235];
  }
  function ayName(i) { var x = gAy(i); return Q.s[x[0] - 1][0] + " " + ar(x[1]); }
  // the places to test, in Quran order: in order, the whole range as one; at random, the app picks how many places (more
  // for a bigger range: up to one per 30 ayat, at most 10, at least half of that) and each place is 3–12 ayat, no overlap
  // 5.15 S2: the ayat of the range last heard wrong (q.hifzAyat ok = 0), by their place in the Quran
  function hzWrong(R) {
    var HA = load("hifzAyat", {}), W = [];
    Object.keys(HA).forEach(function (k) { if (HA[k] && HA[k].ok === 0) { var p = k.split(":"), i = gIdx(+p[0], +p[1]); if (i >= R[0] && i <= R[1]) W.push(i); } });
    return W.sort(function (a, b) { return a - b; });
  }
  window.hzWrong = hzWrong;   // QA
  // 5.23: mushaf lines a place of ayat i0..i1 (gIdx) covers in the current edition: line pieces from Q.r (box = [page, x1, y1, x2, y2]),
  // pieces of one page with y within half a line height are one line, so ayat sharing a line count it once. 0 = no boxes (text mode)
  function hzLines(i0, i1) {
    if (!Q.r) return 0;
    var pg = {}, n = 0;
    for (var i = i0; i <= i1; i++) { var x = gAy(i), bs = Q.r[x[0] - 1] && Q.r[x[0] - 1][x[1] - 1]; (bs || []).forEach(function (b) { (pg[b[0]] = pg[b[0]] || []).push([b[2], b[4] - b[2]]); }); }
    Object.keys(pg).forEach(function (k) { var prev = -1e9; pg[k].sort(function (u, v) { return u[0] - v[0]; }).forEach(function (u) { if (u[0] - prev > 0.5 * u[1]) { n++; prev = u[0]; } }); });
    return n;
  }
  // lines on a full page by edition (measured on the boxes: median and p90 are 15 in kfgqpc, kfold, shamarly, harmain; the 12-line pages are
  // only surah starts); a place is at most half of it
  var HZ_LINES = { kfgqpc: 15, kfold: 15, shamarly: 15, harmain: 15 };
  function hzCap() { return (HZ_LINES[edition] || 15) / 2; }
  // an ayah range cut into places of at most half a page each (a longer single ayah stands alone)
  function hzSplit(a, b) {
    var out = [], st = a, cap = hzCap();
    while (st <= b) { var en = st; while (en < b && hzLines(st, en + 1) <= cap) en++; out.push([st, en]); st = en + 1; }
    return out;
  }
  // a place around each group of the ayat W (3 or fewer apart join one place), one ayah before and after, at least 3 ayat, inside R
  function hzAround(W, R) {
    var G = [];
    W.forEach(function (i) { var g = G[G.length - 1]; if (g && i - g[1] <= 3) g[1] = i; else G.push([i, i]); });
    return G.map(function (g) { var st = Math.max(R[0], g[0] - 1), en = Math.min(R[1], g[1] + 1);
      while (en - st < 2 && (st > R[0] || en < R[1])) { if (en < R[1]) en++; else st--; } return [st, en]; });
  }
  function hzParts(c) {
    var R = hzRange(c), len = R[1] - R[0] + 1;
    if (c.w === "x") {
      // «أخطائي بس»: a place around each group of wrong ayat (wrong ayat 3 or fewer apart join one place), one ayah
      // before and after, at least 3 ayat; at most 10 places (picked at random when there are more)
      var G = hzAround(hzWrong(R), R);
      while (G.length > 10) G.splice(Math.floor(Math.random() * G.length), 1);
      return G;
    }
    if (c.w !== "r") return [[R[0], R[1]]];
    if (len <= 3) return hzSplit(R[0], R[1]);
    // at random, a place lands on a wrong ayah 2 times in 3 (while there are wrong ayat not yet in a place)
    var mx = Math.max(1, Math.min(10, Math.ceil(len / 30))), mn = Math.ceil(mx / 2), want = mn + Math.floor(Math.random() * (mx - mn + 1)), P = [], W2 = hzWrong(R);
    for (var t = 0; t < 300 && P.length < want; t++) {
      var n = Math.min(len, 3 + Math.floor(Math.random() * 10)), st, en, wi = -1, free = W2.filter(function (i) { return P.every(function (x) { return i < x[0] || i > x[1]; }); });
      if (free.length && Math.random() < 2 / 3) { wi = free[Math.floor(Math.random() * free.length)]; st = Math.max(R[0], Math.min(R[1] - n + 1, wi - Math.floor(Math.random() * n))); }
      else st = R[0] + Math.floor(Math.random() * (len - n + 1));
      en = st + n - 1;
      // half-page cap: trim from the end while the wrong ayah stays inside, else from the start; a long ayah ends up alone
      while (en > st && hzLines(st, en) > hzCap()) { if (wi < 0 || en > wi) en--; else st++; }
      if (P.every(function (x) { return en < x[0] - 1 || st > x[1] + 1; })) P.push([st, en]);
    }
    return P.sort(function (x, y) { return x[0] - y[0]; });
  }
  window.hzTestInfo = function () { var T = hifz.test; return T ? { s: T.s, a: T.a, end: T.end, pc: T.pc, pn: T.pn, pt: T.pt, masked: (hifz.items || []).filter(function (k) { return !hifz.shown[k]; }) } : null; };   // QA: the running mushaf test (its first/last ayah, the next places, the ayat masked on the mounted page(s))
  window.hzParts = hzParts; window.hzLines = hzLines; window.hzCap = hzCap; window.hzTestStart = function (c, how, P) { hzResumeClear(); hzTestStart(c, how, P); };   // QA: starts at once, without the question about an unfinished test
  function hzTestStart(c, how, P0, cancel) {
    var plan = typeof P0 === "function" ? P0 : null, P = plan ? plan() : P0 || hzParts(c);
    if (!P.length) return toast("لا توجد آيات خاطئة في هذا المدى. جرّب «اختبار عشوائي» أو مدى آخر.");
    var rw = c.k === "u" || location.hash === "#/hifzlog" || hzFrom;   // 5.54 A5+A13: a review test (the reader may jump), computed before hzFrom is reassigned
    var from = location.hash === "#/hifzlog";
    hzAskLeave(function () {
      if (plan) P = plan();   // recording the unfinished test may have done a part of this one
      if (!P.length) { toast("لا توجد مراجعة مستحقة اليوم"); return route(); }
      hzTestBegin(P, how, rw, from, c.w === "r" || c.w === "x" || P0 ? P[0][1] - P[0][0] + 1 : 10, c.wd);
    }, cancel, c.wd === 2);
  }
  // P = the places [[first, last] ayah index]; rw = a review (the reader may jump); from = opened from «المراجعة»; n = ayat per part of the word test
  // wd = it is the daily ward or a row of it
  function hzTestBegin(P, how, rw, from, n, wd) {
    hzFrom = from; hzResumeClear();   // Sprint 2 #1/#35: a different test replaces the old resume
    var b = gAy(P[0][0]), e = gAy(P[0][1]), pc = P.slice(1), tot = P.length;
    if (how === "m") { hifzTestPages(b[0], b[1]); hifz.test.pl = P; hifz.test.rv = 1; hifz.test.rw = rw ? 1 : 0; hifz.test.wd = wd ? 1 : 0; hifz.test.end = e[0] + ":" + e[1]; hifz.test.pc = pc; hifz.test.pn = 1; hifz.test.pt = tot; if (tot > 1) toast(hzPlace(1, tot)); return; }
    var st = load("hifzTest", { lv: 25 });
    save("hifzTest", { lv: st.lv || 25, s: b[0], from: b[1], n: n || 10, end: P[0][1], acc: { h: 0, m: 0 }, pc: pc, pn: 1, pt: tot, pl: P });
    if (location.hash === "#/hifztest/" + b[0]) route(); else location.hash = "#/hifztest/" + b[0];
  }
  // the daily review ward as one mushaf test: each due unit a place, in Quran order (5.15 S1 / S7; rub' units since Sprint 4, short surahs 5.31)
  function hzWardTest() {
    var ids = function () { return hzWard().list.slice().sort(function (a, b) { return a.u.st - b.u.st; }).map(function (x) { return x.id; }); }, w = ids();
    if (!w.length) return toast("لا توجد مراجعة مستحقة اليوم");
    var way = load("hzWardWay", "o"), r = hzResumeGet();
    var start = function () { hzTestStart({ k: "u", id: w[0], w: way, wd: 2 }, "m", function () { return hzWardPlan(ids(), way); }); };
    if (!r || !hzSameWard(r)) return start();
    // the ward itself was left unfinished: it goes on from its place without a question (after days: the same question as «استئناف», and
    // «بداية جديدة» opens the whole of that ward again, the owner's choice)
    if (hzResumeAge(r) >= HZ_ASK_DAYS) return hzResumeAsk();
    var a = +(r.state.at || r.state.s + ":" + r.state.a).split(":")[1];
    hzResumeGo();
    toast(hzEn() ? "Continuing your review from ayah " + a : "نُكمل مراجعتك من الآية " + ar(a));
  }
  // an unfinished test that is the ward: started from it, and every ayah of its places belongs to a unit that is still due
  function hzSameWard(r) {
    var m = r.state, due = {}, P = m.pl || [];
    if (r.kind !== "m" || !m.wd || !P.length) return false;
    hzDueList(0, hzSchedData()).concat(hzWard().list).forEach(function (x) { due[x.id] = 1; });   // 5.58: the ward may hold a unit before its day
    return P.every(function (p) { for (var i = p[0], y; i <= p[1]; i++) { y = gAy(i); if (!due[hzUnitOf(y[0], y[1])]) return false; } return true; });
  }
  // 5.16 U2: «بالسرد» = each due unit whole (units that follow each other are one place); «عشوائي» = random parts (3–12 ayat, at most half a page)
  // inside each due unit, in Quran order. w = unit ids (a number = a rub' index) in Quran order
  function hzWardPlan(w, way) {
    var P = [], F = [], S = load("hzSched", {});   // F: the weak places of the units recited in part (5.57), asked first
    w.forEach(function (id) {
      var u = hzUnit(String(id)); if (!u) return;
      var lf = way !== "r" && hzLeft(u, S[u.id]);
      if (lf) {
        var ix = function (y) { var z = y.split(":"); return gIdx(+z[0], +z[1]); }, G = hzAround(lf.weak.map(ix), hzURange(u)); F = F.concat(G);
        lf.left.map(ix).forEach(function (i) {
          if (G.some(function (g) { return i >= g[0] && i <= g[1]; })) return;
          var q = P[P.length - 1]; if (q && q[1] + 1 === i) q[1] = i; else P.push([i, i]);
        });
        return;
      }
      if (way === "r") P = P.concat(hzParts({ k: "u", id: u.id, w: "r" }));
      else { var R = hzURange(u), l = P[P.length - 1]; if (l && l[1] + 1 === R[0]) l[1] = R[1]; else P.push(R); }
    });
    return F.concat(P);
  }
  window.hzWardTest = hzWardTest; window.hzWardPlan = hzWardPlan;   // QA
  function hzPlace(i, n) { return "الموضع " + ar(i) + " من " + ar(n); }
  // the mushaf test reached the end of a place: the next place opens (its page), the score goes on adding up
  // 5.15b item 3: the phone buzzes when a random test moves to its next place
  function hzPlaceBuzz() {
    window.__hzBuzz = (window.__hzBuzz || 0) + 1;
    try { if (window.AppBridge && AppBridge.buzzPattern) AppBridge.buzzPattern("70,90,70"); else if (navigator.vibrate) navigator.vibrate([70, 90, 70]); } catch (e) {}
  }
  function hifzNextPlace() {
    hzPlaceBuzz();
    var T = hifz.test, P = T.pc.shift(), b = gAy(P[0]), e = gAy(P[1]);
    T.s = b[0]; T.a = b[1]; T.end = e[0] + ":" + e[1]; T.fin = 0; T.all = 0; T.pn++; T.back = 0; T.at = null; hifz.ending = null;
    toast(hzPlace(T.pn, T.pt));
    var h = mode === "pages" ? "#/p/" + pageOf(b[0], b[1]) : "#/s/" + b[0] + "/" + b[1];
    if (location.hash === h) route(); else location.hash = h;
  }
  window.hzRange = hzRange;   // QA
  var hzFoldOpen = false, hzMemoOpen = false, htBadOpen = false, hzFrom = false;
  window.addEventListener("hashchange", function () { if (hzFrom && !/^#\/(p|s|hifztest)\//.test(location.hash) && location.hash !== "#/hifzlog") hzFrom = false; });
  window.hzFromState = function () { return hzFrom; }; window.hzFromSet = function (v) { hzFrom = v; };   // QA
  var HZ_K = [["s", "سورة"], ["j", "جزء"], ["a", "آيات من سورة"], ["jq", "ربع جزء"], ["jh", "نصف جزء"], ["mq", "ربع المصحف"], ["mh", "نصف المصحف"], ["all", "القرآن كله"]];
  // ---- 5.58 «المراجعة»: the card of today's ward, one row per unit; settings, free test and rules each open in a sheet ----
  var RV_PG = ["صفحة واحدة", "صفحتان", "صفحات", "صفحة"], RV_RB = ["ربع واحد", "ربعان", "أرباع", "ربعًا"], RV_SR = ["سورة واحدة", "سورتان", "سور", "سورة"], RV_AY = ["آية واحدة", "آيتان", "آيات", "آية"];
  function rvN(n, forms, word) { return hzEn() ? n + " " + word + (n === 1 ? "" : "s") : arCount(n, forms); }
  function rvSelect(id, label, items, v) {
    return '<select class="input" id="' + id + '" aria-label="' + label + '">' + items.map(function (x) { return '<option value="' + x[0] + '"' + (String(x[0]) === String(v) ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>";
  }
  // a row of connected buttons, one of them on; data = the data attribute that carries the value
  function rvGroup(cls, label, data, items, v) {
    return '<div class="rv-grp ' + cls + '" role="group" aria-label="' + label + '">' + items.map(function (x) { var on = String(x[0]) === String(v); return '<button type="button" data-' + data + '="' + x[0] + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : "") + ">" + x[1] + "</button>"; }).join("") + "</div>";
  }
  function rvRedraw() { var y = window.scrollY; showHifzLog(); window.scrollTo(0, y); }
  // A sheet over the page. It stays open while its settings change: draw() writes the body again and keeps the focus. Closes on ✕, a tap outside,
  // Back (qBack calls _dismiss), Escape, and when the screen changes (a test started from it).
  function rvSheet(opener, title, body, bind) {
    var d = el('<div class="dlg-back rv-back" id="rvSheet"><div class="dlg rv-sheet" role="dialog" aria-modal="true" aria-labelledby="rvT"><div class="rv-top"><h3 id="rvT">' + title + '</h3><button type="button" class="rv-ib rv-x" aria-label="إغلاق">' + ic("x") + '</button></div><div class="rv-body"></div></div></div>').firstChild, box = d.querySelector(".rv-body");
    function draw() {
      var a = document.activeElement, k = !box.contains(a) ? "" : a.id ? "#" + a.id : ["v", "w", "ww"].filter(function (x) { return a.dataset[x]; }).map(function (x) { return "[data-" + x + '="' + a.dataset[x] + '"]'; })[0];
      box.innerHTML = body(); if (bind) bind(box, draw);
      var f = k && box.querySelector(k); if (f) f.focus({ preventScroll: true });
    }
    function key(e) { var all = document.querySelectorAll(".dlg-back"); if (e.key === "Escape" && all[all.length - 1] === d) { e.preventDefault(); d._dismiss(); } }   // a question over the sheet closes first
    d._dismiss = function (e) {
      document.removeEventListener("keydown", key); window.removeEventListener("hashchange", d._dismiss); d.remove();
      var o = !(e && e.type === "hashchange") && document.getElementById(opener); if (o) o.focus({ preventScroll: true });
    };
    d.onclick = function (e) { if (e.target === d) d._dismiss(); };
    d.querySelector(".rv-x").onclick = function () { d._dismiss(); };
    document.addEventListener("keydown", key); window.addEventListener("hashchange", d._dismiss);
    draw(); document.body.appendChild(d); d.querySelector(".rv-x").focus({ preventScroll: true });
  }
  function rvSettings() {
    rvSheet("rvSet", "إعدادات الورد", function () {
      var way = load("hzWardWay", "o");
      return '<div class="rv-set"><h4>ورد المراجعة اليومي</h4>' + rvSelect("hzDaily", "ورد المراجعة اليومي", [[0, "تلقائي (يوزّع محفوظك على الشهر)"], [1, "صفحة واحدة"], [2, "صفحتين"], [3, "٣ صفحات"], [5, "٥ صفحات"], [10, "١٠ صفحات"], [20, "٢٠ صفحة"]], hzWard().per) +
        '<p class="hint">لا يُقطع الربع، فقد يزيد الورد قليلًا على ما اخترت.</p></div>' +
        '<div class="rv-set"><h4>نسبة الإتقان</h4>' + rvGroup("hz-pass", "نسبة الإتقان", "v", HZ_MARKS.map(function (v) { return [v, hzPct(v)]; }), hzMark()) +
        '<p class="hint hz-passh">إذا بلغتها انتقل الربع إلى موعده التالي، وإلا بقي في وردك وعاد إليك غدًا.</p>' +
        (hzMark() > 90 ? '<div class="hz-note warn hz-passw">التصحيح آلي وقد يخطئ، فلا ننصح بأكثر من ' + ar(90) + ".</div>" : "") + "</div>" +
        '<div class="rv-set"><h4>طريقة الاختبار</h4>' + rvGroup("hz-wway", "طريقة الاختبار", "ww", [["o", "بالسرد"], ["r", "اختبار عشوائي"]], way) +
        (way === "r" ? '<p class="hint hz-wrand">الاختبار العشوائي يسأل عن مواضع متفرقة. ولا يخرج الربع أو السورة من ورد اليوم حتى تُسمّع الآيات كلها، والأقرب لذلك «بالسرد».</p>' : "") + "</div>";   // until the random-test plan of 5.60: random parts never cover a whole unit
    }, function (box, draw) {
      var set = function (k, v) { save(k, v); rvRedraw(); draw(); };
      box.querySelector("#hzDaily").onchange = function () { set("hzDaily", +this.value); };
      box.querySelectorAll(".hz-pass button").forEach(function (b) { b.onclick = function () { set("hzPass", +b.dataset.v); }; });
      box.querySelectorAll(".hz-wway button").forEach(function (b) { b.onclick = function () { set("hzWardWay", b.dataset.ww); }; });
    });
  }
  // the test of any range the reader chooses (5.13 P2.6); the ward does not depend on it
  function rvFree() {
    var c = load("hzScope", { k: "s", s: 1, n: 1, q: 1, a1: 1, a2: 7, w: "o" });
    rvSheet("rvFree", "اختبار حر", function () {
      var L = hzRevData(), HA = load("hifzAyat", {}), surahs = [], juz = [], ays = [];
      for (var i = 1; i <= 114; i++) surahs.push([i, ar(i) + ". " + Q.s[i - 1][0] + (hzSurahOn(i, L[i], HA) ? " ✓" : "")]);
      for (var j = 1; j <= 30; j++) juz.push([j, "الجزء " + ar(j)]);
      if (c.k === "a") for (var a = 1; a <= Q.s[c.s - 1][3]; a++) ays.push([a, ar(a)]);
      var parts = c.k === "jq" || c.k === "mq" ? [[1, "الربع الأول"], [2, "الربع الثاني"], [3, "الربع الثالث"], [4, "الربع الرابع"]] : [[1, "النصف الأول"], [2, "النصف الثاني"]];
      if (c.q > parts.length) c.q = 1;
      var R = hzRange(c), nW = hzWrong(R).length;
      return '<section class="hz-card" id="hzCard"><div class="hz-row">' + rvSelect("hzK", "المدى", HZ_K, c.k) +
        (c.k === "s" || c.k === "a" ? rvSelect("hzS", "السورة", surahs, c.s) : "") +
        (c.k === "j" || c.k === "jq" || c.k === "jh" ? rvSelect("hzN", "الجزء", juz, c.n) : "") +
        (c.k === "jq" || c.k === "jh" || c.k === "mq" || c.k === "mh" ? rvSelect("hzQ", "الجزء من المدى", parts, c.q) : "") + "</div>" +
        (c.k === "a" ? '<div class="hz-row hz-ays"><span>من الآية</span>' + rvSelect("hzA1", "من الآية", ays, c.a1) + "<span>إلى</span>" + rvSelect("hzA2", "إلى الآية", ays, Math.max(c.a1, c.a2)) + "</div>" : "") +
        '<p class="hint hz-rng"><span>من</span> <b>' + ayName(R[0]) + "</b> <span>إلى</span> <b>" + ayName(R[1]) + "</b> · <span>" + ar(R[1] - R[0] + 1) + " آية</span></p>" +
        rvGroup("hz-way", "طريقة الاختبار", "w", [["o", "بالسرد"], ["r", "اختبار عشوائي"], ["x", "أخطائي فقط (" + ar(nW) + ")"]], c.w === "r" || c.w === "x" ? c.w : "o") +
        (c.w === "x" ? '<p class="hint">' + (nW ? "يكون الاختبار على الآيات التي أخطأت فيها سابقًا، مع آية قبلها وآية بعدها." : "لا توجد آيات خاطئة في هذا المدى بعد.") + "</p>" : "") +
        '<div class="hz-go"><button type="button" class="continue" id="hzGoM">' + ic("book") + ' على المصحف</button><button type="button" class="continue" id="hzGoW">' + ic("eyeoff") + " بالكلمات</button></div></section>";
    }, function (box, draw) {
      var put = function (k, v) { c[k] = v; if (k === "s") { c.a1 = 1; c.a2 = Math.min(7, Q.s[v - 1][3]); } save("hzScope", c); draw(); };
      [["hzK", "k"], ["hzS", "s"], ["hzN", "n"], ["hzQ", "q"], ["hzA1", "a1"], ["hzA2", "a2"]].forEach(function (x) {
        var e = box.querySelector("#" + x[0]); if (e) e.onchange = function () { put(x[1], x[1] === "k" ? this.value : +this.value); };
      });
      box.querySelectorAll(".hz-way button").forEach(function (b) { b.onclick = function () { put("w", b.dataset.w); }; });
      box.querySelector("#hzGoM").onclick = function () { hzTestStart(c, "m"); };
      box.querySelector("#hzGoW").onclick = function () { hzTestStart(c, "w"); };
    });
  }
  function rvRules() {
    rvSheet("rvHelp", "كيف يعمل الورد؟", function () {
      var m = hzMark(), up = Math.max(90, m), E = hzEn();
      return '<ul class="rv-rules">' + (E ? [
        "Each quarter has its own date: after 1, 3, 7, 14, then 30 days.",
        "At " + m + "% or more it moves to its next date. " + (up > m ? up + "% or more lengthens the gap; " + m + "% is enough for what was due every day." : "The gap then grows."),
        "Below " + m + "% it stays in today's review and comes back tomorrow. If many fall below it, they are spread over several days.",
        "Nothing you have memorised goes more than 30 days without review, as long as you finish your “Automatic” review each day.",
        "A surah joins “Reviewed surahs” once you have reviewed at least 80% of its words, with 80% or more correct."
      ] : [
        "لكل ربع موعد: بعد ١ ثم ٣ ثم ٧ ثم ١٤ ثم ٣٠ يومًا.",
        "إذا بلغت " + ar(m) + "٪ أو أكثر انتقل إلى موعده التالي. " + (up > m ? "و" + ar(up) + "٪ أو أكثر تُطيل الفاصل، ويكفي " + ar(m) + "٪ لما كان موعده كل يوم." : "ويطول الفاصل حينئذ."),
        "وما دون " + ar(m) + "٪ يبقى في ورد اليوم ويعود إليك غدًا، فإن كثر المتعثّر وُزّع على أيام.",
        "لا يمر على محفوظك أكثر من ٣٠ يومًا بلا مراجعة ما دمت تُتم وردك «التلقائي» كل يوم.",
        "تدخل السورة «السور المراجعة» إذا راجعت ٨٠٪ من كلماتها على الأقل، وكان الصواب ٨٠٪ أو أكثر."
      ]).map(function (t) { return "<li>" + t + "</li>"; }).join("") + "</ul>";
    });
  }
  // today's ward: how much is left, how much is done, one start button
  function rvCard(W) {
    var n = W.list.length, all = W.done + n, ns = W.list.filter(function (x) { return x.kind === "s"; }).length, nr = n - ns, E = hzEn(), S = load("hzSched", {}), h = "";
    if (n) {
      h = '<p class="rv-big hz-wsum"><b>' + (E ? rvN(W.pages, RV_PG, "page") + (W.done ? " left" : "") : (W.done ? "بقيت " : "") + rvN(W.pages, RV_PG)) + "</b><span>" + [nr && rvN(nr, RV_RB, "quarter"), ns && rvN(ns, RV_SR, "surah")].filter(Boolean).join(E ? " and " : " و") + "</span></p>";
      if (W.done) h += '<div class="rv-pr"><i role="progressbar" aria-label="' + (E ? "Today's review" : "ورد اليوم") + '" aria-valuemin="0" aria-valuemax="' + all + '" aria-valuenow="' + W.done + '"><u style="width:' + Math.round(100 * W.done / all) + '%"></u></i><small class="hz-wdone">' + (E ? W.done + " of " + all + " done" : "أتممتَ " + ar(W.done) + " من " + ar(all)) + "</small></div>";
      h += '<button type="button" class="rv-main" id="hzWardGo">' + ic("book") + "<span>" + (W.done ? "تابع المراجعة" : "ابدأ المراجعة") + "</span></button>" +
        (load("hzWardWay", "o") === "r" ? '<p class="rv-warn">اخترت «اختبار عشوائي»: لا يخرج الربع من الورد حتى تُسمَّع آياته كلها.</p>' : "");
    } else if (W.done) h = '<p class="rv-big ok hz-wall" role="status"><b>أتممتَ ورد اليوم ✓</b></p>' + (W.late ? '<button type="button" class="rv-sec" id="hzMoreGo">أريد المزيد</button>' : "");
    else h = '<p class="rv-big"><b>لا مراجعة اليوم</b><span>' + (Object.keys(S).length ? "لم يحن موعد شيء من محفوظك." : "اختبر ما تحفظه من «اختبار حر». يدخل الربع في وردك إذا بلغت ٨٠٪.") + "</span></p>";
    return '<section class="rv-card" aria-labelledby="rvH"><div class="rv-top"><h3 id="rvH">' + (E ? "Today's review" : "ورد اليوم") + '</h3><button type="button" class="rv-ib" id="rvSet" aria-label="إعدادات الورد">' + ic("tune") + "</button></div>" + h + "</section>";
  }
  // one row per due unit, in mushaf order; the whole row starts its test. Only what needs attention is written on it (the dates are on the hifz map)
  function rvRow(x) {
    var E = hzEn(), nm = Q.s[x.s - 1][0], t = x.kind === "s" ? "سورة " + nm : "الربع " + ar(x.k % 4 + 1) + " من الحزب " + ar(Math.floor(x.k / 4) + 1);
    var tag = x.lf ? (E ? rvN(x.lf.left.length, RV_AY, "ayah").replace("ayahs", "ayat") + " left" : "بقيت " + rvN(x.lf.left.length, RV_AY)) : x.sc != null && x.sc < hzMark() ? (E ? "last score " + x.sc + "%" : "آخر نتيجة " + ar(x.sc) + "٪") : "";
    return '<button type="button" class="rv-row" data-test="' + x.id + '"><span><b>' + t + "</b>" + (x.kind === "s" ? "" : "<small>" + (E ? "Surah " + hzSn(x.s) + " · from ayah " + x.a : "سورة " + nm + " · من الآية " + ar(x.a)) + "</small>") + "</span>" + (tag ? "<em>" + tag + "</em>" : "") + ic("left") + "</button>";
  }
  function rvLink(id, title, sub) { return '<button type="button" class="rv-row" id="' + id + '"><span><b>' + title + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</span>" + ic("left") + "</button>"; }
  // C14a: with a programme running, the due units inside its scope are reviewed in the session: one line above the list (hidden at 0)
  function hzProgLine() {
    var p = hzProgOn(), n = p ? hzDueSplit(p)[1] : 0;
    return n ? '<p class="hint hz-prog" id="hzProgLine">' + (hzEn() ? n + " of today's due items are in your programme; you will review them in your session." : ar(n) + " من المستحق اليوم في برنامج الحفظ، وستراجعها في مجلسك.") + "</p>" : "";
  }
  // 5.58: what is due and not in today's ward, and how much of it is past its day (not everything that waits is late)
  function hzWaitLine(W) {
    return !W.late ? "" : '<p class="rv-wait hz-late">' + (hzEn() ? "Waiting for the coming days: " + W.late + (W.over ? ", " + W.over + " of them late" : "") : "ينتظر الأيام القادمة: " + ar(W.late) + (W.over ? "، " + (W.over === 1 ? "منها واحد متأخر" : "منها " + ar(W.over) + " متأخرة") : "")) + "</p>";
  }
  // a chosen amount that cannot bring everything back within 30 days says so, with one tap to the amount that can
  function hzEnoughNote(per) {
    var N = per ? hzEnough() : null; if (!N || per >= N.day) return "";
    return '<div class="rv-al hz-enough"><span>وردك أقل مما يكفي لمراجعة محفوظك كله في ٣٠ يومًا.</span><button type="button" id="rvAuto">اجعله تلقائيًا</button></div>';
  }
  function hzStuckAsk(x) {
    var E = hzEn(), s = x.kind === "s";
    return '<div class="rv-stk hz-stk"><span>' + (E ? "This " + (s ? "surah" : "quarter") + " fell below the mark on " + HZ_STUCK + " or more review days in a row. What would you like to do?" : (s ? "تعثّرت هذه السورة" : "تعثّر هذا الربع") + " في " + ar(HZ_STUCK) + " أيام مراجعة متتالية أو أكثر. ماذا تريد؟") + "</span>" +
      '<div><button type="button" class="hm-tb" data-stk="' + x.id + '" data-o="0">يبقى في المراجعة</button><button type="button" class="hm-tb" data-stk="' + x.id + '" data-o="1">أعود إلى حفظه</button></div></div>';
  }
  function showHifzLog() {
    titleEl.textContent = "المراجعة";
    btnBack.hidden = false;
    var L = hzRevData(), HA = load("hifzAyat", {}), today = dayNum(new Date()), LT = load("lastTest", null), W = hzWard(), SC = load("hzSched", {});
    var rows = W.list.slice().sort(function (u, v) { return u.u.st - v.u.st; }).map(function (x) { return rvRow(x) + (hzStuck(SC[x.id]) ? hzStuckAsk(x) : ""); }).join("");
    var html = hzNav("#/hifzlog") + rvCard(W) + hzEnoughNote(W.per) + hzProgLine() + (rows ? '<div class="rv-rows rv-due">' + rows + "</div>" : "") + hzWaitLine(W) +
      (LT ? '<div class="tc-last"><div><b>' + ltLastLine(LT) + "</b><small>" + ltDay(LT.d) +
        (LT.miss && LT.miss.length ? " · " + ar(LT.miss.length) + " آية نسيتها" : "") + '</small></div><button class="continue" id="tcSend">' + ic("share") + " أرسل للمحفّظ</button></div>" : "") +
      '<div class="rv-rows">' + rvLink("rvFree", "اختبار حر", "سورة أو جزء أو آيات تختارها") + rvLink("rvHelp", "كيف يعمل الورد؟") + "</div>" +
      '<section><details class="hl-fold" id="hlFold"' + (hzFoldOpen ? " open" : "") + '><summary class="continue hl-sbtn">' + ic("check") + ' السور المراجعة</summary><ul class="hl-list">';
    for (var s = 1; s <= 114; s++) {
      var e = hzSurahOn(s, L[s], HA) ? L[s] : null, pc = hifzPct(s, HA);
      html += '<li data-s="' + s + '" class="' + (e ? "on" : "") + '"><span class="hl-n">' + ar(s) + "</span><b>" + Q.s[s - 1][0] + "</b>" +
        "<small>" + (pc.any ? hzPct(pc.p) : hzEn() ? Q.s[s - 1][3] + " verses" : ar(Q.s[s - 1][3]) + " آية") + (e ? " · " + hzAgeText(today - parseDay(e.r || e.m)) : "") + '</small><i class="hl-chk">' + (e ? "✓" : "") + "</i></li>";
    }
    view.innerHTML = '<div class="hl">' + html + "</ul></details></section></div>";
    document.getElementById("hlFold").ontoggle = function () { hzFoldOpen = this.open; };
    hzResumeBind();
    var on = function (id, f) { var b = document.getElementById(id); if (b) b.onclick = f; };
    on("hzWardGo", function () { hzWardTest(); });
    on("hzMoreGo", function () { hzMore(); syncAlarms(); rvRedraw(); });
    on("rvAuto", function () { save("hzDaily", 0); rvRedraw(); });
    on("tcSend", function () { teacherSend(); });
    on("rvSet", rvSettings); on("rvFree", rvFree); on("rvHelp", rvRules);
    view.querySelectorAll("[data-stk]").forEach(function (b) { b.onclick = function () {
      var out = b.dataset.o === "1"; hzStuckSet(b.dataset.stk, out); syncAlarms(); rvRedraw();
      toast(out ? "خرج من المراجعة، ويرجع إليها حين تبلغ نسبة الإتقان في اختباره" : "يبقى في المراجعة");
    }; });
    // 5.16 U1: a row starts the mushaf test on that unit at once, in the way chosen for the ward; the list of reviewed surahs is only to look at (5.15b)
    view.querySelectorAll("[data-test]").forEach(function (b) { b.onclick = function () { var way = load("hzWardWay", "o"); hzTestStart({ k: "u", id: b.dataset.test, w: way, wd: 1 }, "m", function () { return hzWardPlan([b.dataset.test], way); }); }; });   // data-test = the unit id (rub' index or s<n>)
  }

  // ---------- نسخة احتياطية ----------
  // Everything the app keeps (bookmarks, khatma, notes, sebha, settings...) as one JSON file to share / save, and back.
  var BK_SKIP = { "q.donate": 1, "q.donateV": 1, "q.donateId": 1, "q.modelConsent": 1, "q.keepN": 1, "q.keepAt": 1 };   // consent / donation state never travels in a backup file
  function bkCollect() {
    var keys = {};
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf("q.") === 0 && !BK_SKIP[k]) keys[k] = localStorage.getItem(k); } } catch (e) {}
    return keys;
  }
  function bkRestore(keys) {
    var n = 0; Object.keys(keys).forEach(function (k) { if (k.indexOf("q.") === 0 && !BK_SKIP[k]) { try { localStorage.setItem(k, keys[k]); n++; } catch (e) {} } });
    if (keepReady()) { keepSetN(keepN + 1); keepNow(); }   // the copy the user chose is the newest now
    return n;
  }
  window.QA_bk = { collect: bkCollect, restore: bkRestore };
  function exportBackup() {
    var data = { app: "quran-karim", v: 1, at: new Date().toISOString(), keys: bkCollect() };
    var json = JSON.stringify(data), d = new Date(), name = "quran-backup-" + d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate() + ".json";
    save("lastBackup", todayStr()); paintBk(); syncAlarms();
    try { if (window.AppBridge && AppBridge.shareFile) return AppBridge.shareFile(json, name); } catch (e) {}
    var a = document.createElement("a"); var u = URL.createObjectURL(new Blob([json], { type: "application/json" })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 10000);
  }
  function importBackup(file) {
    var r = new FileReader();
    r.onload = function () {
      var data; try { data = JSON.parse(r.result); } catch (e) { data = null; }
      if (!data || data.app !== "quran-karim" || !data.keys) return toast("هذا الملف ليس نسخة احتياطية من التطبيق");
      var n = bkRestore(data.keys);
      toast(window.LANG === "en" ? "Restored " + n + " settings and data entries, the app will reopen" : "استرجعت " + ar(n) + " إعداد وبيان، سيُفتح التطبيق من جديد");
      setTimeout(function () { location.hash = "#/"; location.reload(); }, 1200);
    };
    r.readAsText(file);
  }

  // S10 (5.18): «آخر نسخة من # يوم» in Settings, and a reminder 30 days after the last backup (q.bkRem, on by default;
  // the share sheet reaches Drive). No backup yet: the reminder counts from the first day the app was used.
  function bkDays() { var l = load("lastBackup", ""); return l ? dayNum(new Date()) - parseDay(l) : -1; }
  function paintBk() {
    var e = document.getElementById("bkAge"), c = document.getElementById("bkRem"), n = bkDays(); if (!e) return;
    e.textContent = n < 0 ? "لم تُنشئ نسخة احتياطية بعد" : n === 0 ? "آخر نسخة اليوم" : "آخر نسخة من " + ar(n) + " يوم";
    e.classList.toggle("bk-old", n < 0 || n >= 30); if (c) c.checked = load("bkRem", true);
  }
  function bkDue() {   // the day (dayNum) the backup reminder falls on, or -1 when it is off
    if (!load("bkRem", true)) return -1;
    var l = load("lastBackup", ""), first = load("firstDay", ""); if (!first) { first = todayStr(); save("firstDay", first); }
    return parseDay(l || first) + 30;
  }
  window.QA_bkDue = bkDue;
  document.getElementById("bkRem").onchange = function () { save("bkRem", this.checked); syncAlarms(); };
  paintBk(); setTimeout(paintKeep, 0);   // later: the month names it uses are defined further down
  document.getElementById("bkOut").onclick = exportBackup;
  document.getElementById("bkIn").onclick = function () { document.getElementById("bkFile").click(); };
  document.getElementById("bkFile").onchange = function () { if (this.files[0]) importBackup(this.files[0]); this.value = ""; };

  // ---------- مواقيت الصلاة (computed on the phone from the location, no internet) ----------
  // Standard astronomical formulas: the sun's declination and equation of time for the day, then the hour angle
  // at which the sun reaches each prayer's depression angle (Fajr / Isha) or shadow length (Asr).
  var PR_METHODS = {
    egypt: { n: "الهيئة المصرية العامة للمساحة", f: 19.5, i: 17.5 },
    makkah: { n: "أم القرى (مكة المكرمة)", f: 18.5, i: "90" },
    mwl: { n: "رابطة العالم الإسلامي", f: 18, i: 17 },
    karachi: { n: "جامعة العلوم الإسلامية بكراتشي", f: 18, i: 18 },
    isna: { n: "أمريكا الشمالية (ISNA)", f: 15, i: 15 },
    dubai: { n: "الإمارات (دبي)", f: 18.2, i: 18.2 },
    kuwait: { n: "الكويت", f: 18, i: 17.5 },
    qatar: { n: "قطر", f: 18, i: "90" }
  };
  var PRAYERS = [["fajr", "الفجر"], ["sunrise", "الشروق"], ["dhuhr", "الظهر"], ["asr", "العصر"], ["maghrib", "المغرب"], ["isha", "العشاء"]];
  function prayerTimes(date, lat, lon, method, hanafi) {
    var r = Math.PI / 180, m = PR_METHODS[method] || PR_METHODS.egypt;
    var y = date.getFullYear(), mo = date.getMonth() + 1, d = date.getDate();
    if (mo <= 2) { y--; mo += 12; }
    var A = Math.floor(y / 100), jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (mo + 1)) + d + 2 - A + Math.floor(A / 4) - 1524.5;
    var tz = -new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTimezoneOffset() / 60;
    function sun(t) {
      var D = jd - 2451545 + t / 24, g = (357.529 + 0.98560028 * D) * r, q = 280.459 + 0.98564736 * D;
      var L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r, e = (23.439 - 0.00000036 * D) * r;
      var RA = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / r / 15;
      return { dec: Math.asin(Math.sin(e) * Math.sin(L)), eqt: q / 15 - ((RA % 24) + 24) % 24 };
    }
    function fix(h) { return ((h % 24) + 24) % 24; }
    var noonUT = 12 - lon / 15, s0 = sun(noonUT), eq = s0.eqt;
    eq = ((eq + 12) % 24 + 24) % 24 - 12;
    var dhuhr = noonUT - eq + tz, la = lat * r;
    // Hours from noon until the sun is `angle` degrees below the horizon (negative angle = above).
    function T(angle, t) {
      var dec = sun(t).dec, c = (-Math.sin(angle * r) - Math.sin(dec) * Math.sin(la)) / (Math.cos(dec) * Math.cos(la));
      return c < -1 || c > 1 ? NaN : Math.acos(c) / r / 15;
    }
    function asrT() {
      var dec = s0.dec, a = Math.atan(1 / ((hanafi ? 2 : 1) + Math.tan(Math.abs(la - dec))));
      var c = (Math.sin(a) - Math.sin(dec) * Math.sin(la)) / (Math.cos(dec) * Math.cos(la));
      return Math.acos(Math.max(-1, Math.min(1, c))) / r / 15;
    }
    var out = {
      fajr: dhuhr - T(m.f, noonUT - 6), sunrise: dhuhr - T(0.833, noonUT - 6), dhuhr: dhuhr + 1 / 60,
      asr: dhuhr + asrT(), maghrib: dhuhr + T(0.833, noonUT + 6)
    };
    out.isha = typeof m.i === "string" ? out.maghrib + (+m.i) / 60 : dhuhr + T(m.i, noonUT + 6);
    // Far north in summer the sun may never get deep enough: use a seventh of the night instead.
    var night = 24 - (out.maghrib - out.sunrise);
    if (isNaN(out.fajr)) out.fajr = out.sunrise - night / 7;
    if (isNaN(out.isha)) out.isha = out.maghrib + night / 7;
    var res = {};
    PRAYERS.forEach(function (p) {
      var h = fix(out[p[0]]), mins = Math.round(h * 60);   // rounded to the minute, as printed calendars do
      res[p[0]] = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, mins);
    });
    return res;
  }
  function hm(dt) {
    var h = dt.getHours(), m = dt.getMinutes();
    return ar((h % 12 || 12) + ":" + (m < 10 ? "0" : "") + m) + (h < 12 ? " ص" : " م");
  }
  function prayerCfg() {
    var c = load("prayer", { method: "egypt", hanafi: false, adhan: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true } });
    c.voice = c.voice || {}; c.pre = c.pre || {};
    return c;
  }
  // Muezzin recordings shipped in android/res/raw/adhan_<id>.ogg; "alarm" = the phone's alarm tone, "silent" = notification only.
  var ADHAN_VOICES0 = [["makkah", "الحرم المكي (السعودية)"], ["malki", "حمدان المالكي (السعودية)"], ["zahrani", "منصور الزهراني (السعودية)"], ["qatami", "ناصر القطامي (السعودية)"],
    ["basit", "عبد الباسط عبد الصمد (مصر)"], ["menshawy", "محمد صديق المنشاوي (مصر)"], ["refaat", "محمد رفعت (مصر)"], ["afasy", "مشاري العفاسي (الكويت)"],
    ["chebae", "أذان الفجر، مالك شيبة (المغرب)"], ["alarm", "نغمة المنبّه في الهاتف"], ["silent", "إشعار بدون صوت"]];
  // Play build (NO_ADHAN_AUDIO): no recordings shipped, so only the phone alarm tone and silent remain.
  var ADHAN_VOICES = window.NO_ADHAN_AUDIO ? ADHAN_VOICES0.filter(function (x) { return x[0] === "alarm" || x[0] === "silent"; }) : ADHAN_VOICES0;
  function voiceOf(cfg, k) {
    var v = cfg.voice[k] || "makkah";
    return ADHAN_VOICES.some(function (x) { return x[0] === v; }) ? v : window.NO_ADHAN_AUDIO ? "alarm" : v;
  }
  function nextPrayer(loc, cfg) {
    var now = new Date(), t = prayerTimes(now, loc[0], loc[1], cfg.method, cfg.hanafi);
    for (var i = 0; i < PRAYERS.length; i++) if (PRAYERS[i][0] !== "sunrise" && t[PRAYERS[i][0]] > now) return { k: PRAYERS[i][1], at: t[PRAYERS[i][0]] };
    var tm = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return { k: "الفجر", at: prayerTimes(tm, loc[0], loc[1], cfg.method, cfg.hanafi).fajr };
  }
  function prayerTileText() {
    var loc = load("qiblaLoc", null);
    if (!loc) return "مواقيت الصلاة";
    var n = nextPrayer(loc, prayerCfg());
    // Name and time in their own elements: English translates each («الفجر» is also a surah name, so the joined line never matched).
    return "مواقيت الصلاة<small class=\"tile-sub\"><bdi>" + n.k + "</bdi> <bdi>" + hm(n.at) + "</bdi></small>";
  }
  function untilText(ms) {
    var m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60);
    return "بعد " + (h ? ar(h) + " س " : "") + ar(m % 60) + " د";
  }

  // ---------- reminders, prayer notifications and the widget: the phone keeps the next 30 days ----------
  var REM_DEF = { wird: { on: false, t: "20:00" }, m: { on: false, t: "06:30" }, e: { on: false, t: "16:30" }, kahf: { on: false, t: "09:00" }, fast: { on: false, t: "21:00" }, hifz: { on: false, t: "07:30" }, stat: { on: false, t: "22:30" }, goal: { on: false, t: "21:00" } };
  function remCfg() { var r = load("reminders", {}); Object.keys(REM_DEF).forEach(function (k) { if (!r[k]) r[k] = JSON.parse(JSON.stringify(REM_DEF[k])); }); return r; }
  // Hijri date (Umm al-Qura calendar, built into the phone's WebView).
  var HIJRI_EN = ["Muharram", "Safar", "Rabi' al-Awwal", "Rabi' al-Thani", "Jumada al-Ula", "Jumada al-Akhirah",
    "Rajab", "Sha'ban", "Ramadan", "Shawwal", "Dhu al-Qa'dah", "Dhu al-Hijjah"];
  function hijri(d) {
    try {
      var parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric" }).formatToParts(d), o = {};
      parts.forEach(function (x) { if (x.type !== "literal") o[x.type] = parseInt(x.value, 10); });
      // English month names come from our own list: the Android WebView's ICU has none for this calendar
      // and printed Gregorian ones with an era («June 15, 1448 BC» for 15 Jumada II 1448, 5.40).
      o.text = window.LANG === "en" ? o.day + " " + HIJRI_EN[o.month - 1] + " " + o.year + " AH"
        : new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(d);
      return o;
    } catch (e) { return null; }
  }
  // Why a day is a sunnah fast: Monday / Thursday, the white days (13-15), Arafah, Ashura.
  function fastOf(d) {
    var h = hijri(d), w = d.getDay(), why = [];
    if (!h || h.month === 9) return "";
    if (h.month === 12 && h.day === 9) why.push("يوم عرفة");
    if (h.month === 1 && (h.day === 9 || h.day === 10)) why.push(h.day === 10 ? "يوم عاشوراء" : "تاسوعاء");
    if (h.day >= 13 && h.day <= 15 && !(h.month === 12 && h.day === 13)) why.push("الأيام البيض");
    if (w === 1) why.push("الاثنين"); if (w === 4) why.push("الخميس");
    return why.join(" و");
  }
  function syncAlarms() {
    if (!window.AppBridge || !AppBridge.setAlarms) return;
    var ev = [], rc = remCfg(), cfg = prayerCfg(), loc = load("qiblaLoc", null), k = load(edKey("khatma"), null), base = new Date(), hp = majlisOn() ? load("hzProg", null) : null, HS = rc.hifz && rc.hifz.on ? hzSchedData() : null, loud = load("adhanLoud", false) ? 1 : 0;
    for (var d = 0; d < 30; d++) {
      var day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d);
      function at(t) { var p = t.split(":"); return new Date(day.getFullYear(), day.getMonth(), day.getDate(), +p[0], +p[1]).getTime(); }
      if (rc.m.on) ev.push({ at: at(rc.m.t), kind: "rem", title: "أذكار الصباح", text: "حان وقت أذكار الصباح، اضغط لتبدأ.", hash: "#/azkar/m" });
      if (rc.e.on) ev.push({ at: at(rc.e.t), kind: "rem", title: "أذكار المساء", text: "حان وقت أذكار المساء، اضغط لتبدأ.", hash: "#/azkar/e" });
      if (rc.kahf.on && day.getDay() === 5) ev.push({ at: at(rc.kahf.t), kind: "rem", title: "سورة الكهف", text: "من قرأ سورة الكهف يوم الجمعة أضاء له من النور ما بين الجمعتين. اضغط لتقرأها.", hash: "#/s/18/1" });
      if (rc.fast.on) { var tmr = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1), why = fastOf(tmr);
        if (why) ev.push({ at: at(rc.fast.t), kind: "rem", title: "صيام الغد", text: "غدًا يُستحب صيامه: " + why + ". لا تنسَ السحور.", hash: "#/prayer" }); }
      if (rc.hifz && rc.hifz.on) { var hd = hifzDue(d, HS); if (hd) ev.push({ at: at(rc.hifz.t), kind: "rem", title: "مراجعة الحفظ", text: (hd.kind === "s" ? "راجع اليوم سورة " : "راجع اليوم ربعًا من سورة ") + Q.s[hd.s - 1][0] + (hd.n > 1 ? " و" + ar(hd.n - 1) + " ربع/سورة أخرى" : "") + ".", hash: "#/hifzlog" }); }
      if (rc.stat && rc.stat.on) {
        var isToday = d === 0, sp = isToday ? dayPages(load("stats", {})[todayStr()]) : 0, sw = isToday ? wlSum(dayNum(base), 1) : [0, 0];
        ev.push({ at: at(rc.stat.t), kind: "rem", title: "قراءتك اليوم", hash: "#/khatma",
          text: sp ? "قرأت " + ar(sp) + " صفحة (" + ar(sw[0]) + " كلمة و" + ar(sw[1]) + " حرف). بكل حرف حسنة، والحسنة بعشر أمثالها." : "لم تقرأ اليوم بعد. صفحة واحدة قبل النوم؟" });
      }
      if (rc.goal && rc.goal.on && goalCfg().pages) {
        var gp = goalCfg().pages, gn = d === 0 ? todayPages() : 0;
        if (gn < gp) ev.push({ at: at(rc.goal.t), kind: "rem", title: "هدف القراءة", text: gn ? "بقي لك " + ar(gp - gn) + " صفحة وتحقق هدف اليوم." : "هدفك اليوم " + ar(gp) + " صفحة، هيا نبدأ؟", hash: "#/" });
      }
      if (rc.wird.on && k) ev.push({ at: at(rc.wird.t), kind: "rem", title: "ورد الختمة اليومي", text: "ورد اليوم في انتظارك، اضغط لتكمل من حيث توقفت.", hash: "#/khatma" });
      if (hp && hp.st === "on" && hp.rem && hp.rem !== "none" && hp.days && hp.days.indexOf(day.getDay()) >= 0) {   // #32 C7: the programme's majlis, on its days only (not while paused or ended)
        var hds = day.getFullYear() + "-" + ("0" + (day.getMonth() + 1)).slice(-2) + "-" + ("0" + day.getDate()).slice(-2), hat = at("07:00");
        if (hp.rem === "fajr" && loc) hat = prayerTimes(day, loc[0], loc[1], cfg.method, cfg.hanafi).fajr.getTime() + 36e5;
        if (hds >= hp.start && !(d === 0 && hp.day && hp.day.d === hds && hp.day.done)) ev.push({ at: hat, kind: "rem", title: "مجلس الحفظ", text: hp.nn ? "حان موعد مجلس الحفظ: اختبار محفوظك ومراجعته في انتظارك." : "حان موعد مجلس الحفظ: ورد اليوم في انتظارك.", hash: "#/talqin/p" });
      }
      if (hp && hp.st === "on" && hp.rem && hp.rem !== "none" && hp.ptNd) {   // C27b: the periodic test, a week before and the day before its expected date (hp.ptNd is written by hzSumWrite)
        var pz = hp.ptNd.split("-"), pdf = Math.round((Date.UTC(+pz[0], +pz[1] - 1, +pz[2]) - Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())) / 864e5);
        if (pdf === 7 || pdf === 1) {
          var pat = at("07:00"), pwh = hp.nn || !hp.ptJ ? (window.LANG === "en" ? "the sard cycle" : "دورة السرد") : (window.LANG === "en" ? "Juz' " + hp.ptJ : "الجزء " + ar(hp.ptJ));
          if (hp.rem === "fajr" && loc) pat = prayerTimes(day, loc[0], loc[1], cfg.method, cfg.hanafi).fajr.getTime() + 36e5;
          ev.push({ at: pat, kind: "rem", title: "الاختبار الدوري", hash: "#/talqin/p", text: window.LANG === "en" ? (pdf === 7 ? "A periodic test on what you have memorised is a week away. Review " : "Tomorrow is the periodic test. Review ") + pwh + "." : (pdf === 7 ? "بعد أسبوع اختبار دوري في محفوظك، راجع " : "غدًا الاختبار الدوري، راجع ") + pwh + "." });
        }
      }
      if (loc) {
        var t = prayerTimes(day, loc[0], loc[1], cfg.method, cfg.hanafi);
        PRAYERS.forEach(function (p) {
          if (p[0] === "sunrise") return;
          if (cfg.adhan[p[0]]) ev.push({ at: t[p[0]].getTime(), kind: "adhan", v: voiceOf(cfg, p[0]), loud: loud, title: "صلاة " + p[1], hash: "#/prayer",
            text: window.LANG === "en" ? "It is time for the " + T(p[1]) + " adhan" + (loc[2] ? " (" + T(loc[2]) + " time)" : "") + "." : "حان الآن موعد أذان " + p[1] + (loc[2] ? " حسب توقيت " + loc[2] : "") + "." });
          var pm = cfg.pre[p[0]]; if (pm) ev.push({ at: t[p[0]].getTime() - pm * 60000, kind: "rem", title: "باقي " + ar(pm) + " دقيقة على " + p[1], text: "أذان " + p[1] + " الساعة " + hm(t[p[0]]) + "، استعد للصلاة.", hash: "#/prayer" });
        });
      }
    }
    // S10: one backup reminder, 20:00 on the day 30 days after the last backup (late: today, or tomorrow after 20:00)
    var bd = bkDue();
    if (bd >= 0) { bd = Math.max(bd, dayNum(base) + (base.getHours() >= 20 ? 1 : 0)); var bt = new Date(bd * 864e5);
      ev.push({ at: new Date(bt.getUTCFullYear(), bt.getUTCMonth(), bt.getUTCDate(), 20, 0).getTime(), kind: "rem", title: "نسخة احتياطية",
        text: "مضى شهر دون نسخة احتياطية. اضغط واحفظها على Drive حتى لا تضيع علاماتك وحفظك.", hash: "#/backup" }); }
    // English: the notifications go straight to Android, past the page's translation, so translate them here (5.42).
    if (window.LANG === "en") ev.forEach(function (e) { e.title = T(e.title); e.text = T(e.text); });
    try { AppBridge.setAlarms(JSON.stringify(ev.filter(function (e) { return e.at > Date.now(); }))); } catch (e) {}
  }
  // Ayah of the day: from a list of well-known ayat that read complete on their own, picked by the date.
  var DAY_AYAT = [[2, 152], [2, 186], [2, 286], [3, 8], [3, 26], [3, 139], [3, 173], [3, 200], [7, 23], [9, 51], [11, 88], [13, 28], [14, 7], [15, 49],
    [16, 97], [17, 80], [18, 10], [20, 25], [20, 114], [21, 87], [23, 118], [25, 74], [28, 24], [29, 69], [33, 41], [33, 56], [39, 53], [40, 44], [40, 60],
    [42, 19], [49, 13], [50, 16], [51, 56], [55, 13], [57, 4], [59, 10], [64, 11], [65, 2], [65, 3], [94, 5], [94, 6], [2, 201], [2, 153], [3, 191], [6, 162],
    [8, 46], [12, 87], [14, 40], [17, 24], [24, 35], [26, 80], [27, 19], [35, 15], [39, 10], [46, 15], [67, 2], [71, 10], [73, 20], [93, 5], [103, 3]];
  function ayahOfDay(d) { return DAY_AYAT[Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5) % DAY_AYAT.length]; }
  function syncWidget() {
    if (!window.AppBridge || !AppBridge.setWidget) return;
    var lp = load(edKey("lastPage"), null), last = load("last", null), ayat = [], base = new Date(), cont, contHash;
    for (var d = 0; d < 30; d++) {
      var day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d), x = ayahOfDay(day);
      ayat.push({ d: day.getFullYear() + "-" + ("0" + (day.getMonth() + 1)).slice(-2) + "-" + ("0" + day.getDate()).slice(-2),
        t: Q.t[x[0] - 1][x[1] - 1] + " ﴿" + ar(x[1]) + "﴾", r: "سورة " + Q.s[x[0] - 1][0] + " · الآية " + ar(x[1]), h: "#/a/" + x[0] + "/" + x[1] });
    }
    if (mode === "pages" && lp) { cont = "أكمل القراءة · صفحة " + ar(lp); contHash = "#/p/" + lp; }
    else if (last) { cont = "أكمل القراءة · سورة " + Q.s[last[0] - 1][0]; contHash = "#/s/" + last[0] + "/" + last[1]; }
    else { cont = "ابدأ القراءة"; contHash = ""; }
    var loc = load("qiblaLoc", null), cfg = prayerCfg(), pr = [];
    if (loc) for (var pd = 0; pd < 3; pd++) { var dd = new Date(base.getFullYear(), base.getMonth(), base.getDate() + pd), tt = prayerTimes(dd, loc[0], loc[1], cfg.method, cfg.hanafi);
      PRAYERS.forEach(function (p) { if (p[0] !== "sunrise") pr.push({ at: tt[p[0]].getTime(), n: p[1], t: hm(tt[p[0]]) }); }); }
    var place = loc ? loc[2] || "" : "";
    // English: the widgets are drawn by Android, so their lines are translated here; "lang" tells the Java side (titles, empty states).
    if (window.LANG === "en") { cont = T(cont); place = T(place); ayat.forEach(function (a) { a.r = T(a.r); }); pr.forEach(function (p) { p.n = T(p.n); p.t = T(p.t); }); }
    try { AppBridge.setWidget(JSON.stringify({ ayat: ayat, cont: cont, contHash: contHash, prayers: pr, place: place, lang: window.LANG || "ar" })); } catch (e) {}
  }

  var prTimer = 0;
  function showPrayer() {
    clearInterval(prTimer);
    titleEl.textContent = "مواقيت الصلاة";
    btnBack.hidden = false;
    var loc = load("qiblaLoc", null), cfg = prayerCfg(), rc = remCfg(), opts = '<option value="">اختر مدينة…</option>';
    CITIES.forEach(function (c, i) { opts += '<option value="' + i + '">' + c[0] + "</option>"; });
    var html = '<div class="pr">', open = showPrayer.open || "";
    if (loc) {
      var now = new Date(), t = prayerTimes(now, loc[0], loc[1], cfg.method, cfg.hanafi), nx = nextPrayer(loc, cfg), hj = hijri(now);
      html += '<div class="pr-next"><small>الصلاة القادمة</small><b>' + nx.k + "</b><span>" + hm(nx.at) + " · " + untilText(nx.at - now) + "</span>" +
        // English: Latin coordinates and an English weekday/month (this line stayed Arabic in English before 5.42).
        '<em class="pr-where">' + ic("pin") + (loc[2] || (window.LANG === "en" ? loc[0].toFixed(2) + ", " + loc[1].toFixed(2) : ar(loc[0].toFixed(2)) + "، " + ar(loc[1].toFixed(2)))) + " · " +
        now.toLocaleDateString(window.LANG === "en" ? "en-GB" : "ar-EG", { weekday: "long", day: "numeric", month: "long" }) + (hj ? " · " + hj.text : "") + "</em></div>";
      if (hj && hj.month === 9) html += '<div class="rm-times"><div><small>الإمساك</small><b>' + hm(new Date(t.fajr - 10 * 60000)) + '</b></div><div><small>الإفطار</small><b>' + hm(t.maghrib) + "</b></div></div>";
      if (window.AppBridge && AppBridge.notificationsOn && !AppBridge.notificationsOn())
        html += '<button class="pr-warn" id="prNotif">الإشعارات معطّلة للتطبيق، فلن يظهر الأذان. اضغط لتفعيلها.</button>';
      if (window.AppBridge && AppBridge.exactAlarms && !AppBridge.exactAlarms())
        html += '<button class="pr-warn" id="prExact">قد يتأخر تنبيه الأذان دقائق. اضغط لتسمح بالتنبيه في موعده بالضبط.</button>';
      html += '<div class="pr-list">' + PRAYERS.map(function (p) {
        var k = p[0], isNext = p[1] === nx.k && nx.at - t[k] === 0;
        if (k === "sunrise") return '<div class="pr-row sun"><span>' + p[1] + "</span><b>" + hm(t[k]) + "</b><i></i></div>";
        var on = cfg.adhan[k], v = voiceOf(cfg, k), pm = cfg.pre[k] || 0, vn = (ADHAN_VOICES.filter(function (x) { return x[0] === v; })[0] || ADHAN_VOICES[0])[1].split(" (")[0].split("،")[0];
        return '<div class="pr-item' + (open === k ? " open" : "") + '" data-k="' + k + '"><div class="pr-row' + (isNext ? " next" : "") + '" data-open="' + k + '"><span>' + p[1] +
          '<small>' + (on ? vn : "الأذان معطّل") + (pm ? " · تذكير قبله " + ar(pm) + " د" : "") + "</small></span><b>" + hm(t[k]) + "</b>" +
          '<button class="pr-bell' + (on ? " on" : "") + '" data-p="' + k + '" aria-label="تنبيه ' + p[1] + '">' + ic("bell") + "</button></div>" +
          '<div class="pr-more"><label>المؤذن</label><div class="pv-pick"><select class="input pv-v" data-p="' + k + '" aria-label="مؤذن ' + p[1] + '">' +
          ADHAN_VOICES.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === v ? " selected" : "") + ">" + x[1] + "</option>"; }).join("") + "</select>" +
          '<button class="pv-play" data-p="' + k + '" aria-label="استمع">' + ic("aplay") + "</button></div>" +
          '<label>تذكير قبل الأذان</label><div class="pv-chips">' + [0, 5, 10, 15, 30, 60].map(function (m) { return '<button class="pv-pre' + (m === pm ? " on" : "") + '" data-p="' + k + '" data-m="' + m + '">' + (m ? ar(m) + " د" : "بدون") + "</button>"; }).join("") + "</div></div></div>";
      }).join("") + "</div>" +
        '<div class="pr-tiles"><button id="prMonth">' + ic("calendar") + "إمساكية رمضان</button><button id=\"prQibla\">" + ic("compass") + "اتجاه القبلة</button></div>";
    } else html += '<p class="hint">حدّد موقعك أو اختر مدينتك لحساب مواقيت الصلاة على الجهاز (بدون إنترنت).</p>';
    html += '<div class="pr-tiles pl-link"><button id="prLog">' + ic("check") + "متابعة الصلوات ←</button></div>";
    html += '<details class="pr-set"' + (loc ? "" : " open") + "><summary>" + ic("pin") + "الموقع وطريقة الحساب</summary>" +
      '<div class="q-loc"><button class="continue" id="prGps">' + ic("pin") + ' استخدم موقعي الحالي</button><select class="input" id="prCity">' + opts + "</select></div>" +
      '<select class="input" id="prMethod">' + Object.keys(PR_METHODS).map(function (k) {
        return '<option value="' + k + '"' + (k === cfg.method ? " selected" : "") + ">" + PR_METHODS[k].n + "</option>"; }).join("") + "</select>" +
      '<div class="z-sort pr-asr"><span>العصر</span><button data-h="0"' + (cfg.hanafi ? "" : ' class="on"') + '>الجمهور</button><button data-h="1"' + (cfg.hanafi ? ' class="on"' : "") + ">الحنفي</button></div></details>" +
      '<h3 class="set-group">التذكيرات</h3>' +
      [["m", "أذكار الصباح"], ["e", "أذكار المساء"], ["wird", "ورد الختمة اليومي"], ["kahf", "الكهف يوم الجمعة"], ["fast", "صيام السنة غدًا"], ["hifz", "مراجعة الحفظ"], ["stat", "ملخص قراءة اليوم"], ["goal", "هدف القراءة اليومي"]].map(function (r) {
        return '<div class="rem-row"><label class="rem-sw"><input type="checkbox" data-r="' + r[0] + '"' + (rc[r[0]].on ? " checked" : "") + "><span></span>" + r[1] + "</label>" +
          '<input type="time" class="input rem-t" data-t="' + r[0] + '" value="' + rc[r[0]].t + '"></div>';
      }).join("") + "</div>";
    view.innerHTML = html;
    function changed() { save("prayer", cfg); save("reminders", rc); syncAlarms(); var y = window.scrollY; route(); window.scrollTo(0, y); }
    function askNotif() { try { if (window.AppBridge && AppBridge.askNotifications) AppBridge.askNotifications(); } catch (e) {} }
    view.querySelectorAll(".pr-bell").forEach(function (b) { b.onclick = function () { cfg.adhan[b.dataset.p] = !cfg.adhan[b.dataset.p]; if (cfg.adhan[b.dataset.p]) askNotif(); changed(); }; });
    view.querySelectorAll(".rem-sw input").forEach(function (c) { c.onchange = function () { rc[c.dataset.r].on = c.checked; if (c.checked) askNotif(); changed(); }; });
    view.querySelectorAll(".rem-t").forEach(function (c) { c.onchange = function () { if (c.value) { rc[c.dataset.t].t = c.value; changed(); } }; });
    view.querySelectorAll(".pv-v").forEach(function (c) { c.onchange = function () { cfg.voice[c.dataset.p] = c.value; changed(); }; });
    view.querySelectorAll(".pv-pre").forEach(function (c) { c.onclick = function () { cfg.pre[c.dataset.p] = +c.dataset.m; if (+c.dataset.m) askNotif(); changed(); }; });
    view.querySelectorAll("[data-open]").forEach(function (r) { r.onclick = function (e) { if (e.target.closest(".pr-bell")) return;
      var k = r.dataset.open, it = r.parentNode, was = it.classList.contains("open");
      view.querySelectorAll(".pr-item.open").forEach(function (x) { x.classList.remove("open"); }); if (!was) it.classList.add("open"); showPrayer.open = was ? "" : k; }; });
    var playing = "";
    view.querySelectorAll(".pv-play").forEach(function (b) { b.onclick = function () {
      var v = voiceOf(cfg, b.dataset.p), stop = playing === b.dataset.p;
      view.querySelectorAll(".pv-play").forEach(function (x) { x.classList.remove("on"); });
      playing = stop ? "" : b.dataset.p; if (!stop) b.classList.add("on");
      try { if (window.AppBridge && AppBridge.previewAdhan) AppBridge.previewAdhan(stop ? "" : v); else toast("صوت الأذان يعمل على الهاتف"); } catch (e) {}
    }; });
    view.querySelectorAll(".pr-asr button").forEach(function (b) { b.onclick = function () { cfg.hanafi = b.dataset.h === "1"; changed(); }; });
    document.getElementById("prMethod").onchange = function () { cfg.method = this.value; changed(); };
    document.getElementById("prLog") && (document.getElementById("prLog").onclick = function () { location.hash = "#/prayerlog"; });
    document.getElementById("prCity").onchange = function () { var c = CITIES[+this.value]; if (c) { save("qiblaLoc", [c[1], c[2], c[0]]); askNotif(); changed(); } };
    if (loc) { document.getElementById("prQibla").onclick = function () { location.hash = "#/qibla"; };
      document.getElementById("prMonth").onclick = function () { location.hash = "#/imsakia"; }; }
    if (document.getElementById("prExact")) document.getElementById("prExact").onclick = function () { AppBridge.askExactAlarms(); };
    if (document.getElementById("prNotif")) document.getElementById("prNotif").onclick = function () { AppBridge.askNotifications(); AppBridge.openAppSettings(); };
    document.getElementById("prGps").onclick = function () {
      var st = this; st.textContent = "جارٍ تحديد موقعك…";
      function got(lat, lon) { save("qiblaLoc", [lat, lon, ""]); if (!st.isConnected) return; askNotif(); changed(); }
      window.qiblaLocation = got;
      window.qiblaLocationError = function () { if (!st.isConnected) return; st.textContent = "تعذّر تحديد الموقع، اختر مدينتك"; };
      if (window.QiblaBridge) return window.QiblaBridge.locate();
      if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (p) { got(p.coords.latitude, p.coords.longitude); }, function () { window.qiblaLocationError(); }, { timeout: 20000, maximumAge: 600000 });
    };
    if (loc) {
      // Keep the countdown fresh while the screen is open.
      var tm = prTimer = setInterval(function () { if (!document.body.contains(view.querySelector(".pr-next")) || location.hash !== "#/prayer") return clearInterval(tm);
        var n = nextPrayer(loc, cfg); view.querySelector(".pr-next span").textContent = hm(n.at) + " · " + untilText(n.at - new Date()); }, 30000);
    }
  }

  // ---------- إمساكية الشهر: the prayer times of the next 30 days, as a table and as a picture to share ----------
  function showImsakia() {
    titleEl.textContent = "إمساكية رمضان";
    btnBack.hidden = false;
    var loc = load("qiblaLoc", null), cfg = prayerCfg();
    if (!loc) { view.innerHTML = '<p class="hint">حدّد موقعك أولًا من شاشة مواقيت الصلاة.</p>'; return; }
    // The whole of this Ramadan (from its first day), or of the next one.
    var rows = [], ri = ramadanInfo(), base = ri.start, ram = true, todayN = dayNum(new Date());
    if (ri.now) base = new Date(base.getFullYear(), base.getMonth(), base.getDate() - (ri.dayOf - 1));
    for (var i = 0; i < 30; i++) {
      var d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i), t = prayerTimes(d, loc[0], loc[1], cfg.method, cfg.hanafi), h = hijri(d);
      if (!h || h.month !== 9) break;
      t.imsak = new Date(t.fajr - 10 * 60000);
      rows.push({ d: d, h: h, t: t });
    }
    if (!rows.length) { view.innerHTML = '<p class="hint">التقويم الهجري غير متاح على هذا الجهاز</p>'; return; }
    var head = ["اليوم", "رمضان", "الإمساك", "الفجر", "الظهر", "العصر", "المغرب", "العشاء"];
    var short = function (dt) { var x = hm(dt); return x.replace(/ [صم]$/, ""); };
    view.innerHTML = '<p class="pr-loc">' + ic("pin") + (loc[2] || "موقعك") + " · " + PR_METHODS[cfg.method].n + " · رمضان " + ar(rows[0].h.year) + " هـ" + (ri.now ? "" : " (بعد " + ar(ri.inDays) + " يوم)") + "</p>" +
      '<div class="ims-wrap"><table class="ims"><thead><tr>' + head.map(function (x) { return "<th>" + x + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r, i) {
        return "<tr" + (dayNum(r.d) === todayN ? ' class="today"' : r.d.getDay() === 5 ? ' class="fri"' : "") + "><td>" + r.d.toLocaleDateString("ar-EG", { weekday: "short", day: "numeric", month: "numeric" }) + "</td><td>" + ar(r.h.day) + "</td>" +
          ["imsak", "fajr", "dhuhr", "asr", "maghrib", "isha"].map(function (k) { return "<td>" + short(r.t[k]) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div>" +
      '<button class="continue" id="imsShare">' + ic("share") + " مشاركة الإمساكية صورة</button>";
    document.getElementById("imsShare").onclick = function () {
      var W = 1080, rh = 46, top = 190, c = document.createElement("canvas"), x = c.getContext("2d"), H = top + rh * (rows.length + 1) + 90;
      c.width = W; c.height = H;
      x.fillStyle = "#fbf7ee"; x.fillRect(0, 0, W, H); x.direction = "rtl"; x.textAlign = "center";
      x.fillStyle = "#1e3a5f"; x.font = "700 46px Cairo, sans-serif"; x.fillText("إمساكية رمضان " + ar(rows[0].h.year) + " هـ" + (loc[2] ? " · " + loc[2] : ""), W / 2, 80);
      x.fillStyle = "#7a6a40"; x.font = "400 26px Cairo, sans-serif"; x.fillText(PR_METHODS[cfg.method].n + " · الإمساك قبل الفجر بعشر دقائق", W / 2, 128);
      var cols = [170, 120, 120, 120, 120, 120, 120, 120], xs = [], acc = W - 40;
      cols.forEach(function (w) { xs.push(acc - w / 2); acc -= w; });
      x.font = "700 24px Cairo, sans-serif"; x.fillStyle = "#1e3a5f"; head.forEach(function (h, j) { x.fillText(h, xs[j], top); });
      x.font = "400 24px Cairo, sans-serif";
      rows.forEach(function (r, i) {
        var y = top + rh * (i + 1);
        if (i % 2 === 0) { x.fillStyle = "rgba(30,58,95,.07)"; x.fillRect(40, y - 32, W - 80, rh); }
        x.fillStyle = r.d.getDay() === 5 ? "#1e3a5f" : "#1d1a14";
        [r.d.toLocaleDateString("ar-EG", { weekday: "short", day: "numeric", month: "numeric" }), ar(r.h.day)].concat(["imsak", "fajr", "dhuhr", "asr", "maghrib", "isha"].map(function (k) { return short(r.t[k]); }))
          .forEach(function (v, j) { x.fillText(v, xs[j], y); });
      });
      x.fillStyle = "#9a7420"; x.font = "400 22px Cairo, sans-serif"; x.fillText("تطبيق لوْح", W / 2, H - 36);
      shareImage(c.toDataURL("image/png"), "imsakia.png");
    };
  }

  // ---------- B3: long-press name bubble for the icon-only bars ----------
  // One delegated helper: press-and-hold (~450 ms) or keyboard focus on a bar button shows its aria-label (already in the UI language) in a small bubble
  // near the button; the click that ends the long press is swallowed so the button does not fire.
  var barTip = (function () {
    var SEL = "header.bar button, #tabbar button, .page-tools [aria-label], .page-nav button[aria-label]", tip = null, tHold = 0, tHide = 0, sx = 0, sy = 0, held = false;
    function hide() { clearTimeout(tHide); if (tip) tip.classList.remove("show"); }
    function show(btn) {
      var txt = btn.getAttribute("aria-label"); if (!txt) return;
      if (!tip) { tip = document.createElement("div"); tip.className = "bar-tip"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip); }
      tip.textContent = txt; tip.style.left = "0px"; tip.style.top = "0px"; tip.classList.add("show");
      var r = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
      var x = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2)), y = r.top > vh / 2 ? r.top - h - 6 : r.bottom + 6;
      tip.style.left = x + "px"; tip.style.top = Math.max(4, Math.min(vh - h - 4, y)) + "px";
      clearTimeout(tHide); tHide = setTimeout(hide, 1500);
    }
    function cancel() { clearTimeout(tHold); }
    document.addEventListener("pointerdown", function (e) {
      var b = e.target.closest && e.target.closest(SEL); if (!b || e.button > 0) return;
      held = false; sx = e.clientX; sy = e.clientY; cancel();
      tHold = setTimeout(function () { held = true; show(b); }, 450);
    }, true);
    document.addEventListener("pointermove", function (e) { if (tHold && Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 12) cancel(); }, true);
    document.addEventListener("pointerup", function () { cancel(); if (held) { clearTimeout(tHide); tHide = setTimeout(hide, 500); setTimeout(function () { held = false; }, 400); } }, true);
    document.addEventListener("pointercancel", function () { cancel(); held = false; hide(); }, true);
    // the click after a long press must not trigger the button
    document.addEventListener("click", function (e) { if (held && e.target.closest && e.target.closest(SEL)) { e.preventDefault(); e.stopImmediatePropagation(); held = false; } }, true);
    document.addEventListener("contextmenu", function (e) { if (e.target.closest && e.target.closest(SEL)) e.preventDefault(); }, true);
    document.addEventListener("focusin", function (e) { var b = e.target; if (b.matches && b.matches(SEL) && b.matches(":focus-visible")) show(b); }, true);
    document.addEventListener("focusout", hide, true);
    return { show: show, hide: hide };
  })();

  // ---------- C14b: the one question «كيف تريد أن يساعدك التطبيق؟» (q.uiFocus "r" | "h"; closing it = q.uiAsk 1, i.e. reader) ----------
  // Once, on home only, after the welcome and the tour (q.tourDone), never under automation; QA forces it with window.__focusQ(true).
  var focusQ = (function () {
    var open = null, tm = 0;
    function can() {
      var h = location.hash;
      return (!h || h === "#" || h === "#/") && load("onboarded", false) && load("tourDone", false) && !load("uiFocus", null) && !load("uiAsk", 0) && !navigator.webdriver && !tour.active() &&
        !document.querySelector(".wel, .dlg-back, .sheet:not([hidden])") && indexSheet.hidden;
    }
    function show(force) {
      if (open) return false;
      if (!force && !can()) return false;
      var d = el('<div class="dlg-back fq-back"><div class="dlg fq-dlg" role="dialog" aria-modal="true" aria-labelledby="fqT"><button type="button" class="fq-x" aria-label="إغلاق">' + ic("x") + '</button><b id="fqT">كيف تريد أن يساعدك التطبيق؟</b>' +
        '<p class="hint">سنرتّب لك الشاشة الرئيسية على ذلك، ويمكنك تغييره من الإعدادات.</p>' +
        '<button type="button" class="fq-opt" data-v="r">' + ic("book") + "<span>القراءة والأذكار</span></button>" +
        '<button type="button" class="fq-opt" data-v="h">' + ic("eyeoff") + "<span>الحفظ والمراجعة</span></button></div></div>").firstChild;
      document.body.appendChild(d); open = d;
      function end() { open = null; document.removeEventListener("keydown", key, true); d.remove(); }
      function key(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); d._dismiss(); } }
      d._dismiss = function () { end(); if (!load("uiFocus", null)) save("uiAsk", 1); };
      d.onclick = function (e) { if (e.target === d) d._dismiss(); };
      d.querySelector(".fq-x").onclick = d._dismiss;
      d.querySelectorAll(".fq-opt").forEach(function (b) { b.onclick = function () { end(); save("uiFocus", b.dataset.v); save("uiAsk", 1); if (homeShown) showHome(); syncFocusSel(); }; });
      document.addEventListener("keydown", key, true);
      d.querySelector('.fq-opt[data-v="r"]').focus({ preventScroll: true });
      return true;
    }
    function soon() { clearTimeout(tm); if (can()) tm = setTimeout(function () { show(false); }, 600); }   // re-checked when it fires (the tour or a dialog may have come up meanwhile)
    window.__focusQ = function (force) { return show(force === true); };   // QA hook
    return { soon: soon, show: show };
  })();
  function syncFocusSel() { var s = document.getElementById("uiFocusSel"); if (s) s.value = load("uiFocus", "r") === "h" ? "h" : "r"; }
  (function () {   // C14b: the same choice in Settings, under «مظهر التطبيق»
    var row = document.createElement("label"); row.className = "row";
    row.innerHTML = 'ترتيب الشاشة الرئيسية<select id="uiFocusSel" class="sel-field"><option value="r">القراءة والأذكار</option><option value="h">الحفظ والمراجعة</option></select>';
    document.getElementById("theme").closest(".row").after(row);
    var s = row.querySelector("select"); syncFocusSel();
    s.onchange = function () { save("uiFocus", s.value); save("uiAsk", 1); if (homeShown) showHome(); };
  })();

  // ---------- C5 #33b: first-run tour (coach marks) ----------
  // Same bubble placement as barTip (clamped to the viewport). A step whose target is missing or 0-size (or off screen) is skipped.
  // Shown once (q.tourDone); automatically only on home, after the welcome, never under automation (QA forces it with window.__tour(true)).
  var tour = (function () {
    var DEFS = [
      ['#tabbar button[data-h="#/hifz"]', window.NO_MAJLIS ? "من تبويب الحفظ تصل إلى أدوات الحفظ والمراجعة." : "من تبويب الحفظ تصل إلى مجلسك وأدواتك."],
      ['#tabbar button[data-h="#/more"]', "من «المزيد» تصل إلى الختمة وسائر الأدوات."],
      ["#btnSettings", "من الإعدادات تضبط القراءة والمظهر والصوت والتنبيهات."],
      ["#rdMic, #idxMic", "اضغط الميكروفون لتقرأ الآية بصوتك فيفتحها التطبيق ويتابع تلاوتك."],
      ['.tile[data-h="#/hifzmap"]', "خريطة الحفظ تُريك ما حفظته وما يحتاج إلى مراجعة."],
      // all: the ring goes round every visible match (the two icon-only header buttons), not just the first one
      ["#btnSearch, #btnSettings", "اضغط مطوّلًا على أي أيقونة بلا اسم، مثل هاتين، لترى اسمها.", "all"]
    ];
    var root = null, ring, box, txtEl, cntEl, btnPrev, btnNext, btnSkip, steps = [], i = 0, keyH, rsT = 0;
    function find(sel) {
      var l = document.querySelectorAll(sel), vh = window.innerHeight;
      for (var k = 0; k < l.length; k++) { var r = l[k].getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh) return l[k]; }
      return null;
    }
    // the box round every visible match of sel (for an "all" step); measured on each place(), like find()
    function unionRect(sel) {
      var l = 1e9, t = 1e9, rt = -1e9, b = -1e9, vh = window.innerHeight;
      document.querySelectorAll(sel).forEach(function (e) { var r = e.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh)) return;
        l = Math.min(l, r.left); t = Math.min(t, r.top); rt = Math.max(rt, r.right); b = Math.max(b, r.bottom); });
      return rt > l ? { left: l, top: t, right: rt, bottom: b, width: rt - l, height: b - t } : null;
    }
    function build() { var o = []; DEFS.forEach(function (d) { var el = find(d[0]); if (el) o.push({ sel: d[0], el: el, txt: d[1], all: d[2] === "all" }); }); return o; }
    function place() {
      var s = steps[i]; if (!s) return;
      s.el = find(s.sel) || s.el;
      var r = (s.all && unionRect(s.sel)) || s.el.getBoundingClientRect(), pad = 6, vw = document.documentElement.clientWidth, vh = window.innerHeight;
      ring.style.left = (r.left - pad) + "px"; ring.style.top = (r.top - pad) + "px"; ring.style.width = (r.width + pad * 2) + "px"; ring.style.height = (r.height + pad * 2) + "px";
      box.style.left = "0px"; box.style.top = "0px";
      var w = box.offsetWidth, h = box.offsetHeight;
      var x = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2)), y = r.top > vh / 2 ? r.top - pad - h - 12 : r.bottom + pad + 12;
      box.style.left = x + "px"; box.style.top = Math.max(8, Math.min(vh - h - 8, y)) + "px";
    }
    function paint() {
      var last = i === steps.length - 1;
      txtEl.textContent = steps[i].txt; cntEl.textContent = ar(i + 1) + " من " + ar(steps.length);
      btnPrev.hidden = i === 0; btnNext.hidden = last; btnFin.hidden = !last;
      place(); (last ? btnFin : btnNext).focus({ preventScroll: true });
    }
    var btnFin;
    function close() {
      if (!root) return;
      save("tourDone", true); window.removeEventListener("resize", onRs); document.removeEventListener("keydown", keyH, true);
      root.remove(); root = null; steps = [];
    }
    function go(d) { if (d > 0 && i === steps.length - 1) { close(); return; } i = Math.max(0, Math.min(steps.length - 1, i + d)); paint(); }
    function onRs() {
      clearTimeout(rsT);
      rsT = setTimeout(function () {
        if (!root) return;
        var cur = steps[i] && steps[i].sel, ns = build(); if (!ns.length) { close(); return; }
        var k = ns.findIndex(function (s) { return s.sel === cur; }); steps = ns; i = k < 0 ? Math.min(i, ns.length - 1) : k; paint();
      }, 120);
    }
    function start(force) {
      if (root || document.querySelector(".wel")) return false;
      if (!force && (load("tourDone", false) || !load("onboarded", false) || navigator.webdriver)) return false;
      steps = build(); if (!steps.length) return false;
      i = 0; root = document.createElement("div"); root.className = "tour";
      root.innerHTML = '<div class="tour-bg"></div><div class="tour-ring"></div>' +
        '<div class="tour-box" role="dialog" aria-modal="true" aria-label="جولة تعريفية" tabindex="-1"><p class="tour-txt" aria-live="polite"></p><div class="tour-row"><span class="tour-cnt"></span>' +
        '<button class="tour-skip">تخطّي</button><button class="tour-prev">السابق</button><button class="tour-next">التالي</button><button class="tour-fin">إنهاء</button></div></div>';
      document.body.appendChild(root);
      ring = root.querySelector(".tour-ring"); box = root.querySelector(".tour-box"); txtEl = root.querySelector(".tour-txt"); cntEl = root.querySelector(".tour-cnt");
      btnPrev = root.querySelector(".tour-prev"); btnNext = root.querySelector(".tour-next"); btnSkip = root.querySelector(".tour-skip"); btnFin = root.querySelector(".tour-fin");
      root.querySelector(".tour-bg").onclick = function () { go(1); };
      btnNext.onclick = function () { go(1); }; btnFin.onclick = close; btnPrev.onclick = function () { go(-1); }; btnSkip.onclick = close;
      keyH = function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
      document.addEventListener("keydown", keyH, true); window.addEventListener("resize", onRs);
      paint(); return true;
    }
    // the automatic start: home only (never mid-reading / recitation / hifz test), no dialog, sheet or index open
    function auto() {
      var h = location.hash;
      if ((h && h !== "#" && h !== "#/") || !sheet.hidden || !indexSheet.hidden || document.querySelector(".dlg-back")) return;
      start(false);
    }
    window.addEventListener("hashchange", function () { if (root) close(); });
    var tb = document.getElementById("tourBtn");
    if (tb) tb.onclick = function () { sheet.hidden = true; if (location.hash !== "#/" && location.hash !== "") location.hash = "#/"; setTimeout(function () { start(true); }, 400); };
    window.__tour = function (force) { return start(force === true); };   // QA hook
    return { auto: auto, close: close, active: function () { return !!root; } };
  })();

  // ---------- Sprint 6 #22: check for updates (Play build only) ----------
  // 5.43+: Google Play itself answers (In-App Updates, AppBridge.playUpdate*), so nothing is updated by hand after a release.
  // Before that, version.json on the editions branch said which versionCode is live on Play; it stays for 5.42 and older
  // (a plain GET, nothing about the user is sent). The GitHub build and the web build have no button and no prompt.
  var upd = (function () {
    var DAY = 864e5, row = document.getElementById("updRow"), msg = document.getElementById("updMsg"), btn = document.getElementById("updBtn"), go = document.getElementById("updGo");
    function isPlay() { try { return !!window.AppBridge && !!AppBridge.appId && AppBridge.appId() === "com.lawh.quran"; } catch (e) { return false; } }
    function ownCode() { try { var m = String(AppBridge.version()).match(/\((\d+)\)\s*$/); return m ? +m[1] : 0; } catch (e) { return 0; } }
    function viaPlay() { try { return !!AppBridge.playUpdates && AppBridge.playUpdates(); } catch (e) { return false; } }
    // Play's answer comes back through window.onPlayUpdate; no answer in 10 s is "unknown".
    function checkPlay() {
      return new Promise(function (res) {
        var tm = setTimeout(function () { window.onPlayUpdate = null; res({ st: "unknown" }); }, 10000);
        window.onPlayUpdate = function (r) { clearTimeout(tm); window.onPlayUpdate = null; res(r && (r.st === "newer" || r.st === "current") ? { st: r.st, code: r.code || 0, name: "" } : { st: "unknown" }); };
        try { AppBridge.playUpdateCheck(); } catch (e) { clearTimeout(tm); res({ st: "unknown" }); }
      });
    }
    // -> {st: "newer" | "current" | "unknown"}; an error or a bad file is "unknown", never "newer"
    function check() {
      if (viaPlay()) return checkPlay();
      var ac = window.AbortController ? new AbortController() : null, tm = setTimeout(function () { if (ac) ac.abort(); }, 8000);
      return fetch(ED_BASE + "version.json", { cache: "no-store", signal: ac ? ac.signal : undefined }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
        .then(function (j) {
          clearTimeout(tm); var c = j && j.play && j.play.code, own = ownCode();
          if (typeof c !== "number" || !isFinite(c) || !own) return { st: "unknown" };
          return { st: c > own ? "newer" : "current", code: c, name: String(j.play.name || "") };
        }).catch(function () { clearTimeout(tm); return { st: "unknown" }; });
    }
    // «تحديث الآن»: Google's own update screen in the Play build (5.43+), the store page otherwise
    function openStore() { try { if (viaPlay()) AppBridge.playUpdateStart(); else AppBridge.openStore(); } catch (e) {} }
    function free() {
      var h = location.hash;
      return (!h || h === "#" || h === "#/") && !document.querySelector(".wel, .dlg-back, .sheet:not([hidden])") && !tour.active() && indexSheet.hidden;
    }
    function ask(r) {
      var d = el('<div class="dlg-back"><div class="dlg"><b>يتوفر إصدار جديد من لوْح</b><div class="dlg-btns"><button type="button" class="dlg-ok upd-now">تحديث الآن</button><button type="button" class="dlg-no upd-later">لاحقًا</button></div></div></div>').firstChild;
      document.body.appendChild(d);
      function later() { save("updLater", { code: r.code, t: Date.now() }); d.remove(); }
      d.querySelector(".upd-now").onclick = function () { d.remove(); openStore(); };
      d.querySelector(".upd-later").onclick = later;
      d.onclick = function (e) { if (e.target === d) later(); };
      d.querySelector(".upd-now").focus();
    }
    // on open: at most once a day (counted from the last successful read), and only on a quiet home screen; otherwise it just waits for the next open
    function auto() {
      if (!isPlay() || !free()) return;
      var last = load("updLast", 0), dt = Date.now() - last;
      if (typeof last === "number" && dt >= 0 && dt < DAY) return;
      check().then(function (r) {
        if (r.st === "unknown") return;
        save("updLast", Date.now());
        var l = load("updLater", null), lt = l ? Date.now() - l.t : -1;
        if (r.st !== "newer" || (l && l.code === r.code && lt >= 0 && lt < DAY) || !free()) return;
        ask(r);
      });
    }
    function paint(r) {
      go.hidden = true; btn.disabled = false;
      if (!r) { msg.textContent = ""; return; }
      if (r.st === "checking") { msg.textContent = "جارٍ التحقق…"; btn.disabled = true; }
      else if (r.st === "unknown") msg.textContent = "تعذّر الاتصال، حاول لاحقًا";
      else if (r.st === "current") msg.textContent = "لديك أحدث إصدار (" + (String(AppBridge.version()).split(" ")[0]) + ")";
      else { msg.textContent = r.name ? "يتوفر إصدار جديد (" + r.name + ")" : "يتوفر إصدار جديد"; go.hidden = false; }
    }
    if (row && isPlay()) {
      row.hidden = false;
      btn.onclick = function () { paint({ st: "checking" }); check().then(function (r) { if (r.st !== "unknown") save("updLast", Date.now()); paint(r); }); };
      go.onclick = openStore;
      setTimeout(auto, 4000);
    }
    return { check: check, auto: auto };
  })();

  // ---------- الشريط السفلي ----------
  var TABS = [["#/", "book", "المصحف", "Mushaf"], ["#/prayer", "clock", "الصلاة", "Prayer"], ["#/azkar", "sun", "الأذكار", "Adhkar"], ["#/hifz", "eyeoff", "الحفظ", "Memorise"], ["#/more", "grid", "المزيد", "More"]];   // C14a: labels under the icons, five tabs (never a sixth)
  function tabbar() {
    var bar = document.getElementById("tabbar"), h = location.hash || "#/";
    if (!bar) {
      bar = document.createElement("nav"); bar.id = "tabbar";
      bar.innerHTML = TABS.map(function (t) { var n = window.LANG === "en" ? t[3] : t[2]; return '<button data-h="' + t[0] + '" aria-label="' + n + '">' + ic(t[1]) + "<span>" + n + "</span></button>"; }).join("");
      document.body.appendChild(bar);
      bar.querySelectorAll("button").forEach(function (b) { b.onclick = function () { location.hash = b.dataset.h; }; });
    }
    var cur = h === "#" ? "#/" : h;
    var show = cur === "#/" || /^#\/(azkar|prayer|more|hifz|duas|tasbih|qibla|khatma|hifzlog|hifztest|hifzmap|mutash|talqin|family|topics|imsakia|prayerlog|radio|tajweed|qiraat|stats)/.test(cur);
    bar.hidden = !show; document.body.classList.toggle("has-tabs", show);
    bar.querySelectorAll("button").forEach(function (b) {
      var t = b.dataset.h, on = t === "#/" ? cur === "#/" : cur.indexOf(t) === 0 || (t === "#/prayer" && /^#\/(imsakia|qibla)/.test(cur)) ||
        (t === "#/hifz" && /^#\/(hifztest|hifzmap|hifzlog|mutash|talqin)/.test(cur)) || (t === "#/more" && /^#\/(duas|tasbih|khatma|family|topics|tajweed|qiraat|stats)/.test(cur));
      b.classList.toggle("on", on);
    });
  }

  // ---------- خريطة الحفظ ----------
  // 5.31: the map is a juz grid: one square per scheduling unit (hzUnits: a rub' of the long surahs, or a whole short surah), coloured from the
  var HZ_COVER = 0.8;   // the share of a unit's words that must be heard before it can count as memorised
  var HZ_OWN = 0.5;   // hzRecord schedules a unit from half of its words: a ledger entry on less than that was copied from the surah
  var HZ_UWORDS = null;   // {unit id: its words, all: the words of the whole Quran}, counted once
  function hzWordTable() {
    if (HZ_UWORDS) return HZ_UWORDS;
    var t = { all: 0 };
    Q.t.forEach(function (ayat, i) {
      ayat.forEach(function (x, j) { var id = hzUnitOf(i + 1, j + 1), w = ayW((i + 1) * 1000 + j + 1); t[id] = (t[id] || 0) + w; t.all += w; });
    });
    return (HZ_UWORDS = t);
  }
  function hzUnitWords(u) { return hzWordTable()[u.id]; }
  // q.hifzAyat per unit: hw = words of the heard ayat, bad = wrong words in them; exact = false when a wrong ayah has no count (data before 5.56: taken as 1)
  function hzHeard(HA, only) {   // only(k, e): count these ayat alone, by their last test
    var out = {};
    Object.keys(HA).forEach(function (k) {
      var e = HA[k]; if (!e || (only && !only(k, e))) return;
      var x = k.split(":"), id = hzUnitOf(+x[0], +x[1]), w = ayW(+x[0] * 1000 + +x[1]), h = out[id] = out[id] || { hw: 0, n: 0, own: 0, bad: 0, exact: true };
      h.hw += w; h.n += only ? hzAskedIn(e, w) : w; if (e.t) h.own += w;   // n: the words asked; own: of ayat with a test since 5.58
      h.bad += hzWrongIn(e, w, !!only); if (e.ok === 0 && !(e.b > 0)) h.exact = false;
    });
    return out;
  }
  // unit's state, ONE rule for the map and the page colours, from the words heard in that unit only (never surah -> rub'): none heard -> 0; under 80%
  // of its words -> 1; else with a ledger entry (hzSched): 2 if due or its last score < 80, else 3; heard but no entry -> 1. Old surah marks
  // (hifzLog / hzRev) stay stored and feed the review ward, not the colours.
  function hzUnitStates() {
    var U = hzUnits(), HA = load("hifzAyat", {}), S = hzSchedData(HA), heard = hzHeard(HA), today = dayNum(new Date()), s = {}, cnt = [0, 0, 0, 0], ward = {};
    hzWard().list.forEach(function (x) { ward[x.id] = 1; });   // 5.58 (owner): yellow as long as it is in today's ward
    U.forEach(function (u) {
      var e = S[u.id], h = heard[u.id] || { hw: 0, bad: 0, exact: true }, w = hzUnitWords(u), c;
      if (!h.hw) c = 0;
      else if (h.hw < HZ_COVER * w || !e) c = 1;
      else c = ward[u.id] || today - parseDay(e.r) >= (e.iv || 1) || (e.res != null && e.res < HZ_PASS) ? 2 : 3;
      s[u.id] = { c: c, hw: h.hw, bad: h.bad, exact: h.exact, w: w }; cnt[c]++;
    });
    return { s: s, cnt: cnt };
  }
  window.hzUnitStates = hzUnitStates;   // QA
  // Colour 0..3 of every mushaf page (c[pageNo]) and how many pages have each; shared by the hifz test's mini map and the ring of the map.
  // ONE colour rule per surah segment (a surah's ayat on one page), from the units its ayat fall in: all 0 -> 0; all 2 or 3 -> the worst; else 1.
  // The percent is by words: heard words minus the wrong ones, out of all the words of the Quran.
  function hifzPageColors() {
    var cnt = [0, 0, 0, 0], col = [], SG = [], us = hzUnitStates();
    for (var s0 = 1; s0 <= 114; s0++) {
      var g = SG[s0] = {};
      Q.p[s0 - 1].forEach(function (pg, i) { var e = g[pg] = g[pg] || { uk: {} }; e.uk[hzUnitOf(s0, i + 1)] = 1; });
    }
    function segc(s, n) {
      var e = SG[s] && SG[s][n]; if (!e) return 0;
      var cs = Object.keys(e.uk).map(function (id) { return us.s[id] ? us.s[id].c : 0; }), lo = Math.min.apply(null, cs);
      if (Math.max.apply(null, cs) === 0) return 0;
      return lo >= 2 ? lo : 1;
    }
    for (var n = Q.first; n <= Q.last; n++) {
      var ss = [], c, on2 = 0, a3 = 0, a2 = 0, a0 = 0;
      for (var s = 1; s <= 114; s++) { var ps = Q.p[s - 1]; if (ps[0] <= n && ps[ps.length - 1] >= n) ss.push(s); }
      ss.forEach(function (s) { var k = segc(s, n); if (k === 3) a3++; if (k === 2) a2++; if (k === 0) a0++; if (k >= 2) on2++; });
      c = !ss.length ? 0 : a3 === ss.length ? 3 : on2 === ss.length && a2 ? 2 : a0 === ss.length ? 0 : 1;
      if (ss.length === 1) c = segc(ss[0], n);
      cnt[c]++; col[n] = c;
    }
    var ok = Object.keys(us.s).reduce(function (sum, id) { return sum + us.s[id].hw - us.s[id].bad; }, 0), all = hzWordTable().all;
    return { c: col, cnt: cnt, words: { ok: ok, all: all }, pct: Math.round(ok * 1000 / all) / 10, p2: Math.round(ok * 10000 / all) / 100, segc: segc, us: us };
  }
  window.hifzPageColors = hifzPageColors;   // QA
  // Small hifz-map card for the top of the hifz test: ring of memorised pages + ayat waiting for review; links to the map.
  function hifzMini() {
    var pc = hifzPageColors(), tot = Q.last - Q.first + 1, pct = pc.pct, HA = load("hifzAyat", {}), rv = 0;
    Object.keys(HA).forEach(function (k) { if (HA[k] && HA[k].ok === 0) rv++; });
    return '<a class="ht-mini hl-top" href="#/hifzmap"><div class="hl-ring" style="--p:' + pc.p2 + '"><b>' + ar(pct) + "٪</b></div><div><b>" + ar(pct) + "٪ محفوظ · " + ar(rv) + " آية للمراجعة</b><small>خريطة الحفظ ←</small></div></a>";
  }
  // a unit opened in the mushaf, all its ayat lit (?r=S:A1-A2, or S1:A1-S2:A2 for a rub' unit that spans two surahs)
  function hzOpenUnit(u) {
    if (u.s0 === u.s1) openAyahRange(u.s0, u.a0, u.a1);
    else location.hash = "#/p/" + pageOf(u.s0, u.a0) + "?r=" + u.s0 + ":" + u.a0 + "-" + u.s1 + ":" + u.a1;
  }
  // 5.31: the name of a map square: «سورة X», or «الربع q من الحزب N» + the first 4 words of the unit's first ayah (plain text) + «سورة X آية Y»
  function hzUnitTip(u) {
    var nm = Q.s[u.s0 - 1][0];
    if (u.kind === "s") return ["سورة " + nm];
    var w = plain(Q.q[u.s0 - 1][u.a0 - 1].replace(/\u06DE/g, "")).split(" ").filter(function (x) { return x; }).slice(0, 4).join(" ");
    return ["الربع " + ar(u.rub % 4 + 1) + " من الحزب " + ar(Math.floor(u.rub / 4) + 1), w, "سورة " + nm + " آية " + ar(u.a0)];
  }
  // 5.33: the card of a map square (tap or long press): rub' = first words + «سورة X آية Y», surah = «سورة X», with two small buttons («افتح في المصحف»,
  // «اختبرني»). It stays until the next tap anywhere outside it, and THAT tap is swallowed (no navigation, no card-tap to the juz list).
  // the status line of a unit (juz list row and card): last review / gap, «مستحقة» when due, or «لم يبدأ بعد» (also when none of its words was heard)
  function hzUnitInfo(u, st, e) {
    var today = dayNum(new Date()); if (!st.hw) return hzEn() ? "Not yet" : "لم يبدأ بعد";
    if (!e) return hzEn() ? "Not in the review" : "خارج المراجعة";   // 5.58: some of it was recited, so «لم يبدأ بعد» would contradict the line below it
    if (st.hw < HZ_OWN * st.w) return hzEn() ? "Old mark" : "علامة قديمة";   // its dates came from the surah, not from a review of this unit
    return hzAgeText(today - parseDay(e.r)) + " · " + hzEveryText(e.iv || 1) + (today - parseDay(e.r) >= (e.iv || 1) ? " · " + (hzEn() ? "due" : "مستحقة") : "");
  }
  // an old mark that no longer colours the unit: a ledger entry, or one of its surahs on the memorised / reviewed lists
  function hzOldMark(u, S, L, RV) {
    if (S[u.id]) return true;
    var sh = hzShortMap();
    for (var n = u.s0; n <= u.s1; n++) if (!(u.kind === "r" && sh[n]) && (L[n] || (RV[n] && !RV[n].nf))) return true;
    return false;
  }
  // the three stores an old mark lives in, read once for a whole list of units
  function hzMarkStores() { return { S: hzSchedData(), L: hifzLogData(), RV: hzRevData() }; }
  // the units waiting to be confirmed: not green / yellow, carrying an old mark, with under half of their words heard
  function hzOldMarked(us) {
    var m = hzMarkStores();
    return hzUnits().filter(function (u) { var st = us.s[u.id]; return st.c < 2 && st.hw < HZ_OWN * st.w && hzOldMark(u, m.S, m.L, m.RV); });
  }
  // one short sentence: why the square has its colour (`short` surahs are feminine in Arabic)
  function hzUnitWhy(u, st, m) {
    var e = m.S[u.id], en = hzEn(), f = u.kind === "s", pass = ar(HZ_PASS) + "٪";
    if (!st.hw) {
      if (!hzOldMark(u, m.S, m.L, m.RV)) return "";
      return en ? "Not a word of it has been recited yet; it has an old mark from its surah"
        : f ? "لم تُسمَّع منها كلمة بعد، وعليها علامة قديمة" : "لم تُسمَّع منه كلمة بعد، وعليه علامة قديمة من سورته";
    }
    if (st.hw < HZ_COVER * st.w) {
      var p = Math.floor(st.hw * 100 / st.w), full = HZ_COVER * 100;
      return en ? "You recited " + p + "% of its words; it completes at " + full + "%"
        : "سمّعتَ " + ar(p) + "٪ من " + (f ? "كلماتها، وتكتمل" : "كلماته، ويكتمل") + " عند " + ar(full) + "٪";
    }
    if (!e && load("hzOut", {})[u.id]) return en ? "You sent it back to memorising; it returns to the review when you reach your mastery mark in a test on it"
      : f ? "أعدتَها إلى الحفظ، وترجع إلى المراجعة حين تبلغ نسبة الإتقان في اختبارها" : "أعدتَه إلى الحفظ، ويرجع إلى المراجعة حين تبلغ نسبة الإتقان في اختباره";
    var tp = e ? null : hzTestPct(u, load("hifzAyat", {}));
    if (tp != null) return en ? "Last score " + tp + "%; it enters the review at " + HZ_PASS + "%" : "آخر نتيجة " + ar(tp) + "٪، " + (f ? "وتدخل" : "ويدخل") + " المراجعة عند " + pass;
    if (!e) return en ? "You recited its words, but have not tested all of it yet" : f ? "سمّعتَ كلماتها، ولم تختبرها كاملةً بعد" : "سمّعتَ كلماته، ولم تختبره كاملًا بعد";
    var why, today = dayNum(new Date());
    if (e.res != null && e.res < HZ_PASS) why = en ? "Last score " + e.res + "%; passing is " + HZ_PASS + "%" : "آخر نتيجة " + ar(e.res) + "٪، والنجاح من " + pass;
    else if (st.c === 2 && e.res != null && e.res < hzMark()) why = en ? "Last score " + e.res + "%; your mastery mark is " + hzMark() + "%" : "آخر نتيجة " + ar(e.res) + "٪، ونسبة الإتقان عندك " + ar(hzMark()) + "٪";
    else if (st.c === 2 && !hzIsDue(e, 0)) why = en ? "It is in today's ward" : f ? "هي في ورد اليوم" : "هو في ورد اليوم";
    else if (st.c === 2) why = en ? "It is due for review" : "حان موعد " + (f ? "مراجعتها" : "مراجعته");
    else {
      var days = (e.iv || 1) - (today - parseDay(e.r));
      var soon = e.iv >= HZ_MONTH;   // a monthly unit may come earlier, so that no day is overloaded
      why = en ? "Recited; review it " + (soon ? "within " : "in ") + days + (days === 1 ? " day" : " days")
        : (f ? "سمّعتَها، ومراجعتها" : "سمّعتَه، ومراجعته") + (soon ? " خلال " : " بعد ") + arCount(days, AR_DAY);
    }
    if (st.exact && st.bad > 0) why += " · " + (en ? st.bad + (st.bad === 1 ? " wrong word" : " wrong words") : arCount(st.bad, ["كلمة واحدة", "كلمتان", "كلمات", "كلمة"]) + " خطأ");
    return why;
  }
  function hzCardLines(u) { var t = hzUnitTip(u); return u.kind === "s" ? [t[0]] : [t[1], t[2]]; }
  var hzTipEl = null, hzTipY = 0;
  function hzTipClose() { if (hzTipEl) hzTipEl.remove(); hzTipEl = null; }
  document.addEventListener("click", function (e) {
    if (!hzTipEl || hzTipEl.contains(e.target)) return;
    e.stopPropagation(); e.preventDefault(); hzTipClose();
  }, true);
  window.addEventListener("hashchange", hzTipClose); window.addEventListener("scroll", function () { if (hzTipEl && Math.abs(window.scrollY - hzTipY) > 8) hzTipClose(); }, { passive: true });   // the card is fixed: a real scroll closes it (the late scroll event of a scrollIntoView before the tap does not)
  function hzShowTip(c, u) {
    hzTipClose();
    var us = hzUnitStates().s[u.id], m = hzMarkStores();
    var t = hzTipEl = document.createElement("div"); t.className = "hm-tip"; t.setAttribute("role", "dialog");
    hzCardLines(u).forEach(function (l, i) { var d = document.createElement("div"); d.className = i || u.kind === "s" ? "hm-tn" : "hm-tw"; d.textContent = l; t.appendChild(d); });
    var st = document.createElement("div"); st.className = "hm-ts"; st.textContent = hzUnitInfo(u, us, m.S[u.id]); t.appendChild(st);
    var why = hzUnitWhy(u, us, m);
    if (why) { var wy = document.createElement("div"); wy.className = "hm-ty"; wy.textContent = why; t.appendChild(wy); }
    var bs = document.createElement("div"); bs.className = "hm-tbs";
    [["hmOpen", "افتح في المصحف", function () { hzTipClose(); hzOpenUnit(u); }], ["hmTest", "اختبرني", function () { hzTipClose(); hzTestStart({ k: "u", id: u.id, w: load("hzWardWay", "o") }, "m"); }]].forEach(function (x) {
      var b = document.createElement("button"); b.id = x[0]; b.textContent = x[1]; b.onclick = function (e) { e.stopPropagation(); x[2](); }; bs.appendChild(b);
    });
    t.appendChild(bs); document.body.appendChild(t); hzTipY = window.scrollY;
    var r = c.getBoundingClientRect(), w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + "px";
    t.style.top = (r.top - h - 8 < 6 ? r.bottom + 8 : r.top - h - 8) + "px";
  }
  var hzMapY = null;
  function hzUnitName(u) { return u.kind === "s" ? "سورة " + Q.s[u.s0 - 1][0] : "الربع " + ar(u.rub % 4 + 1) + " من الحزب " + ar(Math.floor(u.rub / 4) + 1); }
  function hzCell(u, c) {
    return '<span class="hm-c' + (u.kind === "s" ? " hm-s" : "") + " c" + c + '" role="button" tabindex="0" data-u="' + u.id + '" data-s="' + u.s0 + '" data-p="' + pageOf(u.s0, u.a0) + '" aria-label="' + hzUnitName(u) + '"></span>';
  }
  // 5.31 B2: the juz list (#/hifzmap?j=N): a row per unit in mushaf order: colour chip, name (+ first words of a rub'), last review / gap, and «اختبرني» (the test of that unit)
  function showHifzJuz(j) {
    j = Math.min(30, Math.max(1, j)); titleEl.textContent = "جزء " + ar(j); btnBack.hidden = false;
    hzShowRows("جزء " + ar(j), hzUnits().filter(function (u) { return u.juz === j; }), hzUnitStates());
  }
  // #/hifzmap?old=1: the units carrying an old mark that the words heard do not yet confirm
  function showHifzOld() {
    titleEl.textContent = "مربعات تنتظر التأكيد"; btnBack.hidden = false;
    var us = hzUnitStates();
    hzShowRows("مربعات تنتظر التأكيد", hzOldMarked(us), us);
  }
  function hzShowRows(heading, units, us) {
    var m = hzMarkStores();
    view.innerHTML = '<div class="hm hm-j">' + hzNav("#/hifzmap") + '<h3 class="hz-h">' + heading + "</h3>" + units.map(function (u) { return hzRow(u, us.s[u.id], m); }).join("") + "</div>";
    view.querySelectorAll("[data-test]").forEach(function (b) { b.onclick = function () { hzTestStart({ k: "u", id: b.dataset.test, w: load("hzWardWay", "o") }, "m"); }; });
    window.scrollTo(0, 0);
  }
  function hzRow(u, st, m) {
    var t = hzUnitTip(u), inf = hzUnitInfo(u, st, m.S[u.id]), why = hzUnitWhy(u, st, m);
    var sub = u.kind === "s" ? ar(u.n) + " آية · " + inf : t[2] + " · " + inf;
    return '<div class="hm-row"><i class="hm-c hm-s c' + st.c + '"></i><div><b>' + (u.kind === "s" ? t[0] : t[0] + ' · <span class="qq">' + t[1] + "</span>") + "</b><small>" + sub + "</small>" +
      (why ? '<small class="hm-ty">' + why + "</small>" : "") + '</div><button class="hm-tb" data-test="' + u.id + '">اختبرني</button></div>';
  }
  // shown once, to a reader whose old marks no longer colour some squares
  function hzOldNote(us) {
    if (load("hzWordMap", 0)) return "";
    var n = hzOldMarked(us).length; if (!n) return "";
    var text = hzEn() ? "The map is now more precise: each quarter is coloured by what you recited from it. Your old marks are kept, and " + n + (n === 1 ? " square is" : " squares are") + " waiting for you to confirm."
      : "صارت الخريطة أدقّ: تُلوّن كل ربع بما سمّعتَه منه هو. علاماتك القديمة محفوظة، و" + ar(n) + " من المربعات تنتظر أن تتأكّد منها.";
    return '<div class="hz-note hz-old" role="status"><span>' + text + '</span><div><button type="button" class="hm-tb" id="hmOldGo">تأكّد منها الآن</button>' +
      '<button type="button" class="hz-ib" id="hmOldX" aria-label="إغلاق">' + ic("x") + "</button></div></div>";
  }
  function hzBindOldNote() {
    var go = document.getElementById("hmOldGo"), x = document.getElementById("hmOldX"); if (!go) return;
    go.onclick = function () { save("hzWordMap", 1); location.hash = "#/hifzmap?old=1"; };
    x.onclick = function () { save("hzWordMap", 1); go.closest(".hz-old").remove(); };
  }
  function showHifzMap() {
    titleEl.textContent = "خريطة الحفظ";
    btnBack.hidden = false;
    var pc = hifzPageColors(), us = pc.us, cnt = us.cnt, L = hifzLogData(), U = hzUnits();
    // 5.31 B2: one card per juz (3 per row, juz 30 full width): a cell per unit (8 rub's in juz 1-27, the surahs in juz 28-30); tap a cell = open it, tap the card = the juz list
    var rows = "";
    for (var j = 1; j <= 30; j++) {
      var uj = U.filter(function (u) { return u.juz === j; });
      var sq = uj.map(function (u) { return hzCell(u, us.s[u.id].c); }).join("");
      rows += '<div class="hm-jc j' + j + (j === 30 ? " hm-wide" : "") + '" role="button" tabindex="0" data-j="' + j + '" aria-label="جزء ' + ar(j) + '"><div class="hm-jh"><b>جزء ' + ar(j) + "</b>" + (j >= 28 ? "<small>" + ar(uj.length) + " سورة</small>" : "") + '</div><div class="hm-jb n' + uj.length + '">' + sq + "</div></div>";
    }
    var pct = pc.pct;
    var lg = [["c3", "محفوظة ومراجَعة", cnt[3]], ["c2", "محتاجة مراجعة", cnt[2]], ["c1", "محفوظة جزئيًا", cnt[1]], ["c0", "لم يبدأ بعد", cnt[0]]];
    view.innerHTML = '<div class="hm">' + hzNav("#/hifzmap") + '<div class="hl-top"><div class="hl-ring" style="--p:' + pc.p2 + '"><b>' + ar(pct) + "٪</b></div><div><b>حفظتَ " + ar(pc.words.ok) + " كلمة</b><small>من " + ar(pc.words.all) + " كلمة</small></div></div>" +
      '<div class="hm-lg">' + lg.map(function (l) { return '<span><i class="hm-c ' + l[0] + '"></i>' + l[1] + " (" + ar(l[2]) + ")</span>"; }).join("") + '<button class="hm-i" id="hmInfoBtn" aria-label="معلومات" aria-expanded="false" aria-controls="hmInfo">i</button></div>' +
      '<p class="hint hm-info" id="hmInfo" hidden>كل مربع ربع، والسورة مربع وحدها في الأجزاء ٢٨–٣٠. اضغط على المربع ليظهر اسمه، ومنه «افتح في المصحف» لتفتح آياته مظلّلة، أو «اختبرني» لتختبر نفسك فيه. اضغط في أي مكان خارج البطاقة لإغلاقها. واضغط على الجزء لترى وحداته وتختبر أي واحدة منها. «محتاجة مراجعة» إذا كان المربع مستحقًا في ورد المراجعة أو كانت آخر نتيجة له أقل من ٨٠٪. ويتلون المربع بما تلوته من كلماته وحدها، ويعد محفوظا إذا تلوت ٨٠٪ منها من حفظك ونجحت في اختباره بنسبة ٨٠٪.</p>' + hzOldNote(us) +
      '<div class="hm-grid">' + rows + "</div>" +
      hzMemoList(L) + "</div>";
    document.getElementById("hmFold").ontoggle = function () { hzMemoOpen = this.open; };
    hzBindOldNote();
    var ib = document.getElementById("hmInfoBtn"); ib.onclick = function () { var h = document.getElementById("hmInfo"); h.hidden = !h.hidden; ib.setAttribute("aria-expanded", h.hidden ? "false" : "true"); };
    view.querySelectorAll(".hm-jc").forEach(function (c) {
      var go = function () { hzMapY = window.scrollY; location.hash = "#/hifzmap?j=" + c.dataset.j; };
      c.onclick = function (e) { if (e.target.closest(".hm-c")) return; go(); };
      c.onkeydown = function (e) { if (e.target === c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go(); } };
    });
    if (hzMapY != null) { var my = hzMapY; hzMapY = null; window.scrollTo(0, my); requestAnimationFrame(function () { window.scrollTo(0, my); }); setTimeout(function () { window.scrollTo(0, my); }, 60); }
    // 5.26 #47: tap = open the unit's ayat in the mushaf, highlighted; the «اختبرني» button there starts the test on exactly these ayat
    view.querySelectorAll(".hm-grid .hm-c").forEach(function (c) {
      var u = hzUnit(c.dataset.u);
      // 5.27 #1: the box is a role=button span (not an <a href>): a long press on the phone showed the WebView's «file:///» link preview
      // 5.33: a tap shows the card (no long-press code: a hold just acts as a tap when the finger lifts)
      c.oncontextmenu = function (e) { e.preventDefault(); };
      c.onclick = function (e) { e.preventDefault(); hzShowTip(c, u); };
      c.onkeydown = function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); c.click(); } };
    });
  }

  // ---------- الختمة الجماعية للعيلة ----------
  // q.family = {name, members: [{n, j: [juz], d: [juz done]}]}. Offline: progress is shared as text with a code the others paste back.
  function famClean(G) {
    if (!G || typeof G !== "object" || !Array.isArray(G.members)) return null;
    function juz(a) { var o = []; (Array.isArray(a) ? a : []).forEach(function (x) { if (typeof x === "number" && x % 1 === 0 && x >= 1 && x <= 30 && o.indexOf(x) < 0) o.push(x); }); return o; }
    var ms = [];
    G.members.slice(0, 60).forEach(function (m) {
      if (!m || typeof m.n !== "string" || !m.n.trim()) return;
      var j = juz(m.j); ms.push({ n: m.n.trim().slice(0, 40), j: j, d: juz(m.d).filter(function (x) { return j.indexOf(x) >= 0; }) });
    });
    return { name: typeof G.name === "string" && G.name.trim() ? G.name.trim().slice(0, 60) : "ختمة العائلة", members: ms };
  }
  function familyData() { return famClean(load("family", null)) || { name: "ختمة العائلة", members: [] }; }
  function familyCode(F) { return "QK1:" + btoa(unescape(encodeURIComponent(JSON.stringify(F)))); }
  function familyText(F) {
    var done = 0; F.members.forEach(function (m) { done += m.d.length; });
    return "📖 " + F.name + ": أتممنا " + ar(done) + " من ٣٠ جزء\n" + F.members.map(function (m) {
      return "• " + m.n + ": " + (m.j.length ? m.j.map(function (j) { return ar(j) + (m.d.indexOf(j) >= 0 ? "✓" : ""); }).join("، ") : "لا توجد أجزاء") ;
    }).join("\n") + "\n\nلتحديث الختمة في تطبيق «لوْح»: الختمة الجماعية ← استيراد، والصق هذا الكود:\n" + familyCode(F);
  }
  function showFamily() {
    titleEl.textContent = "الختمة الجماعية";
    btnBack.hidden = false;
    var F = familyData(), done = 0;
    F.members.forEach(function (m) { done += m.d.length; });
    var html = '<div class="fam"><div class="hl-top"><div class="hl-ring" style="--p:' + Math.round(done / 30 * 100) + '"><b>' + ar(done) + '/٣٠</b></div><div><input id="famName" value="' + esc(F.name) + '" aria-label="اسم الختمة"><small>' + ar(F.members.length) + " فرد · اضغط على الجزء عند إتمامه</small></div></div>";
    F.members.forEach(function (m, i) {
      var p = m.j.length ? Math.round(m.d.length / m.j.length * 100) : 0;
      html += '<div class="fam-m"><div class="fam-h"><b>' + esc(m.n) + "</b><small>" + ar(m.d.length) + " من " + ar(m.j.length) + '</small><button class="fam-x" data-x="' + i + '" aria-label="حذف">×</button></div>' +
        '<div class="fam-bar"><i style="width:' + p + '%"></i></div><div class="fam-j">' +
        m.j.map(function (j) { return '<button data-m="' + i + '" data-j="' + j + '"' + (m.d.indexOf(j) >= 0 ? ' class="on"' : "") + ">" + ar(j) + "</button>"; }).join("") + "</div></div>";
    });
    html += '<div class="fam-add"><input id="famNew" placeholder="اسم فرد من العائلة"><button class="continue" id="famAdd">' + ic("plus") + " أضف</button></div>" +
      '<div class="more-row"><button class="continue" id="famSplit">وزّع الأجزاء بالتساوي</button><button class="continue" id="famShare">' + ic("share") + " شارك التقدم</button></div>" +
      '<div class="more-row"><button class="continue" id="famImp">استيراد تحديث</button><button class="continue" id="famReset">ختمة جديدة</button></div>' +
      '<p class="hint">التطبيق لا يرسل شيئًا عبر الإنترنت. عندما يُنهي أحدهم جزءًا يضغط عليه ويشارك التقدم في مجموعة العائلة، ويستورد الباقون الكود.</p></div>';
    view.innerHTML = html;
    function put() { save("family", F); showFamily(); }
    document.getElementById("famName").onchange = function () { F.name = this.value.trim() || "ختمة العائلة"; save("family", F); };
    document.getElementById("famAdd").onclick = function () {
      var n = document.getElementById("famNew").value.trim(); if (!n) return toast("اكتب الاسم الأول");
      F.members.push({ n: n, j: [], d: [] }); put();
    };
    document.getElementById("famSplit").onclick = function () {
      var k = F.members.length; if (!k) return toast("أضف أفراد العائلة أولًا");
      F.members.forEach(function (m, i) { var a = Math.floor(i * 30 / k) + 1, b = Math.floor((i + 1) * 30 / k); m.j = []; for (var j = a; j <= b; j++) m.j.push(j); m.d = m.d.filter(function (x) { return m.j.indexOf(x) >= 0; }); });
      put();
    };
    document.getElementById("famShare").onclick = function () { shareText(familyText(F)); };
    document.getElementById("famImp").onclick = function () {
      askText("الصق رسالة التحديث أو الكود هنا", "", function (t) {
        var m = t.match(/QK1:([A-Za-z0-9+\/=]+)/);
        try { var G = famClean(JSON.parse(decodeURIComponent(escape(atob(m[1]))))); if (!G) throw 0;
          // merge: a juz marked done anywhere stays done
          G.members.forEach(function (g) { var o = F.members.filter(function (x) { return x.n === g.n; })[0]; if (o) g.d.forEach(function (j) { if (o.d.indexOf(j) < 0) o.d.push(j); }); });
          F.members.forEach(function (o) { var g = G.members.filter(function (x) { return x.n === o.n; })[0]; if (g) o.d.forEach(function (j) { if (g.d.indexOf(j) < 0 && g.j.indexOf(j) >= 0) g.d.push(j); }); });
          F = G; put(); toast("تم تحديث الختمة");
        } catch (e) { toast("هذا الكود غير مفهوم"); }
      }, 20000);
    };
    document.getElementById("famReset").onclick = function () { askYes((window.T || String)("نبدأ ختمة جديدة بنفس الأفراد؟"), function () { F.members.forEach(function (m) { m.d = []; }); put(); }); };
    view.querySelectorAll("[data-x]").forEach(function (b) { b.onclick = function () { askYes(window.LANG === "en" ? "Remove " + F.members[+b.dataset.x].n + "?" : "نحذف " + F.members[+b.dataset.x].n + "؟", function () { F.members.splice(+b.dataset.x, 1); put(); }, "حذف", true); }; });
    view.querySelectorAll(".fam-j button").forEach(function (b) { b.onclick = function () {
      var m = F.members[+b.dataset.m], j = +b.dataset.j, k = m.d.indexOf(j);
      if (k >= 0) m.d.splice(k, 1); else m.d.push(j);
      var all = 0; F.members.forEach(function (x) { all += x.d.length; });
      save("family", F); showFamily(); if (k < 0 && all === 30) cheer("ختمتوا القرآن، تقبّل الله منكم");
    }; });
  }

  // ---------- المحفّظ والطالب (S11, 5.18) ----------
  // The student's last test (q.lastTest) goes to the teacher as text with a QK2: code (base64 JSON, like QK1 of the
  // family khatma): name, day, kind (m = on the mushaf, w = by words), range, score, ayat forgotten. The teacher pastes
  // codes into «طلابي» (q.students {name: [results]}). Nothing goes over the internet.
  function akCmp(x, y) { var a = x.split(":"), b = y.split(":"); return a[0] - b[0] || a[1] - b[1]; }
  function lastTestSave(r) { r.d = todayStr(); save("lastTest", r); }
  function akName(k) { var sa = k.split(":"); return Q.s[sa[0] - 1][0] + " " + ar(+sa[1]); }
  function ltRange(r) {
    var a = r.r[0].split(":"), b = r.r[1].split(":");
    return a[0] === b[0] ? "سورة " + Q.s[a[0] - 1][0] + (a[1] === "1" && +b[1] === Q.s[b[0] - 1][3] ? "" : " " + ar(+a[1]) + "–" + ar(+b[1])) : akName(r.r[0]) + " – " + akName(r.r[1]);
  }
  function ltLastLine(r) {   // C17: the hifzlog's «آخر اختبار» line; the English one is built here (the Arabic ltRange also feeds the teacher's text)
    if (!hzEn()) return "آخر اختبار: " + ltRange(r) + " · " + ar(r.sc) + "٪";
    var a = r.r[0].split(":"), b = r.r[1].split(":"), full = a[1] === "1" && +b[1] === Q.s[b[0] - 1][3], nm = function (k) { return hzSn(+k[0]) + " " + (+k[1]); };
    return "Last test: " + (a[0] === b[0] ? "Surah " + hzSn(+a[0]) + (full ? "" : " " + (+a[1]) + "–" + (+b[1])) : nm(a) + " – " + nm(b)) + " · " + r.sc + "%";
  }
  function ltDay(d) { return d.split("-").reverse().map(function (n) { return ar(+n); }).join("/"); }
  function teacherCode(r) { return "QK2:" + btoa(unescape(encodeURIComponent(JSON.stringify(r)))); }
  // A result record as the app writes it: n name, r ["s:a","s:a"], d "Y-M-D", k "m"|"w", sc 0..100, ay count, miss ["s:a"]. Anything else is dropped.
  function akOk(k) { var m = typeof k === "string" && /^(\d{1,3}):(\d{1,3})$/.exec(k); return !!m && +m[1] >= 1 && +m[1] <= 114 && +m[2] >= 1 && +m[2] <= Q.s[m[1] - 1][3]; }
  function ltClean(r) {
    if (!r || typeof r !== "object" || typeof r.n !== "string") return null;
    var n = r.n.trim().slice(0, 40);
    if (!n || n === "__proto__" || n === "constructor" || n === "prototype") return null;
    if (!Array.isArray(r.r) || r.r.length !== 2 || !akOk(r.r[0]) || !akOk(r.r[1])) return null;
    if (typeof r.d !== "string" || !/^\d{4}-\d{1,2}-\d{1,2}$/.test(r.d)) return null;
    if (r.k !== "m" && r.k !== "w") return null;
    if (typeof r.sc !== "number" || !(r.sc >= 0 && r.sc <= 100)) return null;
    var o = { n: n, d: r.d, k: r.k, r: [r.r[0], r.r[1]], sc: r.sc };
    if (typeof r.ay === "number" && r.ay >= 0 && r.ay <= 6236) o.ay = r.ay;
    if (r.miss !== undefined) { if (!Array.isArray(r.miss) || r.miss.length > 300 || !r.miss.every(akOk)) return null; o.miss = r.miss.slice(); }
    return o;
  }
  function teacherParse(t) {
    var out = [], re = /QK2:([A-Za-z0-9+\/=]+)/g, m;
    while ((m = re.exec(t || ""))) { try { var r = ltClean(JSON.parse(decodeURIComponent(escape(atob(m[1]))))); if (r) out.push(r); } catch (e) {} }
    return out;
  }
  window.QA_tc = { code: teacherCode, parse: teacherParse };
  function teacherText(r) {
    return "📖 نتيجة اختبار الحفظ: " + r.n + "\n" + ltRange(r) + " (" + (r.k === "w" ? "بالكلمات" : "على المصحف") + ") · " + ltDay(r.d) + "\nالنتيجة: " + ar(r.sc) + "٪" +
      (r.ay ? " · " + ar(r.ay) + " آية" : "") + (r.miss && r.miss.length ? "\nنسيت: " + r.miss.map(akName).join("، ") : "") +
      "\n\nللمحفّظ: افتح «طلابي» في تطبيق «لوْح» والصق هذه الرسالة:\n" + teacherCode(r);
  }
  function teacherSend() {
    var r = load("lastTest", null); if (!r) return;
    var n = load("myName", "");
    if (!n) { askText("اسمك (ليعرفك المحفّظ)", "", function (v) { save("myName", v); r.n = v; shareText(teacherText(r)); }, 40); return; }
    r.n = n; shareText(teacherText(r));
  }
  function showStudents() {
    titleEl.textContent = "طلابي";
    btnBack.hidden = false;
    var S0 = load("students", {}), S = {};
    if (S0 && typeof S0 === "object") Object.keys(S0).forEach(function (n) { var L = Array.isArray(S0[n]) ? S0[n].map(ltClean).filter(Boolean) : []; if (L.length) S[n] = L; });
    var names = Object.keys(S).sort();
    var html = '<div class="tc"><p class="hint">يجري الطالب اختبار الحفظ، ثم من «المراجعة» يضغط «أرسل للمحفّظ». الصق رسالته هنا (يمكن أكثر من رسالة دفعة واحدة).</p>' +
      '<textarea class="input" id="tcIn" rows="3" placeholder="الصق رسالة الطالب أو الكود"></textarea><button class="continue" id="tcAdd">' + ic("plus") + " أضف النتيجة</button>";
    if (!names.length) html += '<p class="hint">لا يوجد طلاب بعد.</p>';
    names.forEach(function (n) {
      var L = S[n], last = L[0], avg = Math.round(L.reduce(function (t, r) { return t + r.sc; }, 0) / L.length);
      html += '<details class="tc-st"><summary><b>' + esc(n) + "</b><small>" + ar(L.length) + " اختبار · آخر نتيجة " + ar(last.sc) + "٪ · المتوسط " + ar(avg) + "٪</small></summary>" +
        L.map(function (r) {
          return '<div class="tc-r"><div><b>' + ltRange(r) + '</b><span class="tc-sc' + (r.sc < 70 ? " low" : "") + '">' + ar(r.sc) + "٪</span></div><small>" + ltDay(r.d) + " · " + (r.k === "w" ? "بالكلمات" : "على المصحف") + "</small>" +
            (r.miss && r.miss.length ? '<div class="tc-miss">' + r.miss.map(function (k) { var sa = k.split(":"); return '<a href="#/a/' + sa[0] + "/" + sa[1] + '">' + akName(k) + "</a>"; }).join("") + "</div>" : "") + "</div>";
        }).join("") + '<button class="tc-del" data-n="' + esc(n) + '">احذف الطالب</button></details>';
    });
    view.innerHTML = html + "</div>";
    document.getElementById("tcAdd").onclick = function () {
      var rs = teacherParse(document.getElementById("tcIn").value), added = 0;
      if (!rs.length) return toast("لا يوجد كود QK2 في هذه الرسالة");
      rs.forEach(function (r) {
        var L = S[r.n] = S[r.n] || [], id = JSON.stringify([r.d, r.k, r.r, r.sc]);
        if (L.some(function (x) { return JSON.stringify([x.d, x.k, x.r, x.sc]) === id; })) return;
        L.push(r); added++;
      });
      Object.keys(S).forEach(function (n) { S[n].sort(function (a, b) { return parseDay(b.d) - parseDay(a.d); }); S[n] = S[n].slice(0, 100); });
      save("students", S); showStudents(); toast(added ? "أُضيفت " + ar(added) + " نتيجة" : "هذه النتيجة موجودة سابقًا");
    };
    view.querySelectorAll(".tc-del").forEach(function (b) { b.onclick = function () { askYes(window.LANG === "en" ? "Remove " + b.dataset.n + "?" : "نحذف " + b.dataset.n + "؟", function () { delete S[b.dataset.n]; save("students", S); showStudents(); }, "حذف", true); }; });
  }

  // ---------- فهرس مواضيع القرآن ----------
  function showTopics(g, i) {
    titleEl.textContent = "مواضيع القرآن";
    btnBack.hidden = false;
    var T = window.TOPICS || []; window.scrollTo(0, 0);
    if (g != null && T[g] && T[g].t[i]) {
      var t = T[g].t[i]; titleEl.textContent = t.n;
      view.innerHTML = '<div class="tp"><p class="hint">' + ar(t.a.length) + " آية</p>" + t.a.map(function (x) {
        return '<a class="tp-a" href="#/s/' + x[0] + "/" + x[1] + '"><p>' + Q.t[x[0] - 1][x[1] - 1] + ' <span class="ayah-no">﴿' + ar(x[1]) + "﴾</span></p><small>" + Q.s[x[0] - 1][0] + " · " + ar(x[1]) + "</small></a>";
      }).join("") + "</div>";
      return;
    }
    view.innerHTML = '<div class="tp">' + T.map(function (G, gi) {
      return '<h3 class="tp-g">' + G.g + '</h3><div class="tp-list">' + G.t.map(function (t, ti) { return '<a href="#/topics/' + gi + "/" + ti + '"><b>' + t.n + "</b><small>" + ar(t.a.length) + " آية</small></a>"; }).join("") + "</div>";
    }).join("") + '<p class="about">الفهرس مولَّد من جذور الكلمات ونص المصحف الموجود في التطبيق نفسه، فقد تفوته آية تتحدث عن الموضوع دون أن تذكر لفظه.</p></div>';
  }

  // ---------- المزيد ----------
  // ---------- #/prayerlog: weekly prayer tracker (5 prayers x 7 days, Saturday first). q.prayLog = {"YYYY-MM-DD": bitmask, bit0 = fajr .. bit4 = isha} (local dates) ----------
  var PL_DAYS = ["السبت", "الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
  function plKey(d) { return d.getFullYear() + "-" + (d.getMonth() < 9 ? "0" : "") + (d.getMonth() + 1) + "-" + (d.getDate() < 10 ? "0" : "") + d.getDate(); }
  // The month name(s) of the week shown: Gregorian and Hijri, «نوفمبر – ديسمبر ٢٠٢٦» when the week spans two months.
  var PL_GM_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"],
    PL_GM_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function plSpan(a, b, yr) {   // a, b = [monthName, year]; yr = text added after the year (Hijri: « هـ»)
    var en = window.LANG === "en", sep = " – ", y = function (v) { return en ? String(v) : ar(v); };
    if (a[0] === b[0] && a[1] === b[1]) return a[0] + " " + y(a[1]) + yr;
    if (a[1] === b[1]) return a[0] + sep + b[0] + " " + y(a[1]) + yr;
    return a[0] + " " + y(a[1]) + sep + b[0] + " " + y(b[1]) + yr;
  }
  // The two parts are buttons: they pick the day numbers under the weekday names (q.plCal "g" | "h").
  function plMonths(d1, d2, cal) {
    var en = window.LANG === "en", g = function (d) { return [(en ? PL_GM_EN : PL_GM_AR)[d.getMonth()], d.getFullYear()]; },
      out = plSpan(g(d1), g(d2), ""), h1 = hijri(d1), h2 = hijri(d2);
    if (!(h1 && h2)) return out;
    var hm = function (h, d) { return [en ? HIJRI_EN[h.month - 1] : new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { month: "long" }).format(d), h.year]; },
      btn = function (k, t) { return '<button type="button" class="pl-cal' + (cal === k ? " on" : "") + '" data-cal="' + k + '" aria-pressed="' + (cal === k ? "true" : "false") + '">' + t + "</button>"; };
    return btn("g", out) + " · " + btn("h", plSpan(hm(h1, d1), hm(h2, d2), en ? " AH" : " هـ"));
  }
  function showPrayerLog() {
    titleEl.textContent = "متابعة الصلوات";
    btnBack.hidden = false;
    var off = 0, pr = PRAYERS.filter(function (p) { return p[0] !== "sunrise"; }), tl = function (x) { return window.T ? window.T(x) : x; };
    function draw() {
      var now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), log = load("prayLog", {}), loc = load("qiblaLoc", null), cfg = prayerCfg();
      var start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (today.getDay() + 1) % 7 + off * 7), days = [], done = 0, elig = 0;
      for (var i = 0; i < 7; i++) days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
      var cal = load("plCal", "g") === "h" && hijri(days[0]) ? "h" : "g";
      var html = '<div class="pl"><p class="pl-mo" id="plMonth">' + plMonths(days[0], days[6], cal) + '</p><p class="hint">اضغط على الصلاة التي أدّيتها. تُفتح الخانة عند دخول وقتها.</p><div class="pl-grid" role="group" aria-label="متابعة الصلوات"><span></span>' +
        days.map(function (d) { return '<span class="pl-h' + (d.getTime() === today.getTime() ? " pl-t" : "") + '">' + PL_DAYS[(d.getDay() + 1) % 7] + "<b>" + ar(cal === "h" ? hijri(d).day : d.getDate()) + "</b></span>"; }).join("");
      pr.forEach(function (p, k) {
        html += '<span class="pl-n">' + p[1] + "</span>";
        days.forEach(function (d) {
          var ok = d <= today, on = (log[plKey(d)] || 0) >> k & 1;
          if (ok && d.getTime() === today.getTime() && loc) { var t = prayerTimes(d, loc[0], loc[1], cfg.method, cfg.hanafi)[p[0]]; ok = t <= now; }
          if (ok) { elig++; if (on) done++; }
          html += '<button class="pl-c' + (on ? " on" : "") + '" data-d="' + plKey(d) + '" data-k="' + k + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + tl(p[1]) + " " + tl(PL_DAYS[(d.getDay() + 1) % 7]) + '"' + (ok ? "" : " disabled") + ">" + (on ? ic("check") : "") + "</button>";
        });
      });
      html += '</div><div class="pl-sum" id="plSum">' + ar(done) + " من " + ar(elig) + '</div><div class="pl-nav"><button class="continue" id="plPrev">الأسبوع السابق</button>' +
        '<button class="continue" id="plNext"' + (off >= 0 ? " disabled" : "") + ">الأسبوع التالي</button></div></div>";
      var y = window.scrollY; view.innerHTML = html; window.scrollTo(0, y);
      view.querySelectorAll(".pl-c").forEach(function (b) { b.onclick = function () {
        var lg = load("prayLog", {}), v = (lg[b.dataset.d] || 0) ^ (1 << +b.dataset.k);
        if (v) lg[b.dataset.d] = v; else delete lg[b.dataset.d];
        save("prayLog", lg); draw(); }; });
      view.querySelectorAll(".pl-cal").forEach(function (b) { b.onclick = function () { save("plCal", b.dataset.cal); draw(); }; });
      document.getElementById("plPrev").onclick = function () { off--; draw(); };
      document.getElementById("plNext").onclick = function () { if (off < 0) { off++; draw(); } };
    }
    draw();
  }
  // ---------- #/radio: official Quran radio (#34 phase 2). Native RadioService plays; q.radioCountry = eg|tn|qa|other, q.radioLast = last station id ----------
  var RADIO = [
    { id: "eg-quran", c: "eg", name: "إذاعة القرآن الكريم من القاهرة", owner: "الهيئة الوطنية للإعلام (ماسبيرو)", src: "https://www.maspero.eg/stream/7", url: "https://stream.radiojar.com/8s5u5tpdtwzuv" },
    { id: "tn-zaitouna", c: "tn", name: "إذاعة الزيتونة للقرآن الكريم", owner: "الإذاعة التونسية", src: "https://radiotunisienne.tn", url: "https://radio.radiotunisienne.tn/radiozaitouna" },
    { id: "qa-1", c: "qa", name: "إذاعة القرآن الكريم", owner: "مؤسسة قطر للإعلام", src: "https://quranradio.qa/", url: "https://live.kwikmotion.com/qmcquranradiolive/quranradio/playlist.m3u8" },
    { id: "qa-2", c: "qa", name: "إذاعة القرآن الكريم – القناة الثانية", owner: "مؤسسة قطر للإعلام", src: "https://quranradio.qa/", url: "https://live.kwikmotion.com/qmcquranradio2live/quranradio2/playlist.m3u8" },
    // 5.43 (user: more Quran-only stations, each stream checked 4 times on 2026-11-27, plans/radio-more-5.43.html, and playing
    // in the app on the emulator; Sharjah left out: its icecast audio/aacp stream never starts in Android MediaPlayer)
    { id: "sa-quran", c: "sa", name: "إذاعة القرآن الكريم من السعودية", owner: "هيئة الإذاعة والتلفزيون", src: "https://aloula.sba.sa/ar/live/quranradio", url: "https://stream.radiojar.com/0tpy1h0kxtzuv" },
    { id: "jo-quran", c: "jo", name: "إذاعة القرآن الكريم الأردنية", owner: "مؤسسة الإذاعة والتلفزيون الأردنية", src: "https://www.jrtv.gov.jo/radio", url: "https://jrtv-live.ercdn.net/jrradio/quranradio.m3u8" },
    { id: "dz-quran", c: "dz", name: "إذاعة القرآن الكريم من الجزائر", owner: "الإذاعة الجزائرية", src: "https://my.radioalgerie.dz/fr/coran", url: "https://webradio1.tda.dz:8001/Coran_64K.mp3" },
    { id: "om-quran", c: "om", name: "إذاعة القرآن الكريم من سلطنة عُمان", owner: "وزارة الإعلام العُمانية", src: "https://ayn.om/", url: "https://partwota.cdn.mgmlcdn.com/quranrdoorg/quranrdo.stream_aac/chunklist.m3u8" },
    { id: "bh-quran", c: "bh", name: "إذاعة القرآن الكريم من البحرين", owner: "هيئة شؤون الإعلام", src: "https://www.mia.gov.bh/media-center/quran-kareem-106-1", url: "https://5c7b683162943.streamlock.net/live/ngrp:radio-106-1_all/playlist.m3u8" }];
  // lat min/max, lon min/max. Checked in this order: the small countries first, since the boxes of their big neighbours overlap them.
  // Egypt ends at 35.0 E (Taba) so north-west Saudi Arabia (Tabuk) is not taken for Egypt.
  var RADIO_BOX = { bh: [25.5, 26.4, 50.3, 50.9], qa: [24.4, 26.2, 50.7, 51.7], jo: [29.2, 33.4, 34.9, 39.3],
    tn: [30.2, 37.6, 7.5, 11.6], om: [16.6, 26.4, 52.0, 59.9], dz: [18.9, 37.1, -8.7, 12.0], eg: [22.0, 31.7, 24.7, 35.0], sa: [16.3, 32.2, 34.5, 55.7] };
  // Arabic and English names side by side: «تونس» and «الجزائر» are also city names in i18n.js (Tunis, Algiers), so the
  // country list does not go through the text translation.
  var RADIO_C = [["jo", "الأردن", "Jordan"], ["bh", "البحرين", "Bahrain"], ["dz", "الجزائر", "Algeria"], ["sa", "السعودية", "Saudi Arabia"],
    ["tn", "تونس", "Tunisia"], ["om", "عُمان", "Oman"], ["qa", "قطر", "Qatar"], ["eg", "مصر", "Egypt"], ["other", "دولة أخرى", "Another country"]];
  var radioSt = { st: "stopped", id: "", reason: "" };
  function radioBridge() { try { return typeof AppBridge !== "undefined" && AppBridge.radioPlay ? AppBridge : null; } catch (e) { return null; } }
  function radioCountry() {
    var c = load("radioCountry", null);
    if (c) return c;
    var loc = load("qiblaLoc", null);
    if (loc) for (var k in RADIO_BOX) { var b = RADIO_BOX[k]; if (loc[0] >= b[0] && loc[0] <= b[1] && loc[1] >= b[2] && loc[1] <= b[3]) return k; }
    return "other";
  }
  window.onRadio = function (s) { try { radioSt = s || radioSt; if (document.getElementById("rdList") && window.radioDraw) window.radioDraw(); } catch (e) {} };
  function showRadio() {
    titleEl.textContent = "إذاعة القرآن الكريم";
    btnBack.hidden = false;
    var br = radioBridge();
    if (br) { try { radioSt = JSON.parse(br.radioState()); } catch (e) {} }
    function draw() {
      var cc = radioCountry(), list = RADIO.filter(function (s) { return s.c === cc; }), note = "";
      if (!list.length) { list = RADIO; note = '<p class="hint" id="rdNote">لا تتوفر إذاعة رسمية لدولتك في التطبيق بعد، وهذه الإذاعات المتاحة.</p>'; }
      var html = '<div class="rd"><label class="rd-c"><span>الدولة</span><select id="rdCountry">' + RADIO_C.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === cc ? " selected" : "") + ">" + (window.LANG === "en" ? c[2] : c[1]) + "</option>"; }).join("") + "</select></label>" + note +
        (br ? "" : '<p class="hint" id="rdNoBridge">الإذاعة متاحة في تطبيق أندرويد فقط.</p>') + '<div id="rdList">';
      list.forEach(function (s) {
        var mine = radioSt.id === s.id, st = mine ? radioSt.st : "stopped", msg = "";
        if (mine && st === "loading") msg = "جارٍ الاتصال…";
        else if (mine && st === "error") msg = radioSt.reason === "offline" ? "لا يوجد اتصال بالإنترنت." : "تعذّر الاتصال بالإذاعة الآن، حاول لاحقًا.";
        var label = st === "playing" ? "إيقاف مؤقت" : st === "loading" ? "إيقاف الإذاعة" : "تشغيل الإذاعة";
        var pause = st === "playing" || st === "loading", tl = window.T || String;
        html += '<div class="rd-card" data-id="' + s.id + '"><div class="rd-info"><div class="rd-name">' + s.name + '</div><div class="rd-own"><span>المصدر:</span> <span>' + s.owner + '</span> · <a href="' + s.src + '" target="_blank" rel="noopener">الصفحة الرسمية</a></div></div>' +
          '<button class="rd-btn' + (st === "playing" ? " on" : "") + '" data-id="' + s.id + '" aria-pressed="' + (st === "playing" ? "true" : "false") + '" aria-label="' + tl(label) + '"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' +
          (pause ? '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>' : '<path d="M8 5.5v13l11-6.5z"/>') + "</svg></button>" +
          (msg ? '<div class="rd-msg' + (st === "error" ? " err" : "") + '" role="status">' + msg + "</div>" : "") + "</div>";
      });
      view.innerHTML = html + "</div></div>";
      document.getElementById("rdCountry").onchange = function () { save("radioCountry", this.value); draw(); };
      view.querySelectorAll(".rd-btn").forEach(function (b) { b.onclick = function () {
        var s = RADIO.filter(function (x) { return x.id === b.dataset.id; })[0], b2 = radioBridge(), mine = radioSt.id === s.id;
        if (!b2) return;
        try {
          if (mine && radioSt.st === "playing") b2.radioPause();
          else if (mine && radioSt.st === "loading") b2.radioStop();
          else if (mine && radioSt.st === "paused") b2.radioResume();
          else { save("radioLast", s.id); b2.radioPlay(s.id, s.url, s.name, s.owner); }
        } catch (e) {}
      }; });
    }
    window.radioDraw = draw;
    draw();
  }
  // ---------- C14a: مركز الحفظ (#/hifz): the programme card, today's review outside the programme, the tools ----------
  // Reads q.hzProg only (never loads hzprog.js: no need("hzp"), no HZP.*): the card's line is p.sum / p.sumEn, written when the plan is saved.
  // hzInScope is the same check as HZP.inScope in web/hzprog.js, on a unit's first and last ayah (u.s0:u.a0 .. u.s1:u.a1); keys compare as surah, then ayah.
  function hzKeyCmp(a, b) { var x = a.split(":"), y = b.split(":"); return x[0] !== y[0] ? x[0] - y[0] : x[1] - y[1]; }
  function hzInScope(p, u) {
    for (var i = 0; i < (p.adopt || []).length; i++) if (p.adopt[i].u === u.id) return p.adopt[i].st === "in";   // adopted: in; waiting for adoption: out
    if (p.nn) return false;   // C22b: a placement-only plan is its declared (adopted) units only
    return hzKeyCmp(u.s0 + ":" + u.a0, p.to) <= 0 && hzKeyCmp(u.s1 + ":" + u.a1, p.from) >= 0;
  }
  function hzProgOn() { if (!majlisOn()) return null; var p = load("hzProg", null); return p && (p.st === "on" || p.st === "pause") ? p : null; }
  // today's ward: [all, those inside the running programme's scope]
  function hzDueSplit(p) {
    var due = hzWard().list, n = 0;   // 5.58: the ward of today, the same number as on home and in «المراجعة»
    if (p) due.forEach(function (x) { if (hzInScope(p, x.u)) n++; });
    return [due.length, n];
  }
  function showHifzHub() {
    var en = hzEn(), L = function (a, e) { return en ? e : a; }, p = hzProgOn(), sp = hzDueSplit(p), out = sp[0] - sp[1];
    titleEl.textContent = L("الحفظ", "Memorise");
    btnBack.hidden = true;
    // C18 (Q5): the majlis scene under the first card's title in both states; hzSprite lives in app.js, so the hub still never loads hzprog.js
    hzSprite();
    var hubScene = '<svg class="hub-scn" viewBox="0 0 360 176" aria-hidden="true" focusable="false"><use href="#hz-scn" width="360" height="176"/></svg>';
    var card = !majlisOn() ? "" : p
      ? "<h3>" + L("مجلسك اليوم", "Today's session") + "</h3>" + ((en && p.sumEn) || p.sum ? '<p class="hint">' + ((en && p.sumEn) || p.sum) + "</p>" : "") +
        hubScene + '<button type="button" class="hz-btn block" data-go="#/talqin/p">' + L("ادخل المجلس", "Enter the session") + "</button>"
      : "<h3>" + L("ابدأ برنامج الحفظ", "Start the memorisation programme") + '</h3><p class="hint">' + L("مجلسك: خطة يومية يتابعك فيها الشيخ", "Your session: a daily plan the shaykh follows with you") +
        "</p>" + hubScene + '<button type="button" class="hz-btn block" data-go="#/talqin/p">' + L("ابدأ", "Start") + "</button>";
    var T = [["#/talqin", "wave", "sun", "التلقين", "Talqin", "اسمع وردّد", "Listen and repeat"], ["#/hifztest", "eyeoff", "tjw", "اختبار الحفظ", "Memorisation test", "اختبر أي موضع", "Test any passage"],
      ["#/mutash", "list", "qra", "المتشابهات", "Similar verses", "فرّق المتشابه", "Tell similar verses apart"], ["#/hifzmap", "grid", "tjw", "خريطة الحفظ", "Memorisation map", "أين وصلت", "Where you are"],
      ["#/hifzlog", "check", "qib", "سجل المراجعة", "Review log", "كل المواعيد", "All due dates"]];
    view.innerHTML = (card ? '<div class="hub-card">' + card + "</div>" : "") +
      (out > 0 ? '<div class="hub-card"><div class="hub-row"><div><h3>' + (p ? L("مراجعة اليوم (خارج البرنامج): ", "Today's review (outside the programme): ") : L("مراجعة اليوم: ", "Today's review: ")) + hzCnt(out, "quarter") +
        '</h3></div><button type="button" class="hz-btn sm" data-go="#/hifzlog">' + L("راجع", "Review") + "</button></div></div>" : "") +
      '<section class="more-g"><h3 class="more-h">' + L("أدوات", "Tools") + '</h3><div class="tiles more tools">' + T.map(function (t, i) {
        return '<button class="tile' + (!i ? " main" : "") + '" data-h="' + t[0] + '"><span class="tile-ic ' + t[2] + '">' + ic(t[1]) + "</span><span>" + L(t[3], t[4]) + "<small>" + L(t[5], t[6]) + "</small></span></button>"; }).join("") + "</div></section>";
    view.querySelectorAll("[data-go], .tile").forEach(function (b) { b.onclick = function () { location.hash = b.dataset.go || b.dataset.h; }; });
  }
  function showMore() {
    titleEl.textContent = "المزيد";
    btnBack.hidden = true;
    // 5.11 G4: the tools in titled groups, settings at the bottom (C14a: the memorisation tools moved to the «الحفظ» tab, #/hifz)
    var G = [["القراءة والختمة", [["#/khatma", "target", "الختمة والعلامات", "kh"], ["#/family", "users", "ختمة العائلة", "kh"], ["#/students", "users", "طلابي", "tjw"], ["#/topics", "list", "مواضيع القرآن", "qra"], ["#/stats", "chart", "الإحصائيات", "qib"]]],
      ["التجويد والقراءات", [["#/tajweed", "wave", "أحكام التجويد", "tjw"], ["#/qiraat", "book", "القراءات العشر", "qra"]]],
      ["أدعية وعبادات", [["#/duas", "hands", "أدعية مختارة", "sun"], ["#/tasbih", "beads", "السبحة", "sun"], ["#/qibla", "compass", "اتجاه القبلة", "qib"], ["#/imsakia", "calendar", "إمساكية رمضان", "kh"], ["#/prayerlog", "check", "متابعة الصلوات", "kh"], ["#/radio", "wave", "إذاعة القرآن الكريم", "tjw"]]]];
    view.innerHTML = G.map(function (g) {
      return '<section class="more-g"><h3 class="more-h">' + g[0] + '</h3><div class="tiles more">' + g[1].map(function (t, i) { return '<button class="tile' + (g[1].length % 2 && !i ? " main" : "") + '" data-h="' + t[0] + '"><span class="tile-ic ' + t[3] + '">' + ic(t[1]) + "</span>" + t[2] + "</button>"; }).join("") + "</div></section>";
    }).join("") +
      '<div class="more-row"><button class="continue" id="mSet">' + ic("gear") + ' الإعدادات</button><button class="continue" id="mWel">' + ic("rep") + " شاشة الترحيب</button></div>";
    view.querySelectorAll(".tile").forEach(function (b) { b.onclick = function () { location.hash = b.dataset.h; }; });
    document.getElementById("mSet").onclick = function () { document.getElementById("btnSettings").click(); };
    document.getElementById("mWel").onclick = showWelcome;
  }

  // ---------- الترحيب أول مرة: الطبعة، المدينة، التذكيرات ----------
  function showWelcome() {
    var step = 0, d = document.createElement("div"); d.className = "wel"; document.body.appendChild(d);
    var rc = remCfg(), cfg = prayerCfg();
    // 5.23: wEd = the edition being fetched from this screen ({id, err}); wMd = the recitation model being fetched ({err}).
    var wEd = null, wMd = null, wRetry = "التحميل فشل. تأكّد من الإنترنت وحاول مرة أخرى", prevDl = window.onEdDl;
    function done() { window.onEdDl = prevDl; save("onboarded", true); if (mode === "pages" && !edReady(edition)) { mode = "text"; save("mode", "text"); applySettings(); } d.remove(); syncAlarms(); route(); setTimeout(tour.auto, 700); }
    function next() { if (step < 3) { step++; paint(); } else done(); }
    // The same download events as Settings (onEdDl) also drive the bars here: edition bars carry data-dlp (updated by
    // onEdDl itself); the model's one bar (shared runtime + pack) is updated here; errors repaint the step.
    window.onEdDl = function (e, v) {
      prevDl(e, v);
      if (!d.isConnected) return;
      var m = /^asrnvp?$/.test(e);
      if (v === "error") { if (wEd && wEd.id === e) wEd.err = true; else if (m && wMd) wMd.err = true; else return; paint(); return; }
      if (v === "done") { if (m && !wMd && step === 2 && e === "asrnvp") paint(); return; }
      if (wEd && wEd.id === e && typeof v === "number") {   // onEdDl's own lookup hits Settings' hidden bar first, so this one is set here
        var eb = d.querySelector('[data-dlp="' + e + '"]');
        if (eb) { eb.querySelector("i").style.width = v + "%"; eb.nextElementSibling.textContent = v + "%"; }
      } else if (v === "wait" && wEd && wEd.id === e) { var wb = d.querySelector('[data-dlp="' + e + '"]'); if (wb) wb.nextElementSibling.textContent = "انقطع الإنترنت، سيُستأنف التنزيل تلقائيًا…"; }
      if (m && typeof v === "number") {
        var pc = Math.round((asrPacks("asrnv").indexOf(e) * 100 + v) / 2), bar = d.querySelector("[data-wm]");
        if (bar) { bar.querySelector("i").style.width = pc + "%"; bar.nextElementSibling.textContent = pc + "%"; }
      }
    };
    var shownStep = -1;   // the step on screen: a repaint of the same step (a choice tapped) must not replay the card's slide-in
    function paint() {
      var still = step === shownStep; shownStep = step;
      var LAST = 3, dots = '<div class="wel-dots">' + [0, 1, 2, 3].map(function (i) { return "<i" + (i === step ? ' class="on"' : "") + "></i>"; }).join("") + "</div>", body;
      if (step === 0) body = '<div class="wel-ic">' + ic("book") + "</div><h2>أهلًا بك في «لوْح»</h2><p>اختر المصحف الذي اعتدت القراءة فيه. يمكنك تغييره لاحقًا من الإعدادات.</p>" + (keepBack ? '<p class="wel-got">✓ ' + (window.LANG === "en" ? "Your memorisation and reading data is back, as saved on " : "عادت إليك بيانات حفظك وقراءتك كما حُفظت يوم ") + keepDay(keepBack) + "</p>" : "") +
        '<div class="wel-opts">' + ["kfgqpc", "kfold", "shamarly", "harmain"].filter(function (k) { return EDS[k]; }).map(function (k) {
          var sel = wEd ? wEd.id === k : k === edition && mode === "pages", st = "";
          if (wEd && wEd.id === k) st = wEd.err ? '<span class="wel-err">' + wRetry + '</span><span class="wel-retry">إعادة المحاولة</span>' :
            '<span class="wel-dlt">جاري التحميل</span><span class="dl-p" data-dlp="' + k + '"><i style="width:' + Math.max(0, edPct[k] || 0) + '%"></i></span><small>' + Math.max(0, edPct[k] || 0) + "%</small>";
          return '<button data-e="' + k + '"' + (sel ? ' class="on"' : "") + ">" + EDS[k].name + st + "</button>"; }).join("") +
        '<button data-e="text"' + (!wEd && mode === "text" ? ' class="on"' : "") + ">نص مشكول (بدون صور)</button></div>";
      else if (step === 1) {
        var loc = load("qiblaLoc", null);
        body = '<div class="wel-ic">' + ic("pin") + "</div><h2>مدينتك</h2><p>لمواقيت الصلاة والأذان والقبلة. يتم كل الحساب على الهاتف بدون إنترنت.</p>" +
          '<button class="continue" id="wGps">' + ic("pin") + ' استخدم موقعي</button><select class="input" id="wCity"><option value="">أو اختر مدينة…</option>' +
          CITIES.map(function (c, i) { return '<option value="' + i + '"' + (loc && loc[2] === c[0] ? " selected" : "") + ">" + c[0] + "</option>"; }).join("") + "</select>" +
          '<p class="wel-got">' + (loc ? "✓ " + (loc[2] || "تم تحديد موقعك") : "") + "</p>";
      } else if (step === 2) {
        // 5.11 G3.7: the recitation model, offered once on the first run. Terms are required for the button; the voice
        // donation is a separate opt-in, unticked by default (G3.8).
        var aq = asrPacks("asrnv").some(function (k) { return edQ.indexOf(k) >= 0; });
        body = '<div class="wel-ic">' + ic("mic") + "</div><h2>نموذج التعرّف على التلاوة</h2><p>يستمع إلى تلاوتك ويتابعها في المصحف ويصحّح التسميع. يعمل على الهاتف بدون إنترنت، وحجمه " + ar(ASRM.asrnv.mb) + " ميجا (يُفضَّل تنزيله على wifi).</p>" +
          (asrReady("asrnv") ? '<p class="wel-got">✓ النموذج جاهز</p>' : wMd && wMd.err ? '<p class="wel-err">' + wRetry + '</p><button class="continue wel-pri" id="wRetry">' + ic("dl") + " إعادة المحاولة</button>" :
          wMd || aq ? '<p class="wel-got">جاري التحميل</p><span class="dl-p" data-wm="1"><i style="width:' + wMdPct() + '%"></i></span><small class="wel-pc">' + wMdPct() + "%</small>" :
          '<label class="rem-row"><span class="rem-sw"><input type="checkbox" id="wTerms"><span></span>موافق على شروط استخدام النموذج وسياسة الخصوصية</span></label>' +
          '<label class="rem-row"><span class="rem-sw"><input type="checkbox" id="wDonate"><span></span>ساعد في تحسين التعرّف على التلاوة بتسجيلات صوتك أثناء التسميع والقراءة بالمايك (اختياري)</span></label>' +
          '<button class="continue wel-pri" id="wDl" disabled>' + ic("dl") + " حمّل النموذج</button>");
      } else body = '<div class="wel-ic">' + ic("bell") + "</div><h2>بماذا تريد أن نذكّرك؟</h2><p>يمكنك تغيير المواعيد لاحقًا من شاشة الصلاة.</p>" +
        [["adhan", "الأذان في مواعيده"], ["m", "أذكار الصباح"], ["e", "أذكار المساء"], ["kahf", "الكهف يوم الجمعة"], ["stat", "ملخص قراءة اليوم"]].map(function (r) {
          var on = r[0] === "adhan" ? cfg.adhan.fajr : rc[r[0]].on;
          return '<label class="rem-row"><span class="rem-sw"><input type="checkbox" data-w="' + r[0] + '"' + (on ? " checked" : "") + "><span></span>" + r[1] + "</span></label>";
        }).join("");
      // 5.11 G3: «تخطي» skips this step (the last one finishes); «تخطي الكل» leaves the welcome at once.
      d.innerHTML = '<div class="wel-card' + (still ? " wel-still" : "") + '">' + dots + body + '<div class="wel-btns"><button class="wel-skip">تخطي</button><button class="wel-next">' + (step < LAST ? "التالي" : "هيا نبدأ") + "</button></div>" +
        (step < LAST ? '<button class="wel-all">تخطي الكل</button>' : "") + "</div>";
      // 5.23: a tap selects the edition at once; a missing one shows «جاري التحميل» + its bar and is applied when it arrives.
      d.querySelectorAll("[data-e]").forEach(function (b) { b.onclick = function () {
        var k = b.dataset.e;
        function apply() {
          wEd = null;
          if (k === "text") { mode = "text"; save("mode", "text"); } else { mode = "pages"; save("mode", "pages"); if (k !== edition) switchEdition(k); }
          applySettings(); paint();
        }
        if (wEd && wEd.id === k && !wEd.err) return;                 // already on its way
        if (wEd && wEd.id !== k) edThen[wEd.id] = function () {};    // an earlier pick that never finished: drop its follow-up
        if (k === "text" || edReady(k)) { wEd = null; apply(); return; }
        wEd = { id: k }; delete edPct[k];
        needEd(k, function () { if (wEd && wEd.id === k) apply(); }, true); paint();
      }; });
      // after a location is set: show the ✓ for a moment, then go on exactly like «التالي»
      function locSet() { paint(); setTimeout(function () { if (step === 1 && d.isConnected) next(); }, 700); }
      if (step === 1) {
        document.getElementById("wCity").onchange = function () { var c = CITIES[+this.value]; if (c) { save("qiblaLoc", [c[1], c[2], c[0]]); locSet(); } };
        document.getElementById("wGps").onclick = function () {
          this.textContent = "جارٍ تحديد موقعك…";
          window.qiblaLocation = function (lat, lon) { save("qiblaLoc", [lat, lon, ""]); locSet(); };
          window.qiblaLocationError = function () { toast("تعذّر تحديد الموقع، اختر مدينتك"); paint(); };
          if (window.QiblaBridge) return window.QiblaBridge.locate();
          if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (p) { window.qiblaLocation(p.coords.latitude, p.coords.longitude); }, function () { window.qiblaLocationError(); });
        };
      }
      var wT = document.getElementById("wTerms"), wDl = document.getElementById("wDl");
      if (wT) wT.onchange = function () { wDl.disabled = !wT.checked; };
      if (wDl) wDl.onclick = function () {
        save("modelConsent", { v: 1, t: Date.now() }); donateSet(document.getElementById("wDonate").checked ? 1 : 0); donatePaint();
        if (!window.EdBridge) { toast("التنزيل متاح في تطبيق الهاتف فقط"); return; }
        startModel();
      };
      var wRt = document.getElementById("wRetry"); if (wRt) wRt.onclick = startModel;
      d.querySelectorAll("[data-w]").forEach(function (c) { c.onchange = function () {
        if (c.dataset.w === "adhan") ["fajr", "dhuhr", "asr", "maghrib", "isha"].forEach(function (k) { cfg.adhan[k] = c.checked; }); else rc[c.dataset.w].on = c.checked;
        save("prayer", cfg); save("reminders", rc);
        if (c.checked) try { if (window.AppBridge && AppBridge.askNotifications) AppBridge.askNotifications(); } catch (e) {}
      }; });
      d.querySelector(".wel-skip").onclick = next;
      var all = d.querySelector(".wel-all"); if (all) all.onclick = done;
      d.querySelector(".wel-next").onclick = next;
    }
    // Model: both packs (shared runtime + model) behind one bar; a finished download goes on like «التالي»; a failed one
    // shows the message + «إعادة المحاولة» (the failed pack left edQ, so needAsr queues it again and edNext restarts it).
    function wMdPct() {
      var ps = asrPacks("asrnv"), t = 0;
      ps.forEach(function (k) { t += EdBridge.state(k) === "ready" ? 100 : Math.max(0, edPct[k] || 0); });
      return Math.round(t / ps.length);
    }
    function startModel() {
      wMd = { err: false }; asrPacks("asrnv").forEach(function (k) { delete edPct[k]; });
      needAsr("asrnv", function () {
        asrPick("asrnv"); paintEdDl(); toast("اكتمل تنزيل نموذج التعرّف على التلاوة");
        wMd = null; if (step === 2 && d.isConnected) next();
      }); asrBtn(); paint();
    }
    paint();
  }

  // ---------- أدعية مختارة ----------
  function showDuas(cat) {
    titleEl.textContent = "أدعية مختارة";
    btnBack.hidden = false;
    var C = window.DUAS || [], c = C.filter(function (x) { return x.id === cat; })[0] || C[0];
    var html = '<div class="du-cats">' + C.map(function (x) { return '<button data-c="' + x.id + '"' + (x === c ? ' class="on"' : "") + ">" + ic(x.ic) + x.name + "</button>"; }).join("") + "</div>";
    c.items.forEach(function (z, i) {
      var txt = "";
      if (z.q) { if (z.basmala) txt = '<div class="z-pre">' + BASMALA + "</div>"; for (var a = z.q[1]; a <= z.q[2]; a++) txt += Q.t[z.q[0] - 1][a - 1] + ' <span class="ayah-no">﴿' + ar(a) + "﴾</span> "; }
      var ref = z.q ? "سورة " + Q.s[z.q[0] - 1][0] + " · " + (z.q[1] === z.q[2] ? "الآية " + ar(z.q[1]) : "الآيات " + ar(z.q[1]) + "–" + ar(z.q[2])) : "رواه " + z.src;
      html += '<div class="zikr du" data-i="' + i + '">' + (z.note ? '<div class="z-note">' + z.note + "</div>" : "") +
        '<div class="z-text' + (z.q ? " z-quran" : "") + '">' + (z.q ? txt : z.t) + "</div>" + (z.fadl ? '<div class="z-fadl">' + z.fadl + "</div>" : "") +
        '<div class="z-foot"><span class="z-src">' + ref + (z.n ? " · " + ar(z.n) + " مرات" : "") + '</span><button class="z-play du-sh" aria-label="مشاركة">' + ic("share") + "</button></div></div>";
    });
    view.innerHTML = '<div class="du-wrap">' + html + '<p class="about">المصدر: «حصن المسلم» لسعيد بن وهف القحطاني. الآيات من نص المصحف نفسه المستخدم في التطبيق.</p></div>';
    view.querySelectorAll(".du-cats button").forEach(function (b) { b.onclick = function () { location.replace("#/duas/" + b.dataset.c); }; });
    view.querySelectorAll(".du-sh").forEach(function (b) { b.onclick = function () {
      var z = c.items[+b.closest(".zikr").dataset.i];
      shareText(z.q ? Q.t[z.q[0] - 1].slice(z.q[1] - 1, z.q[2]).join(" ") + " [سورة " + Q.s[z.q[0] - 1][0] + "]" : z.t + " (رواه " + z.src + ")");
    }; });
  }

  // ---------- هدف القراءة اليومي ----------
  function goalCfg() { return load("goal", { pages: 0 }); }
  function todayPages() { return dayPages(load("stats", {})[todayStr()]); }
  function goalCard() {
    var g = goalCfg(), n = todayPages();
    if (!g.pages) return '<button class="mini" id="tGoal">' + ic("target") + "<span>حدّد هدفًا يوميًا</span></button>";
    var pct = Math.min(100, Math.round(n / g.pages * 100));
    return '<button class="mini goal' + (n >= g.pages ? " done" : "") + '" id="tGoal" style="--p:' + pct + '"><i class="g-ring"><b>' + (n >= g.pages ? "✓" : ar(pct) + "٪") + "</b></i><span>هدف اليوم<small>" + ar(Math.min(n, g.pages)) + " من " + ar(g.pages) + " صفحة</small></span></button>";
  }
  function goalDialog() {
    var g = goalCfg(), rc = remCfg();
    var d = el('<div class="dlg-back"><div class="dlg"><b>هدف القراءة اليومي</b><p class="hint">كم صفحة في اليوم؟ تُحسب الصفحات تلقائيًا وأنت تقرأ.</p><div class="pv-chips g-chips">' +
      [0, 1, 2, 4, 5, 10, 20].map(function (n) { return '<button data-n="' + n + '"' + (n === g.pages ? ' class="on"' : "") + ">" + (n ? ar(n) : "بدون") + "</button>"; }).join("") +
      '</div><label class="rem-row"><span class="rem-sw"><input type="checkbox" id="gRem"' + (rc.goal.on ? " checked" : "") + "><span></span>ذكِّرني إن لم أُتمّ الورد</span>" +
      '<input type="time" class="input rem-t" id="gT" value="' + rc.goal.t + '"></label><div class="dlg-btns"><button class="dlg-ok">تم</button></div></div></div>').firstChild;
    document.body.appendChild(d);
    d.querySelectorAll("[data-n]").forEach(function (b) { b.onclick = function () { g.pages = +b.dataset.n; d.querySelectorAll("[data-n]").forEach(function (x) { x.classList.toggle("on", x === b); }); }; });
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    d.querySelector(".dlg-ok").onclick = function () {
      rc.goal.on = d.querySelector("#gRem").checked && g.pages > 0; rc.goal.t = d.querySelector("#gT").value || rc.goal.t;
      save("goal", g); save("reminders", rc); d.remove();
      if (rc.goal.on) try { AppBridge.askNotifications(); } catch (e) {}
      syncAlarms(); if (location.hash === "#/" || !location.hash) showHome();
    };
  }

  // ---------- اختبار الحفظ: كلمات مخفية تكشفها لما تنساها ----------
  // 5.15c item 3: «السور المحفوظة» under the hifz test (q.hifzLog), fold-open, a list to look at
  function hzMemoList(L) {
    var HA = load("hifzAyat", {});
    var h = '<section class="hm-memo"><details class="hl-fold" id="hmFold"' + (hzMemoOpen ? " open" : "") + '><summary class="continue hl-sbtn">' + ic("check") + " السور المحفوظة</summary>" +
      '<p class="hint">تدخل السورة هذه القائمة عندما تسمّعها كلها هنا في «اختبار الحفظ» (أو من «خريطة الحفظ») بنتيجة ٨٠٪ أو أكثر. وإذا حصلت على أقل من ٨٠٪ تخرج منها.</p><ul class="hl-list">';
    for (var s = 1; s <= 114; s++) {
      var e = hzSurahOn(s, L[s], HA) ? L[s] : null;   // 5.58: not a surah sent back to memorising
      h += '<li data-s="' + s + '" class="' + (e ? "on" : "") + '"><span class="hl-n">' + ar(s) + "</span><b>" + Q.s[s - 1][0] + "</b><small>" + ar(Q.s[s - 1][3]) + " آية" +
        (e && e.score != null ? " · " + ar(e.score) + "٪" : "") + '</small><i class="hl-chk">' + (e ? "✓" : "") + "</i></li>";
    }
    return h + "</ul></details></section>";
  }
  // repaint only surah s's ✓ (select option + list row) after a save: a re-render would wipe the result panel and stop the mic
  function hzPaintChecks(s) {
    var e = hifzLogData()[s]; if (!hzSurahOn(s, e, load("hifzAyat", {}))) e = null;
    var o = document.querySelector('#htS option[value="' + s + '"]'), li = document.querySelector('.hl-list li[data-s="' + s + '"]');
    if (o) o.textContent = ar(s) + ". " + Q.s[s - 1][0] + (e ? " ✓" : "");
    var mini = document.querySelector(".ht-mini");   // the «% محفوظ» card counts this surah now too
    if (mini) mini.outerHTML = hifzMini();
    if (!li) return;
    li.classList.toggle("on", !!e);
    li.querySelector(".hl-chk").textContent = e ? "✓" : "";
    li.querySelector("small").textContent = ar(Q.s[s - 1][3]) + " آية" + (e && e.score != null ? " · " + ar(e.score) + "٪" : "");
  }
  function showHifzTest(s) {
    // a voice test left running on an earlier render stops, unless it goes on into the next ayat (htv.more)
    var carry = htv.on && htv.carry ? { skip: htv.carrySkip || 0 } : null;
    if (htv.on && !carry) { htv.on = false; Mic.stop(); }
    titleEl.textContent = "اختبار الحفظ";
    btnBack.hidden = false;
    var L = hifzLogData(), due = hifzDue(), st = load("hifzTest", { lv: 25 });
    if (!s) s = st.s || (due ? due.s : 1);
    var from = st.s === s && st.from ? st.from : 1, cnt = Q.s[s - 1][3], lv = st.lv || 25;
    // a range test (المراجعة › اختبرني): parts of n ayat up to the range's last ayah, across surahs; acc adds up the parts
    var rg = st.s === s && st.end != null && st.end >= gIdx(s, from) ? { end: st.end, n: st.n || 10, acc: st.acc || { h: 0, m: 0 }, pc: st.pc || [], pn: st.pn || 1, pt: st.pt || 1 } : null;
    // 5.16e: a range left over from an earlier «المراجعة» test does not follow into «اختبار الحفظ» (opened from its tab,
    // home or the map): the test here is a plain one, «قلب تلقائي» works
    if (rg && !hzFrom) { rg = null; ["end", "n", "acc", "pc", "pn", "pt", "pl", "cont"].forEach(function (x) { delete st[x]; }); save("hifzTest", st); }
    // Sprint 2 #40: «إلى الآية» (q.hifzTest.to2) stops a plain test at that ayah; the parts of 10 still apply inside it
    var to2 = !rg && st.s === s && st.to2 ? Math.max(from, Math.min(cnt, st.to2)) : cnt;
    var endA = rg ? gAy(rg.end) : null, last = endA && endA[0] === s ? endA[1] : to2;
    var to = Math.min(cnt, from + (rg ? rg.n : 10) - 1, last);
    var hzFl = load("hifzFlip", true);
    var nx = to < last ? { s: s, from: to + 1 } : rg && endA[0] > s ? { s: s + 1, from: 1 } : null;
    // a random test's next place (5.14): its first ayah, its length and end
    if (!nx && rg && rg.pc.length) { var P1 = rg.pc[0], b1 = gAy(P1[0]); nx = { s: b1[0], from: b1[1], place: P1 }; }
    // the saved test state for the next part (or this part at another level): the range goes along
    var stNext = function (o) { var c9 = load("hifzTest", {}); if (c9.ss) o.ss = c9.ss; if (c9.pa) o.pa = c9.pa; if (!rg && to2 < cnt) o.to2 = to2; if (rg) { var c0 = load("hifzTest", {}); o.n = rg.n; o.end = rg.end; o.acc = c0.acc || rg.acc; o.pc = rg.pc; o.pn = rg.pn; o.pt = rg.pt; if (c0.pl) o.pl = c0.pl; } return o; };
    var nxState = function () {
      var o = stNext({ lv: lv, s: nx.s, from: nx.from });
      if (nx.place) { o.n = nx.place[1] - nx.place[0] + 1; o.end = nx.place[1]; o.pc = rg.pc.slice(1); o.pn = rg.pn + 1; }
      else o.cont = 1;   // the next ayat of the same place: not a new start (5.15b item 6)
      return o;
    };
    var goNext = function () {
      var o = nxState();
      if (nx.place) hzPlaceBuzz();
      hzResArm = true; hzNoBtn = true;   // Sprint 2 #1/#35: the next part is a step of the session: saved once it is on screen
      save("hifzTest", o);
      if (nx.s !== s) history.replaceState(null, "", "#/hifztest/" + nx.s);
      showHifzTest(nx.s);
    };
    var opts = "", HA0 = load("hifzAyat", {}); for (var i = 1; i <= 114; i++) opts += '<option value="' + i + '"' + (i === s ? " selected" : "") + ">" + ar(i) + ". " + Q.s[i - 1][0] + (hzSurahOn(i, L[i], HA0) ? " ✓" : "") + "</option>";
    // the start ayah, next to the surah (5.13 P2.5, like the map's «ابدأ من الآية»); the test shows ten ayat from it
    var aopts = ""; for (var i2 = 1; i2 <= cnt; i2++) aopts += '<option value="' + i2 + '"' + (i2 === from ? " selected" : "") + ">من الآية " + ar(i2) + "</option>";
    var aopts2 = ""; for (var i3 = from; i3 <= cnt; i3++) aopts2 += '<option value="' + i3 + '"' + (i3 === to2 ? " selected" : "") + ">إلى الآية " + ar(i3) + "</option>";
    // Hide every n-th word from a random start, so each round hides different words; the level is the share hidden.
    var html = '<div class="ht">' + hzNav("#/hifztest") + '<div class="ht-top"><div class="ht-pick"><select class="input" id="htS" aria-label="السورة">' + opts + '</select><select class="input" id="htA" aria-label="ابدأ من الآية">' + aopts + '</select><select class="input" id="htA2" aria-label="إلى الآية"' + (rg ? " disabled" : "") + ">" + aopts2 + '</select></div><div class="z-sort ht-lv"><span>إخفاء</span>' +
      [[25, "ربع الكلمات"], [50, "النص"], [100, "كل الكلمات"]].map(function (x) { return '<button data-l="' + x[0] + '"' + (x[0] === lv ? ' class="on"' : "") + ">" + x[1] + "</button>"; }).join("") + "</div></div>" +
      hifzMini() +
      '<p class="hint">اقرأ من حفظك. إذا نسيت كلمة اضغط عليها لتظهر، وينتهي الاختبار تلقائيًا عندما تظهر كل الكلمات. الآيات ' + ar(from) + "–" + ar(to) + " من " + ar(cnt) + '.' + (rg ? ' <span>الاختبار حتى</span> <b>' + ayName(rg.end) + "</b>" : "") + (rg && rg.pt > 1 ? ' <b class="ht-place">' + hzPlace(rg.pn, rg.pt) + "</b>" : "") + '</p><div class="ht-text">';
    // 5.57 A7-a: back from «استئناف»: the same hidden words, with what was shown and its verdict (htPack below), not a new random choice
    // own: the unfinished test on record is the one on this screen (or there is none). Another one waits: a word, the mic or the next ayat ask first
    var r0 = hzResumeGet(), own = !r0 || hzResArm || !!htWords || (r0.kind === "w" && !/[012t]/.test((r0.state.w || {}).v || "") && r0.state.ht && r0.state.ht.s === s && r0.state.ht.from === from);   // the same part, no word of it said yet
    var W = htWords && htWords.k === [s, from, to, lv].join() ? htWords.v : "", wi = 0, W_CLS = { "1": " shown ok", "0": " shown miss", "2": " shown uns", t: " shown miss" }; htWords = null;
    var hidden = 0, open0 = lv === 100 && !st.cont ? 3 + Math.floor(Math.random() * 3) : 0;
    for (var a = from; a <= to; a++) {
      var every = lv === 100 ? 1 : lv === 50 ? 2 : 4, off = Math.floor(Math.random() * every);
      html += Q.t[s - 1][a - 1].split(" ").map(function (w, j) {
        if (!/[ء-يٱ]/.test(w)) return w;
        var at = ' data-a="' + a + '" data-w="' + j + '"';   // ayah and word number, for donated clip labels
        var c = W.charAt(wi++);
        if (c === "v" || c === "o") return '<span class="ht-v' + (c === "o" ? " ht-open" : "") + '"' + at + ">" + w + "</span>";
        if (c) { hidden++; return '<button class="ht-w' + (W_CLS[c] || "") + '"' + at + (c === "t" ? ' data-tap="1"' : "") + ">" + w + "</button>"; }
        if ((j + off) % every || (a === from && j < open0)) return '<span class="ht-v' + (a === from && j < open0 ? " ht-open" : "") + '"' + at + ">" + w + "</span>";
        hidden++; return '<button class="ht-w"' + at + ">" + w + "</button>";
      }).join(" ") + ' <span class="ayah-no">﴿' + ar(a) + "﴾</span> ";
    }
    // wrong ayat of this surah from earlier tests/recitations, newest first: a chip restarts the test at that ayah
    var HA = load("hifzAyat", {}), bad = [];
    Object.keys(HA).forEach(function (k) { var p = k.split(":"); if (+p[0] === s && HA[k] && HA[k].ok === 0) bad.push({ a: +p[1], d: parseDay(HA[k].d) }); });
    bad.sort(function (x, y) { return y.d - x.d || x.a - y.a; });
    html += '</div>' + (window.ReciteBridge ? '<button class="continue ht-mic" id="htMic">' + ic("mic") + " سمّع بالصوت</button>" : "") +
      '<button class="continue" id="htFix" hidden>' + ic("check") + " قرأت بشكل صحيح</button>" +
      '<div class="ht-ibs"><button class="continue" id="htQari">' + ic("aplay") + "<span>القارئ</span></button>" +
      '<button class="continue" id="htRec">' + ic("mic") + "<span>سجّل</span></button>" +
      '<button class="continue" id="htPeek">' + ic("eye") + "<span>أظهر</span></button>" +
      '<button class="continue" id="htPages">' + ic("book") + "<span>المصحف</span></button>" +
      // reciting past the last ayah always opens the next ayat with the mic still on: «قلب تلقائي» is shown on and
      // disabled (5.15c item 1)
      '<button class="continue' + (rg || hzFl ? " on" : "") + '" id="htFlip"' + (rg ? " disabled" : "") + ' aria-pressed="' + !!(rg || hzFl) + '">' + ic("anext") + "<span>قلب تلقائي</span></button></div>" +
      '<audio id="htAudio" controls hidden></audio>' +
      '<div class="ht-foot">' +   // Sprint 2 #43: no «خلصت»: htFinish runs when the last hidden word shows
      (nx ? '<button class="continue" id="htNext">' + (nx.place ? "الموضع التالي" : "الآيات التالية") + "</button>" : "") + '</div><p class="ht-res" id="htRes"></p>' +
      (bad.length ? '<details class="ht-bad hl-fold" id="htBad"' + (htBadOpen ? " open" : "") + '><summary><b>آيات أخطأت فيها سابقًا (' + ar(bad.length) + ')</b></summary><div>' + bad.map(function (x) { return '<button data-a="' + x.a + '">الآية ' + ar(x.a) + "</button>"; }).join("") + "</div></details>" : "") +
      reciteHistory() + hzMemoList(L) + "</div>";
    view.innerHTML = html;
    document.getElementById("hmFold").ontoggle = function () { hzMemoOpen = this.open; };
    var hf = document.getElementById("htFlip"); if (!hf.disabled) hf.onclick = function () { var fo = !load("hifzFlip", true); save("hifzFlip", fo); this.classList.toggle("on", fo); this.setAttribute("aria-pressed", fo); toast(fo ? "ستُفتح الآيات التالية تلقائيًا وأنت تسمّع" : "سينتهي الاختبار في آخر هذه الآيات"); };
    var hb = document.getElementById("htBad"); if (hb) hb.ontoggle = function () { htBadOpen = this.open; };
    var missed = W.replace(/[^0t]/g, "").length, rec = null;
    var htAsk = function (go) { hzAskLeave(function () { own = true; go(); }); };
    // the reader changes the test on the screen: what was finished of it is recorded, no question; another unfinished test asks
    var htLeave = function (go, cancel) { if (own) { hzSettle(); go(); } else hzAskLeave(go, cancel); };
    document.getElementById("htQari").onclick = function () { player.playRange(s, from, to); };
    // 5.28 #13: the same range path as the map's «اختبرني» (app.js hzTestStart): hifz.test.end = the last ayah here, so only these ayat are masked and the mic stops after them
    // 5.54 A8: the chosen range to its end, not the current 10-ayah chunk; a random test's other places follow
    document.getElementById("htPages").onclick = function () {
      var i0 = gIdx(s, from);
      if (own) hzSettle();
      if (rg) hzTestStart({ k: "g", i0: i0, i1: rg.end, w: "o" }, "m", [[i0, rg.end]].concat(rg.pc));
      else hzTestStart({ k: "a", s: s, a1: from, a2: last, w: "o" }, "m");
    };
    // a peek at every hidden word (not counted as forgotten); tapped again hides them back
    document.getElementById("htPeek").onclick = function () {
      var t = view.querySelector(".ht-text"), on = t.classList.toggle("peek");
      this.classList.toggle("on", on); this.innerHTML = ic(on ? "eyeoff" : "eye") + "<span>" + (on ? "أخفِ" : "أظهر") + "</span>";
    };
    document.getElementById("htRec").onclick = function () {
      var b = this, au = document.getElementById("htAudio");
      if (rec) { rec.stop(); return; }
      if (!navigator.mediaDevices || !window.MediaRecorder) return toast("التسجيل غير متاح على هذا الجهاز");
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        var parts = []; rec = htRecNow = new MediaRecorder(stream);
        rec.ondataavailable = function (e) { parts.push(e.data); };
        rec.onstop = function () {
          stream.getTracks().forEach(function (t) { t.stop(); }); rec = htRecNow = null;
          if (au.src && au.src.indexOf("blob:") === 0) URL.revokeObjectURL(au.src);
          au.src = URL.createObjectURL(new Blob(parts, { type: parts[0] ? parts[0].type : "audio/webm" })); au.hidden = false;
          b.innerHTML = ic("mic") + "<span>سجّل</span>"; b.classList.remove("rec");
        };
        rec.start(); b.innerHTML = ic("astop") + "<span>إيقاف</span>"; b.classList.add("rec");
      }).catch(function () { toast("يلزم إذن الميكروفون للتسجيل"); });
    };
    view.querySelectorAll(".ht-w").forEach(function (b) { b.onclick = function () {
      if (b.classList.contains("shown")) return;
      if (!own) return htAsk(function () { b.click(); });
      b.classList.add("shown", "miss"); b.dataset.tap = 1; missed++;
      htResume();
      // the last hidden word tapped: the part ends (a voice session on it stops too)
      if (!finished && !view.querySelector(".ht-w:not(.shown)")) {
        if (htv.on) { htv.on = false; htv.stopAt = Date.now(); Mic.stop(); if (htMic) { htMic.classList.remove("rec"); htMic.innerHTML = ic("mic") + " سمّع بالصوت"; } }
        htFinish();
      }
    }; });
    // one letter per word of this part: v plain, o an opening cue, . hidden, 1 right, 0 wrong, 2 not sure, t opened by a tap
    function htPack() {
      return { k: [s, from, to, lv].join(), v: [].map.call(view.querySelectorAll(".ht-w, .ht-v"), function (e) {
        var c = e.classList; if (c.contains("ht-v")) return c.contains("ht-open") ? "o" : "v";
        return !c.contains("shown") ? "." : c.contains("miss") ? (e.dataset.tap ? "t" : "0") : c.contains("uns") ? "2" : "1";
      }).join("") };
    }
    // Sprint 2 #1/#35: the word test's resume point: q.hifzTest as is (the current part) and the first ayah with a hidden word left
    function htResume() {
      if (finished) return;
      var f = htNextWord(), a = f ? +f.dataset.a : to, rb = document.getElementById("hzResume"); if (rb) rb.remove();
      hzResumeSet({ kind: "w", label: hzResumeLabel(s, a), hash: "#/hifztest/" + s, state: { ht: load("hifzTest", {}), w: htPack(), hzFrom: hzFrom } });
    }
    // 5.57 A7-b: the word to go on from: the first hidden one; in a review (the reader may jump) the first hidden one after the last word judged
    function htNextWord() {
      var hid = [].slice.call(view.querySelectorAll(".ht-w:not(.shown)")), l = hzFrom ? [].slice.call(view.querySelectorAll(".ht-w.shown:not([data-tap])")).pop() : null;
      return (l && hid.filter(function (e) { return l.compareDocumentPosition(e) & 4; })[0]) || hid[0] || null;   // 4 = e comes after l
    }
    // back from a cut session: the last words before that place are faded and it is brought into view, until the first word is heard
    function htBackShow() {
      var f = htNextWord(), all = [].slice.call(view.querySelectorAll(".ht-w, .ht-v")), i = all.indexOf(f); if (i <= 0) return;
      all.slice(Math.max(0, i - HZ_PREV_WORDS), i).forEach(function (e) { if (!e.matches(".ht-w:not(.shown)")) e.classList.add("ht-prev"); });
      htBackView();
    }
    function htBackView() {
      var e = [].slice.call(view.querySelectorAll(".ht-prev")).pop(); if (!e) return false;
      var r = e.getBoundingClientRect(), top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8;
      if (r.top < top || r.bottom > innerHeight * 0.7) window.scrollBy({ top: r.top - Math.max(top, innerHeight * 0.3), behavior: "auto" });
      return true;
    }
    function htHeard() { view.querySelectorAll(".ht-prev").forEach(function (e) { e.classList.remove("ht-prev"); }); htResume(); }
    // Recite from memory into the mic: each hidden word shows when it is said right, and turns red when it is skipped
    // or said wrong. The heard words are aligned with the test's words ayah by ayah (rAlign), so a misheard extra word
    // does not throw the rest off.
    var htMic = document.getElementById("htMic");
    if (htMic) htMic.onclick = function () {
      if (htv.on) { htv.on = false; htv.stopAt = Date.now(); Mic.stop(); htMic.classList.remove("rec"); htMic.innerHTML = ic("mic") + " سمّع بالصوت"; return; }
      if (!own) return htAsk(function () { htMic.click(); });
      htvSetup(0);
      if (!micGate(function () { htMic.click(); })) { htv.on = false; return; }
      reciteStop(); player.stop(); Mic.start(); htMic.classList.add("rec"); htMic.innerHTML = ic("astop") + " إيقاف";
      htvTop();
    };
    // the mic opens (or the next ayat open with it on): the text goes under the bar, then follows the reader (5.11 #11)
    function htvTop() {
      if (htBackView()) return;
      var t = view.querySelector(".ht-text"), bh = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight;
      if (t) window.scrollTo({ top: Math.max(0, t.getBoundingClientRect().top + window.scrollY - bh - 8), behavior: "auto" });
    }
    function htvSetup(skip) {
      var ws = [].slice.call(view.querySelectorAll(".ht-w, .ht-v"));
      var nth = {}, hk = ws.map(function (e) { var a = e.dataset.a; nth[a] = (nth[a] || 0); return s + ":" + a + ":" + nth[a]++; });   // "s:a:w", w = place in rWords
      htv = { on: true, free: !!hzFrom, ws: ws, sk: ws.map(function (e) { return rSkelP(e.textContent); }), keys: hk, ptr: 0, V: {}, shownV: {}, force: {}, skip: skip || 0,
        // the next ayat with the mic on (q.hifzFlip): this part is scored and saved, then the same mic goes on
        // 5.54: «قلب تلقائي» is read when the part ends (like hzFlipOn in the mushaf), so a tap while reciting counts
        // 5.55: true when this part is the last one the mic will score (no next part opens): its reds must come from the final, not a partial
        ends: function () { return !nx || (!rg && !load("hifzFlip", true)); },
        more: nx ? function () { if (!rg && !load("hifzFlip", true)) return null; htv.carry = true; htFinish(); var t = document.getElementById("htRes").textContent; goNext(); return t; } : null,
        // a word's look for a verdict: 1 green, 0 red, null not judged yet (hidden again); words the reader tapped stay
        set: function (i, v) {
          var e = ws[i]; if (!e.classList.contains("ht-w") || e.dataset.tap) return;
          if (htv.force[i]) v = 1;
          var miss = e.classList.contains("miss");
          e.classList.remove("uns");
          if (v === null) { if (miss) missed--; e.classList.remove("shown", "ok", "miss"); }
          else if (v === 1) { if (miss) missed--; e.classList.remove("miss"); e.classList.add("shown", "ok"); }
          else if (v === 2) { if (miss) missed--; e.classList.remove("miss", "ok"); e.classList.add("shown", "uns"); }   // S6
          else if (!miss) { missed++; e.classList.remove("ok"); e.classList.add("shown", "miss"); }
        },
        unmiss: function (e) { if (e.classList.contains("miss")) { e.classList.remove("miss"); e.classList.add("ok"); missed--; } },
        btn: htMic, keep: htHeard, s: s, fix: document.getElementById("htFix"), done: function () { htFinish(); },
        // the next word to say is kept in view, between the bar and 70% of the screen (5.11 #11)
        follow: function (at) {
          var e = ws[Math.min(ws.length - 1, at)]; if (!e) return;
          var r = e.getBoundingClientRect(), top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8;
          if (r.top < top || r.bottom > innerHeight * 0.7) window.scrollBy({ top: r.top - Math.max(top, innerHeight * 0.3), behavior: "smooth" });
        } };
      // 5.57 A7-a: the words already judged in this part (the mic was stopped, or the session was cut) stay judged, so going on from the
      // next word is not a jump ahead
      ws.forEach(function (e, i) {
        var c = e.classList; if (!c.contains("ht-w") || !c.contains("shown") || e.dataset.tap) return;
        htv.V[i] = htv.shownV[i] = c.contains("miss") ? 0 : c.contains("uns") ? 2 : 1; htv.ptr = i + 1;
      });
      htv.fix.hidden = true;
    }
    document.getElementById("htA").onchange = function () { var e = this, f9 = +e.value; htLeave(function () { save("hifzTest", { lv: lv, s: s, from: f9, to2: st.to2 && st.to2 >= f9 ? st.to2 : undefined }); showHifzTest(s); }, function () { e.value = from; }); };
    document.getElementById("htA2").onchange = function () { var e = this, t9 = +e.value; htLeave(function () { save("hifzTest", { lv: lv, s: s, from: from, to2: t9 }); showHifzTest(s); }, function () { e.value = to2; }); };
    document.getElementById("htS").onchange = function () { var e = this, s9 = +e.value; htLeave(function () { save("hifzTest", { lv: lv, s: s9, from: 1 }); location.replace("#/hifztest/" + s9); }, function () { e.value = s; }); };
    view.querySelectorAll(".ht-lv button").forEach(function (b) { b.onclick = function () { if (own && hzResumeGet()) hzResArm = true; save("hifzTest", stNext({ lv: +b.dataset.l, s: s, from: from })); showHifzTest(s); }; });
    view.querySelectorAll(".ht-bad button").forEach(function (b) { b.onclick = function () { htLeave(function () { save("hifzTest", { lv: lv, s: s, from: +b.dataset.a }); showHifzTest(s); window.scrollTo(0, 0); }); }; });
    if (document.getElementById("htNext")) document.getElementById("htNext").onclick = function () { if (!own) return htAsk(function () { goNext(); window.scrollTo(0, 0); }); goNext(); window.scrollTo(0, 0); };
    // the last hidden word shown (tapped, or recited by voice: htv.done / htv.more): the score, every ayah on the hifz map (hifzMark: right
    // if none of its hidden words was missed) and, once the surah's last part is done, the surah itself.
    var finished = false;
    function htFinish() {
      var mk = null, badW = {}, testedW = {};   // Sprint 2 #47/#49: this part's ayat marks, recorded once with its score by hzRecord
      view.querySelectorAll(".ht-w:not(.shown)").forEach(function (b) { b.classList.add("shown", "ok"); });
      if (!finished) {
        finished = true;
        mk = {}; for (var a = from; a <= to; a++) {
          var key = s + ":" + a, wrongW = view.querySelectorAll('.ht-w.miss[data-a="' + a + '"]').length;
          mk[key] = !wrongW; badW[key] = wrongW;
          testedW[key] = view.querySelectorAll('.ht-w[data-a="' + a + '"]').length;   // partial levels hide only some words
        }
        asrStat("ok", hidden - missed); asrStat("bad", missed);
        var c1 = load("hifzTest", {}), q0 = c1.ss && c1.ss.s === s && c1.ss.to === from - 1 ? c1.ss : { s: s, a1: from, h: 0, m: 0 };
        c1.ss = { s: s, a1: q0.a1, to: to, h: q0.h + hidden, m: q0.m + missed };
        if (rg) c1.acc = { h: rg.acc.h + hidden, m: rg.acc.m + missed };
        save("hifzTest", c1);
      }
      var score = hidden ? Math.round((hidden - missed) / hidden * 100) : 100;
      document.getElementById("htRes").innerHTML = "<b>" + ar(score) + "٪</b> تذكّرت " + ar(hidden - missed) + " من " + ar(hidden) + " كلمة" + "<span>" + (score >= 90 ? "، ما شاء الله" : score >= 60 ? "، تحتاج إلى مراجعة بسيطة" : "، راجعها مرة أخرى") + "</span>";   // C17b: the tail is its own node so the English line translates (the two fragments are separate i18n keys)
      // the range's last part: the result of the whole test
      if (rg && !nx) {
        var A = load("hifzTest", {}).acc || { h: hidden, m: missed }, tot = A.h ? Math.round((A.h - A.m) / A.h * 100) : 100;
        document.getElementById("htRes").innerHTML += '<span class="ht-tot" id="htTot">نتيجة الاختبار كله: <b>' + ar(tot) + "٪</b> (تذكّرت " + ar(A.h - A.m) + " من " + ar(A.h) + " كلمة)</span>";
      }
      // The last part of the surah done: the surah joins the hifz map by itself.
      // the surah joins the map as memorised only once every one of its ayat has been tested (q.hifzAyat), not when
      // just its last part was
      // 5.15b item 8: the surah's score so far in this test; from «المراجعة» it marks the surah, from «اختبار الحفظ» only once
      // the whole surah was tested
      var q1 = load("hifzTest", {}).ss || { h: hidden, m: missed, a1: from, to: to }, sp = q1.h ? Math.round((q1.h - q1.m) / q1.h * 100) : 100;
      var sps = {}; sps[s] = sp;
      // 5.57: the parts so far (q.hifzTest.pa), so a unit recited part by part is scheduled; kept before hzResumeSet below copies q.hifzTest
      if (mk) {
        var pa = load("hifzTest", {}).pa;
        if (!pa || !pa.d || dayNum(new Date()) - parseDay(pa.d) > HZ_STALE_DAYS) pa = {};
        hzRecord(mk, score, { bad: badW, tw: testedW, rev: !!rg, rvw: hzFrom, memo: function () { return q1.a1 === 1 && q1.to === cnt; }, sp: sps, parts: pa, last: !nx });
        if (!nx && hzKeptLine()) document.getElementById("htRes").insertAdjacentHTML("beforeend", '<p class="hint hz-kept">' + hzKeptLine() + "</p>");
        var c2 = load("hifzTest", {}); if (nx) c2.pa = pa; else delete c2.pa; save("hifzTest", c2);
      }
      if (rg || (q1.a1 === 1 && q1.to === cnt)) hzPaintChecks(s);
      syncAlarms();
      var res = load("hifzScores", {}); res[s] = { d: todayStr(), score: sp }; save("hifzScores", res);
      lastTestSave({ k: "w", r: [s + ":" + (q1.a1 || from), s + ":" + (q1.to || to)], sc: sp, wh: q1.h, wm: q1.m });
      // Sprint 2 #1/#35: more parts to go: the resume point is the next part; the last part ends the session
      if (nx && mk) hzResumeSet({ kind: "w", label: hzResumeLabel(nx.s, nx.from), hash: "#/hifztest/" + nx.s, state: { ht: nxState(), hzFrom: hzFrom } });
      else if (!nx) hzResumeClear();
    }
    // Sprint 2 #46: a part with no hidden word (a quarter of a one-word ayah, say) is finished at once, not left waiting for the voice
    // (or cut after its last word showed and before its score was saved, 5.57)
    if (own && !view.querySelector(".ht-w:not(.shown)")) setTimeout(function () { if (!finished && document.getElementById("htRes") && !view.querySelector(".ht-w:not(.shown)")) htFinish(); }, 0);
    window.__htFinish = htFinish;   // QA: ends the part like the last hidden word shown (the old «خلصت» button's job)
    if (hzResArm) { hzResArm = false; htResume(); }
    hzNoBtn = false; hzResumeBind();
    if (W) setTimeout(htBackShow, 60);
    if (carry) {
      if (!htMic) { htv.on = false; Mic.stop(); return; }
      htvSetup(carry.skip); htMic.classList.add("rec"); htMic.innerHTML = ic("astop") + " إيقاف"; htvTop();
    }
  }

  // Every button of the hifz test (page and bar) flashes green when pressed, so the reader sees it took the tap.
  document.addEventListener("click", function (e) { if (e.target.closest("#hifzBar .hz-main, #tqRemind")) hzGlowArm(); }, true);   // 5.54 A5: a press of «ذكِّرني» ends the glow, the 3 s count restarts
  document.addEventListener("click", function (e) {
    var b = e.target.closest(".ht button, .hifz-bar button, #rdMic"); if (!b || b.classList.contains("ht-w")) return;
    b.classList.remove("tap-ok"); void b.offsetWidth; b.classList.add("tap-ok");
    setTimeout(function () { b.classList.remove("tap-ok"); }, 450);
  }, true);
  // The hifz test's voice mode (showHifzTest): heard words placed in the test's words (rLocal).
  var htv = { on: false }, hzResArm = false, htWords = null;   // htWords: the words of a cut part (htPack), for the next showHifzTest
  // 5.54 A5+A13: index of the first word still hidden in htv.ws (a .ht-w the reader has neither judged (htv.V) nor tapped / was
  // reminded of (dataset.tap) nor shown as an opening cue / skipped), -1 if none. Both showHifzTest and tqSteps use .ht-w.
  function htvFirstHidden() {
    if (!htv.ws) return -1;
    for (var i = 0; i < htv.ws.length; i++) {
      var e = htv.ws[i];
      if (e.classList.contains("ht-w") && !e.dataset.tap && !e.dataset.cue && !e.classList.contains("skp") && !(i in htv.V) && !htv.force[i]) return i;
    }
    return -1;
  }
  var htvPrev = window.onRecite;
  window.onRecite = function (text, kind) {
    // NvAsr's flush final right after the stop button: marks the words once (no mic restart, page turn or test end)
    var tail = !htv.on && kind === "final" && htv.stopAt && Date.now() - htv.stopAt < tailMs();
    if (!htv.on && !tail) return htvPrev(text, kind);
    if (tail) { htv.stopAt = 0; if (!htv.btn || !document.body.contains(htv.btn)) return; }
    else if (!document.body.contains(htv.btn)) { htv.on = false; Mic.stop(); return; }
    if (kind.indexOf("state:") === 0) {
      var st = kind.slice(6);
      if (st === "busy") toast("جارٍ فتح الميكروفون…");
      else if (st === "listening") { toast("سمّع من حفظك"); if (Mic.cur === "nv") ctcReady(); }
      else { if (st === "noperm") toast("يلزم إذن الميكروفون"); else if (st.indexOf("error") === 0) toast(window.LANG === "en" ? "The mic stopped (" + st.slice(6) + "), tap it again" : "توقّف الميكروفون (" + st.slice(6) + ")، اضغط عليه مرة أخرى"); htv.on = false; htv.btn.classList.remove("rec"); htv.btn.innerHTML = ic("mic") + " سمّع بالصوت"; }
      return;
    }
    // Each piece of speech is placed anywhere in the test's words (rLocal): on from where the last one ended, or where
    // the reader started, went back or repeated. While a piece is still being heard only right words show (green), so
    // nothing turns red ahead of the reader; at its end its verdicts are kept (a word read again takes the new verdict).
    var fin = kind === "final", hyp = (text || "").split("\n")[0], n = htv.sk.length;
    // the words of this piece heard before the next ayat opened (htv.more) belong to the last part: skipped
    var hw = norm(hyp).split(/\s+/).filter(Boolean), sk = htv.skip || 0, hn = hw.length;
    if (fin) htv.skip = 0;
    var r = sk >= hw.length ? null : rNoAhead(rLocal(hw.slice(sk).map(rSkelP), htv.sk, htv.ptr), htvFirstHidden(), htv.free), disp = {};   // 5.54 A5+A13
    if (hn) hzGlowArm();
    if (fin && !sk) ctcJudge(r, function (i) { return htv.keys[i]; }, null, htv.free);
    // the last word heard right while the piece is still going on: this part is done now, not at the pause (5.11 #12/#16)
    // 5.55: a partial can drop words the final has; when this part ends the whole test, a partial holding any red waits for the final
    var endNow = !fin && r && r.v[n - 1] === 1 && !((!htv.more || htv.ends()) && Object.keys(r.v).some(function (i) { return r.v[i] === 0; }));
    Object.keys(htv.V).forEach(function (i) { disp[i] = htv.V[i]; });
    if (r) Object.keys(r.v).forEach(function (i) { if (fin || endNow || r.v[i] === 1) disp[i] = r.v[i]; });
    for (var i = 0; i < n; i++) { var nv = i in disp ? disp[i] : null, ov = i in htv.shownV ? htv.shownV[i] : null; if (nv !== ov) htv.set(i, nv); }
    htv.shownV = disp;
    if (r && htv.keep) htv.keep();   // (the majlis steps have no keep) 5.57 A7-a: the words heard so far, saved with each result
    var far = htv.ptr; Object.keys(disp).forEach(function (i) { if (disp[i] === 1 && +i + 1 > far) far = +i + 1; });
    htv.follow(far);
    if (endNow) { htv.V = disp; htv.ptr = r.b; }
    if (fin) {
      htv.fix.hidden = true;
      if (r && sk) { htv.V = disp; htv.ptr = r.b; }
      else if (r) {
        htv.V = disp; htv.ptr = r.b;
        // Q3: a piece read fully right, with the model on and the reader's consent, becomes a labelled training clip.
        // A piece with red words offers «أنا قريت صح»: it turns them green and, with consent, sends the piece as a
        // "corrected" clip (the model's hard cases; the relay still checks it is roughly those words).
        var piece = { a: r.a, b: r.b, seq: window.nvSeq, hyp: hyp }, clean = true;
        for (var k = piece.a; k < piece.b; k++) if ((r.v[k] === 0 || r.v[k] === 2) && !htv.force[k]) clean = false;   // «مش متأكد» is not auto-donated
        if (clean) htvDonate(piece, "auto");
        else if (htv.ws.slice(piece.a, piece.b).some(function (e) { return e.classList.contains("miss"); })) {
          htv.fix.hidden = false;
          htv.fix.onclick = function () {
            htv.fix.hidden = true;
            for (var k = piece.a; k < piece.b; k++) { htv.force[k] = 1; htv.V[k] = 1; htv.unmiss(htv.ws[k]); }   // the reader vouched for these
            if (htv.keep) htv.keep();
            htvDonate(piece, "corrected");
          };
        }
      }
    }
    // the end reached (the very last word may be misheard or cut by the mic): the test finishes by itself
    // Sprint 2 #43: ... or every hidden word of the range is shown, even if the last words are plain (not hidden)
    var allSh = htv.ws.every(function (e) { return !e.classList.contains("ht-w") || e.classList.contains("shown"); });
    if (!tail && (fin || endNow) && r && (htv.ptr >= n - 1 || allSh)) {
      setTimeout(donateSend, 1000);
      // «قلب تلقائي» on and more ayat in the surah: score this part and open the next ones with the mic still on
      htv.carrySkip = fin ? 0 : hn;   // read by the next part's setup inside more()
      var mt = htv.more ? htv.more() : null;   // null: «قلب تلقائي» off now -> this part ends here
      if (mt != null) { toast(mt.split("،")[0] + " · أكمل"); return; }
      htv.carrySkip = 0;
      htv.on = false; Mic.stop(); htv.btn.classList.remove("rec"); htv.btn.innerHTML = ic("mic") + " سمّع بالصوت";
      htv.done(); var rs = document.getElementById("htRes"); if (rs) rs.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  };

  // window.nvSeq names the model's piece of speech this final belongs to (NvAsr), so the clip is exactly its audio.
  function htvDonate(p, kind) {
    if (Mic.cur !== "nv" || load("donate", 0) !== 1 || !window.NvBridge || !NvBridge.donate2 || p.seq == null) return;
    var w = htv.ws.slice(p.a, p.b), f = w[0].dataset, l = w[w.length - 1].dataset;
    var meta = { v: 2, text: w.map(function (e) { return e.textContent; }).join(" "), s: htv.s, a0: +f.a, w0: +f.w, a1: +l.a, w1: +l.w,
      kind: kind, hyp: p.hyp, src: "hifz", model: "nv-fc-large-pcd-v1.0", app: window.AppBridge && AppBridge.version ? AppBridge.version() : "" };
    try { NvBridge.donate2(JSON.stringify(meta), p.seq); } catch (e) {}
  }

  // ---------- 5.17 S3: اختبار المتشابهات ----------
  // A question: the opening of an ayah that has look-alikes (window.MUTASH, loaded like mutashTab) and three ways it goes
  // on: its own and those of the look-alikes after the same words. By tap or by voice (the heard words matched to each
  // choice). The answer marks the ayah right or wrong in q.hifzAyat, so wrong ones come back in S1/S2 and here (40%).
  var mtq = { n: 0, ok: 0, q: null }, mtv = { on: false };
  function mutKey(w) { var n = norm(w); return n.length > 3 ? n.replace(/^[وف]/, "") : n; }
  // letter for letter (no vowels): «وما» and «فما», «يعملون» and «تعملون» are different words here
  function mutX(w) { return norm(w); }
  function mutBuild(k, inS) {
    var p = k.split(":").map(Number), T = Q.t[p[0] - 1][p[1] - 1].split(" "), TX = T.map(mutX), TK = T.map(mutKey), seen = {};
    var mine = {}; TK.forEach(function (w) { mine[w] = 1; });
    var nextOf = function (v) { return v[1] < Q.s[v[0] - 1][3] ? [v[0], v[1] + 1] : null; };
    var cs = (MUTASH[k] || []).map(function (ps) { return ps[0]; }).filter(function (v) { var x = v[0] + ":" + v[1]; if (x === k || seen[x]) return false; seen[x] = 1; return true; }).map(function (v) {
      var W = Q.t[v[0] - 1][v[1] - 1].split(" "), WX = W.map(mutX), WK = W.map(mutKey), l = 0;
      while (l < W.length && l < T.length && WX[l] === TX[l]) l++;
      // wording shared with the ayah (its words found in this one): the test is about verbal look-alikes
      var ov = WK.filter(function (w) { return mine[w]; }).length / Math.max(WK.length, TK.length);
      return { v: v, W: W, l: l, ov: ov, same: WX.join(" ") === TX.join(" "), r: Math.random() };
    });
    // 5.17b: look-alikes in the same surah (الأعراف ٦١ «ضلالة» / ٦٧ «سفاهة») are told apart by the ayah before, shown
    // above the question, so one whose ayah before is the same as this one's is left out; an ayah 1 has none, so all
    // of its same-surah look-alikes are. Only close wording counts (40% of the words or more).
    var ctxK = function (s, a) { return a > 1 ? Q.t[s - 1][a - 2].split(" ").map(mutX).join(" ") : ""; }, myCtx = ctxK(p[0], p[1]);
    cs = cs.filter(function (c) { return c.ov >= 0.4 && (c.v[0] !== p[0] || (p[1] > 1 && ctxK(c.v[0], c.v[1]) !== myCtx)); });
    if (!cs.length) return null;
    var list, pre, after = false;
    if (cs.some(function (c) { return c.same; })) {
      // an ayah repeated word for word (فبأي آلاء ربكما تكذبان): only what comes after tells them apart, so the question
      // is the whole ayah and the choices are the ayah after it in each place
      var nT = nextOf(p); if (!nT || (inS && !inS(nT[0], nT[1]))) return null;   // the correct choice (the ayah after) must be in scope too
      after = true; pre = T.length;
      list = [{ v: nT, W: Q.t[nT[0] - 1][nT[1] - 1].split(" "), ok: 1 }];
      cs.filter(function (c) { return c.same; }).sort(function (x, y) { return x.r - y.r; }).forEach(function (c) { var nv = nextOf(c.v); if (nv) list.push({ v: nv, W: Q.t[nv[0] - 1][nv[1] - 1].split(" "), ok: 0 }); });
    } else {
      cs.sort(function (x, y) { return y.l - x.l || y.ov - x.ov || x.r - y.r; });
      // the opening stops before the first word (even one letter) that differs from the closest look-alike
      pre = Math.min(Math.max(cs[0].l, 2), T.length - 1);
      if (pre < 1) return null;
      list = [{ v: p, W: T.slice(pre), ok: 1 }];
      cs.forEach(function (c) { if (c.W.length > pre) list.push({ v: c.v, W: c.W.slice(pre), ok: 0 }); });
    }
    var full = function (W) { return W.map(mutX).join(" "); };
    var opts = [], have = {};
    // 5.47: every two choices must differ by a letter or a word inside what is shown; a choice that is only the start of another (الشعراء ٩٠ / ق ٣١,
    // told apart by where it ends) is left out, so the question never rests on «…» alone
    var wordsStart = function (a, b) { if (a.length > b.length) return false; for (var i = 0; i < a.length; i++) if (mutX(a[i]) !== mutX(b[i])) return false; return true; };
    list.forEach(function (o) {
      if (opts.length >= 3 || !o.W.length) return; var f = full(o.W); if (have[f]) return;
      if (opts.some(function (k) { return wordsStart(o.W, k.W) || wordsStart(k.W, o.W); })) return;
      have[f] = 1; opts.push(o); });
    if (opts.length < 2 || !opts[0].ok) return null;
    // each choice is cut to the fewest words (4 or more) that still tell them apart
    var mx = Math.max.apply(null, opts.map(function (o) { return o.W.length; })), n = Math.min(4, mx);
    for (; n < mx; n++) { var t = {}, dup = false; opts.forEach(function (o) { var f = full(o.W.slice(0, n)); if (t[f]) dup = true; t[f] = 1; }); if (!dup) break; }
    opts.forEach(function (o) { o.txt = o.W.slice(0, n).join(" ") + (o.W.length > n ? " …" : ""); o.cmp = o.W.slice(0, n).map(rSkel); });
    // the telling words, marked once answered: a word is marked where another choice has a different word (letter for
    // letter) in the same place, so a changed letter and a changed order (والصابئين والنصارى / والنصارى والصابئين) both show
    opts.forEach(function (o) {
      o.marked = o.W.slice(0, n).map(function (w, i) { var d = opts.some(function (x) { return x !== o && (!x.W[i] || i >= n || mutX(x.W[i]) !== mutX(w)); }); return d ? "<mark>" + esc(w) + "</mark>" : esc(w); }).join(" ") + (o.W.length > n ? " …" : "");
    });
    for (var i = opts.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = opts[i]; opts[i] = opts[j]; opts[j] = x; }
    return { k: k, s: p[0], a: p[1], pre: T.slice(0, pre).join(" "), after: after, opts: opts, ctx: p[1] > 1 ? Q.t[p[0] - 1][p[1] - 2] : "" };
  }
  if (window.QA_NOFS) window.QA_mut = mutBuild;   // the UI checks (tools/qa/ui.js) build every question
  // 5.43: the scope q.mutScope = {m: "mine" | "all" | "custom", by: "s" | "j", rg: 1 range | 0 scattered, f, t (range ends), sel: [numbers]}.
  // Without it the old q.mutAll (0 / 1) decides. «من محفوظي» = the surahs of q.hifzLog and q.hzRev plus the ayat of the q.hzSched units
  // (what is memorised or under review); nothing memorised = an empty state, never the whole Quran. The question ayah and the correct
  // choice must be in scope; the look-alikes (wrong choices) may be anywhere.
  function mutSc() { var v = load("mutScope", null); return v && v.m ? v : { m: load("mutAll", 0) ? "all" : "mine" }; }
  function mutScopeFn(sc) {
    if (sc.m === "all") return null;
    var fn;
    if (sc.m === "mine") {
      var ss = {}, ks = {}, S = load("hzSched", {});
      [hifzLogData(), load("hzRev", {})].forEach(function (o) { Object.keys(o || {}).forEach(function (s) { if (o[s] && !o[s].nf) ss[s] = 1; }); });
      Object.keys(S || {}).forEach(function (id) { var u = hzUnit(id); if (u) hzUAyat(u).forEach(function (k) { ks[k] = 1; }); });
      fn = function (s, a) { return !!(ss[s] || ks[s + ":" + a]); };
      fn.empty = !Object.keys(ss).length && !Object.keys(ks).length;
    } else {
      var by = sc.by === "j" ? "j" : "s", ids = {}, mx = by === "j" ? 30 : 114;
      if (sc.rg) { var f = Math.min(sc.f || 1, sc.t || mx), t = Math.max(sc.f || 1, sc.t || mx); for (var i = f; i <= t; i++) ids[i] = 1; }
      else (sc.sel || []).forEach(function (i) { ids[i] = 1; });
      fn = function (s, a) { return !!ids[by === "j" ? juzOf(s, a) : s]; };
      fn.empty = !Object.keys(ids).length;
    }
    return fn;
  }
  function mutPool(inS) {
    return Object.keys(MUTASH).filter(function (k) { if (!inS) return true; var p = k.split(":"); return inS(+p[0], +p[1]); });
  }
  // 5.47: one renderer for every mutashabihat question (the test page, the majlis station, the diagnostic and periodic tests).
  // Nothing names a surah before the answer (the reference and each choice's source are hidden); mutReveal shows them after it,
  // with the telling words coloured (this replaces the 5.43 «no highlighting»).
  function mutQHtml(q) {
    return '<div class="mt-q"><span class="mut-ref" hidden>سورة ' + Q.s[q.s - 1][0] + " · الآية " + ar(q.a) + "</span>" +
      (q.ctx ? '<div class="ay-text mt-ctx" lang="ar">' + esc(q.ctx) + ' <span class="ayah-no">﴿' + ar(q.a - 1) + "﴾</span></div>" : "") + '<div class="ay-text mt-pre" lang="ar">' + esc(q.pre) +
      (q.after ? ' <span class="ayah-no">﴿' + ar(q.a) + '﴾</span></div><p class="hint mt-aft">هذه الآية مكررة بنصها، فما الآية التالية هنا؟</p></div>' : " …</div></div>") + '<div class="mt-opts">' +
      q.opts.map(function (o, i) { return '<button type="button" class="mt-ch" data-i="' + i + '"><span class="ay-text" lang="ar">' + esc(o.txt) + '</span><small class="mt-src" hidden>سورة ' + Q.s[o.v[0] - 1][0] + " · الآية " + ar(o.v[1]) + "</small></button>"; }).join("") + "</div>";
  }
  function mutReveal(root, q, picked) {
    var rf = root.querySelector(".mut-ref"); if (rf) rf.hidden = false;
    root.querySelectorAll(".mt-ch").forEach(function (b, j) {
      b.disabled = true; b.querySelector(".mt-src").hidden = false; b.querySelector(".ay-text").innerHTML = q.opts[j].marked;
      if (q.opts[j].ok) b.classList.add("ok"); else if (j === picked) b.classList.add("miss");
    });
  }
  function mutNext() {
    var inS = mutScopeFn(mutSc()), keys = mutPool(inS), HA = load("hifzAyat", {}), bad = keys.filter(function (k) { return HA[k] && HA[k].ok === 0; });
    if (!keys.length) return null;
    for (var t = 0; t < 60; t++) { var L = bad.length && Math.random() < 0.4 ? bad : keys, q = mutBuild(L[Math.floor(Math.random() * L.length)], inS); if (q) return q; }
    return null;
  }
  if (window.QA_NOFS) window.QA_mutNext = mutNext;
  // how much of a choice was said: the longest run of its words heard in order (LCS), over its length
  function mutHit(hw, cw) {
    var m = hw.length, n = cw.length, D = []; if (!n) return 0;
    for (var i = 0; i <= m; i++) { D.push([]); for (var j = 0; j <= n; j++) D[i].push(!i || !j ? 0 : hw[i - 1] === cw[j - 1] ? D[i - 1][j - 1] + 1 : Math.max(D[i - 1][j], D[i][j - 1])); }
    return D[m][n] / n;
  }
  function mtvOff() { if (!mtv.on) return; mtv.on = false; Mic.stop(); if (mtv.btn) { mtv.btn.classList.remove("rec"); mtv.btn.innerHTML = ic("mic") + " سمّع التكملة"; } }
  function showMutashTest() {
    titleEl.textContent = "اختبار المتشابهات";
    btnBack.hidden = false;
    if (!window.MUTASH) { view.innerHTML = '<p class="hint">جارٍ التحميل…</p>'; need("mut", "mutashabihat.js", function () { if (window.MUTASH && location.hash.indexOf("#/mutash") === 0) showMutashTest(); }); return; }
    mtvOff();
    if (!mtq.q || mtq.q.done) mtq.q = mutNext();
    var sc = mutSc(), inS = mutScopeFn(sc), q = inS && inS.empty ? null : mtq.q;
    var sn = sc.by === "j" ? 30 : 114, nm = function (i) { return sc.by === "j" ? "الجزء " + ar(i) : Q.s[i - 1][0] + " " + ar(i); };
    var cust = "";
    if (sc.m === "custom") {
      var opt = function (v) { var o = ""; for (var i = 1; i <= sn; i++) o += '<option value="' + i + '"' + (i === v ? " selected" : "") + ">" + nm(i) + "</option>"; return o; };
      cust = '<div class="mt-cust"><div class="z-sort mt-by"><button data-by="s"' + (sc.by === "j" ? "" : ' class="on"') + '>السور</button><button data-by="j"' + (sc.by === "j" ? ' class="on"' : "") + ">الأجزاء</button></div>" +
        '<div class="z-sort mt-rg"><button data-rg="1"' + (sc.rg ? ' class="on"' : "") + '>نطاق متصل</button><button data-rg="0"' + (sc.rg ? "" : ' class="on"') + ">اختيار متفرق</button></div>" +
        (sc.rg ? '<div class="rg-row"><label>من<select class="input" id="mtF">' + opt(sc.f || 1) + '</select></label><label>إلى<select class="input" id="mtT">' + opt(sc.t || sn) + "</select></label></div>"
          : '<div class="z-sort mt-chips" id="mtSel">' + Array.apply(null, Array(sn)).map(function (x, i) { var on = (sc.sel || []).indexOf(i + 1) >= 0; return '<button data-i="' + (i + 1) + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : "") + ">" + nm(i + 1) + "</button>"; }).join("") + "</div>") + "</div>";
    }
    view.innerHTML = '<div class="ht mt">' + hzNav("") +
      '<div class="z-sort mt-scope"><button data-m="mine"' + (sc.m === "mine" ? ' class="on"' : "") + '>من محفوظي</button><button data-m="all"' + (sc.m === "all" ? ' class="on"' : "") + '>كل القرآن</button><button data-m="custom"' + (sc.m === "custom" ? ' class="on"' : "") + ">تخصيص</button></div>" + cust +
      (inS && inS.empty ? (sc.m === "mine" ? '<div class="mt-empty"><p class="hint">لا توجد سور محفوظة أو قيد المراجعة بعد، فلا أسئلة هنا. سجّل محفوظك من «خريطة الحفظ»، أو اختر «كل القرآن» أو «تخصيص».</p><div class="ht-foot"><a class="continue" href="#/hifzmap">خريطة الحفظ</a><button class="continue" id="mtAllBtn">كل القرآن</button></div></div>' : '<p class="hint mt-empty">اختر سورة أو جزءًا واحدًا على الأقل لتبدأ الأسئلة.</p>') : "") +
      (inS && inS.empty ? "" : '<p class="hint">أكمل هذه الآية: اختر التكملة، أو سمّعها بالصوت. <b class="mt-score" id="mtScore">صح ' + ar(mtq.ok) + " من " + ar(mtq.n) + "</b></p>" +
      (q ? mutQHtml(q) +
        (window.ReciteBridge ? '<button class="continue ht-mic" id="mtMic">' + ic("mic") + " سمّع التكملة</button>" : "") +
        '<p class="ht-res" id="mtRes"></p><div class="ht-foot"><button class="continue" id="mtNext">' + ic("anext") + ' السؤال التالي</button><button class="continue" id="mtOpen" data-s="' + q.s + '" data-a="' + q.a + '">' + ic("book") + " افتح الآية</button></div>"
        : '<p class="hint">لا توجد أسئلة هنا.</p>')) + "</div>";
    var scSet = function (o) { save("mutScope", Object.assign({}, sc, o)); mtq.q = null; showMutashTest(); };
    view.querySelectorAll(".mt-scope button").forEach(function (b) { b.onclick = function () { var m = b.dataset.m; save("mutAll", m === "all" ? 1 : 0); scSet(m === "custom" ? { m: m, by: sc.by || "s", rg: sc.rg == null ? 1 : sc.rg, f: sc.f || 1, t: sc.t || (sc.by === "j" ? 30 : 114), sel: sc.sel || [] } : { m: m }); }; });
    var eb = document.getElementById("mtAllBtn"); if (eb) eb.onclick = function () { save("mutAll", 1); scSet({ m: "all" }); };
    view.querySelectorAll(".mt-by button").forEach(function (b) { b.onclick = function () { scSet({ by: b.dataset.by, f: 1, t: b.dataset.by === "j" ? 30 : 114, sel: [] }); }; });
    view.querySelectorAll(".mt-rg button").forEach(function (b) { b.onclick = function () { scSet({ rg: +b.dataset.rg }); }; });
    var sf = document.getElementById("mtF"), st2 = document.getElementById("mtT");
    if (sf) sf.onchange = st2.onchange = function () { scSet({ f: +sf.value, t: +st2.value }); };
    view.querySelectorAll("#mtSel button").forEach(function (b) { b.onclick = function () { var i = +b.dataset.i, a = (sc.sel || []).slice(), x = a.indexOf(i); if (x >= 0) a.splice(x, 1); else a.push(i); a.sort(function (u, v) { return u - v; }); var sy = window.scrollY, bx = document.getElementById("mtSel").scrollTop; scSet({ sel: a }); window.scrollTo(0, sy); document.getElementById("mtSel").scrollTop = bx; }; });
    if (!q) return;
    var answered = false;
    function pick(i) {
      if (answered) return; answered = true; q.done = 1; mtvOff();
      var o = q.opts[i], ok = !!o.ok;
      mtq.n++; if (ok) mtq.ok++;
      hifzMark(q.k, ok);
      mutReveal(view, q, i);
      document.getElementById("mtScore").textContent = "صح " + ar(mtq.ok) + " من " + ar(mtq.n);
      document.getElementById("mtRes").innerHTML = (ok ? "<b>صح</b>ما شاء الله" : "<b>خطأ</b>هذه تكملة سورة " + Q.s[o.v[0] - 1][0] + " · الآية " + ar(o.v[1])) +
        '<span class="ay-text mt-full" lang="ar">' + esc(Q.t[q.s - 1][q.a - 1]) + ' <span class="ayah-no">﴿' + ar(q.a) + "﴾</span></span>";
    }
    view.querySelectorAll(".mt-ch").forEach(function (b) { b.onclick = function () { pick(+b.dataset.i); }; });
    document.getElementById("mtNext").onclick = function () { mtq.q = mutNext(); showMutashTest(); window.scrollTo(0, 0); };
    document.getElementById("mtOpen").onclick = function () { if (mode === "pages") openAyahPage(q.s, q.a, ""); else location.hash = "#/s/" + q.s + "/" + q.a; };
    var mb = document.getElementById("mtMic");
    if (mb) mb.onclick = function () {
      if (mtv.on) { var L0 = mtv.last; mtvOff(); mtv.stopAt = Date.now(); if (L0 && L0.ok) pick(L0.best); else toast("غير واضح، جرّب مرة أخرى"); return; }
      if (answered) return;
      if (!micGate(function () { mb.click(); })) return;
      reciteStop(); player.stop(); if (htv.on) { htv.on = false; Mic.stop(); }
      mtv = { on: true, btn: mb, pick: pick, q: q, last: null };
      Mic.start(); mb.classList.add("rec"); mb.innerHTML = ic("astop") + " إيقاف";
    };
  }
  var mtvPrev = window.onRecite;
  window.onRecite = function (text, kind) {
    // NvAsr's flush final right after the stop button: it may still decide the answer (pick ignores a second call)
    var tail = !mtv.on && kind === "final" && mtv.stopAt && Date.now() - mtv.stopAt < tailMs();
    if (!mtv.on && !tail) return mtvPrev(text, kind);
    if (tail) { mtv.stopAt = 0; if (!mtv.btn || !document.body.contains(mtv.btn)) return; }
    else if (!document.body.contains(mtv.btn)) { mtv.on = false; Mic.stop(); return; }
    if (kind.indexOf("state:") === 0) {
      var st = kind.slice(6);
      if (st === "busy") toast("جارٍ فتح الميكروفون…");
      else if (st === "listening") toast("سمّع التكملة");
      else { if (st === "noperm") toast("يلزم إذن الميكروفون"); mtvOff(); }
      return;
    }
    if (kind !== "final" && kind !== "partial") return;
    var hw = norm((text || "").split("\n")[0]).split(/\s+/).filter(Boolean).map(rSkel);
    if (!hw.length) return;
    var ops = mtv.q.opts, sc = ops.map(function (o) { return mutHit(hw, o.cmp); }), best = 0;
    // equal scores: the longer choice wins (one choice can be the other's opening word for word, and then both are "all heard")
    sc.forEach(function (x, i) { if (x > sc[best] || (x === sc[best] && ops[i].cmp.length > ops[best].cmp.length)) best = i; });
    var tie = sc.filter(function (x, i) { return x === sc[best] && ops[i].cmp.length === ops[best].cmp.length; }).length > 1, ok = sc[best] >= 0.5 && !tie;
    // the best choice opens a longer one: the reader may still be going on, so only a final (or more words) decides
    var bc = ops[best].cmp, opens = ops.some(function (o, i) { return i !== best && o.cmp.length > bc.length && bc.every(function (w, k) { return o.cmp[k] === w; }); });
    mtv.last = { best: best, ok: ok };
    // a partial decides as soon as one whole choice was heard (fast); a final once one choice is clearly ahead
    if (kind === "partial") { if (sc[best] === 1 && !tie && !opens) mtv.pick(best); return; }
    if (!ok) return tail ? 0 : toast("غير واضح، أكمل التكملة");   // the opening only, or too little heard: keep listening
    mtv.pick(best);
  };

  // ---------- 5.17 S5: التلقين ----------
  // The talqin step engine (listen > read > recite) on the ayat a..b of surah s, appended into root. Split out of showTalqin so the
  // hifz programme (#32) can run the same three steps inside its own container; the ids/classes (tqText, tqBtns, tqRes...) stay for ui.js and CSS.
  // opt: { step, onNext, onRepeat, onFinish(result), nextLabel }; returns { go, listen, setN, step }.
  // opt.hint (strict only): the text of step 3 when it is not the portion's own (the gate and the review recite «الموضع»).
  // opt.cue (strict only, C12): the first 4 words stay shown as the opening and are never scored (the review and the gate, first attempt only).
  // opt.remind (strict only, C12): {used: n so far, press: fn() -> {n, end}} adds «ذكِّرني»: each press shows the next word as a mistake, the 3rd ends the attempt.
  // C12c (simple tool only): opt.start (the position line's «ابدأ» is #tqStart; step 1 then shows only «اقرأها» until it is pressed), opt.free («ذكِّرني» in step 3, no limit),
  // opt.onPage (the book button: recite on the mushaf page), opt.add(marks, score) («أضِفه إلى مراجعتي», score >= HZ_PASS), opt.onResult(score, resEl).
  // opt.strict (the programme's «تسميع الورد», #32): starts at step 3, the words cannot be tapped open, «انتهيت» counts every word not
  // recognised as a mistake, the verdict goes to opt.onFinish({score, missed, n, right, s, a, b, marks}) (no hifzMark, no result line:
  // the caller records it) and a «قرأت بشكل صحيح» correction goes to opt.onObject(result, left); opt.objLeft() = corrections still allowed.
  // ---------- C21 (Q1): the talqin shows the mushaf page cropped to the portion ----------
  // One crop per page the portion touches, in page order. Same technique as showPagesV: the outer .vp-c shows the visible part (padding-top = its ratio),
  // the inner .page-box keeps the WHOLE image's size and offset in %, so ayah boxes, word masks and the playing highlight (all in per-mille of the page) stay aligned.
  // Vertically it shows the ayahs' line boxes (+ a little padding); horizontally the edition's own crop. Null (the text is shown) when the edition is not
  // downloaded yet or an ayah has no boxes.
  var TQ_PAD = 12;
  function tqCropPlan(s, a, b) {
    var by = {}, out = [], y, rs;
    if (!edReady(edition) || !Q.r || !Q.r[s - 1]) return null;
    for (y = a; y <= b; y++) {
      rs = Q.r[s - 1][y - 1]; if (!rs || !rs.length) return null;
      rs.forEach(function (r) {
        var e = by[r[0]]; if (!e) { e = by[r[0]] = { p: r[0], y0: 1e9, y1: -1e9, a: y }; out.push(e); }
        e.y0 = Math.min(e.y0, r[2]); e.y1 = Math.max(e.y1, r[4]); e.b = y;
      });
    }
    return out.sort(function (x, z) { return x.p - z.p; });
  }
  function tqCropHtml(e) {
    var ed = EDS[edition], vc = ed.crop && e.p >= (ed.cropFrom || 0) ? ed.crop : null, one = e.a === e.b;
    var odd = ed.mirror && e.p % 2, x0 = vc ? (odd ? vc[1] : vc[3]) * 10 : 0, x1 = 1000 - (vc ? (odd ? vc[3] : vc[1]) * 10 : 0);
    var y0 = Math.max(e.y0 - TQ_PAD, vc ? vc[0] * 10 : 0), y1 = Math.min(e.y1 + TQ_PAD, 1000 - (vc ? vc[2] * 10 : 0)), cw = (x1 - x0) / 1000, ch = (y1 - y0) / 1000;
    var alt = hzEn() ? "Mushaf page " + e.p + ", " + (one ? "ayah " + e.a : "ayat " + e.a + "–" + e.b) : "صفحة " + ar(e.p) + " من المصحف، " + (one ? "الآية " + ar(e.a) : "الآيات " + ar(e.a) + "–" + ar(e.b));
    return '<div class="vp-c" style="padding-top:' + pageRatio() * ch / cw + '%"><div class="page-box vp" data-p="' + e.p + '" style="width:' + 100 / cw + "%;height:" + 100 / ch + "%;left:" + (-x0 / 10 / cw) + "%;top:" + (-y0 / 10 / ch) +
      '%"><img alt="' + alt + '" src="' + EDS[edition].dir + pad(e.p) + '.avif">' + tjLayer(e.p) + "</div></div>";
  }
  // Mounts the crops before the (now visually hidden) text T, which stays the ONLY state: sync() mirrors each word's class onto its box on the page after every
  // change (a MutationObserver on T), as the memorisation mode looks: hidden = grey mask, forgotten / wrong = red, «مش متأكد» = amber, revealed or right = bare.
  // A tap on a mask reveals that word like a tap on the text did. Returns { el(word) } or null.
  function tqCropMount(T, ws, s, a, b) {
    var plan = tqCropPlan(s, a, b), host, boxes = {}, obs;
    if (!plan) return null;
    T.insertAdjacentHTML("beforebegin", '<div class="tq-crops" id="tqCrops">' + plan.map(tqCropHtml).join("") + "</div>");
    host = document.getElementById("tqCrops"); T.classList.add("tq-vh");
    function key(e) { return e.dataset.a + ":" + e.dataset.w; }
    function sync() {
      ws.forEach(function (e) {
        var c = e.classList, cls = c.contains("miss") ? "rc-badw" : c.contains("uns") ? "rc-unsw" : c.contains("shown") || c.contains("ok") ? "" : "hifz-mask";
        (boxes[key(e)] || []).forEach(function (d) { d.className = "tq-wb " + cls; });
      });
    }
    function draw() {
      var y, words;
      if (!host.isConnected) return;
      for (y = a; y <= b; y++) {
        words = Q.t[s - 1][y - 1].split(" ");
        words.forEach(function (w, k) { if (/[ء-يٱ]/.test(w)) wordBoxes(s, y, words, k, function (p) { return host.querySelector('.page-box[data-p="' + p + '"]'); }, "tq-wb", y + ":" + k); });
      }
      host.querySelectorAll(".tq-wb").forEach(function (d) { (boxes[d.dataset.k] = boxes[d.dataset.k] || []).push(d); });
      sync();
    }
    // the measured word boxes of the pages first (wordBoxes asks for a missing page and draws nothing)
    if (EDS[edition].w) { var left = plan.length; plan.forEach(function (e) { wbNeed(e.p, function () { if (--left === 0) draw(); }); }); } else draw();
    obs = new MutationObserver(function () { if (!T.isConnected) return obs.disconnect(); sync(); });
    obs.observe(T, { subtree: true, attributes: true, attributeFilter: ["class"] });
    host.onclick = function (ev) {
      var m = ev.target.closest(".hifz-mask"), w = m && ws.filter(function (e) { return key(e) === m.dataset.k; })[0];
      if (w) w.click();
    };
    return { el: function (e) { return (boxes[key(e)] || [])[0] || e; } };
  }
  function tqSteps(root, s, a, b, N, opt) {
    opt = opt || {};
    var strict = !!opt.strict, step = strict ? 3 : opt.step || 1, started = !!opt.started;   // C12c: started = «ابدأ» of the simple tool was pressed (the first screen then offers «اسمع» again)
    var words = "";
    for (var y = a; y <= b; y++) words += Q.t[s - 1][y - 1].split(" ").map(function (w, k) {
      if (!/[ء-يٱ]/.test(w)) return w;
      return '<button class="ht-w" data-a="' + y + '" data-w="' + k + '">' + w + "</button>";
    }).join(" ") + ' <span class="ayah-no">﴿' + ar(y) + "﴾</span> ";
    root.insertAdjacentHTML("beforeend",
      '<ol class="tq-steps"' + (strict ? " hidden" : "") + '><li data-st="1">اسمع</li><li data-st="2">اقرأ</li><li data-st="3">سمّع</li></ol>' +
      '<p class="hint" id="tqHint"></p><div class="ht-text tq-text" id="tqText" lang="ar">' + words + "</div>" +
      '<div class="ht-ibs tq-btns" id="tqBtns"></div>' +
      '<button class="continue" id="htFix" hidden>' + ic("check") + " قرأت بشكل صحيح</button>" +
      '<p class="ht-res" id="tqRes"></p>');
    var T = document.getElementById("tqText"), B = document.getElementById("tqBtns"), H = document.getElementById("tqHint"), missed = 0, done = false, heardN = 0;
    var ws = [].slice.call(T.querySelectorAll(".ht-w"));
    var crop = strict ? null : tqCropMount(T, ws, s, a, b);   // C21: the simple tool and the talqin station show the page; the recitation stations keep the text
    function listen() { player.playRange(s, a, b, N, function () { if (document.body.contains(T) && step === 1) go(2); }); }
    function go(k) {
      step = k; htvOff();
      var sb = document.getElementById("tqStart"); if (sb) sb.hidden = !(opt.start && k === 1 && !started);
      var on0 = document.getElementById("tqRNote"); if (on0) on0.remove();
      root.querySelectorAll(".tq-steps li").forEach(function (li) { li.classList.toggle("on", +li.dataset.st === k); li.classList.toggle("done", +li.dataset.st < k); });
      T.classList.toggle("tq-blur", k === 1); T.classList.toggle("tq-hide", k === 3);
      ws.forEach(function (e) { e.classList.remove("shown", "ok", "miss", "uns"); delete e.dataset.tap; if (k !== 3) e.classList.add("shown"); });
      missed = 0; done = false; document.getElementById("tqRes").innerHTML = "";
      ws.forEach(function (e) { delete e.dataset.cue; e.classList.remove("cue"); });
      if (k === 3 && strict && opt.cue && ws.length >= 8) ws.slice(0, 4).forEach(function (e) { e.dataset.cue = 1; e.classList.add("shown", "cue"); });
      if (k === 1) {
        H.textContent = (a === b ? "استمع إلى القارئ وهو يقرأ الآية " : "استمع إلى القارئ وهو يقرأ الآيات ") + ar(N) + (N === 1 ? " مرة" : " مرات") + (crop ? "، وتابعها على الصفحة." : a === b ? "، والآية مخفية." : "، والآيات مخفية.");
        B.innerHTML = (opt.start && !started ? "" : '<button class="continue" id="tqPlay">' + ic("aplay") + "<span>اسمع</span></button>") + "<button class=\"continue\" id=\"tqSkip\">" + ic("anext") + "<span>اقرأها</span></button>";
        if (document.getElementById("tqPlay")) document.getElementById("tqPlay").onclick = listen;
        document.getElementById("tqSkip").onclick = function () { player.stop(); go(2); };
      } else if (k === 2) {
        H.textContent = "اقرأ الآية وأنت تراها، وعندما تصبح جاهزًا أخفِها وسمّعها.";
        B.innerHTML = '<button class="continue" id="tqAgain">' + ic("rep") + "<span>اسمع مرة أخرى</span></button><button class=\"continue\" id=\"tqHide\">" + ic("eyeoff") + "<span>أخفِها وسمّع</span></button>";
        document.getElementById("tqAgain").onclick = function () { player.playRange(s, a, b, 1); };
        document.getElementById("tqHide").onclick = function () { player.stop(); go(3); };
      } else {
        H.textContent = strict ? opt.hint || "سمّع الورد من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت»." : "سمّع الآية من حفظك. إذا نسيت كلمة اضغط عليها لتظهر، وفي النهاية اضغط «انتهيت».";
        B.innerHTML = (window.ReciteBridge ? '<button class="continue ht-mic" id="tqMic">' + ic("mic") + " سمّع بالصوت</button>" : "") +
          '<button class="continue" id="tqDone">' + ic("check") + "<span>انتهيت</span></button>" + (strict ? "" : "<button class=\"continue\" id=\"tqRe\">" + ic("rep") + "<span>من البداية</span></button>");
        document.getElementById("tqDone").onclick = finish;
        if (!strict) document.getElementById("tqRe").onclick = function () { go(1); listen(); };
        if (strict && (opt.cue || opt.remind)) strictExtras();
        if (!strict && opt.free) freeExtras();
        var m = document.getElementById("tqMic");
        if (m) m.onclick = function () {
          if (htv.on) { htvOff(); htv.stopAt = Date.now(); return; }
          if (!micGate(function () { m.click(); })) return;
          reciteStop(); player.stop(); mtvOff();
          htvOn(m); Mic.start(); m.classList.add("rec"); m.innerHTML = ic("astop") + " إيقاف";
        };
      }
    }
    // C12c: «ذكِّرني» of the simple tool: the next hidden word shows and counts as forgotten exactly like a tap on it (its own onclick); no limit, there are no attempts here
    function freeExtras() {
      B.insertAdjacentHTML("beforeend", '<button class="continue" id="tqRemind">' + ic("eye") + "<span>ذكِّرني</span></button>" +
        (opt.onPage ? '<button class="continue tq-pgb" id="tqPgBtn" aria-label="على صفحة المصحف">' + ic("book") + "</button>" : ""));
      document.getElementById("tqRemind").onclick = function () {
        if (done) return;
        var st = htv.on && htv.ws === ws ? htv.ptr || 0 : 0, i = -1, j;
        for (j = st; j < ws.length && i < 0; j++) if (!ws[j].classList.contains("shown")) i = j;
        for (j = 0; j < st && i < 0; j++) if (!ws[j].classList.contains("shown")) i = j;
        if (i < 0) return;
        if (htv.on && htv.ws === ws && htv.ptr <= i) htv.ptr = i + 1;
        ws[i].onclick();
        if (!document.getElementById("tqRNote")) B.insertAdjacentHTML("afterend", '<p class="hint hz-rnote" id="tqRNote">الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها.</p>');
      };
      var pb = document.getElementById("tqPgBtn"); if (pb) pb.onclick = function () { htvOff(); player.stop(); opt.onPage(); };
    }
    function cueN() { return ws.filter(function (e) { return e.dataset.cue; }).length; }
    // strict extras (C12): the opening note and «ذكِّرني». A press shows the next word not yet reached as a mistake that cannot be undone (no objection,
    // the voice cannot change it); opt.remind.press() lets the caller count it (the engine for the portion) and tells whether it was the last one.
    function strictExtras() {
      var old = document.getElementById("tqRNote"), nt = "", rm;
      if (old) old.remove();
      if (opt.cue && ws.length >= 8) nt += '<span id="tqCue">المطلع لا يدخل في النتيجة</span>';
      if (opt.remind) nt += '<span id="tqRem" hidden>الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها.</span>';
      if (nt) B.insertAdjacentHTML("afterend", '<p class="hint hz-rnote" id="tqRNote">' + nt + "</p>");
      if (!opt.remind) return;
      B.insertAdjacentHTML("beforeend", '<button class="continue" id="tqRemind">' + ic("eye") + "<span></span></button>");
      rm = document.getElementById("tqRemind");
      function lbl(n) { rm.lastChild.textContent = n ? (window.LANG === "en" ? "Remind me " + n + " of 3" : "ذكِّرني " + ar(n) + " من " + ar(3)) : "ذكِّرني"; document.getElementById("tqRem").hidden = !n; }
      lbl(opt.remind.used());
      rm.onclick = function () {
        if (done) return;
        var st = htv.on && htv.ws === ws ? htv.ptr || 0 : 0, i = -1, j, e, r;
        for (j = st; j < ws.length && i < 0; j++) if (!ws[j].classList.contains("shown")) i = j;
        for (j = 0; j < st && i < 0; j++) if (!ws[j].classList.contains("shown")) i = j;
        if (i < 0) return;
        e = ws[i]; e.classList.remove("uns", "ok"); e.classList.add("shown", "miss"); e.dataset.tap = 1; missed++;
        if (htv.on && htv.ws === ws && htv.ptr <= i) htv.ptr = i + 1;
        r = opt.remind.press(); lbl(r.n);
        if (r.end) { htvOff(); finish(); }
      };
    }
    ws.forEach(function (b) { b.onclick = function () { if (strict || step !== 3 || done || b.classList.contains("shown")) return; b.classList.add("shown", "miss"); b.dataset.tap = 1; missed++; }; });
    function result() {
      var n = ws.length - cueN(), marks = {};
      for (var z = a; z <= b; z++) marks[s + ":" + z] = !T.querySelector('.ht-w.miss[data-a="' + z + '"]');
      return { score: n ? Math.round((n - missed) / n * 100) : 100, missed: missed, n: n, right: n - missed, s: s, a: a, b: b, marks: marks, bad: wrongByAyah() };
    }
    function wrongByAyah() {
      var out = {};
      for (var z = a; z <= b; z++) { var c = T.querySelectorAll('.ht-w.miss[data-a="' + z + '"]').length; if (c) out[s + ":" + z] = c; }
      return out;
    }
    // strict: the words not heard (hidden, or «مش متأكد») are mistakes now, violet when never reached; «قرأت بشكل صحيح» corrects one
    // red stretch of the voice and tells the caller the new result (the next stretch is offered while corrections are left)
    function finishStrict() {
      ws.forEach(function (e) {
        if (e.dataset.cue) return;
        if (e.classList.contains("uns")) { e.classList.remove("uns"); e.classList.add("miss"); missed++; }
        else if (!e.classList.contains("shown")) { e.classList.add("shown", "miss", "skp"); missed++; }
      });
      asrStat("ok", ws.length - cueN() - missed); asrStat("bad", missed);
      var fx = document.getElementById("htFix");
      function again() {
        var i = -1, j;
        ws.some(function (e, k) { return e.classList.contains("miss") && !e.classList.contains("skp") && !e.dataset.tap && (i = k) >= 0; });
        if (i < 0 || !opt.objLeft || opt.objLeft() < 1) { fx.hidden = true; return; }
        fx.hidden = false;
        fx.onclick = function () {
          fx.hidden = true; for (j = i; j < ws.length && ws[j].classList.contains("miss") && !ws[j].classList.contains("skp") && !ws[j].dataset.tap; j++) { htv.force[j] = 1; htv.V[j] = 1; htv.unmiss(ws[j]); }
          if (opt.onObject) opt.onObject(result()); again();
        };
      }
      if (fx && !fx.hidden && fx.onclick) { var o0 = fx.onclick; fx.onclick = function () { o0.call(fx); if (opt.onObject) opt.onObject(result()); again(); }; }
      if (opt.onFinish) opt.onFinish(result(), fx);
    }
    function finish() {
      if (done) return; done = true; htvOff();
      if (strict) return finishStrict();
      heardN = ws.filter(function (e) { return e.classList.contains("shown") && e.classList.contains("ok"); }).length;   // C19b: heard by the voice before «انتهيت»; the rest is auto-filled below
      ws.forEach(function (b) { if (!b.classList.contains("shown")) b.classList.add("shown", "ok"); });
      showRes(ws.length, function (z) { return !T.querySelector('.ht-w.miss[data-a="' + z + '"]'); }, wrongByAyah());
    }
    // the result block (percent, forgotten words, next / repeat; C12c: «أضِفه إلى مراجعتي» at >= 80 and opt.onResult); okOf(y) = ayah y had no forgotten word
    function showRes(n, okOf, bad) {
      var sc = n ? Math.round((n - missed) / n * 100) : 100, marks = {};
      for (var z = a; z <= b; z++) { var key = s + ":" + z; marks[key] = okOf(z); hifzMark(key, marks[key], bad && bad[key]); }
      asrStat("ok", n - missed); asrStat("bad", missed);
      document.getElementById("tqRes").innerHTML = "<b>" + ar(sc) + "٪</b> " + (missed ? "نسيت " + ar(missed) + " من " + ar(n) + " كلمة" : "ما شاء الله، كلها صحيحة") +
        '<span class="tq-go"><button class="continue" id="tqNext">' + ic("anext") + (opt.nextLabel ? " " + opt.nextLabel : a === b ? " الآية التالية" : " الآيات التالية") + '</button><button class="continue" id="tqRep">' + ic("rep") + (a === b ? " أعد الآية" : " أعد الآيات") + "</button></span>" +
        (opt.add && sc >= HZ_PASS ? '<button type="button" class="continue tq-add" id="tqAdd">' + ic("plus") + " أضِفه إلى مراجعتي</button>" : "");
      var nx = document.getElementById("tqNext"); if (opt.onNext) nx.onclick = opt.onNext; else nx.hidden = true;
      document.getElementById("tqRep").onclick = opt.onRepeat || function () { go(1); listen(); };
      var ad = document.getElementById("tqAdd");
      if (ad) ad.onclick = function () { opt.add(marks, sc, bad);
        var S = hzSchedData(), inn = Object.keys(marks).every(function (k) { var x = k.split(":"); return S[hzUnitOf(+x[0], +x[1])]; });   // too few ayat of a quarter do not bring it in yet
        ad.outerHTML = !inn ? '<p class="hint tq-added" role="status">' + (window.LANG === "en" ? "The result of these ayahs is saved; their quarter or surah enters your review once the rest of it is recited." : "حُفظت نتيجة هذه الآيات، ويدخل ربعها أو سورتها مراجعتك حين تُسمّع بقية آياته.") + "</p>" : '<p class="hint tq-added" role="status">' + (window.LANG === "en" ? "These ayahs have been added to your review; they will come up when due." : "أُضيفت هذه الآيات إلى مراجعتك، وستأتيك في موعدها.") + "</p>"; };
      if (opt.onResult) opt.onResult(sc, document.getElementById("tqRes"));
      if (opt.onFinish) opt.onFinish({ score: sc, missed: missed, n: n, right: n - missed, heard: heardN, s: s, a: a, b: b, marks: marks, bad: bad });
    }
    function htvOff() { if (!htv.on) return; htv.on = false; Mic.stop(); var m = document.getElementById("tqMic"); if (m) { m.classList.remove("rec"); m.innerHTML = ic("mic") + " سمّع بالصوت"; } }
    // the hifz test's voice path (window.onRecite › htv): the same matcher, verdict colours, «أنا قريت صح» and donation
    function htvOn(btn) {
      var nth = {}, hk = ws.map(function (e) { var y = e.dataset.a; nth[y] = nth[y] || 0; return s + ":" + y + ":" + nth[y]++; });
      htv = { on: true, free: !!opt.jump, ws: ws, sk: ws.map(function (e) { return rSkelP(e.textContent); }), keys: hk, ptr: 0, V: {}, shownV: {}, force: {}, skip: 0, more: null,
        set: function (i, v) {
          var e = ws[i]; if (e.dataset.tap || e.dataset.cue) return;
          if (htv.force[i]) v = 1;
          var miss = e.classList.contains("miss");
          e.classList.remove("uns");
          if (v === null) { if (miss) missed--; e.classList.remove("shown", "ok", "miss"); }
          else if (v === 1) { if (miss) missed--; e.classList.remove("miss"); e.classList.add("shown", "ok"); }
          else if (v === 2) { if (miss) missed--; e.classList.remove("miss", "ok"); e.classList.add("shown", "uns"); }
          else if (!miss) { missed++; e.classList.remove("ok"); e.classList.add("shown", "miss"); }
        },
        unmiss: function (e) { if (e.classList.contains("miss")) { e.classList.remove("miss", "skp"); e.classList.add("ok"); missed--; } },
        btn: btn, s: s, fix: document.getElementById("htFix"), done: finish,
        follow: function (at) {   // a long group: the next word to say stays in view
          var e = ws[Math.min(ws.length - 1, at)]; if (!e) return;
          var r = (crop ? crop.el(e) : e).getBoundingClientRect(), top = (document.querySelector(".bar") || { offsetHeight: 0 }).offsetHeight + 8;
          if (r.top < top || r.bottom > innerHeight * 0.7) window.scrollBy({ top: r.top - Math.max(top, innerHeight * 0.3), behavior: "smooth" });
        } };
      htv.fix.hidden = true;
    }
    // C12b (strict): the piece was recited on the mushaf page; r is its result (the shape result() gives), st the words (1 right, 0 mistake, "c" opening) and
    // fix = {r, st} what «قرأت بشكل صحيح» changes (null: no objection). It goes the same way as the voice's verdict: opt.onFinish(r, fx), then opt.onObject(fix.r).
    function ext(r, fix, st) {
      if (!strict) {   // C12c: the simple tool's piece was recited on the page: the same result block finish() builds (the words 1 right, 0 forgotten)
        go(3); done = true; missed = r.missed; heardN = r.right;   // recited on the page: by voice
        if (st && st.length === ws.length) ws.forEach(function (e, i) { e.classList.add("shown", st[i] ? "ok" : "miss"); });
        ws.forEach(function (e) { if (!e.classList.contains("shown")) e.classList.add("shown", "ok"); });
        return showRes(r.n, function (z) { return !!r.marks[s + ":" + z]; }, r.bad);
      }
      if (done) return; done = true; htvOff();
      var fx = document.getElementById("htFix");
      function paint(s2) { if (s2 && s2.length === ws.length) ws.forEach(function (e, i) { if (s2[i] === "c") return; e.classList.remove("ok", "miss", "uns"); e.classList.add("shown", s2[i] ? "ok" : "miss"); }); }
      paint(st);
      if (fx) {
        fx.hidden = !(fix && opt.objLeft && opt.objLeft() >= 1);
        fx.onclick = function () { fx.hidden = true; if (fix) { paint(fix.st); if (opt.onObject) opt.onObject(fix.r); } };
      }
      if (opt.onFinish) opt.onFinish(r, fx);
    }
    return { go: go, listen: listen, begin: function () { started = true; go(1); listen(); }, ext: ext, isDone: function () { return done; }, setN: function (n) { N = n; if (step === 1) go(1); }, step: function () { return step; } };
  }

  // One ayah at a time: (1) the reciter reads it N times, the text hidden; (2) the text shows and the reader reads it;
  // (3) it hides and the reader recites it (by voice through the hifz test's matcher htv, or tapping forgotten words);
  // then the next ayah. Each ayah's result goes to q.hifzAyat. State: q.talqin {s, a, n}.
  var tqPgRet = null, tqPgAuto = false, tqShOpen = false;   // C12c: tqPgRet = what the mushaf page handed back to the tool; tqPgAuto = the home card reopens it; tqShOpen = keep the ✎ sheet open across a re-render
  function showTalqin(s0) {
    titleEl.textContent = hzEn() ? "Talqin" : "التلقين";   // C17: the dictionary's «التلقين» is the hub tile's long «Talqin (listen and repeat)», too long for the header
    btnBack.hidden = false;
    if (htv.on) { htv.on = false; Mic.stop(); }
    var st = load("talqin", { s: 1, a: 1, n: 3 }), s = s0 || st.s || 1;
    var cnt = Q.s[s - 1][3], a = st.s === s && st.a >= 1 && st.a <= cnt ? st.a : 1, N = st.n || 3;
    var b = st.s === s && st.b >= a ? Math.min(cnt, st.b, a + 19) : a;   // the group's last ayah (one ayah by default, 20 at most)
    save("talqin", { s: s, a: a, b: b, n: N });
    var ret = tqPgRet; tqPgRet = null; HZPG = null;   // C12c: ret = what the mushaf page handed back (a result, or {} for «رجوع»)
    var en = hzEn(), tip = !load("tqTip", 0);
    if (tip) save("tqTip", 1);   // the one-time line about ✎ (set when shown)
    var pos = en ? "Surah " + hzSn(s) + " · " + (a === b ? "Ayah " + a : a + "–" + b) : "سورة " + Q.s[s - 1][0] + " · " + (a === b ? "الآية " + ar(a) : ar(a) + "–" + ar(b));
    view.innerHTML = '<div class="ht tq">' + hzNav("") + '<div class="ht-top">' +
      (tip ? '<div class="hz-note tq-tip" id="tqTip" role="status"><span class="tq-tx">' + (en ? "The passage is now here; tap ✎ to change it" : "صار الموضع هنا، اضغط ✎ لتغييره") + '</span><button type="button" class="hz-ib tq-x" id="tqTipX" aria-label="إغلاق">' + ic("x") + "</button></div>" : "") +
      '<div class="tq-rng"><div class="tq-rl"><b id="tqPos">' + pos + '</b><button type="button" class="hz-ib tq-ed" id="tqEd" aria-label="تغيير الموضع">' + ic("edit") + '</button></div><button type="button" class="hz-btn block tq-start" id="tqStart">ابدأ</button></div>' +
      '<div class="z-sort tq-n"><span>القارئ يقرأ</span>' + [1, 3, 5, 7].map(function (x) { return '<button data-n="' + x + '"' + (x === N ? ' class="on"' : "") + ">" + ar(x) + (x === 1 ? " مرة" : " مرات") + "</button>"; }).join("") + "</div></div></div>";
    var root = view.querySelector(".ht.tq");
    function tipOff() { var t = document.getElementById("tqTip"); if (t) t.remove(); save("tqTip", 1); }
    // the next group, the same size, in this surah (or the next surah from its first ayah)
    function nextAy() { var k = b - a, n = b < cnt ? [s, b + 1, Math.min(cnt, b + 1 + k)] : s < 114 ? [s + 1, 1, Math.min(Q.s[s][3], 1 + k)] : null; if (!n) return toast("ختمت القرآن، ما شاء الله"); save("talqin", { s: n[0], a: n[1], b: n[2], n: N, step: 1, auto: 1 }); if (n[0] !== s) history.replaceState(null, "", "#/talqin/" + n[0]); showTalqin(n[0]); window.scrollTo(0, 0); }
    // C12c: the ledger is written only here, by the reader's press (the live marks of finish() are not the ledger); no hzprog.js on this screen
    function addRev(marks, sc, bad) { hzRecord(marks, sc, { bad: bad, rev: false, memo: function () { return a === 1 && b === cnt; }, sp: (function () { var o = {}; o[s] = sc; return o; })() }); syncAlarms(); }
    function invite(sc, host) {   // the one-time invitation after the 3rd passing result, for a reader without a running programme
      if (sc < HZ_PASS || !majlisOn()) return;
      var n = load("tqPass", 0) + 1, pr = load("hzProg", null);
      save("tqPass", n);
      if (n < 3 || load("tqInv", 0) || (pr && (pr.st === "on" || pr.st === "pause"))) return;
      save("tqInv", 1);
      host.insertAdjacentHTML("beforeend", '<span class="hz-note tq-inv" id="tqInv" role="status"><span class="tq-tx">أتريد أن يتابعك الشيخ كل يوم؟ <button type="button" class="tq-lnk" id="tqInvGo">ابدأ برنامج الحفظ</button></span><button type="button" class="hz-ib tq-x" id="tqInvX" aria-label="إغلاق">' + ic("x") + "</button></span>");
      document.getElementById("tqInvGo").onclick = function () { location.hash = "#/hifz"; };   // C14a: through the hub
      document.getElementById("tqInvX").onclick = function () { document.getElementById("tqInv").remove(); };
    }
    var tq = tqSteps(root, s, a, b, N, { step: st.step, started: !!st.auto, start: true, free: true, onNext: nextAy, add: addRev, onResult: invite, onPage: function () { tqPgOpen(s, a, b, N); } });
    document.getElementById("tqStart").onclick = function () { tq.begin(); };
    // ✎: the three selects (surah / from / to) in a bottom sheet, the same onchange logic as before
    function sheet() {
      player.stop(); tipOff(); tqShOpen = false;
      var opts = ""; for (var i = 1; i <= 114; i++) opts += '<option value="' + i + '"' + (i === s ? " selected" : "") + ">" + ar(i) + ". " + Q.s[i - 1][0] + "</option>";
      var aopts = ""; for (var j = 1; j <= cnt; j++) aopts += '<option value="' + j + '"' + (j === a ? " selected" : "") + ">من الآية " + ar(j) + "</option>";
      var bopts = ""; for (var j2 = a; j2 <= Math.min(cnt, a + 19); j2++) bopts += '<option value="' + j2 + '"' + (j2 === b ? " selected" : "") + ">حتى الآية " + ar(j2) + "</option>";
      var d = el('<div class="dlg-back" id="tqSheet"><div class="dlg tq-sheet" role="dialog" aria-label="اختر الموضع"><b>اختر الموضع</b><select class="input" id="tqS" aria-label="السورة">' + opts + '</select><select class="input" id="tqA" aria-label="من الآية">' + aopts + '</select><select class="input" id="tqB" aria-label="حتى الآية">' + bopts + '</select><div class="dlg-btns"><button type="button" class="dlg-ok" id="tqSheetOk">تمّ</button></div></div></div>').firstChild;
      document.body.appendChild(d);
      d.onclick = function (e) { if (e.target === d) d.remove(); };
      document.getElementById("tqSheetOk").onclick = function () { d.remove(); };
      document.getElementById("tqS").onchange = function () { d.remove(); tqShOpen = true; save("talqin", { s: +this.value, a: 1, n: N }); location.replace("#/talqin/" + this.value); };
      document.getElementById("tqA").onchange = function () { player.stop(); var a2 = +this.value; d.remove(); tqShOpen = true; save("talqin", { s: s, a: a2, b: Math.min(cnt, a2 + (b - a)), n: N }); showTalqin(s); };
      document.getElementById("tqB").onchange = function () { player.stop(); d.remove(); tqShOpen = true; save("talqin", { s: s, a: a, b: +this.value, n: N }); showTalqin(s); };
    }
    document.getElementById("tqEd").onclick = sheet;
    var tx = document.getElementById("tqTipX"); if (tx) tx.onclick = tipOff;
    view.querySelectorAll(".tq-n button").forEach(function (bt) { bt.onclick = function () { N = +bt.dataset.n; save("talqin", { s: s, a: a, b: b, n: N }); view.querySelectorAll(".tq-n button").forEach(function (x) { x.classList.toggle("on", x === bt); }); tq.setN(N); }; });
    tq.go(1);
    if (ret) { if (ret.r) tq.ext(ret.r, null, ret.st); else tq.go(3); }   // the page's result goes through the same result block; «رجوع» returns to the recite step
    else if (tqPgAuto) { tqPgAuto = false; tqPgOpen(s, a, b, N); }   // the home card «أكمل التلقين»
    if (tqShOpen) sheet();   // the sheet stays open while the passage is being changed
    if (st.auto) tq.listen();   // the next ayah starts with the reciter by itself
  }

  // ---------- #32 برنامج الحفظ ----------
  // #/talqin is the simple talqin tool above; the programme («برنامج الحفظ») is #/talqin/p, reached from the hub (#/hifz). The rules are in web/hzprog.js (pure, loaded only here: need("hzp")); this section is the
  // screens: the greeting, the five questions, the summary with the voice check, and the majlis home (q.hzProg). The engine's page table
  // is window.ED_KFGQPC.p (the Madinah table, which index.html loads for every edition), never Q.p. Design: plans/hifz-program-design.html.
  var HZ_ORDER = [6, 0, 1, 2, 3, 4, 5], HZ_WD = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"],
    HZ_WDE = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // Arabic number agreement: [one, two, two after a preposition, 3-10 (digits + plural), 11+ (digits + singular), English]
  var HZ_UN = { day: ["يوم واحد", "يومان", "يومين", "أيام", "يومًا", "day"], majlis: ["مجلس واحد", "مجلسان", "مجلسين", "مجالس", "مجلسًا", "session"],
    week: ["أسبوع واحد", "أسبوعان", "أسبوعين", "أسابيع", "أسبوعًا", "week"], page: ["وجه واحد", "وجهان", "وجهين", "أوجه", "وجهًا", "page"],
    attempt: ["محاولة واحدة", "محاولتان", "محاولتين", "محاولات", "محاولة", "attempt"], passage: ["موضع واحد", "موضعان", "موضعين", "مواضع", "موضعًا", "passage"],
    unit: ["وحدة واحدة", "وحدتان", "وحدتين", "وحدات", "وحدة", "unit"], month: ["شهر واحد", "شهران", "شهرين", "أشهر", "شهرًا", "month"],
    min: ["دقيقة واحدة", "دقيقتان", "دقيقتين", "دقائق", "دقيقة", "minute"], juz: ["جزء واحد", "جزءان", "جزءين", "أجزاء", "جزءًا", "juz'", "ajza'"],
    quarter: ["ربع واحد", "ربعان", "ربعين", "أرباع", "ربعًا", "quarter"], question: ["سؤال واحد", "سؤالان", "سؤالين", "أسئلة", "سؤالًا", "question"] };
  var HZS = null, hzTipsOpen = false, hzPlanOpen = false, hzFlash = "", hzWatch = 0, HZM = null, HZK = "", hzCool = 0, hzMenuOpen = false, hzPauseOpen = false, hzNote = "";   // hzCool: days left before the mastery level may be lowered again (C6)   // HZM: the open station (C4), HZK: the kind of today (HZP.dayPlan)
  function hzEn() { return window.LANG === "en"; }
  var AR_DAY = ["يوم", "يومين", "أيام", "يومًا"];   // arCount forms of «day» in the genitive/accusative (after «منذ» and «كل»)
  // C17: «آخر مراجعة منذ يومين · كل يوم»: how long ago a review was and its gap, in agreeing Arabic (arCount) or English («2 days ago», «every day»)
  function hzAgeText(n) { return hzEn() ? "Last review " + (n === 0 ? "today" : n + (n === 1 ? " day" : " days") + " ago") : "آخر مراجعة " + (n === 0 ? "اليوم" : "منذ " + arCount(n, AR_DAY)); }
  function hzEveryText(n) { return hzEn() ? (n === 1 ? "every day" : "every " + n + " days") : "كل " + arCount(n, AR_DAY); }
  function hzCnt(n, u, obl) {
    var f = HZ_UN[u];
    if (hzEn()) return n + " " + (n === 1 ? f[5] : f[6] || f[5] + "s");
    return n === 1 ? f[0] : n === 2 ? f[obl ? 2 : 1] : n <= 10 ? ar(n) + " " + f[3] : ar(n) + " " + f[4];
  }
  // a number of pages (in quarters) written in words
  function hzPortion(x, acc) {   // acc: the object form («اجتزت وجهًا ونصف وجه»)
    var q = Math.round(x * 4), i = Math.floor(q / 4), f = q % 4;
    if (q <= 0) return hzEn() ? "nothing" : "لا شيء";
    if (!hzEn()) {
      var fa = ["", "ربع", "نصف", "ثلاثة أرباع"][f];
      if (!i) return fa + " وجه";
      var it = i === 1 ? (acc ? "وجهًا" : "وجه") : i === 2 ? (acc ? "وجهين" : "وجهان") : hzCnt(i, "page");
      return fa ? it + " و" + fa + (acc ? " وجه" : "") : it;   // acc: «وجهًا ونصف وجه» (owner's wording)
    }
    var fe = ["", "a quarter", "a half", "three quarters"][f];
    if (!i) return f === 3 ? "three quarters of a page" : f === 2 ? "half a page" : "a quarter page";
    if (i === 1) return f ? "a page and " + fe : "one page";
    return (i === 2 ? "two" : String(i)) + (f ? " and " + fe : "") + " pages";
  }
  function hzWeeks(x) {   // "about N weeks", to the nearest half
    var wk = Math.max(0.5, Math.round(x * 2) / 2), i = Math.floor(wk), h = wk > i;
    if (hzEn()) return wk + (wk === 1 ? " week" : " weeks");
    if (!h) return hzCnt(i, "week", true);
    if (!i) return "نصف أسبوع";
    if (i === 1) return "أسبوع ونصف";
    if (i === 2) return "أسبوعين ونصف";
    return ar(i) + (i <= 10 ? " أسابيع ونصف" : " أسبوعًا ونصف");
  }
  function hzDateOf(n) { var u = new Date(n * 864e5); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()); }
  function hzFmt(ds) {   // a day (number or "YYYY-MM-DD") as the Hijri date with the Gregorian one beside it
    if (!ds) return "—";
    var n = typeof ds === "number" ? ds : HZP.toDay(ds), d = hzDateOf(n), h = "", g;
    try { h = hijri(d).text; } catch (e) {}
    try { g = new Intl.DateTimeFormat(hzEn() ? "en" : "ar-u-nu-arab", { day: "numeric", month: "short", year: "numeric" }).format(d); } catch (e) { g = d.toDateString(); }
    return "<bdi>" + esc(h ? h + " (" + g + ")" : g) + "</bdi>";
  }
  function hzWd(n) { var w = HZP.dow(n); return hzEn() ? HZ_WDE[w] : HZ_WD[w]; }
  function hzSn(s) { var n = Q.s[s - 1][0]; return hzEn() ? T(n) : n; }
  function hzTodayN() { return dayNum(new Date()); }
  // C22 (Q3): nothing in the ledger and nothing known (and no declared old memorisation yet) = a beginner: the default portion is 1/4 page
  function hzLedgerEmpty() { return !Object.keys(hzSchedData()).length && !Object.keys(hzKnown()).length; }
  function hzDef() { var be = hzLedgerEmpty(); return { step: "hello", mode: "juz", juz: 30, s: 78, f: [78, 1], t: [114, 6], days: [6, 0, 1, 2, 3], by: "ward", ward: be ? 0.25 : 0.5, weeks: 8, len: 56, unit: "w", min: 20, cust: false, rev: 0.25, rem: "fajr", pass: 85, known: null, ad: "no", adj: [], goal: "new", dj: [], bgDef: be ? 1 : 0 }; }
  function hzPrev(n) { var s = n[0], a = n[1] - 1; if (a < 1) { s--; a = Q.s[s - 1][3]; } return s + ":" + a; }
  function hzAmount(z) {
    if (z.goal === "keep" && z.dj && z.dj.length) {   // C22: the scope of a placement-only plan = from the first declared juz' to the last one
      var lo = Math.min.apply(null, z.dj), hi = Math.max.apply(null, z.dj);
      return { from: hzAmount({ mode: "juz", juz: lo }).from, to: hzAmount({ mode: "juz", juz: hi }).to };
    }
    if (z.mode === "juz") { var j = JUZ[z.juz - 1], nx = JUZ[z.juz]; return { from: j[0] + ":" + j[1], to: z.juz === 30 ? "114:6" : hzPrev(nx) }; }
    if (z.mode === "surah") return { from: z.s + ":1", to: z.s + ":" + Q.s[z.s - 1][3] };
    return { from: z.f[0] + ":" + z.f[1], to: z.t[0] + ":" + z.t[1] };
  }
  // the ayat already memorised: the tested ones (q.hifzAyat ok = 1) and whole surahs marked memorised or under review
  function hzKnown() {
    var k = {}, HA = load("hifzAyat", {}), L = hifzLogData(), R = load("hzRev", null) || L, s, a;
    Object.keys(HA).forEach(function (x) { if (HA[x] && HA[x].ok) k[x] = 1; });
    for (s = 1; s <= 114; s++) if (L[s] || (R[s] && !R[s].nf)) for (a = 1; a <= Q.s[s - 1][3]; a++) k[s + ":" + a] = 1;
    var P = load("hzProg", null); hzDjKnown(k, P && P.dj);   // C22: juz' declared in «أثبّت» / «الاثنان» have no ledger yet, but they are not new
    var OUT = load("hzOut", {}); if (Object.keys(OUT).length) Object.keys(k).forEach(function (x) { if (hzSentBack(x, HA[x], OUT)) delete k[x]; });   // 5.58: «أعود إلى حفظه»
    return k;
  }
  window.hzKnown = hzKnown;   // QA
  function hzDjKnown(k, dj) {
    if (!dj || !dj.length) return k;
    hzUnits().forEach(function (u) { if (dj.indexOf(u.juz) >= 0) hzUAyat(u).forEach(function (x) { k[x] = 1; }); });
    return k;
  }
  function hzZKnown(z) { return hzDjKnown(hzKnown(), z.dj); }   // the setup's known ayat: the ledger plus the juz' declared in this setup
  function hzCalc(z) {
    var r = hzAmount(z);
    if (!z.known) z.known = hzZKnown(z);
    var days = z.by === "weeks", ward = z.by === "time" ? HZP.timePlan(z.min, null).ward : z.ward;   // C12: the plan length is kept in days (z.len); the daily time gives the portion
    return HZP.calc(r, window.ED_KFGQPC.p, days ? "days" : "ward", days ? z.len : ward, z.days, { known: z.known, start: hzTodayN() });
  }
  function hzLen(z) {   // the plan length in its unit: «٨ أسابيع», «٤٥ يومًا», «شهران ونصف»
    var d = z.len, en = hzEn(), w, m, fl;
    if (z.unit === "d") return hzCnt(d, "day");
    if (z.unit === "w") return hzCnt(Math.round(d / 7), "week");
    m = Math.round(d / 15) / 2; fl = Math.floor(m);
    if (en) return m + (m === 1 ? " month" : " months");
    if (m === fl) return hzCnt(fl, "month");
    return fl === 0 ? "نصف شهر" : fl === 1 ? "شهر ونصف" : fl === 2 ? "شهران ونصف" : fl <= 10 ? ar(fl) + " أشهر ونصف" : ar(fl) + " شهرًا ونصفًا";
  }
  function hzLenStep(z, dir) {   // days: a week at a time (7-365), weeks: one (1-104), months: half a month (15 days, up to 24 months)
    if (z.unit === "d") z.len = Math.max(7, Math.min(365, z.len + 7 * dir));
    else if (z.unit === "w") z.len = Math.max(1, Math.min(104, Math.round(z.len / 7) + dir)) * 7;
    else z.len = Math.max(15, Math.min(720, Math.round(z.len / 15) * 15 + 15 * dir));
  }
  function hzMins(z) {   // the rough length of one majlis in minutes (engine: new quarters x 8 min + review pages x 5 min, until it is calibrated)
    var c = hzCalc(z), tp = z.by === "time" ? HZP.timePlan(z.min, null) : null;
    var nn = z.goal === "keep";   // C22b: nn takes the review as a fraction of a juz and adds the pages of today's two placement units (the home does the same)
    return HZP.estMinutes({ nn: nn ? 1 : 0, ward: c.ward || 0.25, min: tp ? z.min : null, rev: tp ? tp.rev : nn ? z.rev : z.rev * 20, stp: 0, halfLeft: 0, fast: 0, nMaj: 0, cal: null }, 0)   // C29: no per-session placement pages;
  }
  function hzPagesAbout(x) {   // «نحو وجهين ونصف»: the review pages of a daily time
    var t = hzPortion(x); return hzEn() ? "about " + t : "نحو " + t.replace(/^وجهان/, "وجهين");
  }
  function hzLabel(from, to) {   // the amount in words: «جزء عمّ», «سورة النبأ», «من سورة النبأ إلى الناس»
    var f = from.split(":"), t = to.split(":"), en = hzEn(), i, r;
    f = [+f[0], +f[1]]; t = [+t[0], +t[1]];
    for (i = 1; i <= 30; i++) { r = hzAmount({ mode: "juz", juz: i }); if (r.from === from && r.to === to) return i === 30 ? (en ? "Juz' 'Amma" : "جزء عمّ") : en ? "Juz " + i : "الجزء " + ar(i); }
    if (f[1] === 1 && t[1] === Q.s[t[0] - 1][3]) return f[0] === t[0] ? (en ? "Surah " : "سورة ") + hzSn(f[0]) : en ? "Surah " + hzSn(f[0]) + " to " + hzSn(t[0]) : "من سورة " + hzSn(f[0]) + " إلى " + hzSn(t[0]);
    return en ? "Surah " + hzSn(f[0]) + " ayah " + f[1] + " to Surah " + hzSn(t[0]) + " ayah " + t[1] : "من سورة " + hzSn(f[0]) + " الآية " + ar(f[1]) + " إلى سورة " + hzSn(t[0]) + " الآية " + ar(t[1]);
  }
  // the majlis scene (a faceless sheikh, students, the rahl): drawn once, used by <use>; colours come from the theme variables (style.css #32)
  function hzSprite() {
    if (document.getElementById("hzSprite")) return;
    document.body.insertAdjacentHTML("beforeend", '<svg id="hzSprite" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>' +
      '<symbol id="hz-stu" viewBox="0 0 40 46"><ellipse cx="20" cy="43" rx="17" ry="3.5"/><path d="M5 43C5 29 11 22 20 22s15 7 15 21z"/><circle cx="20" cy="13" r="7.5"/><path d="M12.6 12a7.4 6.4 0 0 1 14.8 0z" fill="var(--hz-turban)"/></symbol>' +
      '<symbol id="hz-scn" viewBox="0 0 360 176"><path d="M128 120V56Q128 16 180 10Q232 16 232 56v64" fill="none" stroke="var(--line)" stroke-width="2"/><path d="M180 0v9" stroke="var(--gold)" stroke-width="1.2"/><path d="M174 9h12l-2.5 7h-7z" fill="var(--gold)"/>' +
      '<ellipse cx="180" cy="140" rx="174" ry="30" fill="var(--soft)"/><ellipse cx="180" cy="140" rx="160" ry="24" fill="none" stroke="var(--card)" stroke-width="1.4" stroke-dasharray="2 6" opacity=".8"/>' +
      '<ellipse cx="180" cy="118" rx="46" ry="11" fill="var(--soft)" stroke="var(--muted)" stroke-width="1"/><path d="M150 118c0-31 11-48 30-48s30 17 30 48z" fill="var(--soft)" stroke="var(--muted)" stroke-width="1"/>' +
      '<path d="M150 118c0-29 9-45 22-48l-4 48zM210 118c0-29-9-45-22-48l4 48z" fill="var(--accent)"/><path d="M172 70h16l-8 16z" fill="var(--hz-turban)" opacity=".9"/><ellipse cx="180" cy="57" rx="11" ry="12.5" fill="var(--hz-face)"/>' +
      '<path d="M170.5 46c0-11 4.5-16 9.5-16s9.5 5 9.5 16z" fill="var(--hz-cap)"/><circle cx="180" cy="30.5" r="1.8" fill="var(--hz-cap)"/><path d="M164.5 52C164 42 171 37.5 180 37.5s16 4.5 15.5 14.5c-5.5 5.5-25.5 5.5-31 0z" fill="var(--hz-turban-sh)"/>' +
      '<path d="M165 50c1-6 7-10 15-10.4 6-.2 11 1.4 14 4.9-8-1.3-16 .1-22.5 4.1-2.5 1.6-4.9 3-6.5 1.4z" fill="var(--hz-turban)"/><path d="M195.2 49.8c-5.2-3.8-13.2-4-20.2-1.6-4 1.4-6.8 3.4-8.4 4.8 5.4 2 21.4 2 28.6-3.2z" fill="var(--hz-turban)"/>' +
      '<path d="M164.8 51c6.2 4 24.2 4 30.4-.5.4 3.1-2.2 5.7-15.2 6.5-13-.8-15.5-3-15.2-6z" fill="var(--hz-turban)"/>' +
      '<path d="M166.6 53c1.6-1.4 4.4-3.4 8.4-4.8M171.5 48.6c-2.2 1.4-4.6 2.6-6.1 1.8M165.5 53.6c6 3 23 3 29.4-1.6" fill="none" stroke="var(--hz-turban-sh)" stroke-width=".9" stroke-linecap="round"/>' +
      '<path d="M173 42.2c4.4-1.8 10-2 15-.6" fill="none" stroke="var(--card)" stroke-width="1" stroke-linecap="round" opacity=".9"/><path d="M166 136l28-26M194 136l-28-26" stroke="var(--gold)" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M158 109l22 5 22-5v-8l-22 5-22-5z" fill="var(--card)" stroke="var(--accent)" stroke-width="1.4" stroke-linejoin="round"/><path d="M180 106v8" stroke="var(--accent)" stroke-width="1"/>' +
      '<circle cx="160" cy="104" r="3.4" fill="var(--hz-face)"/><circle cx="200" cy="104" r="3.4" fill="var(--hz-face)"/>' +
      '<g fill="var(--muted)" opacity=".88"><use href="#hz-stu" x="26" y="104" width="30" height="35"/><use href="#hz-stu" x="78" y="116" width="36" height="41"/><use href="#hz-stu" x="246" y="116" width="36" height="41"/><use href="#hz-stu" x="304" y="104" width="30" height="35"/></g>' +
      '<ellipse cx="180" cy="172" rx="26" ry="3.5" fill="var(--gold)" opacity=".35"/><use href="#hz-stu" x="159" y="128" width="42" height="48" fill="var(--gold)"/></symbol></defs></svg>');
  }
  var HZ_IC = { lock: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5.2a2.5 2.5 0 015 0V7"/></svg>',
    dot: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="8" cy="8" r="3.4"/></svg>',
    ok: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>' };
  var HZ_TY = (function () { var o = function (d) { return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; };   // C19c: one icon per station type
    return { gate: o('<rect x="3.5" y="2" width="9" height="12" rx="1.2"/><path d="M10 8.2h.01" stroke-width="2.2"/>'),   // a door
      tq: o('<path d="M4.6 7a3.4 3.4 0 016.8 0c0 2.3-2.1 2.7-2.1 4.4a1.9 1.9 0 01-3.3 1.2"/><path d="M7.2 7.2a1 1 0 012 0"/>'),   // an ear: listen
      rec: o('<rect x="6" y="1.8" width="4" height="7.2" rx="2"/><path d="M3.6 7.6a4.4 4.4 0 008.8 0M8 12v2.2"/>'),   // a microphone
      rev: o('<path d="M2.8 7.2V6.4A2.4 2.4 0 015.2 4h7M10.2 1.8L12.4 4l-2.2 2.2M13.2 8.8v.8A2.4 2.4 0 0110.8 12h-7M5.8 14.2L3.6 12l2.2-2.2"/>'),   // repeat arrows
      mut: o('<rect x="2.4" y="3" width="4.6" height="10" rx="1.2"/><rect x="9" y="3" width="4.6" height="10" rx="1.2"/>') };   // two similar columns
  })();

  function hzGo(h) { if (location.hash === h) route(); else location.replace(h); }   // replace: Back leaves talqin instead of bouncing between the two sides
  function hzChip(a, v, txt, on, cls) { return '<button type="button" class="hz-chip' + (cls ? " " + cls : "") + '" data-a="' + a + '" data-v="' + v + '" aria-pressed="' + (on ? "true" : "false") + '">' + txt + "</button>"; }
  function hzOpts(n0, n1, sel, f) { var o = ""; for (var i = n0; i <= n1; i++) o += '<option value="' + i + '"' + (i === sel ? " selected" : "") + ">" + f(i) + "</option>"; return o; }
  var hzMnuBound = false;
  function hzMnuClose() { hzMenuOpen = hzPauseOpen = false; hzHome(load("hzProg", null)); var mb = document.querySelector(".hz-mb"); if (mb) mb.focus(); }   // C19c: the ⋯ popover closes on an outside tap and on Escape; focus returns to the trigger
  function hzMnuBind() {
    if (hzMnuBound) return; hzMnuBound = true;
    document.addEventListener("click", function (e) { if (hzMenuOpen && !(e.target.closest && e.target.closest(".hz-mnu, .hz-mb"))) { if (document.querySelector(".hz-mnu")) hzMnuClose(); else hzMenuOpen = hzPauseOpen = false; } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && hzMenuOpen && document.querySelector(".hz-mnu")) { e.preventDefault(); hzMnuClose(); } });
  }
  function hzMount(html) {
    hzMnuBind();
    hzSprite();
    view.innerHTML = '<div class="hz">' + html + "</div>";
    var root = view.querySelector(".hz");
    root.onclick = function (e) { var b = e.target.closest("[data-a]"); if (b && !b.disabled && !b.classList.contains("ht-w")) hzAct(b.dataset.a, b.dataset.v, b); };   // .ht-w (a word of the station's text) has its own data-a
    root.onchange = function (e) { if (e.target.dataset.c) hzChg(e.target.dataset.c, +e.target.value); };
  }
  function hzVoice() {   // what stops the plan from starting: "mic" (no microphone bridge), "model" (recitation model not downloaded) or null
    if (!window.ReciteBridge) return "mic";
    if (window.EdBridge && !(modelOk() && window.NvBridge && NvBridge.ready && NvBridge.ready())) return "model";
    return null;
  }
  function hzOnHash() { return location.hash === "#/talqin/p"; }

  function showHzProg() {
    hzPendFlush();
    titleEl.textContent = "المجلس";
    btnBack.hidden = false;
    if (htv.on) { htv.on = false; Mic.stop(); }
    mtvOff();
    if (!window.HZP) {
      view.innerHTML = '<div class="hz"><p class="hint">جارٍ التحميل…</p></div>';
      need("hzp", "hzprog.js", function () {
        if (!hzOnHash()) return;
        if (window.HZP) showHzProg(); else { view.innerHTML = '<div class="hz"><p class="hint">تعذّر تحميل البرنامج، تحقّق من الاتصال وحاول مرة أخرى.</p></div>'; }
      });
      return;
    }
    var p = load("hzProg", null);
    if (hzPgRet && p && (p.st === "on" || p.st === "pause")) { var pq = hzPgRet; hzPgRet = null; HZS = null; return hzPgBack(pq); }   // C12b: a piece done on the page: its station opens again with the result
    hzPgRet = null; HZM = null; hzCool = 0;
    if (p && (p.st === "on" || p.st === "pause")) {
      HZS = null; hzHome(hzOpenDay(p));
      if (hzPgAuto) { var fk = (p.day && p.day.mp && p.day.mp.k) || ""; if (fk && p.st === "on") hzStn(fk); hzPgAuto = false; }   // the home card «أكمل المقطع»: the station reopens its piece on the page
      return;
    }
    if (p && p.st === "end" && p.endReason === "complete" && !HZS) return hzDoneScreen(p);   // C7: a finished plan shows its completion screen, not the setup
    if (!HZS) HZS = hzDef();
    hzSetup();
  }

  // ----- setup: the greeting, five questions, the summary -----
  var HZ_Q = [null, ["كم تريد أن تحفظ؟", "جزء أو سورة أو مدى"], ["كم يومًا في الأسبوع يلزمك للحفظ؟", "اختر يومًا واحدًا على الأقل"], ["ما مقدار حفظك اليومي؟", "أو حدّد المدة أو الوقت المخصّص وسأحسب لك الورد."],
    ["كم ستراجع في كل مجلس؟", "ستُراجع ما حان موعد مراجعته فقط، والباقي وفق جدوله الزمني."], ["متى أذكّرك؟ وما نسبة الإتقان؟", "التذكير ونسبة الإتقان"]];
  // C22 (Q2): the goal question comes first; «أثبّت» and «الاثنان» then ask which juz' were memorised before
  var HZ_QX = { goal: ["ما الذي تريده من المجلس؟", "اختر ما يناسبك، ويمكنك تغييره لاحقًا."], juz: ["ما الأجزاء التي حفظتَها من قبل؟", "اختر كل جزء حفظتَه سابقًا، وسنقيس محفوظك فيها باختبار تشخيص قصير."] };
  var HZ_GOALS = [["new", "أحفظ جديدًا", "I want to memorise something new"], ["keep", "أثبّت حفظًا قديمًا", "I want to consolidate what I memorised"], ["both", "الاثنان معًا", "Both together"]];
  function hzSeq(z) {   // the question steps of the goal in order (the greeting comes before, the summary after)
    var g = z.goal || "new", q = ["goal"];
    if (g !== "new") q.push("juz");
    if (g !== "keep") q.push("q1");
    q.push("q2");
    if (g === "new") { q.push("q3"); if (z.by !== "time") q.push("q4"); } else q.push("q4");   // C12: with the daily time the review question is skipped; «أثبّت» has no ward question
    q.push("q5");
    return q;
  }
  function hzStepTo(z, st, dir) {   // the step before (-1) or after (+1) st: hello2 before the first question, sum after the last
    var q = hzSeq(z), i = st === "sum" ? q.length : q.indexOf(st), j = i + dir;
    return j < 0 ? "hello2" : j >= q.length ? "sum" : q[j];
  }
  function hzSetGoal(z, g) {   // the answer of the goal question: «أثبّت» and «الاثنان» take the 1/4-page ward by the plan itself
    z.goal = g; z.gs = 1; z.known = null;   // gs: the student answered (the goal screen highlights an answer only then)
    if (g !== "new") { z.by = "ward"; z.ward = 0.25; z.bgDef = 0; }
    else z.dj = [];
  }
  function hzSetup() {
    var z = HZS, st = z.step, n = +st.slice(1) || 0, card, body;
    if (st === "hello") { card = "<b>السلام عليكم ورحمة الله وبركاته، كيف حالك؟</b>"; body = '<button type="button" class="hz-btn block" data-a="go" data-v="hello2">بخير، والحمد لله</button>'; }
    else if (st === "hello2") { card = "<b>بارك الله فيك، سأطرح عليك بضعة أسئلة لنضع خطة حفظك.</b>"; body = '<button type="button" class="hz-btn block" data-a="go" data-v="goal">ابدأ</button>'; }
    else if (st === "sum") { card = "<b>ملخص خطتك</b>"; body = hzSum(); }
    else if (st === "edit") { card = "<b>تعديل الخطة</b><small>تُطبَّق التعديلات من المجلس القادم.</small>"; body = hzEditBody(); }
    else if (st === "amt") { card = "<b>تعديل المقدار</b><small>اختر آخر آية في المقدار الجديد: بعد الحالية للتوسعة، أو قبلها للتضييق.</small>"; body = hzAmtBody(); }
    else {
      var seq = hzSeq(z), at = Math.max(0, seq.indexOf(st)) + 1, qt = HZ_QX[st] || HZ_Q[n], dots = ""; for (var i = 1; i <= seq.length; i++) dots += '<i class="hz-dot' + (i === at ? " on" : i < at ? " pass" : "") + '"></i>';
      card = "<b>" + qt[0] + "</b><small>" + qt[1] + '</small><div class="hz-qmeta"><span class="hz-dots" aria-hidden="true">' + dots + "</span><span>السؤال " + ar(at) + " من " + ar(seq.length) + "</span></div>";
      body = st === "goal" ? hzGoalBody() : st === "juz" ? hzJuzBody() : hzQ(n);
    }
    hzMount('<div class="hz-split"><div class="hz-scene"><svg viewBox="0 -130 360 306" aria-hidden="true" focusable="false"><use href="#hz-scn" width="360" height="176"/></svg><div class="hz-qcard" role="status" tabindex="-1">' + card + '</div></div><div class="hz-panel">' + body + "</div></div>");
  }
  function hzNavBar(n, nextOk, st) {   // st: the step id (default "q" + n); back and next follow the sequence of the chosen goal (hzSeq)
    st = st || "q" + n;
    return '<div class="hz-nav"><button type="button" class="hz-btn ghost" data-a="go" data-v="' + hzStepTo(HZS, st, -1) + '">رجوع</button><button type="button" class="hz-btn" data-a="go" data-v="' + hzStepTo(HZS, st, 1) + '"' + (nextOk === false ? " disabled" : "") + ">التالي</button></div>";
  }
  function hzGoalBody() {   // three answers; a tap chooses and moves on
    var z = HZS, en = hzEn();
    return '<div class="hz-goals" role="group" aria-label="' + (en ? "What do you want from the session?" : "ما الذي تريده من المجلس؟") + '">' + HZ_GOALS.map(function (g) {
      return '<button type="button" class="hz-btn block hz-goal" data-a="goal" data-v="' + g[0] + '" aria-pressed="' + (!!z.gs && z.goal === g[0]) + '">' + (en ? g[2] : g[1]) + "</button>"; }).join("") + "</div>" +
      '<div class="hz-nav"><button type="button" class="hz-btn ghost" data-a="go" data-v="hello2">رجوع</button></div>';
  }
  // C22 (Q2): the 30 juz' as chips (Arabic-Indic numbers); the ticked ones enter the placement test, even when the ledger knows nothing about them
  function hzDjUnits(z) { return hzUnits().filter(function (u) { return (z.dj || []).indexOf(u.juz) >= 0; }); }
  function hzJuzBody() {
    var z = HZS, en = hzEn(), n = hzDjUnits(z).length, h = '<div class="hz-jgrid" role="group" aria-label="' + (en ? "Juz' memorised before" : "الأجزاء المحفوظة سابقًا") + '">', j;
    for (j = 1; j <= 30; j++) h += '<button type="button" class="hz-chip hz-jc" data-a="dj" data-v="' + j + '" aria-pressed="' + (z.dj.indexOf(j) >= 0) + '" aria-label="' + (en ? "Juz " + j : "الجزء " + ar(j)) + '">' + (en ? j : ar(j)) + "</button>";
    h += "</div>";
    h += '<div class="hz-info" aria-live="polite">' + (z.dj.length ? (en ? "Chosen: " + hzCnt(z.dj.length, "juz") : "اخترت " + hzCnt(z.dj.length, "juz", true)) + " · " + hzPlaceLine(z) : (en ? "Tick every juz' you memorised before." : "اختر جزءًا واحدًا على الأقل.")) + "</div>";
    return h + hzNavBar(0, z.dj.length > 0, "juz");
  }
  function hzDjLabel(dj) {   // «الأجزاء ١–٣ و٢٨» / "Juz' 1–3 and 28": runs of 3 or more are compressed
    var d = (dj || []).slice().sort(function (a, b) { return a - b; }), en = hzEn(), parts = [], i = 0, j, f = function (x) { return en ? String(x) : ar(x); };
    while (i < d.length) { j = i; while (j + 1 < d.length && d[j + 1] === d[j] + 1) j++; if (j - i >= 2) parts.push(f(d[i]) + "–" + f(d[j])); else for (var k = i; k <= j; k++) parts.push(f(d[k])); i = j + 1; }
    var tx = parts.length > 1 ? parts.slice(0, -1).join(en ? ", " : " و") + (en ? " and " : " و") + parts[parts.length - 1] : parts[0] || "";
    return en ? "Juz' " + tx : (d.length > 1 ? "الأجزاء " : "الجزء ") + tx;
  }
  function hzPlacePages(ids) {   // the distinct mushaf pages of these units (a unit = a quarter or a surah): the placement test's share of the session time
    var seen = {}, n = 0;
    ids.forEach(function (id) { var u = hzUnit(id); if (u) hzUPages(u).forEach(function (pg) { if (!seen[pg]) { seen[pg] = 1; n++; } }); });
    return n;
  }
  function hzNnPages(p) { return p.nn ? hzPlacePages(HZP.adoptToday(p)) : 0; }   // C29: adoptToday is always [] (the one-time diagnostic is the placement), so no placement pages enter the session time
  function hzPlaceLine(z) {   // «اختبار التشخيص (الأجزاء ١–٦): نحو ٣٠ سؤالًا في مجلس أو مجلسين»
    var n = Math.min(HZP.DIAG_MAX, HZP.DIAG_PER * (z.dj || []).length + 6), en = hzEn(), lb = " (" + hzDjLabel(z.dj) + ")";
    return en ? "Diagnostic test" + lb + ": about " + hzCnt(n, "question") + " in one or two sessions" : "اختبار التشخيص" + lb + ": نحو " + hzCnt(n, "question") + " في مجلس أو مجلسين";
  }
  function hzQ(n, ed) {   // ed (C6): the edit screen reuses the widgets 2-5 without the navigation bar
    var z = HZS, c, h = "";
    if (n === 1) {
      c = hzCalc(z);
      h += '<div class="hz-chips" role="group">' + [["juz", "جزء"], ["surah", "سورة"], ["range", "مدى"]].map(function (m) { return hzChip("mode", m[0], m[1], z.mode === m[0]); }).join("") + "</div>";
      var sOpt = function (v) { return hzOpts(1, 114, v, function (i) { return ar(i) + ". " + Q.s[i - 1][0]; }); };
      if (z.mode === "juz") h += '<select class="input" data-c="jz" aria-label="الجزء">' + hzOpts(1, 30, z.juz, function (i) { return "الجزء " + ar(i); }) + '</select><p class="hz-mute">المقترح: جزء عمّ</p>';
      else if (z.mode === "surah") h += '<select class="input" data-c="su" aria-label="السورة">' + sOpt(z.s) + "</select>";
      else {
        var ay = function (s, v) { return hzOpts(1, Q.s[s - 1][3], v, function (i) { return "الآية " + ar(i); }); };
        h += '<span class="hz-lbl">من</span><div class="hz-pair"><select class="input" data-c="f0" aria-label="من السورة">' + sOpt(z.f[0]) + '</select><select class="input" data-c="f1" aria-label="من الآية">' + ay(z.f[0], z.f[1]) + "</select></div>" +
          '<span class="hz-lbl">إلى</span><div class="hz-pair"><select class="input" data-c="t0" aria-label="إلى السورة">' + sOpt(z.t[0]) + '</select><select class="input" data-c="t1" aria-label="إلى الآية">' + ay(z.t[0], z.t[1]) + "</select></div>";
      }
      h += '<div class="hz-info">' + (hzEn() ? "Size: about " + hzPortion(c.totalPages || 0) : "الحجم: نحو " + hzPortion(c.totalPages || 0));
      if (c.memoPages > 0.125) h += "<br>" + (hzEn() ? "You have already memorised " + hzPortion(c.memoPages) + " of it; you will start after that." : "حفظتَ منه " + hzPortion(c.memoPages) + "، وستبدأ مما بعده.");
      h += "<br><b>" + (c.pages > 0 ? (hzEn() ? "Left to memorise: " + hzPortion(c.pages) : "المتبقي للحفظ: " + hzPortion(c.pages)) : "كل هذا المقدار محفوظ عندك، اختر مقدارًا آخر.") + "</b></div>";
      return h + '<div class="hz-nav"><button type="button" class="hz-btn ghost" data-a="go" data-v="' + hzStepTo(z, "q1", -1) + '">رجوع</button><button type="button" class="hz-btn" data-a="go" data-v="' + hzStepTo(z, "q1", 1) + '"' + (c.pages > 0 ? "" : " disabled") + '>التالي</button></div>' +
        '<button type="button" class="hz-btn ghost block hz-sugg" data-a="sugg">ابدأ بالمقترح</button>';
    }
    if (n === 2) {
      h += '<div class="hz-days" role="group">' + HZ_ORDER.map(function (d) { return hzChip("day", d, HZ_WD[d], z.days.indexOf(d) >= 0, "day"); }).join("") + "</div>" +
        '<div class="hz-info">' + (hzEn() ? z.days.length + (z.days.length === 1 ? " day" : " days") + " a week" : hzCnt(z.days.length, "day") + " في الأسبوع") + "</div>";
      if (hzFlash === "oneDay") h += '<div class="hz-note warn" role="alert">يوم واحد على الأقل.</div>';
      return h + (ed ? "" : hzNavBar(2));
    }
    if (n === 3) {
      c = ed ? hzEditCalc(z) : hzCalc(z);
      var tm = z.by === "time" && !ed;
      h += '<div class="hz-opt' + (ed ? "" : " three") + '" role="group">' + [["ward", "الورد اليومي"], ["weeks", "مدة الخطة"]].concat(ed ? [] : [["time", "الوقت المخصّص"]]).map(function (m) {
        return '<button type="button" data-a="by" data-v="' + m[0] + '" aria-pressed="' + (z.by === m[0]) + '">' + m[1] + "</button>"; }).join("") + "</div>";
      if (z.by === "ward") {
        h += '<div class="hz-chips" role="group">' + [0.25, 0.5, 1, 1.5, 2].map(function (w) { return hzChip("ward", w, hzPortion(w), z.ward === w); }).join("") + "</div>" +
          (ed ? hzEdEnd(c) : '<div class="hz-info" aria-live="polite">') + (ed ? "" : (hzEn() ? hzCnt(c.majalis, "majlis") + ", about " + hzWeeks(c.weeks) + " · expected completion " + hzFmt(c.end) : hzCnt(c.majalis, "majlis") + "، نحو " + hzWeeks(c.weeks) + "، الختم المتوقع " + hzFmt(c.end)) + "</div>");
      } else if (tm) {
        var tp = HZP.timePlan(z.min, null), pre = [10, 15, 20, 30, 45, 60];
        h += '<span class="hz-lbl">الدقائق في اليوم</span><div class="hz-chips" role="group">' + pre.map(function (m) { return hzChip("min", m, ar(m) + (m === 20 ? " <small>مقترح</small>" : ""), !z.cust && z.min === m); }).join("") + hzChip("mincust", 1, "مخصّص", z.cust) + "</div>";
        if (z.cust) h += '<div class="hz-stepper"><button type="button" class="hz-btn ghost" data-a="cm" data-v="-1" aria-label="أنقص" ' + (z.min <= 15 ? "disabled" : "") + '>−</button><output aria-live="polite">' + hzCnt(z.min, "min") + '</output><button type="button" class="hz-btn ghost" data-a="cm" data-v="1" aria-label="زِد" ' + (z.min >= 180 ? "disabled" : "") + ">+</button></div>";
        h += '<div class="hz-info" aria-live="polite">' + (tp.alt ? "أقل من ٢٠ دقيقة: تتبدّل الأيام، يوم جديد (ربع وجه) ثم يوم مراجعة بالوقت كله." :
          (hzEn() ? "Portion: " + hzPortion(tp.ward) + "; review: " + hzPagesAbout(tp.rev) + "." : "الورد: " + hzPortion(tp.ward) + "، والمراجعة: " + hzPagesAbout(tp.rev) + ".")) + '<span class="hz-mute">' + (hzEn() ? "The session takes about " + hzCnt(z.min, "min") : "المجلس نحو " + hzCnt(z.min, "min")) + "</span></div>" +
          '<p class="hz-mute">بهذا الخيار يُتخطّى السؤال ٤ (مقدار المراجعة)، فوقتك هو الذي يحدّده.</p>';
        if (c.out) h += '<div class="hz-note warn" role="alert">' + (c.out === "high" ? "الورد الناتج أكثر من وجهين، وهو فوق الحدّ الأعلى. غيّر المدة." : "الورد الناتج أقل من ربع وجه، وهو دون الحدّ الأدنى. غيّر المدة.") + "</div>";
      } else {
        h += '<div class="hz-chips" role="group">' + [["d", "أيام"], ["w", "أسابيع"], ["m", "أشهر"]].map(function (u) { return hzChip("unit", u[0], u[1], z.unit === u[0]); }).join("") + "</div>" +
          '<div class="hz-stepper"><button type="button" class="hz-btn ghost" data-a="wk" data-v="-1" aria-label="أنقص" ' + (z.len <= (z.unit === "d" ? 7 : z.unit === "w" ? 7 : 15) ? "disabled" : "") + '>−</button><output aria-live="polite">' + hzLen(z) + '</output><button type="button" class="hz-btn ghost" data-a="wk" data-v="1" aria-label="زِد" ' + (z.len >= (z.unit === "d" ? 365 : z.unit === "w" ? 728 : 720) ? "disabled" : "") + ">+</button></div>";
        if (c.out) h += '<div class="hz-note warn" role="alert">' + (c.out === "high" ? "الورد الناتج أكثر من وجهين، وهو فوق الحدّ الأعلى. غيّر المدة." : "الورد الناتج أقل من ربع وجه، وهو دون الحدّ الأدنى. غيّر المدة.") + "</div>";
        else if (ed) h += hzEdEnd(c);
        else h += '<div class="hz-info" aria-live="polite">' + (hzEn() ? "Resulting portion: " + hzPortion(c.ward) + " per session · " + hzCnt(c.majalis, "majlis") + " · expected completion " + hzFmt(c.end) : "الورد الناتج: " + hzPortion(c.ward) + " في المجلس، " + hzCnt(c.majalis, "majlis") + "، الختم المتوقع " + hzFmt(c.end)) + "</div>";
      }
      if (ed && c.out === "lock") h += '<div class="hz-note warn hz-sheikh" role="alert">' + (hzEn() ? "Your new portion stays at a quarter page until the diagnostic test ends." : "ورد الحفظ الجديد ربع وجه حتى ينتهي اختبار التشخيص.") + "</div>";   // C22
      return h + (ed ? "" : hzNavBar(3, !c.out));
    }
    if (n === 4) {
      h += '<div class="hz-chips" role="group">' + [["ربع جزء", 0.25], ["نصف جزء", 0.5], ["جزء كامل", 1]].map(function (x) { return hzChip("rev", x[1], x[0], z.rev === x[1]); }).join("") + '</div><div class="hz-info">ستُراجع ما حان موعد مراجعته فقط، والباقي في موعده.</div>';
      return h + (ed ? "" : hzNavBar(4));
    }
    if (ed) return '<div class="hz-chips" role="group">' + [["بعد الفجر بساعة", "fajr"], [ar("7:00"), "07"], ["بلا تذكير", "none"]].map(function (x) { return hzChip("rem", x[1], x[0], z.rem === x[1]); }).join("") + "</div>";
    h += '<span class="hz-lbl">التذكير</span><div class="hz-chips" role="group">' + [["بعد الفجر بساعة", "fajr"], [ar("7:00"), "07"], ["بلا تذكير", "none"]].map(function (x) { return hzChip("rem", x[1], x[0], z.rem === x[1]); }).join("") + "</div>" +
      '<span class="hz-lbl">نسبة الإتقان</span><div class="hz-chips" role="group">' + [80, 85, 90, 95].map(function (v) { return hzChip("pass", v, hzPct(v), z.pass === v); }).join("") + "</div>" +
      '<div class="hz-info">' + "لن تنتقل إلى الورد التالي حتى تُسمّع هذا الورد بإتقان " + ar(z.pass) + "٪ أو أكثر." + "</div>";
    if (z.pass > 90) h += '<div class="hz-note warn" role="alert">التصحيح آلي وقد يخطئ، فلا ننصح بأكثر من ' + ar(90) + '.</div>';
    return h + hzNavBar(5);
  }
  // ----- C6: editing the plan (the setup widgets 2-5 again; the edit is stored as p.pend and applied from the next majlis by the engine) -----
  function hzEditOpen(p) {
    var c = p.pend ? p.pend.c : {}, wk = c.lenVal || (c.weeksVal ? c.weeksVal * 7 : 0) || (c.ward ? 0 : p.len || (p.weeks ? p.weeks * 7 : 0)), ln = wk || 56;
    HZS = { step: "edit", days: (c.days || p.days).slice(), by: wk ? "weeks" : "ward", ward: c.ward || p.ward, len: ln, unit: ln % 7 ? "d" : "w", rev: c.rev != null ? c.rev : p.rev,
      rem: c.rem !== undefined ? c.rem || "none" : p.rem || "none", known: hzKnown() };
    hzFlash = ""; hzSetup(); window.scrollTo(0, 0);
  }
  function hzEditCalc(z) {   // {out: "low" | "high" | null, end, ward, prog (with p.pend set)}
    var pr = load("hzProg", null), ch = { days: z.days.slice(), rem: z.rem }, r;
    if (!pr.min) ch.rev = z.rev;   // a daily-time plan keeps its review (pages, set by the time); the edit screen has no time option yet
    if (pr.nn) { /* no ward to edit */ } else if (z.by === "weeks") ch.len = z.len; else ch.ward = z.ward;
    r = HZP.edit(pr, hzTodayN(), ch, window.ED_KFGQPC.p, z.known || (z.known = hzKnown()));
    return r.err ? { out: r.err } : { out: null, end: r.end, ward: r.prog.pend.c.ward, prog: r.prog };
  }
  function hzEdEnd(c) {
    return '<div class="hz-info" aria-live="polite">' + (hzEn() ? "Expected completion after the edit: " : "الختم المتوقع بعد التعديل: ") + hzFmt(c.end) + "</div>";
  }
  function hzFastRow() {   // C12: «ضاعِف المراجعة» only while the review backlog is 6 or more (the engine also wants one majlis held)
    var pr = load("hzProg", null), debt = pr && pr.day ? pr.day.debt || 0 : 0;
    if (!pr || debt < 6 || (!pr.fast && HZP.setFast(pr, true, debt).err)) return "";
    return '<div class="hz-fast"><button type="button" class="hz-chip" data-a="fast" data-v="' + (pr.fast ? 0 : 1) + '" aria-pressed="' + !!pr.fast + '">أسرع: ضاعِف المراجعة حتى يُسدَّد</button>' +
      '<p class="hz-mute">تتوقف المضاعفة تلقائيًا عندما يصير الدين أقل من ٦.</p></div>';
  }
  function hzEditBody() {
    var z = HZS, c = hzEditCalc(z);
    var nn = (load("hzProg", null) || {}).nn;   // C22: a placement-only plan has no ward to edit
    return '<span class="hz-lbl">الأيام</span>' + hzQ(2, true) + (nn ? "" : '<span class="hz-lbl">الورد</span>' + hzQ(3, true)) + '<span class="hz-lbl">المراجعة</span>' + hzQ(4, true) +
      '<span class="hz-lbl">التذكير</span>' + hzQ(5, true) + hzFastRow() +
      '<div class="hz-nav"><button type="button" class="hz-btn ghost" data-a="editx">رجوع</button><button type="button" class="hz-btn" data-a="editsave"' + (c.out ? " disabled" : "") + ">حفظ التعديل</button></div>";
  }
  function hzTips() {
    return '<div class="hz-tips" role="region" aria-label="نصائح لتسميع أدق"><b>نصائح لتسميع أدق</b><ul><li>اقرأ في مكان هادئ وابتعد عن الضوضاء.</li><li>اجعل الهاتف على مسافة ' + ar(30) + ' سم تقريبًا من فمك، ولا تغطِّ الميكروفون بيدك.</li>' +
      "<li>اقرأ بصوت واضح وسرعة معتدلة، ودون سكوت طويل في منتصف الآية.</li><li>إذا كان التصحيح خاطئًا في كلمة قرأتها صحيحة، فاضغط على «قرأت بشكل صحيح».</li></ul>" +
      '<div class="hz-row"><button type="button" class="hz-btn ghost sm" data-a="mic">جرّب الميكروفون</button><button type="button" class="hz-btn sm" data-a="tipsok">فهمت</button></div><p class="hz-heard" id="hzMicOut" role="status"></p></div>';
  }
  function hzPlanLineNN(label, days) {   // C22 «أثبّت»: no ward and no completion date, only the placement test with the review
    return label + ": " + (hzEn() ? "placement test and review, " + days + (days === 1 ? " day" : " days") + " a week, no new memorisation until it ends." : "اختبار محفوظك ومراجعته، " + hzCnt(days, "day") + " في الأسبوع، بلا حفظ جديد حتى ينتهي الاختبار.");
  }
  function hzPlanLine(label, ward, days, end) {   // «من سورة النبأ إلى الناس: نصف وجه في كل مجلس، 5 أيام في الأسبوع، الختم المتوقع …»
    return label + ": " + (hzEn() ? hzPortion(ward) + " per session, " + days + (days === 1 ? " day" : " days") + " a week, expected completion " + hzFmt(end) + "."
      : hzPortion(ward) + " في كل مجلس، " + hzCnt(days, "day") + " في الأسبوع، الختم المتوقع " + hzFmt(end) + ".");
  }
  // C12: the adoption card (design 4.3). The units of the ledger (q.hzSched) outside the plan's range are not the programme's business unless the student
  // adopts them: "no" (default), "all", or the chosen ajza' (z.adj). An adopted unit waits in p.adopt (st "wait") and is tested 2 a session inside the review.
  function hzOutUnits(z) {
    var r = hzAmount(z), S = hzSchedData(), pr = { from: r.from, to: r.to, adopt: [] }, out = [];
    hzUnits().forEach(function (u) { if (S[u.id] && (z.dj || []).indexOf(u.juz) < 0 && !HZP.inScope(pr, { u: u.id, a: u.s0 + ":" + u.a0, b: u.s1 + ":" + u.a1 })) out.push(u); });
    return out;
  }
  function hzAdoptIds(z) {
    var out = z.ad === "no" ? [] : hzOutUnits(z);
    if (z.ad === "pick") out = out.filter(function (u) { return z.adj.indexOf(u.juz) >= 0; });
    return (z.goal === "new" ? [] : hzDjUnits(z)).concat(out).map(function (u) { return u.id; });   // C22: the declared juz' wait for their test whether or not the ledger knows them
  }
  function hzAdoptCard(z) {
    var all = hzOutUnits(z), jz = [], en = hzEn(), n, wk, h;
    if (!all.length) return "";
    all.forEach(function (u) { if (jz.indexOf(u.juz) < 0) jz.push(u.juz); });
    z.adj = z.adj.filter(function (j) { return jz.indexOf(j) >= 0; });
    n = z.ad === "pick" ? all.filter(function (u) { return z.adj.indexOf(u.juz) >= 0; }).length : all.length;
    wk = Math.ceil(n / 2) / Math.max(1, z.days.length);
    h = '<div class="hz-adopt"><p class="hz-big">' + (en ? "You have earlier memorisation in the app: " : "لديك حفظ سابق في التطبيق: ") + hzCnt(jz.length, "juz") + ".</p>" +
      '<div class="hz-note hz-sheikh" role="status">' + (en ? "Shall we review it together in your sessions? We start with a short diagnostic test (one or two sessions) that measures your memorisation. I will not hold you to anything we have not tested."
        : "أتريد أن نراجعه معًا في مجالسك؟ نبدأ باختبار تشخيص قصير (مجلس أو مجلسان) يقيس حفظك. ولن أحاسبك على شيء لم نختبره.") + "</div>" +
      '<div class="hz-opt three" role="group">' + [["no", "لا الآن، أبدأ بداية جديدة"], ["pick", "اختر أجزاء"], ["all", "نعم، كله"]].map(function (m) {
        return '<button type="button" data-a="ad" data-v="' + m[0] + '" aria-pressed="' + (z.ad === m[0]) + '">' + m[1] + "</button>"; }).join("") + "</div>";
    if (z.ad === "pick") h += '<span class="hz-lbl">اختر ما تريد مراجعته من أجزائك المحفوظة.</span><div class="hz-chips" role="group">' + jz.map(function (j) {
      return hzChip("adj", j, en ? "Juz' " + j : "الجزء " + ar(j), z.adj.indexOf(j) >= 0); }).join("") + "</div>";
    return h + "</div>";
  }
  function hzSum() {
    var z = HZS, c = hzCalc(z), r = hzAmount(z), v = hzVoice(), t0 = hzTodayN(), si = t0, h;
    while (z.days.indexOf(HZP.dow(si)) < 0) si++;
    h = '<p class="hz-big">' + (z.goal === "keep" ? hzPlanLineNN(hzDjLabel(z.dj), z.days.length) : hzPlanLine(hzLabel(r.from, r.to), c.ward, z.days.length, c.end)) + '</p>' +
      (z.goal === "new" ? "" : '<div class="hz-note hz-sheikh" role="status">' + hzPlaceLine(z) + (z.goal === "both" ? (hzEn() ? ". Your new portion stays at a quarter page until the diagnostic test ends." : ". ورد الحفظ الجديد ربع وجه حتى ينتهي اختبار التشخيص.") : "") + "</div>") + '<p class="hz-mute hz-mins">' + (hzEn() ? "The session takes about " + hzCnt(hzMins(z), "min") : "المجلس نحو " + hzCnt(hzMins(z), "min")) + "</p>" + hzAdoptCard(z) + "<h2>فحص التسميع بالصوت</h2>";
    if (v === "mic") h += '<div class="hz-note warn" role="alert"><b>البرنامج يحتاج إلى الميكروفون</b><br>التلقين البسيط يبقى متاحًا.</div><button type="button" class="hz-btn ghost block" data-a="simple">افتح التلقين البسيط</button>';
    else if (v === "model") h += '<div class="hz-note warn" role="alert">حمّل نموذج التسميع أولًا؛ لا تبدأ الخطة قبله.</div><button type="button" class="hz-btn block" data-a="dl">تحميل النموذج</button>';
    else h += '<div class="hz-note ok">النموذج جاهز والميكروفون متاح.</div>';
    if (v !== "mic" && (!load("hzTips", 0) || hzTipsOpen)) h += hzTips();
    var now = si === t0, st = z.goal === "keep" ? (hzEn() ? (now ? "Start now: the diagnostic test" : "Start: first session on " + hzWd(si)) : now ? "ابدأ الآن: اختبار التشخيص" : "ابدأ: أول مجلس يوم " + hzWd(si)) :
      hzEn() ? (now ? "Start now: " + hzPortion(c.ward) + " today" : "Start: first session on " + hzWd(si)) : now ? "ابدأ الآن: " + hzPortion(c.ward) + " اليوم" : "ابدأ: أول مجلس يوم " + hzWd(si);
    return h + '<div class="hz-nav"><button type="button" class="hz-btn ghost" data-a="go" data-v="' + hzStepTo(z, "sum", -1) + '">رجوع</button><button type="button" class="hz-btn" data-a="start"' + (v ? " disabled" : "") + ">" + st + "</button></div>";
  }
  function hzWatchModel() {   // the summary refreshes by itself when the model download finishes
    clearInterval(hzWatch); var t = Date.now();
    if (hzVoice() !== "model") return;   // already ready (or no mic): nothing to wait for; a redraw would wipe a running mic check
    hzWatch = setInterval(function () {
      if (!hzOnHash() || !HZS || HZS.step !== "sum" || Date.now() - t > 6e5) return clearInterval(hzWatch);
      if (hzVoice() !== "model") { clearInterval(hzWatch); hzSetup(); }
    }, 1500);
  }
  function hzChg(c, v) {
    var z = HZS;
    if (z.step === "amt") { if (c === "t0") z.t = [v, Q.s[v - 1][3]]; else if (c === "t1") z.t[1] = v; return hzSetup(); }   // C7: only the end of the amount moves
    if (c === "jz") z.juz = v; else if (c === "su") z.s = v;
    else if (c === "f0") z.f = [v, 1]; else if (c === "f1") z.f[1] = v;
    else if (c === "t0") z.t = [v, Q.s[v - 1][3]]; else if (c === "t1") z.t[1] = v;
    if (z.f[0] > z.t[0] || (z.f[0] === z.t[0] && z.f[1] > z.t[1])) { if (c.charAt(0) === "t") z.f = z.t.slice(); else z.t = z.f.slice(); }   // «من» never after «إلى»
    hzSetup();
  }
  function hzAct(a, v, el) {
    var z = HZS, p;
    if (a === "plan") { hzPlanOpen = !hzPlanOpen; hzCool = 0; hzHome(load("hzProg", null)); var pn = document.querySelector(".hz-panel"); if (pn) pn.scrollIntoView({ block: "nearest" }); return; }
    if (a === "menu") { hzMenuOpen = !hzMenuOpen; if (!hzMenuOpen) hzPauseOpen = false; hzHome(load("hzProg", null)); var mb = document.querySelector(".hz-mb"); if (mb) mb.focus(); return; }
    if (a === "mpause") { hzPauseOpen = !hzPauseOpen; hzHome(load("hzProg", null)); var pz = document.getElementById("hzPause"); if (pz) pz.scrollIntoView({ block: "center" }); return; }   // C19: the days of the break open inside the ⋯ menu
    if (a === "excuse") {   // C12: one excused miss (the engine decides): no gate today, the streak is kept
      var xo = HZP.excuse(load("hzProg", null), hzTodayN());
      if (xo.err) return;
      save("hzProg", xo.prog); hzNote = "excuse"; return hzHome(hzOpenDay(xo.prog));
    }
    if (a === "sndone") { var sp = load("hzProg", null); delete sp.sn; save("hzProg", sp); return hzHome(sp); }
    if (a === "wkshare") { var wp = load("hzProg", null); return shareText(hzWeekText(hzWeekData(wp, hzTodayN()))); }   // C13: sharing never dismisses the card
    if (a === "wkdone") { var wd = load("hzProg", null); save("hzProg", HZP.weekDone(wd, HZP.fromDay(hzTodayN())).prog); return hzHome(load("hzProg", null)); }   // C13: only p.week moves
    if (a === "fast") {   // C12: double the review while the backlog is 6 or more (edit screen)
      var fp = load("hzProg", null), fo = HZP.setFast(fp, +v === 1, (fp.day || {}).debt || 0);
      if (!fo.err) save("hzProg", fo.prog);
      return hzSetup();
    }
    if (a === "rdpc") return hzReadPiece(+v);
    if (a === "end") return askYes(hzEn() ? "End the plan? Your record is kept, and you can start a new plan whenever you wish." + (load("hzProg", null).gateOwed ? " If you start a new plan within 7 days, it will begin with the pending test." : "")
      : "إنهاء الخطة؟ يبقى سجلك محفوظًا، ويمكنك البدء بخطة جديدة متى شئت." + (load("hzProg", null).gateOwed ? " إن أنشأت خطة جديدة خلال ٧ أيام فستبدأ بالاختبار المعلّق." : ""), function () { save("hzProg", HZP.end(load("hzProg", null), hzTodayN())); syncAlarms(); hzPlanOpen = hzMenuOpen = hzPauseOpen = false; HZS = null; showHzProg(); }, "إنهاء الخطة", true);
    if (a === "amt") { hzMenuOpen = hzPauseOpen = false; return hzAmtOpen(load("hzProg", null)); }
    if (a === "amtsave") return hzAmtSave();
    if (a === "newplan") return askYes("بدء خطة جديدة؟ يُحفظ سجل هذه الخطة في الجهاز نسخةً واحدةً فقط (آخر خطة مكتملة)، وتبدأ الخطة الجديدة بسجل فارغ. ستبقى نتائجك في خريطة الحفظ والمراجعة.", function () {
      save("hzProgOld", load("hzProg", null)); HZS = hzDef(); HZS.step = "goal"; hzSetup(); window.scrollTo(0, 0);
    }, "خطة جديدة");
    if (a === "nnnew") {   // C22: the placement test is over: the sheikh's offer starts the new-memorisation setup at its range question; the declared juz' stay known
      var np0 = load("hzProg", null);
      save("hzProgOld", HZP.end(np0, hzTodayN())); HZS = hzDef(); HZS.dj = (np0.dj || []).slice(); HZS.known = null; HZS.step = "q1"; hzSetup(); window.scrollTo(0, 0); return;
    }
    if (a === "tipst") { hzTipsOpen = !hzTipsOpen; return hzHome(load("hzProg", null)); }
    if (a === "mic") return micTest(document.getElementById("hzMicOut"), el);
    if (a === "tipsok") { save("hzTips", 1); hzTipsOpen = false; if (HZM) { document.getElementById("hzTipsBox").innerHTML = ""; return; } return z ? hzSetup() : hzHome(load("hzProg", null)); }
    if (a === "slip") { var sx = v.split(":"); return openAyahPage(+sx[0], +sx[1]); }   // C20: a stumbled ayah of the closing screen, read from there
    if (a === "stn") return hzStn(v);
    if (a === "pgt") return hzPgSwitch(v);
    if (a === "pgres") return hzPgResume();
    if (a === "stback") { hzPendFlush(); return showHzProg(); }
    if (a === "stips") { var bx = document.getElementById("hzTipsBox"); bx.innerHTML = bx.innerHTML ? "" : hzTips(); return; }
    if (a === "readdone") { hzPendFlush(); save("hzProg", HZP.readDone(load("hzProg", null))); return hzStn("rec"); }
    if (a === "nextpc") return hzNextPiece();
    if (a === "nextrv") return hzRevNext();
    if (a === "nextgt") return hzGtNext();
    if (a === "spass") {   // C6: the mastery level, at once (lowering is limited by the engine to once in 7 days)
      var sr = HZP.setPass(load("hzProg", null), hzTodayN(), +v); hzCool = sr.err === "cool" ? sr.left : 0;
      if (!sr.err) save("hzProg", sr.prog);
      return hzHome(load("hzProg", null));
    }
    if (a === "pause") { var pr = HZP.pause(load("hzProg", null), hzTodayN(), +v); if (pr.err) return; save("hzProg", pr.prog); syncAlarms(); hzPlanOpen = hzMenuOpen = hzPauseOpen = false; hzCool = 0; return hzHome(hzOpenDay(pr.prog)); }
    if (a === "endpause" || a === "apcont" || a === "apedit") {
      var ep = HZP.endPause(load("hzProg", null), hzTodayN()); save("hzProg", ep.prog); syncAlarms(); hzPlanOpen = false;
      if (a === "apedit") return hzEditOpen(ep.prog);
      return hzHome(hzOpenDay(ep.prog));   // after a long absence endPause has set gateOwed: the home starts with the gate
    }
    if (a === "editplan") { hzMenuOpen = hzPauseOpen = false; return hzEditOpen(load("hzProg", null)); }
    if (a === "editx") { HZS = null; return showHzProg(); }
    if (a === "editsave") {
      var ec = z && z.step === "edit" ? hzEditCalc(z) : null;
      if (!ec || ec.out) return;
      save("hzProg", ec.prog); syncAlarms(); HZS = null; hzPlanOpen = true; return hzHome(hzOpenDay(ec.prog));
    }
    if (a === "mtnext") return hzMutQ();
    if (a === "mtend") return hzMutEnd();
    if (a === "dgstart") { hzMenuOpen = hzPauseOpen = false; return hzStn("dg"); }
    if (a === "dgnext") return hzDgQ();
    if (a === "dgcont") return hzDgNext();
    if (a === "dgmin") { var dp = load("hzProg", null); if (!dp || !dp.dg || !HZM || HZM.k !== "dg") return; hzDgApply(+v); return hzDgResults(); }
    if (a === "dgredo") return askYes(hzEn() ? "Redo the diagnostic? The new test replaces these results; your plan and record stay." : "إعادة التشخيص؟ يحلّ الاختبار الجديد محلّ هذه النتيجة، وتبقى خطتك وسجلك كما هما.", function () { var rp = load("hzProg", null); if (!rp) return; delete rp.dg; save("hzProg", rp); hzStn("dg"); }, hzEn() ? "Redo" : "إعادة");
    if (a === "dlm") { var k0 = HZM ? HZM.k : "rec"; micGate(function () { hzStn(k0); }); hzWatchStn(); return; }
    if (a === "simple") return hzGo("#/talqin");
    if (!z) return;
    if (a === "go") { z.step = v; hzFlash = ""; hzSetup(); window.scrollTo(0, 0); var qc = view.querySelector(".hz-qcard"); if (qc) qc.focus({ preventScroll: true }); if (v === "sum") hzWatchModel(); return; }
    if (a === "goal") { hzSetGoal(z, v); return hzAct("go", hzStepTo(z, "goal", 1)); }
    else if (a === "dj") { var di = z.dj.indexOf(+v); if (di >= 0) z.dj.splice(di, 1); else z.dj.push(+v); z.dj.sort(function (x, y) { return x - y; }); z.known = null; }
    else if (a === "mode") z.mode = v;
    else if (a === "sugg") { var k = z.known, g0 = z.goal, dj0 = z.dj; HZS = z = hzDef(); if (g0 !== "new") { hzSetGoal(z, g0); z.dj = dj0; } z.known = k; z.step = hzCalc(z).pages > 0 ? "sum" : "q1"; if (z.step === "sum") hzWatchModel(); }
    else if (a === "day") { var d = +v, i = z.days.indexOf(d); if (i >= 0) { if (z.days.length === 1) { hzFlash = "oneDay"; return hzSetup(); } z.days.splice(i, 1); } else z.days.push(d); hzFlash = ""; }
    else if (a === "by") z.by = v;
    else if (a === "ad") z.ad = v;
    else if (a === "adj") { var ji = z.adj.indexOf(+v); if (ji >= 0) z.adj.splice(ji, 1); else z.adj.push(+v); }
    else if (a === "ward") z.ward = +v;
    else if (a === "wk") hzLenStep(z, +v);
    else if (a === "unit") { z.unit = v; if (v === "m") z.len = Math.max(15, Math.round(z.len / 15) * 15); else if (v === "w") z.len = Math.max(1, Math.round(z.len / 7)) * 7; }
    else if (a === "min") { z.min = +v; z.cust = false; }
    else if (a === "mincust") { z.cust = true; z.min = Math.max(15, Math.round(z.min / 15) * 15); }   // a custom time is a multiple of 15 (15-180)
    else if (a === "cm") z.min = Math.max(15, Math.min(180, z.min + 15 * +v));
    else if (a === "rev") z.rev = +v;
    else if (a === "rem") z.rem = v;
    else if (a === "pass") z.pass = +v;
    else if (a === "dl") { micGate(function () { hzSetup(); }); hzWatchModel(); return; }
    else if (a === "start") return hzStart();
    hzSetup();
  }
  function hzStart() {
    var z = HZS, r = hzAmount(z), cfg = { from: r.from, to: r.to, days: z.days.slice(), rev: z.rev, pass: z.pass, rem: z.rem, known: z.known || hzZKnown(z) };
    if (z.by === "weeks") cfg.len = z.len; else if (z.by === "time") cfg.min = z.min; else cfg.ward = z.ward;
    if (z.goal === "keep") cfg.nn = 1; else if (z.goal === "both") cfg.two = 1;   // C22: placement only / new ward fixed at 1/4 until the placement test ends
    else if (z.bgDef && z.by === "ward" && z.ward === 0.25) cfg.bg = 1;   // Q3: the beginner's default ward may grow after 5 sessions
    if (z.goal !== "new") cfg.dj = z.dj.slice();   // C12: the length goes in days; the daily time sets the portion and the review
    var p = HZP.create(cfg, window.ED_KFGQPC.p, hzTodayN(), load("hzProgOld", null));   // the previous plan: an owed gate carries over when this one starts within 7 days of its end
    if (p.err) return toast(hzEn() ? "The plan cannot be built, change the answers" : "تعذّر بناء الخطة، عدّل الإجابات");
    var ids = hzAdoptIds(z); if (ids.length) p = HZP.adopt(p, ids).prog;   // the units the student chose to bring in (they wait for their test)
    hzSumWrite(p); save("hzProg", p); syncAlarms(); HZS = null; hzHome(hzOpenDay(p));
  }

  // ----- C4: the stations «الورد الجديد: تلقين» (tq) and «تسميع الورد» (rec) -----
  // The day opens once (HZP.dayPlan + openWard, saved in q.hzProg). Today's portion w (a..b, maybe over two surahs) is cut into pieces, one per
  // surah, run one after the other by tqSteps. State that survives leaving the screen lives in q.hzProg: w (tries, ok, closed, needRead...)
  // and day.tq (talqin done) / day.tp (the piece the talqin is on). The recitation is tqSteps in strict mode; its score goes through hzRecord
  // (like htFinish) and then HZP.reciteResult. q.hzSched is never written here: hzRecord alone schedules.
  // C12 (v3 engine): the plan is migrated on load; the day's debt is the in-scope units overdue >= 3 days (HZP.scopeDebt), frozen on the first call of
  // the day so the review done today cannot flip the kind of the day. Kinds: normal, gate, reviewOnly, inst (debt >= 6: review first, then a quarter
  // page only if the whole review passed), lockNew (two failed reviews), revDay (no new today), off, done, pause, autopause. keep = leave day.pend alone.
  function hzDueScope() {   // the due units as the engine reads them: [{u, a, b, over}]
    return hzDueList(0, hzSchedData()).map(function (x) { return { u: x.id, a: x.u.s0 + ":" + x.u.a0, b: x.u.s1 + ":" + x.u.a1, over: x.over }; });
  }
  function hzInstWard(q, t0, w) {   // the instalment: a quarter page, whatever the plan's portion is
    var t = JSON.parse(JSON.stringify(q)), n;
    t.ward = w || 0.25; t.stp = 0; t.halfLeft = 0;
    t = HZP.openWard(t, t0, window.ED_KFGQPC.p, hzKnown());
    n = JSON.parse(JSON.stringify(q)); n.w = t.w; n.fix = t.fix;
    return n;
  }
  function hzPtDueOf(p) {   // C27b: the periodic test that is due (HZP.ptDue), or null; a finished plan (no cur) is not tested here
    var cj = null, sj = null, s;
    try {
      if (p.cur) { s = p.cur.split(":"); cj = juzOf(+s[0], +s[1]); }
      if (p.from) { s = p.from.split(":"); sj = juzOf(+s[0], +s[1]); }
      return p.cur || p.nn ? HZP.ptDue(p, cj, sj) : null;
    } catch (e) { return null; }
  }
  function hzOpenDay(p, keep) {
    if (!keep) hzPendFlush();
    var p0 = load("hzProg", p) || p;   // the flush rewrote q.hzProg (day.pend removed)
    p = HZP.migrate(p0);
    var t0 = hzTodayN(), ds = HZP.fromDay(t0), debt = 0, o, q;
    if (p.day && p.day.d === ds && p.day.debt != null) debt = p.day.debt;
    else { try { debt = HZP.scopeDebt(p, hzWeakDebtScope(p)); } catch (e) {} }
    o = HZP.dayPlan(p, t0, { debt: debt, pt: hzPtDueOf(p) }); q = o.prog; HZK = o.kind;
    if (q.day.done && q.day.k) HZK = q.day.k; else q.day.k = o.kind;   // a finished day keeps its kind (the majlis count moved on)
    if (o.events.length) q.day.ev = (q.day.ev || []).concat(o.events);   // the events of the first call of the day, kept for the sheikh's line
    if (!q.day.done) {
      if (o.kind === "normal" && q.cur) q = HZP.openWard(q, t0, window.ED_KFGQPC.p, hzKnown());
      else if (o.kind === "inst" && q.cur && HZP.instOpen(q)) q = hzInstWard(q, t0, o.instWard);
    }
    if (JSON.stringify(q) !== JSON.stringify(p0)) save("hzProg", q);
    return q;
  }
  // C12: the time of the stations (for the daily-time calibration). hzLap marks "now" for a station (nw = the new portion, rv = the review); a mark
  // after a piece adds the time since the last mark of the same station, an idle gap counting at most 2 minutes. D.tm = {nw, rv} seconds.
  function hzLap(kind, start) {
    var p = load("hzProg", null), D = p && p.day, t = Math.floor(Date.now() / 1000);
    if (!D) return;
    D.tm = D.tm || { nw: 0, rv: 0 };
    if (!start && D.lt && D.lk === kind) D.tm[kind] += Math.min(120, Math.max(0, t - D.lt));
    D.lt = t; D.lk = kind; save("hzProg", p);
  }
  function hzTs(D, W) {   // the summary's ts for HZP.endMajlis: seconds and amounts of the new portion (quarters) and the review (pages)
    var tm = D.tm || { nw: 0, rv: 0 };
    if (!(tm.nw > 0 || tm.rv > 0)) return null;
    return { nw: Math.round(tm.nw), nwQ: W && tm.nw > 0 ? Math.max(1, Math.round(W.pages * 4)) : 0, rv: Math.round(tm.rv), rvP: (D.rn && D.rn[1]) || 0 };
  }
  // the one-line summary the hub reads without loading hzprog.js: «ربع وجه من الملك + مراجعة ٥ أوجه» (Arabic in p.sum, English in p.sumEn)
  function hzSumWrite(p) {
    var nw = p.st === "on" && p.cur && !p.nn ? HZP.nextWard(p, window.ED_KFGQPC.p, hzKnown()) : null, rv = Math.max(1, Math.round(p.min ? HZP.revBudget(p) : p.rev * 20)), en0 = window.LANG, r = ["", ""];
    try {
      [0, 1].forEach(function (i) {
        if (i && typeof T !== "function") return;   // the English names (T) exist only once i18n has loaded (an English session); sumEn then stays as it was
        window.LANG = i ? "en" : "ar";   // both languages are written, the hub shows the one in use
        var a = nw ? nw.a.split(":") : null, w = nw ? hzPortion(nw.pages) + (i ? " of " : " من ") + hzSn(+a[0]) : "";
        if (i && w) w = w.charAt(0).toUpperCase() + w.slice(1);
        r[i] = w ? w + " + " + (i ? "review of " : "مراجعة ") + hzCnt(rv, "page") : p.nn && p.st === "on" ? (i ? "Diagnostic test + review of " : "اختبار التشخيص + مراجعة ") + hzCnt(rv, "page") : "";   // C22: «أثبّت» has no ward line
      });
    } finally { window.LANG = en0; }
    p.sum = r[0]; if (r[1] || typeof T === "function") p.sumEn = r[1];
    p.ptNd = null; p.ptJ = 0;   // C27b: the date of the next periodic test + its juz' for the reminders (syncAlarms never loads HZP)
    try {
      if (p.st === "on" && (p.nn || p.cur)) {
        var cs = p.cur ? p.cur.split(":") : null, cj = cs ? juzOf(+cs[0], +cs[1]) : 0, ns = cj && cj < 30 ? JUZ[cj] : null, ek = ns ? (ns[1] > 1 ? ns[0] + ":" + (ns[1] - 1) : (ns[0] - 1) + ":" + Q.s[ns[0] - 2][3]) : "114:6";
        p.ptNd = HZP.ptNext(p, hzTodayN(), window.ED_KFGQPC.p, hzKnown(), p.nn ? null : ek) || null; p.ptJ = p.nn ? 0 : cj;
      }
    } catch (e) {}
    p.sumM = 0; try { if (p.st === "on" && p.cur) p.sumM = Math.max(0, Math.round(HZP.estMinutes(p, hzNnPages(p))) || 0); } catch (e) {}   // C14b: the minutes line of the home card (read without HZP)
  }
  function hzAttempt(n) { return hzEn() ? "Attempt " + n + " of 3" : "محاولة " + ar(n) + " من " + ar(3); }
  function hzPct(p) { return hzEn() ? p + "%" : ar(p) + "٪"; }
  function hzPieces(w) {   // [[surah, first ayah, last ayah], ...] one per surah
    var a = w.a.split(":").map(Number), b = w.b.split(":").map(Number), r = [], s;
    for (s = a[0]; s <= b[0]; s++) r.push([s, s === a[0] ? a[1] : 1, s === b[0] ? b[1] : Q.s[s - 1][3]]);
    return r;
  }
  function hzFrame(title, tips) {
    HZPG = null; hzPgMp(null);   // C12b: a station that opens is not on the page (nothing to resume)
    hzMount('<div class="hz-stn"><div class="hz-row"><button type="button" class="hz-btn ghost sm" data-a="stback">العودة إلى المجلس</button>' + (tips ? '<button type="button" class="hz-btn ghost sm" data-a="stips">نصائح الميكروفون</button>' : "") + "</div>" +
      '<h2 class="hz-big">' + title + '</h2><div class="hz-req" id="hzReq" hidden></div><div id="hzPgt"></div><p class="hz-mute" id="hzLbl"></p><div id="hzTipsBox"></div><div id="hzWork"></div><div id="hzMsg" role="status" aria-live="polite"></div></div>');
    window.scrollTo(0, 0);
  }
  function hzGate(v) {   // the recitation stations need the voice: the message when it is not ready (true = stop here)
    var m = document.getElementById("hzMsg");
    if (v === "mic") { m.innerHTML = '<div class="hz-note warn" role="alert"><b>البرنامج يحتاج إلى الميكروفون</b><br>التلقين البسيط يبقى متاحًا.</div><button type="button" class="hz-btn ghost block" data-a="simple">افتح التلقين البسيط</button>' + hzTips(); return true; }   // C19 (Q8): the mic tips show here, when the mic fails, not on the majlis page
    if (v === "model") { m.innerHTML = '<div class="hz-note warn" role="alert">حمّل نموذج التسميع أولًا.</div><button type="button" class="hz-btn block" data-a="dlm">تحميل النموذج</button>'; hzWatchStn(); return true; }
    return false;
  }
  function hzStn(k) {
    var p = load("hzProg", null), w = p && p.w;
    if (k === "rev") return hzRev();
    if (k === "mut") return hzMut();
    if (k === "dg") return hzDg();
    if (k === "gate") return hzGt();
    if (k === "pt") return hzPt();
    if (!p || !w || w.d !== HZP.fromDay(hzTodayN()) || (k === "rec" ? !p.day || !p.day.tq || w.ok || w.closed : p.day && p.day.tq)) return showHzProg();
    var pc = hzPieces(w), v;
    HZM = { k: k, pc: pc, pi: k === "tq" ? Math.min(p.day.tp || 0, pc.length - 1) : 0, res: [], read: k === "rec" && !!w.needRead };
    hzFrame(k === "tq" ? "الورد الجديد: تلقين" : "تسميع الورد", k === "rec");
    if (HZM.read) return hzReadView(w);
    v = k === "rec" ? hzVoice() : null;
    if (hzGate(v)) return;
    hzPiece();
  }
  function hzWatchStn() {   // the model download ends: the recitation station opens by itself
    clearInterval(hzWatch); var t = Date.now();
    hzWatch = setInterval(function () { if (!HZM || Date.now() - t > 6e5) return clearInterval(hzWatch); if (hzVoice() !== "model") { clearInterval(hzWatch); hzStn(HZM.k); } }, 1500);
  }
  function hzLabel2(z, w, c) {
    var l = [];
    if (z.k === "rev") l.push(hzPassLbl(z.pi + 1, z.pc.length) + ((z.ai || []).indexOf(z.pi) >= 0 ? (hzEn() ? " (being consolidated)" : " (قيد التثبيت)") : ""));
    else if (z.k === "gate") l.push(hzPassLbl(z.pn[z.pi] + 1, z.np));
    else if (z.pc.length > 1) l.push(hzEn() ? "Part " + (z.pi + 1) + " of " + z.pc.length : "الجزء " + ar(z.pi + 1) + " من " + ar(z.pc.length));
    if (z.k === "rec") l.push(hzAttempt(w.tries + 1));
    l.push(hzPortionRange({ a: c[0] + ":" + c[1], b: c[0] + ":" + c[2] }));
    document.getElementById("hzLbl").textContent = l.join(hzEn() ? ", " : "، ");
    hzReqCard(z, c);
    document.getElementById("hzPgt").innerHTML = z.k === "tq" ? "" : hzPgToggle();   // Q1/C21: the talqin station is always in the majlis (its page is the crop inside tqSteps)
  }
  // C12: the request card (design 2.11): what is asked now, in a 2px frame in the accent colour, the surah name 1.25x, and the line
  // «سورة · من آية إلى آية · المقطع n من N · صفحة p» (the passage part only when there are several)
  function hzReqCard(z, c) {
    var el = document.getElementById("hzReq"), en = hzEn(), sn = (en ? "Surah " : "سورة ") + hzSn(c[0]), n = z.k === "gate" ? z.pn[z.pi] + 1 : z.pi + 1, N = z.k === "gate" ? z.np : z.pc.length, pg = pageOf(c[0], c[1]);
    if (!el) return;
    el.hidden = false;
    el.innerHTML = "<b>" + sn + "</b><span>" + sn + " · " + (c[1] === c[2] ? (en ? "Ayah " + c[1] : "آية " + ar(c[1])) : en ? "Ayah " + c[1] + " to ayah " + c[2] : "من آية " + ar(c[1]) + " إلى آية " + ar(c[2])) +
      (N > 1 ? " · " + (en ? "Passage " + n + " of " + N : "المقطع " + ar(n) + " من " + ar(N)) : "") + " · " + (en ? "Page " + pg : "صفحة " + ar(pg)) + "</span>";
  }
  // C12: «ذكِّرني» for the strict station k (rec | rev | gate): the portion's count is the engine's (HZP.remind, w.fk), the review's and the gate's is per piece
  // (day.rk / day.gk); all of it lives in q.hzProg so it survives closing. The 3rd press ends the attempt (HZM.rkEnd).
  function hzRemind(k) {
    var z = HZM, f = k === "rev" ? "rk" : "gk";
    return {
      used: function () { var p = load("hzProg", null); return k === "rec" ? (p.w && p.w.d === HZP.fromDay(hzTodayN()) && !p.w.needRead ? p.w.fk || 0 : 0) : (p.day[f] || {})[z.pi] || 0; },
      press: function () {
        var p = load("hzProg", null), o, n, end;
        if (k === "rec") {
          o = HZP.remind(p, hzTodayN());
          if (o.events.indexOf("remind") < 0 && o.events.indexOf("remindEnd") < 0) return { n: p.w ? p.w.fk || 0 : 0, end: false };
          save("hzProg", o.prog); n = o.prog.w.fk; end = o.events.indexOf("remindEnd") >= 0; z.rkEv = o.events;
        } else {
          var m = p.day[f] || (p.day[f] = {}); n = m[z.pi] = (m[z.pi] || 0) + 1; end = n >= HZP.REMIND_MAX; save("hzProg", p);
        }
        if (end) z.rkEnd = 1;
        return { n: n, end: end };
      }
    };
  }
  // ----- C12b: the programme's pieces on the mushaf page (design 2.11) -----
  // The toggle «في المجلس | على صفحة المصحف» sits at the top of every recitation station (not the talqin since C21: it shows the cropped page itself) (q.hzProg.on = "m" | "p", saved, never asked again).
  // In page mode the piece opens in the reader's edition in the memorisation mode (hifz.test.hz marks it: no hzRecord / hifzMark / lastTest / summary there), only
  // its own ayat masked. Three guards: a fixed bar «مجلس الحفظ · المقطع n من N» with «رجوع» (1), the device back returns to the station (2), q.hzProg.day.mp
  // brings the piece back from the home card (3). The piece ends by giving the station's callbacks (hzOnPiece / hzRevOnPiece / hzGtOnPiece, hzOn*Object)
  // the SAME result tqSteps strict gives, so the ledger is written only there. «رجوع» drops the unfinished piece: nothing is recorded.
  function hzPgOn() { var p = load("hzProg", null); return p && p.on === "p" ? "p" : "m"; }
  function hzPgToggle() {
    var on = hzPgOn() === "p";
    return '<div class="hz-opt hz-pgt" role="group" aria-label="' + (hzEn() ? "Where this station is done" : "مكان إجراء المحطة") + '"><button type="button" data-a="pgt" data-v="m" aria-pressed="' + !on +
      '">في المجلس</button><button type="button" data-a="pgt" data-v="p" aria-pressed="' + on + '">على صفحة المصحف</button></div>';
  }
  function hzPgWant(z) { var f = hzPgAuto; hzPgAuto = false; return f || (hzPgOn() === "p" && !z.noAuto); }   // the piece opens on the page by itself: the saved choice, or the home card
  function hzPgSwitch(v) {
    var z = HZM, p = load("hzProg", null);
    if (!z || !p || z.k === "tq" || (v !== "m" && v !== "p")) return;
    p.on = v; save("hzProg", p);
    document.getElementById("hzPgt").innerHTML = hzPgToggle();
    if (v === "p" && !(z.tq && z.tq.isDone && z.tq.isDone())) { z.noAuto = 0; hzPgOpen(); }   // a piece already finished here only changes the choice for the next one
  }
  function hzPgMp(m) {   // day.mp = the piece left on the page {k, pi, n, N, d}: the home card reopens it; cleared when it ends or «رجوع»
    var p = load("hzProg", null); if (!p || !p.day || (!m && !p.day.mp)) return;
    if (m) p.day.mp = m; else delete p.day.mp;
    save("hzProg", p);
  }
  function hzPgOpen() {
    var z = HZM, c = z && z.pc[z.pi], k = z && z.k, ks = [], y, H, T, i;
    if (!c) return;
    if (hzGate(hzVoice())) return;   // the mic / model gate is the majlis's
    player.stop(); testMicOff();
    for (y = c[1]; y <= c[2]; y++) rWords(c[0] + ":" + y).forEach(function (w, j) { ks.push(c[0] + ":" + y + ":" + j); });
    H = HZPG = { k: k, z: z, c: c, ks: ks, cue: (k === "rev" || k === "gate") && ks.length >= 8 ? 4 : 0, n: k === "gate" ? z.pn[z.pi] + 1 : z.pi + 1, N: k === "gate" ? z.np : z.pc.length, rm: 0 };
    hzPgMp({ k: k, pi: z.pi, n: k === "rec" ? 1 : H.n, N: H.N, d: todayStr() });   // the portion's recitation restarts from its first piece when it comes back
    H.rm = hzRemind(k).used();
    var keep = load("hzResume", null);   // hifzTestPages clears the resume of the reader's own test: a programme piece must not drop it
    hifzTestPages(c[0], c[1], true);
    if (keep) save("hzResume", keep);
    T = hifz.test; T.rv = 1; T.end = c[0] + ":" + c[2]; T.pc = []; T.pn = 1; T.pt = 1; T.hz = H;   // rv: the page turns by itself at the last ayah of a piece that crosses two pages
    for (i = 0; i < H.cue; i++) hifz.wsh[ks[i]] = 1;   // the opening words stay shown and are never scored
  }
  function hzPgBar() {   // the fixed bar: only while a piece is on the mushaf; it has no ✕
    var bar = document.getElementById("hzPgBar"), H = HZPG, en = hzEn(), h, nt = "";
    if (H && !/^#\/(p|s)\//.test(location.hash)) H = HZPG = null;   // the reader left for another tab: the piece waits in day.mp (the home card)
    document.body.classList.toggle("has-hzpg", !!H);
    if (!H) { if (bar) bar.remove(); document.body.style.removeProperty("--hzpgh"); return; }
    h = "<b>" + (H.k === "tp" ? (en ? "Talqin" : "التلقين") : H.N > 1 ? (en ? "Memorisation session · Passage " + H.n + " of " + H.N : "مجلس الحفظ · المقطع " + ar(H.n) + " من " + ar(H.N)) : en ? "Memorisation session" : "مجلس الحفظ") + '</b><span class="hz-pgb"><button type="button" data-c="back">رجوع</button>' +
      '<button type="button" class="pri" data-c="done">انتهيت</button>' + "</span>";
    if (H.cue) nt += "<span>المطلع لا يدخل في النتيجة</span>";
    if (H.rm) nt += "<span>الكلمة المكشوفة محسوبة خطأً ولا رجوع فيها.</span>";
    if (nt) h += "<small>" + nt + "</small>";
    if (!bar) {
      bar = document.createElement("div"); bar.id = "hzPgBar"; bar.className = "hz-pgbar"; bar.setAttribute("role", "region"); document.body.appendChild(bar);
      bar.onclick = function (e) { var b = e.target.closest("button"), c = b && b.dataset.c; if (c === "back") hzPgAbandon(); else if (c === "done") hzPgDone(); };
    }
    bar.setAttribute("aria-label", en ? "Memorisation session" : "مجلس الحفظ");
    bar.innerHTML = h;
    document.body.style.setProperty("--hzpgh", bar.offsetHeight + "px");
  }
  function hzPgRemLbl() { var n = HZPG && HZPG.k !== "tp" ? HZPG.rm : 0; return n ? (hzEn() ? "Remind me " + n + " of 3" : "ذكِّرني " + ar(n) + " من " + ar(3)) : "ذكِّرني"; }
  function hzPgRemind() {   // «ذكِّرني» in the bar: the next word shows (as tqSteps) and the station counts it; the 3rd one ends the piece
    var H = HZPG, nw = H && !H.fin && hzNextWord(), r;
    if (!nw) return;
    hzForget(nw[0], nw[1]);
    if (H.k === "tp") { H.rm = 1; hzPgBar(); hifzBar(); return; }   // C12c: the simple talqin has no limit and no attempts: the word counts as forgotten, that is all
    r = hzRemind(H.k).press(); H.rm = r.n; hzPgBar(); hifzBar();
    if (r.end) hzPgDone();
  }
  // the words of the piece: right = judged right and not revealed; the rest are mistakes (wrong, skipped, revealed, never heard). elig = judged wrong by the voice
  // (what «قرأت بشكل صحيح» may correct: not the revealed ones). forgive = the result with those corrected. The opening words (cue) are left out of n.
  function hzPgCalc(H, forgive) {
    var V = recite.disp || recite.V || {}, c = H.c, st = [], bad = {}, right = 0, elig = 0, marks = {}, y, n;
    H.ks.forEach(function (x, i) {
      var ok, ay;
      if (i < H.cue) { st.push("c"); return; }
      ok = V[x] === 1 && !hifz.wsh[x];
      if (!ok && (V[x] === 0 || V[x] === 2) && !hifz.wsh[x]) { elig++; if (forgive) ok = true; }
      if (ok) right++; else { ay = x.split(":").slice(0, 2).join(":"); bad[ay] = (bad[ay] || 0) + 1; }
      st.push(ok ? 1 : 0);
    });
    n = H.ks.length - H.cue;
    for (y = c[1]; y <= c[2]; y++) marks[c[0] + ":" + y] = !bad[c[0] + ":" + y];
    return { r: { score: n ? Math.round(right / n * 100) : 100, missed: n - right, n: n, right: right, s: c[0], a: c[1], b: c[2], marks: marks, bad: bad }, st: st, elig: elig };
  }
  function hzPgDone() {   // «انتهيت», the last ayah recited, or the 3rd «ذكِّرني»
    var H = HZPG, was = recite.on, t0 = Date.now();
    if (!H || H.fin) return; H.fin = 1;
    if (was) reciteStop();
    (function w() { if (was && recite.stopAt && Date.now() - t0 < 1200) return setTimeout(w, 100); hzPgFinish(H); })();   // the last words of the mic are judged first
  }
  function hzPgFinish(H) {
    if (HZPG !== H) return;
    if (H.k === "tp") return tqPgFinish(H);
    var A = hzPgCalc(H, false), B = A.elig ? hzPgCalc(H, true) : null;
    asrStat("ok", A.r.right); asrStat("bad", A.r.missed);
    hzPgLeave({ z: H.z, r: A.r, st: A.st, fix: B ? { r: B.r, st: B.st } : null });
  }
  function hzPgLeave(q) {   // back to the station (the majlis screen); showHzProg gives it q
    hzPgRet = q; HZPG = null; hzPgMp(null); reciteStop(); player.stop(); hzPgBar();
    hzGo("#/talqin/p");
  }
  function hzPgAbandon() { var H = HZPG; if (!H) return; H.fin = 1; if (H.k === "tp") return tqPgLeave(null); hzPgLeave({ z: H.z }); }   // «رجوع» / the device back: nothing is recorded
  function hzPgBack(q) {   // the station again, the way the majlis shows it, with the page's result when there is one
    var z = HZM = q.z, k = z.k, rk = z.rkEnd, ev = z.rkEv;
    hzFrame(k === "rev" ? "المراجعة" : k === "gate" ? "البوابة" : "تسميع الورد", true);
    if (q.r && k !== "gate") hzLap(k === "rev" ? "rv" : "nw");   // the minutes on the page count
    z.noAuto = 1;   // back or done: the station stays here (the toggle can be switched); the next piece opens on the page again
    if (k === "rev") hzRevPiece(); else if (k === "gate") hzGtPiece(); else hzPiece();
    z.rkEnd = rk; z.rkEv = ev;   // the piece builders reset them
    if (q.r && z.tq && z.tq.ext) z.tq.ext(q.r, z.rkEnd ? null : q.fix, q.st);
  }
  // ----- C12c: the simple talqin on the mushaf page (design 4.9). The same page machinery (HZPG, k "tp"), its own state key q.tqPg {s, a, b, n, d} (never q.hzProg).
  // The words are judged by the reader: a word is forgotten when «ذكِّرني» showed it or the voice judged it wrong; the rest count as right (as the tool's own «انتهيت»).
  function tqPgOpen(s, a, b, N) {
    var ks = [], y, H, T, keep;
    player.stop(); testMicOff();
    for (y = a; y <= b; y++) rWords(s + ":" + y).forEach(function (w, j) { ks.push(s + ":" + y + ":" + j); });
    H = HZPG = { k: "tp", c: [s, a, b], ks: ks, cue: 0, n: 1, N: 1, rm: 0, nn: N };
    save("tqPg", { s: s, a: a, b: b, n: N, d: todayStr() });
    keep = load("hzResume", null);
    hifzTestPages(s, a, true);
    if (keep) save("hzResume", keep);
    T = hifz.test; T.rv = 1; T.end = s + ":" + b; T.pc = []; T.pn = 1; T.pt = 1; T.hz = H;
  }
  function tqPgFinish(H) {
    if (HZPG !== H) return;
    var V = recite.disp || recite.V || {}, st = [], bad = {}, missed = 0, marks = {}, y, c = H.c, n = H.ks.length;
    H.ks.forEach(function (x) {
      var no = hifz.wsh[x] || V[x] === 0;
      if (no) { var ay = x.split(":").slice(0, 2).join(":"); missed++; bad[ay] = (bad[ay] || 0) + 1; }
      st.push(no ? 0 : 1);
    });
    for (y = c[1]; y <= c[2]; y++) marks[c[0] + ":" + y] = !bad[c[0] + ":" + y];
    asrStat("ok", n - missed); asrStat("bad", missed);
    tqPgLeave({ r: { score: n ? Math.round((n - missed) / n * 100) : 100, missed: missed, n: n, right: n - missed, s: c[0], a: c[1], b: c[2], marks: marks, bad: bad }, st: st });
  }
  function tqPgLeave(q) {   // back to the tool (with the result, or with nothing for «رجوع»)
    tqPgRet = q || {}; HZPG = null; save("tqPg", null); reciteStop(); player.stop(); hzPgBar();
    hzGo("#/talqin");
  }
  function tqPgCard() {   // the home card «أكمل التلقين» of a piece left on the page
    var m = load("tqPg", null), en = hzEn();
    if (!m || m.d !== todayStr()) return "";
    return '<button type="button" class="continue hz-resume" id="tqPgRes">' + ic("book") + '<span class="hzr-t"><span>' + (en ? "Talqin" : "التلقين") + "</span><b>" + (en ? "Continue talqin" : "أكمل التلقين") + "</b></span></button>";
  }
  function tqPgResume() {
    var m = load("tqPg", null); if (!m) return;
    save("talqin", { s: m.s, a: m.a, b: m.b, n: m.n }); tqPgAuto = true; hzGo("#/talqin");
  }
  function hzPgCard() {   // the home / programme card «أكمل المقطع n من N»
    if (!majlisOn()) return "";
    var p = load("hzProg", null), m = p && p.st === "on" && p.day && p.day.mp, en = hzEn();
    if (!m || m.d !== todayStr() || m.k === "tq") return "";   // (an old talqin-on-the-page note is ignored)
    return '<button type="button" class="continue hz-resume" id="hzPgRes" data-a="pgres">' + ic("book") + '<span class="hzr-t"><span>' + (en ? "Memorisation session" : "مجلس الحفظ") + "</span><b>" +
      (m.N > 1 ? (en ? "Continue passage " + m.n + " of " + m.N : "أكمل المقطع " + ar(m.n) + " من " + ar(m.N)) : en ? "Continue the passage" : "أكمل المقطع") + "</b></span></button>";
  }
  function hzPgResume() {
    var p = load("hzProg", null);
    if (!(p && p.day && p.day.mp)) return;
    hzPgAuto = true; hzGo("#/talqin/p");
  }
  function hzPieceName(c) {   // «الربع ١٢» (a quarter's number in the mushaf) or «سورة النبأ»
    var u = hzUnitOf(c[0], c[1]), en = hzEn();
    return /^\d+$/.test(u) ? (en ? "quarter " + (+u + 1) : "الربع " + ar(+u + 1)) : (en ? "Surah " : "سورة ") + hzSn(c[0]);
  }
  function hzReadPiece(i) {   // «اقرأ الربع n»: the failed passage shown to be read by sight (nothing is scored)
    var c = HZM && HZM.pc[i] || (load("hzProg", null).day.rv || [])[i], h = "", y;
    if (!c) return;
    for (y = c[1]; y <= c[2]; y++) h += Q.t[c[0] - 1][y - 1] + ' <span class="ayah-no">﴿' + ar(y) + "﴾</span> ";
    document.getElementById("hzMsg").innerHTML = ""; document.getElementById("hzLbl").textContent = hzPieceName(c);
    document.getElementById("hzWork").innerHTML = '<div class="ht-text tq-text" lang="ar">' + h + '</div><button type="button" class="hz-btn block" data-a="stback">قرأته</button>';
    window.scrollTo(0, 0);
  }
  function hzReadView(w) {
    var z = HZM, h = "", y;
    z.pc.forEach(function (c) { for (y = c[1]; y <= c[2]; y++) h += Q.t[c[0] - 1][y - 1] + ' <span class="ayah-no">﴿' + ar(y) + "﴾</span> "; });
    document.getElementById("hzLbl").textContent = hzAttempt(w.tries + 1);
    document.getElementById("hzWork").innerHTML = '<p class="hz-note">اقرأ الورد من المصحف أولًا، ثم تُفتح المحاولة التالية.</p><div class="ht-text tq-text" lang="ar">' + h + '</div><button type="button" class="hz-btn block" data-a="readdone">قرأته</button>';
  }
  function hzPiece() {
    var z = HZM, c = z.pc[z.pi], root = document.getElementById("hzWork"), N = load("talqin", { n: 3 }).n || 3, last = z.pi === z.pc.length - 1, w = load("hzProg", null).w;
    root.innerHTML = ""; document.getElementById("hzMsg").innerHTML = "";
    hzLabel2(z, w, c); hzLap("nw", true);
    if (z.k === "tq") { z.tq = tqSteps(root, c[0], c[1], c[2], N, { nextLabel: last ? "أتممت التلقين" : "الجزء التالي", onNext: hzNextPiece, onFinish: hzTqPiece }); z.tq.go(1); }
    else {
      z.rkEnd = 0;
      z.tq = tqSteps(root, c[0], c[1], c[2], N, { strict: true, remind: hzRemind("rec"), onFinish: hzOnPiece, onObject: hzOnObject, objLeft: function () { var q = load("hzProg", null); return q.w.ok ? 0 : 2 - (q.fix || 0); } });
      z.tq.go(3);
    }
    if (z.k !== "tq" && hzPgWant(z)) hzPgOpen();   // C12b (not the talqin, Q1/C21): the choice «على صفحة المصحف» opens the piece on the page
  }
  function hzNextPiece() {
    var z = HZM, p; player.stop(); z.pi++; z.noAuto = 0;
    if (z.k === "tq") { hzLap("nw"); p = load("hzProg", null); p.day.tp = z.pi >= z.pc.length ? 0 : z.pi; if (z.pi >= z.pc.length) p.day.tq = 1; save("hzProg", p); }
    if (z.pi >= z.pc.length) return showHzProg();
    hzPiece(); window.scrollTo(0, 0);
  }
  // C19 (Q7): the talqin's «سمّع» on every piece of the wird; when the whole portion is recited at the mastery level the recitation station closes with it.
  // Same writes as hzOnPiece's success (HZP.talqinPass = the engine's markPass, the attempt's marks through hzPendSet / hzPendFlush) but no try is counted:
  // below the level nothing is written and the station stays open as before.
  function hzTqPiece(r) {
    var z = HZM, i, A, o, p0 = load("hzProg", null), m = document.getElementById("hzMsg");
    if (!z || z.k !== "tq" || !r || !r.marks) return;
    z.tres = z.tres || []; z.tres[z.pi] = r;
    for (i = 0; i < z.pc.length; i++) if (!z.tres[i]) return;   // the other pieces come first; one score for the whole portion
    A = hzAcc(z.tres);
    // C19b: only the words the voice heard count towards closing the recitation (auto-filled by «انتهيت» and hint-revealed words do not), and only with the mic + model ready
    var hn = 0, nn = 0; z.tres.forEach(function (x) { hn += x.heard || 0; nn += x.n; });
    if (hzVoice() !== null) return;
    A.p = nn ? Math.round(hn * 100 / nn) : 0;
    o = HZP.talqinPass(p0, hzTodayN(), A.p);
    if (o.events.indexOf("pass") < 0) return;
    save("hzProg", o.prog); hzPendSet("rec", A, hzRecMs()); hzPendFlush();
    m.innerHTML = '<div class="hz-note ok" role="status">' + (hzEn() ? hzPct(A.p) + ": you recited the portion at the mastery level, so «Recite the portion» is done for today." : hzPct(A.p) + ": سمّعتَ الورد بالإتقان المطلوب، فتمّت محطة «تسميع الورد» لليوم.") + "</div>";
  }
  function hzOnPiece(r, fx) {
    var z = HZM; z.res.push(r); hzLap("nw");
    if (z.rkEnd) return hzRecRemindEnd();
    if (z.pi < z.pc.length - 1) {   // the next surah's piece follows; one score for the whole portion comes at the end. «قرأت بشكل صحيح» stays while objections are left
      var bt = document.getElementById("tqBtns"); if (bt) bt.hidden = true;
      hzFixLbl(fx, 2 - (load("hzProg", null).fix || 0));
      return hzMidMsg(r, "nextpc");
    }
    var A = hzAcc(z.res), o;
    hzPendSet("rec", A, hzRecMs());
    o = HZP.reciteResult(load("hzProg", null), hzTodayN(), A.p); save("hzProg", o.prog);
    if (o.prog.w.ok || (o.prog.fix || 0) >= 2) hzPendFlush();   // final: a pass allows no objection, and 2 are used up
    hzVerdict(o.events, o.prog, A.p);
  }
  function hzRecRemindEnd() {   // the 3rd «ذكِّرني»: the engine has counted the failed try; the attempt's marks are written once (nothing to object to)
    var z = HZM, A = hzAcc(z.res), prog, bt = document.getElementById("tqBtns"), fx = document.getElementById("htFix");
    hzPendSet("rec", A, hzRecMs()); hzPendFlush();
    prog = load("hzProg", null);
    if (bt) bt.hidden = true; if (fx) fx.hidden = true;
    if (prog.w.closed) return hzVerdict(z.rkEv || ["fail", "closed"], prog, A.p);
    document.getElementById("hzMsg").innerHTML = '<div class="hz-note warn">أعد قراءة الورد.</div><button type="button" class="hz-btn block" data-a="stn" data-v="rec">اقرأ الورد</button>';
  }
  function hzAcc(res) {   // all the pieces of the attempt: the marks per ayah, the words right / all, each surah's score, the portion's score
    var m = {}, bad = {}, right = 0, n = 0, sp = {};
    res.forEach(function (r) { Object.keys(r.marks).forEach(function (k) { m[k] = r.marks[k]; bad[k] = r.bad ? r.bad[k] || 0 : undefined; }); right += r.right; n += r.n; sp[r.s] = r.n ? Math.round(r.right * 100 / r.n) : 100; });
    return { marks: m, bad: bad, right: right, n: n, sp: sp, p: n ? Math.round(right * 100 / n) : 100 };
  }
  function hzRecMs() {   // like htFinish's memo: the surahs this ward covers whole (a list, so it can be stored in day.pend)
    return HZM.pc.filter(function (c) { return c[1] === 1 && c[2] === Q.s[c[0] - 1][3]; }).map(function (c) { return c[0]; });
  }
  function hzOnObject(r) {   // «قرأت بشكل صحيح»: the last piece's result is replaced, the engine counts the objection (max 2 an attempt)
    var z = HZM, o;
    if (z.pi < z.pc.length - 1) {   // a piece before the last: the engine only counts it (nothing is scored before the attempt ends)
      o = HZP.pieceObjection(load("hzProg", null));
      if (o.events.indexOf("objection") < 0) return;
      z.res[z.res.length - 1] = r; save("hzProg", o.prog); hzFixLbl(document.getElementById("htFix"), o.fixLeft);
      return hzMidMsg(r, "nextpc");
    }
    z.res[z.res.length - 1] = r;
    var A = hzAcc(z.res); o = HZP.objection(load("hzProg", null), hzTodayN(), A.p);
    if (o.events.indexOf("objection") < 0) return;
    save("hzProg", o.prog); hzPendSet("rec", A, hzRecMs());   // replaces the attempt's pending result
    if (o.prog.w.ok || (o.prog.fix || 0) >= 2) hzPendFlush();
    hzVerdict(o.events, o.prog, A.p);
  }
  function hzVerdict(ev, prog, p) {
    var w = prog.w, en = hzEn(), left = Math.max(0, 3 - w.tries), pc = hzPct(p), h, fx = document.getElementById("htFix"), t0 = hzTodayN();
    var back = '<button type="button" class="hz-btn block" data-a="stback">العودة إلى المجلس</button>', rd = '<button type="button" class="hz-btn block" data-a="stn" data-v="rec">اقرأ الورد نظرًا</button>';
    if (w.ok) h = '<div class="hz-note ok">' + pc + (en ? ": well done, you passed the portion." : ": أحسنت، اجتزت الورد.") + "</div>" + back;
    else if (w.closed) {
      h = '<div class="hz-note warn">' + pc + (en ? ": below " + hzPct(prog.pass) + ". The portion is closed for today; tomorrow we start from listening." : ": لم تبلغ " + hzPct(prog.pass) + ". أُغلق الورد لليوم، وغدًا نبدأ من الاستماع.") + "</div>";
      if (ev.indexOf("halved") >= 0) {
        var e2 = HZP.endDate(prog, t0, window.ED_KFGQPC.p, hzKnown());
        h += '<div class="hz-note">' + (en ? "You did not pass this portion two days in a row, so it is halved to " + hzPortion(prog.ward) + "; the expected completion moves to " + hzFmt(e2) + "." : "رسبتَ في هذا الورد يومين متتاليين، فقسمناه إلى " + hzPortion(prog.ward) + "، وتحرّك الختم المتوقع إلى " + hzFmt(e2) + ".") + "</div>";
      }
      h += back;
    } else h = '<div class="hz-note warn">' + pc + (en ? ": below " + hzPct(prog.pass) + ". Read the portion by sight, then recite it again. " + left + (left === 1 ? " attempt" : " attempts") + " left today."
      : ": لم تبلغ " + hzPct(prog.pass) + ". أعد قراءة الورد نظرًا ثم سمّعه. بقي لك " + hzCnt(left, "attempt") + " اليوم.") + "</div>" + rd;
    document.getElementById("hzMsg").innerHTML = h;
    var bt = document.getElementById("tqBtns"); if (bt) bt.hidden = true;   // the attempt is over: no mic / «انتهيت» until the next attempt (read by sight first)
    if (fx) { if (w.ok || prog.fix >= 2) fx.hidden = true; else fx.innerHTML = ic("check") + " قرأت بشكل صحيح <small>" + (en ? "Objections left: " + (2 - prog.fix) : "الاعتراضات المتبقية: " + ar(2 - prog.fix)) + "</small>"; }
  }

  // ----- C5: the stations «المراجعة» (rev) and «المتشابهات» (mut), and the end of the majlis -----
  // Station 4 reviews what is due. The list is fixed once a day in p.day.rv (pieces [s, a, b]: the units of hzWard(0, rev * 20) in Quran order, one piece per
  // surah, then the ayat of p.mutDue); each piece runs in tqSteps strict mode like station 3 (voice only). p.day.ri = the next piece, p.day.rr = the finished
  // results, p.day.rfix = objections used (max 2 for the whole review), p.day.rn = [passages, pages] for the home tag. The score goes to hzRecord like the mushaf
  // ward test (rev: true, no memo): no pass mark, no retry. Station 5 asks 3 look-alike questions about what is memorised (the questions and the mic of
  // «اختبار المتشابهات», inside the programme and without hifzMark or q.mutScope): p.day.mi = answered, mo = [right, asked], ms = the wrong ayat (they come back
  // tomorrow as p.mutDue), mk = the ayat asked. After it HZP.endMajlis closes the day. q.hzSched and q.hzDaily are never written here.
  function hzPassLbl(i, n) { return hzEn() ? "Passage " + i + " of " + n : "الموضع " + ar(i) + " من " + ar(n); }
  var HZ_REVK = ["normal", "reviewOnly", "ptFail", "ptWait", "lockNew", "revDay", "inst"];   // the kinds of day that have the review and verses stations
  function hzCan(p, k) {   // can the station open now: today, a majlis day, not ended; the review after the portion (passed or closed), the verses after the review
    var ds = HZP.fromDay(hzTodayN()), D = p && p.day, W = p && p.w && p.w.d === ds ? p.w : null;
    if (!D || D.d !== ds || D.done || HZ_REVK.indexOf(HZK) < 0) return false;
    if (HZK === "normal" && !(W && (W.ok || W.closed))) return false;
    if (k === "rev") return !D.s[2];
    if (HZK === "inst" && D.revOk === 1 && !(W && (W.ok || W.closed))) return false;   // the instalment's quarter page comes before the verses
    return !!D.s[2] && !D.s[3];
  }
  function hzFixLbl(fx, left) {   // «قرأت بشكل صحيح» with the objections left; hidden when none is left (it is never shown here, the voice shows it)
    if (!fx) return;
    if (left < 1) { fx.hidden = true; return; }
    fx.innerHTML = ic("check") + " قرأت بشكل صحيح <small>" + (hzEn() ? "Objections left: " + left : "الاعتراضات المتبقية: " + ar(left)) + "</small>";
  }
  function hzMidMsg(r, act) {   // between two pieces: the piece's percent and the button to the next one
    document.getElementById("hzMsg").innerHTML = '<p class="hz-note">' + hzPct(r.score) + '</p><button type="button" class="hz-btn block" data-a="' + act + '">' + (act === "nextrv" || act === "nextgt" ? (hzEn() ? "Next passage" : "الموضع التالي") : "الجزء التالي") + "</button>";
  }
  function hzBackBtn() { return '<button type="button" class="hz-btn block" data-a="stback">العودة إلى المجلس</button>'; }
  function hzRevList(p) {   // the review pieces: [[s, a, b], ...] and the pages they cover
    // C25: the review = the SARD portion (memorised ayat in scope, mushaf order, p.sdAmt pages a day) + up to 3 weak units (p.wk) + adoption + mutashabihat
    var pc = [], seen = {}, ad = HZP.adoptToday(p), ai = [], pg = window.ED_KFGQPC.p, known = hzKnown(), mem = {}, pages = 0, wq = hzWeakQueue(p), si = [-1, -1], sp;
    var dgWait = (p.adopt || []).filter(function (e) { return e.st === "wait"; }).map(function (e) { return e.u; });   // C29: declared units waiting for the diagnostic are memorised: the sard covers them meanwhile
    hzUnits().forEach(function (u) {
      if (!HZP.inScope(p, { u: u.id, a: u.s0 + ":" + u.a0, b: u.s1 + ":" + u.a1 }) && dgWait.indexOf(u.id) < 0) return;
      hzUAyat(u).forEach(function (k) { if (known[k]) mem[k] = 1; });
    });
    if (p.w && p.w.d === HZP.fromDay(hzTodayN())) {   // C25b: today's new portion is not review the same day (it enters the sard tomorrow)
      var ws = String(p.w.a).split(":").map(Number), we = String(p.w.b).split(":").map(Number), wi;
      for (wi = gIdx(ws[0], ws[1]); wi <= gIdx(we[0], we[1]); wi++) { var wy = gAy(wi); delete mem[wy[0] + ":" + wy[1]]; }
    }
    // the sard amount: the diagnostic's (speed x daily time, C26c2), a quarter of a juz' while the diagnostic is pending (owner decision 3), else the plan's review
    sp = HZP.setSardAmt(p, p.diag && p.diag.sardAmt ? p.diag.sardAmt : dgWait.length && !p.diag ? HZP.SARD_AMT : Math.max(1, Math.round(p.min ? HZP.revBudget(p) : p.rev * 20)));
    sp.sd = p.sd; sp.sdw = p.sdw; sp.wk = p.wk;
    sp = HZP.sardOpen(sp, hzTodayN(), pg, mem);
    p.sd = sp.sd; p.sdAmt = sp.sdAmt; p.sdw = sp.sdw;   // hzRev saves p
    if (p.sdw) {
      var ks = p.sdw.a.split(":").map(Number), ke = p.sdw.b.split(":").map(Number), lo = gIdx(ks[0], ks[1]), hi = gIdx(ke[0], ke[1]);
      si = [lo, hi]; pages += p.sdw.pages;
      HZP.memList(pg, mem).forEach(function (m) {
        var x = m.k.split(":").map(Number), i = gIdx(x[0], x[1]), l = pc[pc.length - 1];
        if (i < lo || i > hi) return;
        if (l && l[0] === x[0] && l[2] + 1 === x[1]) l[2] = x[1]; else pc.push([x[0], x[1], x[1]]);
      });
    }
    wq.slice(0, 3).forEach(function (e) {
      var u = e.unit, r = hzURange(u), a = gAy(r[0]), b = gAy(r[1]);
      if (r[0] >= si[0] && r[0] <= si[1]) return;   // its first ayah is already in today's sard portion
      pages += hzUPages(u).length;
      for (var s = a[0]; s <= b[0]; s++) {
        if (u.kind === "r" && hzShortMap()[s]) continue;   // a short surah inside a quarter is a unit of its own
        var a0 = s === a[0] ? a[1] : 1, a1 = s === b[0] ? b[1] : Q.s[s - 1][3], l = pc[pc.length - 1];
        if (l && l[0] === s && l[2] + 1 === a0) l[2] = a1; else pc.push([s, a0, a1]);
      }
    });
    ad.forEach(function (id) {   // the units being consolidated (design 4.3): 2 a session (4 with the fast catch-up), each tested as one passage per surah
      var u = hzUnit(id), r, a, b;
      if (!u) return;
      r = hzURange(u); a = gAy(r[0]); b = gAy(r[1]);
      for (var s = a[0]; s <= b[0]; s++) {
        if (u.kind === "r" && hzShortMap()[s]) continue;
        ai.push(pc.length); pc.push([s, s === a[0] ? a[1] : 1, s === b[0] ? b[1] : Q.s[s - 1][3]]);
      }
    });
    (p.mutDue || []).forEach(function (k) {
      var x = k.split(":").map(Number);
      if (seen[k] || pc.some(function (c) { return c[0] === x[0] && x[1] >= c[1] && x[1] <= c[2]; })) return;
      seen[k] = 1; pc.push([x[0], x[1], x[1]]);
    });
    return { pc: pc, pages: Math.round(pages * 100) / 100, late: Math.max(0, wq.length - 3), ad: ad, ai: ai };   // late: weak units that did not fit today's 3
  }
  // C25: the weak queue entries that exist as units and are in the plan scope: [{u: id, g, unit}]
  function hzWeakQueue(p) {
    var out = [], fu = (p.pt && p.pt.failU) || [], first = [];
    HZP.weakList(p).forEach(function (e) {
      var u = hzUnit(e.u);
      if (u && HZP.inScope(p, { u: u.id, a: u.s0 + ":" + u.a0, b: u.s1 + ":" + u.a1 })) (fu.indexOf(e.u) >= 0 ? first : out).push({ u: e.u, g: e.g, unit: u });   // C28: the failed places of the periodic test come first
    });
    return first.concat(out);
  }
  function hzPtWaitN(p) {   // C28: {n: failed places mastered so far, m: all of them} for the wait line
    var fu = (p.pt && p.pt.failU) || [], wk = p.wk || [], left = fu.filter(function (u) { return wk.some(function (e) { return e.u === u; }); }).length;
    return { n: fu.length - left, m: fu.length };
  }
  function hzWeakDebtScope(p) {   // the programme's debt: weak units beyond the 3 a day, as HZP.scopeDebt reads them
    return hzWeakQueue(p).slice(3).map(function (e) { return { u: e.u, a: e.unit.s0 + ":" + e.unit.a0, b: e.unit.s1 + ":" + e.unit.a1, over: 3 }; });
  }
  function hzRev() {
    var p = load("hzProg", null), D, pc, ri, L;
    if (!hzCan(p, "rev")) return showHzProg();
    D = p.day;
    if (!D.rv) { L = hzRevList(p); D.rv = L.pc; D.rn = [L.pc.length, L.pages]; D.rl = L.late > 0 ? 1 : 0; D.ad = L.ad; D.ai = L.ai; D.ri = 0; D.rr = []; D.rfix = 0; save("hzProg", p); }
    pc = D.rv; ri = Math.min(D.ri || 0, pc.length);
    HZM = { k: "rev", pc: pc, pi: ri, res: (D.rr || []).slice(0, ri), ai: D.ai || [] };
    hzFrame("المراجعة", true);
    if (!pc.length) { p = HZP.reviewResult(p, hzTodayN(), true).prog; p.day.s[2] = 1; if (p.sdw) p = HZP.sardDone(p, hzTodayN()).prog; save("hzProg", p); hzOpenDay(p, true); document.getElementById("hzWork").innerHTML = '<div class="hz-note">لا مراجعة مستحقة اليوم، والباقي في موعده.</div>' + hzBackBtn(); return; }
    if (ri >= pc.length) return hzRevDone();
    if (hzGate(hzVoice())) return;
    hzRevPiece();
  }
  function hzRevPiece() {
    var z = HZM, c = z.pc[z.pi], root = document.getElementById("hzWork"), N = load("talqin", { n: 3 }).n || 3;
    root.innerHTML = ""; document.getElementById("hzMsg").innerHTML = "";
    hzLabel2(z, null, c); hzLap("rv", true);
    z.rkEnd = 0;
    z.tq = tqSteps(root, c[0], c[1], c[2], N, { strict: true, cue: true, remind: hzRemind("rev"), jump: true, hint: "سمّع الموضع من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت».", onFinish: hzRevOnPiece, onObject: hzRevOnObject, objLeft: function () { return 2 - ((load("hzProg", null).day || {}).rfix || 0); } });
    z.tq.go(3);
    if (hzPgWant(z)) hzPgOpen();
  }
  function hzRevNext() { var z = HZM; player.stop(); if (z.pi >= z.pc.length - 1) return; z.pi++; z.noAuto = 0; hzRevPiece(); window.scrollTo(0, 0); }
  function hzRevOnPiece(r, fx) {
    hzLap("rv");
    var z = HZM, p = load("hzProg", null), D = p.day, bt = document.getElementById("tqBtns");
    z.res.push(r); D.rr = z.res.slice(); D.ri = z.pi + 1; save("hzProg", p);
    if (bt) bt.hidden = true;
    hzFixLbl(fx, 2 - (D.rfix || 0));
    if (z.pi < z.pc.length - 1 && !z.rkEnd) return hzMidMsg(r, "nextrv");   // the 3rd «ذكِّرني» ends the review as a failed one
    hzRevDone();
  }
  function hzRevOnObject(r) {   // «قرأت بشكل صحيح»: this piece's result is replaced; the count is for the whole review (no engine verdict here)
    var z = HZM, p = load("hzProg", null), D = p.day;
    if ((D.rfix || 0) >= 2) return;
    D.rfix = (D.rfix || 0) + 1; z.res[z.res.length - 1] = r; D.rr = z.res.slice(); save("hzProg", p);
    hzFixLbl(document.getElementById("htFix"), 2 - D.rfix);
    if (z.pi < z.pc.length - 1) hzMidMsg(r, "nextrv"); else hzRevDone();
  }
  function hzRevDone() {   // the last piece: one score for the review, exactly like the mushaf ward test; HZP.reviewResult decides what it opens (C12)
    var z = HZM, p = load("hzProg", null), A = hzAcc(z.res), all = z.res.length > 0 && !z.rkEnd && z.res.every(function (r) { return r.score >= HZ_PASS; }), k0 = HZK, h, W, bad = -1;
    z.res.forEach(function (r, i) { if (bad < 0 && (r.score < HZ_PASS || (z.rkEnd && i === z.res.length - 1))) bad = i; });
    if (p.day.ad && !p.day.adr) { p.day.adr = 1; p.day.ad.forEach(function (id) { p = HZP.adoptResult(p, id).prog; }); }   // tested today (whatever the score): in the scope, the ledger schedules it
    if (p.day.revOk === 0 && p.revFail > 0) p.revFail--;   // an objection runs this again: the failed review counts once
    if (p.day.revOk !== 1) p = HZP.reviewResult(p, hzTodayN(), all).prog;
    p.day.s[2] = 1; p.day.ri = z.pc.length; p.day.rr = z.res.slice();
    p = HZP.sardDone(p, hzTodayN()).prog; save("hzProg", p);   // C25: the sard pointer moves on once the review is settled (idempotent per day)
    hzPendSet("rev", A, []); if ((p.day.rfix || 0) >= 2) hzPendFlush();   // an objection replaces this pend; written once when settled
    p = hzOpenDay(load("hzProg", null), true);   // the kind of the day follows the engine: an instalment day opens its quarter page, a lifted lock opens the portion
    W = p.w && p.w.d === p.day.d ? p.w : null;
    h = '<div class="hz-note ok">' + hzPct(A.p) + (hzEn() ? ": today's review is complete." : ": اكتملت مراجعة اليوم.") + "</div>";
    if (k0 === "inst" && all && W) h += '<div class="hz-note hz-sheikh">' + (hzEn() ? "You mastered the review, so a new quarter page is open." : "أتقنتَ المراجعة، فُتح لك ربع وجه جديد.") + "</div>";
    else if (k0 === "lockNew" && all && W) h += '<div class="hz-note hz-sheikh">' + (hzEn() ? "You mastered the review, so new memorisation is unlocked and today's portion is open." : "أتقنتَ المراجعة، فرُفع قفل الجديد وفُتح لك ورد اليوم.") + "</div>";
    if (!all && bad >= 0) {   // the passage that failed: «٧٤٪ في الربع ١٢. لن نأخذ جديدًا اليوم؛ القديم أولى. أعد قراءته، وغدًا نحاول.»
      var pn = hzPieceName(z.pc[bad]);
      h += '<div class="hz-note warn hz-sheikh">' + hzPct(z.res[bad].score) + (hzEn() ? " in " : " في ") + pn + ". " + (k0 === "inst" ? "لن نأخذ جديدًا اليوم؛ القديم أولى. " : "") + "أعد قراءته، وغدًا نحاول.</div>" +
        '<button type="button" class="hz-btn block" data-a="rdpc" data-v="' + bad + '">' + (hzEn() ? "Read " : "اقرأ ") + pn + "</button>" + (k0 === "inst" ? '<button type="button" class="hz-btn ghost block" data-a="stback">إلى المتشابهات</button>' : hzBackBtn());
    } else h += hzBackBtn();
    document.getElementById("hzMsg").innerHTML = h;
  }
  // ----- C6: the gate («البوابة») -----
  // After an absence (p.gateOwed) the majlis starts with a random test of 3 passages from what the programme has passed (the hist rows whose p >= the mastery
  // level), each a run of 3 ayat, split per surah. Fixed once a day in p.day.gp (passages of pieces [s, a, b]); p.day.gi = the next piece, gr = the results,
  // gfix = objections used (max 2 for the whole gate), gs = the score. HZP.gateResult decides: pass opens the portion, fail = review only and the gate again tomorrow.
  function hzAyRun(a, b) {
    var x = a.split(":").map(Number), y = b.split(":").map(Number), r = [], s, i, e;
    for (s = x[0]; s <= y[0]; s++) { e = s === y[0] ? y[1] : Q.s[s - 1][3]; for (i = s === x[0] ? x[1] : 1; i <= e; i++) r.push([s, i]); }
    return r;
  }
  function hzGateList(p) {
    var h = p.hist || [], rows = h.filter(function (r) { return r.a && r.p != null && r.p >= p.pass; }), out = [], seen = {};
    if (!rows.length) rows = h.filter(function (r) { return r.a; });
    rows = rows.filter(function (r) { var k = r.a + "-" + r.b; if (seen[k]) return false; seen[k] = 1; return true; });
    while (out.length < 3 && rows.length) {
      var r = rows.splice(Math.floor(Math.random() * rows.length), 1)[0], ks = hzAyRun(r.a, r.b), s0 = Math.floor(Math.random() * Math.max(1, ks.length - 2)), pcs = [];
      ks.slice(s0, s0 + 3).forEach(function (k) { var l = pcs[pcs.length - 1]; if (l && l[0] === k[0] && l[2] + 1 === k[1]) l[2] = k[1]; else pcs.push([k[0], k[1], k[1]]); });
      out.push(pcs);
    }
    return out;
  }
  function hzGtFlat(D) {   // the passages as one list of pieces, pn = the passage of each piece
    var pc = [], pn = [];
    D.gp.forEach(function (g, i) { g.forEach(function (c) { pc.push(c); pn.push(i); }); });
    return { pc: pc, pn: pn };
  }
  function hzGt() {
    var p = load("hzProg", null), D, F, gi;
    if (!p || HZK !== "gate" || !p.day || p.day.gate) return showHzProg();
    D = p.day;
    if (!D.gp) { D.gp = hzGateList(p); D.gi = 0; D.gr = []; D.gfix = 0; save("hzProg", p); }
    if (!D.gp.length) { var o0 = HZP.gateResult(p, hzTodayN(), 100); o0.prog.day.gs = 100; save("hzProg", o0.prog); return showHzProg(); }   // nothing to test (no passed row left)
    F = hzGtFlat(D); gi = Math.min(D.gi || 0, F.pc.length);
    HZM = { k: "gate", pc: F.pc, pn: F.pn, np: D.gp.length, pi: gi, res: (D.gr || []).slice(0, gi) };
    hzFrame("البوابة", true);
    if (gi >= F.pc.length) return hzGtDone();
    if (hzGate(hzVoice())) return;
    hzGtPiece();
  }
  function hzGtPiece() {
    var z = HZM, c = z.pc[z.pi], root = document.getElementById("hzWork"), N = load("talqin", { n: 3 }).n || 3;
    root.innerHTML = ""; document.getElementById("hzMsg").innerHTML = "";
    hzLabel2(z, null, c);
    z.rkEnd = 0;
    z.tq = tqSteps(root, c[0], c[1], c[2], N, { strict: true, cue: true, remind: hzRemind("gate"), hint: "سمّع الموضع من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت».", onFinish: hzGtOnPiece, onObject: hzGtOnObject, objLeft: function () { return 2 - ((load("hzProg", null).day || {}).gfix || 0); } });
    z.tq.go(3);
    if (hzPgWant(z)) hzPgOpen();
  }
  function hzGtNext() { var z = HZM; player.stop(); if (!z || z.k !== "gate" || z.pi >= z.pc.length - 1) return; z.pi++; z.noAuto = 0; hzGtPiece(); window.scrollTo(0, 0); }
  function hzGtOnPiece(r, fx) {
    var z = HZM, p = load("hzProg", null), D = p.day, bt = document.getElementById("tqBtns");
    z.res.push(r); D.gr = z.res.slice(); D.gi = z.pi + 1; save("hzProg", p);
    if (bt) bt.hidden = true;
    hzFixLbl(fx, 2 - (D.gfix || 0));
    if (z.pi < z.pc.length - 1) return hzMidMsg(r, "nextgt");
    hzGtDone();
  }
  function hzGtOnObject(r) {   // «قرأت بشكل صحيح»: this piece's result is replaced; max 2 for the whole gate
    var z = HZM, p = load("hzProg", null), D = p.day;
    if ((D.gfix || 0) >= 2 || D.gate === "pass") return;
    D.gfix = (D.gfix || 0) + 1; z.res[z.res.length - 1] = r; D.gr = z.res.slice(); save("hzProg", p);
    hzFixLbl(document.getElementById("htFix"), 2 - D.gfix);
    if (z.pi < z.pc.length - 1) hzMidMsg(r, "nextgt"); else hzGtDone(true);
  }
  // C12: the gate's score is a pend like the portion's: after a fail the last piece's objection (max 2) can still change it, so hzRecord is written once, when
  // the verdict is final (a pass, the objections used up, or leaving the gate). obj = this is that objection: the engine decides again.
  function hzGtDone(obj) {
    var z = HZM, p = load("hzProg", null), A = hzAcc(z.res), o, en = hzEn(), pc = hzPct(A.p), h, ok, fx = document.getElementById("htFix");
    if (p.day.gate && !obj) return showHzProg();
    if (!obj) { hzPendFlush(); p = load("hzProg", null); }   // C11: an older pending attempt is never lost (p reloaded: the flush removed day.pend)
    else p.day.gate = 0;   // the objection re-opens the verdict: gateResult decides again with the new score (gateOwed and the half portion were not touched by a fail)
    o = HZP.gateResult(p, hzTodayN(), A.p); ok = o.events.indexOf("gatePass") >= 0;
    o.prog.day.gs = A.p; o.prog.day.gi = z.pc.length; o.prog.day.gr = z.res.slice(); save("hzProg", o.prog);
    hzPendSet("rev", A, []); if (ok || (o.prog.day.gfix || 0) >= 2) hzPendFlush();
    hzOpenDay(load("hzProg", null), true);   // a pass opens today's portion (the kind becomes normal); a fail makes the day review-only
    if (fx && (ok || (o.prog.day.gfix || 0) >= 2)) fx.hidden = true;
    if (ok) h = '<div class="hz-note ok">' + (en ? "You passed the gate with " + pc + (HZK === "normal" ? ". Today's portion is open." : ".") : "اجتزت البوابة بنسبة " + pc + (HZK === "normal" ? ". فُتح لك ورد اليوم." : ".")) + "</div>";
    else h = '<div class="hz-note warn">' + (en ? "You did not reach " + hzPct(o.prog.pass) + ". Today's session is review only, and the gate repeats tomorrow." : "لم تبلغ " + hzPct(o.prog.pass) + ". مجلس اليوم مراجعة فقط، والبوابة تتكرر غدًا.") + "</div>";
    document.getElementById("hzLbl").textContent = "";
    if (!ok && (o.prog.day.gfix || 0) < 2) { var gb = document.getElementById("tqBtns"); if (gb) gb.hidden = true; }   // a fail with objections left keeps the text and «قرأت بشكل صحيح»
    else document.getElementById("hzWork").innerHTML = "";
    document.getElementById("hzMsg").innerHTML = h + hzBackBtn();
  }
  function hzEnd(p) {   // the majlis ends (after the verses station, or when it is skipped): the engine moves cur after a pass and writes the hist row
    var D = p.day, W = p.w && p.w.d === D.d ? p.w : null, o = HZP.endMajlis(p, hzTodayN(), { mutSlips: D.ms || [], mut: D.mo ? { ok: D.mo[0], n: D.mo[1] } : undefined, revOver: !!D.rl, ts: hzTs(D, W) || undefined }, window.ED_KFGQPC.p, hzKnown());
    if (o.events.indexOf("dayDone") < 0) { o.prog.day.pr = hzPraiseKey(D, W); o.prog.day.pv = o.prog.prv = hzPickWord(o.prog.day.pr, p.prv); hzSumWrite(o.prog); }   // C7: the sheikh's sentence is chosen once, so it is the same after a reload; C12: the next majlis's line for the hub
    var sd = o.events.indexOf("stepDown") >= 0, su = o.events.indexOf("stepUp") >= 0;
    if (sd || su) o.prog.sn = { k: sd ? "d" : "u", r: D.revOk === 0 ? "f" : "o" };
    else if (o.events.indexOf("bgUp") >= 0) o.prog.sn = { k: "b" };   // C22 (Q3): the beginner's portion grew by a quarter page   // C12: «الجديد يتنفس» tells the student on the home until «أكمل»
    save("hzProg", o.prog); hzBadges(o.badges); syncAlarms(); return o;
  }
  // C7: the programme's badges go into q.rewards.got (once each) and the last new one is celebrated
  function hzBadges(ids) {
    var r = rewards(), fresh = [];
    ids.forEach(function (id) { if (r.got.indexOf(id) < 0) { r.got.push(id); BADGES.forEach(function (b) { if (b[0] === id) fresh.push(b); }); } });
    if (fresh.length) { save("rewards", r); celebrate(fresh[fresh.length - 1]); }
  }
  function hzPraiseKey(D, W) {
    var ev = D.ev || [];
    if (D.gate === "pass" && ev.indexOf("gateOwed") >= 0) return "gate";
    if (W && W.ok) return W.passTry === 1 ? (W.passP >= 95 ? "first" : "first2") : "later";
    if (W && W.closed) return "closed";
    if (D.gate === "fail") return "gateF";
    return "rev";
  }
  // C20 (Q10): the sheikh's word by level (m = mastered, n = near, h = struggled or unfinished), three wordings each, neutral address (no gender is stored).
  // The pick is made once in hzEnd (day.pv = «level:index», also kept as p.prv) so a reload shows the same one and two sessions in a row never share a wording.
  var HZ_WORDS = {
    m: [["بارك الله في جهدك، هذا إتقانٌ يُفرح.", "May Allah bless your effort. This is a firm hold."], ["ثبّت الله حفظك في الصدر، ويُبنى عليه ما بعده.", "May Allah keep it steady in your heart. You can build on it."], ["حفظٌ راسخ، والمداومة عليه خير.", "A solid memorisation. Keeping it up is the best path."]],
    n: [["الحفظ يكتمل بالتكرار، وقد ثبت بإذن الله.", "Memorisation grows with repetition, and this one has held."], ["المثابرة تثمر، والتكرار طريق الإتقان.", "Persistence pays off; repetition is the road to mastery."], ["خطوة صحيحة، وما بعدها أيسر بعون الله.", "A right step, and the next ones come easier, God willing."]],
    h: [["الحفظ يشتد بالإعادة، وغدًا أيسر بإذن الله.", "Memorisation firms up with repetition, and tomorrow is easier, God willing."], ["الصبر مع القرآن أجر، وكل محاولة تُكتب.", "Patience with the Quran earns reward, and every attempt is written."], ["ما تعثّر اليوم يثبت غدًا بالمراجعة، فلا داعي للحزن.", "What slipped today settles tomorrow through review; no need to be sad."]]
  };
  function hzPickWord(k, prv) {
    var l = { first: "m", first2: "m", later: "n", gate: "n", rev: "n" }[k] || "h", ok = [0, 1, 2].filter(function (i) { return l + ":" + i !== prv; });
    return l + ":" + ok[Math.floor(Math.random() * ok.length)];
  }
  function hzWord(pv) {
    var x = (pv || "").split(":"), w = HZ_WORDS[x[0]] && HZ_WORDS[x[0]][+x[1]];
    return w ? w[hzEn() ? 1 : 0] : "";
  }
  function hzPraise(p) {   // the sentence of the finished majlis, tied to what happened in it
    var D = p.day || {}, W = p.w && p.w.d === D.d ? p.w : null, k = D.pr, en = hzEn(), t;
    if (!k || ((k === "first" || k === "first2" || k === "later") && !W)) return "";
    if (k === "first") return en ? "On the first attempt, at " + hzPct(W.passP) + ". Mashallah." : "من أول محاولة بإتقان " + hzPct(W.passP) + "، ما شاء الله.";
    if (k === "first2") return en ? "You passed the portion on the first attempt, at " + hzPct(W.passP) + ". Well done." : "اجتزت الورد من أول محاولة بإتقان " + hzPct(W.passP) + "، أحسنت.";
    if (k === "later") { t = W.passTry === 2 ? ["second", "الثانية"] : ["third", "الثالثة"]; return en ? "You held the portion on the " + t[0] + " attempt. Well done." : "ثبتّ الورد في المحاولة " + t[1] + "، أحسنت."; }
    return { gate: "رجعت بعد غياب واجتزت البوابة، بارك الله فيك.", gateF: "أتممتَ المراجعة، وغدًا محاولة جديدة للبوابة.", closed: "لا بأس، نعيده غدًا من الاستماع.", rev: "المراجعة اليوم حفظٌ للغد." }[k] || "";
  }
  // C7: the share of the plan's pages that have passed: the hist rows whose portion lies before cur (cur moves only after a pass), over those and what is left
  function hzRing(p, known) {
    if (p.nn) {   // C22: a placement-only plan has no pages to pass: the ring is the share of the declared units already tested
      var ad = p.adopt || [], dn = ad.filter(function (e) { return e.st === "in"; }).length;
      return { done: dn, total: ad.length, pct: ad.length ? Math.round(100 * dn / ad.length) : 100 };
    }
    var pg = window.ED_KFGQPC.p, seen = {}, done = 0, rest = 0, cur = p.cur ? p.cur.split(":").map(Number) : null;
    (p.hist || []).forEach(function (r) {
      if (!r.a || !r.b || seen[r.a]) return;
      var b = r.b.split(":").map(Number);
      if (cur && (b[0] > cur[0] || (b[0] === cur[0] && b[1] >= cur[1]))) return;
      seen[r.a] = 1; done += HZP.calc({ from: r.a, to: r.b }, pg, "ward", 1, [0]).pages;
    });
    if (cur) rest = HZP.calc({ from: p.cur, to: p.to }, pg, "ward", 1, [0], { known: known }).pages;
    return { done: done, total: done + rest, pct: !cur ? 100 : done + rest > 0 ? Math.min(99, Math.round(100 * done / (done + rest))) : 0 };
  }
  window.hzRing = hzRing; window.hzPraise = hzPraise; window.hzPickWord = hzPickWord; window.hzWord = hzWord; window.hzSumWrite = hzSumWrite; window.syncAlarms = syncAlarms;   // QA
  function hzRingSvg(pct, sw) {   // on the floor around the rahl (the prototype's ring), drawn over the scene
    return '<ellipse cx="180" cy="131" rx="64" ry="15" fill="none" stroke="var(--line)" stroke-width="' + sw + '"/><ellipse class="hz-ringc" cx="180" cy="131" rx="64" ry="15" fill="none" stroke="var(--gold)" stroke-width="' + sw +
      '" stroke-linecap="' + (pct ? "round" : "butt") + '" pathLength="100" stroke-dasharray="' + pct + ' 100"/>';
  }
  function hzDoneScreen(p) {   // the plan is complete (st "end", endReason "complete"): the scene with the full ring, the badge, widen or start anew
    var ds = HZP.fromDay(hzTodayN()), pr = p.day && p.day.d === ds && p.day.done ? hzPraise(p) : "", bd = null;
    BADGES.forEach(function (b) { if (b[0] === "pend") bd = b; });
    titleEl.textContent = "المجلس";
    hzMount('<div class="hz-done"><svg class="hz-sc-e" viewBox="0 0 360 176" aria-hidden="true" focusable="false"><use href="#hz-scn" width="360" height="176"/>' + hzRingSvg(100, 3.5) + "</svg>" +
      '<p class="hz-big" role="status">ختمتَ المقدار كله. بارك الله لك فيه.</p><p class="hz-mute">' + hzLabel(p.from, p.to) + (hzEn() ? " · Passed 100% of the amount" : " · المجتاز ١٠٠٪ من المقدار") + "</p>" +
      (pr ? '<div class="hz-note hz-sheikh" role="status">' + pr + "</div>" : "") +
      (bd && p.badges && p.badges.pend ? '<div class="hz-note ok hz-bdg"><span class="rw-ic">' + ic("medal") + "</span><b>" + bd[1] + "</b><small>" + bd[2] + "</small></div>" : "") +
      '<div class="hz-row"><button type="button" class="hz-btn" data-a="amt">وسّع المقدار</button><button type="button" class="hz-btn ghost" data-a="newplan">خطة جديدة</button></div></div>');
  }
  // C7: the amount (design 2.6): a later end widens (a finished plan reopens), an earlier one narrows after a confirmation; the new completion date shows before saving
  function hzAmtOpen(p) {
    HZS = { step: "amt", f: p.from.split(":").map(Number), t: p.to.split(":").map(Number) };
    hzFlash = ""; hzSetup(); window.scrollTo(0, 0);
  }
  function hzAmtCalc(z, p) {   // {kind: "same" | "widen" | "narrow", r: the engine's answer, to}
    var to = z.t[0] + ":" + z.t[1], a = p.to.split(":").map(Number), later = z.t[0] > a[0] || (z.t[0] === a[0] && z.t[1] > a[1]), pg = window.ED_KFGQPC.p, known = hzKnown(), r;
    if (to === p.to) return { kind: "same", to: to };
    r = later ? HZP.widen(p, hzTodayN(), to, pg, known) : HZP.narrow(p, hzTodayN(), to, true, pg, known);
    return { kind: later ? "widen" : "narrow", r: r, to: to };
  }
  function hzAmtBody() {
    var z = HZS, p = load("hzProg", null), c = hzAmtCalc(z, p), en = hzEn(), bad = c.kind !== "same" && c.r.err, h;
    h = '<span class="hz-lbl">آخر آية في المقدار</span><div class="hz-pair"><select class="input" data-c="t0" aria-label="إلى السورة">' + hzOpts(1, 114, z.t[0], function (i) { return ar(i) + ". " + Q.s[i - 1][0]; }) +
      '</select><select class="input" data-c="t1" aria-label="إلى الآية">' + hzOpts(1, Q.s[z.t[0] - 1][3], z.t[1], function (i) { return "الآية " + ar(i); }) + "</select></div>";
    if (c.kind === "same") h += '<div class="hz-info">' + (en ? "Current amount: " : "المقدار الحالي: ") + hzLabel(p.from, p.to) + "</div>";
    else if (bad) h += '<div class="hz-note warn hz-sheikh" role="alert">لا يمكن أن تسبق آخر آية أول آية في المقدار.</div>';
    else {
      h += '<div class="hz-info" aria-live="polite">' + hzLabel(p.from, c.to) + "<br>" + (c.r.end ? (en ? "Expected completion after the change: " : "الختم المتوقع بعد التغيير: ") + hzFmt(c.r.end) : en ? "The amount is complete with this change." : "يكتمل المقدار بهذا التغيير.") + "</div>";
      if (c.kind === "narrow") h += '<div class="hz-note">ما حفظته خارج المقدار يبقى في سجل الحفظ والخريطة.</div>';
    }
    return h + '<div class="hz-nav"><button type="button" class="hz-btn ghost" data-a="editx">رجوع</button><button type="button" class="hz-btn" data-a="amtsave"' + (c.kind === "same" || bad ? " disabled" : "") + ">حفظ المقدار</button></div>";
  }
  function hzAmtSave() {
    var z = HZS, p = load("hzProg", null), c = z && z.step === "amt" && p ? hzAmtCalc(z, p) : null;
    if (!c || c.kind === "same" || c.r.err) return;
    var go = function () {
      var np = c.r.prog;
      if (c.kind === "narrow" && !np.cur && np.st !== "end") { np.st = "end"; np.endReason = "complete"; if (!np.badges.pend) np.badges.pend = HZP.fromDay(hzTodayN()); }   // the new end lies behind what was passed: the amount is complete
      save("hzProg", np); if (np.st === "end") hzBadges(["pend"]);
      syncAlarms(); HZS = null;
      if (np.st === "end") return showHzProg();
      hzPlanOpen = true; hzHome(hzOpenDay(np));
    };
    if (c.kind === "narrow") askYes("تضييق المقدار؟ ما حفظته خارج المقدار يبقى في سجل الحفظ والخريطة.", go, "ضيّق المقدار", true); else go();
  }
  function hzMut() {
    var p = load("hzProg", null);
    if (!hzCan(p, "mut")) return showHzProg();
    HZM = { k: "mut" };
    hzFrame("المتشابهات", false);
    document.getElementById("hzWork").innerHTML = '<p class="hint">جارٍ التحميل…</p>';
    need("mut", "mutashabihat.js", function () {
      if (!HZM || HZM.k !== "mut" || !document.getElementById("hzWork")) return;
      if (!window.MUTASH) { document.getElementById("hzWork").innerHTML = '<div class="hz-note warn" role="alert">تعذّر تحميل المتشابهات، تحقّق من الاتصال وحاول مرة أخرى.</div>'; return; }
      var inS = mutScopeFn({ m: "mine" }), pool = mutPool(inS);
      HZM.inS = inS; HZM.pool = pool;
      if (inS.empty || pool.length < 3) return hzMutSkip();
      hzMutQ();
    });
  }
  function hzMutSkip() {   // fewer than three pairs among what is memorised: the station is skipped and the day ends, no penalty
    var p = load("hzProg", null);
    if (!hzCan(p, "mut")) return showHzProg();
    p.day.s[3] = 2; hzEnd(p);
    document.getElementById("hzLbl").textContent = "";
    document.getElementById("hzWork").innerHTML = '<div class="hz-note">تُتخطّى هذه المحطة: المتشابهات في محفوظك أقل من ثلاثة أزواج.</div>' + hzBackBtn();
  }
  function hzMutNext(D) {   // a random question about an ayah not asked today (the retry of mutNext: some ayat cannot make a question)
    var ks = HZM.pool.filter(function (k) { return (D.mk || []).indexOf(k) < 0; }), q;
    for (var t = 0; t < 60 && ks.length; t++) { q = mutBuild(ks.splice(Math.floor(Math.random() * ks.length), 1)[0], HZM.inS); if (q) return q; }
    return null;
  }
  function hzMutQ() {
    var z = HZM, p = load("hzProg", null), D = p && p.day, n, q, root;
    if (!z || z.k !== "mut" || !z.pool || !hzCan(p, "mut")) return showHzProg();
    n = D.mi || 0; root = document.getElementById("hzWork"); mtvOff();
    if (n >= 3) { document.getElementById("hzLbl").textContent = ""; root.innerHTML = ""; return hzMutFin(); }
    q = hzMutNext(D);
    if (!q) { if (n) { root.innerHTML = ""; return hzMutFin(); } return hzMutSkip(); }
    D.mk = (D.mk || []).concat([q.k]); save("hzProg", p);
    z.q = q; z.ans = false;
    document.getElementById("hzLbl").textContent = hzEn() ? "Question " + (n + 1) + " of 3" : "السؤال " + ar(n + 1) + " من " + ar(3);
    document.getElementById("hzMsg").innerHTML = "";
    root.innerHTML = '<p class="hint">أكمل هذه الآية: اختر التكملة، أو سمّعها بالصوت.</p>' + mutQHtml(q) +
      (window.ReciteBridge ? '<button type="button" class="continue ht-mic" id="hzMtMic">' + ic("mic") + " سمّع التكملة</button>" : "") + '<div id="hzMtRes"></div>';
    function pick(i) {
      if (z.ans || HZM !== z) return; z.ans = true; q.done = 1; mtvOff();
      var o = q.opts[i], ok = !!o.ok, p2 = load("hzProg", null), D2 = p2.day, mo = D2.mo || [0, 0], last;
      D2.mo = [mo[0] + (ok ? 1 : 0), mo[1] + 1]; D2.mi = n + 1; last = D2.mi >= 3;
      if (!ok) { D2.ms = D2.ms || []; if (D2.ms.indexOf(q.k) < 0) D2.ms.push(q.k); }
      save("hzProg", p2);
      mutReveal(root, q, i);
      var mb = document.getElementById("hzMtMic"); if (mb) mb.hidden = true;
      document.getElementById("hzMtRes").innerHTML = '<div class="hz-note ' + (ok ? "ok" : "warn") + '">' + (ok ? "<b>صح</b>ما شاء الله" : "<b>خطأ</b>هذه تكملة سورة " + Q.s[o.v[0] - 1][0] + " · الآية " + ar(o.v[1])) +
        '<span class="ay-text mt-full" lang="ar">' + esc(Q.t[q.s - 1][q.a - 1]) + ' <span class="ayah-no">﴿' + ar(q.a) + "﴾</span></span></div>";
      document.getElementById("hzMsg").innerHTML = '<button type="button" class="hz-btn block" data-a="' + (last ? "mtend" : "mtnext") + '">' + (last ? "إنهاء المجلس" : "السؤال التالي") + "</button>";
    }
    root.querySelectorAll(".mt-ch").forEach(function (b) { b.onclick = function () { pick(+b.dataset.i); }; });
    var mb2 = document.getElementById("hzMtMic");
    if (mb2) mb2.onclick = function () {   // the voice answer: the same mtv mechanism as «اختبار المتشابهات» (window.onRecite matches the heard words to the choices)
      if (mtv.on) { var L0 = mtv.last; mtvOff(); mtv.stopAt = Date.now(); if (L0 && L0.ok) pick(L0.best); else toast("غير واضح، جرّب مرة أخرى"); return; }
      if (z.ans) return;
      if (!micGate(function () { mb2.click(); })) return;
      reciteStop(); player.stop(); if (htv.on) { htv.on = false; Mic.stop(); }
      mtv = { on: true, btn: mb2, pick: pick, q: q, last: null };
      Mic.start(); mb2.classList.add("rec"); mb2.innerHTML = ic("astop") + " إيقاف";
    };
  }
  function hzMutFin() {   // three answered but the day not ended yet (the screen was left): the score and the end button
    var D = (load("hzProg", null).day) || {}, mo = D.mo || [0, 0];
    document.getElementById("hzWork").innerHTML = '<div class="hz-note ok">' + (hzEn() ? mo[0] + " of " + mo[1] + " right" : "صح " + ar(mo[0]) + " من " + ar(mo[1])) + '</div><button type="button" class="hz-btn block" data-a="mtend">إنهاء المجلس</button>';
  }
  function hzMutEnd() {
    var p = load("hzProg", null);
    if (!p || !p.day || p.day.done || !p.day.s[2]) return showHzProg();
    if (!p.day.s[3]) p.day.s[3] = 1;
    mtvOff(); var eo = hzEnd(p); if (eo.prog.st === "end" && eo.prog.endReason === "complete") hzDoneScreen(eo.prog); else hzHome(eo.prog);
    window.scrollTo(0, 0);
  }
  // ---- C26c1: the diagnostic session runner (one-time test that MEASURES; the answers wait in p.dg.ans for HZP.diagResult in C26c2) ----
  function hzQState(p) { return p && (HZM && HZM.k === "pt" ? p.ptq : p.dg); }   // C27b: the question runner serves the diagnostic (p.dg) and the periodic test (p.ptq)
  function hzDgCfg(all) {   // the memorised scope: juzAyat {juz: [ayah keys in mushaf order]} + the mutashabihat pairs inside it
    var p = load("hzProg", null), K = hzKnown(), cnt = {}, ja = {}, js = [], s, a, j, pairs = [];
    for (s = 1; s <= 114; s++) for (a = 1; a <= Q.s[s - 1][3]; a++) if (K[s + ":" + a]) { j = juzOf(s, a); cnt[j] = (cnt[j] || 0) + 1; }
    js = !all && p && p.dj && p.dj.length ? p.dj.slice() : Object.keys(cnt).filter(function (x) { return cnt[x] >= 5; }).map(Number);
    js.forEach(function (x) { ja[x] = []; });
    for (s = 1; s <= 114; s++) for (a = 1; a <= Q.s[s - 1][3]; a++) if (K[s + ":" + a] && ja[juzOf(s, a)]) ja[juzOf(s, a)].push(s + ":" + a);
    if (window.MUTASH) {   // the pairs whose ayah is memorised (the declared juz' have no ledger, so mutScopeFn would see nothing there)
      pairs = mutPool(null).filter(function (k) { return K[k]; });
      if (pairs.length < 3) pairs = [];
    }
    return { juzAyat: ja, pairs: pairs };
  }
  function hzDg() {
    var p = load("hzProg", null);
    if (!p) return showHzProg();
    HZM = { k: "dg" };
    hzFrame(hzEn() ? "Diagnostic test" : "اختبار التشخيص", true);
    document.getElementById("hzWork").innerHTML = '<p class="hint">جارٍ التحميل…</p>';
    need("mut", "mutashabihat.js", function () {
      var root = document.getElementById("hzWork"), p2 = load("hzProg", null), pl;
      if (!HZM || HZM.k !== "dg" || !root) return;
      if (p2.dg && p2.dg.done) return hzDgResults();   // C26c2: a finished diagnostic reopens as its results
      if (!p2.dg) {
        pl = HZP.diagPlan(hzDgCfg(), Math.random).sessions;
        if (!pl.length) { root.innerHTML = '<div class="hz-note warn" role="alert">' + (hzEn() ? "There is not enough memorised material for the diagnostic yet." : "لا يوجد محفوظ كافٍ لإجراء التشخيص بعد.") + "</div>" + hzBackBtn(); return; }
        p2.dg = { plan: pl, si: 0, qi: 0, ans: [], t0: Math.floor(Date.now() / 1000) }; save("hzProg", p2);
      }
      hzDgQ();
    });
  }
  function hzDgNext() {   // «السؤال التالي» / «أكمل الآن»: past the end of a majlis the next one opens
    var p = load("hzProg", null), d = hzQState(p);
    if (!d) return showHzProg();
    if (!d.done && d.qi >= d.plan[d.si].length && d.si < d.plan.length - 1) { d.si++; d.qi = 0; save("hzProg", p); }
    hzDgQ();
  }
  function hzDgCommit(z, rec) {   // one answer: written at once (closing the app resumes at the next question)
    var p = load("hzProg", null), d = hzQState(p);
    if (!d || z.fin) return false;
    z.fin = true; if (rec) d.ans.push(rec); d.qi++; save("hzProg", p); return true;
  }
  function hzDgQ() {
    var p = load("hzProg", null), d = hzQState(p), root = document.getElementById("hzWork"), z = HZM, sess, it, N = 0, n = 0, i, k, s, a, b, q, en = hzEn();
    if (!d || !root || !z || (z.k !== "dg" && z.k !== "pt")) return showHzProg();
    mtvOff(); player.stop(); root.innerHTML = ""; document.getElementById("hzMsg").innerHTML = ""; hzPgMp(null);
    d.plan.forEach(function (x, j) { N += x.length; if (j < d.si) n += x.length; });
    sess = d.plan[d.si];
    if (d.qi >= sess.length) {
      document.getElementById("hzLbl").textContent = "";
      if (d.si < d.plan.length - 1) {
        root.innerHTML = '<div class="hz-note ok">' + (en ? "The first diagnostic session is over; continue tomorrow or now." : "انتهى مجلس التشخيص الأول؛ أكمل غدًا أو الآن.") + '</div><button type="button" class="hz-btn block" data-a="dgcont">' + (en ? "Continue now" : "أكمل الآن") + "</button>" + hzBackBtn();
        return;
      }
      return z.k === "pt" ? hzPtEnd() : hzDgResults();
    }
    it = sess[d.qi]; z.fin = false; z.q = null;
    document.getElementById("hzLbl").textContent = (z.h ? z.h + (en ? " · " : "، ") : "") + (en ? "Question " + (n + d.qi + 1) + " of " + N : "السؤال " + ar(n + d.qi + 1) + " من " + ar(N));
    function skip() { d.qi++; save("hzProg", p); hzDgQ(); }
    if (it.t === "mut") {
      q = mutBuild(it.k, null);
      if (!q) return skip();
      z.q = q;
      root.innerHTML = '<p class="hint">أكمل هذه الآية: اختر التكملة، أو سمّعها بالصوت.</p>' + mutQHtml(q) +
        (window.ReciteBridge ? '<button type="button" class="continue ht-mic" id="hzMtMic">' + ic("mic") + " سمّع التكملة</button>" : "") + '<div id="hzMtRes"></div>';
      var pick = function (i2) {
        if (z.fin || HZM !== z) return; mtvOff();
        var o = q.opts[i2], ok = !!o.ok;
        if (!hzDgCommit(z, { t: "mut", k: it.k, ok: ok ? 1 : 0 })) return;
        mutReveal(root, q, i2);
        var mb = document.getElementById("hzMtMic"); if (mb) mb.hidden = true;
        document.getElementById("hzMtRes").innerHTML = '<div class="hz-note"><span class="ay-text mt-full" lang="ar">' + esc(Q.t[q.s - 1][q.a - 1]) + ' <span class="ayah-no">﴿' + ar(q.a) + "﴾</span></span></div>";
        document.getElementById("hzMsg").innerHTML = '<button type="button" class="hz-btn block" data-a="dgnext">' + (en ? "Next question" : "السؤال التالي") + "</button>";
      };
      root.querySelectorAll(".mt-ch").forEach(function (bt) { bt.onclick = function () { pick(+bt.dataset.i); }; });
      var mb2 = document.getElementById("hzMtMic");
      if (mb2) mb2.onclick = function () {
        if (mtv.on) { var L0 = mtv.last; mtvOff(); mtv.stopAt = Date.now(); if (L0 && L0.ok) pick(L0.best); else toast("غير واضح، جرّب مرة أخرى"); return; }
        if (z.fin) return;
        if (!micGate(function () { mb2.click(); })) return;
        reciteStop(); player.stop(); if (htv.on) { htv.on = false; Mic.stop(); }
        mtv = { on: true, btn: mb2, pick: pick, q: q, last: null };
        Mic.start(); mb2.classList.add("rec"); mb2.innerHTML = ic("astop") + " إيقاف";
      };
      return;
    }
    if (hzGate(hzVoice())) return;
    k = it.k.split(":"); s = +k[0]; a = +k[1];
    var listen = it.kind === "listen" && a > 1;
    b = listen ? a : Math.min(a + 2, Q.s[s - 1][3]);
    function ask() {   // the place itself: strict recitation, no verdict shown
      if (HZM !== z || !document.body.contains(root)) return;
      var N3 = load("talqin", { n: 3 }).n || 3, t0 = Date.now();
      root.innerHTML = '<p class="hint">' + (listen ? (en ? "Continue with the next ayah." : "أكمل الآية التالية.") : "") + " " + (en ? "Recite " + hzSn(s) + ", ayah " + a + (b > a ? " to " + b : "") : "سمّع من سورة " + hzSn(s) + " الآية " + ar(a) + (b > a ? " إلى " + ar(b) : "")) + "</p>";
      z.tq = tqSteps(root, s, a, b, N3, { strict: true, cue: true, hint: "سمّع الموضع من حفظك بالميكروفون. ما لم يُسمَع منك يُحسب خطأً، وفي النهاية اضغط «انتهيت».", onFinish: function (r) {
        var wn = 0, bt = document.getElementById("tqBtns"), y;
        for (y = a; y <= b; y++) wn += Q.t[s - 1][y - 1].split(" ").length;   // the place's size in pages from its words (~128 words a page): a page boundary inside a short place does not count as a whole page
        if (!hzDgCommit(z, { t: "place", j: it.j, k: it.k, u: hzUnitOf(s, a), score: r.score, sec: Math.min(120, Math.max(0, Math.round((Date.now() - t0) / 1000))), pages: +(wn / 128).toFixed(3) })) return;   // u: the weak queue (hzWeakQueue) knows units, not ayah keys
        if (bt) bt.hidden = true;
        document.getElementById("hzMsg").innerHTML = '<p class="hz-note">' + hzPct(r.score) + '</p><button type="button" class="hz-btn block" data-a="dgnext">' + (en ? "Next question" : "السؤال التالي") + "</button>";
      } });
      z.tq.go(3);
    }
    if (listen) {
      root.innerHTML = '<p class="hint">' + (en ? "Listen to the passage, then continue it from memory." : "استمع إلى المقطع، ثم أكمل ما بعده من حفظك.") + "</p>" +
        '<button type="button" class="hz-btn ghost block" id="hzDgSkip">' + (en ? "Continue without listening" : "أكمل دون استماع") + "</button>";   // no audio (offline, a failed download): the question must not hang
      var a0 = Math.max(1, a - 2), asked = false, once = function () { if (asked) return; asked = true; player.stop(); ask(); };
      document.getElementById("hzDgSkip").onclick = once;
      player.playRange(s, a0, a - 1, 1, once, null, once);
    } else ask();
  }
  // ---- C27b: the periodic test (HZP.ptDue / ptPlan / ptStart / ptResult): the first station of its day, like the gate; the questions run on the diagnostic runner (p.ptq) ----
  function hzPt() {
    var p = load("hzProg", null), en = hzEn();
    if (!p || HZK !== "ptest" || !p.day || p.day.pt) return showHzProg();
    HZM = { k: "pt" };
    hzFrame(en ? "Periodic test" : "الاختبار الدوري", true);
    document.getElementById("hzWork").innerHTML = '<p class="hint">جارٍ التحميل…</p>';
    need("mut", "mutashabihat.js", function () {
      var root = document.getElementById("hzWork"), p2 = load("hzProg", null), du = p2 && hzPtDueOf(p2), cfg, c, js, best = 0, pl;
      if (!HZM || HZM.k !== "pt" || !root || !du) return;
      HZM.h = du.why === "cyc" ? (en ? "Sard cycle test" : "اختبار دورة السرد") : (en ? "Juz' " + du.j + " test" : "اختبار الجزء " + ar(du.j));
      if (!p2.ptq) {
        c = hzDgCfg(true); cfg = { juzAyat: c.juzAyat, pairs: c.pairs, last: du.j };
        if (du.why === "cyc") { js = Object.keys(c.juzAyat); js.forEach(function (j) { if (c.juzAyat[j].length > best) { best = c.juzAyat[j].length; cfg.last = +j; } }); }
        pl = HZP.ptPlan(cfg, Math.random);
        if (!pl.items.length) { root.innerHTML = '<div class="hz-note warn" role="alert">' + (en ? "There is not enough memorised material for the test yet." : "لا يوجد محفوظ كافٍ لإجراء الاختبار بعد.") + "</div>" + hzBackBtn(); return; }
        p2 = HZP.ptStart(p2, du, hzTodayN()).prog; p2.ptq = { plan: pl.sessions, si: 0, qi: 0, ans: [], t0: Math.floor(Date.now() / 1000) }; save("hzProg", p2);
      }
      hzDgQ();
    });
  }
  function hzPtEnd() {
    var p = load("hzProg", null), root = document.getElementById("hzWork"), en = hzEn(), r, q, R, h, wm = [];
    if (!p || !p.ptq || !root) return showHzProg();
    r = HZP.ptResult(p, p.ptq.ans, hzTodayN()); q = r.prog;
    if (!r.res) { delete q.ptq; save("hzProg", q); return showHzProg(); }
    R = r.res; wm = p.ptq.ans.filter(function (a) { return a.t === "mut" && !a.ok; }).map(function (a) { return a.k; });
    q.mutDue = (q.mutDue || []).slice(); wm.forEach(function (k) { if (q.mutDue.indexOf(k) < 0) q.mutDue.push(k); });   // wrong look-alikes come back in the next review, as after the diagnostic
    delete q.ptq; q.day = q.day || {}; q.day.pt = R.passed ? "pass" : "fail"; q.day.ps = R.score || 0; save("hzProg", q);
    hzOpenDay(load("hzProg", null), true);   // a pass opens today's portion (the kind becomes normal); a fail makes the day review-only
    document.getElementById("hzLbl").textContent = ""; document.getElementById("hzMsg").innerHTML = "";
    if (R.passed) h = '<div class="hz-note ok">' + (en ? "You passed the periodic test with " + hzPct(R.score) + (HZK === "normal" ? ". Today's new portion is open." : ".") : "اجتزتَ الاختبار الدوري بنسبة " + hzPct(R.score) + (HZK === "normal" ? "، يُفتح لك الورد الجديد." : ".")) + "</div>";
    else {
      h = '<div class="hz-note warn">' + (en ? "Not passed: " + hzPct(R.score || 0) + ". We will not take anything new until you master these places:" : "لم تُجتَز: " + hzPct(R.score || 0) + ". لن نأخذ جديدًا حتى تُتقن هذه المواضع:") + "</div>";
      if (R.fail.length) h += '<div class="hz-slips"><ul>' + R.fail.slice(0, 10).map(function (k) { var x = k.split(":").map(Number); return "<li>" + (en ? hzSn(x[0]) + " · ayah " + x[1] : "سورة " + hzSn(x[0]) + " · الآية " + ar(x[1])) + "</li>"; }).join("") + "</ul>" + (R.fail.length > 10 ? "<small>" + (en ? "and " + (R.fail.length - 10) + " more" : "و" + ar(R.fail.length - 10) + " غيرها") + "</small>" : "") + "</div>";
      h += '<p class="hint">' + (en ? "They return in the review, then the test is repeated." : "تُعاد في المراجعة، ثم يُعاد الاختبار.") + "</p>";
    }
    root.innerHTML = h + hzBackBtn();
  }
  // ---- C26c2: the diagnostic results (HZP.diagResult over p.dg.ans; weak places join p.wk, wrong mutashabihat join p.mutDue) ----
  function hzDgApply(min) {   // runs the engine on the loaded plan (safe to rerun: wk is deduped, mutDue is a union) and stores p.dg.res
    var p = load("hzProg", null), r = HZP.diagResult(p, p.dg.ans, hzTodayN(), { min: min || null }), q = HZP.adoptAll(r.prog).prog;   // C29: the diagnostic is the placement: every waiting unit becomes «in»
    q.mutDue = (q.mutDue || []).slice(); r.res.mutWrong.forEach(function (k) { if (q.mutDue.indexOf(k) < 0) q.mutDue.push(k); });
    q.dg.res = r.res; q.dg.done = 1; save("hzProg", q); return q;
  }
  function hzDgResults() {
    var p = load("hzProg", null), root = document.getElementById("hzWork"), en = hzEn(), n = function (x) { return en ? String(x) : ar(x); }, R, h = "", c = [], js, wk, mw;
    if (!p || !p.dg || !root) return showHzProg();
    if (!p.dg.res) p = hzDgApply(p.min || null);
    R = p.dg.res; document.getElementById("hzLbl").textContent = ""; document.getElementById("hzMsg").innerHTML = "";
    h = '<div class="hz-note ok">' + (en ? "Diagnostic result" : "نتيجة التشخيص") + (R.overall != null ? " · " + hzPct(R.overall) : "") + "</div>";
    if (R.overall != null) c.push([hzPct(R.overall), en ? "Overall" : "الإتقان العام"]);
    if (R.mutPct != null) c.push([hzPct(R.mutPct), en ? "Look-alike ayat" : "المتشابهات"]);
    if (R.spp) c.push([hzPg(R.spp / 60), en ? "Minutes per page" : "دقيقة للوجه"]);
    if (R.sardAmt) c.push([hzPg(R.sardAmt), en ? "Daily review pages" : "ورد السرد اليومي (وجه)"]);
    if (c.length) h += '<div class="hz-sum" role="list">' + c.map(function (x) { return '<div class="hz-sk" role="listitem"><b>' + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("") + "</div>";
    js = Object.keys(R.juz).map(Number).sort(function (a, b) { return a - b; });
    h += '<ul class="hz-list" role="list">' + js.map(function (j) {
      var e = R.juz[j];
      return '<li role="listitem" class="hz-dgj ' + (e.ok ? "ok" : "weak") + '">' + (en ? "Juz' " + j : "الجزء " + ar(j)) + ": " + hzPct(e.avg) + " · " + (e.ok ? (en ? "Solid" : "متقَن") : (en ? "Needs consolidation" : "يحتاج إلى تثبيت")) + "</li>";
    }).join("") + "</ul>";
    wk = R.weak.filter(function (k) { return /^\d+:\d+$/.test(k); });
    if (wk.length) {
      h += '<div class="hz-slips"><b>' + (en ? "Places repeated until firm" : "مواضع تُعاد حتى تُتقَن") + "</b><ul>" + wk.slice(0, 10).map(function (k) {
        var x = k.split(":").map(Number);
        return "<li>" + (en ? hzSn(x[0]) + " · ayah " + x[1] : "سورة " + hzSn(x[0]) + " · الآية " + ar(x[1])) + "</li>";
      }).join("") + "</ul>" + (wk.length > 10 ? "<small>" + (en ? "and " + (wk.length - 10) + " more" : "و" + ar(wk.length - 10) + " غيرها") + "</small>" : "") + "</div>";
    }
    mw = R.mutWrong.length;
    if (mw) h += '<p class="hint">' + (en ? mw + " look-alike ayat will return in the next review." : ar(mw) + " من المتشابهات تعود في المراجعة القادمة") + "</p>";
    if (!R.sardAmt) h += '<div class="hz-qcard"><b>' + (en ? "How many minutes can you give to review daily?" : "كم دقيقة تستطيع يوميًا للمراجعة؟") + '</b><div class="hz-row">' + [15, 30, 45, 60].map(function (m) { return hzChip("dgmin", m, n(m), false); }).join("") + "</div></div>";
    root.innerHTML = h + '<button type="button" class="hz-btn ghost block" data-a="dgredo">' + (en ? "Redo the diagnostic" : "إعادة التشخيص") + "</button>" + hzBackBtn();
  }
  function hzNextLine(nd) { return hzEn() ? "Next session: " + hzWd(nd) + " · " + hzFmt(nd) : "المجلس القادم: " + hzWd(nd) + "، " + hzFmt(nd); }
  function hzRevTag(D) {   // «٣ مواضع، ٥ أوجه»
    var rn = D.rn || [0, 0], sep = hzEn() ? ", " : "، ";
    if (!rn[0]) return hzEn() ? "Done" : "تم";
    return hzCnt(rn[0], "passage") + (rn[1] ? sep + hzCnt(rn[1], "page") : "");
  }
  // the home's stations 4 and 5 (st / stb: the home's row and button builders)
  function hzTail(D, today, W, live, stb, st, mins) {
    var s = D.s || [0, 0, 0, 0], en = hzEn(), lock = "تُفتح بعد المحطة السابقة", rv, mt,
      dayOk = today && D.d === HZP.fromDay(hzTodayN()) && HZ_REVK.indexOf(HZK) >= 0,
      prev = HZK !== "normal" || !!(live && W && (W.ok || W.closed));   // the other kinds start with the review
    if (dayOk && s[2]) rv = st("done", HZ_IC.ok, "المراجعة", hzRevTag(D));   // done first: a lifted lock turns the day into a normal one after the review
    else if (!dayOk || !prev) rv = st("locked", HZ_IC.lock, "المراجعة", lock);
    else rv = st("cur", HZ_IC.dot, "المراجعة", D.rv && D.rv.length ? hzPassLbl(Math.min((D.ri || 0) + 1, D.rv.length), D.rv.length) : HZK === "revDay" && mins ? (hzEn() ? "Time: about " + hzCnt(mins, "min") : "الوقت: نحو " + hzCnt(mins, "min")) : "", stb("rev", D.rv ? "تابع المراجعة" : "ابدأ المراجعة"));
    if (!dayOk || !s[2] || ((HZK === "inst" || HZK === "normal") && !(W && (W.ok || W.closed)) && (HZK === "normal" || D.revOk === 1))) mt = st("locked", HZ_IC.lock, "المتشابهات", lock);
    else if (s[3] === 2) mt = st("done skipped", HZ_IC.ok, "المتشابهات", en ? "Skipped" : "تُخطّيت");
    else if (s[3]) mt = st("done", HZ_IC.ok, "المتشابهات", D.mo ? (en ? D.mo[0] + " of " + D.mo[1] + " right" : "صح " + ar(D.mo[0]) + " من " + ar(D.mo[1])) : (en ? "Done" : "تم"));
    else mt = st("cur", HZ_IC.dot, "المتشابهات", D.mi ? (en ? "Question " + Math.min(D.mi + 1, 3) + " of 3" : "السؤال " + ar(Math.min(D.mi + 1, 3)) + " من " + ar(3)) : "", stb("mut", D.mi ? "تابع المتشابهات" : "ابدأ المتشابهات"));
    return [rv, mt];
  }

  // ----- the majlis home: the compact scene, the status line, the stations -----
  function hzPortionRange(w) {
    var a = w.a.split(":"), b = w.b.split(":"), n = function (x) { return hzEn() ? x : ar(x); };
    return hzSn(+a[0]) + " " + n(a[1]) + (w.a === w.b ? "" : a[0] === b[0] ? "–" + n(b[1]) : " – " + hzSn(+b[0]) + " " + n(b[1]));
  }
  function hzWhy(t) { return '<span class="hz-why"><b>لماذا؟</b> ' + t + "</span>"; }   // C12: the reason under a locked row or a reduced portion
  function hzPg(x) { x = Math.round(x * 10) / 10; return hzEn() ? String(x) : ar(String(x)).replace(".", "٫"); }
  function hzDgCount(p) { var d = p.dg, n = 0; if (d && d.plan) d.plan.forEach(function (s) { n += s.length; }); return n; }   // C29: the diagnostic's question total (0 before it starts)
  function hzPlaceMetric(p) {   // «التشخيص: لم يبدأ» / «التشخيص: السؤال ٧ من ٣٢» / «التشخيص: ٨٥٪»
    var en = hzEn(), d = p.dg;
    if (p.diag && p.diag.overall != null) return (en ? "Diagnostic: " : "التشخيص: ") + hzPct(p.diag.overall);
    if (d && !d.done && d.ans && d.ans.length) return en ? "Diagnostic: question " + Math.min(d.ans.length + 1, hzDgCount(p)) + " of " + hzDgCount(p) : "التشخيص: السؤال " + ar(Math.min(d.ans.length + 1, hzDgCount(p))) + " من " + ar(hzDgCount(p));
    return en ? "Diagnostic: not started" : "التشخيص: لم يبدأ";
  }
  function hzDgCard(p) {   // C29: the plan has units waiting for the diagnostic: the first card of the home (the review and look-alike stations stay open)
    var en = hzEn(), d = p.dg, go = d && !d.done && d.ans && d.ans.length, N = Math.min(HZP.DIAG_MAX, HZP.DIAG_PER * (p.dj || []).length + 6), t = hzDgCount(p);
    if (p.st !== "on" || !HZP.waiting(p) || (d && d.done)) return "";
    return '<div class="hz-note hz-dgc" role="status"><b>' + (en ? "Start with the diagnostic: " : "ابدأ بالتشخيص: ") + "</b>" +
      (go ? (en ? "question " + Math.min(d.ans.length + 1, t) + " of " + t + "." : "السؤال " + ar(Math.min(d.ans.length + 1, t)) + " من " + ar(t) + ".")
        : en ? "about " + hzCnt(N, "question") + " in one or two sessions; it measures your memorisation of each juz' and sets your review portion." : "نحو " + hzCnt(N, "question") + " في مجلس أو مجلسين، يقيس حفظك لكل جزء ويضبط ورد السرد.") +
      '</div><button type="button" class="hz-btn block" data-a="dgstart">' + (go ? (en ? "Continue the diagnostic" : "تابع التشخيص") : (en ? "Start the diagnostic" : "ابدأ التشخيص")) + "</button>";
  }
  function hzMetric(rg) {   // the one number of the header: «٣٫٥ من ٣٠ وجهًا»
    var t = Math.round(rg.total * 10) / 10;
    return hzEn() ? hzPg(rg.done) + " of " + hzPg(rg.total) + (t === 1 ? " page" : " pages") : hzPg(rg.done) + " من " + hzPg(rg.total) + (t === 1 ? " وجه" : " وجهًا");
  }
  function hzMissedDay(p, t0) {   // the last scheduled day before today (the one the student missed)
    for (var d = t0 - 1; d > t0 - 14; d--) if (p.days.indexOf(HZP.dow(d)) >= 0) return d;
    return 0;
  }
  function hzStepCard(p, end) {   // «الجديد يتنفس»: the portion went down (or back up) by a quarter page, with the reason and the new completion date
    var sn = p.sn, en = hzEn(), h;
    if (sn.k === "d") h = (en ? "I have reduced your portion by a quarter page until your review is steady; it returns once it is" : "صغّرت وردك ربع وجه حتى تثبت مراجعتك، ويعود إذا استقرت") +
      hzWhy(sn.r === "f" ? (en ? "You did not master today's review, so earlier memorisation comes first." : "لم تُتقن مراجعة اليوم، فالقديم أولى.") : en ? "In your last 3 sessions, your review needed more time than it had." : "في المجالس الثلاثة الأخيرة احتاجت مراجعتك وقتًا أطول من وقتها المخصّص.");
    else if (sn.k === "b") h = en ? "You passed your portion at the first attempt in most of your last 5 sessions, so I have raised it by a quarter page. Your portion is now " + hzPortion(HZP.effWard(p)) + "." : "ثبّتَّ وردك من أول محاولة في أغلب مجالسك الخمسة الأخيرة، فزدتُه ربع وجه. وردك الآن " + hzPortion(HZP.effWard(p)) + ".";
    else h = en ? "Your review has been steady for 5 sessions in a row, so I have raised your portion by a quarter page. Your portion is now " + hzPortion(HZP.effWard(p)) + "." : "ثبتت مراجعتك ٥ مجالس متتالية، فزدتُ وردك ربع وجه. وردك الآن " + hzPortion(HZP.effWard(p)) + ".";
    return '<div class="hz-note hz-sheikh hz-step" role="status">' + h + "<br>" + (en ? "New completion date: " : "تاريخ الختم الجديد: ") + hzFmt(end) + '<button type="button" class="hz-btn sm block" data-a="sndone">أكمل</button></div>';
  }
  function hzWeekData(p, t0) {   // C13: the 7 days ending today, read from the hist rows (endMajlis writes one only on a scheduled day)
    var from = t0 - 6, rows = (p.hist || []).filter(function (r) { var d = HZP.toDay(r.d); return d >= from && d <= t0; }), seen = {}, sched = 0, att = 0, miss = [], d, dn = {}, pages = 0, ps = [], dts = [], pg = window.ED_KFGQPC.p;
    rows.forEach(function (r) { dn[HZP.toDay(r.d)] = 1; });
    for (d = from; d <= t0; d++) if (d >= HZP.toDay(p.start) && p.days.indexOf(HZP.dow(d)) >= 0) { sched++; if (dn[d]) att++; else miss.push(d); }
    rows.forEach(function (r) {
      if (r.dt != null) dts.push(r.dt);
      if (r.a && r.b && r.p != null && r.p >= p.pass) { ps.push(r.p); if (!seen[r.a]) { seen[r.a] = 1; pages += HZP.calc({ from: r.a, to: r.b }, pg, "ward", 1, [0]).pages; } }
    });
    var avg = ps.length ? Math.round(ps.reduce(function (a, b) { return a + b; }, 0) / ps.length) : 0, d0 = dts.length ? dts[0] : 0, d1 = dts.length ? dts[dts.length - 1] : 0;
    return { sched: sched, att: att, miss: miss, pages: pages, avg: avg, passed: ps.length > 0, back: dts.length && (d0 !== d1 || d0 > 0) ? [d0, d1] : null };
  }
  function hzWeekAtt(w, who) {   // «حضرت ٤ مجالس من ٥» / "You attended 4 of 5 sessions"
    return hzEn() ? (who ? "You" : "I") + " attended " + w.att + " of " + w.sched + " sessions" : "حضرت " + (w.att === 1 ? "مجلسًا واحدًا" : hzCnt(w.att, "majlis", true)) + " من " + ar(w.sched);
  }
  function hzWeekOut(p) {   // due units outside the programme: a reminder only, nothing is counted against the student
    return hzDueScope().filter(function (x) { return !HZP.inScope(p, x); }).length;
  }
  function hzWeekText(w) {   // the shared text: no name, no id, no out-of-scope line
    var en = hzEn(), c = [hzWeekAtt(w, 0)];
    if (w.passed) c.push(en ? "passed " + hzPortion(w.pages) + " with an average mastery of " + hzPct(w.avg) : "واجتزت " + hzPortion(w.pages, 1) + " بمتوسط إتقان " + hzPct(w.avg));
    if (w.back) c.push(en ? "my review backlog went from " + w.back[0] + " to " + w.back[1] : (w.back[1] < w.back[0] ? "وانخفض" : "وصار") + " دَين المراجعة من " + ar(w.back[0]) + " إلى " + ar(w.back[1]));
    if (en) return "Weekly report in Lawh: " + (c.length > 1 ? c.slice(0, -1).join(", ") + ", and " + c[c.length - 1] : c[0]) + ".";
    return "التقرير الأسبوعي في لوْح: " + c.join("، ") + ".";
  }
  function hzWeekCard(p, t0) {   // C13: «تقرير الأسبوع», shown once weekDue and the majlis is done; «بارك الله فيك» alone moves p.week on
    var w = hzWeekData(p, t0), en = hzEn(), l = [], m = w.miss.length, n = hzWeekOut(p), a = hzWeekAtt(w, 1);
    if (m) a += en ? (m === 1 ? ", and missed " + hzWd(w.miss[0]) + "'s session" : ", and missed " + hzCnt(m, "majlis")) : (m === 1 ? "، وغبت عن مجلس " + hzWd(w.miss[0]) : "، وغبت عن " + hzCnt(m, "majlis", true));
    l.push(a);
    if (w.passed) l.push(en ? "You passed " + hzPortion(w.pages) + ", with an average mastery of " + hzPct(w.avg) : "اجتزت " + hzPortion(w.pages, 1) + "، بمتوسط إتقان " + hzPct(w.avg));
    if (w.back) l.push(en ? "Review backlog: from " + w.back[0] + " to " + w.back[1] : "دَين المراجعة: من " + ar(w.back[0]) + " إلى " + ar(w.back[1]));
    if (n) l.push(en ? n + " more " + (n === 1 ? "quarter is" : "quarters are") + " due in the Review tab, if you wish." : "وعندك " + hzCnt(n, "quarter") + (n === 1 ? " مستحق" : n === 2 ? " مستحقان" : n <= 10 ? " مستحقة" : " مستحقًا") + " خارج برنامجك في تبويب المراجعة، إن شئت.");
    return '<div class="hz-note hz-sheikh hz-week" role="status"><b>' + (en ? "Here is a summary of your week, my child:" : "هذا ملخّص أسبوعك يا بُنيّ:") + "</b><ul>" + l.map(function (x) { return "<li>" + x + "</li>"; }).join("") +
      '</ul><div class="hz-row"><button type="button" class="hz-btn ghost sm" data-a="wkshare">شارك</button><button type="button" class="hz-btn sm" data-a="wkdone">بارك الله فيك</button></div></div>';
  }
  var HZ_STY = { "البوابة": "t-gate", "الورد الجديد: تلقين": "t-tq", "تسميع الورد": "t-rec", "المراجعة": "t-rev", "المتشابهات": "t-mut", "الاختبار الدوري": "t-gate" };   // C19 (Q9): the tile colour per station type
  function hzDayLine(p, rg, t0) {   // C19 (Q8): «اليوم ١٢ · ٤٠٪», the one progress line under the title; it opens the plan panel
    var d = Math.max(1, t0 - HZP.toDay(p.start) + 1), t = hzEn() ? "Day " + d + " — " + rg.pct + "% done" : "اليوم " + ar(d) + " — أنجزتَ " + ar(rg.pct) + "٪";   // no «·» next to a digit: the Arabic-Indic zero is a dot itself
    return '<button type="button" class="hz-prog" data-a="plan" aria-expanded="' + hzPlanOpen + '" aria-controls="hzPlan"><span class="hz-pt">' + t + "</span>" + CHEV.replace("ic set-chev", "ic hz-chev") + '<i class="hz-pb" aria-hidden="true"><i style="inline-size:' + Math.max(0, Math.min(100, rg.pct)) + '%"></i></i></button>';   // C19c: looks tappable: start-aligned text, a chevron, a 3 px bar filled to the % (the bar follows the direction)
  }
  // ----- C20 (Q10): the closing screen of the majlis (inside hzHome's done branch; no new route) -----
  function hzAyN(a, b) {   // the ayat from «s:a» to «s:b», both included
    var x = a.split(":").map(Number), y = b.split(":").map(Number), n = 0, s;
    for (s = x[0]; s <= y[0]; s++) n += (s === y[0] ? y[1] : Q.s[s - 1][3]) - (s === x[0] ? x[1] - 1 : 0);
    return n;
  }
  function hzCloseNums(p, D, W) {   // [value, label] cells; each reads what the day already stored (hist row, day.s, p.streak), a zero or missing one is left out
    var en = hzEn(), n = function (x) { return en ? String(x) : ar(x); }, h0 = p.hist || [], r = h0[h0.length - 1], ts = r && r.d === D.d && r.ts || {}, s = D.s || [], c = [],
      tot = (D.gate ? 1 : 0) + (W ? 2 : 0) + 2, dn = (D.gate ? 1 : 0) + (W && D.tq ? 1 : 0) + (W && (W.ok || W.closed) ? 1 : 0) + (s[2] ? 1 : 0) + (s[3] ? 1 : 0),
      nw = W && W.ok ? hzAyN(W.a, W.b) : 0, pc = W ? (W.ok ? W.passP : W.last) : null, rv = ts.rvP || (D.rn && D.rn[1]) || 0, mn = Math.round(((ts.nw || 0) + (ts.rv || 0)) / 60);
    c.push([n(dn) + (en ? " of " : " من ") + n(tot), en ? "Stations" : "المحطات"]);
    if (!p.nn) c.push([n(nw), en ? "New ayat" : "آيات جديدة"]);
    else if (D.ad && D.ad.length) c.push([n(D.ad.length), en ? "Tested today" : "اختُبر اليوم"]);   // C22: no ward, so the cell counts the placement units tested today
    if (pc != null) c.push([hzPct(pc), en ? "Mastery" : "الإتقان"]);
    if (rv) c.push([hzPg(rv), en ? "Review pages" : "أوجه المراجعة"]);
    if (mn > 0) c.push([n(mn), en ? "Minutes" : "دقائق"]);
    if (p.streak > 0) c.push([n(p.streak), en ? "Day streak" : "أيام متتالية"]);
    return '<div class="hz-sum" role="list">' + c.map(function (x) { return '<div class="hz-sk" role="listitem"><b>' + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("") + "</div>";
  }
  function hzCloseSlips(D) {   // today's wrong ayat (day.sl) as buttons into the mushaf (the ?a= jump); they are already in the review (hzRecord ok:0)
    var sl = (D.sl || []).slice(0, 12), en = hzEn();
    if (!sl.length) return "";
    return '<div class="hz-slips"><b>' + (en ? "Ayat that slipped today" : "آيات تعثّرت اليوم") + '</b><div class="hz-row">' + sl.map(function (k) {
      var x = k.split(":").map(Number);
      return '<button type="button" class="hz-btn ghost sm" data-a="slip" data-v="' + k + '">' + hzSn(x[0]) + " " + (en ? x[1] : ar(x[1])) + "</button>";
    }).join("") + "</div><small>" + (en ? "They will come back in the next review." : "ستعود إليك في المراجعة القادمة.") + "</small></div>";
  }
  function hzCloseNext(p, W, nd) {   // the next session: its day, its amount (the hub summary hzSumWrite wrote) and what is repeated
    var en = hzEn(), sm = (en && p.sumEn) || p.sum || "", rp = W && !W.ok ? (en ? "Today's portion is repeated." : "يُعاد ورد اليوم نفسه.") : (en ? "It starts with a review of what came before." : "نبدأ بمراجعة ما سبق.");
    return '<div class="hz-info hz-nx">' + hzNextLine(nd) + (sm ? "<span>" + sm + "</span>" : "") + "<span>" + rp + "</span></div>";
  }
  function hzHome(p) {
    var pg = window.ED_KFGQPC.p, known = hzKnown(), t0 = hzTodayN(), end = p.cur ? HZP.endDate(p, t0, pg, known) : null, W = p.w && p.w.d === HZP.fromDay(t0) ? p.w : null, w = W || (p.cur ? HZP.nextWard(p, pg, known) : null),
      nx = Math.max(t0, HZP.toDay(p.start)), D = p.day || {}, h;
    var mins = p.st === "on" && p.cur ? HZP.estMinutes(p, hzNnPages(p)) : 0;
    while (p.days.indexOf(HZP.dow(nx)) < 0) nx++;
    var today = nx === t0, r = { from: p.from, to: p.to };
    var st = function (cls, ic, name, sub, btn, why) { var ty = (HZ_STY[name] || "").slice(2), bd = /locked/.test(cls) ? HZ_IC.lock : /done/.test(cls) ? HZ_IC.ok : "";   // C19c: the icon is the station TYPE; the state is a corner badge (lock / check / none = current)
      return '<li class="hz-st ' + cls + ' ' + (HZ_STY[name] || "") + '"><span class="hz-sth"><span class="hz-ico">' + (HZ_TY[ty] || ic) + (bd ? '<i class="hz-stt">' + bd + "</i>" : "") + "</span><b>" + name + "</b></span>" + (sub ? '<span class="hz-tag">' + sub + "</span>" : "") + (btn || "") + (why ? hzWhy(why) : "") + "</li>"; };
    // C4: on a normal majlis day the first two stations open (the new portion's talqin, then its recitation); the other two wait for C5
    var inst = HZK === "inst", live = today && (HZK === "normal" || (inst && D.revOk === 1)) && !!W, tqOk = live && !!D.tq, stb = function (v, t) { return '<button type="button" class="hz-btn sm hz-go" data-a="stn" data-v="' + v + '">' + t + "</button>"; };
    var s1 = st(live ? (tqOk ? "done" : "cur") : "", tqOk ? HZ_IC.ok : HZ_IC.dot, "الورد الجديد: تلقين", (w ? hzPortionRange(w) : "") + (tqOk ? (hzEn() ? ", done" : "، تم") : ""), live && !tqOk ? stb("tq", "ابدأ التلقين") : ""), s2;
    if (!tqOk) s2 = st("locked", HZ_IC.lock, "تسميع الورد", "تُفتح بعد المحطة السابقة");
    else if (W.ok) s2 = st("done", HZ_IC.ok, "تسميع الورد", hzEn() ? "Done: " + W.passP + "%" : "تم: " + ar(W.passP) + "٪");
    else if (W.closed) s2 = st("locked closed", HZ_IC.lock, "تسميع الورد", "أُغلق لليوم");
    else s2 = st("cur", HZ_IC.dot, "تسميع الورد", hzAttempt(W.tries + 1), stb("rec", W.needRead ? "اقرأ الورد نظرًا" : "سمّع الورد"));
    // C12: an instalment day (debt >= 6) puts the review first; the quarter page is locked until the whole review passes, and gone for the day if it failed
    var skipNew = HZK === "lockNew" || HZK === "ptWait" || HZK === "revDay" || (inst && D.revOk === 0);
    if (inst && today && D.d === HZP.fromDay(t0) && D.revOk == null) { s1 = st("locked", HZ_IC.lock, "الورد الجديد: تلقين", "تُفتح بعد اجتياز المراجعة", "", "أتقن مراجعة اليوم فيُفتح لك ربع وجه جديد."); s2 = st("locked", HZ_IC.lock, "تسميع الورد", "تُفتح بعد اجتياز المراجعة"); }
    // C6: the gate (first station on a gate day, locked rows after it) and the locked rows of a review-only day
    var gk = today && D.d === HZP.fromDay(t0) && (HZK === "gate" || HZK === "reviewOnly"), gs = "", gl = "تُفتح بعد اجتياز البوابة", en0 = hzEn();
    if (today && p.st === "on" && D.d === HZP.fromDay(t0) && (gk || D.gate === "pass")) {
      if (D.gate === "pass") gs = st("done", HZ_IC.ok, "البوابة", en0 ? "Done: " + D.gs + "%" : "تم: " + ar(D.gs) + "٪");
      else if (D.gate === "fail") gs = st("locked closed", HZ_IC.lock, "البوابة", en0 ? "Not passed: " + D.gs + "%" : "لم تُجتَز: " + ar(D.gs) + "٪");
      else gs = st("cur", HZ_IC.dot, "البوابة", D.gp && D.gp.length ? hzPassLbl(hzGtFlat(D).pn[Math.min(D.gi || 0, hzGtFlat(D).pn.length - 1)] + 1, D.gp.length) : hzCnt(3, "passage"), stb("gate", D.gp ? "تابع البوابة" : "ابدأ البوابة"));
    }
    if (gk) { s1 = st("locked", HZ_IC.lock, "الورد الجديد: تلقين", gl); s2 = st("locked", HZ_IC.lock, "تسميع الورد", gl); }
    // C27b: the periodic test: the same shape as the gate (first row on its day, the new portion locked until it is passed or failed)
    var pk = today && p.st === "on" && D.d === HZP.fromDay(t0) && (HZK === "ptest" || HZK === "ptFail" || D.pt === "pass"), ps = "", pl0 = "تُفتح بعد اجتياز الاختبار الدوري";
    if (pk) {
      if (D.pt === "pass") ps = st("done", HZ_IC.ok, "الاختبار الدوري", en0 ? "Done: " + D.ps + "%" : "تم: " + ar(D.ps) + "٪");
      else if (D.pt === "fail") ps = st("locked closed", HZ_IC.lock, "الاختبار الدوري", en0 ? "Not passed: " + D.ps + "%" : "لم يُجتَز: " + ar(D.ps) + "٪");
      else ps = st("cur", HZ_IC.dot, "الاختبار الدوري", p.ptq ? (en0 ? "Question " + Math.min(p.ptq.qi + 1, p.ptq.plan[0].length) + " of " + p.ptq.plan[0].length : "السؤال " + ar(Math.min(p.ptq.qi + 1, p.ptq.plan[0].length)) + " من " + ar(p.ptq.plan[0].length)) : "", stb("pt", p.ptq ? "تابع الاختبار" : "ابدأ الاختبار"));
    }
    if (HZK === "ptest" || HZK === "ptFail") { s1 = st("locked", HZ_IC.lock, "الورد الجديد: تلقين", pl0); s2 = st("locked", HZ_IC.lock, "تسميع الورد", pl0); }
    if (HZK === "ptWait" && today && p.st === "on" && D.d === HZP.fromDay(t0)) {   // C28: the test row is locked until the failed places are mastered
      var pw = hzPtWaitN(p);
      ps = st("locked", HZ_IC.lock, "الاختبار الدوري", en0 ? "Repeats once the places are mastered (" + pw.n + " of " + pw.m + ")" : "يُعاد بعد إتقان المواضع (" + ar(pw.n) + " من " + ar(pw.m) + ")");
    }
    var rg = hzRing(p, known), hzTl = hzTail(D, today, W, live, stb, st, mins), pnl = "";
    if (hzPlanOpen) {
      pnl += '<div class="hz-panel" id="hzPlan">' + (p.cur && p.st === "on" ? '<p class="hz-metric">' + (p.nn ? hzPlaceMetric(p) : hzMetric(rg)) + "</p>" : "") + '<p class="hz-big">' + (p.nn ? hzPlanLineNN(hzDjLabel(p.dj), p.days.length) : hzPlanLine(hzLabel(r.from, r.to), p.ward, p.days.length, end)) + "</p>" +
        (HZP.wardLocked(p) ? '<p class="hz-mute">' + (hzEn() ? "Your new portion stays at a quarter page until the diagnostic test ends." : "ورد الحفظ الجديد ربع وجه حتى ينتهي اختبار التشخيص.") + "</p>" : "") +
        '<p class="hz-mute">' + p.days.map(function (d) { return hzEn() ? HZ_WDE[d] : HZ_WD[d]; }).join(hzEn() ? ", " : "، ") + "</p>" +
        '<p class="hz-mute"><span>' + (p.rem === "none" ? "بلا تذكير" : p.rem === "07" ? ar("7:00") : "بعد الفجر بساعة") + "</span> · <span>نسبة الإتقان " + ar(p.pass) + "٪</span></p>";
      if (p.pend) {   // C6: an edit waits for the next majlis
        var pc0 = p.pend.c, pe = HZP.endDate(p, t0, pg, known, { ward: pc0.ward, days: pc0.days, next: 1 });
        pnl += '<div class="hz-note" role="status">تُطبَّق التعديلات من المجلس القادم.</div>' + (pe ? '<div class="hz-info">' + (hzEn() ? "Expected completion after the edit: " : "الختم المتوقع بعد التعديل: ") + hzFmt(pe) + "</div>" : "");
      }
      pnl += '<div class="hz-chips" role="group" aria-label="نسبة الإتقان">' + [80, 85, 90, 95].map(function (v) { return hzChip("spass", v, hzPct(v), p.pass === v); }).join("") + "</div>";
      if (hzCool) pnl += '<div class="hz-note warn hz-sheikh" role="alert">' + (hzEn() ? "The mastery level can be lowered once every seven days. " + hzCnt(hzCool, "day") + " left." : "يمكن خفض النسبة مرة كل سبعة أيام. بقي " + hzCnt(hzCool, "day") + ".") + "</div>";
      pnl += "</div>";   // C19c: the panel opens right under the progress line (side column); C19 (Q8): the plan commands live in the ⋯ menu only
    }
    h = '<div class="hz-home"><div class="hz-side"><div class="hz-hdr"><svg class="hz-sc-s" viewBox="112 24 136 126" aria-hidden="true" focusable="false"><use href="#hz-scn" width="360" height="176"/>' + hzRingSvg(rg.pct, 5) + "</svg>" +
      '<svg class="hz-sc-w" viewBox="0 0 360 176" aria-hidden="true" focusable="false"><use href="#hz-scn" width="360" height="176"/>' + hzRingSvg(rg.pct, 3.5) + '</svg><div class="hz-t">';
    h += '<b class="hz-title">' + (p.nn ? (hzEn() ? "Consolidating what you memorised" : "تثبيت المحفوظ") : hzLabel(r.from, r.to)) + "</b>";   // C19c: the title is the range; the pages metric + completion date moved to the plan panel
    if (!p.cur) h += '<span class="hz-mute">ختمتَ المقدار كله. بارك الله لك فيه.</span>';
    else if (p.st === "pause") h += '<span class="hz-mute">' + (p.pause && p.pause.reason !== "auto" ? (hzEn() ? "On leave until " : "في إجازة حتى ") + hzFmt(p.pause.to) : "الخطة موقوفة حاليًا.") + "</span>";   // C7: no completion date while the plan is paused
    h += (mins ? '<span class="hz-mute hz-mins">' + (hzEn() ? "The session takes about " + hzCnt(mins, "min") : "المجلس نحو " + hzCnt(mins, "min")) + "</span>" : "") +
      (D.debt >= 6 && p.st === "on" ? '<span class="hz-debt">' + (hzEn() ? "Review backlog " + D.debt : "دَين المراجعة " + ar(D.debt)) + "</span>" : "") + "</div>" +
      (p.st === "on" || p.st === "pause" ? '<button type="button" class="hz-mb" data-a="menu" aria-haspopup="menu" aria-expanded="' + hzMenuOpen + '" aria-label="المزيد">' + ic("more") + "</button>" : "") +
      (hzMenuOpen && (p.st === "on" || p.st === "pause") ? '<div class="hz-mnu" role="menu">' + (p.st === "on" ? '<button type="button" role="menuitem" class="hz-btn ghost sm" data-a="mpause" aria-expanded="' + hzPauseOpen + '">إيقاف البرنامج مؤقتًا</button>' +
        (hzPauseOpen ? '<span class="hz-lbl" id="hzPause">إجازة</span><div class="hz-chips" role="group">' + [3, 7, 14, 30].map(function (n) { return hzChip("pause", n, hzCnt(n, "day"), false); }).join("") + "</div>" : "") +
        '<button type="button" role="menuitem" class="hz-btn ghost sm" data-a="editplan">تعديل الخطة</button>' + (p.nn ? "" : '<button type="button" role="menuitem" class="hz-btn ghost sm" data-a="amt">تعديل المقدار</button>') : "") +
        '<button type="button" role="menuitem" class="hz-btn ghost sm" data-a="dgstart">اختبار التشخيص</button>' +
        '<button type="button" role="menuitem" class="hz-btn warn sm" data-a="end">إنهاء الخطة</button></div>' : "") + "</div>" +
      (p.cur && (p.st === "on" || p.st === "pause") ? hzDayLine(p, rg, t0) + pnl : pnl) +
      '</div><div class="hz-main">' + hzPgCard() + hzDgCard(p);   // C12b: «أكمل المقطع» when a piece was left on the page
    if (hzNote === "excuse") { h += '<div class="hz-note ok hz-sheikh" role="status">قُبل عذرك: لا بوابة اليوم، وسلسلتك مجمّدة ولم تنقطع.</div>'; hzNote = ""; }
    if (p.sn && p.st === "on") h += hzStepCard(p, end);
    if (p.st === "pause" && p.pause) {   // C6: no stations while paused
      if (p.pause.reason === "auto") h += '<div class="hz-note hz-sheikh" role="status">طال غيابك، فأوقفنا الخطة.</div><div class="hz-row"><button type="button" class="hz-btn sm" data-a="apcont">نكمل كما كنا</button><button type="button" class="hz-btn ghost sm" data-a="apedit">نعدّل الخطة</button></div>';
      else h += '<div class="hz-note" role="status">' + (hzEn() ? "On leave until " : "في إجازة حتى ") + hzFmt(p.pause.to) + '</div><button type="button" class="hz-btn block" data-a="endpause">إنهاء الإجازة الآن</button>';
    } else if (p.st === "pause") h += '<div class="hz-note">الخطة موقوفة حاليًا.</div>';
    else if (!today && p.cur) h += '<div class="hz-info">' + hzNextLine(nx) + "</div>";
    else if (today && D.done) {   // the majlis is over: the sheikh's sentence of the day and the next scheduled day
      var nd = t0 + 1, pz = hzPraise(p); while (p.days.indexOf(HZP.dow(nd)) < 0) nd++;
      var wd = hzWord(D.pv);
      h += '<div class="hz-note ok">أتممت مجلس اليوم.</div>' + (pz || wd ? '<div class="hz-note hz-sheikh" role="status">' + (pz ? '<span class="hz-praise">' + pz + "</span> " : "") + (wd ? '<span class="hz-word">' + wd + "</span>" : "") + "</div>" : "") +
        hzCloseNums(p, D, W) + hzCloseSlips(D) + (p.st === "on" && HZP.weekDue(p, HZP.fromDay(t0)) ? hzWeekCard(p, t0) : "") + (p.cur ? hzCloseNext(p, W, nd) : "");
    }
    if (p.st === "on" && today && !D.done) {   // the sheikh's lines of C6
      var sy = "", ev = D.ev || [];
      if (HZK === "gate") {
        var gm = D.miss1 ? hzMissedDay(p, t0) : 0, xo = !D.gate && !D.gp ? HZP.excuse(p, t0) : { err: 1 };
        sy += '<div class="hz-note hz-sheikh" role="status"><span>' + (gm ? (hzEn() ? "You missed the " + hzWd(gm) + " session." : "غبت عن مجلس " + hzWd(gm) + ".") : ev.indexOf("gateOwed") >= 0 ? "غبتَ عن مجلس، فنبدأ بالبوابة." : "نبدأ مجلس اليوم بالبوابة.") + "</span>" +
          (hzEn() ? " Before new memorisation, recite three passages you have memorised. " + p.pass + "% opens today's portion." : " قبل الجديد، أسمعني ثلاثة مواضع مما حفظت. إتقان " + hzPct(p.pass) + " يفتح ورد اليوم.") +
          (xo.err && xo.left ? '<br>' + (hzEn() ? "Your excuse day has been used this week; it renews 7 days after its use." : "استُخدم يوم العذر هذا الأسبوع؛ يتجدد بعد ٧ أيام من استخدامه.") : "") +
          '<br>إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة.</div>' + (!xo.err ? '<button type="button" class="hz-btn ghost block" data-a="excuse">كان عندي عذر</button>' : "");
      }
      if (HZK === "ptest") sy += '<div class="hz-note hz-sheikh" role="status">' + (hzEn() ? "Today starts with the periodic test over what you have memorised. Passing it opens the new portion." : "نبدأ مجلس اليوم بالاختبار الدوري في محفوظك. باجتيازه يُفتح الورد الجديد.") + "</div>";
      if (HZK === "ptFail") sy += '<div class="hz-note warn hz-sheikh" role="status">' + (hzEn() ? "The test was not passed. Today's session is review only, and the test repeats at the next session." : "لم يُجتَز الاختبار الدوري. مجلس اليوم مراجعة فقط، ويُعاد الاختبار في المجلس القادم.") + "</div>";
      if (HZK === "ptWait") { var pw2 = hzPtWaitN(p); sy += '<div class="hz-note warn hz-sheikh" role="status">' + (hzEn() ? "No new memorisation until you master the places of the periodic test (" + pw2.n + " of " + pw2.m + " mastered), then the test repeats." : "لن نأخذ جديدًا حتى تُتقن مواضع الاختبار الدوري (أُتقن " + ar(pw2.n) + " من " + ar(pw2.m) + ")، ثم يُعاد الاختبار.") + "</div>"; }
      if (HZK === "reviewOnly") sy += '<div class="hz-note warn hz-sheikh" role="status">' + (hzEn() ? "You did not reach " + hzPct(p.pass) + ". Today's session is review only, and the gate repeats tomorrow." : "لم تبلغ " + hzPct(p.pass) + ". مجلس اليوم مراجعة فقط، والبوابة تتكرر غدًا.") + "</div>";
      if (inst && D.revOk == null) sy += '<div class="hz-note hz-sheikh" role="status">إن لم تجتز: مجلس اليوم سيكون مراجعة فقط، وغدًا ستكون محاولة جديدة.</div>';
      if (inst && D.revOk === 0) sy += '<div class="hz-note warn hz-sheikh" role="status">' + hzWhy(hzEn() ? "Today's review is below 80%. If this repeats tomorrow, new memorisation stays locked until you master a full review." : "مراجعة اليوم أقل من ٨٠٪. وإن تكرر هذا غدًا يُقفَل الجديد حتى تُتقن مراجعة كاملة.") + "</div>";
      if (HZK === "lockNew") sy += '<div class="hz-note warn hz-sheikh" role="status">' + hzWhy(hzEn() ? "New memorisation stays locked until you master a full review." : "الجديد مقفل إلى أن تُتقن مراجعة كاملة.") + "</div>";
      if (HZK === "revDay" && p.nn) sy += '<div class="hz-note hz-sheikh" role="status">' + (hzEn() ? "Today: your review. Nothing new until the diagnostic test is done." : "اليوم: مراجعتك. ولا جديد حتى ينتهي اختبار التشخيص.") + "</div>";
      else if (HZK === "revDay") sy += '<div class="hz-note hz-sheikh" role="status">' + hzWhy(hzEn() ? "Review day: the whole time goes to review, and tomorrow brings a new quarter page." : "يوم مراجعة: الوقت كله للمراجعة، وغدًا ربع وجه جديد.") + "</div>";
      if ((HZK === "normal" || HZK === "gate") && p.halfLeft > 0 && p.cur) sy += '<div class="hz-note hz-sheikh" role="status">' + (hzEn() ? "Today's portion is half the usual because of your absence (" + hzCnt(p.halfLeft, "majlis") + " left)." : "ورد اليوم نصف المعتاد بسبب الغياب (بقي " + hzCnt(p.halfLeft, "majlis") + ").") + "</div>";
      h += sy;
    }
    if (p.nn && p.st === "on" && HZP.placementDone(p)) h += '<div class="hz-note ok hz-sheikh" role="status">' + (hzEn() ? "We have finished testing what you memorised, praise be to God. Shall we start new memorisation?" : "أتممنا اختبار محفوظك، والحمد لله. أنبدأ الآن حفظًا جديدًا؟") + '</div><button type="button" class="hz-btn block" data-a="nnnew">' + (hzEn() ? "Start new memorisation" : "ابدأ حفظًا جديدًا") + "</button>";   // C22: the offer
    h += (p.st === "pause" ? "" : '<ol class="hz-sts">' + gs + ps + (inst ? hzTl[0] + (skipNew ? "" : s1 + s2) + hzTl[1] : (skipNew ? "" : s1 + s2) + hzTl[0] + hzTl[1]) + "</ol>");
    hzMount(h + "</div></div>");
  }

  // ---------- السبحة ----------
  // A free counter: tap anywhere on the big circle. Each phrase keeps its own count; an optional target buzzes when reached.
  var TASBIH = ["سُبْحَانَ اللَّهِ", "الْحَمْدُ لِلَّهِ", "اللَّهُ أَكْبَرُ", "لَا إِلَهَ إِلَّا اللَّهُ", "أَسْتَغْفِرُ اللَّهَ",
    "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ", "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ", "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ"];
  function showTasbih() {
    titleEl.textContent = "السبحة";
    btnBack.hidden = false;
    var st = load("tasbih", { i: 0, c: {}, goal: 33, total: 0 });
    // The reader's own phrases follow the ready ones (st.mine), and the target can be any number typed in.
    st.mine = st.mine || [];
    var ALL = TASBIH.concat(st.mine); if (st.i >= ALL.length) st.i = 0;
    function cnt() { return st.c[st.i] || 0; }
    var GOALS = [33, 100, 1000, 0]; if (st.goal && GOALS.indexOf(st.goal) < 0) GOALS.splice(3, 0, st.goal);
    view.innerHTML = '<div class="tsb">' +
      '<div class="tsb-ph">' + ALL.map(function (t, i) { return '<button data-i="' + i + '">' + esc(t) + (i >= TASBIH.length ? ' <i class="tsb-x" data-x="' + i + '" aria-label="حذف">×</i>' : "") + "</button>"; }).join("") +
      '<button id="tsbAdd" class="tsb-add">+ ذكر خاص بك</button></div>' +
      '<div class="z-sort tsb-goal"><span>الهدف</span>' + GOALS.map(function (g) { return '<button data-g="' + g + '">' + (g ? ar(g) : "بلا حد") + "</button>"; }).join("") + '<button id="tsbGoal">عدد…</button></div>' +
      '<button class="tsb-btn" id="tsbBtn" aria-label="سبّح"><svg viewBox="0 0 100 100" class="tsb-ring"><circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="45" id="tsbArc"/></svg>' +
      '<span class="tsb-txt" id="tsbTxt"></span><b id="tsbN"></b><small id="tsbOf"></small></button>' +
      '<div class="tsb-foot"><span id="tsbTot"></span><button class="continue" id="tsbReset">' + ic("rep") + "تصفير</button></div></div>";
    var btn = document.getElementById("tsbBtn"), arc = document.getElementById("tsbArc");
    function paint() {
      save("tasbih", st);
      view.querySelectorAll(".tsb-ph button").forEach(function (b) { b.classList.toggle("on", +b.dataset.i === st.i); });
      view.querySelectorAll(".tsb-goal button").forEach(function (b) { b.classList.toggle("on", +b.dataset.g === st.goal); });
      var n = cnt();
      document.getElementById("tsbTxt").textContent = ALL[st.i];
      document.getElementById("tsbN").textContent = ar(n);
      document.getElementById("tsbOf").textContent = st.goal ? "من " + ar(st.goal) + (n >= st.goal ? " ✓" : "") : "";
      document.getElementById("tsbTot").textContent = "المجموع الكلي: " + ar(st.total);
      var f = st.goal ? Math.min(1, n / st.goal) : (n % 100) / 100;
      arc.style.strokeDasharray = (f * 282.7) + " 283";
      btn.classList.toggle("done", !!st.goal && n >= st.goal);
    }
    view.querySelectorAll(".tsb-ph button[data-i]").forEach(function (b) { b.onclick = function (e) {
      var x = e.target.closest(".tsb-x");
      if (x) {
        var k = +x.dataset.x;
        askYes(window.LANG === "en" ? "Delete «" + ALL[k] + "»?" : "تحذف «" + ALL[k] + "»؟", function () {
          st.mine.splice(k - TASBIH.length, 1);
          var c = {}; Object.keys(st.c).forEach(function (j) { j = +j; if (j < k) c[j] = st.c[j]; else if (j > k) c[j - 1] = st.c[j]; }); st.c = c;   // counts follow their phrases
          st.i = st.i === k ? 0 : st.i > k ? st.i - 1 : st.i; save("tasbih", st); showTasbih();
        }, "حذف", true);
        return;
      }
      st.i = +b.dataset.i; paint(); }; });
    document.getElementById("tsbAdd").onclick = function () {
      askText("اكتب الذكر", "", function (t) {
        st.mine.push(t.slice(0, 120)); st.i = TASBIH.length + st.mine.length - 1; save("tasbih", st); showTasbih();
      }, 120);
    };
    document.getElementById("tsbGoal").onclick = function () {
      askText("العدد الذي تريد الوصول إليه", String(st.goal || ""), function (v) {
        v = parseInt(String(v).replace(/[٠-٩]/g, function (d) { return "٠١٢٣٤٥٦٧٨٩".indexOf(d); }), 10);
        if (!(v > 0 && v <= 100000)) return toast("اكتب رقم من ١ لـ ١٠٠٠٠٠");
        st.goal = v; save("tasbih", st); showTasbih();
      }, 8);
    };
    view.querySelectorAll(".tsb-goal button[data-g]").forEach(function (b) { b.onclick = function () { st.goal = +b.dataset.g; paint(); }; });
    btn.onclick = function () {
      var n = st.c[st.i] = cnt() + 1; st.total++;
      // A longer buzz on reaching the target (even with the tap buzz turned off, since it is the point of a sebha).
      var hit = st.goal && n === st.goal, lv = Math.max(1, hapticLevel());
      // Target reached: one long buzz, so it is felt as different from a normal count.
      try {
        if (hit && window.AppBridge && AppBridge.buzzPattern) AppBridge.buzzPattern("700");
        else if (window.AppBridge && AppBridge.buzz) AppBridge.buzz(lv);
        else if (navigator.vibrate) navigator.vibrate(hit ? 700 : 15);
      } catch (e) {}
      btn.classList.remove("pulse"); void btn.offsetWidth; btn.classList.add("pulse");
      paint();
    };
    document.getElementById("tsbReset").onclick = function () { st.c[st.i] = 0; paint(); };
    paint();
  }

  // ---------- اتجاه القبلة ----------
  var KAABA = [21.422487, 39.826206];
  var CITIES = [
    ["القاهرة", 30.0444, 31.2357], ["الجيزة", 30.0131, 31.2089], ["الإسكندرية", 31.2001, 29.9187], ["المنصورة", 31.0409, 31.3785],
    ["طنطا", 30.7865, 31.0004], ["الزقازيق", 30.5877, 31.502], ["بنها", 30.4659, 31.1848], ["شبين الكوم", 30.5594, 31.0124],
    ["دمنهور", 31.0341, 30.4682], ["كفر الشيخ", 31.1107, 30.9388], ["دمياط", 31.4165, 31.8133], ["بورسعيد", 31.2653, 32.3019],
    ["الإسماعيلية", 30.5965, 32.2715], ["السويس", 29.9668, 32.5498], ["الفيوم", 29.3084, 30.8428], ["بني سويف", 29.0661, 31.0994],
    ["المنيا", 28.0871, 30.7618], ["أسيوط", 27.1809, 31.1837], ["سوهاج", 26.5591, 31.6957], ["قنا", 26.1551, 32.716],
    ["الأقصر", 25.6872, 32.6396], ["أسوان", 24.0889, 32.8998], ["الغردقة", 27.2579, 33.8116], ["شرم الشيخ", 27.9158, 34.33],
    ["مرسى مطروح", 31.3543, 27.2373], ["العريش", 31.1316, 33.7984],
    ["مكة المكرمة", 21.3891, 39.8579], ["المدينة المنورة", 24.5247, 39.5692], ["الرياض", 24.7136, 46.6753], ["جدة", 21.4858, 39.1925],
    ["الدمام", 26.4207, 50.0888], ["دبي", 25.2048, 55.2708], ["أبوظبي", 24.4539, 54.3773], ["الدوحة", 25.2854, 51.531],
    ["الكويت", 29.3759, 47.9774], ["المنامة", 26.2285, 50.586], ["مسقط", 23.588, 58.3829], ["صنعاء", 15.3694, 44.191],
    ["عمّان", 31.9454, 35.9284], ["القدس", 31.7683, 35.2137], ["دمشق", 33.5138, 36.2765], ["بيروت", 33.8938, 35.5018],
    ["بغداد", 33.3152, 44.3661], ["الخرطوم", 15.5007, 32.5599], ["طرابلس", 32.8872, 13.1913], ["تونس", 36.8065, 10.1815],
    ["الجزائر", 36.7538, 3.0588], ["الرباط", 34.0209, -6.8416], ["الدار البيضاء", 33.5731, -7.5898], ["نواكشوط", 18.0735, -15.9582],
    ["إسطنبول", 41.0082, 28.9784], ["لندن", 51.5074, -0.1278], ["باريس", 48.8566, 2.3522], ["برلين", 52.52, 13.405],
    ["روما", 41.9028, 12.4964], ["نيويورك", 40.7128, -74.006], ["تورنتو", 43.6532, -79.3832], ["كوالالمبور", 3.139, 101.6869],
    ["جاكرتا", -6.2088, 106.8456], ["كراتشي", 24.8607, 67.0011]
  ];
  function qiblaBearing(lat, lon) {
    var r = Math.PI / 180, f1 = lat * r, f2 = KAABA[0] * r, dl = (KAABA[1] - lon) * r;
    var y = Math.sin(dl), x = Math.cos(f1) * Math.tan(f2) - Math.sin(f1) * Math.cos(dl);
    return (Math.atan2(y, x) / r + 360) % 360;
  }
  function kaabaKm(lat, lon) {
    var r = Math.PI / 180, a = Math.sin((KAABA[0] - lat) * r / 2), b = Math.sin((KAABA[1] - lon) * r / 2);
    return 2 * 6371 * Math.asin(Math.sqrt(a * a + Math.cos(lat * r) * Math.cos(KAABA[0] * r) * b * b));
  }
  var stopQibla = null;
  function showQibla() {
    titleEl.textContent = "اتجاه القبلة";
    btnBack.hidden = false;
    var ticks = "";
    for (var d = 0; d < 360; d += 15) ticks += '<i style="transform:rotate(' + d + 'deg)"' + (d % 90 ? "" : ' class="major"') + "></i>";
    var opts = '<option value="">اختر مدينة…</option>';
    CITIES.forEach(function (c, i) { opts += '<option value="' + i + '">' + c[0] + "</option>"; });
    view.innerHTML = '<div class="qibla">' +
      '<p class="q-status" id="qStatus">جارٍ تحديد موقعك…</p>' +
      '<div class="compass" id="qCompass"><div class="dial" id="qDial">' + ticks +
      '<span class="cd n">ش</span><span class="cd e">ق</span><span class="cd s">ج</span><span class="cd w">غ</span>' +
      '<div class="q-needle" id="qNeedle"><span class="kaaba">🕋\uFE0E</span></div></div><div class="q-top"></div></div>' +
      '<p class="q-angle" id="qAngle"></p><p class="hint q-hint" id="qHint"></p>' +
      '<div class="q-loc"><button class="continue" id="qGps">' + ic("pin") + ' استخدم موقعي الحالي</button>' +
      '<select class="input" id="qCity">' + opts + "</select></div>" +
      '<button class="continue q-pr" id="qPrayer">' + ic("clock") + " مواقيت الصلاة لهذا الموقع</button></div>";
    var status = document.getElementById("qStatus"), dial = document.getElementById("qDial"), needle = document.getElementById("qNeedle");
    var angleEl = document.getElementById("qAngle"), hint = document.getElementById("qHint"), compass = document.getElementById("qCompass");
    var bearing = null, heading = null, shown = 0, buzzed = false, gotHeading = false;
    function setLocation(lat, lon, label) {
      bearing = qiblaBearing(lat, lon);
      save("qiblaLoc", [lat, lon, label || ""]); syncAlarms();
      try { if (window.QiblaBridge && QiblaBridge.setPlace) QiblaBridge.setPlace(lat, lon); } catch (e) {}
      needle.style.transform = "rotate(" + bearing + "deg)";
      angleEl.textContent = "القبلة على " + ar(Math.round(bearing)) + "° من الشمال · المسافة إلى الكعبة " + ar(Math.round(kaabaKm(lat, lon)).toLocaleString("en")) + " كم";
      status.textContent = label ? "الموقع: " + label : "الموقع: " + ar(lat.toFixed(2)) + "، " + ar(lon.toFixed(2));
      paint();
    }
    function paint() {
      if (heading === null) {
        hint.textContent = bearing === null ? "" : "البوصلة غير متاحة على هذا الجهاز: وجّه علامة ش إلى الشمال، والكعبة تشير إلى القبلة.";
        return;
      }
      // Turn the dial the short way round so it never spins a full circle at north.
      var diff = ((-heading - shown) % 360 + 540) % 360 - 180; shown += diff;
      dial.style.transform = "rotate(" + shown + "deg)";
      if (bearing === null) return;
      var off = ((bearing - heading) % 360 + 540) % 360 - 180, ok = Math.abs(off) < 5;
      compass.classList.toggle("aligned", ok);
      hint.textContent = ok ? "أنت متجه إلى القبلة" : (off > 0 ? "استدر يمينًا " : "استدر يسارًا ") + ar(Math.round(Math.abs(off))) + "°";
      if (ok && !buzzed && navigator.vibrate) navigator.vibrate(80);
      buzzed = ok;
    }
    window.qiblaLocation = function (lat, lon) { setLocation(lat, lon, ""); };
    window.qiblaLocationError = function (why) {
      if (bearing !== null) { status.textContent += " (تعذّر تحديث الموقع الآن)"; return; }
      status.textContent = why === "denied" ? "لم يُسمح بالوصول إلى الموقع. اختر مدينتك من القائمة." : "تعذّر تحديد الموقع. شغّل الموقع (GPS) أو اختر مدينتك من القائمة.";
    };
    window.qiblaHeading = function (deg, lowAccuracy) {
      gotHeading = true; heading = deg; paint();
      if (lowAccuracy && bearing !== null && !compass.classList.contains("aligned")) hint.textContent += " · حرّك الهاتف على شكل ٨ لمعايرة البوصلة";
    };
    function requestGps() {
      status.textContent = "جارٍ تحديد موقعك…";
      if (window.QiblaBridge) { window.QiblaBridge.locate(); return; }
      if (!navigator.geolocation) { window.qiblaLocationError(); return; }
      navigator.geolocation.getCurrentPosition(function (p) { setLocation(p.coords.latitude, p.coords.longitude, ""); },
        function (e) { window.qiblaLocationError(e.code === 1 ? "denied" : ""); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 600000 });
    }
    document.getElementById("qGps").onclick = requestGps;
    document.getElementById("qCity").onchange = function () { var c = CITIES[+this.value]; if (c) setLocation(c[1], c[2], c[0]); };
    document.getElementById("qPrayer").onclick = function () { location.hash = "#/prayer"; };

    // Heading: the app's own sensor bridge, or the browser's compass events on the web version.
    var onOrient = null;
    if (window.QiblaBridge) window.QiblaBridge.startCompass();
    else {
      onOrient = function (e) {
        if (typeof e.webkitCompassHeading === "number") window.qiblaHeading(e.webkitCompassHeading);
        else if (e.absolute && e.alpha !== null) window.qiblaHeading((360 - e.alpha) % 360);
      };
      window.addEventListener("deviceorientationabsolute", onOrient);
      window.addEventListener("deviceorientation", onOrient);
    }
    stopQibla = function () {
      if (window.QiblaBridge) window.QiblaBridge.stopCompass();
      if (onOrient) { window.removeEventListener("deviceorientationabsolute", onOrient); window.removeEventListener("deviceorientation", onOrient); }
      window.qiblaHeading = window.qiblaLocation = window.qiblaLocationError = function () {};
      stopQibla = null;
    };
    setTimeout(function () { if (!gotHeading) paint(); }, 1500);

    var saved = load("qiblaLoc", null);
    if (saved) setLocation(saved[0], saved[1], saved[2]);
    if (!(saved && saved[2])) requestGps();   // a city chosen by name stays (the GPS button still works)
  }

  // ---------- الآية: تفسير، إعراب، معاني الكلمات ----------
  // Book files (web/books, built by tools/make_books.py) are plain scripts that call QB / QW / QL, loaded on demand.
  var BK = window.BOOKS || { books: [], lex: [] }, store = {}, loading = {};
  // Play build: books without a publishing licence are dropped (flags.js NO_BOOKS) and their tabs/credits disappear.
  if (window.NO_BOOKS && NO_BOOKS.length) BK.books = BK.books.filter(function (b) { return NO_BOOKS.indexOf(b.id) < 0; });
  document.querySelectorAll("[data-nobook]").forEach(function (x) { if (window.NO_BOOKS && NO_BOOKS.indexOf(x.dataset.nobook) >= 0) x.remove(); });
  if (window.NO_ADHAN_AUDIO) document.querySelectorAll("[data-noadhan]").forEach(function (x) { x.remove(); });
  // ---------- tajweed colours (web/tajweed-data.js, built by tools/make_tajweed.py) ----------
  // TAJWEED.q[s-1][a-1] = flat [start, end, rule, ...] offsets into Q.t; TAJWEED.rules names the rules.
  var TJ_NAMES = ["همزة الوصل", "لام شمسية", "حرف لا يُنطق", "مد عارض أو لين (٢ أو ٤ أو ٦)", "مد منفصل (٤ أو ٥)", "مد متصل (٤ أو ٥)",
    "مد لازم (٦)", "غنة", "إخفاء", "إخفاء شفوي", "إقلاب", "إدغام بغنة", "إدغام بغير غنة", "إدغام شفوي", "إدغام متجانسين", "إدغام متقاربين", "قلقلة"];
  // English names come from i18n.js TJ_EN: «إخفاء» alone would read «Hide» there (the same word is a button).
  function tjName(r) { return window.LANG === "en" && window.TJ_EN && TJ_EN[r] ? TJ_EN[r] : TJ_NAMES[r]; }
  function withTajweed(done) {
    if (window.TAJWEED) { done(); return; }
    need("tj", "tajweed-data.js", function () { if (window.TAJWEED) done(); });
  }
  // The ayah's text with each rule's letters in a coloured span; from/to cut out a stretch of it (for examples).
  function tjHtml(s, a, from, to) {
    var t = Q.t[s - 1][a - 1], sp = (window.TAJWEED && TAJWEED.q[s - 1][a - 1]) || [], out = "", at = from || 0;
    to = to === undefined ? t.length : to;
    for (var i = 0; i < sp.length; i += 3) {
      if (sp[i] < at || sp[i + 1] > to) continue;
      out += esc(t.slice(at, sp[i])) + '<span class="tj tj' + sp[i + 2] + '">' + esc(t.slice(sp[i], sp[i + 1])) + "</span>";
      at = sp[i + 1];
    }
    return out + esc(t.slice(at, to));
  }
  function ayahHtml(s, a) { return tjOn && window.TAJWEED ? tjHtml(s, a) : Q.t[s - 1][a - 1]; }

  window.QU = function (u) { store.usul = u; };
  window.QB = function (id, s, k, rows) { store["b/" + id + "/" + s + "-" + k] = rows; };
  window.QW = function (s, d) { store["w/" + s] = d; };
  window.QL = function (id, c, d) { store["l/" + id + "/" + c] = d; };
  function need(key, src, done) {
    if (store[key]) { done(store[key]); return; }
    (loading[key] = loading[key] || []).push(done);
    if (loading[key].length > 1) return;
    var sc = document.createElement("script");
    sc.src = src;
    sc.onload = sc.onerror = function () { var cbs = loading[key]; delete loading[key]; sc.remove(); cbs.forEach(function (f) { f(store[key] || null); }); };
    document.head.appendChild(sc);
  }
  // done(rows): every passage of the book that covers ayah a (usually one; أسباب النزول can have several).
  function bookText(book, s, a, done) {
    if (!book.files[s]) { done([]); return; }
    var starts = book.files[s], k = 0;
    for (var i = 0; i < starts.length; i++) if (starts[i] <= a) k = i;
    need("b/" + book.id + "/" + s + "-" + k, "books/" + book.id + "/" + s + "-" + k + ".js", function (rows) {
      done((rows || []).filter(function (r) { return r[0] <= a && a <= r[1]; }));
    });
  }
  function balaghaOf(t) {
    var m = t.match(/(?:^|\n)البلاغة:\n/); if (!m) return "";
    var rest = t.slice(m.index + m[0].length), e = rest.search(/\n(?:الإعراب|اللغة|الفوائد|البلاغة):\n/);
    return (e < 0 ? rest : rest.slice(0, e)).trim();
  }
  // المتشابهات: verses that are easily confused with this one (mutashabihat.js). In each, the words that are not in this
  // verse are marked, as that is where a hafiz slips.
  function mutashTab(body, s, a) {
    if (!window.MUTASH) { body.innerHTML = '<p class="hint">جارٍ التحميل…</p>'; need("mut", "mutashabihat.js", function () { if (window.MUTASH && document.body.contains(body)) mutashTab(body, s, a); }); return; }
    var list = MUTASH[s + ":" + a];
    if (!list) { body.innerHTML = '<p class="hint">لا توجد في هذه القائمة آيات متشابهة مع هذه الآية.</p>' + mutashSrc(); return; }
    // Compared without a leading و or ف, so «ويقيمون» counts as the same word as «يقيمون».
    function key(w) { var n = norm(w); return n.length > 3 ? n.replace(/^[وف]/, "") : n; }
    var mine = {}; Q.t[s - 1][a - 1].split(" ").forEach(function (w) { mine[key(w)] = 1; });
    body.innerHTML = '<p class="hint">آيات يكثر الالتباس بينها وبين هذه الآية في الحفظ. الكلمات المختلفة مظللة.</p>' + list.map(function (p) {
      var txt = p.map(function (v) {
        return Q.t[v[0] - 1][v[1] - 1].split(" ").map(function (w) { var n = key(w); return n && !mine[n] ? "<mark>" + w + "</mark>" : w; }).join(" ") +
          ' <span class="ayah-no">﴿' + ar(v[1]) + "﴾</span>";
      }).join(" ");
      var v0 = p[0], ref = "سورة " + Q.s[v0[0] - 1][0] + " · " + (p.length > 1 ? "الآيات " + ar(v0[1]) + "–" + ar(p[p.length - 1][1]) : "الآية " + ar(v0[1]));
      return '<a class="mut" href="#/a/' + v0[0] + "/" + v0[1] + '"><span class="mut-ref">' + ref + '</span><div class="ay-text mut-text">' + txt + "</div></a>";
    }).join("") + mutashSrc();
  }
  function mutashSrc() { return '<p class="about">المصدر: بيانات Quran_Mutashabihat_Data (رخصة CC0) المبنية على عمل القارئ إدريس العاصم، وتشمل أكثر المتشابهات التي يخطئ فيها الحفاظ وليست حصرًا لكل المتشابهات. نص الآيات من المصحف نفسه.</p>'; }
  // Paragraphs, the editors' footnotes [[...]] in small type, and Quran quotes ﴿...﴾ in the mushaf font.
  // 5.43: every Quran quote inside other text gets the .qq colour (--quote). ﴿…﴾ and {…} mark Quran by themselves; ( ) and « » only
  // when the words inside are really in the Quran (so a «الأول» numbering or a (جيد) gloss stays plain). one = a single word is enough
  // (i'rab headers, tajweed lessons); otherwise two words or more.
  var qAll = null, qMemo = {};
  function quranHas(txt, one) {
    var n = norm(txt);
    if (n.length < 2 || (!one && n.indexOf(" ") < 0)) return false;
    if (!qAll) { qAll = " "; for (var s = 0; s < 114; s++) for (var a = 0; a < Q.q[s].length; a++) qAll += norm(Q.q[s][a]) + " "; }
    var r = qMemo[n];
    if (r === undefined) r = qMemo[n] = qAll.indexOf(" " + n + " ") >= 0;
    return r;
  }
  function qmark(h, one) {
    var wrap = function (m, g) { return g.indexOf("<") < 0 && quranHas(g, one) ? '<span class="qq">' + m + "</span>" : m; };
    return h.replace(/\(([^()]+)\)/g, wrap).replace(/«([^«»]+)»/g, wrap);
  }
  function richText(t, one) {
    return esc(t).split(/\n+/).map(function (p) {
      p = p.replace(/\[\[([\s\S]*?)\]\]/g, '<span class="fn">$1</span>').replace(/﴿([^﴾]*)﴾/g, '<span class="qq">﴿$1﴾</span>')
        .replace(/\{([^{}\d][^{}]*)\}/g, '<span class="qq">﴿$1﴾</span>');
      return "<p>" + qmark(p, one) + "</p>";
    }).join("");
  }
  window.QA_richText = richText; window.QA_qmark = qmark;
  function showAyah(s, a, tab) {
    var meta = Q.s[s - 1];
    titleEl.textContent = "سورة " + meta[0] + " · " + ar(a);
    btnBack.hidden = false;
    tab = tab || load("ayahTab", "tafsir");
    save("ayahTab", tab);
    var tabs = [["tafsir", "التفسير"], ["tajweed", "التجويد"], ["qiraat", "القراءات"], ["asbab", "أسباب النزول"], ["irab", "الإعراب"], ["balagha", "البلاغة"], ["mutash", "المتشابهات"], ["words", "معاني الكلمات"]].filter(function (t) { return (t[0] !== "irab" && t[0] !== "balagha") || BK.books.some(function (b) { return t[0] === "balagha" ? b.id === "darwish" : b.kind === "irab"; }); });
    if (!tabs.some(function (t) { return t[0] === tab; })) tab = "tafsir";
    if ((tjOn || tab === "tajweed") && !window.TAJWEED) { withTajweed(function () { if (location.hash.indexOf("#/a/" + s + "/" + a) === 0) route(); }); }
    // The English translation of the ayah under it (its own switch here, kept between visits).
    var ayTr = load("ayahTr", false), notes = load("notes", {}), note = notes[s + ":" + a] || "";
    if (ayTr && !window.TR_EN) withTranslation(function () { if (location.hash.indexOf("#/a/" + s + "/" + a) === 0) route(); });
    view.innerHTML = '<div class="ay-head"><div class="ay-text">' + (tab === "tajweed" && window.TAJWEED ? tjHtml(s, a) : ayahHtml(s, a)) + ' <span class="ayah-no">﴿' + ar(a) + "﴾</span></div>" +
      (ayTr && window.TR_EN ? '<div class="ay-tr" dir="ltr" lang="en">' + esc(TR_EN[s - 1][a - 1]) + "<small>Saheeh International</small></div>" : "") +
      '<div class="ay-nav"><button id="ayPrev">الآية السابقة</button><button id="ayPage">صفحة ' + ar(pageOf(s, a)) + '</button><button id="ayNext">الآية التالية</button></div>' +
      (note ? '<div class="ay-note"><small>ملاحظتي</small>' + esc(note).replace(/\n/g, "<br>") + "</div>" : "") +
      '<div class="ay-acts"><button id="ayTr" class="ay-tr-btn' + (ayTr ? " on" : "") + '">' + ic("text") + (ayTr ? "إخفاء الترجمة" : "الترجمة") + "</button>" +
      '<button id="ayNote" class="ay-tr-btn">' + ic("edit") + "ملاحظة" + "</button>" +
      '<button id="ayShare" class="ay-tr-btn">' + ic("share") + "مشاركة</button></div></div>" +
      '<div class="tabs ay-tabs">' + tabs.map(function (t) { return '<button data-t="' + t[0] + '"' + (t[0] === tab ? ' class="on"' : "") + ">" + t[1] + "</button>"; }).join("") + "</div>" +
      '<div id="ayBody"></div>';
    window.scrollTo(0, 0);
    function goto(s2, a2, t2) { history.replaceState(null, "", "#/a/" + s2 + "/" + a2 + "?t=" + (t2 || tab)); route(); }
    var prev = a > 1 ? [s, a - 1] : s > 1 ? [s - 1, Q.s[s - 2][3]] : null, next = a < meta[3] ? [s, a + 1] : s < 114 ? [s + 1, 1] : null;
    document.getElementById("ayPrev").disabled = !prev;
    document.getElementById("ayNext").disabled = !next;
    document.getElementById("ayPrev").onclick = function () { if (prev) goto(prev[0], prev[1]); };
    document.getElementById("ayNext").onclick = function () { if (next) goto(next[0], next[1]); };
    document.getElementById("ayPage").onclick = function () { openAyahPage(s, a); };
    document.getElementById("ayTr").onclick = function () { save("ayahTr", !ayTr); var y = window.scrollY; route(); window.scrollTo(0, y); };
    document.getElementById("ayShare").onclick = function () { shareDialog(s, a); };
    document.getElementById("ayNote").onclick = function () { noteDialog(s, a, function () { var y = window.scrollY; route(); window.scrollTo(0, y); }); };
    view.querySelectorAll(".ay-tabs button").forEach(function (b) { b.onclick = function () { goto(s, a, b.dataset.t); }; });
    var body = document.getElementById("ayBody");
    if (tab === "words") wordsTab(body, s, a);
    else if (tab === "mutash") mutashTab(body, s, a);
    else if (tab === "tajweed") needLessons(function () { if (document.body.contains(body)) tajweedTab(body, s, a); });
    else bookTab(body, s, a, tab);
    // Centre the active tab. Run again after layout and after the web fonts load: tab widths change when the font arrives,
    // which left the strip scrolled to the wrong end on the phone (the active tab off-screen).
    var tabsEl = view.querySelector(".ay-tabs");
    function showOnTab() {
      var on = tabsEl && tabsEl.isConnected && tabsEl.querySelector(".on");
      if (!on) return;
      var y = window.scrollY;   // scrollIntoView on the tab must not move the page
      if (on.scrollIntoView) on.scrollIntoView({ inline: "center", block: "nearest" });
      window.scrollTo(window.scrollX, y);
    }
    showOnTab(); requestAnimationFrame(showOnTab);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(showOnTab);
  }
  function showOnChip(box) { var on = box.querySelector(".chips .on"); if (on) on.scrollIntoView({ inline: "center", block: "nearest" }); }
  function chips(list, cur, attr) {
    return '<div class="chips">' + list.map(function (x) {
      return '<button ' + attr + '="' + x[0] + '"' + (x[0] === cur ? ' class="on"' : "") + ">" + x[1] + "</button>";
    }).join("") + "</div>";
  }
  function bookTab(body, s, a, kind) {
    // البلاغة: the «البلاغة» sections of Muhyi al-Din Darwish's «إعراب القرآن وبيانه».
    var books = BK.books.filter(function (b) { return kind === "balagha" ? b.id === "darwish" : b.kind === kind; });
    if (!books.length) { body.innerHTML = '<p class="hint">الكتب غير موجودة في هذه النسخة.</p>'; return; }
    var cur = load("book." + kind, books[0].id);
    if (!books.some(function (b) { return b.id === cur; })) cur = books[0].id;
    function render() {
      var book = books.filter(function (b) { return b.id === cur; })[0];
      body.innerHTML = (books.length > 1 ? chips(books.map(function (b) { return [b.id, b.title]; }), cur, "data-b") : "") +
        (kind === "qiraat" ? '<a class="learn-link" href="#/qiraat">القراء العشرة ورواتهم، ومعاني الرموز، والأصول العامة ‹</a>' : "") +
        '<div class="book"><p class="hint">' + (books.length > 1 ? "" : book.title + " · ") + book.author + '</p><div class="book-text"><p class="hint">جارٍ التحميل…</p></div></div>';
      body.querySelectorAll("[data-b]").forEach(function (c) { c.onclick = function () { cur = c.dataset.b; save("book." + kind, cur); render(); }; });
      showOnChip(body);
      bookText(book, s, a, function (hits) {
        var box = body.querySelector(".book-text"); if (!box || cur !== book.id) return;
        if (kind === "balagha") hits = hits.map(function (h) { return [h[0], h[1], balaghaOf(h[2])]; }).filter(function (h) { return h[2]; });
        if (!hits.length) {
          box.innerHTML = '<p class="hint">' + (kind === "asbab" ? "لم يذكر الواحدي سببًا لنزول هذه الآية." :
            kind === "balagha" ? "لم يذكر الكتاب فنونًا بلاغية خاصة بهذه الآية." :
            kind === "qiraat" ? "لم يذكر ابن الجزري في هذه الآية خلافًا خاصًا بكلماتها. أما الأصول العامة (كالمد والإمالة والهمز) فتجدها في صفحة القراءات العشر." :
            "لا يوجد نص لهذه الآية في هذا الكتاب.") + "</p>";
          return;
        }
        var what = { irab: "إعراب", tafsir: "تفسير", asbab: "سبب نزول", balagha: "بلاغة" }[kind];
        box.innerHTML = hits.map(function (hit) {
          var span = hit[0] === hit[1] ? "" : hit[0] === 1 && hit[1] === Q.s[s - 1][3] ? "عن السورة كلها" : what + " الآيات " + ar(hit[0]) + "–" + ar(hit[1]) + " معًا";
          return (span ? '<p class="span-note">' + span + "</p>" : "") + richText(hit[2], kind === "irab" || kind === "balagha" || book.id === "tanwir");
        }).join('<hr class="sep">');
      });
    }
    render();
  }
  // Tajweed tab: each rule met in the ayah, with the words it is in and what it means.
  function tajweedTab(body, s, a) {
    if (!window.TAJWEED) { body.innerHTML = '<p class="hint">جارٍ التحميل…</p>'; return; }
    var t = Q.t[s - 1][a - 1], sp = TAJWEED.q[s - 1][a - 1], by = {}, order = [];
    for (var i = 0; i < sp.length; i += 3) {
      var r = sp[i + 2], b = t.lastIndexOf(" ", sp[i]) + 1, e = t.indexOf(" ", sp[i + 1] - 1);
      if (e < 0) e = t.length;
      if (!by[r]) { by[r] = []; order.push(r); }
      var w = tjHtml(s, a, b, e);
      if (by[r].indexOf(w) < 0) by[r].push(w);
    }
    order.sort(function (x, y) { return x - y; });
    var lessons = window.TAJWEED_LESSONS || [];
    body.innerHTML = (order.length ? "" : '<p class="hint">لا توجد في هذه الآية أحكام ملوّنة غير المد الطبيعي.</p>') +
      order.map(function (r) {
        var les = lessons.filter(function (l) { return l.rule === r; })[0];
        return '<div class="tj-rule"><div class="tj-head"><i class="tj-dot tjb' + r + '"></i>' + tjName(r) + "</div>" +
          '<div class="tj-words">' + by[r].join('<span class="tj-sep">،</span> ') + "</div>" +
          (les ? '<p class="tj-why">' + qmark(les.p[0], true) + "</p>" : "") + "</div>";
      }).join("") +
      '<a class="learn-link" href="#/tajweed">دروس أحكام التجويد لرواية حفص ‹</a>' +
      '<p class="hint">المد الطبيعي (حركتان) غير ملوّن. ألوان التجويد مأخوذة من بيانات مشروع quran-tajweed المفتوحة.</p>';
  }
  function needLessons(done) {
    if (window.TAJWEED_LESSONS) { done(); return; }
    need("tjl", "tajweed-lessons.js", function () { if (window.TAJWEED_LESSONS) done(); });
  }

  function showTajweed() {
    titleEl.textContent = "أحكام التجويد";
    btnBack.hidden = false;
    view.innerHTML = '<p class="hint">جارٍ التحميل…</p>';
    needLessons(function () { withTajweed(function () {
      if (location.hash !== "#/tajweed") return;
      var L = window.TAJWEED_LESSONS;
      var legend = '<div class="tj-legend">' + TJ_NAMES.map(function (n, r) {
        return '<span><i class="tj-dot tjb' + r + '"></i>' + tjName(r) + "</span>";
      }).join("") + "</div>";
      view.innerHTML = '<div class="learn-hero"><b>أحكام التجويد</b><span>رواية حفص عن عاصم من طريق الشاطبية</span></div>' +
        '<div class="learn-card"><h3>ألوان التجويد في عرض النص</h3>' + legend +
        '<p class="hint">تظهر الألوان في عرض النص وفي صفحة الآية، ويمكن إيقافها من الإعدادات. صفحات المصحف المصوّرة تبقى كما طُبعت.</p></div>' +
        L.map(function (l, i) {
          return '<details class="learn-card"' + (i === 0 ? " open" : "") + "><summary>" +
            (l.rule !== undefined ? '<i class="tj-dot tjb' + l.rule + '"></i>' : "") + l.t + "</summary>" +
            l.p.map(function (x) { return "<p>" + qmark(x, true) + "</p>"; }).join("") +
            (l.ex ? '<div class="tj-examples">' + l.ex.map(function (e) {
              var words = Q.t[e[0] - 1][e[1] - 1].split(" "), from = words.slice(0, e[2]).join(" ").length + (e[2] ? 1 : 0),
                to = from + words.slice(e[2], e[2] + e[3]).join(" ").length;
              return '<button data-s="' + e[0] + '" data-a="' + e[1] + '"><span class="tj-ex">' + tjHtml(e[0], e[1], from, to) + "</span><small>" +
                Q.s[e[0] - 1][0] + " " + ar(e[1]) + "</small></button>";
            }).join("") + "</div>" : "") + "</details>";
        }).join("");
      view.querySelectorAll(".tj-examples button").forEach(function (b) {
        b.onclick = function () { location.hash = "#/a/" + b.dataset.s + "/" + b.dataset.a + "?t=tajweed"; };
      });
    }); });
  }

  // The ten readers: who they are, the book's shorthand, then the usul chapters of تحبير التيسير.
  var READERS = [["نافع المدني", "قالون", "ورش"], ["ابن كثير المكي", "البزي", "قنبل"], ["أبو عمرو البصري", "الدوري", "السوسي"],
    ["ابن عامر الشامي", "هشام", "ابن ذكوان"], ["عاصم الكوفي", "شعبة (أبو بكر)", "حفص"], ["حمزة الكوفي", "خلف", "خلاد"],
    ["الكسائي الكوفي", "أبو الحارث", "الدوري"], ["أبو جعفر المدني", "ابن وردان", "ابن جماز"], ["يعقوب الحضرمي", "رويس", "روح"],
    ["خلف العاشر", "إسحاق", "إدريس"]];
  var TERMS = [["الحرميان", "نافع وابن كثير"], ["المدنيان", "نافع وأبو جعفر"], ["البصريان", "أبو عمرو ويعقوب"],
    ["الكوفيون", "عاصم وحمزة والكسائي"], ["الأخوان", "حمزة والكسائي"], ["الابنان", "ابن كثير وابن عامر"],
    ["أبو بكر", "شعبة راوي عاصم"], ["الباقون", "بقية القراء العشرة غير من ذُكر"]];
  function showQiraat() {
    titleEl.textContent = "القراءات العشر";
    btnBack.hidden = false;
    var html = '<div class="learn-hero"><b>القراءات العشر</b><span>من «تحبير التيسير في القراءات العشر» لابن الجزري (ت ٨٣٣هـ)</span></div>' +
      '<div class="learn-card"><h3>القراء العشرة ورواتهم</h3><div class="readers">' +
      READERS.map(function (r, i) { return '<div><span class="num"><span>' + ar(i + 1) + "</span></span><b>" + r[0] + "</b><small>" + r[1] + " · " + r[2] + "</small></div>"; }).join("") +
      '</div><div class="hint">المصحف في هذا التطبيق برواية حفص عن عاصم.</div></div>' +   // a div: .learn-card p is book text the translation skips
      '<div class="learn-card"><h3>رموز يستعملها الكتاب</h3><div class="terms">' +
      TERMS.map(function (t) { return "<div><b>" + t[0] + "</b><span>" + t[1] + "</span></div>"; }).join("") +
      '</div><p class="hint">أصل الكتاب «التيسير» لأبي عمرو الداني في القراءات السبع، وزاد عليه ابن الجزري القراءات الثلاث (أبا جعفر ويعقوب وخلفًا) وما يبدأ بقوله «قلت».</p></div>' +
      '<div class="learn-card"><h3>كيف تقرأ الخلاف في آية؟</h3><p>افتح أي آية (اضغط عليها ثم «تفسير وإعراب ومعاني») واختر تبويب «القراءات»، فيظهر كلام ابن الجزري عن كلماتها.</p></div>' +
      '<h3 class="learn-sub">أصول القراءات</h3><div id="usul"><p class="hint">جارٍ التحميل…</p></div>';
    view.innerHTML = html;
    need("usul", "books/qiraat-usul.js", function (u) {
      var box = document.getElementById("usul"); if (!box) return;
      if (!u) { box.innerHTML = '<p class="hint">تعذّر التحميل.</p>'; return; }
      box.innerHTML = u.map(function (c) {
        return '<details class="learn-card"><summary>' + esc(c[0]) + '</summary><div class="book-text">' + richText(c[1]) + "</div></details>";
      }).join("");
    });
  }

  function wordsTab(body, s, a, pick0, tok) {
    body.innerHTML = '<p class="hint">جارٍ التحميل…</p>';
    need("w/" + s, "books/words/" + s + ".js", function (d) {
      var words = d && d[a];
      if (!words) { body.innerHTML = '<p class="hint">تعذّر تحميل كلمات الآية.</p>'; return; }
      var pick = pick0 >= 0 && pick0 < words.length ? pick0 : -1;
      // the tapped word by its letters (a few ayat split their words differently from the text): the nearest same word
      if (tok && pick >= 0 && norm(words[pick][0]) !== norm(tok)) {
        var best = -1; words.forEach(function (w, i) { if (norm(w[0]) === norm(tok) && (best < 0 || Math.abs(i - pick0) < Math.abs(best - pick0))) best = i; });
        if (best >= 0) pick = best;
      }
      words.forEach(function (w, i) { if (pick < 0 && w[1] >= 0) pick = i; });
      var dict = load("dict", BK.lex.length ? BK.lex[0].id : "");
      function render() {
        var html = '<div class="words">' + words.map(function (w, i) {
          return '<button data-w="' + i + '" class="' + (i === pick ? "on" : "") + (w[1] < 0 ? " noroot" : "") + '">' + w[0] + "</button>";
        }).join("") + "</div>";
        var w = words[pick];
        if (!w) { body.innerHTML = html + '<p class="hint">لا توجد في هذه الآية كلمات لها جذر.</p>'; return; }
        if (w[1] < 0) { body.innerHTML = html + '<p class="hint">«<span class="qq">' + w[0] + "</span>» حرف أو ضمير، وليس لها جذر في المعاجم.</p>"; bind(); return; }
        var root = BK.roots[w[1]];
        if (BK.lex.length && !BK.lex.some(function (l) { return l.id === dict; })) dict = BK.lex[0].id;
        html += '<p class="root">الجذر: <b>' + root.split("").join(" ") + "</b></p>" +
          chips(BK.lex.map(function (l) { return [l.id, l.title + (l.has.indexOf(w[1]) < 0 ? " ·" : "")]; }), dict, "data-d") +
          '<div class="book"><p class="hint">' + (BK.lex.filter(function (l) { return l.id === dict; })[0] || {}).author + '</p><div class="book-text lex"><p class="hint">جارٍ التحميل…</p></div></div>';
        body.innerHTML = html; bind(); showOnChip(body);
        var c = Math.floor(w[1] / 40), want = w[1], d0 = dict;
        need("l/" + dict + "/" + c, "books/lex/" + dict + "/" + c + ".js", function (entries) {
          var box = body.querySelector(".book-text"); if (!box || want !== words[pick][1] || d0 !== dict) return;
          var t = entries && entries[want];
          box.innerHTML = t ? richText(t) : '<p class="hint">لا توجد مادة «' + root + "» في هذا المعجم.</p>";
        });
      }
      function bind() {
        body.querySelectorAll("[data-w]").forEach(function (b) { b.onclick = function () { pick = +b.dataset.w; render(); }; });
        body.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = function () { dict = b.dataset.d; save("dict", dict); render(); }; });
      }
      render();
    });
  }

  // S9 (5.18): a long press on a word in the text view opens its meaning (root + dictionaries, the words tab) in a
  // dialog. A plain tap still opens the ayah bar, and in hifz mode the long press does nothing (it would show hidden words).
  function wordSheet(s, a, wi, tok) {
    var d = el('<div class="dlg-back"><div class="dlg wm-dlg"><b>معنى الكلمة · سورة ' + Q.s[s - 1][0] + " " + ar(a) + '</b><div class="wm-body"></div>' +
      '<div class="dlg-btns"><button class="wm-ayah">التفسير والإعراب</button><button class="dlg-ok">تم</button></div></div></div>').firstChild;
    document.body.appendChild(d);
    // the finger of the long press is still down when the sheet opens: Android would select the text under it (5.19)
    var unsel = function () { try { var g = window.getSelection(); if (g && g.rangeCount) g.removeAllRanges(); } catch (er) {} };
    unsel(); document.addEventListener("selectionchange", unsel); setTimeout(function () { document.removeEventListener("selectionchange", unsel); unsel(); }, 1200);
    d.querySelector(".dlg-ok").onclick = function () { d.remove(); };
    d.querySelector(".wm-ayah").onclick = function () { d.remove(); location.hash = "#/a/" + s + "/" + a; };
    d.onclick = function (e) { if (e.target === d) d.remove(); };
    wordsTab(d.querySelector(".wm-body"), s, a, wi, tok);
  }
  // which word of the ayah span sp is under the point (x, y): its place among the ayah's words (rWords), or -1
  function wordAt(sp, x, y) {
    var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (!r || !sp.contains(r.startContainer)) return -1;
    var no = sp.querySelector(".ayah-no"); if (no && no.contains(r.startContainer)) return -1;
    var pre = document.createRange(); pre.setStart(sp, 0); pre.setEnd(r.startContainer, r.startOffset);
    var toks = pre.toString().split(" "), last = toks.pop();
    var real = function (w) { return norm(w).replace(/\s/g, ""); };
    var i = toks.filter(real).length; if (!real(last) && !toks.length) return 0;
    return i;
  }
  window.QA_wordAt = wordAt;

  // ---------- ملء الشاشة على المصحف ----------
  // Going in or out of full screen, the page glides from its old place and size to the new one (FLIP) instead of
  // jumping; the WebView resize that follows (immersive system bars) gets one more glide (5.11 G2).
  var fsFlipUntil = 0, fsFlipRects = null;
  function fsBoxes() { return [].slice.call(document.querySelectorAll("#view .page-wrap .page-box")); }
  // Where a page box is drawn now: its rect, and its crop as fractions [top, right, bottom, left] read from the computed clip-path (so a glide
  // in progress is read as it is drawn). Page boxes only; the vertical list's rows have no crop.
  function fsBoxState(b) {
    var r = b.getBoundingClientRect(), v = [0, 0, 0, 0], m = b.classList.contains("page-box") && /^inset\((.*)\)$/.exec(getComputedStyle(b).clipPath);
    if (m) { var n = m[1].split(/\s+/).map(function (x) { return (parseFloat(x) || 0) / 100; }); v = n.length === 1 ? [n[0], n[0], n[0], n[0]] : n.length === 2 ? [n[0], n[1], n[0], n[1]] : n.length === 3 ? [n[0], n[1], n[2], n[1]] : n; }
    return { left: r.left, top: r.top, width: r.width, height: r.height, crop: v };
  }
  function fsFlipStart() { var bs = fsBoxes(); return bs.length ? bs.map(function (b) { return [b, fsBoxState(b)]; }) : null; }
  function fsInset(c) { return "inset(" + c.map(function (v) { return (v * 100).toFixed(3) + "%"; }).join(" ") + ")"; }
  // FLIP: the layout is already the new one; each element is drawn as it was (translate + scale of the box, the two axes separately, and
  // its old crop) and glides to the new layout. Full screen size modes change the crop as well as the box, so the clip-path glides too:
  // the visible page then starts exactly where it was and the picture does not pop. fl = [[element, old state], ...]
  function fsFlip(fl) {
    var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var lay = [];
    fl.forEach(function (x) {
      var b = x[0], r0 = x[1]; if (!b.isConnected) return;
      b.style.transition = "none"; b.style.transform = b.style.clipPath = "";
      var r1 = fsBoxState(b); lay.push([b, r1]); if (!r1.width || !r1.height || reduce) return;
      var sx = r0.width / r1.width, sy = r0.height / r1.height, dx = r0.left - r1.left, dy = r0.top - r1.top, c = (r0.crop || [0, 0, 0, 0]).some(function (v, i) { return Math.abs(v - r1.crop[i]) > 0.0005; });
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.005 && Math.abs(sy - 1) < 0.005 && !c) return;
      var box = b.classList.contains("page-box");
      b.style.transformOrigin = "0 0";
      b.style.transform = "translate(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ")";
      if (box) b.style.clipPath = fsInset(r0.crop || [0, 0, 0, 0]);
      void b.offsetWidth;
      var tr = " .42s cubic-bezier(.4,0,.2,1)";
      b.style.transition = "transform" + tr + (box ? ", clip-path" + tr : ""); b.style.transform = ""; if (box) b.style.clipPath = fsInset(r1.crop);
      clearTimeout(b._fsT); b._fsT = setTimeout(function () { b.style.transition = b.style.transformOrigin = b.style.clipPath = ""; }, 460);
    });
    fsFlipUntil = Date.now() + 900; fsFlipRects = lay;
  }
  // the resize from immersive(): glide from where the page was laid out before it (only when the insets are not known, see fsPend)
  window.addEventListener("resize", function () {
    if (fsPend) { fsLand(); return; }
    if (Date.now() > fsFlipUntil || !fsFlipRects) return;
    // where each page is drawn right now: its layout before the resize moved by the running glide
    var fl = fsFlipRects.map(function (x) {
      var b = x[0], r = x[1], m = new DOMMatrix(getComputedStyle(b).transform === "none" ? undefined : getComputedStyle(b).transform);
      return [b, { left: r.left + m.e, top: r.top + m.f, width: r.width * m.a, height: r.height * m.d, crop: fsBoxState(b).crop }];
    });
    fsFlipRects = null; fsFlipUntil = 0; fsFlip(fl);
  });
  // 5.11 G2 5c/5d: hiding the system bars both grows the WebView and moves its top up by the status bar (MainActivity pads it
  // by the insets), which a CSS glide cannot see: the page went down, jumped up 24 px and glided back. AppBridge.insets()
  // tells where the WebView will be, so the page is laid out for the final viewport (--vh) and shifted by the coming move
  // (--fsdy) at once: ONE glide goes straight to its last place, and when the resize lands both are cleared in the same
  // frame (the CSS moves by S, the WebView by -S: nothing moves on screen).
  var fsNorm = null, fsPend = null;   // fsNorm: [S, G] = top shift and height growth of full screen, read while the bars show
  function fsInsets() {
    try { var t = window.AppBridge && AppBridge.insets && AppBridge.insets(); if (!t) return null; var a = t.split(",").map(Number);
      return a.length === 4 && a.every(isFinite) ? [a[0] - a[2], a[0] + a[1] - a[2] - a[3]] : null; } catch (e) { return null; }
  }
  var fsDy = 0;   // --fsdy now
  function fsVar(k, v) { if (k === "--fsdy") fsDy = v || 0; if (v === null) root.style.removeProperty(k); else root.style.setProperty(k, v + "px"); }
  // the resize came (or never will): the page is laid out for the real viewport again
  function fsLand(timedOut) {
    var pd = fsPend; fsPend = null; if (!pd) return; clearTimeout(pd.t);
    if (timedOut && !pd.vr) { var fl = fsFlipStart(); fsVar("--vh", null); fsVar("--fsdy", 0); if (fl) fsFlip(fl); return; }
    fsVar("--vh", null); fsVar("--fsdy", timedOut ? 0 : pd.after);
  }
  // A tap on a mushaf page hides the bars and buttons a moment later, leaving only the page; the next tap brings them back.
  var fsT = 0;
  function fsSet(on) {
    clearTimeout(fsT);
    if (on) { fsAuto = false; hzFs = false; }
    if (document.body.classList.contains("fs") === on) return;
    var bar = document.querySelector(".bar"), h = bar ? bar.offsetHeight : 0, vr = document.body.classList.contains("vread");
    if (h) root.style.setProperty("--barh", h + "px");   // the bar's height, so its space can shrink with the slide (style.css body.fs .bar)
    if (fsPend) fsLand(true);
    // vertical reading: the page on screen stays where it is while the bars go or come back (its top is put back
    // after the change and once more after the layout settles), so full screen never moves to another page; its size change
    // (the side padding goes) glides like the single page (5.11 G2 5c)
    var anc = null, t0 = 0, vis = [];
    if (vr) { var vb = document.querySelectorAll(".vp-c"); for (var i = 0; i < vb.length; i++) { var r = vb[i].getBoundingClientRect(); if (r.bottom > 80 && !anc) { anc = vb[i]; t0 = r.top; } if (r.bottom > 0 && r.top < innerHeight) vis.push([vb[i], r]); else if (anc) break; } }
    var fl = vr ? (vis.length ? vis : null) : fsFlipStart();
    var dy0 = fsDy;
    if (on) { bridgeSet(window.AppBridge, "fsStatus", fsStatus); var ins = fsInsets(); if (ins) fsNorm = ins; }   // the insets depend on whether the status bar stays
    var sg = fsNorm && window.AppBridge && AppBridge.immersive ? fsNorm : null;
    if (sg && (sg[0] || sg[1])) {
      // vertical: the list keeps its place, so only the WebView's move is made up for (by S while the bars are hidden)
      fsPend = { vr: vr, after: vr ? (on ? sg[0] : 0) : 0, t: setTimeout(function () { fsLand(true); }, 900) };
      fsVar("--vh", innerHeight + (on ? sg[1] : -sg[1]));
      fsVar("--fsdy", vr ? (on ? 0 : sg[0]) : (on ? -sg[0] : sg[0]));
    }
    document.body.classList.toggle("fs", on);
    // (the --fsdy shift that makes up for the WebView's move is not undone by the scroll)
    if (anc) { var fix = function () { if (!anc.isConnected || !document.body.classList.contains("vread")) return; var d = anc.getBoundingClientRect().top - t0 - (fsDy - dy0); if (Math.abs(d) > 1) window.scrollBy(0, d); }; fix(); requestAnimationFrame(fix); setTimeout(fix, 320); }
    if (fl) fsFlip(fl);
    // the system bars go (or come back) together with the glide: with the insets known the resize no longer moves the page
    clearTimeout(fsImmT);
    var imm = function () { try { if (window.AppBridge && AppBridge.immersive) AppBridge.immersive(on); } catch (e) {} };
    if (on && !sg) fsImmT = setTimeout(function () { if (document.body.classList.contains("fs")) imm(); }, 440); else imm();
  }
  var fsImmT = 0;
  document.addEventListener("click", function (e) {
    // While auto-scroll runs in full screen a tap anywhere (but on its own bar) brings the bars back; the scrolling goes on.
    if (auto.on && autoFs && document.body.classList.contains("fs") && !e.target.closest("#autoBar")) { e.stopPropagation(); e.preventDefault(); autoFs = false; fsSet(false); return; }
    if (!/^#\/p\//.test(location.hash) || !e.target.closest(".page-box")) return;
    if (Date.now() - pinchAt < 500) { e.stopPropagation(); e.preventDefault(); return; }   // the click a pinch leaves behind
    if (document.body.classList.contains("fs")) { e.stopPropagation(); e.preventDefault(); fsSet(false); return; }
    clearTimeout(fsT); fsT = setTimeout(function () { if (/^#\/p\//.test(location.hash) && !window.QA_NOFS && !hifz.on && !document.getElementById("ayahBar")) fsSet(true); }, 1200);   // not while an ayah is chosen
  }, true);

  // While that first full screen is pending, every touch or scroll starts the 5 s again.
  var fsAuto = false;
  ["pointerdown", "wheel", "touchmove"].forEach(function (ev) {
    document.addEventListener(ev, function () { if (fsAuto && /^#\/p\//.test(location.hash) && !document.body.classList.contains("fs")) fsLater(5000); }, { passive: true, capture: true });
  });
  // Sprint 2 #26: a hifz test / hifz mode on the mushaf pages goes full screen after 3 s (and again 3 s after the mic starts);
  // the hifz bar is not one of the bars body.fs hides, so it stays usable; any tap leaves full screen (the capture handler above)
  var hzFs = false, hzFsPend = false;
  function hifzFsLater(ms) { hzFs = true; fsAuto = false; fsLater(ms); }
  function fsLater(ms) {
    clearTimeout(fsT); fsT = setTimeout(function () { if (/^#\/p\//.test(location.hash) && !window.QA_NOFS && (!hifz.on || hzFs) && !document.getElementById("ayahBar") && !rd.on) fsSet(true); }, ms);
  }
  var wasPage = false, htRecNow = null;   // htRecNow: the hifz test's MediaRecorder while it records
  // The mic sessions of the hifz / mutashabihat tests and the test recorder end when the view goes (a carried hifz test keeps its session)
  function testMicOff() {
    if (htv && htv.on && !htv.carry) { htv.on = false; Mic.stop(); }
    if (mtv && mtv.on) mtvOff();
    if (htRecNow) { try { htRecNow.stop(); } catch (e) {} }
  }
  function route() {
    hzPendFlush();   // C11: leaving the programme (a route change) settles a pending attempt; also runs at app start
    window.qkTurn = null;   // set again only by the mushaf page view (the strip turns pages there, not in vertical reading)
    var wasHome = homeShown; homeShown = false;   // only the home branch below restores it, so entering home from another screen resets the scroll
    testMicOff(); capHoldOff();
    // the backup reminder (S10): home, then Settings opened at the backup row
    if (location.hash === "#/backup") { history.replaceState(null, "", "#/"); setTimeout(function () {
      document.getElementById("btnSettings").click(); var b = document.getElementById("bkOut"); if (b) { setOpenFor(b); b.scrollIntoView({ block: "center" }); } }, 50); }
    ayahBar(null);
    var isPage = /^#\/p\//.test(location.hash);
    if (!isPage) fsSet(false);
    else if (!wasPage) { fsAuto = true; fsLater(5000); }   // opening the mushaf goes full screen after 5 s without a touch
    if (isPage && hzFsPend && hifz.on) { hzFsPend = false; hifzFsLater(3000); } else if (!isPage) hzFsPend = false;
    var pageToPage = isPage && wasPage;   // a page turn: no view-entry fade (it dimmed and nudged the page as it settled, 5.11 G2)
    wasPage = isPage;
    autoSet(false); zikrSpeech.stop();
    document.body.classList.remove("vread");
    if (vObs) { vObs.disconnect(); vObs = null; }   // 5.36 #25: the vertical view is being replaced
    document.body.classList.toggle("reading", /^#\/(p|s)\//.test(location.hash));
    document.body.classList.toggle("pgview", /^#\/p\//.test(location.hash));
    brightSync(false);
    tabbar();
    hzPgBar();   // C12b: the fixed bar of a programme piece (only on the mushaf)
    view.classList.remove("v-in"); if (!pageToPage) { void view.offsetWidth; view.classList.add("v-in"); }
    if (!/^#\/(p|s)\//.test(location.hash) && hifz.on) { hifz.on = false; hifz.test = null; reciteStop(); hifzBar(); }
    if (stopQibla) stopQibla();
    sheet.hidden = true;
    indexSheet.hidden = true;
    currentSurah = 0;
    var h = location.hash, m;
    if ((m = h.match(/^#\/p\/(\d+)/))) {
      var am = h.match(/[?&]a=(\d+):(\d+)/), hm = h.match(/[?&]h=([^&]*)/), hl = null, rm = h.match(/[?&]r=(\d+):(\d+)-(\d+)(?::(\d+))?/);
      // r=S:A1-A2 (one surah) or r=S1:A1-S2:A2 (a map unit over two surahs, 5.31): hmR = {s, a1, s2, a2}
      var rs2 = rm ? (rm[4] ? +rm[3] : +rm[1]) : 0, ra2 = rm ? (rm[4] ? +rm[4] : +rm[3]) : 0;
      hmR = rm && +rm[1] >= 1 && rs2 >= +rm[1] && rs2 <= 114 && +rm[2] >= 1 && +rm[2] <= Q.s[+rm[1] - 1][3] && ra2 >= 1 && ra2 <= Q.s[rs2 - 1][3] && (rs2 > +rm[1] || ra2 >= +rm[2]) ? { s: +rm[1], a1: +rm[2], s2: rs2, a2: ra2 } : null;
      if (am && +am[1] >= 1 && +am[1] <= 114 && +am[2] >= 1 && +am[2] <= Q.s[+am[1] - 1][3]) {
        var pq = hm ? hm[1] : "";
        try { pq = decodeURIComponent(pq); } catch (e) {}
        hl = { s: +am[1], a: +am[2], q: norm(pq) };
      }
      showPage(Math.min(Q.count - 1, Math.max(Q.min, +m[1])), hl);
    } else if ((m = h.match(/^#\/s\/(\d+)\/(\d+)/))) {
      var s = Math.min(114, Math.max(1, +m[1]));
      var hq = (h.split("?h=")[1] || "");
      try { hq = decodeURIComponent(hq); } catch (e) {}
      showSurah(s, Math.min(Q.s[s - 1][3], Math.max(1, +m[2])), norm(hq));
    } else if ((m = h.match(/^#\/a\/(\d+)\/(\d+)/))) {
      var as = Math.min(114, Math.max(1, +m[1])), tm = h.match(/[?&]t=(\w+)/);
      showAyah(as, Math.min(Q.s[as - 1][3], Math.max(1, +m[2])), tm && tm[1]);
    } else if (h.indexOf("#/azkar") === 0) {
      showAzkar(h.split("/")[2]);
    } else if (h === "#/tajweed") {
      showTajweed();
    } else if (h === "#/qiraat") {
      showQiraat();
    } else if (h === "#/khatma") {
      showKhatma();
    } else if ((m = h.match(/^#\/hifzmap\?j=(\d+)$/))) {
      showHifzJuz(+m[1]);
    } else if (h === "#/hifzmap?old=1") {
      showHifzOld();
    } else if (h === "#/hifzmap") {
      showHifzMap();
    } else if (h === "#/family") {
      showFamily();
    } else if ((m = h.match(/^#\/topics(?:\/(\d+)\/(\d+))?/))) {
      showTopics(m[1] != null ? +m[1] : null, +m[2]);
    } else if (h === "#/hifzlog") {
      showHifzLog();
    } else if (h === "#/imsakia") {
      showImsakia();
    } else if (h === "#/prayerlog") {
      showPrayerLog();
    } else if (h === "#/radio") {
      showRadio();
    } else if (h === "#/prayer") {
      showPrayer();
    } else if (h === "#/tasbih") {
      showTasbih();
    } else if (h === "#/more") {
      showMore();
    } else if (h === "#/hifz") {
      showHifzHub();
    } else if (h === "#/stats") {
      showStats();
    } else if ((m = h.match(/^#\/duas(?:\/(\w+))?/))) {
      showDuas(m[1]);
    } else if ((m = h.match(/^#\/hifztest(?:\/(\d+))?/))) {
      showHifzTest(m[1] ? +m[1] : 0);
    } else if (h === "#/mutash") {
      showMutashTest();
    } else if (h === "#/students") {
      showStudents();
    } else if (h === "#/talqin/p") {
      if (majlisOn()) showHzProg(); else location.replace("#/hifz");
    } else if ((m = h.match(/^#\/talqin(?:\/(\d+))?/))) {
      showTalqin(m[1] ? +m[1] : 0);
    } else if (h === "#/welcome") {
      location.replace("#/"); setTimeout(showWelcome, 50);
    } else if (h === "#/qibla") {
      showQibla();
    } else if (h.indexOf("#/search") === 0) {
      var q = (h.split("?q=")[1] || "");
      try { q = decodeURIComponent(q); } catch (e) {}
      showSearch(q);
    } else {
      homeShown = wasHome; showHome();
    }
    // The home screen already is the index, so the button shows only elsewhere.
    document.getElementById("btnIndex").hidden = btnBack.hidden;
    mkPaint();
  }
  window.addEventListener("hashchange", route);
  // 5.34 #41: «عند فتح التطبيق» = the mushaf at the last page. Launch only (no hash), and the same way as the home «كمّل» card:
  // a hash move from home, so the pgFromHome path makes Back return to home. Deep links and alarm routes carry a hash, so they never get here.
  function openAtLaunch() {
    var lp = load(edKey("lastPage"), null);
    if (openAt !== "last" || mode !== "pages" || !lp || (location.hash && location.hash !== "#" && location.hash !== "#/")) return false;
    openPage(lp); return true;
  }
  sunCheck();   // here, not up with applySettings(): sunDark() needs the prayer-time code below it, which only exists once the script has run this far
  if (!openAtLaunch()) route();   // when it opens the mushaf, the hashchange it causes renders it
  // First run: a short welcome (edition, city, reminders). Skipped under automated tests.
  if (!load("onboarded", false) && !navigator.webdriver) { if (load("last", null) && !keepBack) save("onboarded", true); else setTimeout(showWelcome, 300); }
  // C5: the once-only tour, for users already onboarded (also existing users on their first open of this version); home screen only
  setTimeout(tour.auto, 1200);
  // Hand the phone the coming reminders / prayer alarms and the widget's content: now, and shortly after each screen change
  // (the reading place, the khatma plan and the location may have changed).
  var syncT = 0;
  function syncSoon() { clearTimeout(syncT); syncT = setTimeout(function () { syncAlarms(); syncWidget(); }, 1500); }
  window.addEventListener("hashchange", syncSoon);
  document.addEventListener("visibilitychange", function () { if (document.hidden) { syncAlarms(); syncWidget(); if (keepT) keepNow(); } });
  // The app goes to the background: the test's own recorder stops here. The recognisers (NvBridge / ReciteBridge) are
  // stopped natively in MainActivity.onStop and the page hears "state:stopped"; not here, because the page is also
  // "hidden" while Android shows the microphone permission dialog, right after a session was started.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && htRecNow) { try { htRecNow.stop(); } catch (e) {} }
  });
  syncSoon();

  // The mushaf pages are AVIF (under half the size of WebP). Very old WebView versions (before 85) cannot show them.
  var avifTest = new Image();
  avifTest.onerror = function () {
    var t = document.createElement("div"); t.className = "toast"; t.style.cssText = "bottom:auto;top:12px;cursor:pointer";
    t.textContent = "صور صفحات المصحف تحتاج تحديث «Android System WebView» من متجر Play. اضغط للإخفاء.";
    t.onclick = function () { t.remove(); }; document.body.appendChild(t);
  };
  avifTest.src = "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADrbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAAB5pbG9jAAAAAEQAAAEAAQAAAAEAAAETAAAAIQAAAChpaW5mAAAAAAABAAAAGmluZmUCAAAAAAEAAGF2MDFDb2xvcgAAAABqaXBycAAAAEtpcGNvAAAAFGlzcGUAAAAAAAAAAQAAAAEAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAABdpcG1hAAAAAAAAAAEAAQQBAoMEAAAAKW1kYXQSAAoIGAAGiAhoNCAyExlHh4Yhh5555oAAAJBAyRxgimo=";

  // Offline support when hosted on the web (not used inside the Android app).
  if ("serviceWorker" in navigator && /^https?:/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
