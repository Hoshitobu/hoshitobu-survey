// 分析のページ（2026-12-21 利用者の要望：「記録して全体の点数感を見られるページを大きく」「そこでは点数を足せないように」）
// 読むだけ。この機種の localStorage を読み、何も書かない。点数を入れる欄・送るボタンは置かない。
// 全体の計算（記録の集め方・偏差値・予想得点）は seiseki.js の SEISEKI_LIB を呼ぶ（成績の推移のページと同じ値になる）。
// 小問・単元の考え方は shindan.html と同じ：過去問演習の各試験のいちばん新しい記録を、センター公表の大問平均 qs[3]・設問の正答率 items[3] と比べる。
(function () {
  "use strict";
  var L = window.SEISEKI_LIB;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function jget(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function signed(x, d) { var v = Math.round(x * Math.pow(10, d)) / Math.pow(10, d); return (v > 0 ? "＋" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(d); }
  function clsOf(x) { return x > 0.05 ? "bs-pos" : x < -0.05 ? "bs-neg" : ""; }
  var EX = window.KAKOMON_EXAMS || [];
  var state = {subs: [], cur: null};

  // ---- 過去問演習の記録（試験ごとに、いちばん新しい1つ） ----------------------------------
  function latestOf(id) {
    var h = jget("kakomon." + id + ".history");
    if (!Array.isArray(h) || !h.length) return null;
    return h.slice().sort(function (a, b) { return Date.parse(a.at || 0) - Date.parse(b.at || 0); }).pop();
  }
  function groupOf(E) { return L.OLD2NEW[E.subject] || E.subject; }
  function examsOf(group) {
    var out = [];
    EX.forEach(function (E) {
      if (groupOf(E) !== group) return;
      var r = latestOf(E.id);
      if (r) out.push({E: E, r: r});
    });
    out.sort(function (a, b) { return b.E.year - a.E.year || (a.E.kind < b.E.kind ? -1 : 1); });
    return out;
  }
  function fieldName(E, q) {
    var ch = E.chapters && E.chapters[q];
    if (ch && ch.length) return ch.map(function (c) { return c[2]; }).filter(Boolean).join("／");
    var qs = (E.qs || []).filter(function (x) { return x[0] === q; })[0];
    return qs && qs[1] ? qs[1] : "";
  }
  function examName(E) { return E.year + " " + (E.kind || ""); }
  function reasons(w) { return Array.isArray(w) ? w.filter(Boolean) : (w ? [w] : []); }

  // ---- 1 全体 -----------------------------------------------------------------------------
  function natDiff(s) {   // 全国の平均点がある、いちばん新しい記録の「点数 − 平均点」
    for (var i = s.recs.length - 1; i >= 0; i--) {
      var r = s.recs[i], n = L.natOf(r.book, r.subject);
      if (n) return {diff: r.score - n.mean, rec: r};
    }
    return null;
  }
  function drawAll() {
    var body = $("bsAllRows"); body.textContent = "";
    var adj = [], anyPred = false, sum = 0, sumMax = 0, nPred = 0;
    state.subs.forEach(function (s) {
      var last = s.recs[s.recs.length - 1], best = s.recs.reduce(function (a, r) { return r.score > a.score ? r : a; }, s.recs[0]);
      var ld = L.latestDev(s), nd = natDiff(s);
      var b = el("button", {type: "button", "class": "bs-pick", text: s.label});
      b.addEventListener("click", function () { state.cur = s.name; $("bsSel").value = s.name; drawSubject(); $("bsSubj").scrollIntoView({block: "start", behavior: "smooth"}); });
      if (s.pred) { anyPred = true; sum += s.pred.score; sumMax += s.max; nPred++; }
      body.appendChild(el("tr", null, [
        el("td", null, [b]),
        el("td", {text: last.score + "点"}),
        el("td", {text: best.score + "点"}),
        el("td", {text: ld ? L.fmt1(ld.dev) + (ld.adj ? "（目安）" : "") : "—"}),
        nd ? el("td", {"class": clsOf(nd.diff), text: signed(nd.diff, 1) + "点", title: nd.rec.label}) : el("td", {text: "—"}),
        el("td", {text: s.pred ? s.pred.score + "点" : "—"}),
        el("td", {text: s.recs.length + "回"})]));
      s.recs.forEach(function (r) { L.addText(adj, r.adj); });
    });
    var foot = $("bsAllSum"); foot.hidden = nPred < 2;
    if (nPred >= 2) foot.textContent = "予想の合計：" + sum + "点（" + nPred + "科目）";
    $("bsOwner").hidden = !anyPred; $("bsOwner").textContent = L.OWNER_TEXT;
    var an = $("bsAllAdj"); an.textContent = "";
    if (nPred >= 2) an.appendChild(el("p", {"class": "bs-small", text: "予想の合計は、予想が出ている " + nPred + " 科目の足し算です（その科目の満点は合わせて " + sumMax + " 点）。受けていない科目は入っていません。"}));
    adj.forEach(function (t) { an.appendChild(el("p", {"class": "bs-small", text: t})); });
  }

  // ---- 点数の一覧（読むだけの表。横＝年度・回、縦＝科目） ----------------------------------
  var MAIN_BOOK = /^(20\d\d)(本試|追試|第1日程|第2日程)$/;
  var KIND_ORDER = {"本試": 0, "第1日程": 0, "追試": 1, "第2日程": 1};
  function colKey(r) { return r.book + "|" + (r.round == null ? "" : r.round); }
  function cellOf(list) {   // 同じ科目・同じ回の記録（古い順）→ 1マス
    // 演習の点をあとの日に「点数を入れる」から送ると2件になるので、同じ点の送った控えは回数に数えない
    var seen = {}, own = [];
    list.forEach(function (r) {
      if (r.src === "kakomon") seen[r.subject + "|" + r.score] = true;
      else if (seen[r.subject + "|" + r.score]) return;
      own.push(r);
    });
    var r = own[own.length - 1], n = L.natOf(r.book, r.subject), diff = n ? r.score - n.mean : null;
    var td = el("td", null, [el("b", null, [String(r.score), el("i", {text: "点"})]),
      el("span", {text: "偏差値 " + (r.dev === null ? "—" : L.fmt1(r.dev))})]);
    if (r.dev !== null && r.adj) td.appendChild(el("small", {text: "（目安）"}));
    var cl = diff === null ? "" : clsOf(diff) === "bs-pos" ? "bs-plus" : clsOf(diff) === "bs-neg" ? "bs-minus" : "";
    td.appendChild(el("span", {"class": cl, text: "平均差 " + (diff === null ? "—" : signed(diff, 1))}));
    if (r.subject !== r.group) td.appendChild(el("small", {text: r.subject}));
    if (own.length > 1) td.appendChild(el("small", {text: own.length + "回目"}));
    return td;
  }
  function gridTable(cols, label) {
    var head = el("tr", null, [el("th", {"class": "bs-rh", scope: "col", text: "科目"})].concat(cols.map(function (c) {
      return el("th", {scope: "col"}, c.head.map(function (t) { return el("span", {text: t}); }));
    })));
    var body = el("tbody");
    state.subs.forEach(function (s) {   // 科目の順は「1 全体」と同じ
      if (!cols.some(function (c) { return c.by[s.name]; })) return;
      body.appendChild(el("tr", null, [el("th", {"class": "bs-rh", scope: "row", text: s.name})].concat(cols.map(function (c) {
        return c.by[s.name] ? cellOf(c.by[s.name]) : el("td", {"class": "bs-none", text: "—"});
      }))));
    });
    return el("div", {"class": "bs-gwrap", tabindex: "0", role: "region", "aria-label": label}, [el("table", {"class": "bs-grid"}, [el("thead", null, [head]), body])]);
  }
  function drawScores(recs) {
    var main = {}, other = {};
    recs.forEach(function (r) {   // recs は古い順
      var m = MAIN_BOOK.exec(r.book), isMain = !!m && +m[1] >= 2021;
      var set = isMain ? main : other, k = isMain ? r.book : colKey(r);
      var c = set[k] || (set[k] = {by: {}, book: r.book, round: r.round, year: isMain ? +m[1] : 0, kind: isMain ? m[2] : "",
        head: isMain ? [m[1], m[2]] : [r.label]});
      (c.by[r.group] = c.by[r.group] || []).push(r);
    });
    var list = function (o) { return Object.keys(o).map(function (k) { return o[k]; }); };
    var mc = list(main).sort(function (a, b) { return b.year - a.year || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]; });
    var oc = list(other).sort(function (a, b) { return a.book < b.book ? -1 : a.book > b.book ? 1 : (a.round || 0) - (b.round || 0); });
    var box = $("bsGridMain"); box.textContent = "";
    box.appendChild(mc.length ? gridTable(mc, "過去問の点数の一覧（横に動かせます）")
      : el("p", {"class": "note", text: "2021年から後の本試験・追試験の記録は、まだありません。"}));
    var ex = $("bsGridEx"), eb = $("bsGridExBody"); eb.textContent = "";
    ex.hidden = !oc.length;
    if (oc.length) eb.appendChild(gridTable(oc, "予想問題集・パックなどの点数の一覧（横に動かせます）"));
    var an = $("bsGridAdj"), adj = []; an.textContent = "";
    mc.concat(oc).forEach(function (c) { Object.keys(c.by).forEach(function (k) { var a = c.by[k]; L.addText(adj, a[a.length - 1].adj); }); });
    adj.forEach(function (t) { an.appendChild(el("p", {"class": "bs-small", text: t})); });
  }

  // ---- 2 科目別 ---------------------------------------------------------------------------
  function cur() { return state.subs.filter(function (s) { return s.name === state.cur; })[0]; }
  function bar(rate, nat) {
    var b = el("div", {"class": "bs-bar"}, [el("i", {style: "width:" + Math.max(0, Math.min(100, rate)).toFixed(1) + "%"})]);
    if (nat != null) b.appendChild(el("b", {style: "left:calc(" + Math.max(0, Math.min(100, nat)).toFixed(1) + "% - 1px)"}));
    return b;
  }
  function drawSubject() {
    var s = cur(); if (!s) return;
    var last = s.recs[s.recs.length - 1], best = s.recs.reduce(function (a, r) { return r.score > a.score ? r : a; }, s.recs[0]);
    var kpi = $("bsKpi"); kpi.textContent = "";
    function k(t, v, sub) { kpi.appendChild(el("div", null, [el("dt", {text: t}), el("dd", {text: v}), sub ? el("small", {text: sub}) : null])); }
    k("最新の点数", last.score + "点", "満点 " + last.max + "点（" + Math.round(100 * last.score / last.max) + "%）");
    k("最高の点数", best.score + "点", best.label);
    k("予想得点", s.pred ? s.pred.score + "点" : "—", s.pred ? "満点 " + s.max + "点" : "まだ出せません");
    // 年度・回ごとの点（新しい順）
    var ul = $("bsTrend"); ul.textContent = "";
    s.recs.slice().reverse().forEach(function (r) {
      var n = L.natOf(r.book, r.subject), rate = 100 * r.score / r.max;
      var sub = [];
      if (r.dev !== null) sub.push("偏差値 " + L.fmt1(r.dev) + (r.adj ? "（目安）" : ""));
      if (n) sub.push("平均 " + signed(r.score - n.mean, 1));
      ul.appendChild(el("li", {"class": "bs-row"}, [
        el("span", {"class": "bs-nm"}, [r.label + (r.subject !== r.group ? "（" + r.subject + "）" : ""), el("small", {"class": "bs-small", text: L.dshort(r.ts), style: "display:block;margin:0"})]),
        bar(rate, n ? 100 * n.mean / r.max : null),
        el("span", {"class": "bs-val"}, [r.score + "点（" + Math.round(rate) + "%）", el("small", {"class": "bs-small", text: sub.join("・"), style: "display:block;margin:0;white-space:normal"})])]));
    });
    drawQ(s);
    drawItems(s);
  }

  function drawQ(s) {
    var box = $("bsQ"); box.textContent = "";
    var list = examsOf(s.name).filter(function (x) { return (x.r.per || []).some(function (p) { return p.max; }); });
    if (!list.length) {
      box.appendChild(el("p", {"class": "note", text: "大問ごとの点数がある記録は、まだありません。過去問演習で○×を付けると出ます。"}));
      return;
    }
    list.forEach(function (x, idx) {
      var E = x.E, d = el("details", {"class": "bs-ex"});
      if (idx === 0) d.setAttribute("open", "");
      d.appendChild(el("summary", {text: examName(E) + "　" + (typeof x.r.total === "number" ? x.r.total + "点" : "")}));
      var ul = el("ul", {"class": "bs-rows", style: "margin-top:8px"});
      (x.r.per || []).forEach(function (p) {
        if (!p.max) return;
        var qs = (E.qs || []).filter(function (a) { return a[0] === p.q; })[0];
        var you = 100 * p.got / p.max, natR = qs && qs[3] != null && qs[2] ? 100 * qs[3] / qs[2] : null;
        var part = !(p.done >= p.all);
        var nm = "第" + p.q + "問" + (qs && qs[1] ? " " + qs[1] : "");
        var val = [Math.round(you) + "%"];
        if (natR != null) val.push("全国 " + Math.round(natR) + "%");
        var sub = part ? "○×が途中の大問" : (natR != null ? "差 " + signed(you - natR, 0) + "ポイント" : "");
        ul.appendChild(el("li", {"class": "bs-row"}, [
          el("span", {"class": "bs-nm", text: nm}), bar(you, natR),
          el("span", {"class": "bs-val"}, [val.join("／"), sub ? el("small", {"class": "bs-small " + (part || natR == null ? "" : clsOf(you - natR)), text: sub, style: "display:block;margin:0"}) : null])]));
      });
      d.appendChild(ul);
      box.appendChild(d);
    });
    box.appendChild(el("p", {"class": "bs-leg", text: "棒は自分の得点率、黒い線は全国の大問平均です。全国の大問平均は2023年以降の本試験にあります。"}));
  }

  // ---- 3 小問・単元別 ---------------------------------------------------------------------
  function drawItems(s) {
    var list = examsOf(s.name);
    $("bsItemsHead").textContent = "「" + s.label + "」の記録から、落としやすい所を出します。";
    var fields = {}, misses = [], why = {}, lucks = [], memos = [];
    list.forEach(function (x) {
      var E = x.E, r = x.r, marks = r.marks || {}, nat = (E.qs || []).some(function (q) { return q[3] != null; });
      if (nat) (r.per || []).forEach(function (p) {
        var qs = (E.qs || []).filter(function (a) { return a[0] === p.q; })[0];
        if (!qs || qs[3] == null || !qs[2] || !p.max || !p.done || p.done < p.all) return;
        var nm = fieldName(E, p.q) || ("第" + p.q + "問"), key = nm;
        var f = fields[key] || (fields[key] = {name: nm, max: 0, got: 0, nat: 0, n: 0, latest: null});
        f.max += p.max; f.got += p.got; f.nat += qs[3] / qs[2] * p.max; f.n++;
        if (!f.latest || E.year > f.latest.year) f.latest = {year: E.year, id: E.id};
      });
      Object.keys(marks).forEach(function (i) {
        var it = E.items && E.items[+i]; if (!it) return;
        var rs = reasons(r.why && r.why[i]);
        if (marks[i] === "x") {
          if (it[3] != null && it[3] >= 70) misses.push({E: E, it: it, rate: it[3], rs: rs});
          rs.forEach(function (w) { why[w] = (why[w] || 0) + 1; });
        }
        if (marks[i] === "o" && r.luck && r.luck[i]) lucks.push({E: E, it: it, rate: it[3]});
        var m = r.memo && r.memo[i];
        if (m && String(m).trim()) memos.push({E: E, it: it, mark: marks[i], memo: String(m), rs: rs});
      });
    });
    // 単元
    var fb = $("bsField"); fb.textContent = "";
    var fl = Object.keys(fields).map(function (k) { var f = fields[k]; f.gap = (f.nat - f.got) / f.max * 100; f.you = 100 * f.got / f.max; f.natR = 100 * f.nat / f.max; return f; })
      .sort(function (a, b) { return b.gap - a.gap; });
    if (!fl.length) fb.appendChild(el("p", {"class": "note", text: "まだ出せません。2023年以降の本試験で、大問ごとに○×を付けた記録が要ります。"}));
    else {
      var ul = el("ul", {"class": "bs-rows"});
      fl.forEach(function (f) {
        ul.appendChild(el("li", {"class": "bs-row"}, [
          el("span", {"class": "bs-nm"}, [f.name, el("small", {"class": "bs-small", text: f.n + "回分", style: "display:block;margin:0"})]),
          bar(f.you, f.natR),
          el("span", {"class": "bs-val"}, [Math.round(f.you) + "%／全国 " + Math.round(f.natR) + "%",
            el("small", {"class": "bs-small " + clsOf(-f.gap), text: "全国より " + Math.abs(f.gap).toFixed(0) + "ポイント" + (f.gap > 0.5 ? "低い" : f.gap < -0.5 ? "高い" : "（同じくらい）"), style: "display:block;margin:0"})])]));
      });
      fb.appendChild(ul);
      fb.appendChild(el("p", {"class": "bs-leg", text: "全国との差が大きい順です。同じ単元を何年分か解くほど、確かな結果になります。"}));
    }
    // 取れているのに落とした
    var mb = $("bsMiss"); mb.textContent = "";
    misses.sort(function (a, b) { return b.rate - a.rate; });
    if (!misses.length) mb.appendChild(el("p", {"class": "note", text: "全国の正答率が70％以上で×だった設問は、ありません。"}));
    else {
      misses.slice(0, 15).forEach(function (m) { mb.appendChild(itemRow(m.E, m.it, "全国 " + Math.round(m.rate) + "％", m.rs.length ? "理由：" + m.rs.join("・") : "")); });
      if (misses.length > 15) mb.appendChild(el("p", {"class": "note", text: "ほかに " + (misses.length - 15) + " 問あります。"}));
      mb.appendChild(el("p", {"class": "bs-leg", text: "全国の正答率が70％以上なのに×だった設問です。ここがいちばん取り返しやすい所です。"}));
    }
    // 理由
    var wb = $("bsWhy"); wb.textContent = "";
    var wk = Object.keys(why).sort(function (a, b) { return why[b] - why[a]; });
    if (!wk.length) wb.appendChild(el("p", {"class": "note", text: "まだありません。過去問演習で×を付けるとき、理由を選ぶと数えます。"}));
    else {
      var g = el("div", {"class": "bs-why"});
      wk.forEach(function (k) { g.appendChild(el("span", {text: k})); g.appendChild(el("b", {text: why[k] + "問"})); });
      wb.appendChild(g);
    }
    // まぐれ
    var lb = $("bsLuck"); lb.textContent = "";
    if (!lucks.length) lb.appendChild(el("p", {"class": "note", text: "まぐれの印を付けた設問は、ありません。"}));
    else {
      lucks.slice(0, 15).forEach(function (m) { lb.appendChild(itemRow(m.E, m.it, m.rate != null ? "全国 " + Math.round(m.rate) + "％" : "", "")); });
      if (lucks.length > 15) lb.appendChild(el("p", {"class": "note", text: "ほかに " + (lucks.length - 15) + " 問あります。"}));
      lb.appendChild(el("p", {"class": "bs-leg", text: "当たった○でも、理由があいまいな所です。解き直すと確かになります。"}));
    }
    // メモ（記録にあるときだけ）
    // 過去問ごとのメモ（kakomon.<試験id>.memo。解く画面と過去問演習の「メモ」で書いたもの。記録がまだの過去問も出す）
    var pm = $("bsPm"), np = 0; pm.textContent = "";
    EX.filter(function (E) { return groupOf(E) === s.name; }).sort(function (a, b) { return b.year - a.year || (a.kind < b.kind ? -1 : 1); }).forEach(function (E) {
      var m = jget("kakomon." + E.id + ".memo"); if (!m) return;
      var q = m.q && typeof m.q === "object" ? m.q : {}, ls = [];
      if (typeof m.all === "string" && m.all.trim()) ls.push(["", m.all]);
      (E.qs || []).forEach(function (x) { if (typeof q[x[0]] === "string" && q[x[0]].trim()) ls.push(["第" + x[0] + "問", q[x[0]]]); });
      if (!ls.length) return; np++;
      pm.appendChild(el("div", {"class": "bs-item"}, [el("div", {"class": "bs-top"}, [el("span", {text: examName(E)}), el("a", {href: "kakomon.html?exam=" + encodeURIComponent(E.id) + "#kk-memocard", text: "開く"})])].concat(ls.map(function (l) {
        return el("p", {"class": "bs-memo", text: (l[0] ? l[0] + "　" : "") + l[1]}); }))));
    });
    $("bsPmH").hidden = pm.hidden = !np;
    $("bsMemoH").hidden = $("bsMemo").hidden = !memos.length;
    var mm = $("bsMemo"); mm.textContent = "";
    memos.slice(0, 20).forEach(function (m) {
      var row = itemRow(m.E, m.it, m.mark === "x" ? "×" : "○", m.rs.length ? "理由：" + m.rs.join("・") : "");
      row.appendChild(el("p", {"class": "bs-memo", text: m.memo}));
      mm.appendChild(row);
    });
    if (memos.length > 20) mm.appendChild(el("p", {"class": "note", text: "ほかに " + (memos.length - 20) + " 件あります。"}));
  }
  function itemRow(E, it, right, small) {
    var v = E.videos && E.videos[it[0]];
    var s2 = [small, (fieldName(E, it[0]) || "")].filter(Boolean).join("　");
    var kids = [el("div", {"class": "bs-top"}, [el("span", {text: examName(E) + "　第" + it[0] + "問 " + (/^\d+$/.test(String(it[1])) ? "問" : "") + it[1]}), right ? el("em", {text: right}) : null])];
    var links = el("small", null, [s2 ? s2 + "　" : "", el("a", {href: "kakomon.html?exam=" + encodeURIComponent(E.id), text: "解き直す"})]);
    if (v) { links.appendChild(document.createTextNode("　")); links.appendChild(el("a", {href: v, text: "▶ 解説"})); }
    kids.push(links);
    return el("div", {"class": "bs-item"}, kids);
  }

  // ---- 全体を描く ---------------------------------------------------------------------------
  function render() {
    if (!L) return;
    var data = L.collect();
    state.subs = L.subjectsOf(data.recs);
    var has = state.subs.length > 0;
    $("bsEmpty").hidden = has; $("bsMain").hidden = !has;
    if (!has) return;
    if (!state.cur || !state.subs.some(function (s) { return s.name === state.cur; }))
      state.cur = state.subs.slice().sort(function (a, b) { return b.recs.length - a.recs.length; })[0].name;
    var sel = $("bsSel"); sel.textContent = "";
    state.subs.forEach(function (s) { sel.appendChild(el("option", {value: s.name, text: s.label + "（" + s.recs.length + "回）"})); });
    sel.value = state.cur;
    drawAll();
    drawScores(data.recs);
    drawSubject();
  }
  document.addEventListener("DOMContentLoaded", function () {
    $("bsSel").addEventListener("change", function () { state.cur = this.value; drawSubject(); });
    window.addEventListener("storage", render);
    render();
  });
})();
