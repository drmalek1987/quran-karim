// Owner-only diagnostic log, page side (see Diag.java). build-win.py DIAG=1 copies it next to app.js and adds its <script>.
// It only watches: it wraps window.onRecite, never changes a verdict, a mark or a setting.
(function () {
  "use strict";
  if (!window.DiagBridge) return;
  function log(o) { o.t = Date.now(); try { DiagBridge.log(JSON.stringify(o)); } catch (e) {} }
  function mushaf() { return Object.assign({}, (window.__rec && window.__rec.V) || {}); }          // "s:a:w" -> 1 right, 0 red, 2 not sure
  function words() { return [].map.call(document.querySelectorAll(".ht-w"), function (e) { return e.className.replace(/\bht-w\b/, "").trim(); }); }
  var deep = 0, red = [];   // the red words the reader has not answered about yet

  function watch(f) {
    if (typeof f !== "function" || f.__diag) return f;
    var g = function (text, kind) {
      if (deep) return f.apply(this, arguments);   // a handler that calls the one it replaced: one line only
      var v0 = mushaf(), h0 = words(), hash = location.hash, r; deep = 1; try { r = f.apply(this, arguments); } finally { deep = 0; } var v1 = mushaf(), dv = {};
      Object.keys(v1).forEach(function (k) { if (v0[k] !== v1[k]) dv[k] = v1[k]; });
      var add = Object.keys(dv).filter(function (k) { return dv[k] === 0; });
      log({ k: "page", kind: kind, text: text, seq: window.nvSeq, ms: window.nvMs, len: window.nvLen, hash: hash, ptr: window.__rec && window.__rec.ptr, dv: dv, red: add, yellow: Object.keys(dv).filter(function (k) { return dv[k] === 2; }) });
      red = red.filter(function (k) { return v1[k] === 0; }); if (!red.length && box) box.hidden = true;   // a pending red the final cleared
      if (add.length && /^#\/p\//.test(hash)) { red = red.concat(add); ask(); }
      // the words test repaints by class; its words are compared a moment later
      if (h0.length) setTimeout(function () {
        var e = document.querySelectorAll(".ht-w"), ch = [];
        words().forEach(function (c, i) { if (c !== h0[i]) ch.push([i, e[i].dataset.a || "", e[i].textContent.trim(), c]); });
        if (ch.length) log({ k: "words", seq: window.nvSeq, hash: hash, ch: ch });
      }, 250);
      return r;
    };
    g.__diag = 1; return g;
  }
  var cur = watch(window.onRecite);
  Object.defineProperty(window, "onRecite", { configurable: true, get: function () { return cur; }, set: function (f) { cur = watch(f); } });

  // «قرأت بشكل صحيح» on the mushaf: answers for the red words shown since the last answer. Log only: the map's marks stay as judged.
  // It sits over the title in the top bar, so the page, the heard text and the mic stay visible.
  var box = null, hideT = 0;
  function answer(a) { log({ k: "answer", a: a, keys: red }); red = []; clearTimeout(hideT); if (box) box.hidden = true; }
  function ask() {
    if (!box) {
      box = document.createElement("div"); box.id = "diagAsk"; box.dir = "rtl";
      box.style.cssText = "position:fixed;right:60px;top:calc(2px + env(safe-area-inset-top,0px));z-index:9999;display:flex;gap:6px;white-space:nowrap";
      [["قرأت بشكل صحيح", "right", "#15803d"], ["خطأ مني", "mistake", "#6b7280"]].forEach(function (x) {
        var b = document.createElement("button"); b.textContent = x[0]; b.dataset.d = x[1];
        b.style.cssText = "border:1px solid #fff;border-radius:12px;padding:0 10px;min-height:44px;font:inherit;font-size:13px;color:#fff;background:" + x[2];
        b.onclick = function (e) { e.stopPropagation(); answer(x[1]); }; box.appendChild(b);
      });
      document.body.appendChild(box);
    }
    box.style.display = "flex"; box.hidden = false; box.firstChild.textContent = "قرأت بشكل صحيح (" + red.length + ")";
    clearTimeout(hideT); hideT = setTimeout(function () { answer("none"); }, 30000);
  }
  // [hidden] must win over the inline display:flex
  var st = document.createElement("style"); st.textContent = "#diagAsk[hidden]{display:none!important}"; document.head.appendChild(st);
  // the words test's own button
  document.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("#htFix")) log({ k: "answer", a: "right", keys: "htFix" }); }, true);
  log({ k: "open", ua: navigator.userAgent, app: window.AppBridge && AppBridge.version ? AppBridge.version() : "" });
})();
