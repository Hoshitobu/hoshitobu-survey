/* クラスの点数を全国とくらべる（sensei.html）。2026-12-28
 * 貼りつけた点数は、この画面の中だけで計算する。どこにも送らず、保存もしない。
 * 平均点は honban-yosou（本試は公表値、それ以外は本番換算の予想で [平均, ±]）。
 * 標準偏差は national-stats（本試の公表値）。本試でない回は、同じ科目の本試の平均を使う（目安）。 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var KA = $("snKa"), KAI = $("snKai"), TA = $("snTa"), MSG = $("snMsg"), OUT = $("snOut");
  var NAT = window.NATIONAL_STATS || {}, CELLS = (window.HONBAN_YOSOU || {}).cells || {}, last = null;
  var JUN = ["英語R", "英語L", "数学IA", "数学IIBC", "国語", "情報I", "物理", "化学", "生物", "地学", "物理基礎", "化学基礎", "生物基礎", "地学基礎"];
  var NA = {"英語R": "英語リーディング", "英語L": "英語リスニング", "数学IA": "数学ⅠA", "数学IIBC": "数学ⅡBC・ⅡB", "情報I": "情報Ⅰ"};
  var DAN = ["本試験", "追試験", "2027年のパック", "予想問題集", "模試", "センター試験"];
  function danOf(b) {
    if (/^センター/.test(b)) return 5;
    if (/^20\d\d(本試|第1日程)$/.test(b)) return 0;
    if (/^20\d\d(追試|第2日程)$/.test(b)) return 1;
    if (/^2027 /.test(b)) return 2;
    if (/^2026年度/.test(b)) return 4;
    return 3;
  }
  function maxOf(s) { return s === "国語" ? 200 : /基礎$/.test(s) ? 50 : 100; }
  function f1(x) { return (Math.round(x * 10) / 10).toFixed(1); }
  function opt(v, t) { var o = document.createElement("option"); o.value = v; o.textContent = t; return o; }
  function nameOf(b, r) { return b.replace(/^2026年度 /, "").replace(/^(センター)?(20\d\d)(本試|追試)$/, "$1$2 $3験").replace(/^(20\d\d)(第.日程)$/, "$1 $2") + (r ? " 第" + r + "回" : ""); }

  function fillKa() {
    var ari = {}; Object.keys(CELLS).forEach(function (k) { ari[k.split("|")[0]] = 1; });
    var l = JUN.filter(function (s) { return ari[s]; }), hoka = Object.keys(ari).filter(function (s) { return JUN.indexOf(s) < 0; }).sort(function (a, b) {
      var n = function (s) { return NAT["2026本試"] && NAT["2026本試"][s] ? 0 : 1; }; return n(a) - n(b) || (a < b ? -1 : 1); });
    l.concat(hoka).forEach(function (s) { KA.appendChild(opt(s, NA[s] || s)); });
    KA.value = "数学IA"; if (!KA.value) KA.selectedIndex = 0;
  }
  function fillKai() {
    var mae = KAI.value.split("|").slice(1).join("|"), by = DAN.map(function () { return []; });
    KAI.textContent = "";
    Object.keys(CELLS).forEach(function (k) { var p = k.split("|"); if (p[0] === KA.value && p[1] !== "その他") by[danOf(p[1])].push(k); });
    by.forEach(function (l, i) {
      if (!l.length) return;
      l.sort(function (a, b) { var p = a.split("|"), q = b.split("|"); if (p[1] !== q[1]) return (i < 2 || i === 5 ? -1 : 1) * (p[1] < q[1] ? -1 : 1); return Number(p[2] || 0) - Number(q[2] || 0); });
      var g = document.createElement("optgroup"); g.label = DAN[i];
      l.forEach(function (k) { var p = k.split("|"); g.appendChild(opt(k, nameOf(p[1], p[2]))); });
      KAI.appendChild(g);
    });
    if (mae) KAI.value = KA.value + "|" + mae;
    if (!KAI.value) KAI.selectedIndex = 0;
    TA.placeholder = "例\n1\t" + Math.round(maxOf(KA.value) * .67) + "\n2\t" + Math.round(maxOf(KA.value) * .58) + "\n3\t" + Math.round(maxOf(KA.value) * .81);
  }
  /* 1行に1人。行の最後の数が点数で、その前は番号や名前として、そのまま表に出す。1行に点数だけを並べた形も読む */
  function yomu(text, max) {
    var ls = text.replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var ok = [], dame = [], num = /^\d+(\.\d+)?$/;
    var yoko = ls.length === 1 && ls[0].split(/[\s,、]+/);
    if (yoko && yoko.length > 2 && yoko.every(function (x) { return num.test(x); })) ls = yoko;
    if (ls.length > 1 && !/\d/.test(ls[0])) ls.shift();   // 見出しの行
    ls.forEach(function (s) {
      var m = s.match(/^(?:(.*?)[\s,、]+)?(\d+(?:\.\d+)?)\s*点?$/), v = m && Number(m[2]);
      if (!m || v > max) { dame.push(s.replace(/\s+/g, " ")); return; }
      ok.push({na: (m[1] || "").replace(/\s+/g, " ").trim(), v: v});
    });
    return {ok: ok, dame: dame};
  }
  function zenkoku(key) {
    var p = key.split("|"), y = CELLS[key], hon = y.length === 1, s = hon && NAT[p[1]] && NAT[p[1]][p[0]], sd = s && s.sd;
    if (!sd) { var l = Object.keys(NAT).map(function (r) { return NAT[r][p[0]] && NAT[r][p[0]].sd; }).filter(Boolean); sd = l.length ? l.reduce(function (a, x) { return a + x; }, 0) / l.length : null; }
    return {m: y[0], pm: hon ? 0 : y[1], hon: hon, sd: sd};
  }
  function kesu() { OUT.hidden = true; last = null; }
  function keisan() {
    var key = KAI.value, max = maxOf(KA.value), r = yomu(TA.value, max), n = r.ok.length; kesu();
    var dame = r.dame.length ? r.dame.length + "行は、0〜" + max + "点の点数として読めなかったので、除きました（" + r.dame.slice(0, 3).map(function (x) { return "「" + x.slice(0, 14) + "」"; }).join("") + (r.dame.length > 3 ? "など" : "") + "）。" : "";
    if (n < 2) { MSG.textContent = (n ? "2人以上の点数を入れてください。" : "点数を、1行に1人ずつ入れてください。") + dame; return; }
    var z = zenkoku(key), m = r.ok.reduce(function (a, x) { return a + x.v; }, 0) / n, sd = Math.sqrt(r.ok.reduce(function (a, x) { return a + (x.v - m) * (x.v - m); }, 0) / n), d = m - z.m;
    MSG.textContent = dame;
    var p = key.split("|"), hi = z.hon ? "全国の平均点" : "本番換算の平均点（予想）";
    $("snT").textContent = (NA[p[0]] || p[0]) + "　" + nameOf(p[1], p[2]);
    var L = $("snL"), b = document.createElement("b"); L.textContent = "クラスの平均は、" + hi;
    if (z.pm && Math.abs(d) <= z.pm) { b.textContent = "ほぼ同じ"; L.append("と", b, "です（差は" + f1(Math.abs(d)) + "点で、予想の幅の中）。"); }
    else if (Math.abs(d) < .05) { b.textContent = "同じ"; L.append("と", b, "です。"); }
    else { b.textContent = f1(Math.abs(d)) + "点"; L.append("より", b, d > 0 ? "高いです。" : "低いです。"); }
    var D = $("snN"); D.textContent = "";
    [["人数", n, "人"], ["クラスの平均", f1(m), "点"], [z.hon ? "全国の平均" : "本番換算の平均", (z.hon ? "" : "約") + z.m, z.hon ? "点" : "点（±" + z.pm + "）"], ["クラスの標準偏差", f1(sd), "点"]].forEach(function (x) {
      var w = document.createElement("div"), t = document.createElement("dt"), e = document.createElement("dd"), s = document.createElement("small"); t.textContent = x[0]; e.textContent = x[1]; s.textContent = x[2]; e.appendChild(s); w.append(t, e); D.appendChild(w); });
    var rows = r.ok.map(function (x, i) { return [x.na || String(i + 1), x.v, sd > 0 ? f1(50 + 10 * (x.v - m) / sd) : "—", z.sd ? f1(50 + 10 * (x.v - z.m) / z.sd) : "—"]; });
    var B = $("snB"); B.textContent = "";
    rows.forEach(function (x) { var tr = document.createElement("tr"); x.forEach(function (v, i) { var c = document.createElement("td"); c.textContent = v; if (i) c.className = "num"; tr.appendChild(c); }); B.appendChild(tr); });
    $("snC").textContent = (z.hon ? "全国の偏差値は、公表された平均点と標準偏差で計算しています。" : "全国の偏差値は目安です。平均点は、送られた点数から計算した予想で、標準偏差は、同じ科目の本試験の平均を使っています。") + (n < 10 ? "10人未満のクラスでは、校内の偏差値は、1人の点数で大きく動きます。" : "");
    last = [["番号・名前", "点数", "校内の偏差値", z.hon ? "全国の偏差値" : "全国の偏差値（目安）"]].concat(rows);
    $("snCopy").textContent = "表をコピー"; OUT.hidden = false;
  }
  function mihon() {   // 作った点数（実在のクラスではない）
    var max = maxOf(KA.value), l = [71, 58, 83, 46, 64, 77, 52, 69, 61, 90, 38, 66, 74, 55, 62, 80, 49, 68, 57, 72, 43, 65, 86, 60, 53, 70, 63, 78, 34, 67];
    TA.value = l.map(function (v, i) { return (i + 1) + "\t" + Math.round(v * max / 100); }).join("\n"); keisan(); MSG.textContent = "見本の点数です。実在のクラスの点数ではありません。" + MSG.textContent;
  }
  KA.addEventListener("change", function () { fillKai(); kesu(); }); KAI.addEventListener("change", function () { if (last) keisan(); });
  $("snGo").addEventListener("click", keisan); $("snMi").addEventListener("click", mihon);
  $("snDel").addEventListener("click", function () { TA.value = ""; MSG.textContent = ""; kesu(); TA.focus(); });
  $("snCopy").addEventListener("click", function () {
    if (!last) return; var b = this, t = last.map(function (r) { return r.join("\t"); }).join("\n");
    navigator.clipboard.writeText(t).then(function () { b.textContent = "コピーしました"; }, function () { b.textContent = "コピーできませんでした"; });
  });
  $("snDom").addEventListener("click", function () {   // 許可するドメインを、使う機能の名前つきで写す
    var b = this, t = Array.prototype.map.call(document.querySelectorAll(".sn-dom tbody tr"), function (r) { return r.cells[0].textContent + "\n" + Array.prototype.map.call(r.querySelectorAll("code"), function (c) { return c.textContent; }).join("\n"); }).join("\n\n");
    navigator.clipboard.writeText(t).then(function () { b.textContent = "コピーしました"; }, function () { b.textContent = "コピーできませんでした"; });
  });
  function hajime() { KA.textContent = ""; fillKa(); fillKai(); }
  hajime();
  // 新しい予想があれば入れかえる（入力を始める前だけ）
  fetch("honban-yosou.json", {cache: "no-cache"}).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.cells && !TA.value) { var a = KA.value, b = KAI.value; CELLS = j.cells; hajime(); KA.value = a; fillKai(); KAI.value = b; if (!KAI.value) KAI.selectedIndex = 0; } }).catch(function () {});
})();
