// 志望校の判定（hantei.html）。計算は hantei/core.js、数字は hantei/data.json。
// 点数も志望校も、この端末の外へは送らない。志望校は localStorage の hantei.shibou に置く（端末の引き継ぎ・同期の対象にもしない）。
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); }, H = window.HANTEI, X = null, KEY = "hantei.shibou";
  function el(t, a, k) { var e = document.createElement(t); if (a) Object.keys(a).forEach(function (n) { if (n === "text") e.textContent = a[n]; else if (n.slice(0, 2) === "on") e.addEventListener(n.slice(2), a[n]); else if (a[n] !== null && a[n] !== undefined && a[n] !== false) e.setAttribute(n, a[n]); }); (k || []).forEach(function (c) { if (c !== null && c !== undefined && c !== "") e.append(c); }); return e; }
  function jget(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  var f1 = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, ""); }, sgn = function (v) { return (Math.abs(v) < .05 ? "±" : v < 0 ? "−" : "＋") + f1(Math.abs(v)); };
  var OLD2NEW = {"地理B": "地理総合・地理探究", "日本史B": "歴史総合・日本史探究", "世界史B": "歴史総合・世界史探究", "倫理": "公共・倫理", "政治・経済": "公共・政治経済", "数学IIB": "数学IIBC"}, NEW2OLD = {}, TKEY = "hantei.ten";
  Object.keys(OLD2NEW).forEach(function (o) { NEW2OLD[OLD2NEW[o]] = o; });
  OLD2NEW["倫理，政治・経済"] = "公共・倫理";   // 2024年までの1科目。もどすときの名前には使わない
  var RIKA = ["物理", "化学", "生物", "地学", "物理基礎", "化学基礎", "生物基礎", "地学基礎"], SHAKAI = ["地理総合・地理探究", "歴史総合・日本史探究", "歴史総合・世界史探究", "公共・倫理", "公共・政治経済", "地理総合・歴史総合・公共"];
  var NAME = {"英語R": "英語リーディング", "英語L": "英語リスニング", "数学IA": "数学ⅠA", "数学IIBC": "数学ⅡBC", "情報I": "情報Ⅰ"}, nm = function (s) { return NAME[s] || s; };
  var FIELDS = [["英語R"], ["英語L"], ["数学IA"], ["数学IIBC"], ["国語"], ["情報I"], ["理科1", RIKA, "理科"], ["理科2", RIKA, "理科（2つめ）"], ["社会1", SHAKAI, "地歴・公民"], ["社会2", SHAKAI, "地歴・公民（2つめ）"]];
  var full = function (s) { return s === "国語" ? 200 : /基礎$/.test(s) ? 50 : 100; };
  var S = {rounds: [], all: [], te: {}, junban: "kai", round: null, ten: {}, sel: {}, kari: null, picks: [], cur: null, up: {}, zen: 0};

  // ---- 記録を、1回分ずつに集める（seiseki.js の collect と同じ読み方） ----
  function examInfo(id) {
    var ex = (window.KAKOMON_EXAMS || []).find(function (e) { return e.id === id; }), sv = ex && ex.survey;
    if (ex) return sv ? {subject: sv.subject, book: sv.book, round: sv.round == null ? null : sv.round} : null;
    var m = /^wb-([a-z]+)-([A-Za-z0-9_]+)-(\d+)$/.exec(id), W = window.KAKOMON_WB; if (!m || !W) return null;
    var b = (W.books || []).find(function (x) { return x.id === m[1]; }), s = (W.subjects || []).find(function (x) { return (x.part || x.sid) === m[2]; });
    return b && s ? {subject: s.subject, book: b.name, round: b.one ? null : +m[3]} : null;
  }
  function collect() {
    var out = [];
    try { for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i); if (!k || k.indexOf("kakomon.") !== 0 || k.slice(-8) !== ".history") continue;
      var info = examInfo(k.slice(8, -8)), a = jget(k); if (!info || !Array.isArray(a)) continue;
      a.forEach(function (r) { var ts = r && Date.parse(r.at), v = r && +r.total; if (isFinite(ts) && isFinite(v)) out.push({ts: ts, subject: info.subject, book: info.book, round: info.round, score: v}); });
    } } catch (e) { /* 読めない分は無いものとする */ }
    ["hoshitobu-survey:mine", "hoshitobu-link:mine"].forEach(function (key) {
      var a = jget(key); if (!Array.isArray(a)) return;
      a.forEach(function (r) { var ts = r && Date.parse(r.at); if (r && r.kind === "practice" && typeof r.score === "number" && isFinite(r.score) && r.subject && r.book && isFinite(ts)) out.push({ts: ts, subject: r.subject, book: r.book, round: r.round == null ? null : r.round, score: r.score}); });
    });
    out.sort(function (a, b) { return a.ts - b.ts; });
    var by = {}, one = {}; packs().forEach(function (b) { if (b.one) one[b.name] = 1; });
    out.forEach(function (r) {
      if (!/^202[1-6](本試|追試|第[12]日程)$/.test(r.book)) return;   // 本試験と追試験だけ。センターは科目の組が今とちがい、パック・予想問題集・模試は人数が足りない
      if (one[r.book]) r.round = null;                           // 1回分だけのパックは、回を付けない
      var k = r.book + "|" + (r.round === null ? "" : r.round), o = by[k] = by[k] || {k: k, book: r.book, round: r.round, ten: {}, moto: {}, ts: 0, order: []}, n = OLD2NEW[r.subject] || r.subject;
      if (n in o.ten) return;                                    // 同じ回を解き直した点は使わない（はじめて解いた点だけ）
      o.ten[n] = r.score; o.moto[n] = r.subject; o.order.push(n); o.ts = Math.max(o.ts, r.ts);
    });
    return Object.keys(by).map(function (k) {
      return na(by[k]);
    }).sort(function (a, b) { return b.ts - a.ts; });
  }
  function na(o) {
    var m = /^(20\d\d)(本試|追試|第1日程|第2日程)/.exec(o.book);
    o.label = (m ? o.book.replace("本試", "年 本試験").replace("追試", "年 追試験").replace("第1日程", "年 第1日程").replace("第2日程", "年 第2日程") : o.book) + (o.round !== null && !/第\d+回/.test(o.book) ? " 第" + o.round + "回" : "");
    o.nendo = m ? +m[1] : 0; o.shu = !m ? "予想" : /本試|第1/.test(m[2]) ? "本試" : "追試"; o.gun = m ? (o.shu === "本試" ? "本試験" : "追試験") : packs().some(function (b) { return b.name === o.book; }) ? "パック" : "予想問題集・模試"; return o;
  }
  function packs() { return ((window.KAKOMON_WB || {}).books || []).filter(function (b) { return "one" in b; }); }
  // 選べる回：2021〜2026年の本試験・追試験だけ。パックは記録した人が増えたら足す（2026-12-29 本人「人数が足りないから」。足すときは git の 12/29 より前の allRounds と collect を戻す）
  function allRounds() {
    var L = [], by = {}, put = function (book, round) { var k = book + "|" + (round === null ? "" : round); L.push(by[k] || na({k: k, book: book, round: round, ten: {}, moto: {}, ts: 0, order: []})); delete by[k]; };
    S.rounds.forEach(function (r) { by[r.k] = r; });
    [2026, 2025, 2024, 2023, 2022].forEach(function (y) { put(y + "本試", null); }); put("2021第1日程", null);
    [2026, 2025, 2024, 2023, 2022].forEach(function (y) { put(y + "追試", null); }); put("2021第2日程", null);
    return L;
  }
  // 記録に、このページで入れた点（記録の無い科目だけ）を足した1回分
  function view(r) {
    var a = S.te[r.k]; if (!a) return r; var o = {}, k; for (k in r) o[k] = r[k]; o.ten = {}; o.order = r.order.slice(); for (k in r.ten) o.ten[k] = r.ten[k];
    Object.keys(a).forEach(function (n) { if (n in o.ten || typeof a[n] !== "number") return; o.ten[n] = a[n]; o.order.push(n); }); return o;
  }
  function teSave() { try { localStorage.setItem(TKEY, JSON.stringify(S.te)); } catch (e) { /* 入らないときは、この画面の間だけ持つ */ } }
  function te(n, v) {   // このページで入れた点を、回ごとに残す（記録のある科目は残さない）
    var r = S.round; if (!r || !n || n in r.ten) return; var a = S.te[r.k] = S.te[r.k] || {}; if (typeof v === "number") a[n] = v; else delete a[n]; if (!Object.keys(a).length) delete S.te[r.k]; teSave();
    var p = $("hnRound").selectedOptions[0], c = view(r).order.length; if (p && p.value === r.k) p.textContent = r.label + (c ? "（" + c + "科目）" : "");
  }
  // 2024年までの試験には情報Ⅰが無い。いちばん新しい情報Ⅰの点を借り、それも無ければ、ほかの科目の得点率と同じと置く
  function joho(r) {
    if ("情報I" in r.ten || !Object.keys(r.ten).length) return null;
    var q = S.rounds.filter(function (x) { return "情報I" in x.ten; })[0]; if (q) return {v: q.ten["情報I"], text: q.label + "の点"};
    var a = 0, b = 0; Object.keys(r.ten).forEach(function (k) { a += r.ten[k]; b += full(k); }); return {v: Math.round(100 * a / b), text: "ほかの科目と同じ得点率"};
  }
  function kaiOf(r) {   // 記録の1回分 → 計算に渡す形
    var t = {}, j = joho(r); r.order.forEach(function (k) { t[k] = r.ten[k]; }); if (j && r.order.length >= 5) t["情報I"] = j.v; return {nendo: r.nendo, shu: r.shu, ten: t, jun: r.order.slice()};
  }

  // ---- 点の入力 ----
  function setRound(r0) {
    // 回を選ぶ前に入れた点は、まだ点の無い回を選んだら、その回の点にする
    if (r0 && !S.round && !view(r0).order.length) { var mae = kai().ten, q = Object.keys(mae); if (q.length) { S.te[r0.k] = {}; q.forEach(function (n) { S.te[r0.k][n] = mae[n]; }); teSave(); } }
    S.round = r0; S.ten = {}; S.sel = {}; S.kari = null; S.jnone = false; S.up = {}; S.zen = 0; var r = r0 && view(r0);
    if (r) {
      FIELDS.slice(0, 6).forEach(function (f) { if (f[0] in r.ten) S.ten[f[0]] = r.ten[f[0]]; });
      [["理科", RIKA], ["社会", SHAKAI]].forEach(function (g) { r.order.filter(function (k) { return g[1].indexOf(k) >= 0; }).slice(0, 2).forEach(function (k, i) { S.sel[g[0] + (i + 1)] = k; S.ten[g[0] + (i + 1)] = r.ten[k]; }); });
    }
    kariJoho(); drawForm(); drawAll();
  }
  function kariJoho() {   // 5科目そろったら、情報Ⅰの仮の点を入れる。消したら入れ直さない
    if (!S.round || S.jnone || (typeof S.ten["情報I"] === "number" && !S.kari)) return false;
    var k = kai().ten; delete k["情報I"]; if (Object.keys(k).length < 5) { if (S.kari) { delete S.ten["情報I"]; S.kari = null; return true; } return false; }
    var j = joho({ten: k}); if (!j || S.kari === j.text && S.ten["情報I"] === j.v) return false; S.ten["情報I"] = j.v; S.kari = j.text; return true;
  }
  function showKari() {
    $("hnKari").hidden = !S.kari; $("hnKari").textContent = S.kari ? "この回には情報Ⅰの点がありません。仮に、" + S.kari + "（" + S.ten["情報I"] + "点）を入れています。書きかえられます。" : "";
    var r = S.round, n = r ? r.order.length : 0; $("hnKiroku").textContent = !r ? "回を選んでから入れると、この端末に残り、難しさをそろえた判定も出ます。" : n ? "記録した点が入っています。記録のある科目は、ここで書きかえても記録は変わりません。記録の無い科目に入れた点は、この端末に残ります。" : "この回の記録は、まだありません。ここに入れた点は、この端末に残ります。";
  }
  function kai() {
    var t = {}, jun = [];
    FIELDS.forEach(function (f) { var k = f[1] ? S.sel[f[0]] : f[0], v = S.ten[f[0]]; if (!k || typeof v !== "number") return; t[k] = v; if (f[1]) jun.push(k); });
    return {nendo: S.round ? S.round.nendo : 0, shu: S.round ? S.round.shu : "予想", ten: t, jun: jun};
  }
  function drawForm() {
    var s = $("hnRound"), g = {}, old = S.round && S.round.nendo && S.round.nendo < 2025; s.textContent = ""; s.append(el("option", {value: "", text: "回を選ぶ"}));
    S.all.forEach(function (r) { var n = view(r).order.length; if (!g[r.gun]) s.append(g[r.gun] = el("optgroup", {label: r.gun})); g[r.gun].append(el("option", {value: r.k, text: r.label + (n ? "（" + n + "科目）" : "")})); }); s.value = S.round ? S.round.k : "";
    var b = $("hnTen"); b.textContent = "";
    FIELDS.forEach(function (f) {
      var id = "hn-" + f[0], k = f[1] ? S.sel[f[0]] : f[0], inp = el("input", {id: id, type: "number", inputmode: "numeric", min: 0, max: k ? full(k) : 100, "aria-label": (f[2] || nm(f[0])) + "の点", oninput: function () {
        var v = this.value === "" ? null : +this.value; if (v === null || !isFinite(v)) delete S.ten[f[0]]; else S.ten[f[0]] = Math.max(0, Math.min(k ? full(k) : 100, v)); if (f[0] === "情報I") { S.kari = null; S.jnone = v === null; } te(k, S.ten[f[0]]);
        if (kariJoho()) { var ji = $("hn-情報I"); if (ji !== this) ji.value = typeof S.ten["情報I"] === "number" ? S.ten["情報I"] : ""; } showKari(); drawAll();
      }}); if (typeof S.ten[f[0]] === "number") inp.value = S.ten[f[0]];
      var head = f[1] ? el("select", {"aria-label": f[2], onchange: function () { var mae = S.sel[f[0]]; S.sel[f[0]] = this.value; if (mae && mae !== this.value) te(mae, null); if (typeof S.ten[f[0]] === "number") S.ten[f[0]] = Math.min(S.ten[f[0]], this.value ? full(this.value) : 100); te(this.value, S.ten[f[0]]); drawForm(); drawAll(); }}, [el("option", {value: "", text: f[2] + "を選ぶ"})].concat(f[1].filter(function (n) { return !old || n !== "地理総合・歴史総合・公共"; }).map(function (n) { return el("option", {value: n, text: old && f[1] === SHAKAI ? S.round.moto[n] || NEW2OLD[n] || n : n}); }))) : el("label", {"for": id, text: nm(f[0])});
      if (f[1]) head.value = k || "";
      b.append(el("div", {"class": "hn-f"}, [head, el("span", null, [inp, el("small", {text: "／" + (k ? full(k) : 100)})])]));
    });
    showKari();
  }

  // ---- 分布（難しさをそろえるとき・段階） ----
  var CUM = [4, 11, 23, 40, 60, 77, 89, 96];
  function koukai(y, n) { var z = (window.ZENKOKU || {})[y + "本試"] || {}, o = z[n] || z[NEW2OLD[n]] || z[OLD2NEW[n]]; if (y === 2021) { z = (window.ZENKOKU || {})["2021第1日程"] || {}; o = z[n] || z[NEW2OLD[n]]; } return o && o.c.length === full(n) + 1 ? o : null; }
  function ofRound(r, n) {   // その回の、全国の分布。本試は公表、ほかは予想
    if (!r) return null; if (r.shu === "本試") { var z = koukai(r.nendo, r.moto[n] || n) || koukai(r.nendo, n); if (z) return z; }
    var c = (window.HONBAN_YOSOU || {cells: {}}).cells, m = r.moto[n] || (r.nendo && r.nendo < 2025 && SHAKAI.indexOf(n) >= 0 && NEW2OLD[n]) || n, y = c[m + "|" + r.book + "|" + (r.round === null ? "" : r.round)]; if (!y || !window.HS_BUNPU) return null;
    var a = window.HS_BUNPU(m, Math.min(.99, Math.max(.01, y[0] / full(n))), full(n)); if (!a) return null;
    var t = 0, b = 0, d = CUM.map(function () { return null; }); a.forEach(function (v) { t += v; }); a.forEach(function (v, i) { CUM.forEach(function (q, j) { if (d[j] === null && 100 * b / t >= q) d[j] = i; }); b += v; });
    return {c: a, d: d, pred: 1, pm: y[1] || 0};
  }
  function sorou(k, y, r) {   // 難しさを、y 年の本試にそろえた点（r＝その点の回）
    return H.honban(k, function (n) { var a = ofRound(r, n), b = koukai(y, n); return a && b ? {moto: a.c, saki: b.c} : null; });
  }

  // ---- 志望校 ----
  var uid = function (U) { return [U.u, U.g, U.d, U.q, U.z].join("|"); }, gname = function (u, g) { return u === "東京科学大学" && /学院$/.test(g) ? "理工学系 " + g : g; }, uname = function (U) { return [gname(U.u, U.g), U.d === U.g ? "" : U.d, U.q].filter(Boolean).join(" "); };
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S.picks)); } catch (e) { /* 入らないときは、この画面の間だけ持つ */ } }
  function add(U) { var k = uid(U); if (S.picks.indexOf(k) < 0) S.picks.push(k); S.cur = k; save(); drawAll(); }
  function fill(sel, list, head) { sel.textContent = ""; sel.append(el("option", {value: "", text: head})); list.forEach(function (v) { sel.append(el("option", {value: v[0], text: v[1]})); }); }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
  function drawPick(step) {
    var u = $("hnU"), g = $("hnG"), d = $("hnD");
    if (step < 1) {   // 国立と公立に分けて、北から順（順は data.json の dai のとおり）
      fill(u, [], "大学を選ぶ"); [["国立", 0], ["公立", 1]].forEach(function (c) { var L = Object.keys(X.dai).filter(function (x) { return !!(X.kou || {})[x] === !!c[1]; }); if (!L.length) return; var o = el("optgroup", {label: c[0]}); L.forEach(function (x) { o.append(el("option", {value: x, text: x})); }); u.append(o); });
    }
    if (step < 2) { var L = X.units.filter(function (q) { return q.u === u.value; }); fill(g, uniq(L.map(function (q) { return q.g; })).map(function (x) { return [x, gname(u.value, x) || "（学部の区分なし）"]; }).sort(function (a, b) { var p = /^理工学系/.test(a[1]) ? 1 : 0, q = /^理工学系/.test(b[1]) ? 1 : 0; return q - p; }), "学部を選ぶ"); g.disabled = !u.value; if (g.options.length === 2) g.selectedIndex = 1; }
    var M = X.units.filter(function (q) { return q.u === u.value && q.g === g.value && g.selectedIndex > 0; });
    fill(d, M.map(function (q) { return [q.i, (q.d + " " + q.q).trim() + (q.d || q.q ? "　" : "") + q.z + (q.hantei ? "" : q.niji ? "（二次の最低点だけ）" : "（判定できない）")]; }), "学科・日程を選ぶ"); d.disabled = !M.length; $("hnAdd").disabled = true;
  }

  // ---- 判定の表示 ----
  var KIND = {A: "", B: "共通テストの分の線は、見積もりです。大学が、共通テストだけの平均点を公表していないためです。", C: "合格最低点も見積もりです。大学が公表しているのは平均点だけなので、似た条件の募集単位の「平均と最低の差」から出しました。"};
  // 遊び（2026-12-30 本人）：全科目0点は S（Sleep）判定、全科目満点は C（Cheat）判定。5科目以上入れたときだけ。本当の判定も、すぐ下に書く
  function asobi() {
    var a = 0, b = 0, c = 0; FIELDS.forEach(function (f) { var k = f[1] ? S.sel[f[0]] : f[0], v = S.ten[f[0]]; if (!k || typeof v !== "number") return; a += v; b += full(k); c++; });
    return c < 5 ? null : a === 0 ? {d: "S", t: "Sleep。まず起きてください。", a: a, b: b} : a === b ? {d: "C", t: "Cheat。正直に話してください。", a: a, b: b} : null;
  }
  // 足切りをする所か（「行わない」「なし」「記載なし」は出さない）
  function ashiAri(t) { return !!t && !/^(2段階選抜は)?(行わない|実施しない|なし)|記載なし|足切りはなし/.test(t); }
  // S判定・C判定の投稿用の画像。画像はこの端末の中で作る。投稿の文と URL に、大学名と点は入れない（大学名は画像の中だけ）
  function tokoE(U, o, as) {
    var c = document.createElement("canvas"), g = c.getContext("2d"), W = c.width = 1200, H2 = c.height = 675, F = '"Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif', q = as.d === "S" ? 7 : 11, i, x, y;
    var gr = g.createLinearGradient(0, 0, 0, H2); gr.addColorStop(0, "#0b1030"); gr.addColorStop(1, "#1d2358"); g.fillStyle = gr; g.fillRect(0, 0, W, H2);
    for (i = 0; i < 80; i++) { q = q * 16807 % 2147483647; x = q % W; q = q * 16807 % 2147483647; y = q % H2; g.globalAlpha = .15 + (q % 50) / 100; g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 1 + q % 2, 0, 7); g.fill(); } g.globalAlpha = 1;
    var ji = function (t, x, y, s, w, col, max) { do { g.font = w + " " + s + "px " + F; s -= 2; } while (g.measureText(t).width > max); g.fillStyle = col; g.fillText(t, x, y); };
    g.textAlign = "left"; ji(U.u, 70, 112, 54, 700, "#ffffff", 1060); ji(uname(U) + "　" + U.z, 70, 172, 34, 400, "#dfe4ff", 1060);
    g.fillStyle = as.d === "S" ? "#3a4a86" : "#fbe99c"; g.beginPath(); if (g.roundRect) g.roundRect(70, 222, 310, 310, 34); else g.rect(70, 222, 310, 310); g.fill();
    g.textAlign = "center"; g.fillStyle = as.d === "S" ? "#fff" : "#1b1d28"; g.font = "700 230px " + F; g.fillText(as.d, 225, 460); g.textAlign = "left";
    var p = as.t.split("。"); ji("共通テスト " + as.a + "／" + as.b + "点", 430, 262, 40, 700, "#dfe4ff", 700); ji(p[0], 427, 381, 116, 700, "#ffd84d", 700); ji(p[1] + "。", 430, 474, 58, 700, "#ffffff", 700); ji("（本当の判定は " + o.dan + " です）", 430, 526, 30, 400, "#dfe4ff", 700);
    ji("星飛ぶの勉強部屋　志望校の判定　hoshitobu.github.io/hoshitobu-survey/hantei.html", 70, 622, 26, 700, "#ffffff", 1060); return c;
  }
  async function toko(U, o, as) {
    try { await document.fonts.load("700 50px 'Noto Sans JP'", U.u + uname(U) + as.t + "共通テスト点本当の判定は"); } catch (e) { /* 無ければ端末の字 */ }
    var c = tokoE(U, o, as), bun = "志望校、" + as.d + "判定でした。\n\n" + as.t + "\n", url = "https://hoshitobu.github.io/hoshitobu-survey/hantei.html", na = as.d + "判定.png", hiraku = function () { window.open("https://x.com/intent/post?text=" + encodeURIComponent(bun) + "&url=" + encodeURIComponent(url), "_blank", "noopener"); };
    var img = el("img", {src: c.toDataURL("image/png"), alt: U.u + " " + uname(U) + "。" + as.d + "判定。" + as.t}), x = el("button", {type: "button", "class": "primary", text: "Xに投稿する"}), h = el("button", {type: "button", "class": "secondary", text: "画像を保存する"}), memo = el("p", {"class": "hn-sub", "aria-live": "polite"}), d = el("dialog", {"class": "hn-dlg", "aria-label": as.d + "判定の投稿用の画像"}, [img, el("div", {"class": "hn-dlg-b"}, [x, h, el("button", {type: "button", "class": "link", text: "閉じる", onclick: function () { d.close(); }})]), memo]);
    c.toBlob(function (bl) {
      var fi = new File([bl], na, {type: "image/png"}), sh = matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({files: [fi]});
      memo.textContent = sh ? "送り先にXを選ぶと、画像を付けて投稿できます。大学名を出したくないときは、画像を付けずに投稿してください。" : "押すと、画像をコピーしてからXの投稿画面を開きます。投稿画面で貼りつけ（Ctrl+V）をすると、画像が付きます。";
      if (sh) { x.textContent = "画像を付けて送る"; h.textContent = "文だけでXに投稿する"; }
      x.onclick = async function () {
        if (sh) { navigator.share({files: [fi], text: bun + url}).catch(function () { /* 閉じただけ */ }); return; }
        try { await navigator.clipboard.write([new ClipboardItem({"image/png": bl})]); memo.textContent = "画像をコピーしました。Xの投稿画面で貼りつけてください。"; } catch (e) { memo.textContent = "画像をコピーできませんでした。「画像を保存する」で保存して、投稿に付けてください。"; }
        hiraku();
      };
      h.onclick = function () { if (sh) { hiraku(); return; } var a = el("a", {download: na}), u = URL.createObjectURL(bl); a.href = u; document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); };
    });
    d.onclick = function (v) { if (v.target === d) d.close(); }; d.onclose = function () { d.remove(); }; document.body.append(d); d.showModal();
  }
  function big(d, small) { return el("span", {"class": "hn-l l-" + (d || "x") + (small ? " is-s" : ""), text: d || "—"}); }
  function bar(o) {
    var W = 14, h = o.haba, w = [["E", W - h[1]], ["D", h[1] - h[0]], ["C", 2 * h[0]], ["B", h[1] - h[0]], ["A", W - h[1]]], p = Math.max(1, Math.min(99, 50 + 50 * o.sap / W));
    return el("div", {"class": "hn-bar", role: "img", "aria-label": "判定は" + o.dan + "。C の真ん中から" + sgn(o.sa) + "点"}, w.map(function (x) { return el("i", {"class": "l-" + x[0], style: "flex:" + x[1], text: x[0]}); }).concat([el("b", {style: "left:" + p + "%"})]));
  }
  function sen100(o, v) { return Math.round(v * 1000 / o.man); }   // 圧縮した点を、1000点満点の目安に直す
  function phi(z) { var t = 1 / (1 + .2316419 * Math.abs(z)), p = .39894228 * Math.exp(-z * z / 2) * t * (.31938153 + t * (-.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return z > 0 ? 1 - p : p; }
  // 難しさをそろえた判定。{q:判定, h:そろえた点, onaji:同じ年なのでそのまま}。もとになる分布が無ければ null
  function soroeta(U, o, k, r) {
    if (!r || !o.dan) return null; if (r.shu === "本試" && r.nendo === o.nendo) return {q: o, onaji: 1};
    var h = sorou(k, o.nendo, r); if (!h.kaeta.length) return null; var q = H.hitotsu(X, U, h.kai); return q.dan ? {q: q, h: h} : null;
  }
  function honbanLine(U, o, k) {
    if (!S.round) return null; var s = soroeta(U, o, k, S.round), r = S.round;
    if (!s) return el("p", {"class": "hn-sub", text: "この回は解いた人が少なく、難しさがまだわかりません。そのままの点の判定だけを出しています。"});
    if (s.onaji) return el("p", {"class": "hn-sub", text: "同じ年の本試験の最低点とくらべているので、難しさはそろっています。"});
    var q = s.q, h = s.h, g = H.gokeiHaba(X, U, h.kai, function (n) { var z = ofRound(r, n); return z && z.pred ? 100 * z.pm / full(n) : 0; }), sd = g ? 100 * g.sd / q.man : 0, b = {A: [q.haba[1], 99], B: [q.haba[0], q.haba[1]], C: [-q.haba[0], q.haba[0]], D: [-q.haba[1], -q.haba[0]], E: [-99, -q.haba[1]]}[q.dan];
    var pr = sd > .01 ? Math.round(100 * (phi((b[1] - q.sap) / sd) - phi((b[0] - q.sap) / sd))) : null, nk = h.nokori.filter(function (n) { return n !== "情報I" || !S.kari; }), sa = q.ten - o.ten;
    return el("div", {"class": "hn-so"}, [el("p", {"class": "hn-so-t"}, [big(q.dan, 1), el("span", null, [el("b", {text: "難しさを" + o.nendo + "年にそろえると " + q.dan}), el("br"), el("span", {"class": "hn-n", text: "合計 " + f1(q.ten) + "点（そのままの点から " + sgn(sa) + "点）・線から " + sgn(q.sa) + "点"})])]),
      el("p", {"class": "hn-sub", text: "全国の中で同じ順位になる" + o.nendo + "年の点に、科目ごとに直した判定です。" + (pr !== null ? "この回の難しさは予想です。予想が外れても判定が " + q.dan + " のままの見込みは、約" + Math.max(1, Math.min(99, pr)) + "%です。" : "この回の難しさは、公表の分布で確かめたものです。") + (nk.length ? nk.map(nm).join("・") + "は、難しさがわからないので、そのままの点です。" : "")})]);
  }
  function agaru(U, k, o) {   // 全科目を同じだけ（100点満点で n 点）上げると、いつ上の判定になるか
    var r = [], c = o.dan; for (var n = 1; n <= 40 && c !== "A"; n++) { var q = H.hitotsu(X, U, H.nobasu(k, tasu(k, n))); if (q.dan && q.dan < c) { c = q.dan; r.push(c + " まで各" + n + "点"); } } return r;
  }
  function tasu(k, n) { var t = {}; Object.keys(k.ten).forEach(function (s) { t[s] = n * full(s) / 100; }); return t; }
  function shutten(U, o) {
    var y = o && o.nendo ? U.sen[String(o.nendo)] : null, L = [], f = function (name, i, p) { var u = X.moji[i]; if (!u) return; var t = U.u + "「" + name + "」" + (p || ""); L.push(X.dai[U.u] ? el("a", {href: u, target: "_blank", rel: "noopener noreferrer", text: t}) : el("span", null, [t + "　", el("span", {"class": "hn-url", text: u})])); };
    if (y) f(o.nendo + "年度入試の点", y.url, y.page); if (U.niji) Object.keys(U.niji).sort().reverse().forEach(function (v) { f(v + "年度入試の点", U.niji[v].url, U.niji[v].page); }); f(X.nendo + "年度の配点", U.url, U.page);
    return el("p", {"class": "hn-src"}, ["出典："].concat(L.reduce(function (a, x, i) { return a.concat(i ? ["、", x] : [x]); }, [])));
  }
  function cardOf(U, k) {
    var o = H.hitotsu(X, U, k), c = el("article", {"class": "hn-c"}), key = uid(U);
    c.append(el("div", {"class": "hn-h"}, [el("h3", null, [U.u + " ", el("span", {text: uname(U) + "　" + U.z})]), el("button", {type: "button", "class": "link", text: "外す", onclick: function () { S.picks = S.picks.filter(function (x) { return x !== key; }); if (S.cur === key) S.cur = S.picks[0] || null; save(); drawAll(); }})]));
    if (U.niji) {   // 共通テストの点が合計に入らない所：二次だけの合格最低点を出す（2026-12-29）
      var ys = Object.keys(U.niji).sort().reverse(), mm = U.niji[ys[0]].m;
      c.append(el("p", {"class": "hn-none"}, [el("b", {text: "共通テストの点は、合否の合計に入りません。"}), "二次試験（" + mm + "点満点）と調査書で決まるので、A〜Eの判定は出しません。二次の合格最低点は、次のとおりです。"]),
        el("dl", {"class": "hn-ni"}, ys.map(function (v) { var q = U.niji[v]; return el("div", null, [el("dt", {text: v + "年"}), el("dd", null, [el("b", {text: f1(q.mt)}), "／" + q.m + "点（" + Math.round(100 * q.mt / q.m) + "%）"])]); })),
        U.ashi ? el("p", {"class": "hn-sub", text: "共通テストは、第1段階選抜（足切り）だけに使います（" + X.nendo + "年度：" + U.ashi + "）。"}) : "", shutten(U, o)); return c;
    }
    if (!o.dan) { c.append(el("p", {"class": "hn-none", text: !U.hantei ? "判定できません。" + U.riyu + "。" : Object.keys(k.ten).length ? "あと " + uniq(o.nai).join("、") + " の点があると、判定が出ます。" : "上に点を入れると、判定が出ます。"}), shutten(U, o)); return c; }
    var iru = o.iruRitsu === null ? (o.iru > 0 ? "二次の点は合計に入りません。最低点まで、あと" + f1(o.iru) + "点です。" : "二次の点は合計に入りません。最低点には届いています。") : o.iruRitsu > 1 ? "二次が満点でも、" + o.nendo + "年度の最低点には届きません。" : "二次で" + Math.round(100 * o.iruRitsu) + "%（" + Math.ceil(o.iru - 1e-9) + "／" + f1(o.niji) + "点）取ると、" + o.nendo + "年度の最低点に届きます。最低点の人の二次は、" + Math.round(100 * o.nijiSen) + "%ほどと見込まれます。";
    var as = asobi(), soto = (o.dan === "D" || o.dan === "E") && ashiAri(U.ashi);
    c.append(el("div", {"class": "hn-m"}, [big(as ? as.d : o.dan), el("div", null, [el("p", {"class": "hn-t"}, ["そのままの点 ", el("b", {text: f1(o.ten)}), "／" + f1(o.man) + "点　C の真ん中 " + f1(o.sen) + "点から ", el("b", {text: sgn(o.sa)}), "点"]), bar(o),
      o.tsugi !== null ? el("p", {"class": "hn-t"}, o.saikou && o.saikou > String.fromCharCode(o.dan.charCodeAt(0) - 1) ? ["この大学は二次の割合が大きく、共通テストが満点でも " + o.saikou + " までです。"] : [String.fromCharCode(o.dan.charCodeAt(0) - 1) + " まで、あと", el("b", {text: f1(Math.ceil(o.tsugi * 10 - 1e-6) / 10)}), "点（1000点満点の点で、約" + Math.max(1, sen100(o, o.tsugi)) + "点ぶん）"]) : null])]));
    if (as) c.append(el("p", {"class": "hn-p"}, [el("b", {text: as.d + "判定"}), el("br"), as.t, el("br"), "（本当の判定は " + o.dan + " です）"]), el("p", {"class": "hn-toko"}, [el("button", {type: "button", "class": "secondary", text: "投稿用の画像を出す", onclick: function () { toko(U, o, as); }})]));
    c.append(el("p", {"class": "hn-p", text: iru}));
    if (soto) c.append(el("p", {"class": "hn-p", text: "第1段階選抜（足切り）：" + U.ashi + "。この判定には入れていません。"}));
    var hb = honbanLine(U, o, k); if (hb) c.append(hb);
    var ag = agaru(U, k, o); if (ag.length) c.append(el("p", {"class": "hn-p", text: "全部の科目を同じだけ上げると：" + ag.join("、") + "（100点満点の科目で）。"}));
    var y = U.sen[String(o.nendo)], sub = [o.nendo + "年度の合格最低点：" + f1(o.saitei) + "／" + f1(o.saiteiMan) + "点" + (o.saiteiKouhyou ? "" : "（見積もり）") + "。"];
    if (o.hoka) sub.push(o.hoka.nendo + "年度の線とくらべると " + o.hoka.dan + "。"); if (o.kata) sub.push("計算に使った型：" + o.kata + "。"); if (KIND[y.kind]) sub.push(KIND[y.kind]); if (U.ashi && !soto) sub.push("第1段階選抜（" + X.nendo + "年度）：" + U.ashi + "。判定には入れていません。");
    c.append(el("details", {"class": "hn-d"}, [el("summary", {text: "線の年度と注意"}), el("ul", null, sub.concat(uniq(o.chui)).map(function (t) { return el("li", {text: t.replace(/[。]?$/, "。")}); })), shutten(U, o)]));
    return c;
  }

  // ---- 伸びしろ ----
  var LV = null;
  function levels() {   // 大学の学部ごとに、線の共テの得点率のまん中。二次の割合が大きい所と、最低点が見積もりの所は入れない
    if (LV) return LV; var g = {};
    X.units.forEach(function (U) { var e = U.sen["2026"]; if (/医|歯|薬|看護/.test(U.g) || U.z !== "前期" || !U.hantei || !e || e.no || e.kind === "C" || e.K / e.T < .35) return; (g[U.u.replace(/大学$/, "大") + " " + U.g] = g[U.u.replace(/大学$/, "大") + " " + U.g] || []).push(e.lc / e.K); });
    return (LV = Object.keys(g).map(function (k) { var a = g[k].sort(function (x, y) { return x - y; }); return {n: k, r: a[Math.floor(a.length / 2)], u: k.split(" ")[0]}; }));
  }
  function levelOf(r) { var o = [], u = {}; levels().slice().sort(function (a, b) { return Math.abs(a.r - r) - Math.abs(b.r - r); }).some(function (x) { if (Math.abs(x.r - r) > .02) return true; if (!u[x.u]) { u[x.u] = 1; o.push(x.n); } return o.length >= 2; }); return o; }
  function drawUp() {
    var U = X.units.find(function (q) { return uid(q) === S.cur; }), k = kai(), box = $("hnUp"), o = U && H.hitotsu(X, U, k); $("hnUpCard").hidden = !(o && o.dan); if (!(o && o.dan)) return;
    var s = $("hnCur"); s.textContent = ""; S.picks.forEach(function (p) { var q = X.units.find(function (z) { return uid(z) === p; }); if (q && H.hitotsu(X, q, k).dan) s.append(el("option", {value: p, text: q.u + " " + uname(q) + "　" + q.z})); }); s.value = S.cur;
    var w = H.omomi(X, U, k), h = S.round ? sorou(k, 2026, S.round) : null, me = H.meyasu(X, U, k, function (n) { return koukai(o.nendo, n); }, function (n) { return ofRound(S.round, n); });
    box.textContent = "";
    me.kamoku.forEach(function (m) {
      var n = m.n, same = h && h.kaeta.indexOf(n) >= 0 ? h.kai.ten[n] : null, lv = same !== null ? levelOf(same / full(n)) : [], room = full(n) - m.jibun, i = el("input", {type: "number", inputmode: "numeric", min: 0, max: room, value: S.up[n] || 0, "aria-label": nm(n) + "を何点上げるか", oninput: function () { S.up[n] = Math.max(0, Math.min(room, +this.value || 0)); drawSum(U, k); }}); i.dataset.n = n;
      box.append(el("tr", null, [el("th", {scope: "row", text: nm(n)}), el("td", {"data-l": "今の点", text: m.jibun + "点"}), el("td", {"data-l": "段階"}, [m.jibunDan ? el("b", {text: String(m.jibunDan)}) : "—", el("small", {text: lv.length ? "近い所：" + lv.join("・") : ""})]), el("td", {"data-l": "志望校の目安"}, ["約" + Math.round(m.meyasu) + "点", el("small", {text: m.meyasuDan ? "段階" + m.meyasuDan : ""})]), el("td", {"data-l": "1点の重み", text: w[n] > 0 ? f1(Math.round(w[n] * 100) / 100 < .1 ? .1 : w[n]) + "点" : "使わない"}), el("td", {"data-l": "上げる"}, [i, el("span", {text: "点"})])]));
    });
    $("hnZen").value = S.zen; drawSum(U, k);
  }
  function drawSum(U, k) {
    var o = H.hitotsu(X, U, k), q = H.hitotsu(X, U, H.nobasu(k, S.up)), t = Object.keys(S.up).some(function (n) { return S.up[n] > 0; }), b = $("hnSum"); b.textContent = "";
    b.append(big(q.dan, 1), t ? "上げたあとの合計は " + f1(q.ten) + "点（" + sgn(q.ten - o.ten) + "点）です。" + (q.dan === o.dan ? "判定は " + q.dan + " のままです。" : "判定は " + o.dan + " から " + q.dan + " に上がります。") : "上の欄か、つまみで点を足すと、合計と判定が変わります。"); $("hnZenOut").textContent = "各 " + S.zen + "点";
  }

  // ---- 回ごとの判定（試験の順／解いた順） ----
  function sen(v) { return el("small", null, ["線から ", el("span", {"class": "hn-nw", text: sgn(v) + "点"})]); }
  function drawPath() {
    var U = X.units.find(function (q) { return uid(q) === S.cur; }), b = $("hnPath"), kaiJun = S.junban === "kai"; b.textContent = "";
    $("hnPathCard").hidden = !(U && U.hantei); if (!(U && U.hantei)) return;
    var s = $("hnPathCur"); s.textContent = ""; S.picks.forEach(function (p) { var q = X.units.find(function (z) { return uid(z) === p; }); if (q && q.hantei) s.append(el("option", {value: p, text: q.u + " " + uname(q) + "　" + q.z})); }); s.value = S.cur;
    ["kai", "hi"].forEach(function (n) { $("hnJun-" + n).setAttribute("aria-pressed", String(S.junban === n)); });
    var L = S.all.map(function (r) { var v = view(r), k = kaiOf(v), o = v.order.length ? H.hitotsu(X, U, k) : null; return {r: r, v: v, o: o && o.dan ? o : null, nai: o && !o.dan ? uniq(o.nai) : [], so: o && o.dan ? soroeta(U, o, k, v) : null}; });
    var ari = L.filter(function (x) { return x.o && x.r.ts; }).sort(function (a, c) { return a.r.ts - c.r.ts; }), gun = "";
    var M = kaiJun ? L.filter(function (x) { return x.v.order.length || x.r.gun === "本試験" || x.r.gun === "追試験" || x.r.gun === "パック" && /市販/.test(x.r.book); }) : ari;
    M.forEach(function (x) {
      if (kaiJun && x.r.gun !== gun) { gun = x.r.gun; b.append(el("tr", {"class": "hn-gun"}, [el("th", {scope: "colgroup", colspan: 4, text: gun})])); }
      var d = x.r.ts ? new Date(x.r.ts) : null, hi = d ? (d.getFullYear() === new Date().getFullYear() ? "" : d.getFullYear() + "/") + (d.getMonth() + 1) + "/" + d.getDate() + (kaiJun ? "までに解いた" : "") : "", go = el("button", {type: "button", "class": "link", text: x.r.label, onclick: function () { setRound(x.r); $("ten").scrollIntoView({block: "start"}); }});
      b.append(el("tr", {"class": S.round === x.r ? "is-on" : null}, [el("td", null, [go, el("small", {text: [hi, x.o && !("情報I" in x.v.ten) ? "情報Ⅰは仮の点" : ""].filter(Boolean).join("・")})])].concat(x.o ? [el("td", null, [big(x.o.dan, 1), sen(x.o.sa)]), el("td", null, x.so ? [big(x.so.q.dan, 1), x.so.onaji ? el("small", {text: "同じ年"}) : sen(x.so.q.sa)] : ["—", el("small", {text: "難しさがまだわからない"})]), el("td", {text: x.o.nendo + "年度"})] : [el("td", {colspan: 3, "class": "hn-mada", text: x.nai.length ? "あと " + x.nai.join("、") : "まだ点がありません"})])));
    });
    if (!M.length) b.append(el("tr", null, [el("td", {colspan: 4, "class": "hn-mada", text: "記録した回で、判定に要る科目がそろうと、ここに並びます。"})]));
    var a = ari[0], z = ari[ari.length - 1], w = function (x) { return x.so ? x.so.q : null; }, t = ari.length < 2 ? "2回分そろうと、上がり方が見えます。" : "線からの差は、" + a.r.label + "の " + sgn(a.o.sa) + "点から、" + z.r.label + "の " + sgn(z.o.sa) + "点になりました。" + (w(a) && w(z) ? "難しさをそろえると、" + sgn(w(a).sa) + "点から " + sgn(w(z).sa) + "点です。" : "");
    $("hnPathNote").textContent = t;
  }

  // ---- ほかの大学 ----
  function drawList() {
    var k = kai(), box = $("hnList"), q = $("hnQ").value.trim().split(/\s+/).filter(Boolean), z = $("hnZ").value, d = $("hnL").value; box.textContent = "";
    var R = H.hantei(X, k, function (U) { return U.hantei && (!z || U.z === z) && (!q.length || q.every(function (w) { return (U.u + " " + uname(U)).indexOf(w) >= 0; })); }).filter(function (o) { return o.dan; }), n = {}; R.forEach(function (o) { n[o.dan] = (n[o.dan] || 0) + 1; });
    var V = R.filter(function (o) { return !d || o.dan === d; }).sort(function (a, b) { return !d || d === "C" ? Math.abs(a.sap) - Math.abs(b.sap) : d === "D" || d === "E" ? b.sap - a.sap : a.sap - b.sap; });
    $("hnListN").textContent = R.length ? "この点で判定が出る募集単位は " + R.length + "。" + ["A", "B", "C", "D", "E"].map(function (x) { return x + " " + (n[x] || 0); }).join("・") + (V.length > S.more ? "。" + S.more + "件まで表示しています。" : "。") : Object.keys(k.ten).length ? "この点と条件で判定が出る募集単位はありません。" : "上に点を入れると、一覧が出ます。";
    V.slice(0, S.more).forEach(function (o) { var has = S.picks.indexOf(uid(o.U)) >= 0; box.append(el("li", null, [big(o.dan, 1), el("span", null, [el("b", {text: o.U.u}), " " + uname(o.U) + "　" + o.U.z, el("small", {text: "線から " + sgn(o.sa) + "点（満点 " + f1(o.man) + "点）"})]), el("button", {type: "button", "class": "link", disabled: has ? "" : null, text: has ? "追加ずみ" : "志望校に足す", onclick: function () { add(o.U); }})])); });
    $("hnMore").hidden = V.length <= S.more;
  }
  // 入れた点の合計（12/29 本人「合計点もでかく出したらいいよ」）。圧縮する前の、そのままの点
  function drawGk() {
    var a = 0, b = 0, c = 0, p = $("hnGk"); FIELDS.forEach(function (f) { var k = f[1] ? S.sel[f[0]] : f[0], v = S.ten[f[0]]; if (!k || typeof v !== "number") return; a += v; b += full(k); c++; });
    p.hidden = !c; p.textContent = ""; if (!c) return;
    p.append(el("span", {"class": "hn-gk-k", text: c + "科目の合計"}), el("span", {"class": "hn-gk-v"}, [el("b", {text: String(a)}), el("small", {text: "／" + b + "点"})]), el("span", {"class": "hn-gk-r", text: "得点率 " + (100 * a / b).toFixed(1) + "%" + (S.kari ? "（情報Ⅰの仮の点をふくむ）" : "")}));
  }
  function drawAll() { drawGk();
    if (!X) return; var k = kai(), c = $("hnCards"); c.textContent = "";
    var us = S.picks.map(function (p) { return X.units.find(function (q) { return uid(q) === p; }); }).filter(Boolean);
    if (us.length && !us.some(function (U) { return uid(U) === S.cur && H.hitotsu(X, U, k).dan; })) { var g = us.find(function (U) { return H.hitotsu(X, U, k).dan; }); S.cur = uid(g || us[0]); }
    us.forEach(function (U) { c.append(cardOf(U, k)); }); $("hnNone").hidden = us.length > 0;
    drawUp(); drawPath(); drawList();
  }

  var t0 = jget(TKEY); if (t0 && typeof t0 === "object" && !Array.isArray(t0)) S.te = t0;
  S.more = 30; S.rounds = collect(); S.all = allRounds(); S.picks = (jget(KEY) || []).filter(function (x) { return typeof x === "string"; });
  fetch("hantei/data.json?v=20261229f").then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
    X = H.yomu(j); $("hnWait").hidden = true; $("hnBody").hidden = false; var dk = Object.keys(X.dai), dg = function (v) { return dk.filter(function (x) { return !!(X.kou || {})[x] === v; }).join("、"); }; $("hnDai").textContent = "国立：" + dg(false) + "。公立：" + dg(true); $("hnDaiN").textContent = Object.keys(X.dai).length;
    drawPick(0);
    $("hnU").onchange = function () { drawPick(1); }; $("hnG").onchange = function () { drawPick(2); }; $("hnD").onchange = function () { $("hnAdd").disabled = !this.value; };
    $("hnAdd").onclick = function () { add(X.units[+$("hnD").value]); $("hnCards").lastElementChild.scrollIntoView({block: "nearest"}); };
    $("hnRound").onchange = function () { var v = this.value; setRound(S.all.find(function (r) { return r.k === v; }) || null); };
    $("hnCur").onchange = $("hnPathCur").onchange = function () { S.cur = this.value; drawUp(); drawPath(); };
    ["kai", "hi"].forEach(function (n) { $("hnJun-" + n).onclick = function () { S.junban = n; drawPath(); }; });
    $("hnZen").oninput = function () { S.zen = +this.value; var k = kai(), t = tasu(k, S.zen); S.up = {}; Object.keys(t).forEach(function (n) { S.up[n] = Math.min(full(n) - k.ten[n], Math.round(t[n])); }); document.querySelectorAll("#hnUp input").forEach(function (i) { i.value = S.up[i.dataset.n] || 0; }); drawSum(X.units.find(function (q) { return uid(q) === S.cur; }), k); };
    $("hnQ").oninput = $("hnZ").onchange = $("hnL").onchange = function () { S.more = 30; drawList(); }; $("hnMore").onclick = function () { S.more += 50; drawList(); };
    // はじめに選んでおく回：?k=問題集&r=回 があればそれ。無ければ、科目がいちばんそろった回のうち新しいもの
    var p = new URLSearchParams(location.search), w = p.get("k") ? p.get("k") + "|" + (p.get("r") || "") : null, best = S.all.find(function (r) { return r.k === w; }) || S.all.filter(function (r) { return view(r).order.length; }).map(function (r) { return {r: r, order: view(r).order, ts: r.ts}; }).sort(function (a, b) { return Math.min(8, b.order.length) - Math.min(8, a.order.length) || b.ts - a.ts; })[0];
    setRound(best ? best.r || best : null);
  }).catch(function () { $("hnWait").textContent = "判定の数字を読みこめませんでした。通信を確かめて、開き直してください。"; });
})();
