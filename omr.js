/* 塗ったマークシートの写真から答えを読み取る（window.HSOmr）。
 * 本人の言葉（2026-12-02）：「紙に書き込んだものを認識する機能を作ればいいのか？PDF にして、ここに一致したからこのマークだってスキャンしていくもの」
 *   「（AI に写真を読ませる方式は）結構精度的にきついから、僕が作ったほうがいい」
 * 写真はどこにも送らず、このページの中（canvas）だけで読む。外部のライブラリは使わない。
 *
 * 使い方：
 *   HSOmr.read(file, J).then(function (res) { … })
 *     file … <input type="file"> の File（Blob・img・canvas・URL でもよい）
 *     J    … jikosaiten/answers/<試験id>.json の中身（用紙の並びは HSSheet.build(J) で決まる。sheet-layout.js が先に要る）
 *   res.ok が true のとき：
 *     res.page / res.pages … 何枚目か（0 から）／この科目の用紙の枚数
 *     res.answers … {解答のキー: 記号}（空きは入れない）
 *     res.flags   … {解答のキー: "double"（2つ以上塗られている）| "faint"（薄い・消し残り）| "blank"（空き）}
 *     res.overlay … 読んだ位置を写真に重ねた canvas（確かめ用）
 *   res.ok が false のとき：res.reason = "markers"（四隅が見つからない）| "id"（科目の点が読めない）| "other"（別の科目の用紙）| "load"、
 *     res.message に受験生向けの文、"other" なら res.code = {year, sid, kind, page}
 *
 * 手順：縮小 → 灰色 → 四隅の黒い四角（連結成分の大きさと四角らしさ）→ 4点から射影変換 → 科目の点を読む →
 *   行ごとに丸の枠に合わせて位置を少し直す → 丸の中の暗さを、その行のまわりの紙の白さと目印の黒さで 0〜1 にそろえる →
 *   記号ごとの「塗っていない丸」の暗さを引く → 行ごとに一番暗いものを答えにし、2つ塗り・薄い・空きに印を付ける。
 */
