// proto.js: shared by all hifz prototype pages (plans/hifz-proto/*.html). Prototype-only; nothing leaves the device.
(function () {
  var PK = "hzproto:prefs", P = { theme: "light", lang: "ar", w: 360 };
  try { Object.assign(P, JSON.parse(localStorage.getItem(PK) || "{}")); } catch (e) {}
  function save() { try { localStorage.setItem(PK, JSON.stringify(P)); } catch (e) {} }
  var root = document.documentElement;

  // ---- 1. toolbar ----
  var bar = document.createElement("div");
  bar.id = "pxBar"; bar.className = "px";
  bar.innerHTML =
    '<div class="grp"><b>المظهر</b><button data-k="theme" data-v="light">فاتح</button><button data-k="theme" data-v="dark">داكن</button></div>' +
    '<div class="grp"><b>اللغة</b><button data-k="lang" data-v="ar">AR</button><button data-k="lang" data-v="en">EN</button></div>' +
    '<div class="grp"><b>العرض</b><button data-k="w" data-v="360">360</button><button data-k="w" data-v="768">768</button></div>';
  document.body.insertBefore(bar, document.body.firstChild);
  bar.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-k]"); if (!b) return;
    P[b.dataset.k] = b.dataset.k === "w" ? +b.dataset.v : b.dataset.v;
    save(); apply();
  });

  function apply() {
    root.setAttribute("data-theme", P.theme);
    var h = P.w >= 768 ? "900px" : "720px";
    root.style.setProperty("--w", P.w + "px"); root.style.setProperty("--vh", h);
    bar.querySelectorAll("button").forEach(function (b) {
      var v = b.dataset.k === "w" ? +b.dataset.v : b.dataset.v;
      b.setAttribute("aria-pressed", String(P[b.dataset.k] === v));
    });
    // ---- 2. language: swap per phone; the page itself stays rtl Arabic ----
    var en = P.lang === "en";
    document.querySelectorAll(".phone").forEach(function (ph) {
      ph.setAttribute("dir", en ? "ltr" : "rtl"); ph.setAttribute("lang", en ? "en" : "ar");
      ph.querySelectorAll("[data-en]").forEach(function (el) {
        // swap only the element's own text node(s): child icons (<svg>) must survive the swap
        var tn = [].filter.call(el.childNodes, function (n) { return n.nodeType === 3 && n.nodeValue.trim(); });
        if (!el.children.length || !tn.length) {
          if (el.dataset.ar === undefined) el.dataset.ar = el.textContent;
          el.textContent = en ? el.dataset.en : el.dataset.ar;
          return;
        }
        if (el.dataset.ar === undefined) el.dataset.ar = tn.map(function (n) { return n.nodeValue; }).join("");
        tn.forEach(function (n, i) { n.nodeValue = i ? "" : (en ? el.dataset.en : el.dataset.ar); });
      });
      ph.querySelectorAll("[data-en-label]").forEach(function (el) {
        if (el.dataset.arLabel === undefined) el.dataset.arLabel = el.getAttribute("aria-label") || "";
        el.setAttribute("aria-label", en ? el.dataset.enLabel : el.dataset.arLabel);
      });
    });
  }

  // ---- 3. state groups: <div data-states="a|b|c"> with children data-st="a"...; buttons inside the screen's .stbar ----
  document.querySelectorAll("[data-states]").forEach(function (g) {
    var names = g.dataset.states.split("|"), scr = g.closest(".screen") || document;
    var btns = scr.querySelectorAll('.stbar[data-for="' + (g.id || "") + '"] button');
    function show(n) {
      g.querySelectorAll(":scope > [data-st]").forEach(function (c) { c.hidden = c.dataset.st !== n; });
      btns.forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.st === n)); });
    }
    btns.forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.st); }); });
    show(names[0]);
  });

  apply();

  // ---- 4. comments (logic ported from plans/hifz-program-design-v2.html:452-519; targets = .screen and [data-cmt]) ----
  var KEY = "delibC:" + document.title, S = {};
  try { S = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  function csave() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} count(); }

  var targets = [];
  document.querySelectorAll(".screen, [data-cmt]").forEach(function (el) {
    var label = el.classList.contains("screen") ? (el.dataset.cm || "شاشة") : el.getAttribute("data-cmt");
    var scr = el.closest(".screen") || el, isS = el === scr;
    targets.push({ el: scr, id: (isS ? "s:" : "c:") + (isS ? "" : (scr.dataset.cm || "") + "/") + label, label: isS ? label : (scr.dataset.cm || "") + " / " + label, sub: !isS });
  });

  var css = document.createElement("style");
  css.textContent = ".cm-row{display:flex;flex-wrap:wrap;gap:4px 6px;width:var(--w);max-width:100%}.cm-b{font:inherit;font-size:.8rem;border:1px dashed var(--muted);background:var(--bg);color:var(--muted);border-radius:8px;padding:0 8px;margin-top:6px;cursor:pointer;align-self:flex-start}" +
    ".cm-b.has{border-color:var(--accent);color:var(--accent);font-weight:700}.cm-t{display:block;width:var(--w);max-width:100%;margin-top:6px;border:1px solid var(--accent);border-radius:8px;padding:6px;background:var(--bg);color:var(--text);font:inherit;font-size:.92rem}" +
    "#cmBar{position:fixed;inset-inline:0;bottom:0;background:var(--card);border-top:2px solid var(--accent);padding:8px 12px;display:flex;gap:10px;align-items:center;justify-content:center;z-index:60;font-family:system-ui,sans-serif;font-size:13px}" +
    "#cmBar button{font:inherit;border:0;border-radius:10px;padding:6px 14px;background:var(--accent);color:var(--bg);cursor:pointer}#cmOut{display:none;position:fixed;inset-inline:5%;bottom:60px;height:40vh;z-index:60;border:2px solid var(--accent);border-radius:10px;padding:8px;background:var(--card);color:var(--text);font:inherit}";
  document.head.appendChild(css);

  targets.forEach(function (t) {
    var b = document.createElement("button"), ta = document.createElement("textarea");
    b.className = "cm-b px"; b.dataset.l = t.label; ta.className = "cm-t px"; ta.rows = 3; ta.placeholder = "تعليقك على هذه الشاشة… (يُحفظ تلقائيًا)";
    ta.value = S[t.id] || ""; ta.hidden = !ta.value;
    function paint() { var nm = t.sub ? " على «" + t.label.split(" / ").pop() + "»" : ""; b.textContent = (S[t.id] ? "💬 تعليقك" : "💬 علّق") + nm; b.className = "cm-b px" + (S[t.id] ? " has" : ""); }
    b.onclick = function () { ta.hidden = !ta.hidden; if (!ta.hidden) ta.focus(); };
    ta.oninput = function () { if (ta.value.trim()) S[t.id] = ta.value; else delete S[t.id]; paint(); csave(); };
    paint();
    // all comment buttons of one screen share one wrapping row (a column of them broke the gallery)
    var row = t.el.querySelector(":scope > .cm-row");
    if (!row) { row = document.createElement("div"); row.className = "cm-row px"; t.el.appendChild(row); }
    row.appendChild(b); t.el.appendChild(ta);
  });

  var cb = document.createElement("div"), out = document.createElement("textarea");
  cb.id = "cmBar"; out.id = "cmOut";
  cb.innerHTML = '<span id="cmN"></span><button id="cmGo">📋 نسخ تعليقاتي</button>';
  document.body.appendChild(out); document.body.appendChild(cb);
  document.body.style.paddingBottom = "70px";
  function count() { var k = Object.keys(S).length; document.getElementById("cmN").textContent = k ? "تعليقاتك: " + k : "اضغط «علّق» تحت أي شاشة"; }
  count();
  document.getElementById("cmGo").onclick = function () {
    var lines = ["تعليقاتي على: " + document.title];
    targets.forEach(function (t) { if (S[t.id]) lines.push("— " + t.label + "\n  ← " + S[t.id].replace(/\n/g, "\n    ")); });
    var r = lines.join("\n"), b = this;
    out.value = r; out.style.display = out.style.display === "block" ? "none" : "block"; out.select();
    if (navigator.clipboard) navigator.clipboard.writeText(r).then(function () { b.textContent = "✓ تم النسخ، الصقه في المحادثة"; }, function () {});
  };
})();
