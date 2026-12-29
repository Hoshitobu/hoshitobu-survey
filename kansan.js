/* パックや予想問題集の点を、本試験の難しさの点に直す（2026-12-29）。画面は kansan.html。
   HSKAN(科目, 問題集, 回, 点) → {ten:本試験2021〜2026の難しさにそろえた点, nen:[[年,点],…]}。直せない回は null
   直し方：全国の中での位置（上から何％か）が同じになる点を、年ごとに探して平均する。もとの分布は zenkoku.js（公表）か honban-yosou.js＋bunpu.js（予想） */
(function () {
  "use strict";
  var OLD = {"地理総合・地理探究": "地理B", "歴史総合・日本史探究": "日本史B", "歴史総合・世界史探究": "世界史B", "公共・倫理": "倫理", "公共・政治経済": "政治・経済", "数学IIBC": "数学IIB"}, NEW = {};
  Object.keys(OLD).forEach(function (k) { NEW[OLD[k]] = k; });
  var full = function (n) { return n === "国語" ? 200 : /基礎$/.test(n) ? 50 : 100; };
  function ichi(a, s) { var t = 0, b = 0, i; for (i = 0; i < a.length; i++) { t += a[i]; if (i < s) b += a[i]; } return (b + a[s] / 2) / t; }
  function tenNi(a, p) { var t = 0, i, b = 0, q, m = null; for (i = 0; i < a.length; i++) t += a[i]; for (i = 0; i < a.length; i++) { q = (b + a[i] / 2) / t; if (q >= p) return m === null || q === m ? i : i - 1 + (p - m) / (q - m); m = q; b += a[i]; } return a.length - 1; }
  function koukai(y, n) { var z = (window.ZENKOKU || {})[y === 2021 ? "2021第1日程" : y + "本試"] || {}, o = z[n] || z[OLD[n]] || z[NEW[n]]; return o && o.c.length === full(n) + 1 ? o.c : null; }
  function moto(sub, book, round) {
    var m = /^(\d{4})(本試|第1日程)$/.exec(book), z = m && koukai(+m[1], sub); if (z) return z;
    var y = ((window.HONBAN_YOSOU || {}).cells || {})[sub + "|" + book + "|" + round], x = full(sub);
    return y && window.HS_BUNPU ? window.HS_BUNPU(sub, Math.min(.99, Math.max(.01, y[0] / x)), x) : null;
  }
  var K = window.HSKAN = function (sub, book, round, s) {
    var a = moto(sub, book, round === null || round === undefined ? "" : round); if (!a) return null;
    var p = ichi(a, Math.max(0, Math.min(full(sub), Math.round(s)))), nen = [];
    for (var y = 2026; y > 2020; y--) { var b = koukai(y, sub); if (b) nen.push([y, tenNi(b, p)]); }
    return nen.length ? {ten: nen.reduce(function (t, v) { return t + v[1]; }, 0) / nen.length, nen: nen} : null;
  };
  K.full = full;
})();
/* 画面 */
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); }; if (!$("knForm")) return;
  var K = window.HSKAN, C = (window.HONBAN_YOSOU || {}).cells || {}, URL_ = "https://hoshitobu.github.io/hoshitobu-survey/kansan.html", NOW = null;
  var JUN = ["数学IA", "数学IIBC", "英語R", "英語L", "国語", "物理", "化学", "生物", "地学", "物理基礎", "化学基礎", "生物基礎", "地学基礎", "情報I", "地理総合・地理探究", "歴史総合・日本史探究", "歴史総合・世界史探究", "公共・倫理", "公共・政治経済", "地理総合・歴史総合・公共", "数学IIB", "地理B", "日本史B", "世界史B", "倫理", "政治・経済", "現代社会"];
  var PK = ["2027 緑パック（Z会 市販）", "2027 青パック（駿台 市販）", "2027 桃パック（河合 市販）", "2027 緑パック（Z会 学校専売）", "2027 青パック（駿台 学校専売）", "2027 K-パック（河合 学校専売）", "2027 プレパック（ラーンズ 学校専売）", "2027 パックV（駿台 学校専売）"];
  var GUN = [["パック", /パック/], ["予想問題集", /本）$|直前演習/], ["模試", /模試|プレ/], ["共通テストの過去問", /^\d{4}(本試|追試|第\d日程)$/]];
  var hyou = function (n) { return {"数学IIBC": "数学ⅡBC", "数学IIB": "数学ⅡB", "数学IA": "数学ⅠA", "英語R": "英語リーディング", "英語L": "英語リスニング", "情報I": "情報Ⅰ"}[n] || n; };
  var ban = function (b) { return b.replace(/^2027 /, "").replace(/^(\d{4})年度 /, "").replace(/^(\d{4})(本試|追試)$/, "$1 $2験"); };
  var kaiName = function (r) { return r === "" ? "" : /^\d+$/.test(r) ? "第" + r + "回" : r; };
  var HON = {}; Object.keys(C).forEach(function (k) { var a = k.split("|"); if (!K(a[0], a[1], a[2], 1)) return; var b = HON[a[1]] = HON[a[1]] || {}; (b[a[0]] = b[a[0]] || []).push(a[2]); });
  var opt = function (v, t) { var o = document.createElement("option"); o.value = v; o.textContent = t; return o; };
  GUN.forEach(function (g) {
    var L = Object.keys(HON).filter(function (b) { return g[1].test(b) && GUN.filter(function (h) { return h[1].test(b); })[0] === g; }); if (!L.length) return;
    L.sort(function (a, b) { return g[0] === "パック" ? PK.indexOf(a) - PK.indexOf(b) : g[0] === "共通テストの過去問" ? (a < b ? 1 : -1) : (a < b ? -1 : 1); });
    var o = document.createElement("optgroup"); o.label = g[0]; L.forEach(function (b) { o.append(opt(b, ban(b))); }); $("knHon").append(o);
  });
  function kamoku(want) { var h = HON[$("knHon").value] || {}, s = $("knKa"); s.textContent = ""; JUN.filter(function (n) { return h[n]; }).forEach(function (n) { s.append(opt(n, hyou(n))); }); if (want && h[want]) s.value = want; kai(); }
  function kai(want) {
    var r = ((HON[$("knHon").value] || {})[$("knKa").value] || []).slice().sort(function (a, b) { return a - b; }), s = $("knKai"); s.textContent = ""; r.forEach(function (x) { s.append(opt(x, kaiName(x) || "—")); }); if (want && r.indexOf(want) >= 0) s.value = want;
    $("knKaiW").hidden = r.length < 2 && r[0] === ""; var m = K.full($("knKa").value); $("knMax").textContent = "／" + m; $("knTen").max = m; $("knForm").classList.toggle("is-kai", !$("knKaiW").hidden);
  }
  // 1人の点なので、幅は広く取る。同じ人の本試験の点とくらべて、3回に2回が入った幅（2026-12-29）
  function haba(n, m) { return m * (n === "英語L" || m === 50 ? .15 : n === "国語" ? .1 : .11); }
  function kaku() {
    var b = $("knHon").value, n = $("knKa").value, r = $("knKai").value, m = K.full(n), v = $("knTen").value.trim(), s = v === "" ? NaN : Number(v), bad = v !== "" && (!isFinite(s) || s < 0 || s > m || s % 1);
    $("knErr").textContent = bad ? "0〜" + m + "の整数で入れてください。" : ""; var x = v === "" || bad ? null : K(n, b, r, s); $("knOut").hidden = !x; $("knMae").hidden = !!x; NOW = null; if (!x) return;
    var t = Math.round(x.ten), h = haba(n, m), lo = Math.max(0, Math.round(x.ten - h)), hi = Math.min(m, Math.round(x.ten + h)), z = window.HSICHI && window.HSICHI(n, b, r === "" ? null : r, s, m), sh = window.HSSITE && window.HSSITE(n, b, r, s);
    var na = ban(b) + (r === "" ? "" : " " + kaiName(r)); NOW = {na: na, ka: hyou(n), s: s, t: t, lo: lo, hi: hi};
    $("knMoto").textContent = na + "　" + hyou(n) + "の" + s + "点は"; $("knDai").textContent = t; $("knHaba").textContent = lo + "〜" + hi + "点";
    $("knIchi").textContent = z ? "上位" + z.text : "—"; $("knIchiW").hidden = !z;
    var ul = $("knNen"); ul.textContent = ""; var big = Math.max.apply(null, x.nen.map(function (a) { return a[1]; }).concat(1));
    x.nen.forEach(function (a) { var li = document.createElement("li"), p = document.createElement("span"), q = document.createElement("i"), w = document.createElement("b"); p.textContent = a[0] + "年"; q.style.setProperty("--w", 100 * a[1] / m + "%"); w.textContent = Math.round(a[1]) + "点"; li.append(p, q, w); ul.append(li); });
    var pred = !/^\d{4}(本試|第1日程)$/.test(b); $("knSuku").hidden = !pred || !!(sh && sh.n >= 10); $("knSuku").textContent = "この回は、計算のもとになった点がまだ" + (sh ? sh.n + "人分" : "少しだけ") + "です。点が増えると、換算が数点動くことがあります。";
    $("knOkuru").hidden = !pred; $("knOkuruT").textContent = /パック/.test(b) ? "点を送ると、このパックの平均点と、点の分布を見られます。送った点は、換算を正確にするためにも使います。" : "送った点は、換算を正確にするために使います。";
  }
  // ---- 画像：主役は「○点は、本番の○点」。自分の順位や名前は入れない ----
  function e() {
    var c = document.createElement("canvas"), g = c.getContext("2d"), W = c.width = 1200, H = c.height = 900, F = '"Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif', q = 7;
    var gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, "#0b1030"); gr.addColorStop(1, "#1d2358"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (var i = 0; i < 90; i++) { q = q * 16807 % 2147483647; var x = q % W; q = q * 16807 % 2147483647; var y = q % H; g.globalAlpha = .15 + (q % 50) / 100; g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 1 + q % 2, 0, 7); g.fill(); } g.globalAlpha = 1;
    var ji = function (t, y, s, w, col, max) { do { g.font = w + " " + s + "px " + F; s -= 2; } while (g.measureText(t).width > (max || 1080)); g.fillStyle = col; g.textAlign = "center"; g.fillText(t, W / 2, y); };
    var N = NOW; ji(N.na, 130, 50, 700, "#dfe4ff"); ji(N.ka + "の " + N.s + "点は", 232, 74, 700, "#ffffff"); ji("本番なら", 356, 54, 700, "#dfe4ff");
    g.font = "700 250px " + F; var a = g.measureText(String(N.t)).width; g.font = "700 90px " + F; var b = g.measureText("点くらい").width, L = (W - a - b - 24) / 2; g.textAlign = "left"; g.fillStyle = "#ffd84d"; g.font = "700 250px " + F; g.fillText(String(N.t), L, 590); g.fillStyle = "#fff"; g.font = "700 90px " + F; g.fillText("点くらい", L + a + 24, 590);
    ji("1人の点なので、" + N.lo + "〜" + N.hi + "点くらいの幅があります", 680, 40, 400, "#dfe4ff"); ji("2021〜2026年の本試験の難しさにそろえた目安。出版社や大学入試センターの公表値ではありません", 778, 26, 400, "#b9c0ea"); ji("星飛ぶの勉強部屋　hoshitobu.github.io/hoshitobu-survey/kansan.html", 836, 28, 700, "#ffffff"); return c;
  }
  var link = function () { return URL_ + "?k=" + encodeURIComponent($("knHon").value) + "&s=" + encodeURIComponent($("knKa").value) + ($("knKai").value ? "&r=" + encodeURIComponent($("knKai").value) : ""); };   // 点は入れない
  $("knGazou").onclick = async function () {
    if (!NOW) return; try { await document.fonts.load("700 50px 'Noto Sans JP'", NOW.na + NOW.ka); } catch (_) { /* 無ければ端末の字 */ }
    var c = e(), im = $("knImg"), na = "本番なら何点_" + NOW.ka + ".png"; im.src = c.toDataURL("image/png"); im.alt = NOW.na + " " + NOW.ka + "の" + NOW.s + "点は、本番なら" + NOW.t + "点くらい"; $("knDlg").showModal();
    c.toBlob(function (bl) {
      var f = new File([bl], na, {type: "image/png"}), sh = matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({files: [f]}); $("knHozon").textContent = sh ? "写真に保存・送る" : "保存する";
      $("knHozon").onclick = function () { if (sh) { navigator.share({files: [f]}).catch(function () { /* 閉じただけ */ }); return; } var a = document.createElement("a"), u = URL.createObjectURL(bl); a.href = u; a.download = na; document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 4000); };
    });
  };
  $("knTojiru").onclick = function () { $("knDlg").close(); }; $("knDlg").onclick = function (v) { if (v.target === this) this.close(); };
  $("knX").onclick = function () { if (NOW) window.open("https://x.com/intent/post?text=" + encodeURIComponent(NOW.na + " " + NOW.ka + "の" + NOW.s + "点は、本番なら" + NOW.t + "点くらい（目安）。\n\nパックの点を、本番の難しさに直せるページ\n") + "&url=" + encodeURIComponent(link()), "_blank", "noopener"); };
  $("knHon").onchange = function () { kamoku($("knKa").value); kaku(); }; $("knKa").onchange = function () { kai(); kaku(); }; $("knKai").onchange = kaku; $("knTen").oninput = kaku; $("knForm").onsubmit = function (v) { v.preventDefault(); $("knTen").blur(); };
  var Q = new URLSearchParams(location.search), k = Q.get("k"); if (k && HON[k]) $("knHon").value = k; kamoku(Q.get("s") || "数学IA"); if (Q.get("r")) kai(Q.get("r")); $("knBody").hidden = false; kaku(); if (window.HSSITE) window.HSSITE.load().then(kaku);
})();
