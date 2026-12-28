/* results.html の計算方法の、動かせる図。描く部品と100回分の結果は keisan.js（window.KZ）。計算の正本は 予想平均点/v2/yosou_v2.py */
(function () {
  "use strict";
  var K = window.KZ, LOO = K.LOO, zu = K.zu, E = K.E, H = K.H, r1 = K.r1, $ = function (i) { return document.getElementById(i); };
  var BN = [["1人",25,269],["2人",40,125],["3人",45,60],["4〜5人",54,94],["6〜9人",65,98],["10〜19人",74,64],["20〜49人",84,53],["50人以上",91,18]];   // 人数ごとの、送られた点数で決まった割合（%）と回の数
  function S(x) { return 1 / (1 + Math.exp(-x)); }
  function say(id, parts) { var p = $(id); p.textContent = ""; parts.forEach(function (x) { p.append(typeof x === "string" ? x : H("b", "", x[0])); }); }
  function still() { return window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches; }

  // 散らばりの図の土台
  function plane(id, h, label, lo, hi) {
    var g = zu(id, h, label), L = 36, R = g.W - 10, T = 10, B = h - 42;
    g.X = function (v) { return L + (v - lo) / (hi - lo) * (R - L); }; g.Y = function (v) { return B - (v - lo) / (hi - lo) * (B - T); };
    [30, 40, 50, 60, 70, 80, 90].filter(function (v) { return v >= lo && v <= hi; }).forEach(function (v) { g.add("line", {x1: L, x2: R, y1: g.Y(v), y2: g.Y(v), class: "k-gr"}); g.add("line", {x1: g.X(v), x2: g.X(v), y1: T, y2: B, class: "k-gr"}); g.add("text", {x: L - 6, y: g.Y(v) + 4, "text-anchor": "end", class: "k-s"}, v); g.add("text", {x: g.X(v), y: B + 17, "text-anchor": "middle", class: "k-s"}, v); });
    g.add("line", {x1: g.X(lo), y1: g.Y(lo), x2: g.X(hi), y2: g.Y(hi), class: "k-dg"}); g.add("text", {x: (L + R) / 2, y: B + 36, "text-anchor": "middle"}, "公表された全国平均（100点満点）");
    return g;
  }

  // 図1：計算する前とあとで、100回分の点が動く
  var after = 0, now = 0, dots = [], hg = null, raf = 0;
  function put(t) { now = t; dots.forEach(function (o, i) { var r = LOO[i], k = Math.max(0, Math.min(1, t * 1.5 - i / LOO.length * .5)), e = k * k * (3 - 2 * k); o.setAttribute("cy", hg.Y(r[5] + (r[4] - r[5]) * e)); }); }
  function hero() {
    var w = $("mzHero").clientWidth; hg = plane("mzHero", Math.min(480, Math.max(320, w * .72)), "本試験100回分の点。計算する前は、ほとんどがななめの線より上。計算したあとは、線の近くに集まる", 25, 100);
    dots = LOO.map(function (r) { var o = hg.add("circle", {cx: hg.X(r[3]), r: 5, class: "k-kpt k-dot"}); o.append(E("title", {}, r[0] + " " + r[1] + "　公表 " + r1(r[3]) + "点／計算する前 " + r1(r[5]) + "点／計算したあと " + r1(r[4]) + "点")); return o; });
    put(after); heroT();
  }
  function heroT() { say("mdHeroT", after ? ["外れは平均 ", ["2.6点"]] : ["外れは平均 ", ["15.8点"], "（送られた点数の平均を、そのまま使ったとき）"]); }
  function go(v) {
    after = v; document.querySelectorAll(".md-seg button").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.h === v)); }); heroT(); cancelAnimationFrame(raf);
    if (still()) { put(v); return; } var a = now, t0 = performance.now(), D = 1100 * Math.abs(v - a) || 1;
    (function f(t) { var k = Math.min(1, Math.max(0, (t - t0) / D)); put(a + (v - a) * k); if (k < 1) raf = requestAnimationFrame(f); })(t0);
  }

  // 01：全国平均を動かして、3人の外れの合計を小さくする
  var P3 = [["Cさん", 22, 78], ["Aさん", 16, 71], ["Bさん", 8, 61]];
  function m1() {
    var v = +$("p1").value, g = zu("mz1", 178, "3人の、予想した点と実際の点"), L = 58, R = g.W - 14, X = function (x) { return L + (x - 45) / 50 * (R - L); }, sum = 0; $("p1o").textContent = v + "点";
    [50, 60, 70, 80, 90].forEach(function (x) { g.add("line", {x1: X(x), x2: X(x), y1: 6, y2: 136, class: "k-gr"}); g.add("text", {x: X(x), y: 154, "text-anchor": "middle", class: "k-s"}, x); });
    P3.forEach(function (p, i) {
      var y = 26 + i * 42, q = v + p[1]; sum += Math.abs(q - p[2]); g.add("text", {x: 0, y: y + 5, class: "k-b"}, p[0]);
      g.add("line", {x1: X(p[2]), x2: X(q), y1: y, y2: y, class: "k-key"}); g.add("circle", {cx: X(p[2]), cy: y, r: 6, class: "k-pt"}); g.add("circle", {cx: X(q), cy: y, r: 6.5, class: "k-kpt k-open"});
      var out = X(Math.max(q, p[2])) + 76 > g.W; g.add("text", {x: out ? X(Math.min(q, p[2])) - 12 : X(Math.max(q, p[2])) + 12, y: y + 5, class: "k-s", "text-anchor": out ? "end" : "start"}, q === p[2] ? "ぴったり" : Math.abs(q - p[2]) + "点の外れ");
    });
    g.add("circle", {cx: L + 6, cy: 170, r: 5, class: "k-pt"}); g.add("text", {x: L + 16, y: 174, class: "k-s"}, "実際の点"); g.add("circle", {cx: L + 92, cy: 170, r: 5, class: "k-kpt k-open"}); g.add("text", {x: L + 103, y: 174, class: "k-s"}, "全国平均から予想した点");
    say("p1t", v === 55 ? ["外れの合計は ", [sum + "点"], "。ここが最小です。この予想問題集の全国平均は、55点くらいと分かりました。"] : ["外れの合計は ", [sum + "点"], v > 55 ? "。予想した点が高すぎます。" : "。予想した点が低すぎます。"]);
  }

  // 01：S字の曲線。難しさを変えたときの下がり方
  var Q3 = [["90点の人", .9], ["70点の人", .7], ["50点の人", .5], ["20点の人", .2]];
  function m2() {
    var v = +$("p2").value / 10, g = zu("mz2", 268, "S字の曲線の上で、得点率の違う4人の点が動く"), L = 42, R = g.W - 12, T = 12, B = 226, X = function (x) { return L + (x + 4) / 8 * (R - L); }, Y = function (p) { return B - p * (B - T); }; $("p2o").textContent = v ? (v > 0 ? "＋" : "−") + Math.abs(v).toFixed(1) : "0";
    [0, .25, .5, .75, 1].forEach(function (p) { g.add("line", {x1: L, x2: R, y1: Y(p), y2: Y(p), class: "k-gr"}); g.add("text", {x: L - 6, y: Y(p) + 4, "text-anchor": "end", class: "k-s"}, p * 100 + "%"); });
    var d = ""; for (var x = -4; x <= 4.001; x += .1) d += (d ? "L" : "M") + X(x).toFixed(1) + " " + Y(S(x)).toFixed(1); g.add("path", {d: d, class: "k-cv"}); g.add("text", {x: (L + R) / 2, y: B + 24, "text-anchor": "middle"}, "人の力 − 回の難しさ");
    var out = [];
    Q3.forEach(function (q) { var a = Math.log(q[1] / (1 - q[1])), b = a - v, p = S(b); if (v) g.add("path", {d: "M" + X(a) + " " + Y(q[1]) + "H" + X(b) + "V" + Y(p), class: "k-key"}); g.add("circle", {cx: X(a), cy: Y(q[1]), r: 5, class: "k-pt"}); g.add("circle", {cx: X(b), cy: Y(p), r: 5.5, class: "k-kpt k-open"}); var df = Math.round(Math.round(p * 100) - q[1] * 100), s = H("span"); s.append(q[0] + " → ", H("b", "", Math.round(p * 100) + "点"), "（" + (df ? (df > 0 ? "＋" : "−") + Math.abs(df) : "±0") + "）"); out.push(s); });
    $("p2t").replaceChildren.apply($("p2t"), out);
  }

  // 02：解いた時期
  function F(d) { return 7 * (1 - Math.exp(-d / 40)); }
  function m3() {
    var v = +$("p3").value, g = zu("mz3", 214, "基準の日より前に解いた点が、何点低く出るとみなすかの曲線"), L = 46, R = g.W - 16, T = 14, B = 172, X = function (d) { return R - d / 200 * (R - L); }, Y = function (p) { return T + p / 8 * (B - T); }; $("p3o").textContent = v ? v + "日前" : "当日";
    [0, 2, 4, 6, 8].forEach(function (p) { g.add("line", {x1: L, x2: R, y1: Y(p), y2: Y(p), class: "k-gr"}); g.add("text", {x: L - 6, y: Y(p) + 4, "text-anchor": "end", class: "k-s"}, p ? "−" + p + "点" : "0"); });
    var s = ""; for (var d = 0; d <= 200; d += 2) s += (s ? "L" : "M") + X(d).toFixed(1) + " " + Y(F(d)).toFixed(1); g.add("path", {d: s, class: "k-cv"}); g.add("line", {x1: X(v), x2: X(v), y1: Y(0), y2: Y(F(v)), class: "k-key"}); g.add("circle", {cx: X(v), cy: Y(F(v)), r: 6, class: "k-kpt"});
    [200, 150, 100, 50, 0].forEach(function (d) { g.add("text", {x: X(d), y: B + 20, "text-anchor": d === 200 ? "start" : d ? "middle" : "end", class: "k-s"}, d ? d + "日前" : "基準の日"); });
    say("p3t", v ? [v + "日前に70点なら、基準の日の ", [r1(70 + F(v)) + "点"], " と同じ力とみなします（＋" + r1(F(v)) + "点）。"] : ["基準の日に解いた点は、直しません。"]);
  }

  // 02：人数と、何で決まったか
  function m4() {
    var g = zu("mz4", 40 + BN.length * 32, "解いた人数ごとの、送られた点数で決まった割合。" + BN.map(function (b) { return b[0] + " " + b[1] + "%"; }).join("、")), L = 76, R = g.W - 4;
    g.add("rect", {x: L, y: 4, width: 11, height: 11, class: "k-bar"}); g.add("text", {x: L + 17, y: 14, class: "k-s"}, "送られた点数"); g.add("rect", {x: L + 108, y: 4, width: 11, height: 11, class: "k-bar2"}); g.add("text", {x: L + 125, y: 14, class: "k-s"}, "ほかの回の難しさ");
    BN.forEach(function (b, i) { var y = 28 + i * 32, w = (R - L) * b[1] / 100; g.add("text", {x: 0, y: y + 16}, b[0]); g.add("rect", {x: L, y: y, width: w - 1, height: 22, class: "k-bar"}); g.add("rect", {x: L + w + 1, y: y, width: Math.max(0, R - L - w - 1), height: 22, class: "k-bar2"}); var o = g.add("text", {x: L + w + 8 > R - 40 ? L + w - 8 : L + w + 8, y: y + 16, class: "k-b" + (L + w + 8 > R - 40 ? " k-on" : ""), "text-anchor": L + w + 8 > R - 40 ? "end" : "start"}, b[1] + "%"); o.append(E("title", {}, b[2] + "回の平均")); });
  }

  // 03：全国の受験生に解いてもらう（数学IA、広がり 0.95）
  var SD = .95, IA = LOO.filter(function (r) { return r[0] === "数学IA"; });
  function phi(z) { var t = 1 / (1 + .3275911 * Math.abs(z) / Math.SQRT2), e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-z * z / 2); return z < 0 ? (1 - e) / 2 : (1 + e) / 2; }
  function heikinten(d) { var a = 0, w = 0; for (var z = -6; z <= 6; z += .05) { var q = Math.exp(-z * z / 2); a += q * S(SD * z - d); w += q; } return 100 * a / w; }
  function m5() {
    var d = +$("p4").value / 100, g = zu("mz5", 330, "上は全国の受験生の力の山。下は得点の分布と平均点"), L = 8, R = g.W - 8, m = heikinten(d), X = function (z) { return L + (z + 3.6) / 7.2 * (R - L); }; $("p4o").textContent = (d < 0 ? "−" : d > 0 ? "＋" : "") + Math.abs(d).toFixed(2);
    g.add("text", {x: L, y: 14, class: "k-b"}, "全国の受験生の力"); var s = "M" + X(-3.6) + " 116"; for (var z = -3.6; z <= 3.601; z += .1) s += "L" + X(z).toFixed(1) + " " + (116 - 88 * Math.exp(-z * z / 2)).toFixed(1); g.add("path", {d: s, class: "k-cv"}); g.add("line", {x1: L, x2: R, y1: 116, y2: 116, class: "k-ax"});
    g.add("text", {x: (L + R) / 2, y: 140, "text-anchor": "middle", class: "k-s"}, "↓ 難しさを引いて、S字の曲線に通す"); g.add("text", {x: L, y: 168, class: "k-b"}, "得点の分布");
    var U = function (p) { return p <= 0 ? -99 : p >= 1 ? 99 : (Math.log(p / (1 - p)) + d) / SD; }, bins = [], bw = (R - L) / 10; for (var i = 0; i < 10; i++) bins.push(phi(U((i + 1) / 10)) - phi(U(i / 10)));
    bins.forEach(function (b, i) { var h = Math.min(116, b * 330); g.add("rect", {x: L + i * bw + 2, y: 296 - h, width: bw - 4, height: h, class: "k-bar2 k-his"}); g.add("text", {x: L + i * bw, y: 313, "text-anchor": i ? "middle" : "start", class: "k-s"}, i === 9 && bw < 40 ? "" : i * 10); }); g.add("text", {x: R, y: 313, "text-anchor": "end", class: "k-s"}, "100点"); g.add("line", {x1: L, x2: R, y1: 296, y2: 296, class: "k-ax"});
    var mx = L + m / 100 * (R - L); g.add("line", {x1: mx, x2: mx, y1: 176, y2: 296, class: "k-key"}); g.add("text", {x: mx + (m > 70 ? -8 : 8), y: 186, class: "k-b", "text-anchor": m > 70 ? "end" : "start"}, "平均 " + r1(m) + "点");
    var n = IA.slice().sort(function (a, b) { return Math.abs(a[3] - m) - Math.abs(b[3] - m); })[0];
    say("p4t", ["本番換算の平均点は ", [r1(m) + "点"], Math.abs(n[3] - m) <= 1.2 ? "。" + n[1] + "（" + r1(n[3]) + "点）と同じくらいの難しさです。" : m < 38 ? "。いちばん平均の低い2022本試（38.0点）より難しい回です。" : m > 57.7 ? "。いちばん平均の高い2021第1日程（57.7点）より、点が出やすい回です。" : "。"]);
  }

  // 04：科目を選ぶ
  function m6() {
    var v = $("p5").value, w = $("mz6").clientWidth, g = plane("mz6", Math.min(440, Math.max(300, w * .75)), "予想を縦、公表された全国平均を横にとった100回分の点", 30, 85), on = LOO.filter(function (r) { return !v || r[0] === v; });
    LOO.slice().sort(function (a, b) { return (a[0] === v) - (b[0] === v); }).forEach(function (r) { var hit = !v || r[0] === v, o = g.add("circle", {cx: g.X(r[3]), cy: g.Y(r[4]), r: hit && v ? 6.5 : 4.5, class: hit ? "k-kpt k-dot" : "k-dim"}); o.append(E("title", {}, r[0] + " " + r[1] + "　公表 " + r1(r[3]) + "点 → 予想 " + r1(r[4]) + "点（" + r[2] + "人）")); });
    var av = on.reduce(function (a, r) { return a + Math.abs(r[4] - r[3]); }, 0) / on.length; say("p5t", [(v || "全科目") + " " + on.length + "回　外れは平均 ", [r1(av) + "点"]]);
    var box = $("p5tbl"); box.textContent = ""; if (!v) return; var t = H("table", "k-tbl"), h = H("tr"); [["回", ""], ["公表", "num"], ["予想", "num"], ["外れ", "num"], ["解いた人", "num"]].forEach(function (x) { h.append(H("th", x[1], x[0])); }); t.append(h);
    on.forEach(function (r) { var e = r[4] - r[3], tr = H("tr"); [[r[1], ""], [r1(r[3]), "num"], [r1(r[4]), "num"], [(e < -.05 ? "−" : e > .05 ? "＋" : "") + r1(Math.abs(e)), "num"], [r[2] + "人", "num"]].forEach(function (x) { tr.append(H("td", x[1], x[0])); }); t.append(tr); }); box.append(t);
  }

  // 図5：100ます
  function m7() {
    var g = zu("mz7", 224, "100回のうち、±の幅に入ったのは68回、±の2倍の幅に入ったのは22回、それより外れたのは10回"), c = 20;
    for (var i = 0; i < 100; i++) g.add("rect", {x: (i % 10) * c + 1, y: Math.floor(i / 10) * c + 1, width: c - 4, height: c - 4, rx: 3, class: i < 68 ? "k-w0" : i < 90 ? "k-w1" : "k-w2"});
    [["k-w0", "68回", "±の中"], ["k-w1", "22回", "±の2倍の中"], ["k-w2", "10回", "それより外"]].forEach(function (q, i) { var y = 34 + i * 58; g.add("rect", {x: 222, y: y - 13, width: 16, height: 16, rx: 3, class: q[0]}); var t = g.add("text", {x: 246, y: y + 1, class: "k-b"}, q[1]); t.style.fontSize = "18px"; g.add("text", {x: 246, y: y + 19, class: "k-s"}, q[2]); });
  }

  // 図6：部品を外す
  var EX = [["全部の部品をつけた計算", 2.64, 1], ["解いた時期の補正を外す", 2.67], ["見たことのある過去問の2点を外す", 2.68], ["学力帯を使わない", 2.7], ["大きく外れた点も、同じ重みで使う", 2.64], ["同じ種類の回へ寄せるのをやめる", 2.94], ["どこへも寄せない", 2.56], ["ここまでの補正を、全部外す", 2.61, 1], ["送られた点数の平均を、そのまま使う", 15.84, 1]];
  function m8() {
    var W = $("mz8").clientWidth, st = W < 520, rh = st ? 46 : 32, g = zu("mz8", EX.length * rh + 6, EX.map(function (x) { return x[0] + " " + r1(x[1]) + "点"; }).join("、")), L = st ? 0 : 262, R = g.W - 52;
    EX.forEach(function (x, i) { var y = i * rh, w = Math.max(2, x[1] / 16 * (R - L)); g.add("text", {x: 0, y: y + (st ? 14 : 19), class: x[2] ? "k-b" : ""}, x[0]); g.add("rect", {x: L, y: y + (st ? 20 : 5), width: w, height: st ? 16 : 20, class: i === 8 ? "k-pt" : "k-bar"}); g.add("text", {x: L + w + 8, y: y + (st ? 33 : 20), class: "k-b"}, r1(x[1]) + "点"); });
  }

  var sel = $("p5"); [["", "全科目"]].concat(LOO.map(function (r) { return r[0]; }).filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (x) { return [x, x]; })).forEach(function (o) { var e = H("option", "", o[1]); e.value = o[0]; sel.append(e); });
  document.querySelectorAll(".md-seg button").forEach(function (b) { b.addEventListener("click", function () { touched = true; go(+b.dataset.h); }); });
  [["p1", m1], ["p2", m2], ["p3", m3], ["p4", m5]].forEach(function (x) { $(x[0]).addEventListener("input", x[1]); }); sel.addEventListener("change", m6);
  var touched = false, w0 = 0; function all() { [hero, m1, m2, m3, m4, m5, m6, m7, m8].forEach(function (f) { f(); }); w0 = $("mzHero").clientWidth; } all();
  addEventListener("resize", function () { if ($("mzHero").clientWidth !== w0) all(); });
  setTimeout(function () { if (!touched) go(1); }, 1600);   // 開いて少ししたら、一度だけ動かして見せる
})();