(function () {
  "use strict";
  var WORK = 2000, DET = 1000;

  // ------------------------------------------------ 画像を読む
  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      if (src instanceof HTMLCanvasElement || (window.ImageBitmap && src instanceof ImageBitmap)) { resolve(src); return; }
      if (src instanceof HTMLImageElement && src.complete && src.naturalWidth) { resolve(src); return; }
      var img = new Image(), url = null;
      img.onload = function () { if (url) setTimeout(function () { URL.revokeObjectURL(url); }, 0); resolve(img); };
      img.onerror = function () { if (url) URL.revokeObjectURL(url); reject(new Error("load")); };
      if (typeof src === "string") img.src = src;
      else if (src instanceof Blob) { url = URL.createObjectURL(src); img.src = url; }
      else if (src instanceof HTMLImageElement) img.src = src.src;
      else reject(new Error("load"));
    });
  }
  function dims(img) { return {w: img.naturalWidth || img.width, h: img.naturalHeight || img.height}; }
  function raster(img, maxDim) {
    var d = dims(img), k = Math.min(1, maxDim / Math.max(d.w, d.h));
    var w = Math.max(1, Math.round(d.w * k)), h = Math.max(1, Math.round(d.h * k));
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var x = c.getContext("2d", {willReadFrequently: true});
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(img, 0, 0, w, h);
    var px = x.getImageData(0, 0, w, h).data, n = w * h;
    // V＝色の成分のいちばん明るいもの（色のインクは明るく、鉛筆の黒は暗いまま＝印刷を薄くして鉛筆だけを測る）
    // M＝いちばん暗いもの（色のインクの線がよく見える＝丸の枠に位置を合わせるのに使う）
    var L = new Float32Array(n), V = new Float32Array(n), M = new Float32Array(n);
    for (var i = 0, j = 0; i < n; i++, j += 4) {
      V[i] = Math.max(px[j], px[j + 1], px[j + 2]); M[i] = Math.min(px[j], px[j + 1], px[j + 2]);
      L[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];
    }
    return {w: w, h: h, L: L, V: V, M: M, canvas: c, k: k};
  }

  // ------------------------------------------------ 四隅の目印を探す
  function components(D) {
    var w = D.w, h = D.h, L = D.L, n = w * h;
    // 局所の平均より十分暗い所を「黒」にする（明るさのむら・影に強くする）
    var I = new Float64Array((w + 1) * (h + 1));
    for (var y = 0; y < h; y++) {
      var row = 0;
      for (var x = 0; x < w; x++) { row += L[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; }
    }
    var r = Math.max(8, Math.round(Math.max(w, h) / 14)), bin = new Uint8Array(n);
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        var s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        var m = s / ((y1 - y0) * (x1 - x0)), v = L[y * w + x];
        if (v < m * 0.6 && v < m - 25) bin[y * w + x] = 1;
      }
    }
    var lab = new Int32Array(n), stack = new Int32Array(n), out = [], id = 0;
    for (var p = 0; p < n; p++) {
      if (!bin[p] || lab[p]) continue;
      id++;
      var top = 0, cnt = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, mnx = w, mny = h, mxx = 0, mxy = 0;
      stack[top++] = p; lab[p] = id;
      while (top) {
        var q = stack[--top], qx = q % w, qy = (q - qx) / w;
        cnt++; sx += qx; sy += qy; sxx += qx * qx; syy += qy * qy; sxy += qx * qy;
        if (qx < mnx) mnx = qx; if (qx > mxx) mxx = qx; if (qy < mny) mny = qy; if (qy > mxy) mxy = qy;
        if (qx > 0 && bin[q - 1] && !lab[q - 1]) { lab[q - 1] = id; stack[top++] = q - 1; }
        if (qx < w - 1 && bin[q + 1] && !lab[q + 1]) { lab[q + 1] = id; stack[top++] = q + 1; }
        if (qy > 0 && bin[q - w] && !lab[q - w]) { lab[q - w] = id; stack[top++] = q - w; }
        if (qy < h - 1 && bin[q + w] && !lab[q + w]) { lab[q + w] = id; stack[top++] = q + w; }
      }
      if (cnt < 30 || cnt > n * 0.02) continue;
      var mx = sx / cnt, my = sy / cnt, cxx = sxx / cnt - mx * mx, cyy = syy / cnt - my * my, cxy = sxy / cnt - mx * my;
      var tr = (cxx + cyy) / 2, dd = Math.sqrt(Math.max(0, (cxx - cyy) * (cxx - cyy) / 4 + cxy * cxy));
      var l1 = tr + dd, l2 = tr - dd;
      if (l2 <= 0) continue;
      var ratio = l2 / l1, solid = cnt / (12 * Math.sqrt(l1 * l2)), fill = cnt / ((mxx - mnx + 1) * (mxy - mny + 1));
      // 黒い四角：縦横の広がりが近い・中まで詰まっている
      if (ratio < 0.4 || solid < 0.78 || solid > 1.2 || fill < 0.45) continue;
      out.push({x: mx + 0.5, y: my + 0.5, a: cnt});
    }
    return out;
  }
  // 四隅の目印が作る四角形の広さ（mm²）
  function PAPER_A() { return Math.abs(quadArea(window.HSSheet.markers)); }
  function quadArea(p) {
    var s = 0;
    for (var i = 0; i < 4; i++) { var a = p[i], b = p[(i + 1) % 4]; s += a.x * b.y - b.x * a.y; }
    return s / 2;
  }
  function convex(p) {
    var sg = 0;
    for (var i = 0; i < 4; i++) {
      var a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4];
      var z = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (!sg) sg = Math.sign(z); else if (Math.sign(z) !== sg) return false;
    }
    return true;
  }
  // 候補から「四隅らしい4つ」の組を、四角形の広い順に並べる
  function markerSets(cands) {
    var cs = cands.slice().sort(function (a, b) { return b.a - a.a; }).slice(0, 18), sets = [];
    for (var i = 0; i < cs.length; i++) for (var j = i + 1; j < cs.length; j++) for (var k = j + 1; k < cs.length; k++) for (var l = k + 1; l < cs.length; l++) {
      var g = [cs[i], cs[j], cs[k], cs[l]];
      var amax = cs[i].a, amin = cs[l].a;
      if (amax > amin * 3.2) continue;
      var cx = (g[0].x + g[1].x + g[2].x + g[3].x) / 4, cy = (g[0].y + g[1].y + g[2].y + g[3].y) / 4;
      g.sort(function (a, b) { return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx); });   // 画面の上で時計回り
      if (!convex(g)) continue;
      var A = Math.abs(quadArea(g));
      // 目印の大きさと四角形の広さのつり合い（目印は一辺 8mm、四角形は 182×269mm）
      var side = Math.sqrt(A / PAPER_A()) * window.HSSheet.MK;
      if ((amax + amin) / 2 < side * side * 0.25 || (amax + amin) / 2 > side * side * 3) continue;
      sets.push({pts: g, A: A});
    }
    sets.sort(function (a, b) { return b.A - a.A; });
    return sets.slice(0, 40);
  }

  // ------------------------------------------------ 射影変換（用紙の mm → 写真の画素）
  function homography(src, dst) {
    var A = [], i;
    for (i = 0; i < 4; i++) {
      var x = src[i].x, y = src[i].y, u = dst[i].x, v = dst[i].y;
      A.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u]);
      A.push([0, 0, 0, x, y, 1, -x * v, -y * v, v]);
    }
    for (var c = 0; c < 8; c++) {
      var piv = c;
      for (var r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      var t = A[c]; A[c] = A[piv]; A[piv] = t;
      for (r = 0; r < 8; r++) {
        if (r === c) continue;
        var f = A[r][c] / A[c][c];
        for (var k = c; k < 9; k++) A[r][k] -= f * A[c][k];
      }
    }
    var h = [];
    for (i = 0; i < 8; i++) h.push(A[i][8] / A[i][i]);
    h.push(1);
    return h;
  }
  function mapPt(H, x, y) {
    var z = H[6] * x + H[7] * y + H[8];
    return {x: (H[0] * x + H[1] * y + H[2]) / z, y: (H[3] * x + H[4] * y + H[5]) / z};
  }
  function bil(img, ch, x, y) {
    var w = img.w, h = img.h;
    x -= 0.5; y -= 0.5;
    if (x < 0) x = 0; if (y < 0) y = 0; if (x > w - 1.001) x = w - 1.001; if (y > h - 1.001) y = h - 1.001;
    var x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return (ch[i] * (1 - fx) + ch[i + 1] * fx) * (1 - fy) + (ch[i + w] * (1 - fx) + ch[i + w + 1] * fx) * fy;
  }
  function at(img, ch, H, x, y) { var p = mapPt(H, x, y); return bil(img, ch, p.x, p.y); }
  function median(a) { if (!a.length) return 0; var s = a.slice().sort(function (x, y) { return x - y; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function pct(a, q) { var s = a.slice().sort(function (x, y) { return x - y; }); return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]; }
  function boxMean(img, ch, H, cx, cy, hw, hh, step) {
    var s = 0, n = 0;
    for (var y = -hh; y <= hh + 1e-9; y += step) for (var x = -hw; x <= hw + 1e-9; x += step) { s += at(img, ch, H, cx + x, cy + y); n++; }
    return s / n;
  }

  // 紙の白さの地図：明るさの「最大→最小」（閉じる処理）で、丸より小さい暗いもの（鉛筆の塗り・文字）だけを消す。
  // 影のふちのような大きな明暗はそのまま残るので、影の中の丸も、影の外の丸と同じものさしで測れる。
  function run1d(src, dst, n, stride, off, w, isMax) {
    // van Herk / Gil-Werman：窓の幅 w の最大（最小）を 1 画素あたり定数回で
    var g = new Float32Array(n), h = new Float32Array(n), r = w >> 1, i, k;
    for (i = 0; i < n; i++) {
      var v = src[off + i * stride];
      g[i] = (i % w === 0) ? v : (isMax ? Math.max(g[i - 1], v) : Math.min(g[i - 1], v));
    }
    for (i = n - 1; i >= 0; i--) {
      var u = src[off + i * stride];
      h[i] = (i === n - 1 || (i + 1) % w === 0) ? u : (isMax ? Math.max(h[i + 1], u) : Math.min(h[i + 1], u));
    }
    for (i = 0; i < n; i++) {
      var a = Math.max(0, i - r), b = Math.min(n - 1, i + r);
      k = isMax ? Math.max(h[a], g[b]) : Math.min(h[a], g[b]);
      if (b - a + 1 < w || Math.floor(a / w) === Math.floor(b / w)) {   // 窓が区切りをまたがないとき・端：そのまま数える
        k = src[off + a * stride];
        for (var j = a + 1; j <= b; j++) { var z = src[off + j * stride]; k = isMax ? Math.max(k, z) : Math.min(k, z); }
      }
      dst[off + i * stride] = k;
    }
  }
  function filt(ch, w, h, win, isMax) {
    var t = new Float32Array(w * h), o = new Float32Array(w * h), y, x;
    for (y = 0; y < h; y++) run1d(ch, t, w, 1, y * w, win, isMax);
    for (x = 0; x < w; x++) run1d(t, o, h, w, x, win, isMax);
    return o;
  }
  function closing(ch, w, h, win) { return filt(filt(ch, w, h, win, true), w, h, win, false); }

  // 科目・年度の点を読む
  function readId(img, H) {
    var S = window.HSSheet, I = S.ID;
    var whites = [];
    for (var x = I.x0; x <= I.x0 + I.pitch * (I.cols || I.n); x += 1.5) whites.push(at(img, img.L, H, x, S.WHITE_Y));
    var white = pct(whites, 0.7);
    var black = median(S.markers.map(function (m) { return boxMean(img, img.L, H, m.x, m.y, 1.3, 1.3, 0.65); }));
    if (white - black < 30) return null;
    var thr = (white + black) / 2;
    var bits = S.idCells().map(function (c) { return boxMean(img, img.L, H, c.x, c.y, I.size * 0.3, I.size * 0.3, I.size * 0.15) < thr ? 1 : 0; });
    var code = S.decode(bits);
    return code ? {code: code, white: white, black: black} : null;
  }

  // ------------------------------------------------ 丸を読む
  function ringPts(bw, bh) {
    var ring = [], out = [];
    for (var k = 0; k < 16; k++) {
      var t = k * Math.PI / 8, c = Math.cos(t), s = Math.sin(t);
      ring.push({x: c * bw / 2, y: s * bh / 2});
      out.push({x: c * (bw / 2 + 0.7), y: s * (bh / 2 + 0.35)});
    }
    return {ring: ring, out: out};
  }
  function innerPts(bw, bh) {
    var pts = [], rx = bw / 2 * 0.62, ry = bh / 2 * 0.66, st = 0.3;
    for (var y = -ry; y <= ry + 1e-9; y += st) for (var x = -rx; x <= rx + 1e-9; x += st) if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) pts.push({x: x, y: y});
    return pts;
  }
  // 行ごとに、丸の枠（印刷の線）にいちばん合うずれを探す（紙の反り・レンズのゆがみの分）
  function rowShift(img, H, row, RP) {
    var best = {dx: 0, dy: 0, s: -1e9}, base = 0;
    function score(dx, dy) {
      var s = 0;
      row.bubbles.forEach(function (b) {
        for (var k = 0; k < RP.ring.length; k++) {
          s += at(img, img.M, H, b.cx + dx + RP.out[k].x, b.cy + dy + RP.out[k].y) - at(img, img.M, H, b.cx + dx + RP.ring[k].x, b.cy + dy + RP.ring[k].y);
        }
      });
      return s / (row.bubbles.length * RP.ring.length);
    }
    var dx, dy, s;
    for (dy = -1.5; dy <= 1.5 + 1e-9; dy += 0.5) for (dx = -1.5; dx <= 1.5 + 1e-9; dx += 0.5) {
      s = score(dx, dy) - 0.6 * (Math.abs(dx) + Math.abs(dy));
      if (dx === 0 && dy === 0) base = s;
      if (s > best.s) best = {dx: dx, dy: dy, s: s};
    }
    var c = best;
    for (dy = c.dy - 0.25; dy <= c.dy + 0.25 + 1e-9; dy += 0.25) for (dx = c.dx - 0.25; dx <= c.dx + 0.25 + 1e-9; dx += 0.25) {
      s = score(dx, dy) - 0.6 * (Math.abs(dx) + Math.abs(dy));
      if (s > best.s) best = {dx: dx, dy: dy, s: s};
    }
    if (best.s - base < 0.8) return {dx: 0, dy: 0, s: base, weak: true};
    return best;
  }

  function readSheet(img, H, lay, page) {
    var S = window.HSSheet, P = lay.pages[page], RP = ringPts(lay.bw, lay.bh), IP = innerPts(lay.bw, lay.bh);
    // 位置の直し：行ごとに求め、同じ列の前後2行と合わせた中央値を使う（1行だけ外れた値に引っぱられない）
    var sh = P.rows.map(function (r) { return rowShift(img, H, r, RP); });
    var adj = P.rows.map(function (r, i) {
      var xs = [], ys = [];
      for (var j = Math.max(0, i - 2); j <= Math.min(P.rows.length - 1, i + 2); j++) {
        if (P.rows[j].col !== r.col || sh[j].weak) continue;
        xs.push(sh[j].dx); ys.push(sh[j].dy);
      }
      return xs.length ? {dx: median(xs), dy: median(ys)} : {dx: 0, dy: 0};
    });
    // 目印の黒さ（まわりの白との比）
    var blk = median(S.markers.map(function (m) {
      var ring = [];
      for (var t = -4.6; t <= 4.6; t += 0.7) { ring.push(at(img, img.V, H, m.x + t, m.y - 4.6), at(img, img.V, H, m.x + t, m.y + 4.6), at(img, img.V, H, m.x - 4.6, m.y + t), at(img, img.V, H, m.x + 4.6, m.y + t)); }
      var wv = pct(ring, 0.7), bv = boxMean(img, img.V, H, m.x, m.y, 1.4, 1.4, 0.35);
      return Math.max(0, 1 - bv / Math.max(1, wv));
    }));
    // 丸の中の暗さ（白さの地図との比。影やむらがあっても、その場所の紙の白さを 0 とする）
    var D = P.rows.map(function (r, i) {
      var o = adj[i];
      return r.bubbles.map(function (b) {
        var x0 = b.cx + o.dx, y0 = b.cy + o.dy, s = 0, wsum = 0;
        for (var k = 0; k < IP.length; k++) {
          var q = mapPt(H, x0 + IP[k].x, y0 + IP[k].y);
          s += bil(img, img.V, q.x, q.y); wsum += bil(img, img.Vbg, q.x, q.y);
        }
        return Math.max(0, 1 - s / Math.max(1, wsum));
      });
    });
    // 記号ごとの「塗っていない丸」の暗さ（印刷の文字・枠のぶん）＝ その記号の列の中央値
    var nch = lay.choices.length, base = [];
    // （全部の行で同じ記号を塗ったときに備えて、全体の中央値より少し上で頭打ちにする）
    var all = [];
    D.forEach(function (d) { all = all.concat(d); });
    var gmed = median(all);
    for (var c = 0; c < nch; c++) base.push(Math.min(median(D.map(function (d) { return d[c]; })), gmed + 0.06));
    var F = D.map(function (d) { return d.map(function (v, c) { return Math.max(0, (v - base[c]) / Math.max(0.15, blk - base[c])); }); });
    // しきい値は、この写真の「はっきり塗った丸」の濃さから決める
    var tops = F.map(function (f) { return Math.max.apply(null, f); });
    var strongs = tops.filter(function (t) { return t >= 0.3; });
    var m = strongs.length >= 3 ? median(strongs) : 0.7;
    var STRONG = Math.min(0.45, Math.max(0.3, 0.6 * m)), WEAK = Math.max(0.13, Math.min(0.2, 0.22 * m));
    var answers = {}, flags = {}, rows = [];
    P.rows.forEach(function (r, i) {
      var f = F[i], idx = f.map(function (_, k) { return k; }).sort(function (a, b) { return f[b] - f[a]; });
      var t1 = f[idx[0]], t2 = f[idx[1]], v = "", flag = "";
      if (t1 < WEAK) flag = "blank";
      else {
        v = lay.choices[idx[0]];
        if (t2 >= Math.max(STRONG * 0.75, 0.5 * t1)) flag = "double";
        else if (t1 < STRONG || t2 >= WEAK * 1.3) flag = "faint";
      }
      // 正解表にない行（用紙には刷ってあるが、この試験では使わない行）は答えに入れない
      if (r.key && v) answers[r.key] = v;
      if (r.key && flag) flags[r.key] = flag;
      rows.push({key: r.key, label: r.label, q: r.q, v: v, flag: flag, f: f.map(function (x) { return Math.round(x * 100) / 100; }), shift: adj[i]});
    });
    return {answers: answers, flags: flags, rows: rows, black: blk, base: base, strong: STRONG, weak: WEAK, typical: m};
  }

  // 確かめ用：読んだ位置を写真に重ねる（緑＝読んだ答え・橙＝確かめてほしい所）
  function overlay(img, H, lay, page, res) {
    var P = lay.pages[page], k = Math.min(1, 1100 / Math.max(img.w, img.h));
    var c = document.createElement("canvas"); c.width = Math.round(img.w * k); c.height = Math.round(img.h * k);
    var x = c.getContext("2d");
    x.drawImage(img.canvas, 0, 0, c.width, c.height);
    x.lineWidth = Math.max(2, c.width / 450);
    window.HSSheet.markers.forEach(function (m) { var p = mapPt(H, m.x, m.y); x.strokeStyle = "#1f8a70"; x.strokeRect(p.x * k - 8, p.y * k - 8, 16, 16); });
    P.rows.forEach(function (r, i) {
      var rr = res.rows[i], o = rr.shift;
      if (!r.key) return;
      if (rr.flag === "blank" || rr.flag) {
        var a = mapPt(H, r.bubbles[0].cx - lay.px / 2 + o.dx, r.y - lay.py / 2 + o.dy), b = mapPt(H, r.bubbles[r.bubbles.length - 1].cx + lay.px / 2 + o.dx, r.y + lay.py / 2 + o.dy);
        x.strokeStyle = rr.flag === "blank" ? "rgba(120,120,120,.8)" : "#e07b00";
        x.strokeRect(a.x * k, a.y * k, (b.x - a.x) * k, (b.y - a.y) * k);
      }
      if (rr.v) {
        var bb = r.bubbles.filter(function (z) { return z.v === rr.v; })[0], p = mapPt(H, bb.cx + o.dx, bb.cy + o.dy);
        x.strokeStyle = rr.flag ? "#e07b00" : "#1f8a70";
        x.beginPath(); x.ellipse(p.x * k, p.y * k, lay.bw * 0.9 * img.pxmm * k, lay.bh * 0.75 * img.pxmm * k, 0, 0, Math.PI * 2); x.stroke();
      }
    });
    return c;
  }

  var MSG = {
    load: "写真を開けませんでした。別の写真で試してください。",
    markers: "用紙の四隅の黒い四角が見つかりませんでした。四隅が4つとも写るように、真上から明るい所で撮り直してください。",
    id: "用紙の上の黒い点（科目と年度の印）が読めませんでした。ぶれや影がないように撮り直してください。",
  };
  function read(src, J) {
    var S = window.HSSheet;
    if (!S) return Promise.reject(new Error("sheet-layout.js を先に読みこんでください"));
    return loadImage(src).then(function (img) {
      var W = raster(img, WORK), Dt = raster(img, DET), sc = W.w / Dt.w;
      var cands = components(Dt), sets = markerSets(cands);
      if (!sets.length) return {ok: false, reason: "markers", message: MSG.markers, candidates: cands.length};
      var found = null;
      for (var s = 0; s < sets.length && !found; s++) {
        var pts = sets[s].pts.map(function (p) { return {x: p.x * sc, y: p.y * sc}; });
        for (var rot = 0; rot < 4 && !found; rot++) {
          var dst = [0, 1, 2, 3].map(function (i) { return pts[(i + rot) % 4]; });
          var H = homography(S.markers, dst);
          if (!H) continue;
          var id = readId(W, H);
          if (id) found = {H: H, id: id};
        }
      }
      if (!found) return {ok: false, reason: "id", message: MSG.id};
      var code = found.id.code;
      if (J && (code.year !== J.year || code.sid !== J.sid || code.kind !== (J.kind === "追試験" ? "追試験" : "本試験"))) {
        return {ok: false, reason: "other", code: code, message: "この写真は、別の科目の用紙です（" + code.year + " " + code.kind + "・" + code.sid + "）。"};
      }
      var lay = S.build(J);
      if (code.page >= lay.pages.length) return {ok: false, reason: "id", message: MSG.id};
      var a = mapPt(found.H, 0, 0), b = mapPt(found.H, 10, 0);
      W.pxmm = Math.hypot(b.x - a.x, b.y - a.y) / 10;
      W.Vbg = closing(W.V, W.w, W.h, Math.max(9, Math.round(W.pxmm * 7)) | 1);
      var res = readSheet(W, found.H, lay, code.page);
      res.ok = true; res.page = code.page; res.pages = lay.pages.length; res.code = code; res.pxPerMm = W.pxmm;
      res.contrast = found.id.white - found.id.black;
      res.overlay = overlay(W, found.H, lay, code.page, res);
      return res;
    }, function () { return {ok: false, reason: "load", message: MSG.load}; });
  }

  window.HSOmr = {read: read, _homography: homography, _mapPt: mapPt};
})();
