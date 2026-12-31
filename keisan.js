/* みんなの集計「計算方法について」の図。文は results.html、計算の正本は 予想平均点/v2/yosou_v2.py。
   図は幅に合わせて描き直す。合計の例と偏差値の図は、いまの表の数字から作る（自動計算で数字が変わっても、表と同じになる）。 */
(function () {
  "use strict";
  // 本試の平均点を1つずつ隠して当てた結果（2026-12-28、5人以上が解いた100回、100点満点）：科目, 回, 人数, 公表, 計算した予想, 送られた点数の平均
  var LOO = [["化学","2022本試",84,47.6,49.4,69.2],["化学","2024本試",131,54.8,54.1,71.9],["化学","2025本試",168,45.3,47.8,64.4],["化学","2026本試",222,56.9,55.6,72.7],["数学IA","2021第1日程",107,57.7,49.3,71.9],["数学IA","2022本試",124,38.0,37.4,59.4],["数学IA","2023本試",102,55.6,51.5,74.0],["数学IA","2024本試",151,51.4,53.8,73.6],["数学IA","2025本試",262,53.5,56.5,75.3],["数学IA","2026本試",318,47.2,46.9,65.8],["数学IIBC","2021第1日程",85,59.9,60.8,82.2],["数学IIBC","2022本試",73,43.1,44.5,67.7],["数学IIBC","2023本試",90,61.5,60.8,80.3],["数学IIBC","2024本試",133,57.7,57.4,76.3],["数学IIBC","2025本試",218,51.6,57.8,75.6],["数学IIBC","2026本試",274,54.5,54.8,72.7],["物理","2022本試",76,60.7,56.9,75.6],["物理","2023本試",75,63.4,65.7,82.1],["物理","2024本試",101,63.0,64.6,80.0],["物理","2025本試",127,59.0,59.8,74.4],["物理","2026本試",175,45.5,50.6,62.3],["英語R","2021第1日程",58,58.8,55.6,77.3],["英語R","2022本試",59,61.8,57.5,80.1],["英語R","2023本試",58,53.8,53.8,75.4],["英語R","2024本試",105,51.5,52.2,72.7],["英語R","2025本試",180,57.7,61.5,80.9],["英語R","2026本試",268,62.8,62.3,81.6],["英語L","2021第1日程",62,56.2,55.7,74.0],["英語L","2022本試",74,59.5,61.4,79.6],["英語L","2023本試",76,62.4,62.8,81.4],["英語L","2024本試",110,67.2,67.1,83.6],["英語L","2025本試",169,61.3,63.6,79.4],["英語L","2026本試",229,54.6,53.4,69.4],["情報I","2025本試",135,69.3,67.4,83.3],["情報I","2026本試",186,56.6,59.8,71.0],["生物","2021第1日程",13,72.6,67.0,88.5],["生物","2022本試",21,48.8,52.1,68.4],["生物","2024本試",36,54.8,54.0,70.9],["生物","2025本試",42,52.2,54.2,71.1],["生物","2026本試",52,55.0,55.6,71.8],["政経","2025本試",115,62.7,61.8,77.1],["政経","2026本試",142,63.6,57.3,73.8],["政経","2022本試",28,56.8,58.7,79.6],["政経","2023本試",34,51.0,53.4,73.2],["政経","2024本試",61,44.4,46.3,63.0],["国語","2021第1日程",61,58.8,53.2,71.6],["国語","2022本試",79,55.1,52.4,70.1],["国語","2023本試",79,52.9,52.4,69.4],["国語","2024本試",109,58.2,60.1,74.8],["国語","2025本試",177,63.3,64.0,77.5],["国語","2026本試",237,58.2,58.1,71.3],["地理","2021第1日程",66,60.1,57.9,70.3],["地理","2022本試",65,59.0,59.7,72.6],["地理","2023本試",77,60.5,61.2,72.9],["地理","2024本試",96,65.7,68.7,78.2],["地理","2025本試",145,57.5,58.3,68.0],["地理","2026本試",155,61.9,61.0,69.6],["世界史","2021第1日程",8,63.5,61.5,63.5],["世界史","2022本試",13,65.8,63.8,77.1],["世界史","2023本試",14,58.4,61.3,69.8],["世界史","2024本試",19,60.3,59.9,69.4],["世界史","2025本試",32,66.1,65.7,75.7],["世界史","2026本試",36,60.9,64.2,71.4],["日本史","2021第1日程",16,64.3,58.1,70.4],["日本史","2022本試",16,52.8,52.7,67.1],["日本史","2023本試",16,59.8,58.1,71.1],["日本史","2024本試",21,56.3,56.9,67.1],["日本史","2025本試",36,57.0,61.5,70.5],["日本史","2026本試",58,62.3,61.8,73.4],["化学基礎","2021第1日程",17,49.3,48.7,70.0],["化学基礎","2022本試",21,55.5,51.0,71.8],["化学基礎","2023本試",17,58.8,61.2,76.7],["化学基礎","2024本試",24,54.6,54.9,70.3],["化学基礎","2025本試",37,54.0,54.4,68.5],["化学基礎","2026本試",48,57.2,58.3,71.5],["物理基礎","2021第1日程",9,75.1,68.0,87.8],["物理基礎","2022本試",7,60.8,69.7,90.6],["物理基礎","2023本試",6,56.4,61.2,72.0],["物理基礎","2024本試",7,57.4,61.4,73.4],["物理基礎","2025本試",11,49.6,62.0,66.5],["物理基礎","2026本試",17,69.4,60.7,72.0],["地学基礎","2021第1日程",15,67.0,64.9,72.5],["地学基礎","2022本試",16,70.9,73.2,83.5],["地学基礎","2023本試",13,70.1,77.5,87.1],["地学基礎","2024本試",19,71.1,68.6,77.6],["地学基礎","2025本試",23,69.0,64.3,72.3],["地学基礎","2026本試",36,56.3,62.6,67.9],["生物基礎","2021第1日程",17,58.3,61.7,73.2],["生物基礎","2022本試",17,47.8,48.5,62.9],["生物基礎","2023本試",19,49.3,53.4,66.2],["生物基礎","2024本試",26,63.1,61.5,73.8],["生物基礎","2025本試",37,62.8,62.9,74.6],["生物基礎","2026本試",53,72.9,66.8,79.7],["公共・倫理","2025本試",11,59.7,63.6,71.5],["公共・倫理","2026本試",18,64.2,59.6,74.7],["地学","2022本試",5,52.7,50.7,87.6],["地学","2025本試",6,41.6,45.2,75.3],["地学","2026本試",6,44.3,49.7,82.5],["倫理","2021第1日程",6,72.0,66.8,81.3],["倫理","2022本試",6,63.3,62.9,78.2]];
  var NS = "http://www.w3.org/2000/svg";
  function E(t, a, s) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); if (s !== undefined) e.textContent = s; return e; }
  function H(t, c, s) { var e = document.createElement(t); if (c) e.className = c; if (s !== undefined) e.textContent = s; return e; }
  function zu(id, h, label) {   // 図の箱に、その幅の SVG を置く
    var box = document.getElementById(id); if (!box) return null; box.textContent = "";
    var W = Math.max(280, box.clientWidth), s = E("svg", {viewBox: "0 0 " + W + " " + h, width: W, height: h, role: "img", "aria-label": label}); box.append(s);
    return {s: s, W: W, add: function (t, a, x) { var e = E(t, a, x); s.append(e); return e; }};
  }
  function r1(x) { return (Math.round(x * 10) / 10).toFixed(1); }

  // 図1：人の力と、回の難しさを分ける（作った数字）
  function zu1() {
    var g = zu("kz1", 270, "本試と予想問題集を解いた3人の点の線。3人とも、全国平均との差を保ったまま下がる。全国平均は60点から約55点に下がると分かる"); if (!g) return;
    var W = g.W, a = Math.max(92, W * .24), b = W - Math.max(104, W * .24), y = function (v) { return 40 + (86 - v) * 6.2; };
    g.add("text", {x: a, y: 18, class: "k-b", "text-anchor": "middle"}, "本試"); g.add("text", {x: b, y: 18, class: "k-b", "text-anchor": "middle"}, "予想問題集 第1回");
    [a, b].forEach(function (x) { g.add("line", {x1: x, x2: x, y1: 30, y2: 254, class: "k-ax"}); });
    [["Cさん", 82, 78], ["Aさん", 76, 71], ["Bさん", 68, 61]].forEach(function (p) {
      g.add("line", {x1: a, y1: y(p[1]), x2: b, y2: y(p[2]), class: "k-ln"});
      g.add("circle", {cx: a, cy: y(p[1]), r: 4.5, class: "k-pt"}); g.add("circle", {cx: b, cy: y(p[2]), r: 4.5, class: "k-pt"});
      g.add("text", {x: a - 10, y: y(p[1]) + 4, "text-anchor": "end"}, p[0] + " " + p[1]); g.add("text", {x: b + 10, y: y(p[2]) + 4}, String(p[2]));
    });
    g.add("line", {x1: a, y1: y(60), x2: b, y2: y(55), class: "k-key k-dash"});
    g.add("circle", {cx: a, cy: y(60), r: 5.5, class: "k-kpt"}); g.add("circle", {cx: b, cy: y(55), r: 5.5, class: "k-kpt k-open"});
    g.add("text", {x: a - 10, y: y(60) - 4, "text-anchor": "end", class: "k-b"}, "全国平均"); g.add("text", {x: a - 10, y: y(60) + 12, "text-anchor": "end", class: "k-b"}, "60（公表）");
    g.add("text", {x: b + 10, y: y(55) - 4, class: "k-b"}, "全国平均"); g.add("text", {x: b + 10, y: y(55) + 12, class: "k-b"}, "約55（計算）");
  }

  // 図2：S字の曲線。同じだけ難しくなっても、下がる点は違う
  function zu2() {
    var g = zu("kz2", 260, "力と難しさの差を横、得点率を縦にとったS字の曲線。同じだけ難しくなると、50%の人は38%に、90%の人は84%に下がる"); if (!g) return;
    var W = g.W, L = 40, R = W - 10, T = 12, B = 214, X = function (v) { return L + (v + 4) / 8 * (R - L); }, Y = function (p) { return B - p * (B - T); }, S = function (v) { return 1 / (1 + Math.exp(-v)); };
    [0, .25, .5, .75, 1].forEach(function (p) { g.add("line", {x1: L, x2: R, y1: Y(p), y2: Y(p), class: "k-gr"}); g.add("text", {x: L - 6, y: Y(p) + 4, "text-anchor": "end", class: "k-s"}, p * 100 + "%"); });
    var d = ""; for (var v = -4; v <= 4.001; v += .1) d += (d ? "L" : "M") + X(v).toFixed(1) + " " + Y(S(v)).toFixed(1); g.add("path", {d: d, class: "k-cv"});
    [[0, "50% → 38%"], [Math.log(9), "90% → 84%"]].forEach(function (q, i) {
      var v = q[0], u = v - .5;
      g.add("path", {d: "M" + X(v) + " " + Y(S(v)) + "H" + X(u) + "V" + Y(S(u)), class: "k-key"});
      g.add("circle", {cx: X(v), cy: Y(S(v)), r: 5, class: "k-kpt"}); g.add("circle", {cx: X(u), cy: Y(S(u)), r: 5, class: "k-kpt k-open"});
      g.add("text", {x: i ? Math.min(X(v) + 12, R - 84) : X(v) + 12, y: Y(S(v)) + (i ? 30 : 6), class: "k-b"}, q[1]);
    });
    g.add("text", {x: L, y: B + 20, class: "k-s"}, "難しくて届かない"); g.add("text", {x: R, y: B + 20, "text-anchor": "end", class: "k-s"}, "力が上回る"); g.add("text", {x: (L + R) / 2, y: B + 40, "text-anchor": "middle"}, "人の力 − 回の難しさ");
  }

  // 図3：解いた時期の補正
  function zu3() {
    var g = zu("kz3", 220, "基準の日より前に解いた点が、何点低く出るとみなすかの曲線。10日前で1.5点、40日前で4.4点、120日前で6.7点"); if (!g) return;
    var W = g.W, L = 44, R = W - 16, T = 16, B = 172, X = function (d) { return R - d / 150 * (R - L); }, Y = function (p) { return T + p / 8 * (B - T); }, F = function (d) { return 7 * (1 - Math.exp(-d / 40)); };
    [0, 2, 4, 6, 8].forEach(function (p) { g.add("line", {x1: L, x2: R, y1: Y(p), y2: Y(p), class: "k-gr"}); g.add("text", {x: L - 6, y: Y(p) + 4, "text-anchor": "end", class: "k-s"}, p ? "−" + p + "点" : "0"); });
    var s = ""; for (var d = 0; d <= 150; d += 2) s += (s ? "L" : "M") + X(d).toFixed(1) + " " + Y(F(d)).toFixed(1); g.add("path", {d: s, class: "k-cv"});
    [10, 40, 120].forEach(function (d) { g.add("circle", {cx: X(d), cy: Y(F(d)), r: 5, class: "k-kpt"}); g.add("text", {x: X(d) - (d === 10 ? 10 : 0), y: Y(F(d)) + (d === 10 ? 5 : -10), "text-anchor": d === 10 ? "end" : "middle", class: "k-b"}, "−" + r1(F(d))); });
    [120, 80, 40, 0].forEach(function (d) { g.add("text", {x: X(d), y: B + 20, "text-anchor": d ? "middle" : "end", class: "k-s"}, d ? d + "日前" : "基準の日"); });
  }

  // 図4：本試を隠して当てる
  function zu4() {
    var box = document.getElementById("kz4"); if (!box) return; box.textContent = "";
    [["送られた点数の平均", 5, "k-raw", "15.8"], ["この計算の予想", 4, "k-kpt", "2.6"]].forEach(function (q, i) {
      var f = H("div", "k-pane"), id = "kz4" + i, h = H("p", "k-ttl"); h.append(q[0] + "　外れは平均 ", H("b", "", q[3] + "点")); var c = H("div"); c.id = id; f.append(h, c); box.append(f);
      var w = Math.min(420, Math.max(240, f.clientWidth)), g = zu(id, w, q[0] + "を縦、公表された全国平均を横にとった100回分の点。" + (i ? "ななめの線の近くに集まる" : "ほとんどがななめの線より上にある")), L = 34, R = g.W - 8, T = 8, B = w - 40;
      var lo = 25, hi = 100, X = function (v) { return L + (v - lo) / (hi - lo) * (R - L); }, Y = function (v) { return B - (v - lo) / (hi - lo) * (B - T); };
      [30, 50, 70, 90].forEach(function (v) { g.add("line", {x1: L, x2: R, y1: Y(v), y2: Y(v), class: "k-gr"}); g.add("line", {x1: X(v), x2: X(v), y1: T, y2: B, class: "k-gr"}); g.add("text", {x: L - 6, y: Y(v) + 4, "text-anchor": "end", class: "k-s"}, v); g.add("text", {x: X(v), y: B + 16, "text-anchor": "middle", class: "k-s"}, v); });
      g.add("line", {x1: X(lo), y1: Y(lo), x2: X(hi), y2: Y(hi), class: "k-dg"});
      LOO.forEach(function (r) { var o = g.add("circle", {cx: X(r[3]), cy: Y(r[q[1]]), r: 4, class: q[2] + " k-dot"}); o.append(E("title", {}, r[0] + " " + r[1] + "　公表 " + r1(r[3]) + "点 → " + r1(r[q[1]]) + "点（" + r[2] + "人）")); });
      g.add("text", {x: (L + R) / 2, y: B + 34, "text-anchor": "middle"}, "公表された全国平均（100点満点）");
    });
  }

  // 合計の例：いまの表の1行を足す。パックの回は使わない（点数を入れた人にだけ見せる約束。12/29 に青パックが出ていたのを直した）
  function goukei() {
    var box = document.getElementById("kzSum"); if (!box) return; box.textContent = "";
    var subs = ["英語R", "英語L", "数学IA", "数学IIBC", "国語", "情報I", "物理", "化学", "地理総合・地理探究"], rs = goukeiRows(subs), r = rs.filter(function (x) { return x.book === "駿台 実戦問題集（青本）" && x.round === 1 && x.total !== null; })[0] || rs.filter(function (x) { return x.book === "2026追試"; })[0]; if (!r) { box.parentElement.hidden = true; return; }
    var p = H("p", "k-sum"); r.v.forEach(function (v, i) { if (i) p.append(H("i", "", "＋")); var s = H("span"); s.append(H("small", "", GNAME[subs[i]] || subs[i]), H("b", "", String(v[0]))); p.append(s); });
    p.append(H("i", "", "＝")); var t = H("span", "k-ans"); t.append(H("small", "", "合計"), H("b", "", "約" + Math.round(r.total))); p.append(t);
    var pm = r.v.map(function (v) { return v[1] || 0; }), q = H("p", "k-sum"); q.append(H("small", "", "±は √（" + pm.map(function (x) { return x + "²"; }).join("＋") + "＋19²）＝ 約" + Math.round(Math.sqrt(pm.reduce(function (a, x) { return a + x * x; }, 361))) + "点"));
    box.append(H("p", "k-ttl", r.book + (r.round === null ? "" : " 第" + r.round + "回") + "（物理・化学・地理の場合）"), p, q);
  }

  // 図5：偏差値。数学IA の過去問の中での位置
  function zu5() {
    var c = (window.HONBAN_YOSOU || {}).cells || {}, P = [], B = [["駿台 実戦問題集（青本）", "青本"], ["河合 共通テスト総合問題集（黒本）", "黒本"], ["Z会 実戦模試（緑本）", "緑本"], ["代ゼミ 実戦問題集（白本）", "白本"]];
    Object.keys(c).forEach(function (k) { var a = k.split("|"); if (a[0] === "数学IA" && KAKO.test(a[1])) P.push([c[k][0], a[1]]); });
    if (P.length < 5) return; var v = P.map(function (x) { return x[0]; }), k0 = kijun()["数学IA"]; if (!k0) return; var m = k0.m, sd = k0.sd;
    B = B.map(function (b) { var l = Object.keys(c).filter(function (k) { return k.indexOf("数学IA|" + b[0] + "|") === 0; }).map(function (k) { return c[k][0]; }); return l.length ? [heikin(l), b[1]] : null; }).filter(Boolean).sort(function (a, b) { return a[0] - b[0]; });
    var g = zu("kz5", 126 + B.length * 24, "数学IAの本試験" + P.length + "回の平均点と、予想問題集の平均点を、同じ目盛りに置いた図"); if (!g) return;
    var L = 46, R = g.W - 14, lo = Math.min(m - 2.6 * sd, Math.min.apply(0, v) - 1), hi = Math.max(m + 2.3 * sd, Math.max.apply(0, v) + 1), X = function (x) { return L + (x - lo) / (hi - lo) * (R - L); }, H0 = 96 + B.length * 24;
    [30, 40, 50, 60, 70].forEach(function (h) { var x = m + (h - 50) / 10 * sd; if (x < lo || x > hi) return; g.add("line", {x1: X(x), x2: X(x), y1: 24, y2: H0, class: h === 50 ? "k-dg" : "k-gr"}); g.add("text", {x: X(x), y: 16, "text-anchor": "middle", class: h === 50 ? "k-b" : "k-s"}, h === 50 ? "偏差値50" : h); g.add("text", {x: X(x), y: H0 + 18, "text-anchor": "middle", class: "k-s"}, r1(x) + "点"); });
    g.add("text", {x: 0, y: 56, class: "k-b"}, "本試験"); var used = [];
    P.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (p) { var n = used.filter(function (u) { return Math.abs(X(u) - X(p[0])) < 9; }).length % 3; used.push(p[0]); var o = g.add("circle", {cx: X(p[0]), cy: 52 + [0, -11, 11][n], r: 4.5, class: "k-pt"}); o.append(E("title", {}, p[1] + "　" + p[0] + "点")); });
    B.forEach(function (b, i) { var y = 92 + i * 24, x = Math.max(L, Math.min(R, X(b[0]))), left = x > R - 100; g.add("text", {x: 0, y: y + 4, class: "k-b"}, b[1]); g.add("circle", {cx: x, cy: y, r: 5.5, class: "k-kpt"}); g.add("text", {x: x + (left ? -11 : 11), y: y + 4, "text-anchor": left ? "end" : "start"}, r1(b[0]) + "点 → " + Math.round(50 + 10 * (b[0] - m) / sd)); });
    var t = document.getElementById("kz5m"); if (t) t.textContent = "数学IAの本試験" + P.length + "回は、平均 " + r1(m) + "点です。標準偏差は " + r1(sd) + "点と見積もっています。";
  }

  var w0 = 0;
  function all() { [zu1, zu2, zu3, zu4, goukei, zu5].forEach(function (f) { try { f(); } catch (e) { if (window.console) console.error(e); } }); var b = document.getElementById("kz1"); w0 = b ? b.clientWidth : 0; }
  addEventListener("resize", function () { var b = document.getElementById("kz1"); if (w0 && b && b.clientWidth !== w0) all(); });
  window.drawKeisan = all;
  window.KZ = {LOO: LOO, E: E, H: H, zu: zu, r1: r1};
})();
