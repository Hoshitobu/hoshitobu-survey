/* 国公立大学の A〜E 判定の計算の部品。画面には触れない。データは hantei-data*.json を読んで渡す。
   使い方：
     const X = HANTEI.yomu(json);                       // データを渡す
     const R = HANTEI.hantei(X, kai);                   // 全部の募集単位を判定
     kai = { nendo:2026, shu:"本試",                    // 種類："本試" "追試" "予想" "パック"
             ten:{ "国語":150, "英語R":80, "英語L":70, "数学IA":75, "数学IIBC":70, "情報I":60,
                   "物理":80, "化学":75, "地理総合・地理探究":70 },   // 素点。受けていない科目は入れない
             jun:["物理","化学"],                       // 任意：理科・地公を受けた順（第1解答科目が先）。無ければ ten に書いた順
             kindai:85 }                                // 任意：国語の近代以降の文章（110点満点）の点 */
(function (root) {
"use strict";
var SEN = ["物理", "化学", "生物", "地学"], KISO = ["物理基礎", "化学基礎", "生物基礎", "地学基礎"];
var CHIREKI = ["地理総合・地理探究", "歴史総合・日本史探究", "歴史総合・世界史探究"], KOUMIN = ["公共・倫理", "公共・政治経済"], SOUGOU = "地理総合・歴史総合・公共";
var KYU = { "地理B": CHIREKI[0], "日本史B": CHIREKI[1], "世界史B": CHIREKI[2], "倫理": "公共・倫理", "政治・経済": "公共・政治経済", "倫理、政治・経済": "公共・倫理", "倫理・政治経済": "公共・倫理", "数学IIB": "数学IIBC", "数学ⅠA": "数学IA", "数学ⅡBC": "数学IIBC", "数学ⅡB": "数学IIBC", "情報Ⅰ": "情報I" };
var MANTEN = { "国語": 200 }; KISO.forEach(function (k) { MANTEN[k] = 50; });
function man(k) { return MANTEN[k] || 100; }
function kazu(x) { return typeof x === "number" && isFinite(x); }
var KYOUKA = { "国": "国", "地1": "地公", "地2": "地公", "地理高": "地理", "数A": "数", "数B": "数", "数高": "数", "数2": "数", "数情2": "数", "理1": "理", "理2": "理", "理平": "理", "外": "外", "情": "情" };

/* 1回分の点を、得点率（0〜1）に直して並べる */
function junbi(kai) {
  var t = {}, k, src = kai.ten || {}, seen = [];
  for (k in src) if (kazu(src[k])) { var n = KYU[k] || k; if (!(n in t) || src[k] > t[n]) t[n] = src[k]; seen.push(n); }
  for (k in t) t[k] = Math.max(0, Math.min(man(k), t[k]));
  var jun = (kai.jun || []).map(function (x) { return KYU[x] || x; });
  var order = jun.filter(function (x) { return x in t; }).concat(seen.filter(function (x) { return jun.indexOf(x) < 0; }));
  order = order.filter(function (x, i) { return order.indexOf(x) === i; });
  var c = { t: t, sen: [], tan: [], chi: [], kiso: null };
  var ks = order.filter(function (x) { return KISO.indexOf(x) >= 0; });
  if (ks.length >= 2) {
    // 基礎は2分野で1科目。3つ以上あれば高い2つ
    ks.sort(function (a, b) { return t[b] - t[a]; }); ks = ks.slice(0, 2);
    c.kiso = { n: ks.join("・"), r: (t[ks[0]] + t[ks[1]]) / 100, k: ks };
  }
  order.forEach(function (x) {
    if (SEN.indexOf(x) >= 0) { var o = { n: x, r: t[x] / 100 }; c.sen.push(o); c.tan.push(o); }
    else if (c.kiso && ks.indexOf(x) >= 0) { if (c.tan.indexOf(c.kiso) < 0) c.tan.push(c.kiso); }
    else if (CHIREKI.indexOf(x) >= 0 || KOUMIN.indexOf(x) >= 0 || x === SOUGOU) c.chi.push({ n: x, r: t[x] / 100 });
  });
  c.kindai = kazu(kai.kindai) ? Math.max(0, Math.min(1, kai.kindai / 110)) : null;
  return c;
}
function ari(c, k) { return k in c.t; }
function miss(m) { return { v: null, nai: [m] }; }
function eigo(c, r) {
  r = r || [1, 1];
  if (r[0] && !ari(c, "英語R")) return miss("英語リーディング"); if (r[1] && !ari(c, "英語L")) return miss("英語リスニング");
  return { v: ((c.t["英語R"] || 0) * r[0] + (c.t["英語L"] || 0) * r[1]) / (100 * (r[0] + r[1])), tuka: ["英語"] };
}
function kokugo(c, kin) {
  if (Array.isArray(kin)) {                          // 近代以降と、古文・漢文とで換算がちがう [近代以降の配点, 古文と漢文の配点]
    if (!ari(c, "国語")) return miss("国語");
    if (c.kindai === null) return { v: c.t["国語"] / 200, tuka: ["国語"], chui: "国語は近代以降の文章と古文・漢文で換算がちがう大学。近代以降の点が無いので、国語全体の得点率で計算した" };
    return { v: (c.kindai * kin[0] + Math.max(0, Math.min(1, (c.t["国語"] - c.kindai * 110) / 90)) * kin[1]) / (kin[0] + kin[1]), tuka: ["国語"] };
  }
  if (kin === "hi" && ari(c, "国語")) {              // 国語全体と近代以降の、得点率の高い方
    var z = c.t["国語"] / 200; if (c.kindai !== null && c.kindai > z) return { v: c.kindai, tuka: ["国語（近代以降）"] };
    return { v: z, tuka: ["国語"], chui: c.kindai === null ? "国語は全体と近代以降の得点率の高い方を使う大学。近代以降の点が無いので、国語全体の得点率で計算した" : null };
  }
  if (kin && c.kindai !== null) return { v: c.kindai, tuka: ["国語（近代以降）"] };
  if (!ari(c, "国語")) return miss("国語");
  return { v: c.t["国語"] / 200, tuka: ["国語"], chui: kin ? "国語は近代以降の文章だけを使う大学。その点が無いので、国語全体の得点率で計算した" : null };
}
function suugaku(c, n) {
  var a = c.t["数学IA"], b = c.t["数学IIBC"], A = kazu(a), B = kazu(b);
  if (n === 2) return A && B ? { v: (a + b) / 200, tuka: ["数学IA", "数学IIBC"] } : { v: null, nai: [].concat(A ? [] : ["数学ⅠA"], B ? [] : ["数学ⅡBC"]) };
  if (n === "B") return B ? { v: b / 100, tuka: ["数学IIBC"] } : miss("数学ⅡBC");
  if (n === "A") return A ? { v: a / 100, tuka: ["数学IA"] } : miss("数学ⅠA");
  if (!A && !B) return miss("数学（1科目）");
  return !B || (A && a >= b) ? { v: a / 100, tuka: ["数学IA"] } : { v: b / 100, tuka: ["数学IIBC"] };
}
/* 1科目だけ使うとき、受けた順の L からどれを使うか。hi＝高い方、sa＝高い方だが第2解答科目が20点以上高いときは第1解答科目、nn＝何番目か。どれも無ければ第1解答科目 */
function ichi1(q, L) {
  if (q.nn) return L[q.nn - 1] || null; if (!L.length) return null;
  if (q.sa) return L[1] && L[1].r > L[0].r && L[1].r - L[0].r < 0.2 - 1e-9 ? L[1] : L[0];
  return q.hi ? L.reduce(function (a, x) { return x.r > a.r ? x : a; }) : L[0];
}
var DAI1 = "この大学で使える第1解答科目";
/* z＝要項が「0点とする」と決めている所。第1解答科目が使えない科目で、第2解答科目が使える科目のときなど */
function rei(k, L) { return { v: 0, tuka: L.map(function (x) { return x.n; }), chui: k + "：要項の決まりで、この科目は0点として計算した" }; }
/* 理科の2科目が、基礎と同じ名前の専門の組か */
function onaji(L) { return L.some(function (x) { return x.k && L.some(function (y) { return x.k.indexOf(y.n + "基礎") >= 0; }); }); }
/* 理科。q＝その大学の決まり（must 必須、ok 使える科目、any どちらか、kng 地学基礎は不可、kb 使える基礎、mk 必須は基礎でもよい、mi 専門2科目を基礎とみなす、f1 第1解答科目だけを見る＝先頭が使えない科目なら点を出さない、on 基礎と同じ名前の専門は組めない、oz 同じ名前の組を受けた人はこの型を使えない、t1 理科を1科目だけ受けた人の型、dh 同じ名前の組を受けた人は高い1科目、sm 基礎と専門1科目の高い方、hd 基礎の型で第1解答科目に受けてよい専門、z 0点の決まり） */
function rikaOK(q, L) {
  var names = []; L.forEach(function (x) { if (x.k) { if (q.kb && !x.k.every(function (y) { return q.kb.indexOf(y.replace("基礎", "")) >= 0; })) names.push("×"); if (q.kng && x.k.indexOf("地学基礎") >= 0) names.push("×"); x.k.forEach(function (y) { if (q.mk) names.push(y.replace("基礎", "")); }); } else { if (q.ok && q.ok.indexOf(x.n) < 0) names.push("×"); names.push(x.n); } });
  if (names.indexOf("×") >= 0) return false;
  if (q.on && onaji(L)) return false;
  if (q.must && !q.must.every(function (m) { return names.indexOf(m) >= 0; })) return false;
  if (q.any && !q.any.some(function (m) { return names.indexOf(m) >= 0; })) return false;
  return true;
}
function rikaNai(q) {
  if (q.s === "基") return "理科（基礎2分野）";
  var s = q.n === 2 ? (q.s === "専" ? "理科（専門2科目" : "理科（2科目") : (q.s === "専" ? "理科（専門1科目" : "理科（1科目");
  if (q.must) s += "、" + q.must.join("と") + "が必須"; else if (q.any) s += "、" + q.any.join("か") + "をふくむ"; else if (q.ok) s += "、" + q.ok.join("・") + "から";
  if (q.on) s += "、基礎と同じ名前の専門は除く";
  return s + "）";
}
function rika(c, q) {
  var L = [], i, j, best = null, x, y, v;
  if (q.t1 && c.tan.length > 1 || q.oz && onaji(c.tan)) return miss(rikaNai({ n: 2, s: "両", on: 1 }));
  if (q.s === "基") {
    if (q.sm) {                                     // 基礎をふくむ2科目なら高い方の1科目
      if (!c.kiso || !c.tan.every(function (x) { return rikaOK(q, [x]); })) return miss(rikaNai(q));
      x = ichi1({ hi: 1 }, c.tan); return { v: x.r, tuka: [x.n] };
    }
    if (c.kiso && c.tan[0] !== c.kiso && (q.f1 || q.hd && q.hd.indexOf(c.tan[0].n) < 0)) return q.z && rikaOK(q, [c.kiso]) ? rei("理科", c.tan.slice(0, 2)) : miss(DAI1 + "（理科）");
    if (c.kiso && rikaOK(q, [c.kiso])) best = { v: c.kiso.r, tuka: [c.kiso.n] };
    if (q.mi && c.sen.length >= 2) { v = (c.sen[0].r + c.sen[1].r) / 2; if (!best || v > best.v) best = { v: v, tuka: [c.sen[0].n, c.sen[1].n] }; }
    return best || miss(rikaNai(q));
  }
  L = q.f1 ? c.tan.slice(0, 1).filter(function (x) { return !(q.s === "専" && x.k); }) : q.s === "専" ? c.sen : c.tan;
  if (q.n !== 2) {
    if (q.dh && onaji(c.tan)) return rika(c, Object.assign({}, q, { dh: 0, hi: 1 }));
    if (q.f1 && q.z && c.tan.length > 1 && !(L.length && rikaOK(q, L)) && !(q.s === "専" && c.tan[1].k) && rikaOK(q, [c.tan[1]])) return rei("理科", c.tan.slice(0, 2));
    if (q.hi || q.nn || q.sa || q.f1) { x = ichi1(q, L.filter(function (x) { return rikaOK(q, [x]); })); return x ? { v: x.r, tuka: [x.n] } : miss(q.nn ? "理科（2科目め）" : q.f1 && c.tan.length ? DAI1 + "（理科）" : rikaNai(q)); }
    // 1科目：第1解答科目（受けた順の先頭）を使う。使えない科目なら次へ
    for (i = 0; i < L.length; i++) if (rikaOK(q, [L[i]])) return { v: L[i].r, tuka: [L[i].n] };
    return miss(rikaNai(q));
  }
  for (i = 0; i < L.length; i++) for (j = i + 1; j < L.length; j++) {
    x = L[i]; y = L[j];
    if (q.z && q.on && onaji([x, y])) { v = x.r / 2; if (!best || v > best.v) best = { v: v, tuka: [x.n], chui: rei("理科の第2解答科目", []).chui }; continue; }   // 同じ名前の組は、第2解答科目が0点
    if (!rikaOK(q, [x, y])) continue;
    if (q.km) {                                     // 科目ごとに配点が違う
      var a = q.km[0][0], b = q.km[1][0], p = x.n === a ? x : y.n === a ? y : null, r = p === x ? y : x; if (!p || (b && r.n !== b)) continue;
      v = (p.r * q.km[0][1] + r.r * q.km[1][1]) / (q.km[0][1] + q.km[1][1]);
    } else if (q.om) v = (x.r * q.om[0] + y.r * q.om[1]) / (q.om[0] + q.om[1]);   // 第1・第2解答科目で配点が違う
    else v = (x.r + y.r) / 2;
    if (!best || v > best.v) best = { v: v, tuka: [x.n, y.n] };
  }
  return best || miss(rikaNai(q));
}
function chikou(c, q) {
  if (q.f1 && c.chi.length) { var d = chikou({ chi: c.chi.slice(0, 1) }, Object.assign({}, q, { f1: 0 })); return d.v === null && q.z && c.chi.length > 1 && chikou({ chi: c.chi.slice(1, 2) }, Object.assign({}, q, { f1: 0 })).v !== null ? rei("地歴・公民", c.chi.slice(0, 2)) : d.v === null ? miss(DAI1 + "（地歴・公民）") : d; }   // 第1解答科目だけを見る
  var L = c.chi.filter(function (x) { return !(q.ng && x.n === SOUGOU); }), i, a, b, s = q.ng ? "、「地理総合・歴史総合・公共」のほか" : "";
  if (q.nk) L = L.filter(function (x) { return KOUMIN.indexOf(x.n) < 0; });      // 公民の2科目は使えない
  if (q.ky) L = L.filter(function (x) { return x.n === SOUGOU || (q.ky === "歴" ? CHIREKI : KOUMIN).indexOf(x.n) >= 0; });   // 地歴だけ・公民だけ
  if (q.n === 2 && q.tk) {                          // 地歴1と公民1（tk 1＝地歴は探究の科目だけ、2＝「地理総合・歴史総合・公共」はどちらにも使える）
    a = L.filter(function (x) { return CHIREKI.indexOf(x.n) >= 0; }); b = L.filter(function (x) { return KOUMIN.indexOf(x.n) >= 0; }); i = L.filter(function (x) { return x.n === SOUGOU; })[0];
    if (!b.length && i) b = [i]; else if (!a.length && i && q.tk === 2) a = [i];
    return a.length && b.length ? { v: (a[0].r + b[0].r) / 2, tuka: [a[0].n, b[0].n] } : miss("地歴1科目と公民1科目");
  }
  if (q.n === 2) {
    if (q.rek && !L.some(function (x) { return CHIREKI.indexOf(x.n) >= 0; })) return miss("地歴（1科目は必須）");
    if (L.length < 2) return miss("地歴・公民（2科目" + s + "）");
    if (q.nw && !L.slice(0, 2).some(function (x) { return x.n === CHIREKI[1] || x.n === CHIREKI[2]; })) return miss("日本史探究か世界史探究（1科目は必須）");
    if (q.ns && L.slice(0, 2).every(function (x) { return x.n === CHIREKI[1] || x.n === CHIREKI[2]; })) return miss("地歴・公民（2科目、日本史探究と世界史探究の組のほか）");
    a = L[0]; b = L[1]; if (q.taka && b.r > a.r) { a = L[1]; b = L[0]; }
    return { v: q.om ? (a.r * q.om[0] + b.r * q.om[1]) / (q.om[0] + q.om[1]) : (a.r + b.r) / 2, tuka: [L[0].n, L[1].n] };
  }
  if (q.rek) L = L.filter(function (x) { return CHIREKI.indexOf(x.n) >= 0; });
  if (q.hi || q.nn || q.sa) { a = ichi1(q, L); return a ? { v: a.r, tuka: [a.n] } : miss(q.nn ? "地歴・公民（2科目め）" : q.ky ? (q.ky === "歴" ? "地歴（1科目）" : "公民（1科目）") : q.rek ? "地歴（1科目）" : "地歴・公民（1科目" + s + "）"); }
  return L.length ? { v: L[0].r, tuka: [L[0].n] } : miss(q.rek ? "地歴（1科目）" : "地歴・公民（1科目" + s + "）");
}
function jouhou(c, kei) { if (!ari(c, "情報I")) return miss("情報Ⅰ"); var x = c.t["情報I"]; return { v: (kei ? 25 + x * 0.75 : x) / 100, tuka: ["情報I"] }; }
/* 「高い科目を選ぶ」ときの1つ分 */
function hitotsu(c, k, r) {
  var a, L;
  switch (k) {
    case "国": return kokugo(c); case "外": return eigo(c, r); case "情": return jouhou(c);
    case "地1": return chikou(c, { n: 1 }); case "地2": return c.chi.length > 1 ? { v: c.chi[1].r, tuka: [c.chi[1].n] } : miss("地歴・公民（2科目め）");
    case "数A": return suugaku(c, "A"); case "数B": return ari(c, "数学IIBC") ? { v: c.t["数学IIBC"] / 100, tuka: ["数学IIBC"] } : miss("数学ⅡBC");
    case "数高": return suugaku(c, 1); case "数2": return suugaku(c, 2);
    case "数情2": L = [suugaku(c, "A"), hitotsu(c, "数B"), jouhou(c)].filter(function (x) { return x.v !== null; }).sort(function (x, y) { return y.v - x.v; }); return L.length < 2 ? miss("数学・情報（2科目）") : { v: (L[0].v + L[1].v) / 2, tuka: L[0].tuka.concat(L[1].tuka) };
    case "理1": return rika(c, { n: 1, s: "両" }); case "理2": return c.tan.length > 1 ? { v: c.tan[1].r, tuka: [c.tan[1].n] } : miss("理科（2科目め）");
    case "理平": return rika(c, { n: 1, s: "基", mi: 1 });
    case "地理高": a = [chikou(c, { n: 1 }), rika(c, { n: 1, s: "両" })].filter(function (x) { return x.v !== null; }).sort(function (x, y) { return y.v - x.v; }); return a.length ? a[0] : miss("地歴・公民か理科（1科目）");
  }
  return miss(k);
}
/* 「高い科目を選ぶ」の中に、決まりのついた科目（{k:"理", ok:[…]} の形）も書ける。id は 教科の名前（2科目めは +"2"）。ts＝第2解答科目は第1解答科目が使われたときだけ */
function buhin(c, q, r) {
  switch (q.k) { case "国": return kokugo(c, q.kin); case "地公": return chikou(c, q); case "数": return suugaku(c, q.n); case "理": return rika(c, q); case "外": return eigo(c, q.r || r); case "情": return jouhou(c, q.kei); }
  return miss(q.k);
}
function koho(c, k, r) {
  var x; if (typeof k === "string") { x = hitotsu(c, k, r); x.id = k; x.g = KYOUKA[k]; return x; }
  x = buhin(c, k, r); x.id = k.id || k.k + (k.nn || ""); x.g = k.g || k.k; x.tsui = k.nn && k.ts ? 1 : 0; x.o = 1; return x;
}
function kumi(L, n) { var o = []; (function f(s, i) { if (s.length === n) { o.push(s); return; } for (; i < L.length; i++) f(s.concat([L[i]]), i + 1); })([], 0); return o; }
function erabu(c, q) {
  var all = q.of.map(function (k) { return koho(c, k, q.r); }), L = all.filter(function (x) { return x.v !== null; }), best = null, ue = L.reduce(function (a, x) { return x.tsui ? a : Math.max(a, x.v); }, 0);
  kumi(L, q.n).forEach(function (s) {
    var g = {}; s.forEach(function (x) { g[x.g] = 1; });
    if (s.some(function (x) { return x.tsui && !s.some(function (y) { return y.g === x.g && !y.tsui; }); })) return;
    if (s.some(function (x, i) { return x.o && s.some(function (y, j) { return j > i && y.o && x.tuka.some(function (t) { return y.tuka.indexOf(t) >= 0; }); }); })) return;   // 同じ科目は2回使えない
    if (q.kyo && Object.keys(g).length < q.kyo) return;
    if (q.must && !s.some(function (x) { return q.must.indexOf(x.id) >= 0; })) return;
    if (q.ue && !s.some(function (x) { return !x.tsui && x.v >= ue; })) return;   // 第1解答科目のうち一番高い物は必ず使う
    var v = s.reduce(function (a, x) { return a + x.v; }, 0) * q.p; if (!best || v > best.v) best = { v: v, tuka: [].concat.apply([], s.map(function (x) { return x.tuka; })) };
  });
  return best || miss("選ぶ科目があと" + Math.max(1, q.n - L.length) + "つ");
}
function junni(c, q) {
  // 高い科目ほど大きく換算する（得点率の高い順に q.p をかける）
  var all = q.of.map(function (k) { return koho(c, k, q.r); });
  if (q.mata) {                                     // 残りの科目から高い順に mata.n 科目を足してから並べる
    var M = q.mata.of.map(function (k) { return koho(c, k, q.r); }).filter(function (x) { return x.v !== null; }).sort(function (a, b) { return b.v - a.v; }).slice(0, q.mata.n);
    all = all.concat(M); if (M.length < q.mata.n) all.push(miss("選ぶ科目があと" + (q.mata.n - M.length) + "つ"));
  }
  var nai = all.filter(function (x) { return x.v === null; });
  if (nai.length) return { v: null, nai: [].concat.apply([], nai.map(function (x) { return x.nai; })) };
  var L = all.slice().sort(function (a, b) { return b.v - a.v; });
  if (q.nochi) {   // 地公の第2解答科目だけを、上の2つに選ぶことはできない
    var i1 = L.findIndex(function (x) { return x.id === "地1"; }), i2 = L.findIndex(function (x) { return x.id === "地2"; });
    if (i2 < 2 && i1 >= 2) {
      var best = null; kumi(L, 2).forEach(function (s) { var d = s.map(function (x) { return x.id; }); if (d.indexOf("地2") >= 0 && d.indexOf("地1") < 0) return; var v = L.reduce(function (a, x) { return a + x.v * (s.indexOf(x) >= 0 ? q.p[0] : q.p[2]); }, 0); if (best === null || v > best) best = v; });
      return { v: best, tuka: [].concat.apply([], L.map(function (x) { return x.tuka; })) };
    }
  }
  return { v: L.reduce(function (a, x, i) { return a + x.v * q.p[i]; }, 0), tuka: [].concat.apply([], L.map(function (x) { return x.tuka; })) };
}
/* 1つの型で、圧縮した共テの点を出す。足りない科目があれば ten は null */
function keisan(c, kata) {
  var s = 0, nai = [], ut = [], ch = [];
  kata.p.forEach(function (q) {
    var x, w = q.p;
    switch (q.k) {
      case "国": x = kokugo(c, q.kin); break; case "地公": x = chikou(c, q); break; case "数": x = suugaku(c, q.n); break; case "理": x = rika(c, q); break;
      case "外": x = eigo(c, q.r); break; case "情": x = jouhou(c, q.kei); break;
      case "選": x = erabu(c, q); w = 1; break; case "順": x = junni(c, q); w = 1; break;
      case "数情":
        var A = suugaku(c, "A"), B = hitotsu(c, "数B"), J = jouhou(c), M = B.v === null ? J : J.v === null || B.v >= J.v ? B : J;
        x = A.v === null ? A : M.v === null ? miss("数学ⅡBCか情報Ⅰ") : { v: (A.v + M.v) / 2, tuka: A.tuka.concat(M.tuka) }; break;
    }
    if (x.v === null) nai = nai.concat(x.nai); else { s += x.v * w; ut.push({ k: q.k, ten: x.v * w, man: q.k === "選" ? q.n * q.p : q.k === "順" ? q.p.reduce(function (a, b) { return a + b; }, 0) : q.p, tuka: x.tuka }); if (x.chui) ch.push(x.chui); }
  });
  if (kata.yo) {                                    // 点に使わないことがあっても、受けていないと出願できない科目
    var yo = [].concat.apply([], kata.yo.map(function (q) { var x = buhin(c, q); return x.v === null ? x.nai : []; }));
    if (yo.length) nai = nai.filter(function (x) { return x.indexOf("選ぶ科目があと") < 0 && yo.indexOf(x) < 0; }).concat(yo);
  }
  if (s > kata.m && s < kata.m + 0.1) s = kata.m;   // 300.01 のような丸めのはみ出し
  return { ten: nai.length ? null : s, nai: nai, uchi: ut, chui: ch };
}
/* どの年度の線とくらべるか。同じ年度の本試は同じ年度、ほかは一番新しい年度 */
function nendo(U, kai) {
  var ys = Object.keys(U.sen).filter(function (y) { return !U.sen[y].no; }).sort().reverse(); if (!ys.length) return null;
  var y = String(kai.nendo); return kai.shu === "本試" && ys.indexOf(y) >= 0 ? y : ys[0];
}
/* 線を 2027年度の配点に直す。共テと二次の得点率をそのまま使う */
function senNo(U, y, k) {
  var e = U.sen[y], rc = e.lc / e.K, S = e.T - e.K, r2 = S > 0.01 ? (e.mt - e.lc) / S : 0, w = e.K / e.T, t0 = U.kata.reduce(function (a, t) { return a === null || Math.abs(t.m / (t.m + t.s) - w) < Math.abs(a.m / (a.m + a.s) - w) - 1e-9 ? t : a; }, null);
  var m = (rc * t0.m + r2 * t0.s) * (k.m + k.s) / (t0.m + t0.s); return { mt: m, r2: r2, lc: m - r2 * k.s, T: k.m + k.s };
}
function dan(d, h) { return d >= h[1] ? "A" : d >= h[0] ? "B" : d > -h[0] ? "C" : d > -h[1] ? "D" : "E"; }
var GOSA = 1e-9;
/* 1つの募集単位の判定 */
function hitoTsu(X, U, kai, c) {
  c = c || junbi(kai);
  var o = { i: U.i, U: U, dan: null, riyu: "", nai: [], chui: U.chui.map(function (i) { return X.moji[i]; }) }, best = null, saki = null, y = U.hantei ? nendo(U, kai) : null;
  U.kata.forEach(function (k) {
    if (!(k.m > 0)) return;
    var r = keisan(c, k); r.kata = k;
    if (r.ten === null) { if (!saki || r.nai.length < saki.nai.length) saki = r; return; }
    if (y) { r.L = senNo(U, y, k); r.sa = r.ten - r.L.lc; r.p = 100 * r.sa / k.m; } else r.p = r.ten / k.m;
    if (!best || r.p > best.p + GOSA) best = r;
  });
  if (!best) { o.nai = saki ? saki.nai : []; o.riyu = saki ? (saki.nai.some(function (x) { return x.indexOf(DAI1) === 0; }) ? "第1解答科目が使えない科目" : "科目が足りない") : U.riyu; return o; }
  o.kata = best.kata.n; o.ten = best.ten; o.man = best.kata.m; o.niji = best.kata.s; o.uchi = best.uchi; o.chui = o.chui.concat(best.chui);
  if (!y) { o.riyu = U.riyu; return o; }
  var e = U.sen[y], L = best.L, h = X.haba[e.kind];
  o.nendo = +y; o.senKind = e.kind; o.saiteiKouhyou = e.kind !== "C"; o.kyoteKouhyou = e.acm !== "見積もり";
  o.saitei = e.mt; o.saiteiMan = e.T; o.saitei27 = L.mt;                 // もとの最低点と満点、2027年度の満点に直した最低点
  o.sen = L.lc; o.sa = best.sa; o.sap = best.p; o.haba = h;               // C の真ん中、そこまでの点差（＋は上）、共テの満点に対する％（2026-12-29 合計の満点から変えた。幅を決める.py）
  o.iru = Math.max(0, L.mt - best.ten); o.iruRitsu = o.niji > 0 ? o.iru / o.niji : null; o.nijiSen = o.niji > 0 ? L.r2 : null;   // 最低点に届くのに要る二次の点・得点率、最低点の人の二次の得点率の見込み
  o.dan = dan(best.p + (best.p < 0 ? -GOSA : GOSA), h);
  o.saikou = dan(100 * (best.kata.m - L.lc) / best.kata.m, h);                     // 共テが満点でも届く判定の上限
  o.tsugi = { A: null, B: h[1], C: h[0], D: -h[0], E: -h[1] }[o.dan]; o.tsugi = o.tsugi === null ? null : Math.max(0, L.lc + o.tsugi * best.kata.m / 100 - best.ten);   // 1つ上の判定まであと何点（圧縮した点）
  var z = Object.keys(U.sen).filter(function (q) { return q !== y && !U.sen[q].no; })[0];
  if (z) { var L2 = senNo(U, z, best.kata); o.hoka = { nendo: +z, sen: L2.lc, saitei: U.sen[z].mt, saiteiMan: U.sen[z].T, dan: dan(100 * (best.ten - L2.lc) / best.kata.m, X.haba[U.sen[z].kind]) }; }   // もう1つの年度の線とくらべたら
  return o;
}
function hantei(X, kai, eraNda) { var c = junbi(kai); return (eraNda ? X.units.filter(eraNda) : X.units).map(function (U) { return hitoTsu(X, U, kai, c); }); }

/* ---- 添える物1：本番なら（難しさをそろえる） ----
   bunpu(科目名) → {moto:[点ごとの割合や人数], saki:[…]} を渡す。moto＝その回、saki＝本番（2026本試など）の分布。無い科目は null。
   上位からの位置（同じ点の人の半分を下に数える）が同じになる点に直す。主役の判定には使わない */
function ichi(a, s) { var t = 0, b = 0, i, f = Math.floor(s), r = s - f; for (i = 0; i < a.length; i++) t += a[i]; for (i = 0; i < f; i++) b += a[i]; var p = b + (a[f] || 0) / 2; if (r) p += r * ((a[f] || 0) + (a[f + 1] || 0)) / 2; return t ? p / t : null; }
function tenNi(a, p) { var t = 0, i, b = 0, q, pq = null; for (i = 0; i < a.length; i++) t += a[i]; for (i = 0; i < a.length; i++) { q = (b + a[i] / 2) / t; if (q >= p) return pq === null || q === pq ? i : i - 1 + (p - pq) / (q - pq); pq = q; b += a[i]; } return a.length - 1; }
function honban(kai, bunpu) {
  var o = {}, k, n, z, kaeta = [], nokori = [];
  for (k in kai.ten) if (kazu(kai.ten[k])) {
    n = KYU[k] || k; z = bunpu(n);
    if (z && z.moto && z.saki && z.moto.length && z.saki.length) { o[n] = Math.round(tenNi(z.saki, ichi(z.moto, Math.min(z.moto.length - 1, Math.max(0, kai.ten[k]))))); kaeta.push(n); } else { o[n] = kai.ten[k]; nokori.push(n); }
  }
  return { kai: { nendo: kai.nendo, shu: "本番なら", ten: o, jun: kai.jun }, kaeta: kaeta, nokori: nokori };
}
/* ---- 添える物2：将来どこまで（科目ごとに点を足す） ---- */
function nobasu(kai, tasu) {
  var o = {}, k, t = {}; for (k in tasu) t[KYU[k] || k] = tasu[k];
  for (k in kai.ten) { var n = KYU[k] || k; o[n] = Math.max(0, Math.min(man(n), kai.ten[k] + (t[n] || 0))); }
  return { nendo: kai.nendo, shu: kai.shu, ten: o, jun: kai.jun, kindai: kazu(kai.kindai) && t["国語"] ? null : kai.kindai };
}
/* どの科目の1点が、この募集単位で何点になるか（5点足して計った平均。満点に近いときは下げて計る） */
function omomi(X, U, kai) {
  var a = hitoTsu(X, U, kai), o = {}; if (a.ten === undefined) return null;
  Object.keys(kai.ten).forEach(function (k) { if (!kazu(kai.ten[k])) return; var n = KYU[k] || k, d = kai.ten[k] + 5 <= man(n) ? 5 : -5, q = {}; q[k] = d; var b = hitoTsu(X, U, nobasu(kai, q)), a2 = n === "国語" && kazu(kai.kindai) ? hitoTsu(X, U, Object.assign({}, kai, { kindai: null })) : a; o[n] = b.ten === undefined || a2.ten === undefined ? null : (b.ten - a2.ten) / d; });
  return o;
}
/* ---- 科目ごとの段階を、大学側の目安とならべる（科目には A〜E を付けない） ----
   線の共テの得点率を各科目にそのまま当て、公表の分布で段階（1〜9）にする。bun(科目名) → {d:[段階2〜9の下限]} */
function danOf(z, s) { return z.d.reduce(function (k, t, i) { return t !== null && s >= t ? i + 2 : k; }, 1); }
function meyasu(X, U, kai, bun, bunJibun) {
  var a = hitoTsu(X, U, kai); if (a.sen === undefined) return null; var r = Math.max(0, Math.min(1, a.sen / a.man));
  return { ritsu: r, nendo: a.nendo, kamoku: Object.keys(kai.ten).filter(function (k) { return kazu(kai.ten[k]); }).map(function (k) {
    var n = KYU[k] || k, z = bun(n), y = (bunJibun || bun)(n), m = r * man(n);
    return { n: n, jibun: kai.ten[k], jibunDan: y ? danOf(y, kai.ten[k]) : null, meyasu: m, meyasuDan: z ? danOf(z, m) : null };
  }) };
}
/* ---- 合計がどのくらい当てになるか ----
   科目ごとの外れ（その科目の満点を100としたときの標準偏差）を、圧縮の重みをかけて合わせる。科目どうしの外れは別々に起きるとみなす。
   zure(科目名) → 標準偏差。人数しか分からないときは zureNinzu(人数) */
function zureNinzu(n) { return Math.sqrt(6.75 + 118 / Math.max(1, n)); }
function gokeiHaba(X, U, kai, zure) {
  var w = omomi(X, U, kai), v = 0, k, s; if (!w) return null;
  for (k in w) if (w[k] !== null) { s = zure(k); if (kazu(s)) v += Math.pow(w[k] * s * man(k) / 100, 2); }
  var sd = Math.sqrt(v); return { sd: sd, hachi: 1.2816 * sd };   // hachi＝10回に8回ほど入る幅（±点、圧縮した点）
}
function yomu(j) { return typeof j === "string" ? JSON.parse(j) : j; }
var API = { yomu: yomu, junbi: junbi, keisan: keisan, hantei: hantei, hitotsu: hitoTsu, honban: honban, nobasu: nobasu, omomi: omomi, meyasu: meyasu, danOf: danOf, zureNinzu: zureNinzu, gokeiHaba: gokeiHaba, SETSUMEI: { A: "最低点の線が上へ動いた年でも、ほとんどの場合は線より上の所", B: "最低点の線より上", C: "最低点に届くかどうかの所", D: "最低点の線より下。二次で最低点の人より多く取る分がある", E: "最低点の線までまだ遠い。どの科目で何点足すかを見る" } };
if (typeof module !== "undefined" && module.exports) module.exports = API; root.HANTEI = API;
})(typeof window !== "undefined" ? window : globalThis);
