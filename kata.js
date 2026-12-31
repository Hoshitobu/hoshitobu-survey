// 全科目の形（多角形）。2026-12-24 持ち主「すべての科目を入れて多角形を。偏差値と点数をどちらも。5〜9割の人の平均的な点を、多角形として囲んでおく」
// 比べる値は kata-data.js（window.KATA）。seiseki.js が KATA_UI.draw(科目の一覧) を呼ぶ。
(function () {
  "use strict";
  var K = window.KATA; if (!K) return;
  var MAP = {"地理総合・地理探究": "地理", "歴史総合・日本史探究": "日本史", "歴史総合・世界史探究": "世界史", "公共・政治経済": "政経"};
  var BASE = ["国語", "数学IA", "数学IIBC", "英語R", "英語L", "情報I"];
  var SAY = {"理系特化型": "数学と理科で点を取り、国語・英語・社会はこれから", "文系特化型": "国語・英語・社会で点を取り、数学と理科はこれから", "数学先行型": "数学が、ほかの科目より先に進んでいる",
    "英語先行型": "英語が、ほかの科目より先に進んでいる", "国語先行型": "国語が、ほかの科目より先に進んでいる", "理科・社会先行型": "理科と社会が、国語・英語・数学より先に進んでいる"};
  var st = {mode: "score", kata: "平均", side: null, nen: "普", subs: []};
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, kids) { var e = document.createElement(t); Object.keys(a || {}).forEach(function (k) { if (k === "text") e.textContent = a[k]; else e.setAttribute(k, a[k]); }); (kids || []).forEach(function (c) { if (c) e.appendChild(c); }); return e; }
  function sv(t, a, text) { var e = document.createElementNS("http://www.w3.org/2000/svg", t); Object.keys(a || {}).forEach(function (k) { e.setAttribute(k, a[k]); }); if (text != null) e.textContent = text; return e; }
  function f1(x) { return (Math.round(x * 10) / 10).toFixed(1); }
  function mean(a) { return a.reduce(function (x, y) { return x + y; }, 0) / a.length; }

  function axes(subs) {   // 記録のある科目＋共通の6科目。並びは K.subs の順
    var by = {};
    subs.forEach(function (s) {
      var n = MAP[s.name] || s.name, i = K.subs.indexOf(n); if (i < 0) return;
      var last = s.recs[s.recs.length - 1], v;
      var dev = s.pred ? s.pred.dev : 50 + 10 * (last.score / last.max * K.max[i] - K.nen["普"].mean[i]) / K.nen["普"].sd[i], y = K.nen[st.nen];
      v = {dev: dev, aim: !s.pred, score: Math.round(Math.max(0, Math.min(K.max[i], y.mean[i] + y.sd[i] * (dev - 50) / 10)))};   // 偏差値はそのまま、点だけを選んだ年の難しさに直す
      by[n] = v;
    });
    return K.subs.map(function (n, i) { return {name: n, i: i, v: by[n] || null}; }).filter(function (a) { return a.v || BASE.indexOf(a.name) >= 0; });
  }
  function sideOf(ax) {
    var h = function (r) { return ax.filter(function (a) { return a.v && r.test(a.name); }).length; };
    if (h(/^(物理|化学|生物|地学)$/)) return "理";
    return h(/基礎$/) || h(/^(地理|日本史|世界史|政経|公共・倫理)$/) > 1 ? "文" : "理";
  }
  function level(ax, side) {   // 記録のある科目の合計が、何割の人の平均と同じか（5割より下・9割より上は、端で止める）
    var A = ax.filter(function (a) { return a.v; }), P = K.P[st.nen][side]["平均"], me = 0;
    A.forEach(function (a) { me += a.v.score; });
    var sum = P.map(function (row) { return A.reduce(function (t, a) { return t + row[a.i][0]; }, 0); }), n = sum.length;
    if (me <= sum[0]) return {t: K.bands[0], edge: me < sum[0] ? -1 : 0, me: me, sum: sum};
    for (var j = 1; j < n; j++) if (me <= sum[j]) return {t: K.bands[j - 1] + 10 * (me - sum[j - 1]) / (sum[j] - sum[j - 1]), edge: 0, me: me, sum: sum};
    return {t: K.bands[n - 1], edge: 1, me: me, sum: sum};
  }
  function devAt(side, t, i) { var P = K.P[st.nen][side]["平均"], x = Math.min(3.9999, Math.max(0, (t - 50) / 10)), j = Math.floor(x); return P[j][i][1] * (1 - x + j) + P[j + 1][i][1] * (x - j); }
  function types(ax, side, lv) {   // 1つに決めつけず、当てはまる型を強い順に
    var g = K.groups[side], R = {}, all = {"国": ["国語"], "英": ["英語R", "英語L"], "数": ["数学IA", "数学IIBC"], "理": /^(物理|化学|生物|地学)/, "社": /^(地理|日本史|世界史|政経|公共・倫理)$/, "情": ["情報I"]};
    Object.keys(g).forEach(function (k) {
      var L = ax.filter(function (a) { return a.v && (all[k].test ? all[k].test(a.name) : all[k].indexOf(a.name) >= 0); });
      if (L.length) R[k] = mean(L.map(function (a) { return a.v.dev - devAt(side, lv.t, a.i); }));
    });
    if (["国", "英", "数"].some(function (k) { return R[k] == null; }) || (R["理"] == null && R["社"] == null)) return null;
    var D = [["数", "理"], ["国", "英", "社"]], T = [[D[0], D[1]], [D[1], D[0]], [["数"], ["国", "英", "理", "社", "情"]], [["英"], ["国", "数", "理", "社", "情"]], [["国"], ["英", "数", "理", "社", "情"]], [["理", "社"], ["国", "英", "数"]]];
    var m = function (ks) { return mean(ks.filter(function (k) { return R[k] != null; }).map(function (k) { return R[k]; })); };
    return T.map(function (p, i) { return {name: K.kata[i + 1], z: (m(p[0]) - m(p[1])) / K.csd[side][i]}; }).filter(function (x) { return x.z >= .7; }).sort(function (a, b) { return b.z - a.z; });
  }

  var MQ = window.matchMedia("(max-width: 760px)");
  function near(lv) {   // 出す線：いまの自分をはさむ2本と、9割の1本（12/24 持ち主「全部入れなくていい」）
    var e = K.bands.length - 1, j = lv.edge < 0 ? 0 : lv.edge > 0 ? e : Math.min(e - 1, Math.floor((lv.t - K.bands[0]) / 10));
    return lv.edge ? (j === e ? [e] : [j, e]) : j + 1 === e ? [j, e] : [j, j + 1, e];
  }
  function radar(ax, side, show) {   // 目盛り：点数は1割ごと、偏差値は5ごと。灰の線が目盛り、橙の線がくらべる人
    var sm = MQ.matches, n = ax.length, dev = st.mode === "dev", lo = dev ? 30 : 0, hi = dev ? 80 : 100, step = dev ? 5 : 10, P = K.P[st.nen][side][st.kata];
    var W = 640, R = sm ? 196 : 216, lh = sm ? 25 : 19, H = 2 * R + (sm ? 202 : 124), cx = W / 2, cy = H / 2 + (sm ? 10 : 6);
    var rr = function (x) { return R * Math.max(.015, Math.min(1, (x - lo) / (hi - lo))); };
    var val = function (a, q) { return dev ? q[1] : 100 * q[0] / K.max[a.i]; };
    var pt = function (k, r) { var t = -Math.PI / 2 + 2 * Math.PI * k / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; };
    var path = function (L) { return L.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(""); };
    var svg = sv("svg", {viewBox: "0 0 " + W + " " + H, "class": "kt-svg", role: "img", "aria-label": "全科目の形。" + ax.map(function (a) { return a.name + (a.v ? a.v.score + "点、偏差値" + f1(a.v.dev) : "は記録なし"); }).join("。")});
    for (var g = lo + step; g <= hi; g += step) svg.appendChild(sv("path", {d: path(ax.map(function (a, k) { return pt(k, rr(g)); })) + "Z", "class": "kt-ring" + ((g - lo) % (2 * step) ? "" : " is-main")}));
    ax.forEach(function (a, k) { var p = pt(k, R); svg.appendChild(sv("line", {x1: cx, y1: cy, x2: p[0], y2: p[1], "class": "kt-axis"})); });
    show.forEach(function (b) { var row = P[b]; svg.appendChild(sv("path", {d: path(ax.map(function (a, k) { return pt(k, rr(val(a, row[a.i]))); })) + "Z", "class": "kt-band" + (b === K.bands.length - 1 && show.length > 2 ? " is-far" : "")})); });
    var me = ax.map(function (a, k) { return a.v ? pt(k, rr(val(a, [a.v.score, a.v.dev]))) : null; }), on = me.map(function (p, k) { return p ? k : -1; }).filter(function (k) { return k >= 0; });
    if (on.length > 2) svg.appendChild(sv("path", {d: path(on.map(function (k) { return me[k]; })) + "Z", "class": "kt-fill"}));
    if (on.length > 1) on.forEach(function (k, q) { var z = on[(q + 1) % on.length]; svg.appendChild(sv("path", {d: path([me[k], me[z]]), "class": "kt-me" + ((k + 1) % n === z ? "" : " is-gap")})); });
    for (g = lo + (dev ? 10 : step); g <= hi; g += dev ? 10 : step) svg.appendChild(sv("text", {x: cx - 6, y: cy - rr(g) + (sm ? 6 : 4), "text-anchor": "end", "class": "kt-tk"}, g));
    show.forEach(function (b) { var row = P[b], p = pt(1, rr(val(ax[1], row[ax[1].i]))); svg.appendChild(sv("text", {x: p[0] + 5, y: p[1] + (sm ? 16 : 13), "class": "kt-bl"}, K.bands[b] / 10 + "割")); });
    on.forEach(function (k) { svg.appendChild(sv("circle", {cx: me[k][0], cy: me[k][1], r: 5, "class": "kt-dot" + (ax[k].v.aim ? " is-aim" : "")})); });
    ax.forEach(function (a, k) {   // スマホでは、点数と偏差値を2行に分ける
      var p = pt(k, R + (k ? 13 : sm ? 24 : 20)), c = (p[0] - cx) / R, s = (p[1] - cy) / R, an = Math.abs(c) < .15 ? "middle" : c > 0 ? "start" : "end";
      var v = !a.v ? ["記録なし"] : sm ? [a.v.score + "点", "偏差値" + f1(a.v.dev) + (a.v.aim ? "*" : "")] : [a.v.score + "点・" + f1(a.v.dev) + (a.v.aim ? "*" : "")], L = [a.name].concat(v), h = L.length - 1;
      var y = p[1] + 5 - h * lh / 2 + s * h * lh / 2, x = sm && an !== "middle" ? (c > 0 ? Math.min(p[0], W - 104) : Math.max(p[0], 104)) : p[0];
      L.forEach(function (w, q) { svg.appendChild(sv("text", {x: x, y: y + q * lh, "text-anchor": an, "class": q ? "kt-v" + (a.v ? "" : " is-no") : "kt-n"}, w)); });
    });
    return svg;
  }

  function table(ax, side) {
    var P = K.P[st.nen][side][st.kata], dev = st.mode === "dev", f = function (q) { return dev ? f1(q[1]) : String(Math.round(q[0])); };
    var body = el("tbody");
    ax.forEach(function (a) {
      var me = a.v ? (dev ? a.v.dev : a.v.score) : null;
      body.appendChild(el("tr", null, [el("th", {scope: "row", text: a.name}), el("td", {"class": "kt-you", text: a.v ? f([a.v.score, a.v.dev]) : "—"})].concat(P.map(function (row) {
        var q = row[a.i]; return el("td", {text: f(q), "class": me !== null && me >= (dev ? q[1] : q[0]) ? "is-over" : ""});
      }))));
    });
    return el("table", {"class": "kt-tbl"}, [el("thead", null, [el("tr", null, [el("th", {text: "科目"}), el("th", {text: "いま"})].concat(K.bands.map(function (b) { return el("th", {text: b / 10 + "割"}); })))]), body]);
  }

  function seg(items, cur, f, label) {
    var d = el("div", {"class": "sj-seg", role: "group", "aria-label": label});
    items.forEach(function (it) { var b = el("button", {type: "button", "aria-pressed": String(it[0] === cur), text: it[1]}); b.addEventListener("click", function () { f(it[0]); paint(); }); d.appendChild(b); });
    return d;
  }
  function paint() {
    var box = $("ktBox"); if (!box) return;
    var ax = axes(st.subs), have = ax.filter(function (a) { return a.v; }); box.textContent = "";
    if (!have.length) return;
    var side = st.side || sideOf(ax), lv = level(ax, side), ty = types(ax, side, lv);
    var pick = el("div", {"class": "kt-pick", role: "group", "aria-label": "くらべる型"});
    K.kata.forEach(function (k) { var b = el("button", {type: "button", "aria-pressed": String(k === st.kata), text: k === "平均" ? "オールラウンド型（平均）" : k}); b.addEventListener("click", function () { st.kata = k; paint(); }); pick.appendChild(b); });
    box.appendChild(el("div", {"class": "kt-ctl"}, [seg([["score", "点数"], ["dev", "偏差値"]], st.mode, function (v) { st.mode = v; }, "目盛り"), seg([["理", "理系の人と"], ["文", "文系の人と"]], side, function (v) { st.side = v; }, "くらべる相手")]));
    box.appendChild(el("div", {"class": "kt-ctl"}, [seg(["普", "易", "難"].map(function (k) { return [k, K.nen[k].name]; }), st.nen, function (v) { st.nen = v; }, "どの年の難しさで見るか")]));
    box.appendChild(pick);
    if (SAY[st.kata]) box.appendChild(el("p", {"class": "sj-small", text: "「" + SAY[st.kata] + "」という人の形です。合計の点は、どの型でも同じです。"}));
    var show = near(lv); box.appendChild(radar(ax, side, show));
    box.appendChild(el("p", {"class": "sj-leg kt-leg"}, [el("span", null, [el("i", {"class": "kt-k1"}), document.createTextNode("いまの自分（点数・偏差値）")]), el("span", null, [el("i", {"class": "kt-k2"}), document.createTextNode("合計が" + show.map(function (b) { return K.bands[b] / 10 + "割"; }).join("・") + "の人の平均")])]));
    if (st.mode === "score") box.appendChild(el("p", {"class": "sj-small", text: "点数は、" + K.nen[st.nen].note + "の本試験の難しさなら取れる点です。灰色の線は、1割ごとの目盛りです。国語（200点満点）と理科基礎（50点満点）も、100点満点に直した位置に置いています。"}));
    else box.appendChild(el("p", {"class": "sj-small", text: "灰色の線は、偏差値5ごとの目盛りです。"}));
    if (have.some(function (a) { return a.v.aim; })) box.appendChild(el("p", {"class": "sj-small", text: "* と白い丸は、予想得点がまだ出せない科目です。最新の点数を、2024年の本試験の点とみなした目安です。"}));

    if (have.length > 2) {
      box.appendChild(el("h3", {text: "いまの形"}));
      box.appendChild(el("p", {"class": "kt-now", text: "記録のある" + have.length + "科目の合計は、" + (lv.edge > 0 ? "9割の人の平均より上" : lv.edge < 0 ? "5割の人の平均より下" : (Math.round(lv.t) / 10).toFixed(1) + "割の人の平均と同じくらい") + "です。"}));
      if (!ty) box.appendChild(el("p", {"class": "sj-small", text: "国語・英語・数学と、理科か社会の記録がそろうと、近い型が出ます。"}));
      else if (!ty.length) box.appendChild(el("p", {"class": "kt-now", text: "近い型は、オールラウンド型です。同じ合計の人とくらべて、大きな偏りはありません。"}));
      else {
        box.appendChild(el("p", {"class": "kt-now", text: "近い型（2つ以上に当てはまることもあります）"}));
        box.appendChild(el("ul", {"class": "kt-ty"}, ty.slice(0, 3).map(function (x) { return el("li", null, [el("b", {text: x.name}), el("span", {text: (x.z >= 1.5 ? "とても近い。" : x.z >= 1 ? "近い。" : "やや近い。") + SAY[x.name] + "。"})]); })));
      }
      var nx = lv.sum.findIndex(function (s) { return s > lv.me; });
      if (nx >= 0) {
        var gap = have.map(function (a) { return {n: a.name, d: K.P[st.nen][side][st.kata][nx][a.i][0] - a.v.score}; }).filter(function (g) { return g.d > 0; }).sort(function (a, b) { return b.d - a.d; }).slice(0, 4);
        box.appendChild(el("h3", {text: "次の" + K.bands[nx] / 10 + "割の、" + (st.kata === "平均" ? "オールラウンド型" : st.kata) + "まで"}));
        if (gap.length) box.appendChild(el("ul", {"class": "kt-gap"}, gap.map(function (g) { return el("li", null, [el("span", {text: g.n}), el("b", {text: "あと" + g.d + "点"})]); })));
        box.appendChild(el("p", {"class": "sj-small", text: "上の型を選びかえると、同じ合計でも、どの科目で取るかが変わります。自分に合う伸ばし方を選んでください。"}));
      }
    }
    box.appendChild(el("details", {"class": "kt-more"}, [el("summary", {text: "5〜9割の人の、科目ごとの" + (st.mode === "dev" ? "偏差値" : "点数")}), table(ax, side), el("p", {"class": "sj-small", text: "色のついたマスは、いまの自分がもう届いている所です。"})]));
  }
  if (MQ.addEventListener) MQ.addEventListener("change", paint);
  window.KATA_UI = {draw: function (subs) { st.subs = subs; paint(); }};
})();
