// 成績の推移（2026-12-19 持ち主「個人の中での成績推移（点数と、偏差値）があってもいいかもなぁ」「予想得点も作ったらいいよ」）
// この機種の localStorage を読むだけ（書きこまない）：
//   ・過去問演習の記録   kakomon.<試験id>.history（kakomon.html の saveRecord が書く）
//   ・送った点数の控え   hoshitobu-survey:mine ／ hoshitobu-link:mine（{kind:"practice", subject, book, round, score, at}）
// 全国の平均・標準偏差は national-stats.js（window.NATIONAL_STATS）、試験の情報は kakomon/kakomon-data.js、得点調整は kakomon/kakomon-adjust.js。
(function () {
  "use strict";

  var OWNER_TEXT = "この予想得点はあくまで現在での伸びを反映した値です。今までやってきた知識、技術、思考力が結晶化し、ブーストがかかればもっと伸びる可能性があります。あきらめずにがんばってください。";

  // 社会：2025年から新しい科目名。旧課程の科目の記録も、同じ列にまとめる（score-grid.js の SOCIALS と同じ対応）
  var OLD2NEW = {"地理B": "地理総合・地理探究", "日本史B": "歴史総合・日本史探究", "世界史B": "歴史総合・世界史探究", "倫理": "公共・倫理", "政治・経済": "公共・政治経済"};
  var NEW2OLD = {}; Object.keys(OLD2NEW).forEach(function (o) { NEW2OLD[OLD2NEW[o]] = o; });
  var ORDER = ["国語", "英語R", "英語L", "数学IA", "数学IIBC", "情報I", "物理", "化学", "生物", "地学", "物理基礎", "化学基礎", "生物基礎", "地学基礎",
    "地理総合・地理探究", "歴史総合・日本史探究", "歴史総合・世界史探究", "公共・倫理", "公共・政治経済", "地理総合・歴史総合・公共"];

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function NS(tag, attrs, text) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  }
  function jget(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function dayOf(ts) { var d = new Date(ts); return d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate()); }
  function md(ts) { var d = new Date(ts); return (d.getMonth() + 1) + "/" + d.getDate(); }
  function ymd(ts) { var d = new Date(ts); return d.getFullYear() + "/" + (d.getMonth() + 1) + "/" + d.getDate(); }
  function dshort(ts) { return new Date(ts).getFullYear() === new Date().getFullYear() ? md(ts) : ymd(ts); }   // 表の日付：今年は月/日だけ
  function fmt1(x) { return (Math.round(x * 10) / 10).toFixed(1); }

  // ---- 全国の値（score-grid.js と同じ式） -------------------------------------------------
  function natOf(book, subject) {
    var ns = window.NATIONAL_STATS || {}, n = ns[book] && ns[book][subject];
    return n && typeof n.mean === "number" && n.sd > 0 ? n : null;
  }
  function devOf(book, subject, score) {
    var n = natOf(book, subject);
    return n && typeof score === "number" && !isNaN(score) ? 50 + 10 * (score - n.mean) / n.sd : null;
  }
  // 得点調整の注記（kakomon-adjust.js。score-grid.js の adjText と同じ文。そちらは id、ここは名前で突き合わせる）
  function adjText(book, subject) {
    var A = window.KAKOMON_ADJUST || {}, hit = null;
    Object.keys(A).forEach(function (k) { var a = A[k]; if (a && a.text && a.bookName === book && a.subjectName === subject) hit = a.text; });
    return hit || "";
  }
  function addText(list, t) { if (t && list.indexOf(t) < 0) list.push(t); }

  // 以下の natRef と predictFor は score-grid.js（predictFor・natRef、680〜712行あたり）の写し。
  // 違いは、科目 s を {name, max, merged} の素のオブジェクトにしたことと、S.cfg.books の代わりに記録の book 名をそのまま使うことだけ。
  function natRef(s) {  // その科目の全国平均・標準偏差がある、いちばん新しい年の本試験
    var ns = window.NATIONAL_STATS || {}, keys = Object.keys(ns).filter(function (k) { return /^\d{4}/.test(k); })
      .sort(function (a, b) { return parseInt(b, 10) - parseInt(a, 10); });
    for (var i = 0; i < keys.length; i++) {
      var n = ns[keys[i]][s.name];
      if (n && typeof n.mean === "number" && n.sd > 0) return {key: keys[i], year: parseInt(keys[i], 10), mean: n.mean, sd: n.sd};
    }
    return null;
  }
  // 2026・2025・2024年の本試験の平均点・標準偏差で、それぞれ点数に戻す（2026-12-29 持ち主「2026,2025,2024で全て並列で予測点数を出せるように」）。その年に無い科目（2024年の情報Ⅰ）は null
  var PRED_YEARS = [2026, 2025, 2024];
  function yearPreds(s, dev) {
    var ns = window.NATIONAL_STATS || {}, vs = s.merged ? s.merged.filter(Boolean) : [s];
    return PRED_YEARS.map(function (y) {
      var b = ns[y + "本試"] || {}, v = vs.find(function (x) { return b[x.name] && typeof b[x.name].mean === "number" && b[x.name].sd > 0; });
      return v ? Math.max(0, Math.min(s.max, Math.round(b[v.name].mean + b[v.name].sd * (dev - 50) / 10))) : null;
    });
  }
  // 年ごとの合計：予想のある科目だけを足す。list は [{max, years}]
  function yearTotals(list) {
    return PRED_YEARS.map(function (y, i) {
      var has = list.filter(function (x) { return x.years[i] !== null; });
      return {year: y, n: has.length, sum: has.reduce(function (a, x) { return a + x.years[i]; }, 0), max: has.reduce(function (a, x) { return a + x.max; }, 0)};
    });
  }
  function predictFor(s, entries) {
    var ns = window.NATIONAL_STATS || {}, att = [], adjUsed = [];
    var variants = s.merged ? s.merged.filter(Boolean) : [s];  // 社会の列は、新旧どちらの科目で解いた記録も合わせる
    entries.forEach(function (r) {
      var sub = variants.find(function (x) { return x.name === r.subject; });
      var n = sub && ns[r.book] && ns[r.book][sub.name];
      if (sub) addText(adjUsed, adjText(r.book, sub.name));
      if (!sub || !n || typeof n.mean !== "number" || !(n.sd > 0) || typeof r.score !== "number" || isNaN(r.score)) return;
      att.push({dev: 50 + 10 * (r.score - n.mean) / n.sd, at: String(r.at || "")});
    });
    if (!att.length) return null;
    att.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
    att = att.slice(0, 5);
    var w = 0, sum = 0;
    att.forEach(function (a, i) { var wt = 5 - i; w += wt; sum += wt * a.dev; });
    var dev = sum / w, ref = natRef(s.merged ? s.merged[0] : s);
    if (!ref) return null;
    var pred = Math.round(ref.mean + ref.sd * (dev - 50) / 10);
    return {dev: dev, adj: adjUsed, n: att.length, ref: ref, years: yearPreds(s, dev), score: Math.max(0, Math.min(s.max, pred))};
  }
  window.SEISEKI_PREDICT = predictFor;   // 確かめ用（score-grid.js と同じ値になるかを、同じ入力で比べる）

  // ---- 記録を集める --------------------------------------------------------------------
  var heurMax = function (name) { return /国語/.test(name) ? 200 : /基礎/.test(name) ? 50 : 100; };
  function maxFor(book, subject) {
    var n = (window.NATIONAL_STATS || {})[book], m = n && n[subject] && n[subject].max;
    if (m) return m;
    var ex = (window.KAKOMON_EXAMS || []).find(function (e) { return e.survey && e.survey.subject === subject; });
    if (ex && ex.full) return ex.full;
    var ns = window.NATIONAL_STATS || {}, ks = Object.keys(ns);
    for (var i = 0; i < ks.length; i++) if (ns[ks[i]][subject] && ns[ks[i]][subject].max) return ns[ks[i]][subject].max;
    return heurMax(subject);
  }
  // 過去問演習の試験の情報（kakomon-core.js の workbookExam と同じ決まり：id は wb-問題集-科目-回）
  function examInfo(id) {
    var ex = (window.KAKOMON_EXAMS || []).find(function (e) { return e.id === id; });
    if (ex) {
      var sv = ex.survey;
      return {subject: sv ? sv.subject : ex.subject, book: sv ? sv.book : ex.title, round: sv && sv.round != null ? sv.round : null, max: ex.full};
    }
    var m = /^wb-([a-z]+)-([A-Za-z0-9_]+)-(\d+)$/.exec(id), WB = window.KAKOMON_WB;
    if (m && WB) {
      var b = (WB.books || []).find(function (x) { return x.id === m[1]; });
      var s = (WB.subjects || []).find(function (x) { return (x.part || x.sid) === m[2]; });
      if (b && s) return {subject: s.subject, book: b.name, round: b.one ? null : +m[3], max: s.full};
    }
    return null;
  }
  function collect() {
    var out = [], merged = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || k.indexOf("kakomon.") !== 0 || k.slice(-8) !== ".history") continue;
        var id = k.slice(8, -8), info = examInfo(id), arr = jget(k);
        if (!info || !Array.isArray(arr)) continue;
        arr.forEach(function (r) {
          var ts = r && Date.parse(r.at), sc = r && +r.total;
          if (!isFinite(ts) || !isFinite(sc)) return;
          out.push({src: "kakomon", at: r.at, ts: ts, subject: info.subject, book: info.book, round: info.round, score: sc, max: info.max});
        });
      }
    } catch (e) { /* 読めない分は、そのまま */ }
    ["hoshitobu-survey:mine", "hoshitobu-link:mine"].forEach(function (key) {
      var arr = jget(key);
      if (!Array.isArray(arr)) return;
      arr.forEach(function (r) {
        if (!r || r.kind !== "practice" || typeof r.score !== "number" || !isFinite(r.score) || !r.subject || !r.book) return;
        // 「解いた日」を入れて送った分は、送った日でなく、その日に置く（時刻は分からないので昼の12時）
        var sent = Date.parse(r.at), day = /^\d{4}-\d{2}-\d{2}$/.test(r.solved || "") ? Date.parse(r.solved + "T12:00:00") : NaN;
        var ts = isFinite(day) ? day : sent;
        if (!isFinite(ts)) return;
        out.push({src: "sent", at: isFinite(day) ? new Date(day).toISOString() : r.at, ts: ts, was: sent, subject: r.subject, book: r.book, round: r.round == null ? null : r.round, score: r.score, max: maxFor(r.book, r.subject)});
      });
    });
    // 二重に数えない：同じ「科目×問題集（試験）×回×日」は1件に。過去問演習の記録を先に残し、同じ側ならあとの時刻を残す
    var best = {};
    out.forEach(function (r) {
      var key = [r.subject, r.book, r.round == null ? "" : r.round, dayOf(r.ts)].join("|"), o = best[key];
      if (!o) { best[key] = r; return; }
      merged++;
      var rank = function (x) { return (x.src === "kakomon" ? 1e15 : 0) + (x.was || x.ts); };
      if (rank(r) > rank(o)) best[key] = r;
    });
    var list = Object.keys(best).map(function (k) { return best[k]; });
    list.forEach(function (r) {
      r.group = OLD2NEW[r.subject] || r.subject;
      r.dev = devOf(r.book, r.subject, r.score);
      r.adj = adjText(r.book, r.subject);
      r.label = r.book + (r.round != null && !/第\d+回/.test(r.book) ? " 第" + r.round + "回" : "");
    });
    list.sort(function (a, b) { return a.ts - b.ts; });
    return {recs: list, merged: merged};
  }
  function subjectsOf(recs) {
    var by = {};
    recs.forEach(function (r) { (by[r.group] = by[r.group] || []).push(r); });
    var names = Object.keys(by).sort(function (a, b) {
      var ia = ORDER.indexOf(a), ib = ORDER.indexOf(b); ia = ia < 0 ? 99 : ia; ib = ib < 0 ? 99 : ib;
      return ia - ib || (a < b ? -1 : 1);
    });
    return names.map(function (name) {
      var rs = by[name], newest = rs[rs.length - 1];
      var mx = 0; rs.forEach(function (r) { mx = Math.max(mx, r.max || 0); });
      var smax = maxFor("", name);   // その科目の満点（本試験の値）
      var variants = [{name: name}]; if (NEW2OLD[name]) variants.push({name: NEW2OLD[name]});
      var s = {name: name, max: smax || mx, merged: variants};
      var pred = predictFor(s, rs.map(function (r) { return {subject: r.subject, book: r.book, score: r.score, at: r.at}; }));
      return {name: name, label: newest.subject, recs: rs, max: s.max, pred: pred};
    });
  }

  // ---- 画面 ------------------------------------------------------------------------------
  var state = {data: null, subs: [], cur: null, xmode: "date"};

  function render() {
    state.data = collect();
    state.subs = subjectsOf(state.data.recs);
    var has = state.subs.length > 0;
    $("sjEmpty").hidden = has; $("sjMain").hidden = !has;
    if (!has) return;
    if (!state.cur) { var want = new URLSearchParams(location.search).get("s"); want = OLD2NEW[want] || want; if (state.subs.some(function (s) { return s.name === want; })) state.cur = want; }   // ほかのページから、科目を持って飛んでくる
    if (!state.cur || !state.subs.some(function (s) { return s.name === state.cur; })) {
      var top = state.subs.slice().sort(function (a, b) { return b.recs.length - a.recs.length; })[0];
      state.cur = top.name;
    }
    var sel = $("sjSubject"); sel.textContent = "";
    state.subs.forEach(function (s) { sel.appendChild(el("option", {value: s.name, text: s.label + "（" + s.recs.length + "回）"})); });
    sel.value = state.cur;
    drawAll();
    drawOverview();
    var m = state.data.merged;
    $("sjMerged").textContent = m ? "同じ日に同じ試験で記録した分は、1回にまとめています（" + m + "件）。" : "";
  }

  // サイトの中の値（site-ichi.js）。読みこむ前と、送った人が少ない回は null
  function uchi(r) { return window.HSSITE ? window.HSSITE(r.subject, r.book, r.round, r.score) : null; }
  function devTd(r, adj) {   // 全国の偏差値の下に、サイト内の偏差値
    var u = uchi(r);
    return el("td", {title: r.label}, [r.dev === null ? "—" : fmt1(r.dev) + (adj ? "（目安）" : ""), el("small", {"class": "sj-uchi", text: "サイト内 " + (u && u.dev !== null ? fmt1(u.dev) : "—")})]);
  }
  function junTd(r) {
    var z = window.HSSITE && window.HSSITE.zen(r.subject, r.book, r.round, r.score, r.max), u = uchi(r);
    return el("td", {title: r.label}, [z ? z.big : "—", z ? el("small", {text: z.sub}) : null, el("small", {"class": "sj-uchi", text: u ? window.HSSITE.jun(u) : "サイト内 —"})]);
  }
  function latestDev(s) { for (var i = s.recs.length - 1; i >= 0; i--) if (s.recs[i].dev !== null) return s.recs[i]; return null; }
  function cur() { return state.subs.find(function (s) { return s.name === state.cur; }); }

  function drawAll() {
    var s = cur(); if (!s) return;
    var last = s.recs[s.recs.length - 1];
    var kpi = $("sjKpi"); kpi.textContent = "";
    function k(t, v, sub) { kpi.appendChild(el("div", null, [el("dt", {text: t}), el("dd", {text: v}), sub ? el("small", {text: sub}) : null])); }
    k("最新の点数", last.score + "点", "満点 " + last.max + "点（" + Math.round(100 * last.score / last.max) + "%）");
    var ld = latestDev(s);
    k("全国偏差値", ld ? fmt1(ld.dev) : "—", ld ? (ld === last ? "" : ymd(ld.ts) + " の") + ld.label + (ld.adj ? "（目安）" : "") : "全国の値がある試験の記録なし");
    var jr = ld || last, zr = window.HSSITE && window.HSSITE.zen(jr.subject, jr.book, jr.round, jr.score, jr.max), ur = uchi(jr);
    if (ur && ur.dev !== null) kpi.lastChild.appendChild(el("small", {text: "サイト内偏差値 " + fmt1(ur.dev)}));
    k("全国順位", zr ? zr.big : "—", zr ? zr.sub : "全国の値がある試験の記録なし");
    if (ur) kpi.lastChild.appendChild(el("small", {text: window.HSSITE.jun(ur)}));
    var ys = s.pred ? s.pred.years.filter(function (v) { return v !== null; }) : [], lo = Math.min.apply(null, ys), hi = Math.max.apply(null, ys);
    k("予想得点", ys.length ? (lo === hi ? lo : lo + "〜" + hi) + "点" : "—", ys.length ? "2026・2025・2024年の難しさで計算。満点 " + s.max + "点" : "まだ出せません");
    k("記録した回数", s.recs.length + "回", ymd(s.recs[0].ts) + " から");
    $("sjToBs").href = "bunseki.html?s=" + encodeURIComponent(s.name) + "#bsSubj"; $("sjToBs").textContent = s.label + "の、大問ごとの得点率を見る";
    drawPred(s);
    if (window.NERAI_UI) window.NERAI_UI.draw(s);
    drawChart(s);
    drawTable(s);
  }

  function drawPred(s) {
    var box = $("sjPred"); box.textContent = "";
    var p = s.pred;
    if (!p) {
      box.appendChild(el("p", {"class": "note", text: "予想得点は、全国の平均点がある過去問（本試験）の記録が1回以上あると出ます。予想問題集・模試・追試験の点数だけでは出せません。"}));
      return;
    }
    box.appendChild(el("dl", {"class": "sj-3y"}, PRED_YEARS.map(function (y, i) {
      return el("div", null, [el("dt", {text: y + "年の本試験なら"}), el("dd", {text: p.years[i] === null ? "—" : p.years[i] + "点"}), p.years[i] === null ? el("small", {text: "この科目はありません"}) : null]);
    })));
    var g = window.NERAI_UI && window.NERAI_UI.goal(s);
    if (g) box.appendChild(el("p", {"class": "sj-goal"}, ["2026年の難しさでは、", g.name + "（" + g.point + "点）まで、あと" + g.rest + "点。", el("a", {href: "#nerai", text: "次に狙う設問を見る"})]));
    box.appendChild(el("p", {"class": "sj-small", text: "直近" + p.n + "回から出した予想偏差値 " + fmt1(p.dev) + " を、それぞれの年の全国平均・標準偏差で点に直しました（" + s.max + "点満点）。点がちがうのは、年で難しさがちがうためです。"}));
    box.appendChild(el("p", {"class": "sj-owner", text: OWNER_TEXT}));
    p.adj.forEach(function (t) { box.appendChild(el("p", {"class": "sj-small", text: t})); });
  }

  // 全科目の一覧
  function drawOverview() {
    if (window.KATA_UI) window.KATA_UI.draw(state.subs);
    var body = $("sjAll"); body.textContent = "";
    var anyPred = false, adj = [];
    state.subs.forEach(function (s) {
      var last = s.recs[s.recs.length - 1], ld = latestDev(s);
      var b = el("button", {type: "button", "class": "sj-pick", text: s.label});
      b.addEventListener("click", function () {
        state.cur = s.name; $("sjSubject").value = s.name; drawAll();
        $("sjSubject").scrollIntoView({block: "start", behavior: "smooth"});
      });
      if (s.pred) anyPred = true;
      var tr = el("tr", null, [
        el("th", {scope: "row"}, [b, el("small", {text: "最新 " + last.score + "点・" + (ld ? "偏差値 " + fmt1(ld.dev) + (ld.adj ? "（目安）" : "") + "・" : "") + s.recs.length + "回"})])].concat(PRED_YEARS.map(function (y, i) { var v = s.pred ? s.pred.years[i] : null; return el("td", {text: v === null ? "—" : v + "点"}); })));
      body.appendChild(tr);
      s.recs.forEach(function (r) { addText(adj, r.adj); });
    });
    var foot = $("sjAllSum"), tots = yearTotals(state.subs.filter(function (s) { return s.pred; }).map(function (s) { return {max: s.max, years: s.pred.years}; }));
    foot.textContent = "";
    if (anyPred) foot.appendChild(el("tr", null, [el("th", {scope: "row", text: "合計"})].concat(tots.map(function (t) {
      return el("td", null, [el("b", {text: t.n ? t.sum + "点" : "—"}), t.n ? el("small", {text: t.max + "点満点"}) : null]);
    }))));
    $("sjAllSumNote").hidden = !anyPred;
    $("sjAllOwner").hidden = !anyPred; $("sjAllOwner").textContent = OWNER_TEXT;
    var an = $("sjAllAdj"); an.textContent = "";
    adj.forEach(function (t) { an.appendChild(el("p", {"class": "sj-small", text: t})); });
  }

  // 記録の表（新しい順）
  function drawTable(s) {
    var body = $("sjRows"); body.textContent = "";
    var adj = [];
    s.recs.slice().reverse().forEach(function (r) {
      var name = r.label;
      if (r.subject !== r.group) name += "（" + r.subject + "）";
      body.appendChild(el("tr", null, [
        el("td", {text: dshort(r.ts), title: ymd(r.ts)}), el("td", {text: name}), el("td", {text: r.score + "/" + r.max}),
        el("td", {text: Math.round(100 * r.score / r.max) + "%"}),
        devTd(r, r.adj)]));
      addText(adj, r.adj);
    });
    var an = $("sjRowsAdj"); an.textContent = "";
    adj.forEach(function (t) { an.appendChild(el("p", {"class": "sj-small", text: t})); });
  }

  // ---- グラフ（SVG を自前で描く。上が点数（得点率）、下が全国偏差値。目盛りの違う2つなので、重ねずに縦に2つ並べる） ----
  function niceRange(vals, padv, step, minSpan, hard) {
    var lo = Math.min.apply(null, vals) - padv, hi = Math.max.apply(null, vals) + padv;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    if (hard) { lo = Math.max(hard[0], lo); hi = Math.min(hard[1], hi); }
    while (hi - lo < minSpan) { if (!hard || lo > hard[0]) lo -= step; if (hi - lo < minSpan && (!hard || hi < hard[1])) hi += step; if (hard && lo <= hard[0] && hi >= hard[1]) break; }
    return [lo, hi];
  }
  function drawChart(s) {
    var host = $("sjChart"); host.textContent = "";
    var recs = s.recs, n = recs.length;
    var W = Math.max(260, host.clientWidth || 600), L = 38, R = 14, TOP = 24, PH = 118, GAP = 46, BOT = 30;
    var H = TOP + PH + GAP + PH + BOT;
    var y1a = TOP, y2a = TOP + PH + GAP;
    // 横：日付どおり／回の順
    var t0 = recs[0].ts, t1 = recs[n - 1].ts, spanT = t1 - t0, DAY = 86400000;
    if (spanT < DAY) { t0 -= DAY * 0.5; t1 += DAY * 0.5; spanT = t1 - t0; }
    var inner = 12;
    function X(i) {
      if (state.xmode === "order") return n === 1 ? L + (W - L - R) / 2 : L + inner + (W - L - R - 2 * inner) * i / (n - 1);
      return L + inner + (W - L - R - 2 * inner) * (recs[i].ts - t0) / spanT;
    }
    var rates = recs.map(function (r) { return 100 * r.score / r.max; });
    var devs = recs.map(function (r) { return r.dev; });
    var dv = devs.filter(function (d) { return d !== null; });
    var gl = window.NERAI_UI ? window.NERAI_UI.goal(s) : null;   // 次の段階（7割など）の線
    var r1 = niceRange(gl ? rates.concat([gl.rate]) : rates, 5, 10, 30, [0, 100]);
    var r2 = dv.length ? niceRange(dv.concat([50]), 3, 5, 20) : [30, 70];
    function Y1(v) { return y1a + PH * (1 - (v - r1[0]) / (r1[1] - r1[0])); }
    function Y2(v) { return y2a + PH * (1 - (v - r2[0]) / (r2[1] - r2[0])); }

    var svg = NS("svg", {width: W, height: H, viewBox: "0 0 " + W + " " + H, "class": "sj-svg", tabindex: "0", role: "img",
      "aria-label": s.label + "の推移。" + n + "回。最新 " + recs[n - 1].score + "点" + (recs[n - 1].dev === null ? "" : "、偏差値 " + fmt1(recs[n - 1].dev)) + "。左右の矢印キーで1回ずつ読めます。詳しい数字は下の表にあります。"});
    // 目盛りと格子
    function ticks(lo, hi, want) { var span = hi - lo, st = span / want >= 20 ? 20 : span / want >= 10 ? 10 : 5, a = []; for (var v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) a.push(v); return a; }
    function panel(title, lo, hi, Y, ya, unit) {
      svg.appendChild(NS("text", {x: L, y: ya - 10, "class": "sj-pt"}, title));
      ticks(lo, hi, 4).forEach(function (v) {
        svg.appendChild(NS("line", {x1: L, x2: W - R, y1: Y(v), y2: Y(v), "class": "sj-grid"}));
        svg.appendChild(NS("text", {x: L - 6, y: Y(v) + 4, "text-anchor": "end", "class": "sj-tick"}, String(v) + (unit || "")));
      });
    }
    panel("点数（得点率 %）", r1[0], r1[1], Y1, y1a, "");
    if (gl) {
      svg.appendChild(NS("line", {x1: L, x2: W - R, y1: Y1(gl.rate), y2: Y1(gl.rate), "class": "sj-ref is-goal"}));
      svg.appendChild(NS("text", {x: W - R, y: Y1(gl.rate) - 4, "text-anchor": "end", "class": "sj-tick is-goal"}, "次の目標 " + gl.name));
    }
    panel("全国偏差値", r2[0], r2[1], Y2, y2a, "");
    svg.appendChild(NS("line", {x1: L, x2: W - R, y1: Y2(50), y2: Y2(50), "class": "sj-ref"}));
    svg.appendChild(NS("text", {x: W - R, y: Y2(50) - 4, "text-anchor": "end", "class": "sj-tick"}, "平均（50）"));
    // 横軸
    var xt = [];
    if (state.xmode === "order") {
      var stp = Math.max(1, Math.ceil(n / 5));
      for (var i = 0; i < n; i += stp) xt.push({x: X(i), t: md(recs[i].ts)});
    } else {
      var cnt = Math.min(5, Math.max(2, Math.floor((W - L - R) / 70))), long = spanT > 330 * DAY;
      for (var q = 0; q < cnt; q++) {
        var tt = t0 + spanT * q / (cnt - 1), dd = new Date(tt);
        xt.push({x: L + inner + (W - L - R - 2 * inner) * q / (cnt - 1), t: long ? dd.getFullYear() + "/" + (dd.getMonth() + 1) : md(tt)});
      }
    }
    xt.forEach(function (o, i) {
      svg.appendChild(NS("text", {x: o.x, y: y2a + PH + 20, "text-anchor": i === 0 && o.x < L + 16 ? "start" : (o.x > W - R - 20 ? "end" : "middle"), "class": "sj-tick"}, o.t));
    });
    // 線と点（値のある点だけをつなぐ）
    function series(cls, vals, Y) {
      var pts = [];
      vals.forEach(function (v, i) { if (v !== null) pts.push([X(i), Y(v)]); });
      if (pts.length > 1) svg.appendChild(NS("polyline", {points: pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" "), "class": "sj-line " + cls}));
      var dots = [];
      vals.forEach(function (v, i) { if (v !== null) { var c = NS("circle", {cx: X(i).toFixed(1), cy: Y(v).toFixed(1), r: 4.5, "class": "sj-dot " + cls, "data-i": i}); svg.appendChild(c); dots[i] = c; } });
      // 最新の値を直接書く
      for (var j = vals.length - 1; j >= 0; j--) if (vals[j] !== null) {
        var x = X(j), right = x > W * 0.55;
        svg.appendChild(NS("text", {x: right ? x - 8 : x + 8, y: Y(vals[j]) - 9, "text-anchor": right ? "end" : "start", "class": "sj-last"}, cls === "s1" ? recs[j].score + "点" : fmt1(vals[j])));
        break;
      }
      return dots;
    }
    var d1 = series("s1", rates, Y1), d2 = series("s2", devs, Y2);
    if (!dv.length) svg.appendChild(NS("text", {x: (L + W - R) / 2, y: y2a + PH / 2, "text-anchor": "middle", "class": "sj-tick"}, "この科目は、全国の値がある試験の記録がありません"));
    // 十字線と読み出し
    var cross = NS("line", {y1: y1a, y2: y2a + PH, "class": "sj-cross", visibility: "hidden"}); svg.appendChild(cross);
    var tip = el("div", {"class": "sj-tip", hidden: ""});
    var cur = -1;
    function show(i) {
      if (i < 0 || i >= n) return hide();
      cur = i;
      var r = recs[i], x = X(i);
      cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible");
      [d1, d2].forEach(function (ds) { ds.forEach(function (c, j) { if (c) c.classList.toggle("is-on", j === i); }); });
      tip.textContent = "";
      tip.appendChild(el("div", {"class": "sj-tip-d", text: ymd(r.ts) + "　" + r.label + (r.subject !== r.group ? "（" + r.subject + "）" : "")}));
      var a = el("div", {"class": "sj-tip-r"}, [el("i", {"class": "k1"}), el("b", {text: r.score + "点"}), el("span", {text: " / " + r.max + "点（" + Math.round(100 * r.score / r.max) + "%）"})]);
      var b = el("div", {"class": "sj-tip-r"}, [el("i", {"class": "k2"}), el("b", {text: r.dev === null ? "—" : fmt1(r.dev)}), el("span", {text: r.dev === null ? " 偏差値（全国の値がない試験）" : " 偏差値" + (r.adj ? "（目安）" : "")})]);
      tip.appendChild(a); tip.appendChild(b);
      tip.hidden = false;
      var tw = tip.offsetWidth, left = x + 14;
      if (left + tw > W - 4) left = x - 14 - tw;
      tip.style.left = Math.max(4, left) + "px"; tip.style.top = (TOP - 14) + "px";
    }
    function hide() {
      cur = -1; cross.setAttribute("visibility", "hidden"); tip.hidden = true;
      [d1, d2].forEach(function (ds) { ds.forEach(function (c) { if (c) c.classList.remove("is-on"); }); });
    }
    function nearest(clientX) {
      var rc = svg.getBoundingClientRect(), px = (clientX - rc.left) * (W / rc.width), bi = 0, bd = 1e9;
      for (var i = 0; i < n; i++) { var dd = Math.abs(X(i) - px); if (dd < bd) { bd = dd; bi = i; } }
      return bi;
    }
    svg.addEventListener("pointermove", function (e) { show(nearest(e.clientX)); });
    svg.addEventListener("pointerdown", function (e) { show(nearest(e.clientX)); });
    svg.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") hide(); });
    svg.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { show(cur < 0 ? n - 1 : Math.max(0, cur - 1)); e.preventDefault(); }
      else if (e.key === "ArrowRight") { show(cur < 0 ? n - 1 : Math.min(n - 1, cur + 1)); e.preventDefault(); }
      else if (e.key === "Escape") hide();
    });
    svg.addEventListener("blur", hide);
    host.appendChild(svg); host.appendChild(tip);
    host._show = show; host._hide = hide;
  }

  // ---- つなぐ ---------------------------------------------------------------------------
  // 分析のページ（bunseki.js）が、同じ計算を呼ぶための出口
  window.SEISEKI_LIB = {PRED_YEARS: PRED_YEARS, OWNER_TEXT: OWNER_TEXT, collect: collect, subjectsOf: subjectsOf, latestDev: latestDev, devTd: devTd, junTd: junTd, natOf: natOf, devOf: devOf,
    OLD2NEW: OLD2NEW, fmt1: fmt1, ymd: ymd, dshort: dshort, addText: addText};
  document.addEventListener("DOMContentLoaded", function () {
    if (!$("sjSubject")) return;   // 分析のページなど、推移のページでない所では動かさない
    $("sjSubject").addEventListener("change", function () { state.cur = this.value; drawAll(); });
    Array.prototype.forEach.call(document.querySelectorAll(".sj-seg button"), function (b) {
      b.addEventListener("click", function () {
        state.xmode = b.getAttribute("data-x");
        Array.prototype.forEach.call(document.querySelectorAll(".sj-seg button"), function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        if (cur()) drawChart(cur());
      });
    });
    var rz = 0;
    window.addEventListener("resize", function () { cancelAnimationFrame(rz); rz = requestAnimationFrame(function () { if (state.subs.length && cur()) drawChart(cur()); }); });
    window.addEventListener("storage", render);
    render();
    if (window.HSSITE) window.HSSITE.load().then(function () { if (state.subs.length) drawAll(); });   // サイト内の順位・偏差値は、届いてから足す
    if (/^#(nerai|yosou|zenkamoku|setsumei)$/.test(location.hash) && state.subs.length) $(location.hash.slice(1)).scrollIntoView({behavior: "instant"});   // 欄は render のあとに出るので、ここで送る
  });
})();
