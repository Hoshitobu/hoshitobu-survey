/* 印刷用マークシートの「用紙の座標の表」（marksheet.html の作図と omr.js の読み取りで、同じ表を使う）。
 * 本人の言葉（2026-12-02）：「マークシートは、紙に書き込むのも、画面に入力するのも、両方ともできるようにしておいた方がいい」
 *   「PDF にして、ここに一致したからこのマークだってスキャンしていくもの」「本番そっくりのものにしてください」
 *
 * 見た目は、大学入試センター「試験問題冊子の注意事項及び解答用紙の様式について（令和8年度）」の見本の画像を測って寄せた
 * （A4 横・右上の角が斜めに切れた枠・科目ごとのインクの色・左の受験番号欄と氏名欄・解答欄の並び）。
 * 解答用紙の寸法は KKTeX さんの再現テンプレート（MIT License）を参考にしました（数学②の第1面：外枠・行の高さ 5.05mm・
 * 欄の上端・受験番号欄と氏名欄の位置・左端の帯）。テンプレートのコードや文は移しておらず、寸法を参考にして自分で書いている。
 *
 * 読み取りのための工夫（見た目を崩さずに）：
 *   - 四隅の小さな黒い四角（4.5mm）が目印。左下の氏名欄の下にある黒い点の並びが、科目・年度・面の印。
 *   - インクは色（茶・緑）で刷るので、読み取りでは画素の「いちばん明るい色の成分」を使って印刷を薄くし、鉛筆の黒だけを測る
 *     （本物のマークシートのドロップアウトカラーと同じ考え方）。白黒で印刷しても、印刷の灰色より鉛筆が濃いので分けられる。
 *   - 受験番号欄・氏名欄は見た目のために刷るだけで、読み取りには使わない。用紙の下に小さく「練習用」と入れる。
 *
 * 使い方：
 *   var lay = HSSheet.build(J);   // J = jikosaiten/answers/<試験id>.json の中身
 *   lay.pages[p].rows   … [{key（正解表にない行は null）, label, q, x, y, bubbles: [{v, cx, cy}]}]（単位 mm、用紙の左上が原点）
 *   lay.pages[p].draw   … 作図の部品 [{t: "rect"|"line"|"text"|"ell"|"path", …}]（marksheet.html がこれを SVG にする）
 *   HSSheet.markers / HSSheet.idCells() / HSSheet.encode(J, p) / HSSheet.decode(bits)
 * 座標を変えると、印刷ずみの用紙は読めなくなる（変えるときは VERSION を上げる）。
 */
