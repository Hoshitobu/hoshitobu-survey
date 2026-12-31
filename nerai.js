// 次に狙う設問（2026-12-24 利用者の要望：「高い得点を取る人と低い得点を取る人の違いから、どこを狙えばいいのかを、成績の推移や予想得点のところにも反映して」）
// 読むだけ。得点の段階ごとの正答率は nerai-data.js（window.NERAI）、自分の○×は、この機種の過去問演習の記録（kakomon.<試験id>.history のいちばん新しい1つ）。
// seiseki.js の drawAll が、科目を選ぶたびに NERAI_UI.draw(s) を呼ぶ。
(function () {
  "use strict";
  var ST = [{a: 0, b: 1, lo: 50, hi: 60, t: "5割→6割", from: "5割の人", to: "6割の人"}, {a: 1, b: 2, lo: 60, hi: 70, t: "6割→7割", from: "6割の人", to: "7割の人"},
    {a: 2, b: 4, lo: 70, hi: 80, t: "7割→8割", from: "7割の人", to: "8割の人"}, {a: 4, b: 6, lo: 80, hi: 90, t: "8割→9割", from: "8割の人", to: "9割の人"}];
  var NTOP = 8, FEW = 50;   // 一覧に出す数／「記録が少ない」と書く線
  var pick = {};            // 科目ごとに、選んだ段階（選ばなければ、いまの得点率から決める）
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function examOf(id) { return (window.KAKOMON_EXAMS || []).filter(function (e) { return e.id === id; })[0]; }
  function marksOf(id) {
    try {
      var h = JSON.parse(localStorage.getItem("kakomon." + id + ".history") || "null");
      if (!Array.isArray(h) || !h.length) return {};
      return h.slice().sort(function (a, b) { return Date.parse(a.at || 0) - Date.parse(b.at || 0); }).pop().marks || {};
    } catch (e) { return {}; }
  }
  // いまの得点率：予想得点があればそれ、なければ、いちばん新しい記録
  function now(s) {
    if (s.pred) return {rate: 100 * s.pred.score / s.max, score: s.pred.score, max: s.max, pred: true};
    var r = s.recs[s.recs.length - 1];
    return {rate: 100 * r.score / r.max, score: r.score, max: r.max, pred: false, label: r.label};
  }
  function stageOf(rate) { return rate < 60 ? 0 : rate < 70 ? 1 : rate < 80 ? 2 : 3; }
  function goal(s) {   // 次の段階（グラフの目標の線と、予想得点の1行が使う）。9割より上は無し
    if (!window.NERAI || !window.NERAI[s.name]) return null;
    var n = now(s); if (n.rate >= 90) return null;
    var hi = n.rate < 50 ? 50 : ST[stageOf(n.rate)].hi;
    return {rate: hi, name: hi / 10 + "割", rest: Math.ceil(n.max * hi / 100 - n.score), point: Math.round(n.max * hi / 100), now: n};
  }
  function load(s) {
    var D = window.NERAI && window.NERAI[s.name]; if (!D) return null;
    var ex = D.ex.map(function (id) { return {E: examOf(id), m: marksOf(id)}; }), any = false;
    var items = D.it.map(function (z) {
      var x = ex[z[0]]; if (!x.E) return null;
      var it = x.E.items[z[1]], mk = x.m[z[1]] || ""; if (mk) any = true;
      return {E: x.E, q: it[0], lab: String(it[1]), w: it[2], no: z[2], t: z[3], f: D.f[z[4]], p: z[5], u: z[6], mk: mk};
    }).filter(Boolean);
    return {n: D.n, items: items, any: any};
  }
  function row(o, S, last) {
    var no = o.E.year + " 第" + o.q + "問" + (o.no ? " " + o.no : "");
    var lab = /^\d/.test(o.lab) ? "（解答番号 " + o.lab + "）" : "（" + o.lab + "）";
    var li = el("li", {"class": "nr-row"}, [
      el("div", {"class": "nr-t"}, [o.mk ? el("span", {"class": "nr-mk " + (o.mk === "o" ? "is-o" : "is-x"), text: o.mk === "o" ? "○" : "×", "aria-label": o.mk === "o" ? "自分は○" : "自分は×"}) : null, el("b", {text: o.t})]),
      el("div", {"class": "nr-p"}, [S.from + " ", el("span", {text: o.p[S.a] + "%"}), " → " + S.to + " ", el("b", {text: o.p[S.b] + "%"})]),
      el("div", {"class": "nr-s"}, [no + lab + "　" + (/^第\d/.test(o.f) || o.t.indexOf(o.f + "：") === 0 ? "" : o.f + "　") + "配点" + o.w + "点"])]);
    var k = li.lastChild;
    k.appendChild(document.createTextNode("　")); k.appendChild(el("a", {href: "kakomon.html?exam=" + encodeURIComponent(o.E.id), text: "解く"}));
    if (o.u) { k.appendChild(document.createTextNode("　")); k.appendChild(el("a", {href: "kyotsu/" + o.E.year + "/" + o.u + ".html", text: "解説"})); }
    return li;
  }
  function list(box, arr, S) { var ul = el("ul", {"class": "nr-list"}); arr.forEach(function (o) { ul.appendChild(row(o, S)); }); box.appendChild(ul); }
  function p(box, cls, text) { box.appendChild(el("p", {"class": cls, text: text})); }

  function draw(s) {
    var box = $("nrBox"); if (!box) return;
    box.textContent = "";
    var D = load(s);
    if (!D) {
      p(box, "note", "この科目は、得点の段階に分けられるだけの記録が、まだありません。");
      box.appendChild(el("p", {"class": "note"}, ["全国の正答率と比べて落としやすい設問は、", el("a", {href: "bunseki.html", text: "分析"}), "で見られます。"]));
      return;
    }
    var n = now(s), si = pick[s.name] == null ? stageOf(n.rate) : pick[s.name], S = ST[si], g = goal(s);
    p(box, "nr-now", (n.pred ? "2026年の本試験なら、予想得点は" : "いちばん新しい記録は") + n.score + "点（" + Math.round(n.rate) + "%）です。" +
      (g ? g.name + "（" + g.point + "点）まで、あと" + g.rest + "点です。" : "9割より上は記録が少ないため、8割→9割の一覧を出しています。"));
    var seg = el("div", {"class": "sj-seg nr-seg", role: "group", "aria-label": "得点の段階"});
    ST.forEach(function (x, i) {
      var b = el("button", {type: "button", "aria-pressed": String(i === si), text: x.t});
      b.addEventListener("click", function () { pick[s.name] = i; draw(s); var t = $("nrBox").querySelectorAll(".nr-seg button")[i]; if (t) t.focus(); });
      seg.appendChild(b);
    });
    box.appendChild(seg);

    // 後回しにする線：その段階の上の人（7割までは8割の人）でも、半分は取れていない設問
    var li = S.b < 4 ? 4 : S.b, liName = S.b < 4 ? "8割の人" : S.to;
    var late = D.items.filter(function (o) { return o.p[li] < 50; });
    var gain = function (o) { return o.w * (o.p[S.b] - o.p[S.a]); };

    // 1 自分が落とした設問
    var shown = [];
    box.appendChild(el("h3", {text: "あなたが×だった設問で、先に取り返すもの"}));
    if (!D.any) p(box, "note", "本試験（" + (D.items.length ? D.items[D.items.length - 1].E.year : "") + "〜2026年）を過去問演習で解き、設問ごとに○×を付けると、ここに出ます。");
    else {
      var miss = D.items.filter(function (o) { return o.mk === "x" && o.p[S.b] >= 60; }).sort(function (a, b) { return b.p[S.b] - a.p[S.b] || b.w - a.w; });
      if (!miss.length) p(box, "note", S.to + "の6割以上が取れている設問に、×はありません。");
      else {
        p(box, "sj-small", S.to + "の6割以上が取れている設問です。取れている人が多い順に並べています。");
        shown = miss.slice(0, NTOP);
        list(box, shown, S);
        if (miss.length > NTOP) p(box, "sj-small", "ほかに" + (miss.length - NTOP) + "問あります。");
      }
    }

    // 2 段階の間で差がつく設問
    box.appendChild(el("h3", {text: S.from + "と" + S.to + "で、差がつく設問"}));
    var c = D.items.filter(function (o) { return o.mk !== "o" && shown.indexOf(o) < 0 && gain(o) > 0 && o.p[S.b] >= 50; }).sort(function (a, b) { return gain(b) - gain(a); }).slice(0, NTOP);
    p(box, "sj-small", "正答率の差に配点を掛けて、大きい順に並べています。" + (D.any ? "自分が○だった設問と、上に出した設問は除いています。" : ""));
    list(box, c, S);

    // 3 分野ごと（今の課程の2025年以降で数える）
    var F = {}, sum = 0;
    D.items.forEach(function (o) { if (o.E.year < 2025) return; var v = Math.max(0, gain(o)); F[o.f] = (F[o.f] || 0) + v; sum += v; });
    var ks = Object.keys(F).sort(function (a, b) { return F[b] - F[a]; }), top = F[ks[0]], full = s.max / 10;
    box.appendChild(el("h3", {text: "その" + full + "点を、どこで取っているか"}));
    var ul = el("ul", {"class": "nr-f"});
    ks.forEach(function (k) {
      ul.appendChild(el("li", null, [el("span", {text: k}), el("div", {"class": "nr-bar"}, [el("i", {style: "width:" + (100 * F[k] / top).toFixed(1) + "%"})]), el("b", {text: (full * F[k] / sum).toFixed(1) + "点"})]));
    });
    box.appendChild(ul);
    p(box, "sj-small", S.from + "と" + S.to + "の" + full + "点の差を、2025年と2026年の本試験で、" + (/^第\d/.test(ks[0]) ? "大問" : "分野") + "ごとに分けた値です。");

    // 4 後回し
    if (late.length) {
      late.sort(function (a, b) { return a.p[li] - b.p[li]; });
      var d = el("details", {"class": "nr-late"}, [el("summary", {text: "後に回してよい設問（" + late.length + "問）"})]);
      p(d, "sj-small", liName + "でも、半分は取れていない設問です。上の設問を先に取り、時間が残ったら解きます。");
      var L = {a: S.a, b: li, from: S.from, to: liName};
      list(d, late.slice(0, 12), L);
      if (late.length > 12) p(d, "sj-small", "取れている人が少ない順に、12問を出しています。");
      box.appendChild(d);
    }
    if (D.n < FEW) p(box, "sj-small", "この科目は、もとの記録が" + D.n + "回分と少なめです。順番は目安です。");
  }
  window.NERAI_UI = {draw: draw, goal: goal};
})();
