/* 解説の誤りの連絡（年度ページの「解説」タブの一番下の窓口）。2026-12-09
 * 本人「足そうか」「サイトの集計に足す（点数を送るのと同じ Apps Script）…これだな」
 * 送り先は app-config.js の SURVEY_API_URL（本番は Apps Script、手元は /api）。受け取りは Code.gs の reportPost_。
 * 送るもの：{action: "report", dev, year, sid, where, text, hp}。名前・メールの欄は作らない。
 * dev は端末ごとのランダムな文字列（social.js と同じ hoshitobu-social:dev）。サーバーは連打の守りに使うだけで、シートには残さない。
 * 上限（60字・5〜800字・リンク2つ）は Code.gs の REPORT とそろえる。 */
(function () {
  "use strict";
  var WHERE_MAX = 60, TEXT_MIN = 5, TEXT_MAX = 800;
  var DONE = "ありがとうございます。確かめて直します。";

  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
    return null;
  }
  var memDev = null;
  function dev() {
    var d = ls("hoshitobu-social:dev");
    if (d && /^[A-Za-z0-9_-]{16,64}$/.test(d)) return d;
    if (!memDev) {
      var a = new Uint8Array(18), chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      (window.crypto || window.msCrypto).getRandomValues(a);
      memDev = Array.prototype.map.call(a, function (x) { return chars[x % 64]; }).join("");
    }
    ls("hoshitobu-social:dev", memDev);
    return memDev;
  }
  function len(s) { return Array.from(s).length; }

  function style() {
    if (document.getElementById("rp-style")) return;
    var st = document.createElement("style");
    st.id = "rp-style";
    st.textContent =
      ".rp-words p{margin:0 0 .7em;line-height:1.85}" +
      ".rp-form{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}" +
      ".rp-form label{display:block;margin:12px 0 4px;font-weight:700;font-size:15px}" +
      ".rp-form label small{font-weight:400;color:var(--sub);margin-left:.4em}" +
      ".rp-form textarea{min-height:7.5em;resize:vertical;line-height:1.7}" +
      ".rp-target{margin:0;color:var(--sub);font-size:14px}" +
      ".rp-count{text-align:right;font-size:13px;color:var(--sub);margin-top:2px}" +
      ".rp-count.over{color:var(--warn)}" +
      ".rp-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}" +
      ".rp-msg{margin:10px 0 0;min-height:1.5em}" +
      ".rp-msg.ok{font-weight:700}" +
      ".rp-msg.ng{color:var(--warn)}";
    document.head.appendChild(st);
  }

  function mount(box) {
    var form = box.querySelector("form"), msg = box.querySelector(".rp-msg");
    var where = form.elements.where, text = form.elements.text, hp = form.elements.hp, btn = form.querySelector("button[type=submit]");
    var count = box.querySelector(".rp-count");
    var api = window.SURVEY_API_URL;
    var nojs = box.querySelector(".rp-nojs");
    if (nojs) nojs.hidden = true;
    form.hidden = false;
    function say(t, cls) { msg.textContent = t; msg.className = "rp-msg" + (cls ? " " + cls : ""); }
    function recount() {
      var n = len(text.value.trim());
      count.textContent = n + " / " + TEXT_MAX + "字";
      count.classList.toggle("over", n > TEXT_MAX);
    }
    text.addEventListener("input", recount);
    recount();
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var w = where.value.trim(), t = text.value.trim();
      if (len(w) > WHERE_MAX) return say("「どこか」は" + WHERE_MAX + "字までで書いてください", "ng");
      if (!t) return say("内容を書いてください", "ng");
      if (len(t) < TEXT_MIN) return say("内容をもう少しくわしく書いてください", "ng");
      if (len(t) > TEXT_MAX) return say("内容は" + TEXT_MAX + "字までで書いてください", "ng");
      if (!api) return say("いまは送れません。時間をおいてもう一度開いてください", "ng");
      btn.disabled = true;
      say("送っています…");
      var body = {action: "report", dev: dev(), year: Number(box.getAttribute("data-year")), sid: box.getAttribute("data-sid"), where: w, text: t};
      if (hp.value) body.hp = hp.value;
      fetch(api, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)})
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok) { say(DONE, "ok"); where.value = ""; text.value = ""; recount(); }
          else say((res && res.error) || "送れませんでした。時間をおいてもう一度送ってください", "ng");
        })
        .catch(function () { say("送れませんでした。時間をおいてもう一度送ってください", "ng"); })
        .then(function () { btn.disabled = false; });
    });
  }

  function start() {
    var boxes = document.querySelectorAll("[data-report]");
    if (!boxes.length) return;
    style();
    Array.prototype.forEach.call(boxes, mount);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