(function () {
  "use strict";
  var PAGE = {w: 297, h: 210};
  var MK = 4.5;
  var MARKERS = [{x: 7.5, y: 7.5}, {x: 290.3, y: 15}, {x: 290.3, y: 202.3}, {x: 7.5, y: 202.3}];   // 左上・右上・右下・左下
  var ID = {x0: 13.4, y0: 191.2, pitch: 3.0, size: 2.2, cols: 10, n: 20};   // 科目の印（2段×10）
  var WHITE_Y = 197.7;
  var VERSION = 1;
  var SIDS = ["math1a", "math2bc", "kokugo", "eng_r", "eng_l", "phys", "chem", "bio", "earth", "phys_basic", "chem_basic",
              "bio_basic", "earth_basic", "info1", "geo", "jhist", "whist", "ethics", "polieco",
              // 2021〜2024 の旧課程の地歴公民（印の番号は並び順なので、ここより前は動かさず、末尾に足す）
              "chiri_a", "chiri_b", "nihonshi_a", "nihonshi_b", "sekaishi_a", "sekaishi_b", "gensha", "rinri", "seikei", "rinsei"];
  var KANA30 = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホ".split("");
  // インクの色（見本の画像の画素から取った）。line＝線と見出し、soft＝丸の中の文字・矢印、strong＝題・大きな面の番号
  var INKS = {
    brown: {line: "#9c8f7b", soft: "#b9ab94", strong: "#8a7c66"},
    green: {line: "#9cc94e", soft: "#bcd98a", strong: "#8cc63f"},
  };

  function idCells() {
    var out = [];
    for (var i = 0; i < ID.n; i++) out.push({x: ID.x0 + ID.pitch * (i % ID.cols) + ID.size / 2, y: ID.y0 + (i >= ID.cols ? 3.4 : 0) + ID.size / 2});
    return out;
  }
  // データ 12 ビット＝年度-2020（4）・科目（5）・本試/追試（1）・面（2）、確かめ 5 ビット。先頭と最後は黒、最後から2つめは白
  function check(d) { return (d * 37 + 11 + VERSION * 3) % 31; }
  function encode(J, page) {
    var s = SIDS.indexOf(J.sid);
    if (s < 0) throw new Error("科目の番号がありません: " + J.sid);
    var d = ((J.year - 2020) & 15) << 8 | s << 3 | (J.kind === "追試験" ? 1 : 0) << 2 | (page & 3);
    var c = check(d), bits = [1];
    for (var i = 11; i >= 0; i--) bits.push(d >> i & 1);
    for (var j = 4; j >= 0; j--) bits.push(c >> j & 1);
    bits.push(0, 1);
    return bits;
  }
  function decode(bits) {
    if (!bits || bits.length !== ID.n || !bits[0] || bits[18] || !bits[19]) return null;
    var d = 0, c = 0, i;
    for (i = 1; i <= 12; i++) d = d << 1 | bits[i];
    for (i = 13; i <= 17; i++) c = c << 1 | bits[i];
    if (check(d) !== c) return null;
    var s = d >> 3 & 31;
    if (s >= SIDS.length) return null;
    return {year: 2020 + (d >> 8 & 15), sid: SIDS[s], kind: (d >> 2 & 1) ? "追試験" : "本試験", page: d & 3};
  }
  function glyph(v) { return v === "-" ? "−" : v; }

  // ------------------------------------------------ 作図の部品
  function Pen(ink) {
    var d = [];
    var p = {
      d: d, ink: ink,
      rect: function (x, y, w, h, o) { o = o || {}; d.push({t: "rect", x: x, y: y, w: w, h: h, fill: o.fill || "none", stroke: o.stroke === undefined ? ink.line : o.stroke, sw: o.sw || 0.25, rx: o.rx || 0}); },
      line: function (x1, y1, x2, y2, o) { o = o || {}; d.push({t: "line", x1: x1, y1: y1, x2: x2, y2: y2, stroke: o.stroke || ink.line, sw: o.sw || 0.2}); },
      text: function (x, y, s, o) { o = o || {}; d.push({t: "text", x: x, y: y, s: s, size: o.size || 2.4, fill: o.fill || ink.line, anchor: o.anchor || "start", bold: !!o.bold, ls: o.ls || 0}); },
      ell: function (cx, cy, rx, ry, o) { o = o || {}; d.push({t: "ell", cx: cx, cy: cy, rx: rx, ry: ry, fill: o.fill || "#fff", stroke: o.stroke || ink.line, sw: o.sw || 0.2}); },
      path: function (s, o) { o = o || {}; d.push({t: "path", d: s, fill: o.fill || "none", stroke: o.stroke || "none", sw: o.sw || 0.25}); },
    };
    // 丸の中に記号（縦長の楕円）
    p.bubble = function (cx, cy, v, B) { p.ell(cx, cy, B.rx, B.ry, {sw: 0.18}); p.text(cx, cy + 0.75, glyph(v), {size: 2.0, fill: ink.soft, anchor: "middle"}); };
    // 番号つきの吹き出し（①②③）
    p.callout = function (num, x, y, w, h, lines) {
      p.text(x - 1.2, y + h / 2 + 1.7, num, {size: 4.6, fill: "#222", anchor: "end"});
      p.rect(x, y, w, h, {rx: 1.6, sw: 0.3});
      lines.forEach(function (ln, i) { p.text(x + 1.6, y + 3.4 + i * 3.1, ln, {size: 2.45, fill: ink.line}); });
    };
    p.arrowDown = function (cx, y, len) {
      var w = 2.4, hw = 4.4, hh = 2.6;
      p.path("M" + (cx - w / 2) + " " + y + "h" + w + "v" + (len - hh) + "h" + (hw - w) / 2 + "l" + (-hw / 2) + " " + hh + "l" + (-hw / 2) + " " + (-hh) + "h" + (hw - w) / 2 + "z", {fill: ink.strong});
    };
    p.arrowRight = function (x, cy, len) {
      var w = 2.4, hw = 5, hh = 3;
      p.path("M" + x + " " + (cy - w / 2) + "h" + (len - hh) + "v" + (-(hw - w) / 2) + "l" + hh + " " + hw / 2 + "l" + (-hh) + " " + hw / 2 + "v" + (-(hw - w) / 2) + "h" + (-(len - hh)) + "z", {fill: ink.soft});
    };
    // 小さな四角の印（本物の用紙にある、チェック欄の小さな四角）
    p.check = function (x, y, label) {
      p.rect(x, y, 7, 7, {stroke: "#111", sw: 0.45});
      p.text(x + 3.5, y + 1.9, label || "チェック欄", {size: 1.0, fill: ink.line, anchor: "middle"});
      p.line(x + 1.2, y + 5.6, x + 5.6, y + 3.4, {stroke: ink.soft, sw: 0.15});
    };
    return p;
  }

  // 左の列：マーク例・①・受験番号欄・②・氏名欄（数学②の第1面の寸法を基準に、全科目で同じ）
  function leftColumn(P) {
    P.text(13.7, 9.6, "マーク例", {size: 2.3});
    P.rect(13.7, 11, 25, 8.2, {sw: 0.3});
    P.line(13.7, 14.2, 38.7, 14.2); P.line(22.7, 11, 22.7, 19.2);
    P.text(18.2, 13.4, "良い例", {size: 2.1, anchor: "middle"}); P.text(30.7, 13.4, "悪い例", {size: 2.1, anchor: "middle"});
    P.ell(18.2, 16.7, 1.3, 1.8, {fill: "#111", stroke: "#111"});
    [25.2, 28.4, 31.6, 34.8].forEach(function (x, i) {
      P.ell(x, 16.7, 1.3, 1.8, {sw: 0.2});
      if (i === 0) P.ell(x, 16.9, 0.35, 0.35, {fill: "#111", stroke: "#111"});
      if (i === 1) { P.line(x - 0.9, 15.4, x + 0.9, 18, {stroke: "#111", sw: 0.3}); P.line(x + 0.9, 15.4, x - 0.9, 18, {stroke: "#111", sw: 0.3}); }
      if (i === 2) P.path("M" + (x - 1.3) + " 16.4a1.3 1.5 0 0 1 2.6 0z", {fill: "#111"});
      if (i === 3) P.ell(x, 16.7, 0.75, 1.3, {sw: 0.35, stroke: "#111"});
    });
    P.callout("①", 16.5, 22.8, 39.5, 10.4, ["受験番号を記入し、その下", "のマーク欄にマークしなさ", "い。"]);
    P.arrowDown(33.8, 34.3, 7.2);
    // 受験番号欄
    var x0 = 11.3, y0 = 44.1, cw = 9, heads = ["千位", "百位", "十位", "一位", "英字"], H = 6.85 + 3.65 + 8.9 + 5.48 * 11 + 1.5;
    P.rect(x0, y0, 45, H, {stroke: "#111", sw: 0.6});
    P.text(x0 + 22.5, y0 + 4.6, "受 験 番 号 欄", {size: 2.8, anchor: "middle", ls: 0.4});
    P.line(x0, y0 + 6.85, x0 + 45, y0 + 6.85, {sw: 0.25});
    P.line(x0, y0 + 10.5, x0 + 45, y0 + 10.5); P.line(x0, y0 + 19.4, x0 + 45, y0 + 19.4);
    heads.forEach(function (h, i) {
      P.text(x0 + cw * i + cw / 2, y0 + 9.6, h, {size: 2.2, anchor: "middle"});
      if (i) P.line(x0 + cw * i, y0 + 6.85, x0 + cw * i, y0 + H, {sw: 0.2});
    });
    var EN = "ABCHKMRUXYZ".split(""), B = {rx: 1.25, ry: 1.85};
    for (var r = 0; r < 11; r++) {
      var cy = y0 + 19.4 + 3.4 + r * 5.48;
      for (var c = 0; c < 5; c++) {
        var cx = x0 + cw * c + cw / 2, v;
        if (c === 4) { v = EN[r]; P.text(x0 + 45 + 2.2, cy + 0.7, EN[r], {size: 1.8, anchor: "middle"}); }
        else if (r === 10) v = null;
        else if (c === 0) v = r === 0 ? null : String(r);
        else v = String(r);
        if (v === null) P.text(cx, cy + 0.7, "−", {size: 2.2, anchor: "middle"});
        else P.bubble(cx, cy, v, B);
      }
    }
    P.check(49.3, 126.3, "受験番号チェック欄");
    P.callout("②", 16.5, 136.3, 39.5, 7.2, ["氏名・フリガナ，試験場コード", "を記入しなさい。"]);
    P.arrowDown(33.8, 144.6, 7.2);
    // 氏名欄
    var nx = 8.6, ny = 156.1;
    P.rect(nx, ny, 45, 32.3, {stroke: "#111", sw: 0.6});
    P.rect(nx + 1, ny + 1, 43, 6.5, {sw: 0.2}); P.text(nx + 2, ny + 5.4, "フリガナ", {size: 2.2}); P.line(nx + 11, ny + 1, nx + 11, ny + 7.5);
    P.rect(nx + 1, ny + 8.3, 43, 11.2, {sw: 0.2}); P.text(nx + 2, ny + 15.2, "氏　名", {size: 2.4}); P.line(nx + 11, ny + 8.3, nx + 11, ny + 19.5);
    P.rect(nx + 1, ny + 20.3, 43, 11, {sw: 0.2}); P.text(nx + 2, ny + 25.2, "試験場", {size: 2.2}); P.text(nx + 2, ny + 29.4, "コード", {size: 2.2});
    ["十万位", "万位", "千位", "百位", "十位", "一位"].forEach(function (h, i) {
      var x = nx + 11 + i * 5.5;
      P.line(x, ny + 20.3, x, ny + 31.3, {sw: 0.2});
      P.text(x + 2.75, ny + 22.3, h, {size: 1.3, anchor: "middle"});
    });
    P.line(nx + 11, ny + 23.1, nx + 44, ny + 23.1, {sw: 0.15});
    P.check(46.6, 189.6, "氏名チェック欄");
  }
  function titleBlock(P, title, x, y, notes, nx, ny, anchor) {
    P.text(x, y, title, {size: 5.2, fill: P.ink.strong, bold: true, anchor: anchor || "end", ls: 0.9});
    P.text(nx, ny, "注意事項", {size: 2.3});
    notes.forEach(function (n, i) { P.text(nx, ny + 3.6 + i * 3.4, (i + 1) + "　" + n, {size: 2.3}); });
  }
  function frame(P) {
    // 外枠：右上の角を斜めに切る
    P.path("M3 3H284L294 13V207H3Z", {stroke: P.ink.line, sw: 0.35});
    // 左端の帯（本物のタイミングマークに似せた飾り。読み取りには使わない）
    [[41, 81], [100, 103.5], [161, 201]].forEach(function (b) { P.rect(3, b[0], 1.5, b[1] - b[0], {fill: "#111", stroke: "none"}); });
  }
  function bigFace(P, s) { P.text(272.5, 41, s, {size: 38, fill: P.ink.strong, bold: true, anchor: "middle"}); }

  // 番号の列（理科・地歴公民・国語・英語）：解答番号の欄＋記号の並び
  function numColumn(P, x, y, o, rowsOut, keyset, col) {
    var hH = 9.2, w = o.lw + o.pitch * o.choices.length + 1.2, n = o.nums.length;
    P.rect(x, y, w, hH + o.rh * n, {sw: 0.3});
    P.line(x + o.lw, y, x + o.lw, y + hH + o.rh * n, {sw: 0.25});
    P.line(x + o.lw, y + 4.8, x + w, y + 4.8, {sw: 0.2});
    P.line(x, y + hH, x + w, y + hH, {sw: 0.3});
    P.text(x + o.lw / 2, y + 3.9, "解答", {size: 1.9, anchor: "middle"}); P.text(x + o.lw / 2, y + 7.2, "番号", {size: 1.9, anchor: "middle"});
    var bx = x + o.lw + 0.6;
    P.text(bx + (w - o.lw) / 2, y + 3.7, "解　　答　　欄", {size: 2.6, anchor: "middle"});
    o.choices.forEach(function (c, i) { P.text(bx + o.pitch * (i + 0.5), y + 8.2, glyph(c), {size: 2.3, anchor: "middle"}); });
    o.nums.forEach(function (num, r) {
      var cy = y + hH + o.rh * (r + 0.5);
      if (r && (o.rh > 7 || r % 5 === 0)) P.line(x, y + hH + o.rh * r, x + w, y + hH + o.rh * r, {sw: r % 5 === 0 && o.rh <= 7 ? 0.3 : 0.15});
      P.text(x + o.lw / 2, cy + 0.8, String(num), {size: o.rh > 7 ? 2.4 : 2.3, anchor: "middle"});
      var key = keyset[String(num)] ? String(num) : null;
      rowsOut.push({key: key, label: String(num), q: key ? keyset[String(num)] : 0, x: x, y: cy, col: col,
        bubbles: o.choices.map(function (v, i) { var cx = bx + o.pitch * (i + 0.5); P.bubble(cx, cy, v, o.B); return {v: v, i: i, cx: cx, cy: cy}; })});
    });
  }
  // 数学・情報の大問の欄：大きな番号の枠＋ア〜ホの30行
  function kanaPanel(P, x, y, q, o, rowsOut, keyset) {
    var w = o.lw + o.pitch * o.choices.length + 1.2, hH = 10, n = 30;
    P.rect(x, y, w, hH + o.rh * n, {sw: 0.3});
    P.rect(x - 1.6, y - 0.1, o.lw + 1.6, hH, {fill: "#fff", stroke: P.ink.strong, sw: 0.5});
    P.text(x - 1.6 + (o.lw + 1.6) / 2, y + 8.3, String(q), {size: 9, fill: P.ink.strong, bold: true, anchor: "middle"});
    P.line(x + o.lw, y, x + o.lw, y + hH + o.rh * n, {sw: 0.25});
    P.line(x + o.lw, y + 5.4, x + w, y + 5.4, {sw: 0.2});
    P.line(x, y + hH, x + w, y + hH, {sw: 0.3});
    var bx = x + o.lw + 0.6;
    P.text(bx + (w - o.lw) / 2, y + 4.1, "解　　　答　　　欄", {size: 2.8, anchor: "middle"});
    o.choices.forEach(function (c, i) { P.text(bx + o.pitch * (i + 0.5), y + 9.1, glyph(c), {size: 2.4, anchor: "middle"}); });
    KANA30.forEach(function (k, r) {
      var cy = y + hH + o.rh * (r + 0.5);
      if (r) P.line(x, y + hH + o.rh * r, x + w, y + hH + o.rh * r, {sw: r % 5 === 0 ? 0.3 : 0.1});
      P.text(x + o.lw / 2, cy + 0.85, k, {size: 2.4, anchor: "middle"});
      var key = keyset[q + "-" + k] ? q + "-" + k : null;
      rowsOut.push({key: key, label: k, q: q, x: x, y: cy, col: q,
        bubbles: o.choices.map(function (v, i) { var cx = bx + o.pitch * (i + 0.5); P.bubble(cx, cy, v, o.B); return {v: v, i: i, cx: cx, cy: cy}; })});
    });
  }
  function subjectBox(P, x, y, w, h, title, items) {
    P.rect(x, y, w, h, {stroke: "#111", sw: 0.6});
    P.text(x + w / 2, y + 5, title, {size: 2.6, anchor: "middle", ls: 0.5});
    var ih = (h - 9) / items.length;
    items.forEach(function (it, i) {
      var yy = y + 7.5 + i * ih;
      P.rect(x + 2, yy, w - 4, ih - 1.5, {sw: 0.25});
      it.split("\n").forEach(function (ln, j, a) { P.text(x + 4, yy + (ih - 1.5) / 2 + 0.9 + (j - (a.length - 1) / 2) * 3, ln, {size: 2.4}); });
      P.ell(x + w - 6, yy + (ih - 1.5) / 2, 1.3, 1.8, {sw: 0.2});
    });
  }

  // ------------------------------------------------ 科目ごとの用紙
  var SCI = {phys: 1, chem: 1, bio: 1, earth: 1}, BASIC = {phys_basic: 1, chem_basic: 1, bio_basic: 1, earth_basic: 1};
  var SOC = {geo: 1, jhist: 1, whist: 1, ethics: 1, polieco: 1};
  var SOC_OLD = {chiri_a: 1, chiri_b: 1, nihonshi_a: 1, nihonshi_b: 1, sekaishi_a: 1, sekaishi_b: 1, gensha: 1, rinri: 1, seikei: 1, rinsei: 1};
  var NOTE_FIX = ["訂正は，消しゴムできれいに消し，消しくずを残してはいけません。", "所定欄以外にはマークしたり，記入したりしてはいけません。", "汚したり，折りまげたりしてはいけません。"];
  function range(a, b) { var o = []; for (var i = a; i <= b; i++) o.push(i); return o; }
  function ext(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }

  function build(J) {
    var keyset = {};
    J.keys.forEach(function (k) { keyset[k.k] = k.q; });
    var sid = J.sid, pages = [];
    var B = {rx: 1.4, ry: 1.95};
    function page(ink, face, drawLeft) {
      var P = Pen(INKS[ink]); frame(P); if (drawLeft) leftColumn(P);
      var pg = {rows: [], draw: P.d, face: face}; pages.push(pg); return {P: P, pg: pg};
    }
    if (sid === "math1a" || sid === "math2bc" || sid === "info1") {
      var info = sid === "info1", m2 = sid === "math2bc";
      var o = {lw: 5.2, pitch: info ? 4.65 : 4.8, rh: 5.05, B: B, choices: (info ? "0123456789abcdef" : "-0123456789").split("")};
      var name = info ? "情報" : m2 ? "数学②" : "数学①";
      var old = !info && J.year <= 2024;   // 旧課程の数学①②は大問5つ
      var faces = old ? [[1, 2], [3, 4, 5]] : m2 ? [[1, 2, 3], [4, 5, 6, 7]] : [[1, 2], [3, 4]];
      var qs = J.qs.map(function (x) { return x.q; });
      var pw = o.lw + o.pitch * o.choices.length + 1.2;
      faces.forEach(function (qq, fi) {
        if (!qq.some(function (q) { return qs.indexOf(q) >= 0; })) return;
        var t = page("brown", fi + 1, fi === 0), P = t.P;
        var sel = m2 || old ? ["選択問題は，選択した問題番号の解答欄に解答しなさい。"] : [];
        var notes = fi === 0 ? ["問題番号 " + faces[1].join("・") + " の解答欄は，この用紙の第2面にあります。"].concat(sel, NOTE_FIX) : sel.concat(NOTE_FIX);
        titleBlock(P, name + "解答用紙・第" + (fi + 1) + "面", 282, 11.5, notes, fi === 0 ? 189 : 20, 15.5, "end");
        var xs;
        if (fi === 0) xs = (qq.length === 3 ? [134.05, 209.55, 284.75] : [133.6, 241.1]).map(function (r) { return r - pw; });
        else {   // 第2面：左の欄が無いので、大問の欄を横に並べる
          var gap = qq.length === 4 ? 7.5 : 30, tot = qq.length * pw + (qq.length - 1) * gap, x0 = Math.min(284.75 - tot, 20 + (264.75 - tot) / 2);
          xs = qq.map(function (_, i) { return x0 + i * (pw + gap); });
        }
        if (fi === 0 && sid === "math1a") {   // 数学① の解答科目欄
          P.callout("③", 72.4, 9.2, 30.5, 26.8, ["・1科目だけマーク", "　しなさい。", "・解答科目欄が無", "　マーク又は複数", "　マークの場合は，", "　0点となります。"]);
          P.arrowRight(103.6, 22.6, 6.4);
          P.rect(111.3, 7.4, 22.3, 31, {stroke: "#111", sw: 0.6});
          P.text(122.45, 11.2, "解答科目欄", {size: 2.4, anchor: "middle"});
          [["数学Ⅰ，", "数学Ａ"], ["数学Ⅰ"]].forEach(function (lb, i) {
            var bx = 113 + i * 10.4;
            P.rect(bx, 13, 8.6, 23.6, {sw: 0.25});
            lb.forEach(function (s, j) { P.text(bx + 4.3, 17.6 + j * 4.8, s, {size: 2.2, anchor: "middle"}); });
            P.ell(bx + 4.3, 32.4, 1.3, 1.8, {sw: 0.2});
          });
          P.check(135.3, 30.6, "解答科目チェック欄");
        }
        qq.forEach(function (q, i) { kanaPanel(P, xs[i], 40.9, q, o, t.pg.rows, keyset); });
      });
    } else if (SCI[sid] || BASIC[sid]) {
      var oS = {lw: 8.2, pitch: 4.95, rh: 5.05, B: B, choices: "1234567890ab".split("")};
      if (SCI[sid]) {
        var t1 = page("green", 1, true), P1 = t1.P;
        titleBlock(P1, "理　科（第１解答科目）解答用紙・第１面", 238, 13.2, NOTE_FIX, 140, 20.5, "end");
        bigFace(P1, "1");
        P1.callout("③", 68.5, 13, 58, 13.6, ["・1科目だけマークしなさい。", "・第1解答科目欄が無マーク又は複数", "　マークの場合は，0点となることがあります。"]);
        P1.arrowDown(97.5, 27.6, 7.4);
        subjectBox(P1, 67.6, 36.4, 52.4, 70.6, "第 1 解 答 科 目 欄", ["物理基礎／化学基礎／\n生物基礎／地学基礎", "物　　　　　理", "化　　　　　学", "生　　　　　物", "地　　　　　学"]);
        P1.check(110.6, 108.6, "解答科目チェック欄");
        P1.arrowRight(120.8, 49.8, 17.5);
        P1.rect(139.2, 45.6, 146, 10.6, {rx: 1.6, sw: 0.3});
        P1.text(141, 49.6, "・『物理基礎／化学基礎／生物基礎／地学基礎』の解答欄は，この用紙の第2面にあります。", {size: 2.3, fill: "#333"});
        P1.text(141, 53.6, "・左にある第1解答科目欄にマークしてから，第2面に移りなさい。", {size: 2.3, fill: "#333"});
        P1.path("M120.8 66H129V100", {stroke: INKS.green.soft, sw: 2.2}); P1.arrowRight(126.5, 82, 14);
        numColumn(P1, 141.6, 66.6, ext(oS, {nums: range(1, 25)}), t1.pg.rows, keyset, 1);
        numColumn(P1, 216.6, 66.6, ext(oS, {nums: range(26, 50)}), t1.pg.rows, keyset, 2);
      } else {
        var t2 = page("green", 2, false), P2 = t2.P;
        P2.text(150, 13.2, "理　科（第１解答科目）解答用紙・第２面", {size: 5.2, fill: INKS.green.strong, bold: true, anchor: "middle", ls: 0.9});
        bigFace(P2, "1");
        P2.text(14, 19.2, "注意事項", {size: 2.3});
        ["1　『物理基礎／化学基礎／生物基礎／地学基礎』を解答する場合は，第1面にある第1解答科目欄と，", "　　第2面にある2つの出題範囲欄の両方にマークしなさい。", "2　左右の解答欄で同一の出題範囲を解答してはいけません。", "3　" + NOTE_FIX[0]].forEach(function (s, i) {
          P2.text(14, 22.6 + i * 3.3, s, {size: 2.3});
        });
        // 旧課程（2021〜2024）の理科基礎は解答番号が 1 から。新課程は 101 から
        var from = J.keys.some(function (k) { return +k.k >= 101; }) ? 101 : 1;
        P2.text(20, 40.6, "下の解答欄は，両方とも『物理基礎／化学基礎／生物基礎／地学基礎』の解答欄です。", {size: 2.8, fill: "#222", bold: true});
        [{x: 21.3, n: "④"}, {x: 155.3, n: "⑤"}].forEach(function (pn, i) {
          P2.rect(pn.x, 43.6, 128, 159.4, {sw: 0.3});
          P2.callout(pn.n, pn.x + 7, 46.2, 68, 7.4, ["・下の解答欄で解答する出題範囲を，1つだけマークしなさい。"]);
          P2.arrowDown(pn.x + 25, 54.6, 7);
          subjectBox(P2, pn.x + 6.4, 63.4, 37, 46, "出題範囲欄", ["物理基礎", "化学基礎", "生物基礎", "地学基礎"]);
          P2.check(pn.x + 36.4, 111.4, "出題範囲チェック欄");
          numColumn(P2, pn.x + 51.3, 65.8, ext(oS, {nums: range(from, from + 24)}), i === 0 ? t2.pg.rows : [], i === 0 ? keyset : {}, i + 1);
        });
      }
    } else if (SOC[sid] || SOC_OLD[sid]) {
      var oldSoc = !!SOC_OLD[sid];
      var oG = {lw: 8.2, pitch: 4.55, rh: 9.95, B: B, choices: "123456789".split("")};
      var t3 = page("green", 1, true), P3 = t3.P;
      titleBlock(P3, "地理歴史，公民（第１解答科目）解答用紙・第１面", 248, 13.2, ["２科目を受験する場合に選択できない組合せは，問題冊子の表紙に記載しています。"].concat(NOTE_FIX), 140, 20, "end");
      bigFace(P3, "1");
      P3.callout("③", 68.5, 12.6, 57, 14.2, ["・1科目だけマークしなさい。", "・第1解答科目欄が無マーク又は複数", "　マークの場合は，0点となることがあります。"]);
      P3.arrowDown(97, 28, 7.4);
      subjectBox(P3, 68.6, 36.8, 58.3, 82.6, "第 1 解 答 科 目 欄", oldSoc
        ? ["世界史Ａ", "世界史Ｂ", "日本史Ａ", "日本史Ｂ", "地理Ａ", "地理Ｂ", "現代社会", "倫　理", "政治・経済", "倫理，政治・経済"]
        : ["地理総合／歴史総合／公共", "地理総合，地理探究", "歴史総合，日本史探究", "歴史総合，世界史探究", "公　共，倫　理", "公　共，政治・経済"]);
      P3.check(117.6, 121.4, "解答科目チェック欄");
      if (!oldSoc) {   // 第2面への案内は新課程だけ
      P3.arrowRight(127, 52, 37);
      P3.rect(165.4, 46.6, 119.5, 10.6, {rx: 1.6, sw: 0.3});
      P3.text(167, 50.6, "・『地理総合／歴史総合／公共』の解答欄は，この用紙の第2面にあります。", {size: 2.3, fill: "#333"});
      P3.text(167, 54.6, "・左にある第1解答科目欄にマークしてから，第2面に移りなさい。", {size: 2.3, fill: "#333"});
      P3.path("M127 64H131.5V112", {stroke: INKS.green.soft, sw: 2.2}); P3.arrowRight(129.4, 88, 6.4);
      }
      [136.4, 185.4, 234.4].forEach(function (x, i) { numColumn(P3, x, 64.6, ext(oG, {nums: range(1 + i * 13, 13 + i * 13)}), t3.pg.rows, keyset, i + 1); });
    } else if (sid === "kokugo") {
      var oK = {lw: 7.6, pitch: 4.35, rh: 9.9, B: B, choices: "123456789".split("")};
      var t4 = page("brown", 1, true), P4 = t4.P;
      titleBlock(P4, "国　語　解　答　用　紙", 246, 13.2, NOTE_FIX, 166, 24, "end");
      [72.2, 120.4, 168.6, 216.8].forEach(function (x, i) { numColumn(P4, x, 62.2, ext(oK, {nums: range(1 + i * 13, 13 + i * 13)}), t4.pg.rows, keyset, i + 1); });
    } else if (sid === "eng_r") {
      var oR = {lw: 7.6, pitch: 4.4, rh: 5.0, B: B, choices: "123456789".split("")};
      var t5 = page("brown", 1, true), P5 = t5.P;
      titleBlock(P5, "外　国　語　解　答　用　紙", 264, 13.2, NOTE_FIX, 170, 24, "end");
      P5.callout("③", 64.4, 6.4, 76.4, 12.4, ["・1科目だけマークしなさい。", "・解答科目欄が無マーク又は複数マークの場合は，", "　0点となることがあります。"]);
      P5.arrowDown(102, 19.2, 5.2);
      P5.rect(62.4, 24.6, 79.2, 36.4, {stroke: "#111", sw: 0.6});
      P5.text(102, 29, "解　答　科　目　欄", {size: 2.6, anchor: "middle"});
      [["英語", "(リーディング)"], ["ドイツ語"], ["フランス語"], ["中国語"], ["韓国語"]].forEach(function (lb, i) {
        var bx = 64.4 + i * 15.2;
        P5.rect(bx, 31, 13.6, 28.4, {sw: 0.25});
        lb.forEach(function (s, j) { P5.text(bx + 6.8, 36 + j * 4.2, s, {size: s.length > 5 ? 1.7 : 2.3, anchor: "middle"}); });
        P5.ell(bx + 6.8, 54.6, 1.3, 1.8, {sw: 0.2});
      });
      P5.check(143.8, 52.4, "解答科目チェック欄");
      [72.3, 151.9, 231.5].forEach(function (x, i) { numColumn(P5, x, 66.6, ext(oR, {nums: range(1 + i * 25, 25 + i * 25)}), t5.pg.rows, keyset, i + 1); });
    } else if (sid === "eng_l") {
      var oL = {lw: 7.6, pitch: 4.1, rh: 4.95, B: B, choices: "123456".split("")};
      var t6 = page("brown", 1, true), P6 = t6.P;
      P6.text(170, 13.2, "英語（リスニング）解答用紙", {size: 5.2, fill: INKS.brown.strong, bold: true, anchor: "middle", ls: 0.6});
      P6.rect(249.5, 6.4, 19.5, 8.6, {sw: 0.35}); P6.text(259.25, 12.2, "表　面", {size: 3, anchor: "middle"});
      P6.text(162.6, 24.6, "注意事項", {size: 2.3});
      NOTE_FIX.concat(["音声の停止等の IC プレーヤーの不具合や，問題冊子の異常で解答に支障がある場合は，", "　ためらわずに黙って手を高く挙げなさい。"]).forEach(function (s, i) { P6.text(162.6, 28.2 + i * 3.4, (i < 4 ? (i + 1) + "　" : "　") + s, {size: 2.2}); });
      numColumn(P6, 80.2, 54.8, ext(oL, {nums: range(1, 20)}), t6.pg.rows, keyset, 1);
      numColumn(P6, 119.2, 54.8, ext(oL, {nums: range(21, 37)}), t6.pg.rows, keyset, 2);
      P6.rect(161.8, 97, 105.7, 99.6, {rx: 5, sw: 0.4});
      P6.rect(166, 103, 97.5, 7.6, {sw: 0.3}); P6.text(168, 108, "「解答はじめ」の指示があったら，次の手順で操作すること。", {size: 2.6, fill: "#333"});
      P6.text(214.6, 121, "解答開始時の操作手順", {size: 3.4, anchor: "middle", bold: true});
      ["1　イヤホンの左右を確認しながら，耳に付ける。", "2　「スライドカバー」を上方向に移動させる。", "3　「再生ボタン」を「作動中ランプ」が光るまで長く押し続ける。"].forEach(function (s, i) { P6.text(168, 130 + i * 15, s, {size: 2.5, fill: "#333"}); });
      P6.rect(170, 184, 89, 7.2, {sw: 0.3}); P6.text(214.6, 189, "以後は，問題音声の進行に従って，解答しなさい。", {size: 2.6, anchor: "middle", fill: "#333"});
    } else throw new Error("この科目の用紙はまだありません: " + sid);

    // どの面にも：四隅の目印・科目の印・「練習用」の表示
    pages.forEach(function (pg, p) {
      MARKERS.forEach(function (m) { pg.draw.push({t: "rect", x: m.x - MK / 2, y: m.y - MK / 2, w: MK, h: MK, fill: "#000", stroke: "none", sw: 0, rx: 0}); });
      var bits = encode(J, p);
      idCells().forEach(function (c, i) { if (bits[i]) pg.draw.push({t: "rect", x: c.x - ID.size / 2, y: c.y - ID.size / 2, w: ID.size, h: ID.size, fill: "#000", stroke: "none", sw: 0, rx: 0}); });
      pg.draw.push({t: "text", x: 13.4, y: 190.2, s: "練習用　" + J.year + " " + (J.kind || "本試験").replace("験", ""), size: 1.7, fill: "#555", anchor: "start", bold: false, ls: 0});
    });
    var first = pages[0].rows[0];
    return {page: PAGE, pages: pages, choices: first.bubbles.map(function (b) { return b.v; }),
            px: first.bubbles[1].cx - first.bubbles[0].cx, py: pages[0].rows[1].y - pages[0].rows[0].y, bw: B.rx * 2, bh: B.ry * 2,
            title: J.title, id: J.id};
  }

  window.HSSheet = {
    PAGE: PAGE, MK: MK, markers: MARKERS, ID: ID, WHITE_Y: WHITE_Y, SIDS: SIDS, INKS: INKS,
    idCells: idCells, encode: encode, decode: decode, build: build, glyph: glyph,
  };
})();
