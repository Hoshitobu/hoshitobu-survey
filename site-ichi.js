
(function () {
  "use strict";
  var D = null, P = null, MIN = 10, ME = document.currentScript.src;
  var f = window.HSSITE = function (sub, book, round, score) {
    var a = D && D[sub + "|" + book + "|" + (round === null || round === undefined ? "" : round)]; if (!a) return null;
    var n = 0, t = 0, q = 0, up = 0; for (var i = 0; i < a.length; i += 2) { n += a[i + 1]; t += a[i] * a[i + 1]; if (a[i] > score) up += a[i + 1]; }
    var m = t / n; for (i = 0; i < a.length; i += 2) q += a[i + 1] * (a[i] - m) * (a[i] - m);
    var sd = Math.sqrt(q / n); return {n: n, rank: 1 + up, dev: n >= MIN && sd > 0 ? 50 + 10 * (score - m) / sd : null};
  };
  f.load = function () { return P || (P = fetch(new URL("shuukei/data/ten.json", ME), {cache: "no-cache"}).then(function (r) { return r.json(); }).then(function (j) { D = j.cells || null; }).catch(function () { D = null; })); };
  var ka = function (x) { return x.toLocaleString("ja-JP"); };
  f.zen = function (sub, book, round, score, max) {
    var z = window.HSICHI && window.HSICHI(sub, book, round, score, max); if (!z) return null;
    if (!z.rank) return {big: "上位" + z.text, sub: "予想"};
    return {big: (z.about ? "約" : "") + ka(z.rank) + "位", sub: (z.n >= 1e4 ? (Math.round(z.n / 1e3) / 10).toFixed(1) + "万" : ka(z.n)) + "人中・上位" + z.text};
  };
  f.jun = function (r) { return "サイト内 " + ka(r.rank) + "位/" + ka(r.n) + "人"; };
})();
