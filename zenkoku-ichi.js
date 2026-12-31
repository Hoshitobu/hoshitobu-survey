/* 全国の中の位置（2026-12-29）。サイトの中の順位より先に、全国の位置を見せるための部品。
   HSICHI(科目, 問題集, 回, 点, 満点) → {text:"上位の割合", pred:予想か, mean:全国の平均（予想のときは本番換算）, top:上位％} 。出せない回は null
   もとは zenkoku.js（公表の分布）、無い回は honban-yosou.js（平均の予想）と bunpu.js（分布の形）。割合と幅の出し方は shuukei/shuukei.js の topText と同じ */
(function () {
  "use strict";
  var HABA = [[0, 0], [3, 2], [7.5, 2.75], [20, 1.75], [50, 0], [85, 3], [97, 1.25], [100, 0]];   // 試験G・L（_横断/予想平均点/v3）
  function top(a, s) { var t = 0, u = 0; for (var i = 0; i < a.length; i++) { t += a[i]; if (i >= s) u += a[i]; } return t ? 100 * u / t : 0; }
  window.HSICHI = function (sub, book, round, score, max) {
    var none = round === null || round === undefined || round === "", z = none && ((window.ZENKOKU || {})[book] || {})[sub], y = ((window.HONBAN_YOSOU || {}).cells || {})[sub + "|" + book + "|" + (none ? "" : round)];
    var s = Math.max(0, Math.min(max, Math.round(score))), n = ((window.NATIONAL_STATS || {})[book] || {})[sub], p;
    if (z && z.c.length === max + 1) { p = top(z.c, s); var up = 0, al = 0; for (var k = 0; k < z.c.length; k++) { al += z.c[k]; if (k > s) up += z.c[k]; }
      var N = z.n || al, rk = 1 + Math.round(N * up / al), u = Math.pow(10, Math.max(0, String(rk).length - 2)); if (z.s) rk = Math.max(1, Math.round(rk / u) * u);   // 順位：上の点の人数＋1。s の回は割合からの目安なので、上2けた
      return {rank: rk, n: N, about: !!z.s, pred: false, top: p, mean: n ? n.mean : y ? y[0] : null, text: p < 1 ? "1%未満" : (z.s ? "約" : "") + Math.round(p) + "%"}; }
    if (!y || !window.HS_BUNPU) return null;
    var mk = function (m) { return window.HS_BUNPU(sub, Math.min(.99, Math.max(.01, m / max)), max); }, a = mk(y[0]); if (!a) return null;
    p = top(a, s); var i = 1; while (i < HABA.length - 1 && p > HABA[i][0]) i++; var b = HABA[i - 1], c = HABA[i], pm = y[1] || 0;
    var w = Math.sqrt(Math.pow((top(mk(y[0] + pm), s) - top(mk(y[0] - pm), s)) / 2, 2) + Math.pow(b[1] + (c[1] - b[1]) * (p - b[0]) / (c[0] - b[0]), 2)), lo = Math.max(0, p - w), hi = Math.min(100, p + w), r = function (v) { return v < 1 ? "1" : String(Math.round(v)); };
    return {pred: true, top: p, mean: y[0], text: p > 10 ? "約" + Math.round(p) + "%" : hi < 1.5 ? "1%未満" : lo < 1 ? r(hi) + "%以内" : r(lo) + "〜" + r(hi) + "%"};
  };
  /* 「このサイトで送った人の平均は、全国より約22点高めです。」差が満点の3%より小さいときは「同じくらい」 */
  window.HSICHI.sa = function (site, mean, max, pred) {
    if (site === null || site === undefined || mean === null || mean === undefined) return ""; var d = site - mean, k = pred ? "全国の予想" : "全国";
    return Math.abs(d) < max * .03 ? "送った人の平均は、" + k + "と同じくらいです。" : "送った人の平均は、" + k + "より約" + Math.round(Math.abs(d)) + "点" + (d > 0 ? "高め" : "低め") + "です。";
  };
})();
