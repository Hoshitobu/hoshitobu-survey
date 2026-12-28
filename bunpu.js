/* 全国の得点分布の見積もり（公表された分布の無い、追試・予想問題集・模試などに使う）
   HS_BUNPU(科目名, 平均の得点率 0〜1, 満点) → 0点〜満点の、それぞれの割合（合計1）の配列。計算できない科目は null。
   式は model.html と同じ：力 s·z（z は標準正規分布）の人の得点率を S(s·z − d) とし、平均が合うように d を決める。 */
(function () {
  "use strict";
  var SS = {"数学IA": 0.95, "数学IIBC": 1.05, "英語R": 1.1, "英語L": 0.9, "物理": 1.1, "地学": 0.95, "国語": 0.8, "化学基礎": 1.0, "生物基礎": 0.95, "物理基礎": 1.1, "地学基礎": 1.05, "地理総合・地理探究": 0.7, "地理A": 0.75, "歴史総合・日本史探究": 0.8, "日本史A": 0.75, "歴史総合・世界史探究": 1.0, "世界史A": 0.85, "現代社会": 0.7, "公共・倫理": 0.75, "公共・政治経済": 0.75, "倫理，政治・経済": 0.7, "化学": 1.05, "生物": 0.9, "情報I": 0.75, "地理総合・歴史総合・公共": 0.7};
  var OLD = {"地理B": "地理総合・地理探究", "日本史B": "歴史総合・日本史探究", "世界史B": "歴史総合・世界史探究", "政治・経済": "公共・政治経済", "倫理": "公共・倫理", "数学IIB": "数学IIBC"};
  function erf(x) { var t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; }
  function cdf(z) { return .5 * (1 + erf(z / Math.SQRT2)); }
  function mean(d, s) { var a = 0, b = 0; for (var i = -80; i <= 80; i++) { var z = i / 16, w = Math.exp(-z * z / 2); a += w / (1 + Math.exp(d - s * z)); b += w; } return a / b; }
  window.HS_BUNPU = function (subject, rate, max) {
    var s = SS[OLD[subject] || subject]; if (!s || !(rate > 0 && rate < 1) || !(max > 0)) return null;
    var lo = -8, hi = 8; for (var i = 0; i < 40; i++) { var c = (lo + hi) / 2; if (mean(c, s) > rate) lo = c; else hi = c; }
    var d = (lo + hi) / 2, out = [], prev = 0;
    for (var k = 0; k <= max; k++) { var r = (k + .5) / max, F = k === max ? 1 : cdf((Math.log(r / (1 - r)) + d) / s); out.push(Math.max(0, F - prev)); prev = F; }
    return out;
  };
})();
