/* 解説の誤りの連絡（年度ページの「解説」タブの一番下の窓口）。2026-12-09
 * 本人「足そうか」「サイトの集計に足す（点数を送るのと同じ Apps Script）…これだな」
 * 送り先は app-config.js の SURVEY_API_URL（本番は Apps Script、手元は /api）。受け取りは Code.gs の reportPost_。
 * 送るもの：{action: "report", dev, year, sid, where, text, hp}。名前・メールの欄は作らない。
 * dev は端末ごとのランダムな文字列（social.js と同じ hoshitobu-social:dev）。サーバーは連打の守りに使うだけで、シートには残さない。
 * 上限（60字・5〜800字・リンク2つ）は Code.gs の REPORT とそろえる。
 * サイト全般への連絡（2026-12-19）：data-report-sid="site"（data-sid="site" でもよい）の箱は、年度なし・科目の代わりに「サイト全般」で送る。
 * 箱の中身が空なら、ここで組み立てる（<section class="card" data-report data-report-sid="site"></section> を置くだけでよい）。 */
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

  function sidOf(box) { return box.getAttribute("data-report-sid") || box.getAttribute("data-sid") || ""; }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text) e.textContent = text;
    return e;
  }
  // サイト全般の箱の言葉（見出し・対象・「どこか」の見本）。中身がすでにある箱にも、組み立てた箱にも同じに効かせる
  function applySite(box) {
    var h = box.querySelector("h2"); if (h) h.textContent = "サイトへの連絡";
    var tg = box.querySelector(".rp-target"); if (tg) tg.textContent = "対象：サイト全般（自動で入ります）";
    var wh = box.querySelector("input[name=where]"); if (wh) wh.setAttribute("placeholder", "例：ページの名前など");
    var lb = box.querySelector("label[for=rp-where] small"); if (lb) lb.textContent = "ページの名前など（なくてもかまいません）";
  }
  function build(box) {
    box.textContent = "";
    box.appendChild(el("h2", {}, "サイトへの連絡"));
    var words = el("div", {"class": "rp-words"});
    words.appendChild(el("p", {}, "開けないページ、動かない機能、使いにくいところなど、サイトのことなら何でも送れます。"));
    box.appendChild(words);
    box.appendChild(el("p", {"class": "note small rp-nojs"}, "送るには JavaScript が必要です。"));
    var f = el("form", {"class": "rp-form", novalidate: ""}); f.hidden = true;
    f.appendChild(el("p", {"class": "rp-target"}, "対象：サイト全般（自動で入ります）"));
    var l1 = el("label", {"for": "rp-where"}, "どこか"); l1.appendChild(el("small", {}, "ページの名前など（なくてもかまいません）")); f.appendChild(l1);
    f.appendChild(el("input", {id: "rp-where", name: "where", type: "text", maxlength: "60", autocomplete: "off", placeholder: "例：ページの名前など"}));
    f.appendChild(el("label", {"for": "rp-text"}, "内容"));
    f.appendChild(el("textarea", {id: "rp-text", name: "text", maxlength: "800", rows: "5"}));
    f.appendChild(el("div", {"class": "rp-count", "aria-live": "off"}, "0 / 800字"));
    var hp = el("div", {"class": "rp-hp", "aria-hidden": "true"});
    hp.appendChild(el("label", {"for": "rp-hp"}, "空のままにしてください"));
    hp.appendChild(el("input", {id: "rp-hp", name: "hp", type: "text", tabindex: "-1", autocomplete: "off"}));
    f.appendChild(hp);
    f.appendChild(el("p", {"class": "note small"}, "名前やメールアドレスは送りません。返信はできません。"));
    f.appendChild(el("button", {type: "submit", "class": "primary"}, "送る"));
    f.appendChild(el("p", {"class": "rp-msg", role: "status", "aria-live": "polite"}));
    box.appendChild(f);
  }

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
    where.value = box.getAttribute("data-report-where") || "";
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
      var sid = sidOf(box);
      var body = {action: "report", dev: dev(), sid: sid, where: w, text: t};
      if (sid !== "site") body.year = Number(box.getAttribute("data-year"));   // サイト全般は年度を送らない
      if (hp.value) body.hp = hp.value;
      fetch(api, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)})
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ok) { say(box.getAttribute("data-report-done") || DONE, "ok"); where.value = box.getAttribute("data-report-where") || ""; text.value = ""; recount(); }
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
    Array.prototype.forEach.call(boxes, function (box) {
      if (!box.querySelector("form")) { if (sidOf(box) !== "site") return; build(box); }
      if (sidOf(box) === "site") applySite(box);
      mount(box);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
