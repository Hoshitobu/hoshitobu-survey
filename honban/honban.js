/* 本番の点数を入れる（2026-12-29 持ち主の仕様）
 * 1. 1/16 の夜から、科目ごとの合計点を入れる（大問ごとは任意）。点は localStorage "honban2027" にだけ置く。
 *    端末の同期（sync.js）の対象に入れない名前にしてある。集計へは、本人が選んで「送る」を押したときだけ送る。
 * 2. 1/17 18:10 まで、本人の点（「2日目が終わるまで、自分の点を隠す」がオンのとき）と、本番の集計を出さない。
 * 3. 自分の位置は honban/ichi.json があるときだけ。作り方は _横断/予想平均点/v3/honban/tsukuru.py（1/20 と 1/22 に差しかえる）。
 *    1/18 の仮の分布は、2026年の試験で上位10%の所が平均4.5ポイントずれ、出す条件（3ポイント以内）を満たさなかったので作らない。
 * 出さない物：採点、平均点の予想、合否の判定、合計の順位、ランキング、「あと何点」。点数で色や文を変えない。 */
(function () {
  "use strict";
  var CFG = window.JIKOSAITEN, HON = CFG.honban, L = window.HoshitobuLink, KEY = "honban2027";
  var OPEN = Date.parse(HON.openFrom), SHOW = Date.parse(HON.hideUntil);
  var CHOUSEI = ["geo", "jhist", "whist", "ethics", "polieco", "phys", "chem", "bio", "earth"];
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, at) { var e = document.createElement(tag); for (var k in at || {}) { if (k === "text") e.textContent = at[k]; else if (at[k] !== null && at[k] !== undefined && at[k] !== false) e.setAttribute(k, at[k] === true ? "" : at[k]); } for (var i = 2; i < arguments.length; i++) { [].concat(arguments[i]).forEach(function (c) { if (c) e.append(c); }); } return e; }
  function read(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function clean(o) {   // こわれた控えでも止まらない
    var s = {ten: {}, okuru: !!(o && o.okuru), sent: {}};
    HON.exams.forEach(function (e) {
      var t = o && o.ten && o.ten[e.sid], n = o && o.sent && o.sent[e.sid];
      if (t && ok(t.p, e.full)) s.ten[e.sid] = {p: t.p, q: Array.isArray(t.q) ? t.q.filter(function (x) { return x && ok(x.q, 9) && ok(x.max, 200) && ok(x.score, x.max); }) : []};
      if (n && typeof n.k === "string") s.sent[e.sid] = {k: n.k, at: n.at};
    });
    return s;
  }
  function ok(v, m) { return typeof v === "number" && v === Math.floor(v) && v >= 0 && v <= m; }
  var S = clean(read(KEY)), SECS = {}, ICHI = null, NIN = null, EDIT = {};
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { $("hbMsg").textContent = "この端末に保存できませんでした。ブラウザの設定を確かめてください。"; return false; } }
  function settings() { return read("hoshitobu-jikosaiten:settings") || {}; }
  function hiding() { return Date.now() < SHOW && settings().hide !== false; }
  function finger(t) { return JSON.stringify([t.p, t.q]); }
  function name(sid) { return CFG.names[sid] || sid; }
  function num(v) { v = String(v).replace(/[０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 65248); }).trim(); return /^\d{1,3}$/.test(v) ? +v : v === "" ? null : NaN; }

  // ------------------------------------------------ 1. 点数を入れる
  function drawIn() {
    var box = $("hbIn"); box.textContent = "";
    [1, 2].forEach(function (d) {
      box.append(h("h3", {text: d + "日目　" + HON.days[d]}));
      HON.exams.filter(function (e) { return e.day === d; }).forEach(function (e) { box.append(row(e)); });
    });
    drawSend();
  }
  function row(e) {
    var t = S.ten[e.sid], id = "hb-" + e.sid, el = h("div", {class: "hb-row", "data-sid": e.sid});
    if (t && hiding() && !EDIT[e.sid]) {
      var b = h("button", {type: "button", class: "secondary hb-mini", text: "直す", "aria-label": name(e.sid) + "の点を直す"});
      b.addEventListener("click", function () { EDIT[e.sid] = true; var n = row(e); el.replaceWith(n); n.querySelector("input").focus(); });
      el.append(h("span", {class: "hb-n", text: name(e.sid)}), h("span", {class: "hb-v"}, h("span", {class: "hb-in", text: "入れました"}), b));
      return el;
    }
    var i = h("input", {id: id, type: "text", inputmode: "numeric", maxlength: "3", autocomplete: "off", "aria-describedby": id + "-e"}), er = h("p", {class: "hb-er", id: id + "-e", role: "alert", hidden: true});
    i.value = t ? t.p : "";
    var det = h("details", {class: "hb-d"}, h("summary", {text: "大問ごと（任意）"})), qs = [];
    var tpl = SECS[e.sid] || null;
    if (tpl) {
      var g = h("div", {class: "hb-q"});
      tpl.forEach(function (m, k) {
        var old = t && t.q.filter(function (x) { return x.q === k + 1; })[0];
        var a = h("input", {type: "text", inputmode: "numeric", maxlength: "3", autocomplete: "off", "aria-label": name(e.sid) + " 第" + (k + 1) + "問の点"}), z = h("input", {type: "text", inputmode: "numeric", maxlength: "3", autocomplete: "off", "aria-label": name(e.sid) + " 第" + (k + 1) + "問の配点"});
        a.value = old ? old.score : ""; z.value = old ? old.max : m || "";
        g.append(h("div", {class: "hb-qi"}, h("span", {text: "第" + (k + 1) + "問"}), a, h("span", {text: "／"}), z)); qs.push([a, z]);
        a.addEventListener("change", keep); z.addEventListener("change", keep);
      });
      det.append(g, h("p", {class: "note", text: "選ばなかった大問は、空けておいてください。配点は2026年のものです。ちがうときは直してください。"}));
      if (t && t.q.length) det.open = true;
    }
    function err(m) { er.textContent = m || ""; er.hidden = !m; if (m) i.setAttribute("aria-invalid", "true"); else i.removeAttribute("aria-invalid"); }
    function keep() {
      var p = num(i.value), q = [], bad = "";
      qs.forEach(function (x, k) { var s = num(x[0].value), m = num(x[1].value); if (s === null) return; if (!ok(m, e.full) || m < 1) bad = "第" + (k + 1) + "問の配点を入れてください。"; else if (!ok(s, m)) bad = "第" + (k + 1) + "問の点は、0〜" + m + "で入れてください。"; else q.push({q: k + 1, score: s, max: m}); });
      if (p === null && !q.length && !bad) { delete S.ten[e.sid]; if (save()) err(""); after(); return; }
      if (p !== null && !ok(p, e.full)) { err("0〜" + e.full + "の数字で入れてください。"); return; }
      if (bad) { err(bad); return; }
      if (p === null) { err("合計点も入れてください。"); return; }
      S.ten[e.sid] = {p: p, q: q};
      var sum = q.reduce(function (a, x) { return a + x.score; }, 0), un = q.length && sum !== p;
      if (save()) err(un ? "大問ごとの合計が" + sum + "点で、合計点と合いません。合計点は保存しました。" : "");
      after();
    }
    function after() { drawSend(); drawIchi(); close(); }
    i.addEventListener("change", keep);
    function close() { setTimeout(function () { if (hiding() && S.ten[e.sid] && er.hidden && el.isConnected && !el.contains(document.activeElement)) { delete EDIT[e.sid]; el.replaceWith(row(e)); } }, 0); }
    el.addEventListener("focusout", close);
    el.append(h("label", {class: "hb-n", "for": id, text: name(e.sid)}), h("span", {class: "hb-v"}, i, h("small", {text: "／" + e.full})), er); if (tpl) er.before(det);
    return el;
  }

  // ------------------------------------------------ 集計にも送る
  function pend() { return HON.exams.filter(function (e) { var t = S.ten[e.sid]; return t && (!S.sent[e.sid] || S.sent[e.sid].k !== finger(t)); }); }
  function gone() { return HON.exams.filter(function (e) { return S.sent[e.sid] && !S.ten[e.sid]; }); }
  function drawSend() {
    $("hbNo").checked = !S.okuru; $("hbYes").checked = S.okuru; $("hbOkuri").hidden = !S.okuru;
    var n = pend().length, s = Object.keys(S.sent).length;
    $("hbSend").disabled = !n; $("hbSend").textContent = s && n ? "変わった" + n + "科目を送る" : n ? n + "科目を送る" : s ? "送りました" : "送る";
    $("hbBack").hidden = !s;
    if (gone().length) $("hbMsg").textContent = "消した科目が、集計に残っています。「送った点を取り消す」を押すと、集計からも消えます。";
  }
  ["hbNo", "hbYes"].forEach(function (id) { $(id).addEventListener("change", function () { S.okuru = $("hbYes").checked; save(); $("hbMsg").textContent = ""; drawSend(); }); });
  var T0 = Date.now(), sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function code() { var p = L.profile(); if (L.CODE_RE.test(p.code)) return p.code; var c = L.newCode(); L.saveProfile({code: c}); return c; }
  $("hbSend").addEventListener("click", async function () {
    var xs = pend(), b = this, m = $("hbMsg"); if (!xs.length) return; b.disabled = true; m.textContent = "送っています。";
    try {
      var c = await L.get("config"); if (!c || !c.ok) throw new Error("集計のサーバーにつながりませんでした。");
      if (!c.honbanFrom || !c.honbanEnabled) throw new Error("集計の受付が、まだ始まっていません。");
      if (Date.now() - T0 < 3500) await sleep(3500 - (Date.now() - T0));
      var r = await L.post({mode: "honban", code: code(), website: "", fillMs: Date.now() - T0, rows: xs.map(function (e) {
        var t = S.ten[e.sid], o = {subject: e.sid, score: t.p}; if (t.q.length && t.q.reduce(function (a, x) { return a + x.score; }, 0) === t.p) o.sections = t.q; return o; })});
      if (!r.ok) throw new Error(r.error || "送れませんでした。");
      xs.forEach(function (e) { S.sent[e.sid] = {k: finger(S.ten[e.sid]), at: new Date().toISOString()}; }); save(); m.textContent = "送りました。直したときは、もう一度送れます。"; loadNin();
    } catch (e) { m.textContent = (e && e.message && !/fetch|JSON|network/i.test(e.message) ? e.message : "送れませんでした。") + " 点は、この端末に保存されています。"; }
    drawSend();
  });
  $("hbBack").addEventListener("click", async function () {
    var ids = Object.keys(S.sent), b = this, m = $("hbMsg"); b.disabled = true; $("hbSend").disabled = true;
    try {
      for (var i = 0; i < ids.length; i++) {
        m.textContent = "取り消しています（" + (i + 1) + "／" + ids.length + "）。このまま待ってください。";
        if (i) await sleep(3600);
        var r = await L.post({action: "withdraw", code: L.profile().code, kind: "honban", subject: ids[i]}); if (!r.ok) throw new Error(r.error);
        delete S.sent[ids[i]]; save();
      }
      S.okuru = false; save(); m.textContent = "送った点を、集計から取り消しました。点は、この端末に残っています。";
    } catch (e) { m.textContent = "取り消しの途中で止まりました。もう一度押すと、続きから取り消します。"; }
    b.disabled = false; drawSend();
  });

  // ------------------------------------------------ 3. 自分の位置
  function haba(k, p) { var t = k.haba || ICHI.haba; for (var i = 0; i < t.length; i++) if (p <= t[i][0]) return t[i][1]; return t[t.length - 1][1]; }
  function ichiText(k, p) { if (p <= 10) return "上位10%以内"; var w = haba(k, p), a = Math.max(10, Math.round(p - w)), b = Math.min(100, Math.round(p + w)); return "上位" + a + "〜" + b + "%くらい"; }
  function graph(k, p, nm) {   // 棒は25本。どの点の人にも同じ形・同じ色で出す
    var N = 25, w = k.f / N, H = [], i, W = 320, T = 112, NS = "http://www.w3.org/2000/svg";
    var up = function (x) { x = Math.max(0, Math.min(k.f + 1, x)); return x > k.f ? 0 : k.up[x]; };
    for (i = 0; i < N; i++) { var a = Math.round(i * w), b = i === N - 1 ? k.f + 1 : Math.round((i + 1) * w); H.push(Math.max(0, up(a) - up(b))); }
    var mx = Math.max.apply(null, H), s = document.createElementNS(NS, "svg"), add = function (t, o, tx) { var e = document.createElementNS(NS, t); for (var q in o) e.setAttribute(q, o[q]); if (tx) e.textContent = tx; s.append(e); return e; };
    s.setAttribute("viewBox", "0 0 " + W + " 150"); s.setAttribute("class", "hb-g"); s.setAttribute("role", "img"); s.setAttribute("aria-label", nm + "の全国の分布（予想）。" + p + "点の所に、自分の線");
    var x = function (v) { return 8 + (W - 16) * v / k.f; }, bw = (W - 16) / N;
    H.forEach(function (v, j) { var g = v / mx * (T - 26); add("rect", {x: (8 + bw * j + .75).toFixed(1), y: (T - g).toFixed(1), width: (bw - 1.5).toFixed(1), height: g.toFixed(1), rx: 1, "class": "b"}); });
    add("line", {x1: 8, x2: W - 8, y1: T, y2: T, "class": "a"});
    for (i = 0; i <= 5; i++) add("text", {x: x(k.f * i / 5), y: T + 17, "class": "t", "text-anchor": i === 0 ? "start" : i === 5 ? "end" : "middle"}, String(k.f * i / 5));
    var X = x(p); add("line", {x1: X, x2: X, y1: 18, y2: T, "class": "me"}); add("text", {x: Math.max(20, Math.min(W - 20, X)), y: 12, "class": "m", "text-anchor": "middle"}, "自分");
    return s;
  }
  function drawIchi() {
    var now = Date.now(), box = $("hbPos"); $("hbAto").hidden = now < SHOW; $("hbMae").hidden = now >= SHOW; if (now < SHOW) return;
    box.textContent = ""; var ready = ICHI && ICHI.ban > 0, xs = HON.exams.filter(function (e) { return S.ten[e.sid]; });
    $("hbPosNote").hidden = !ready; $("hbMada").hidden = !!ready;
    $("hbKuwashiku").hidden = !ready;
    if (ready) $("hbPosNote").textContent = "大学入試センターが発表した平均点と標準偏差から、" + (ICHI.ban === 1 ? "予想した分布です。中間発表は約半分の人の集計なので、1月22日に、より確かな数字へ差しかえます。" : "予想した分布です。");
    if (!xs.length) { box.append(h("p", {class: "note", text: "上で点を入れた科目が、ここに並びます。"})); return; }
    xs.forEach(function (e) {
      var k = ready && ICHI.kamoku[e.sid], t = S.ten[e.sid], n = NIN && NIN[e.sid], p = k && k.chousei ? k.chousei[t.p] : t.p, c = h("div", {class: "hb-c"}, h("h3", {}, name(e.sid) + "　", h("span", {text: t.p + "点"})));
      if (k && k.chousei) c.append(h("p", {class: "hb-s", text: "得点調整のあとは" + p + "点です。位置は、調整後の点で計算しています。"}));
      if (k) c.append(h("p", {class: "hb-p"}, h("b", {text: ichiText(k, k.up[p])}), "（予想）"), graph(k, p, name(e.sid)));
      else if (ready) c.append(h("p", {class: "hb-s", text: e.sid === "bio_basic" ? "この科目は、位置を出していません。2026年の試験で確かめると、上位10%の所が4ポイントずれたためです。" : "この科目は、確かめられる分布が無いので、位置を出していません。"}));
      if (CHOUSEI.indexOf(e.sid) >= 0 && (!ICHI || ICHI.ban < 2)) c.append(h("p", {class: "hb-s", text: "得点調整の前の点です。行うかどうかは、1月22日に発表される予定です。"}));
      if (NIN) c.append(h("p", {class: "hb-s", text: "このサイトで送った人：" + (n ? n.toLocaleString() + "人" : "3人未満")})); box.append(c);
    });
  }
  function loadNin() {
    if (Date.now() < SHOW) return;
    fetch("stats.json", {cache: "no-cache"}).then(function (r) { return r.json(); }).then(function (s) {
      var id = {}; return L.config().then(function (c) { c.subjects.forEach(function (x) { id[x.name] = x.id; }); NIN = {}; (s.honban || []).forEach(function (r) { if (r.n) NIN[id[r.subject]] = r.n; }); drawIchi(); });
    }).catch(function () {});
  }

  // ------------------------------------------------ はじめ
  var st = -1;
  function stage() { var n = Date.now(); return n < OPEN ? 0 : n < SHOW ? 1 : 2; }
  function tick() {
    var s = stage(); if (s === st) return; st = s;
    $("hbMachi").hidden = s > 0; $("hbIre").hidden = s === 0; $("hbOpt").hidden = s !== 1; if (s) drawIn(); drawIchi();
    if (s === 2) { loadNin(); fetch("honban/ichi.json?t=" + Date.now(), {cache: "no-store"}).then(function (r) { return r.json(); }).then(function (j) { ICHI = j; drawIchi(); }).catch(function () {}); }
  }
  $("hbHide").checked = settings().hide !== false;
  $("hbHide").addEventListener("change", function () { var s = settings(); s.hide = this.checked; try { localStorage.setItem("hoshitobu-jikosaiten:settings", JSON.stringify(s)); } catch (e) {} EDIT = {}; drawIn(); });
  L.config().then(function (c) { SECS = c.sections || {}; if (st > 0 && !(document.activeElement && document.activeElement.closest && document.activeElement.closest("#hbIn"))) drawIn(); }).catch(function () {});
  tick(); setInterval(tick, 15000); document.addEventListener("visibilitychange", tick);
})();
