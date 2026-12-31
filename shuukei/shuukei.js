// みんなの集計の部品。入口（results.html）と、科目ごとのページ（shuukei/*.html）が同じ物を使う。
// 科目とページの対応は pages.js（.github/scripts/build_shuukei.py が書き出す）。データは data/*.json（split_stats.py が書き出す）。
// 全国の分布（予想）の形は ../bunpu.js の HS_BUNPU(科目名, 平均の得点率, 満点)
let STATS = {minN: 3, practice: [], honban: [], generatedAt: null, bandLabels: []}, CELLS = [], MINE = [], showAll = false;
const ROOT = new URL("../", document.currentScript.src).href;   // サイトのいちばん上（どの階層のページからでも同じ）
const PAGES = window.SHUUKEI_PAGES || [];
const PAGE = PAGES.find(p => p.id === document.body.dataset.page) || null;   // null は入口
const pageOfSub = s => PAGES.find(p => p.subs.includes(s) || p.old.includes(s)) || null;
const isOld = s => !!PAGE && PAGE.old.includes(s);
const $ = id => document.getElementById(id);
const DASH = "—";
const FONT = '"Inter", "Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", sans-serif';
// グラフの色：画面ではページの色（ダークモードにも合わせる）、画像の保存では紙の色
const LIGHT = {bar: "#c3c9d4", mine: "#3a4256", grid: "#e4e7ed", sub: "#4e5567", ink: "#111521", surface: "#ffffff", acc: "#2f3fd0"};
function pageColors() {
  const v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  return {bar: v("--bar-soft") || LIGHT.bar, mine: v("--bar") || LIGHT.mine, grid: v("--line") || LIGHT.grid,
          sub: v("--sub") || LIGHT.sub, ink: v("--ink") || LIGHT.ink, surface: v("--surface") || LIGHT.surface, acc: v("--accent") || LIGHT.acc};
}
let COLOR = LIGHT;

const keyOf = (subject, book, round) => `${subject}|${book}|${round === null || round === undefined ? "" : round}`;
// 科目の表示名：2024以前の本試は「数学IIB」（集計のキーは同じ「数学IIBC」のまま。表示だけ変える）
let CONFIG = null;
function dispSub(subject, book) {
  if (!CONFIG || !book) return subject;
  const sb = (CONFIG.subjects || []).find(x => x.name === subject), bk = (CONFIG.books || []).find(x => x.name === book);
  return (sb && bk && bk.labels && bk.labels[sb.id]) || subject;
}
// 得点調整のあった試験（kakomon-adjust.js の bookName・subjectName で突き合わせる）
// 注記の文は項目ごと（各項目の text）。複数の試験が並ぶときは、違う文を1回ずつ出す
function isAdj(book, subject) {   // 注記の文を返す（なければ空）
  const A = window.KAKOMON_ADJUST;
  if (!A) return "";
  const a = Object.keys(A).map(id => A[id]).find(x => x.bookName === book && x.subjectName === subject);
  return (a && a.text) || "";
}
const adjTextsOf = pairs => [...new Set(pairs.map(([b, s]) => isAdj(b, s)).filter(Boolean))];
const cellBase = c => c.book === "" ? "2027 本番（自己採点）" : c.book + (c.round === null ? "" : ` 第${c.round}回`);
const cellLabel = c => cellBase(c) + (dispSub(c.subject, c.book) !== c.subject ? `（${dispSub(c.subject, c.book)}）` : "");
function fmt(v) { return v === null || v === undefined ? null : (Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1)); }

function td(text, cls) {
  const el = document.createElement("td");
  const empty = text === null || text === undefined;
  el.textContent = empty ? DASH : String(text);
  if (cls) el.className = cls;
  if (empty) el.classList.add("hidden");
  return el;
}
function th(text, cls) { const el = document.createElement("th"); el.textContent = text; if (cls) el.className = cls; return el; }

// ---- 自分の順位（順位表から計算。同点は同順位） ----
function myRank(cell, score) {
  if (!cell || !cell.ranking) return null;
  const rank = 1 + cell.ranking.filter(r => r.score > score).length;
  return {rank, n: cell.ranking.length, top: Math.max(1, Math.round(rank / cell.ranking.length * 100))};
}
// サイトの中の順位は、全国の位置のあとに小さく出す。送る人の平均が全国より高いので、順位だけだと実際より悪く見える（2026-12-29 持ち主）
function siteLine(cell, r) {
  const e = document.createElement("div"), y = yosouOf(cell), pub = y && y.length < 2, sa = cell.mean === null || !y || !window.HSICHI ? "" : HSICHI.sa(cell.mean, y[0], cell.max, !pub);
  e.className = "site-ichi"; e.textContent = `このサイトでは ${r.n}人中 ${r.rank}位（平均 ${fmt(cell.mean)}点）。${sa}`; return e;
}
function myFirstScore(cell) {  // サーバーと同じく、同じ回は最初に送った点数を使う
  const m = MINE.find(x => keyOf(x.subject, x.book, x.round) === cell.key);
  return m ? m.score : null;
}

// ---- 分布グラフ（canvas で描き、画面表示と PNG 保存で同じ処理を使う） ----
// 横軸は0点から満点まで（2026-12-29 本人「0-100にしようか」）。満点だけは右はしに分ける
// 100人以上の回は、全国の分布と同じ細かさ（満点の20分の1。50点満点は5点）。それより少ない回は10分の1。
// 高さは実際の人数。ならさない（2026-12-29 本人「ならさないほうがよくね？本物っぽくって」）
const FINE_N = 100;
function binsOf(cell) {
  const all = cell.ranking.map(r => r.score), N = all.length, k = N >= FINE_N && cell.max !== 50 ? 20 : 10, w = cell.max / k, out = [];
  const add = (from, to, text, full) => { const n = all.filter(s => s >= from && (full || s < from + w)).length; out.push({from, to, count: n, text, full, tip: `${text}：${n}人${N >= FINE_N ? `（${(100 * n / N).toFixed(1)}%）` : ""}`}); };
  for (let i = 0; i < k; i++) add(i * w, (i + 1) * w - 1, `${i * w}〜${(i + 1) * w - 1}点`);
  add(cell.max, cell.max, `満点（${cell.max}点）`, true);
  return out;
}
const binsText = bins => bins.map(b => `${b.text} ${b.count}人`).join("、");
// 平均点とくらべる線：本試は公表の全国平均、ほかは本番換算
function kuraberu(cell) { const y = yosouOf(cell); return y ? {name: y.length > 1 ? "本番換算" : "全国平均", v: y[0], text: y.length > 1 ? `約${y[0]}` : fmt(y[0])} : null; }

function drawHistogram(ctx, W, H, cell, mine, frame) {
  const bins = binsOf(cell), yo = kuraberu(cell), nb = bins.length - 1, unit = cell.max / nb;
  const pad = {l: 40, r: 26, t: frame ? 78 : 22, b: frame ? 58 : 30};
  const pw = W - pad.l - pad.r, slot = pw / (nb + 1.5), X = v => pad.l + Math.max(0, Math.min(cell.max, v)) / unit * slot;   // 区間＋すき間0.5＋満点
  // 平均点（点線）と、本番換算か全国平均（実線）。名前は外側へ向けて書き、重なるときは低い方を1段上げる
  const lines = [{v: cell.mean, t: `平均 ${fmt(cell.mean)}`, dash: true}].concat(yo ? [{v: yo.v, t: `${yo.name} ${yo.text}`}] : []).sort((a, b) => a.v - b.v);
  ctx.font = `700 11px ${FONT}`; ctx.textBaseline = "bottom"; ctx.textAlign = "left";
  lines.forEach((l, i) => {
    l.x = X(l.v); const w = ctx.measureText(l.t).width, left = lines.length > 1 && i === 0;
    l.a = Math.max(2, Math.min(W - w - 2, left ? l.x - w - 4 : l.x + 4)); l.b = l.a + w; l.up = 0;
  });
  if (lines.length > 1 && lines[0].b + 6 > lines[1].a) lines[0].up = 15;
  if (lines.some(l => l.up)) pad.t += 15;
  const ph = H - pad.t - pad.b;
  ctx.fillStyle = COLOR.surface;
  ctx.fillRect(0, 0, W, H);
  if (frame) {
    ctx.fillStyle = COLOR.ink; ctx.font = `700 17px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillText(`${dispSub(cell.subject, cell.book)}｜${cellBase(cell)}`, pad.l, 30);
    ctx.fillStyle = COLOR.sub; ctx.font = `12px ${FONT}`;
    ctx.fillText(`点数分布（${cell.n}人・${cell.max}点満点）　平均 ${fmt(cell.mean)}点　中央値 ${fmt(cell.median)}点${yo ? `　${yo.name} ${yo.text}点` : ""}`, pad.l, 50);
    ctx.textAlign = "right";
    ctx.fillText("星飛ぶの勉強部屋", W - pad.r, H - 12);
  }
  const maxCount = Math.max(...bins.map(b => b.count));
  const step = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100].find(k => maxCount / k <= 4) || Math.ceil(maxCount / 4);
  const top = step * Math.ceil(maxCount / step);
  ctx.font = `11px ${FONT}`; ctx.textBaseline = "middle"; ctx.textAlign = "right";
  for (let v = 0; v <= top; v += step) {  // 控えめな目盛り線
    const y = pad.t + ph - v / top * ph;
    ctx.strokeStyle = COLOR.grid; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.l, Math.round(y) + .5); ctx.lineTo(pad.l + pw, Math.round(y) + .5); ctx.stroke();
    ctx.fillStyle = COLOR.sub; ctx.fillText(v + step > top ? `${v}人` : String(v), pad.l - 6, y);
  }
  const mineBin = mine === null ? -1 : mine >= cell.max ? nb : Math.floor(mine / unit), every = nb === 20 ? 4 : W < 480 ? 2 : 1;
  ctx.textAlign = "center";
  bins.forEach((b, i) => {
    b.x = pad.l + (i + (b.full ? .5 : 0)) * slot; b.w = slot;
    const h = b.count / top * ph, y = pad.t + ph - h;
    if (b.count) { ctx.fillStyle = i === mineBin ? COLOR.mine : COLOR.bar; ctx.fillRect(b.x + 1, y, slot - 2, h); }
    ctx.fillStyle = COLOR.sub; ctx.textBaseline = "top"; if (b.full || i % every === 0) ctx.fillText(String(b.from), b.full ? b.x + slot / 2 : b.x, pad.t + ph + 6);
    if (b.full) { ctx.fillStyle = COLOR.ink; ctx.textBaseline = "bottom"; ctx.fillText(`${b.count}人`, b.x + slot / 2, y - 3); }
  });
  ctx.fillStyle = COLOR.sub; ctx.textAlign = "right"; ctx.textBaseline = "top"; ctx.fillText("点", W - 2, pad.t + ph + 6);
  ctx.font = `700 11px ${FONT}`; ctx.textBaseline = "bottom"; ctx.textAlign = "left";
  lines.forEach(l => {
    ctx.strokeStyle = ctx.fillStyle = l.dash ? COLOR.ink : COLOR.acc; ctx.lineWidth = l.dash ? 1.5 : 2; ctx.setLineDash(l.dash ? [4, 3] : []);
    ctx.beginPath(); ctx.moveTo(l.x, pad.t - 4 - l.up); ctx.lineTo(l.x, pad.t + ph); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillText(l.t, l.a, pad.t - 5 - l.up);
  });
  return {pad, bins, pw, ph, top};
}

// ---- 全国の分布（本試験だけ。大学入試センターの公表値） ----
// 2021・2022年は1点ごとの表がないので、公表された9段階の区切りをつないだ形（s:1）。段階の区切りは、どの年も公表値
const ZEN26 = {"日本史B": "歴史総合・日本史探究", "世界史B": "歴史総合・世界史探究", "地理B": "地理総合・地理探究", "政治・経済": "公共・政治経済", "倫理": "公共・倫理"};   // 2026年でくらべる科目
let ZENMODE = false;
const zenOf = c => { const z = c && c.round === null && ((window.ZENKOKU || {})[c.book] || {})[c.subject]; return z && z.c.length === c.max + 1 ? z : null; };
const zenMean = c => { const m = (((window.NATIONAL_STATS || {})[c.book] || {})[c.subject] || {}).mean; return m === undefined ? "" : m.toFixed(2); };   // 公表の平均点（小数第2位まで）
const zenSum = (z, a, b) => { let t = 0; for (let i = Math.max(0, a); i <= Math.min(z.c.length - 1, b); i++) t += z.c[i]; return t; };
const zenPct = (z, a, b) => 100 * zenSum(z, a, b) / zenSum(z, 0, 9999);
const zenTop = (z, s) => zenPct(z, s, 9999);   // その点以上の人の割合
// 公表の分布が無い回は、本番換算の平均点から形を見積もる（予想）。lo・hi は平均を −±・+± にずらした分布
const bunpuMemo = new Map();
function yosouBunpu(c) {
  const y = c && yosouOf(c); if (!y || !window.HS_BUNPU) return null;
  const k = `${c.key}|${y[0]}|${y[1] || 0}|${c.max}`; if (bunpuMemo.has(k)) return bunpuMemo.get(k);
  const mk = m => { const a = HS_BUNPU(c.subject, Math.min(.99, Math.max(.01, m / c.max)), c.max); return a ? {c: a, pred: true, s: 1} : null; };
  const z = mk(y[0]); if (z) { z.pm = y[1] || 0; z.lo = mk(y[0] - z.pm); z.hi = mk(y[0] + z.pm); }
  bunpuMemo.set(k, z); return z;
}
const natOf = c => zenOf(c) || yosouBunpu(c);   // 全国の分布（公表か予想）。どちらも無ければ null
const CUM = [4, 11, 23, 40, 60, 77, 89, 96];    // 9段階の区切り（下から 4・7・12・17・20・17・12・7・4％）
const danOf = (z, s) => z.pred ? 1 + CUM.filter(x => zenPct(z, 0, s - 1) >= x).length : zenDan(z, s);
const zenDan = (z, s) => z.d.reduce((k, t, i) => t !== null && s >= t ? i + 2 : k, 1);
const pctText = (v, est) => est ? (v < 1 ? "1%未満" : `約${Math.round(v)}%`) : v < .1 ? "0.1%未満" : v.toFixed(1) + "%";
// 予想の上位％の幅。平均点の±の分に、分布の形のずれの分を足す。画面の上位％で分けた帯ごとに、2023〜2026年の本試験66回で3回に2回が入る大きさ（2026-12-29、_横断/予想平均点/v3/haba_G.py）
const HABA = [[0, 0], [3, 2], [7.5, 2.75], [20, 1.75], [50, 0], [85, 3], [97, 1.25], [100, 0]];
function topSpan(z, s) {   // [下, 上]
  const p = zenTop(z, s), i = Math.max(1, HABA.findIndex(h => p <= h[0])), [a, u] = HABA[i - 1], [b, v] = HABA[i];
  const w = Math.hypot((zenTop(z.hi, s) - zenTop(z.lo, s)) / 2, u + (v - u) * (p - a) / (b - a)); return [Math.max(0, p - w), Math.min(100, p + w)];
}
// 上位10%までは、端の数字だけを見て決めないように、幅だけを出す
function topText(z, s) {
  if (!z.pred) return pctText(zenTop(z, s), z.s);
  const p = zenTop(z, s), [a, b] = topSpan(z, s), r = v => v < 1 ? "1" : String(Math.round(v));
  return p > 10 ? `約${Math.round(p)}%` : b < 1.5 ? "1%未満" : a < 1 ? `${r(b)}%以内` : `${r(a)}〜${r(b)}%`;
}
const ZENYEARS = [2026, 2025, 2024], ZENOLD = Object.fromEntries(Object.entries(ZEN26).map(([o, n]) => [n, o]));
function zen26(cell, s, year = 2026) {   // 同じ順位になる、その年の本試験の点（2026・2025・2024年を並べて出す）。その年に無い科目は null
  const Z = (window.ZENKOKU || {})[`${year}本試`] || {}, z = natOf(cell), y = cell.book === `${year}本試` ? null : Z[cell.subject] || Z[ZEN26[cell.subject]] || Z[ZENOLD[cell.subject]]; if (!y || y.c.length !== cell.max + 1) return null;
  const p = zenPct(z, 0, s - 1) + zenPct(z, s, s) / 2; let a = 0;
  for (let i = 0; i < y.c.length; i++) { const w = zenPct(y, i, i); if (a + w >= p) return i; a += w; } return y.c.length - 1;
}
// 予想の平均点が、実際の±5点（100点満点で）に入る見込み。2026-12-29 本試験104回を1つずつ隠して当てた外れから：外れの分散＝6.75＋118÷人数。5人64%・10人75%・20人84%・50人90%
const ATARU = [6.75, 118];
function ataru(n) {
  const x = 5 / Math.sqrt(ATARU[0] + ATARU[1] / Math.max(1, n)) / Math.SQRT2, u = 1 / (1 + .3275911 * x);
  return 100 * (1 - (((((1.061405429 * u - 1.453152027) * u) + 1.421413741) * u - .284496736) * u + .254829592) * u * Math.exp(-x * x));
}
// 科目ごとの画面は、あと何点で次の段階かだけを出す。判定A〜Eは、全科目の合計にだけ付ける（2026-12-29 持ち主「全科目合計が出たらそれだけを見るのがいい。科目ごとは、ここまで上げられるを示すだけ」）
function nextDan(cell, z, s) {
  const d = danOf(z, s); if (d >= 9) return null;
  for (let x = s + 1; x <= cell.max; x++) if (danOf(z, x) > d) return {dan: danOf(z, x), up: x - s};
  return null;
}
function zenLine(cell, s, box) {   // 「上位◯%・段階◯」の1行を box に入れる
  const z = natOf(cell), nx = nextDan(cell, z, s), b = t => { const e = document.createElement("b"); e.textContent = t; return e; }, q = ZENYEARS.map(y => [y, zen26(cell, s, y)]).filter(x => x[1] !== null); box.textContent = "";
  const tail = () => { if (nx) { const e = document.createElement("span"); e.className = "zen-up"; e.append(z.pred ? "あと約" : "あと", b(`${nx.up}点`), `で、段階${nx.dan}`); box.append(e); } if (!q.length) return; const e = document.createElement("span"); e.className = "zen-3y"; e.append("同じ順位の点："); q.forEach(([y, v]) => { const i = document.createElement("span"); i.append(`${y}年 `, b(`約${v}点`)); e.append(i, " "); }); box.append(e); };
  if (!z.pred) { box.append("全国で上位 ", b(pctText(zenTop(z, s), z.s)), "・段階 ", b(String(zenDan(z, s))), ""); tail(); return; }
  const span = topSpan(z, s), r = v => v < 1 ? "1未満" : String(Math.round(v)), dans = span.map(u => 1 + CUM.filter(x => 100 - u >= x).length);
  const d0 = Math.min(...dans, danOf(z, s)), d1 = Math.max(...dans, danOf(z, s));
  const w = document.createElement("span"); w.append("上位 ", b(topText(z, s))); if (zenTop(z, s) > 10 && r(span[0]) !== r(span[1])) w.append(`（${r(span[0])}〜${r(span[1])}%）`);
  const d = document.createElement("span"); d.append("・9段階の ", b(d0 === d1 ? String(d0) : `${d0}〜${d1}`));
  box.append("予想では、全国の", w, d); tail();
}
function drawZenkoku(ctx, W, H, cell, mine, frame) {
  const z = natOf(cell), n = cell.max === 50 ? 10 : 20, w = cell.max / n, bins = [];
  for (let i = 0; i < n; i++) bins.push({from: i * w, to: (i + 1) * w - 1, count: zenPct(z, i * w, (i + 1) * w - 1), text: `${i * w}〜${(i + 1) * w - 1}点`});
  bins.push({from: cell.max, to: cell.max, count: zenPct(z, cell.max, cell.max), text: `満点（${cell.max}点）`, full: true});
  bins.forEach(b => { b.tip = `${z.pred ? "予想　" : ""}${b.text}：${pctText(b.count, z.s)}`; });
  const yo = kuraberu(cell), pad = {l: 40, r: 26, t: frame ? 78 : 22, b: frame ? 58 : 30}, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b, slot = pw / (n + 1.5), X = v => pad.l + v / w * slot;
  const max = Math.max(...bins.map(b => b.count)), step = [1, 2, 5, 10, 20].find(k => max / k <= 4) || 25, top = step * Math.ceil(max / step);
  ctx.fillStyle = COLOR.surface; ctx.fillRect(0, 0, W, H);
  if (frame) {
    ctx.fillStyle = COLOR.ink; ctx.font = `700 17px ${FONT}`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText(`${dispSub(cell.subject, cell.book)}｜${cellBase(cell)}　全国の分布${z.pred ? "（予想）" : ""}`, pad.l, 30);
    ctx.fillStyle = COLOR.sub; ctx.font = `12px ${FONT}`;
    ctx.fillText(z.pred ? `本番換算の平均 ${yo.text}点（予想）・${cell.max}点満点` : `受験者 ${z.n.toLocaleString("ja-JP")}人・${cell.max}点満点${yo ? `　平均 ${zenMean(cell) || yo.text}点` : ""}`, pad.l, 50);
    ctx.fillText(z.pred ? "解いた人の点数から出した予想です" : z.s ? "大学入試センター「段階表示換算表」から作成" : "大学入試センター「科目別成績分布」から作成", pad.l, H - 12); ctx.textAlign = "right"; ctx.fillText("星飛ぶの勉強部屋", W - pad.r, H - 12);
  }
  ctx.font = `11px ${FONT}`; ctx.textBaseline = "middle"; ctx.textAlign = "right";
  for (let v = 0; v <= top; v += step) {
    const y = pad.t + ph - v / top * ph; ctx.strokeStyle = COLOR.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pad.l, Math.round(y) + .5); ctx.lineTo(pad.l + pw, Math.round(y) + .5); ctx.stroke();
    ctx.fillStyle = COLOR.sub; ctx.fillText(v + step > top ? `${v}%` : String(v), pad.l - 6, y);
  }
  const at = mine === null ? -1 : mine >= cell.max ? n : Math.floor(mine / w); ctx.textAlign = "center";
  bins.forEach((b, i) => {
    b.x = pad.l + (i + (b.full ? .5 : 0)) * slot; b.w = slot; const h = b.count / top * ph, y = pad.t + ph - h;
    if (z.pred) stripes(ctx, b.x + 1, y, slot - 2, h, i === at ? COLOR.mine : COLOR.bar, i === at);
    else { ctx.fillStyle = i === at ? COLOR.mine : COLOR.bar; ctx.fillRect(b.x + 1, y, slot - 2, h); }
    ctx.fillStyle = COLOR.sub; ctx.textBaseline = "top"; if (b.full || i % (n / 5) === 0) ctx.fillText(String(b.from), b.full ? b.x + slot / 2 : b.x, pad.t + ph + 6);
  });
  ctx.fillStyle = COLOR.sub; ctx.textAlign = "right"; ctx.textBaseline = "top"; ctx.fillText("点", W - 2, pad.t + ph + 6);
  if (yo) {
    const x = X(yo.v); ctx.strokeStyle = ctx.fillStyle = COLOR.acc; ctx.lineWidth = 2; if (z.pred) ctx.setLineDash([6, 3]); ctx.beginPath(); ctx.moveTo(x, pad.t - 4); ctx.lineTo(x, pad.t + ph); ctx.stroke(); ctx.setLineDash([]);
    ctx.font = `700 11px ${FONT}`; ctx.textBaseline = "bottom"; ctx.textAlign = "left"; const t = z.pred ? `予想の平均 ${yo.text}` : `全国平均 ${zenMean(cell) || yo.text}`; ctx.fillText(t, Math.max(2, Math.min(W - ctx.measureText(t).width - 2, x + 4)), pad.t - 5);
  }
  if (z.pred) {   // 右上に「予想」
    ctx.font = `700 13px ${FONT}`; ctx.fillStyle = COLOR.ink; ctx.textAlign = "right"; ctx.textBaseline = "top";
    const right = !yo || X(yo.v) < pad.l + pw * .7; ctx.textAlign = right ? "right" : "left"; ctx.fillText("予想", right ? W - pad.r : pad.l + 8, pad.t + 2);
  }
  return {pad, bins, pw, ph, top, zen: true};
}
function stripes(ctx, x, y, w, h, color, mine) {   // 予想の棒：薄い塗りに斜めの縞
  if (h <= 0) return;
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = color; ctx.globalAlpha = mine ? .45 : .4; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
  ctx.strokeStyle = color; ctx.lineWidth = 2.2;
  for (let k = x - h; k < x + w; k += 6) { ctx.beginPath(); ctx.moveTo(k, y + h); ctx.lineTo(k + h, y); ctx.stroke(); }
  ctx.restore();
}
const drawBunpu = (zen, ...a) => zen && natOf(a[3]) ? drawZenkoku(...a) : drawHistogram(...a);
const geomText = g => g.zen ? g.bins.map(b => b.tip).join("、") : binsText(g.bins);
function zenScore(cell) { const v = $("zenScore").value.trim(), s = Number(v); return v !== "" && Number.isInteger(s) && s >= 0 && s <= cell.max ? s : null; }
const shownScore = cell => zenScore(cell);
function renderZen(cell) {
  const z = natOf(cell), box = $("zenOut"), all = $("zenAll"), sent = $("zenSent");
  all.hidden = !z; sent.hidden = !cell.ranking; all.textContent = z && z.pred ? "全国の分布（予想）" : "全国の分布";
  all.setAttribute("aria-pressed", String(ZENMODE)); sent.setAttribute("aria-pressed", String(!ZENMODE)); $("zenMax").textContent = `／ ${cell.max}点`; $("zenScore").max = cell.max;
  const s = zenScore(cell);
  if (s === null) box.textContent = $("zenScore").value.trim() === "" ? (z ? `点数を入れると、全国での順位が出ます${z.pred ? "（予想）" : ""}。` : "点数を入れると、送った人の中での順位が出ます。") : `0〜${cell.max}の整数で入れてください。`;
  else if (z) zenLine(cell, s, box);
  else { const r = 1 + cell.ranking.filter(e => e.score > s).length, b = document.createElement("b"); b.textContent = `${r}位`; box.textContent = `送った ${cell.n}人の中では `; box.append(b, "にあたります。"); }
}

let GEOM = null;
function renderChart(cell) {
  const canvas = $("hist");
  // 非表示中は幅0になるため、最低幅を確保して描く（表示後の resize で描き直す）
  const W = Math.max(280, canvas.clientWidth), H = Math.max(200, canvas.clientHeight), dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  COLOR = pageColors();
  GEOM = drawBunpu(ZENMODE, ctx, W, H, cell, shownScore(cell), false);
  canvas.setAttribute("aria-label", `${dispSub(cell.subject, cell.book)} ${cellBase(cell)} の点数分布${GEOM.zen && natOf(cell).pred ? "（予想）" : ""}。` +
    geomText(GEOM));
}

function showTip(ev) {
  const cell = currentCell();
  if (!cell || !GEOM) return;
  const rect = $("hist").getBoundingClientRect();
  const x = ev.clientX - rect.left;
  const i = GEOM.bins.findIndex(b => x >= b.x && x < b.x + b.w);
  const tip = $("tip");
  if (i < 0) { tip.hidden = true; return; }
  const b = GEOM.bins[i];
  tip.textContent = b.tip || `${b.text}：${b.count}人`;
  tip.hidden = false; const half = tip.offsetWidth / 2;   // 端の棒でも、画面の外へ出さない
  tip.style.left = `${Math.max(half, Math.min(rect.width - half, b.x + b.w / 2))}px`;
  tip.style.top = `${GEOM.pad.t + GEOM.ph - b.count / GEOM.top * GEOM.ph}px`;
  tip.hidden = false;
}

function savePng() {
  const cell = currentCell();
  const W = 640, H = 360, k = 1200 / W;  // 1200×675（動画・SNS向けの16:9）
  const canvas = document.createElement("canvas");
  canvas.width = W * k; canvas.height = H * k;
  const ctx = canvas.getContext("2d");
  ctx.scale(k, k);
  COLOR = LIGHT;
  drawBunpu(ZENMODE, ctx, W, H, cell, shownScore(cell), true);
  canvas.toBlob(blob => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${ZENMODE && natOf(cell) ? (natOf(cell).pred ? "全国の分布予想" : "全国の分布") : "点数分布"}_${dispSub(cell.subject, cell.book)}_${cellBase(cell).replace(/\s+/g, "_")}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, "image/png");
}

// ---- 分布と順位カード ----
function currentCell() { return CELLS.find(c => c.key === $("detailCell").value) || null; }

// 並び（一覧の表と、回のプルダウンで同じ）：本番の自己採点 → 本試験（2026→2021）→ 追試験（2026→2021）→ パック → 予想問題集 → センター試験 → 模試 → その他。
// 過去問は新しい年から。パック・予想問題集・模試は、駿台 → 河合 → Z会 → ベネッセ（ラーンズ）→ 代ゼミ → 東進 の順で、同じ本は第1回から
const GROUP_ORDER = ["共通テスト過去問", "予想問題パック", "予想問題集", "センター試験過去問", "模試", "その他"];
const SHELF_NAMES = {"1.0": "過去問（本試験）", "1.5": "過去問（追試験）", "2.0": "パック", "3.0": "予想問題集", "4.0": "センター試験（本試験）", "4.5": "センター試験（追試験）", "5.0": "模試", "6.0": "その他"};
const MAKERS = [/駿台/, /河合/, /Z会/, /ベネッセ|ラーンズ/, /代ゼミ/, /東進/];
function cellOrder(c) {
  if (c.book === "") return [0, 0, 0, 0];
  const books = (CONFIG && CONFIG.books) || [], i = books.findIndex(b => b.name === c.book);
  const g = i >= 0 ? GROUP_ORDER.indexOf(books[i].group) : /^20\d\d(本試|追試|第[12]日程)/.test(c.book) ? 0 : -1;
  const kako = g === 0 || g === 3, late = kako && /追試|第2日程/.test(c.book) ? .5 : 0;   // 過去問は、本試験の年度 → 追試験の年度 の順
  const m = kako ? 0 : MAKERS.findIndex(x => x.test(c.book));
  return [1 + (g < 0 ? GROUP_ORDER.length - 1 : g) + late, m < 0 ? MAKERS.length : m, i < 0 ? 999 : i, c.round || 0];
}
const shelfOf = c => c.book === "" ? "" : SHELF_NAMES[cellOrder(c)[0].toFixed(1)] || "その他";
const byCellOrder = (a, b) => { const x = cellOrder(a), y = cellOrder(b); for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k]; return 0; };
// 種類（目次とページ内の見出し）
const KINDS = [["honban", "本番の自己採点"], ["kakomon", "過去問"], ["pack", "パック"], ["yosou", "予想問題集"], ["center", "センター試験"], ["moshi", "模試"], ["sonota", "その他"]];
const kindOf = c => c.book === "" ? "honban" : ["honban", "kakomon", "pack", "yosou", "center", "moshi", "sonota"][Math.floor(cellOrder(c)[0])];
const pageOrder = (a, b) => (isOld(a.subject) - isOld(b.subject)) || (PAGE ? PAGE.subs.indexOf(a.subject) - PAGE.subs.indexOf(b.subject) || PAGE.old.indexOf(a.subject) - PAGE.old.indexOf(b.subject) : 0) || byCellOrder(a, b);

function fillCellSelect() {
  const sel = $("detailCell");
  sel.innerHTML = "";
  let box = null, name = null;
  const many = new Set(CELLS.map(c => c.subject)).size > 1;
  [...CELLS].sort(pageOrder).forEach(c => {
    const o = document.createElement("option"); o.value = c.key; o.textContent = cellLabel(c) + (many && dispSub(c.subject, c.book) === c.subject && c.subject !== PAGE.name ? `（${c.subject}）` : "");
    const n = (isOld(c.subject) ? "旧課程 " : "") + shelfOf(c);
    if (n !== name) { name = n; box = shelfOf(c) ? document.createElement("optgroup") : sel; if (box !== sel) { box.label = n; sel.append(box); } }
    box.append(o);
  });
}

// ---- パックの平均点・分布は、その科目の点数を入れた人にだけ出す（2026-12-29 本人「点数を入れたら平均点が見れるようにしませんか」
// 「ここのタイルを見るには：「予想問題集を解く」みたいな感じにして」）。人数はいつでも出す
const isPack = book => { const b = ((CONFIG && CONFIG.books) || []).find(x => x.name === book); return b ? b.group === "予想問題パック" : /パック（/.test(book || "") && !/パックV/.test(book); };
let ZENBU = false;   // 運営のコードの機種では、全部出す（zenbu.js）
const locked = (subject, book) => !ZENBU && isPack(book) && !MINE.some(m => m.subject === subject && m.book === book);
const tokuHref = (book, subject, round) => {   // その冊子・科目の、解く画面
  const b = ((CONFIG && CONFIG.books) || []).find(x => x.name === book), s = ((CONFIG && CONFIG.subjects) || []).find(x => x.name === subject);
  return `${ROOT}kakomon.html` + (b && s ? `?exam=wb-${b.id}-${{math1a: "IA", math2bc: "IIBC"}[s.id] || s.id}-${round || 1}` : "");
};
// 鍵の中身。wide＝ひと続きの広いマス、せまいマスは「解く →」だけ
function kagiBody(book, subject, wide, lead) {
  const box = document.createElement("div"); box.className = "kagi" + (wide ? "" : " semai");
  const a = document.createElement("a"); a.href = tokuHref(book, subject); a.textContent = wide ? "予想問題集を解く →" : "解く →"; if (!wide) a.setAttribute("aria-label", `${subject}を解いて、平均点を見る`);
  if (wide) { const s = document.createElement("span"), b = document.createElement("a"); s.textContent = lead; b.href = `${ROOT}kakomon.html?view=quick`; b.textContent = "解いた点数を入れる →"; box.append(s, a, b); } else box.append(a);
  return box;
}

// まだ人数が足りない回（予想問題集・パック・模試）：解く画面か、点数を入れる画面へ送る（2026-12-29 本人「こういうタイプのデータとかね」）
function tarinai(r, wide) {
  const s = shelfOf(r), a = document.createElement("a"), box = document.createElement("div"); if (!["予想問題集", "パック", "模試"].includes(s)) return null;
  box.className = "kagi" + (wide ? "" : " semai"); a.href = s === "模試" ? `${ROOT}kakomon.html?view=quick` : tokuHref(r.book, r.subject, r.round); a.textContent = s === "模試" ? (wide ? "点数を入れる →" : "入れる →") : "解く →";
  a.setAttribute("aria-label", `${r.book}${r.round === null ? "" : ` 第${r.round}回`} ${r.subject}：${s === "模試" ? "点数を入れる" : "解く"}`);
  if (wide) { const w = document.createElement("span"); w.textContent = `${STATS.minN || 3}人そろうと出ます`; box.append(w); } box.append(a); return box;
}

// ZENPREF：全国と送った人の、どちらを見たいか。点数や回・科目を変えても、選んだ側のまま（2026-12-29 本人）
let zenFor = null, ZENPREF = true; try { ZENPREF = sessionStorage.getItem("shuukei.bunpu") !== "sent"; } catch (e) {}
function renderDetail() {
  const cell = currentCell();
  if (!cell) return;
  if (zenFor !== cell.key) { zenFor = cell.key; const m = myFirstScore(cell); $("zenScore").value = m === null ? "" : m; }   // 回を変えたら、その回に自分が送った点を入れておく
  const kg = $("detailCard").querySelector(".kagi"), lk = locked(cell.subject, cell.book); if (kg) kg.remove();
  $("detailCard").classList.toggle("is-kagi", lk);
  if (lk) { const k = kagiBody(cell.book, cell.subject, true, `${cell.n}人が解いています。平均点・分布・順位を見るには：`); $("detailCard").querySelector(".sel-row").after(k); return; }
  const nat = natOf(cell);
  ZENMODE = !!nat && (ZENPREF || !cell.ranking);
  $("detailStats").innerHTML = "";
  const yo = kuraberu(cell), zen = ZENMODE ? nat : null;
  renderZen(cell);
  const over = [["8割以上", cell.max * .8], ["9割以上", cell.max * .9]];
  (zen ? [...(zen.pred ? [["平均の予想", `${yo.text}点`], [`±${5 * cell.max / 100}点に入る見込み`, `約${Math.round(ataru(cell.n))}%`]] : [["受験者", `${zen.n.toLocaleString("ja-JP")}人`], ...(yo ? [["全国平均", zenMean(cell) || yo.text]] : [])]), ...over.map(([k, v]) => [k, topText(zen, Math.ceil(v))]), ...(zen.pred || zen.s ? [] : [["満点", pctText(zenTop(zen, cell.max))]])]
   : [["人数", `${cell.n}人`], ["平均点", fmt(cell.mean)], ...(yo ? [[yo.name, yo.text]] : []), ["中央値", fmt(cell.median)],
   ["最高点", cell.ranking[0].score], ["満点", cell.max]]).forEach(([k, v]) => {
    const d = document.createElement("div"); d.textContent = k;
    const b = document.createElement("b"); b.textContent = v; d.append(b); $("detailStats").append(d);
  });
  const mine = shownScore(cell), r = mine === null || !nat ? null : myRank(cell, mine);   // 順位は、上の欄に入っている点で出す。全国の分布が無い回は、上の行に順位が出ている
  $("myRank").hidden = !r;
  if (r) {
    $("myRank").innerHTML = "";
    $("myRank").append(siteLine(cell, r));
  }
  toKyotsu(cell);
  const dan = "段階は、全国の受験者を9つに分けたもので、9がいちばん上（上位 約4%）です。";
  if (zen && zen.pred) $("histNote").textContent = `予想の分布です。平均点の予想がずれると、上位%も数ポイントずれます。この回を解いたのは${cell.n}人です。予想の平均点が、実際の平均点の±${5 * cell.max / 100}点に入る見込みは、約${Math.round(ataru(cell.n))}%です。50人いれば約90%で、人数が少ないほど当てになりません。上位%の幅は、3回に2回が入る大きさです。どちらも本試験で確かめたもので、パック・予想問題集・模試では、まだ確かめられていません。${dan}「同じ順位の点」は、その年の本試験で同じ順位になる点です。`;
  else if (zen) $("histNote").textContent = `段階は、大学入試センターが全国の受験者を9つに分けたもので、9がいちばん上（上位 約4%）です。${zen.s ? "この年は1点ごとの表がないので、公表された9段階の区切りをつないだ形です。上位の割合は、2ポイントほどずれることがあります。出典：大学入試センター「段階表示換算表」。" : "出典：大学入試センター「科目別成績分布」。"}「同じ順位の点」は、その年の本試験で同じ順位になる点です。`;
  else {
  $("histNote").textContent = mine === null
    ? "棒を押すと人数が出ます。" : "強い色の棒が、あなたの点数が入る区間です。";
  $("histNote").textContent += `点線は、送った人の平均点です。${yo ? `実線は、${yo.name === "本番換算" ? "全国の受験生が本番で受けたときの平均点（予想）" : "公表された全国の平均点"}です。` : ""}右はしの棒は、満点の人です。`;
  }
  const t = $("rankTable");
  t.innerHTML = "";
  // 載せるのは、満点の7割以上（200点満点なら140点から）で、ニックネームの掲載を希望した記録だけ。
  // 匿名の記録は行ごと出さない（分布・平均・自分の順位には入ったまま）。順位は全体の中での順位のまま。
  const listed = (cell.ranking || []).filter(e => e.nickname && cell.max && e.score >= cell.max * 0.7);
  $("rankEmpty").hidden = listed.length > 0;
  t.hidden = listed.length === 0;
  if (listed.length) {
    const head = document.createElement("tr");
    head.append(th("順位"), th("ニックネーム"), th("点数", "num"));
    t.append(head);
  }
  const rows = showAll ? listed : listed.slice(0, 10);
  rows.forEach(e => {
    const tr = document.createElement("tr");
    tr.append(td(`${e.rank}位`), td(e.nickname), td(e.score, "num"));
    t.append(tr);
  });
  $("showAll").hidden = listed.length <= 10;
  $("showAll").textContent = showAll ? "上位10人だけ表示" : `すべて表示（${listed.length}人）`;
  renderChart(cell);
}

// ?k=問題集名&r=回（同じ名前の回が2科目にあるページでは &s=科目）で、その回を開ける
function cellQuery(c) {
  const q = new URLSearchParams(); q.set("k", c.book || "本番"); if (c.round !== null) q.set("r", c.round);
  const first = [...CELLS].sort(pageOrder).find(x => x.book === c.book && x.round === c.round);
  if (first && first.key !== c.key) q.set("s", c.subject);
  return "?" + q.toString();
}
function cellFromQuery() {
  const q = new URLSearchParams(location.search), k = q.get("k"); if (!k) return null;
  const book = k === "本番" ? "" : k, r = q.get("r"), s = q.get("s");
  return [...CELLS].sort(pageOrder).find(c => c.book === book && (r === null || c.round === Number(r)) && (!s || c.subject === s)) || null;
}
function openDetail(key) {
  const cell = CELLS.find(c => c.key === key);
  if (!cell) return;
  $("detailCell").value = key;
  showAll = false;
  renderDetail();
  history.replaceState(null, "", cellQuery(cell));
  $("detailCard").scrollIntoView({behavior: "smooth", block: "start"});
}

// ---- 成績表（予備校の成績表のように：順位・偏差値・平均点、本番換算、大問ごとの復習の提案） ----
const NAT = window.NATIONAL_STATS || {};   // 共通テスト本試の全国の平均点・標準偏差・大問ごとの平均（センター公表）
const ANCHOR_MIN = 10;                      // 本番換算に使う「過去問本試の記録」の最低人数
const GAP = 15;                              // 復習の候補にする、得点率の差（ポイント）
let ANCHORS = {};

function popStats(xs) {
  const n = xs.length, m = xs.reduce((a, x) => a + x, 0) / n;
  return {n, m, sd: Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / n)};
}
/* このサイトの人たちが、過去問の本試（全国の平均点・標準偏差が分かっている回）を解いたときの位置。
   d＝全国平均から標準偏差いくつ分上か、k＝ばらつきが全国の何倍か。予想問題集の点数を本番の物差しに直すのに使う。 */
function anchorOf(subject) {
  const zs = [], books = [];
  for (const book in NAT) {
    const nat = NAT[book][subject];
    const cell = STATS.practice.find(c => c.subject === subject && c.book === book && c.ranking);
    if (!nat || !cell) continue;
    cell.ranking.forEach(r => zs.push((r.score - nat.mean) / nat.sd));
    books.push(book);
  }
  if (zs.length < ANCHOR_MIN) return {ok: false, n: zs.length};
  const z = popStats(zs);
  return z.sd > 0.05 ? {ok: true, n: z.n, d: z.m, k: z.sd, books} : {ok: false, n: z.n};
}
const dev1 = x => (Math.round(x * 10) / 10).toFixed(1);

function reportHtml(m, cell) {
  const esc = t => String(t).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const st = popStats(cell.ranking.map(r => r.score));
  const rk = myRank(cell, m.score);
  const siteDev = st.sd > 0 ? 50 + 10 * (m.score - st.m) / st.sd : null;
  const nat = NAT[cell.book] && NAT[cell.book][cell.subject];
  let natDev = null, natMean = null, natNote = "";
  const zen = window.HSICHI ? HSICHI(cell.subject, cell.book, cell.round, m.score, cell.max) : null, whole = !m.sections || m.sections.reduce((a, x) => a + x.max, 0) >= cell.max;
  if (nat) {   // 過去問の本試：実際の全国の物差しで出せる
    natDev = 50 + 10 * (m.score - nat.mean) / nat.sd; natMean = nat.mean;
    natNote = `実際の${cell.book}の全国（${nat.n.toLocaleString("ja-JP")}人）の平均点・標準偏差から`;
  } else {
    const a = ANCHORS[cell.subject];
    if (a && a.ok && st.sd > 0) {
      natDev = 50 + 10 * (a.d + a.k * (m.score - st.m) / st.sd);
      natMean = st.m - a.d * st.sd / a.k;
      natNote = `本番換算：このサイトの人が過去問の本試を解いたときの位置（${a.n}人分）から出しています`;
    } else {
      natNote = `本番換算は、この科目の過去問本試（2023〜2026）の記録が${ANCHOR_MIN}人分たまると出ます（いま${a ? a.n : 0}人分）`;
    }
  }
  const secMax = m.sections ? m.sections.reduce((a, x) => a + x.max, 0) : 0;
  const full = m.sections ? Math.min(cell.max, secMax) : cell.max;
  const kpi = (k, v, sub, main) => `<div class="kpi${main ? " main" : ""}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${sub || ""}</div></div>`;
  let html = `<div class="kpis">` +
    kpi("点数", `${m.score}<small> / ${full}</small>`, full < cell.max ? `入れた大問だけ（満点 ${cell.max}）` : "", true) +
    (zen && whole ? kpi(zen.pred ? "全国の位置（予想）" : "全国の位置", `<small>上位</small> ${zen.text}`, zen.pred ? "この回の難しさの予想から" : "公表された全国の分布から") : "") +
    kpi(nat ? "偏差値（全国）" : "偏差値（本番換算）", natDev === null ? "—" : dev1(natDev), nat ? "実際の本試" : "推定") +
    kpi(nat ? "全国平均" : "全国平均（推定）", natMean === null ? "—" : fmt(Math.round(natMean * 10) / 10), "") +
    kpi("このサイトの<wbr>平均点", fmt(Math.round(st.m * 10) / 10), natMean !== null && window.HSICHI ? HSICHI.sa(st.m, natMean, cell.max, !nat) : `中央値 ${fmt(cell.median)}`) +
    kpi("このサイトの<wbr>順位", rk ? `${rk.rank}<small> / ${rk.n}人</small>` : "—", siteDev === null ? "" : `この中での偏差値 ${dev1(siteDev)}`) +
    `</div><div class="note" style="margin-top:6px">${esc(natNote)}</div>` +
    adjTextsOf([[cell.book, cell.subject]]).map(t => `<div class="note" style="margin-top:6px">${esc(t)}</div>`).join("");

  // 大問ごと：自分の得点率と、みんな（過去問の本試なら全国）の得点率をくらべる
  if (!m.sections) {
    html += `<div class="note" style="margin-top:10px">大問ごとの点数を入れて送ると、ここに「復習すべき大問」が出ます（<a href="${ROOT}kakomon.html">過去問演習</a>）。</div>`;
    return html;
  }
  const rows = m.sections.map(x => {
    const mine = 100 * x.score / x.max;
    const site = cell.sections ? (cell.sections.find(c => c.q === x.q) || {}).rate : null;
    const ns = nat && nat.sections ? nat.sections.find(c => c.q === x.q) : null;
    const natRate = ns ? 100 * ns.mean / ns.max : null;
    const ref = natRate !== null && natRate !== undefined ? natRate : (site === undefined ? null : site);
    return {q: x.q, score: x.score, max: x.max, mine, site: site === undefined ? null : site, natRate, ref, gap: ref === null ? null : ref - mine};
  });
  const refLabel = nat && nat.sections ? "全国" : "みんな";
  html += `<h4>大問ごと</h4><div class="tablewrap"><table><tr><th>大問</th><th>あなた</th><th>得点率</th><th>${refLabel}の得点率</th>` +
    (nat && nat.sections ? `<th>このサイト</th>` : "") + `<th>差</th></tr>` +
    rows.map(r => `<tr><td>第${r.q}問</td><td class="num">${r.score} / ${r.max}</td><td class="num">${dev1(r.mine)}%</td>` +
      `<td class="num">${r.ref === null ? "—" : dev1(r.ref) + "%"}</td>` + (nat && nat.sections ? `<td class="num">${r.site === null ? "—" : dev1(r.site) + "%"}</td>` : "") +
      `<td class="num ${r.gap === null ? "" : r.gap >= GAP ? "gap" : r.gap <= -GAP ? "good" : ""}">${r.gap === null ? "—" : (r.gap > 0 ? "−" : "+") + dev1(Math.abs(r.gap))}</td></tr>`).join("") +
    `</table></div>`;
  const review = rows.filter(r => r.gap !== null && r.gap >= GAP).sort((a, b) => b.gap - a.gap);
  html += `<h4>復習すべき大問</h4>`;
  if (review.length) {
    html += `<ul class="review">` + review.map(r => `<li><b>第${r.q}問</b>：あなた ${dev1(r.mine)}%／${refLabel} ${dev1(r.ref)}%` +
      (r.ref >= 60 ? `<span class="tag">${refLabel}が取れている所</span>` : "") + `</li>`).join("") + `</ul>` +
      `<div class="note">${refLabel}の得点率より ${GAP}ポイント以上低い大問を、差の大きい順に出しています。</div>`;
  } else if (rows.some(r => r.gap !== null)) {
    html += `<div class="note">${refLabel}と比べて大きく下回った大問はありません。</div>`;
  } else {
    html += `<div class="note">大問ごとの点数を送った人が${STATS.minN}人以上になると、比べられるようになります。</div>`;
  }
  return html;
}

// その回の、大問ごとの平均点と設問ごとの正答率は「平均点・正答率」のページにある（2021年からの過去問だけ）
const OLDPAGE = {"地理B": "chiri_b", "地理A": "chiri_a", "日本史B": "nihonshi_b", "日本史A": "nihonshi_a", "世界史B": "sekaishi_b", "世界史A": "sekaishi_a", "現代社会": "gensha", "倫理": "rinri", "政治・経済": "seikei", "倫理，政治・経済": "rinsei"};
function toKyotsu(cell) {
  let p = $("toKyotsu"); if (!p) { p = document.createElement("p"); p.id = "toKyotsu"; p.className = "note"; $("histNote").after(p); }
  const m = cell && /^(202[1-6])(本試|追試|第1日程|第2日程)$/.exec(cell.book), pg = m && (OLDPAGE[cell.subject] || (pageOfSub(cell.subject) || {}).id); p.textContent = ""; p.hidden = !pg; if (!pg) return;
  const a = document.createElement("a"); a.href = `${ROOT}kyotsu/${m[1]}/${pg}.html#p-mean`; a.textContent = `${m[1]}年 ${dispSub(cell.subject, cell.book)}の、大問ごとの平均点と設問ごとの正答率を見る`; p.append(a);
}

// ---- あなたの記録 ----
// 点数の取り消し（Code.gs の withdrawPost_）。送った記録は名前で控えてあるので、科目・問題集の id は config から引く
function withdrawBody(m) {
  const sb = ((CONFIG && CONFIG.subjects) || []).find(x => x.name === m.subject);
  if (!sb) return null;
  const code = m.code || localStorage.getItem("hoshitobu-survey:code") || "";
  if (m.kind === "honban") return {action: "withdraw", code, kind: "honban", subject: sb.id};
  const bk = ((CONFIG && CONFIG.books) || []).find(x => x.name === m.book);
  if (!bk) return null;
  const body = {action: "withdraw", code, kind: "practice", subject: sb.id, book: bk.id};
  if (bk.rounds !== "none" && m.round !== null && m.round !== undefined) body.round = m.round;
  return body;
}
function removeMineOf(m) {
  const same = r => r && r.kind === m.kind && keyOf(r.subject, r.book, r.round) === m.key;
  MINE = MINE.filter(r => !same(r));
  try {
    localStorage.setItem("hoshitobu-survey:mine", JSON.stringify((JSON.parse(localStorage.getItem("hoshitobu-survey:mine") || "[]")).filter(r => !same(r))));
    localStorage.setItem("hoshitobu-link:mine", JSON.stringify((JSON.parse(localStorage.getItem("hoshitobu-link:mine") || "[]")).filter(r => !same(r))));
    localStorage.setItem("hoshitobu-survey:wdAt", String(Date.now()));   // このあとは集計サーバーから最新を読む
  } catch (e) { /* 控えが読めなくてもよい */ }
}
function askUndo(item, m, what) {
  if (item.querySelector(".undo-ask")) return;
  const box = document.createElement("div"); box.className = "undo-ask"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "点数の取り消し");
  const p = document.createElement("p"); p.textContent = `${what} ${m.score}点 を取り消します。集計から外れ、同じマスにもう一度送れます。`;
  const go = document.createElement("button"); go.type = "button"; go.className = "go"; go.textContent = "取り消す";
  const no = document.createElement("button"); no.type = "button"; no.textContent = "やめる";
  const err = document.createElement("p"); err.className = "undo-err"; err.setAttribute("role", "alert");
  no.addEventListener("click", () => { box.remove(); item.querySelector(".acts .undo").focus(); });
  box.addEventListener("keydown", ev => { if (ev.key === "Escape") no.click(); });
  go.addEventListener("click", async () => {
    const body = withdrawBody(m);
    if (!body) { err.textContent = "科目や問題集の情報を読み込めませんでした。再読み込みしてからもう一度押してください"; return; }
    go.disabled = no.disabled = true; err.textContent = "";
    try {
      const res = await window.surveyApi.post(body);
      if (!res || !res.ok) { err.textContent = (res && res.error) || "取り消せませんでした。時間をおいてもう一度押してください"; return; }
      removeMineOf(m);
      $("mine").textContent = "";
      $("mineCard").hidden = true;
      renderMine();
      $("mineMsg").textContent = `${what}の点数を取り消しました。集計の数字は、再読み込みすると変わります。`;
      $("mineCard").hidden = false;
    } catch (e) {
      err.textContent = "通信に失敗しました。電波の良いところでもう一度押してください";
    } finally {
      go.disabled = no.disabled = false;
    }
  });
  box.append(p, go, no, err);
  item.append(box);
  go.focus();
}
// 記録が増えても縦に伸びないように、新しい3件だけ出し、残りはボタンで開く（2026-12-29 持ち主）
const MINE_TOP = 3;
let mineOpen = false;
function renderMine() {
  const firsts = [], seen = new Set();
  MINE.forEach(m => {
    const k = keyOf(m.subject, m.book, m.round);
    if (!seen.has(k)) { seen.add(k); firsts.push({...m, key: k}); }
  });
  if (!firsts.length) return;
  $("mineCard").hidden = false;
  const rest = document.createElement("div"); rest.id = "mineRest"; rest.hidden = !mineOpen;
  firsts.reverse().forEach((m, i) => {
    const box = i < MINE_TOP ? $("mine") : rest;
    const cell = CELLS.find(c => c.key === m.key);
    const item = document.createElement("div");
    item.className = "mine-item";
    const left = document.createElement("div");
    const what = document.createElement("div"); what.className = "what";
    what.textContent = `${m.kind === "honban" ? m.subject : dispSub(m.subject, m.book)}｜${m.kind === "honban" ? "2027 本番（自己採点）" : m.book + (m.round === null || m.round === undefined ? "" : ` 第${m.round}回`)}`;
    const rank = document.createElement("div"); rank.className = "rank";
    const r = cell ? myRank(cell, m.score) : null;
    const big = t => { const b = document.createElement("b"); b.textContent = t; return b; }, zen = m.kind === "practice" && window.HSICHI ? HSICHI(m.subject, m.book, m.round, m.score, cell ? cell.max : gMax(m.subject)) : null;
    rank.append(big(`${m.score}点`));
    if (zen) rank.append(zen.pred ? "　予想では、全国で上位 " : "　全国で上位 ", big(zen.text), `${zen.pred ? "" : "くらい"}（${zen.pred ? "本番換算の平均 約" : "全国平均 "}${zen.mean === null ? "" : zen.pred ? zen.mean : zen.mean.toFixed(1)}点）`);
    if (r) rank.append(siteLine(cell, r));
    else { const e = document.createElement("div"); e.className = "site-ichi"; e.textContent = `このサイトの中の順位は、${STATS.minN}人以上集まると出ます。`; rank.append(e); }
    left.append(what, rank);
    item.append(left);
    const acts = document.createElement("div"); acts.className = "acts";
    const to = pageOfSub(m.subject);
    if (cell && to) {
      const a = document.createElement("a");
      a.className = "go-dist"; a.href = cellHref(to, cell); a.textContent = "分布を見る";
      acts.append(a);
    }
    const un = document.createElement("button");
    un.type = "button"; un.className = "link undo"; un.textContent = "取り消す";
    const wtext = what.textContent.replace("｜", " ");
    un.setAttribute("aria-label", `${wtext} ${m.score}点を取り消す`);
    un.addEventListener("click", () => askUndo(item, m, wtext));
    acts.append(un);
    item.append(acts);
    box.append(item);
    if (cell && m.kind === "practice") {   // 成績表（いちばん新しい記録だけ開いておく）
      const rep = document.createElement("details");
      rep.className = "report";
      rep.open = !$("mine").querySelector("details.report") && box !== rest;
      rep.innerHTML = `<summary>成績表を見る</summary><div class="body">${reportHtml(m, cell)}</div>`;
      box.append(rep);
    }
  });
  const n = firsts.length - MINE_TOP;
  if (n <= 0) return;
  const b = document.createElement("button"), name = () => { b.textContent = mineOpen ? "3件だけにする" : `ほかの${n}件を見る`; b.setAttribute("aria-expanded", mineOpen); };
  b.type = "button"; b.className = "mine-more"; b.setAttribute("aria-controls", "mineRest"); name();
  b.addEventListener("click", () => { mineOpen = !mineOpen; rest.hidden = !mineOpen; name(); if (!mineOpen) b.scrollIntoView({block: "center", behavior: "instant"}); });
  $("mine").append(rest, b);
}

// ---- 科目別の一覧 ----
// 「本番換算」：全国の受験生が受けたときの平均点。本試は公表の全国平均、ほかは予想（honban-yosou.js）
const yosouOf = r => (window.HONBAN_YOSOU && HONBAN_YOSOU.cells[r.key]) || null;
// 表の中の点は、どの行も小数第1位まで書いて、位をそろえる（2026-12-29 本人）
const ten1 = v => v === null || v === undefined ? null : v.toFixed(1);
// o.shou＝同じ表に公表の平均（小数つき）がある、o.san＝同じ表に「参考」がある。無い行にも同じ幅を空けて、位をそろえる
function yosouTd(r, o) {
  const y = yosouOf(r), el = td(y ? (y.length > 1 ? `約${y[0]}` : ten1(y[0])) : null, "num yosou");
  if (y && o.shou && y.length > 1) { const e = document.createElement("span"); e.className = "shou"; e.setAttribute("aria-hidden", "true"); e.textContent = ".0"; el.append(e); }
  if (y) { const s = document.createElement("small"); s.textContent = y.length > 1 ? `±${y[1]}` : "公表"; el.append(s); if (y.length > 1 && fewOf(r.key)) { el.classList.add("sanko"); el.append(sankoTag()); } else if (o.san) { const e = document.createElement("small"); e.className = "sanko-t aki"; el.append(e); } }
  return el;
}
// 購入リンク。予想問題集は、その科目の表で最初に出る回（ふつうは第1回）にだけ、予想問題集のページ（books.html）へ送る（2026-12-28 本人）。パックは市販の物にだけ、Amazon の紹介リンクを付ける。本番の2日め（1/17）からは出さない（books.js と同じ）
const BUY_UNTIL = new Date("2027-01-17T00:00:00+09:00");
function buyLinks(rows) {
  const out = new Map(), used = new Set(), sb = ((CONFIG && CONFIG.subjects) || []).find(x => rows[0] && x.name === rows[0].subject);
  if (!sb || new Date() >= BUY_UNTIL) return out;
  const books = (window.HOSHITOBU_BOOKS || {})[sb.id] || {}, packs = window.HOSHITOBU_PACKS || {};
  rows.forEach(r => {
    const bk = CONFIG.books.find(x => x.name === r.book), id = bk && bk.id;
    const b = !id ? null : {pzkai: packs.zkai, psundai: packs.sundai, pkawai: packs.kawai}[id] || (books[id] ? bookPage(id) : null);
    if (b && !used.has(id)) { used.add(id); out.set(r, b); }
  });
  return out;
}
const bookPage = id => ["sundai", "kawai", "zkai"].includes(id) ? {page: id, title: {sundai: "駿台（青本）", kawai: "河合（黒本）", zkai: "Z会（緑本）"}[id]} : null;
// 市販のパックは全科目の合計の表にも付ける（1冊に全科目が入っている）
function buyPack(book) {
  const bk = ((CONFIG && CONFIG.books) || []).find(x => x.name === book), packs = window.HOSHITOBU_PACKS || {};
  return bk && new Date() < BUY_UNTIL && packs[{pzkai: "zkai", psundai: "sundai", pkawai: "kawai"}[bk.id]] || null;
}
function buyLink(b) {
  const a = document.createElement("a"), pr = document.createElement("small");
  if (b.page) { a.className = "buy"; a.href = `${ROOT}books.html?pub=${b.page}#subjects`; a.textContent = "本を見る →"; a.setAttribute("aria-label", `${b.title}の予想問題集を、科目ごとに見る`); return a; }
  a.className = "buy"; a.href = b.url; a.target = "_blank"; a.rel = "sponsored noopener"; a.referrerPolicy = "origin";
  a.setAttribute("aria-label", `PR ${b.title}をAmazonで見る（別の窓で開きます）`);
  pr.textContent = "PR"; a.append(pr, "Amazon ↗");
  return a;
}
// 現役・浪人の見出し：config の順。config に無い名前が集計にあれば、後ろに足す
function gradeLabels() {
  const has = [...STATS.honban, ...STATS.practice].flatMap(r => (r.grades || []).map(g => g.grade));
  const conf = ((CONFIG && CONFIG.grades) || []).map(g => g.label);
  return has.length ? [...new Set([...conf, ...has])] : [];
}
function table(rows, firstCols, view, withYosou) {
  const split = view === "bands" || view === "grades";   // 学力帯・現役と浪人は、平均点を横にならべる表
  const buy = split ? new Map() : buyLinks(rows);
  if ([...buy.values()].some(b => !b.page)) $("buyNote").hidden = false;
  const yosou = !split && (withYosou || rows.some(yosouOf));   // 科目のページでは、どの種類の表も同じ列にそろえる
  const yo = {shou: rows.some(x => (yosouOf(x) || []).length === 1), san: rows.some(x => (yosouOf(x) || []).length > 1 && !locked(x.subject, x.book) && fewOf(x.key))};
  const wrap = document.createElement("div");
  wrap.className = "tablewrap";
  const t = document.createElement("table");
  const head = document.createElement("tr");
  firstCols.forEach(c => head.append(th(c.label)));
  if (view === "bands") STATS.bandLabels.forEach(b => head.append(th(b, "num")));
  else if (view === "grades") gradeLabels().forEach(g => head.append(th(g, "num")));
  else head.append(th("人数", "num"), th("平均点", "num"), th("中央値", "num"), ...(yosou ? [th("本番換算", "num")] : []), ...(buy.size ? [th("")] : []));
  t.append(head);
  let shelf = new Set(rows.map(shelfOf)).size > 1 ? "" : shelfOf(rows[0]);   // 種類が1つだけの表は、見出しと同じ言葉になるので、区切りの行を入れない
  for (const r of rows) {
    if (shelfOf(r) !== shelf) {   // 本試験・追試験・パック… の区切りの行
      shelf = shelfOf(r);
      const tr = document.createElement("tr"), c = td(shelf); tr.className = "shelf"; c.colSpan = head.children.length; tr.append(c); t.append(tr);
    }
    const tr = document.createElement("tr");
    firstCols.forEach((c, k) => {
      const e = td(c.get(r)), at = r.round === null ? 0 : firstCols.length - 1;   // 回の名前（回が無い本は、問題集の名前）を押すと、上のグラフがその回になる
      if (k === at && e.textContent !== DASH && CELLS.some(x => x.key === r.key)) {
        const a = document.createElement("a"); a.className = "kai"; a.href = cellQuery(r); a.textContent = e.textContent; a.title = "分布と順位を見る";
        a.addEventListener("click", ev => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); openDetail(r.key); });
        e.textContent = ""; e.append(a);
      }
      tr.append(e);
    });
    if (locked(r.subject, r.book)) {
      const c = document.createElement("td"); c.className = "kagi-td"; c.append(kagiBody(r.book, r.subject, true, "平均点を見るには："));
      if (!split) tr.append(td(r.n, "num")); c.colSpan = head.children.length - tr.children.length - (!split && buy.size ? 1 : 0); tr.append(c);
      if (!split && buy.size) { const e = document.createElement("td"); e.className = "buycell"; if (buy.has(r)) e.append(buyLink(buy.get(r))); tr.append(e); }
    }
    else if (view === "bands") r.bands.forEach(b => tr.append(td(ten1(b.mean), "num")));
    else if (view === "grades") gradeLabels().forEach(g => { const x = (r.grades || []).find(v => v.grade === g); tr.append(td(ten1(x ? x.mean : null), "num")); });
    else {
      const tn = r.n === null ? tarinai(r, true) : null;
      if (tn) { const c = document.createElement("td"); c.colSpan = 3; c.className = "kagi-td tarinai"; c.append(tn); tr.append(c); }
      else tr.append(td(r.n, "num"), td(ten1(r.mean), "num"), td(ten1(r.median), "num")); if (r.n !== null && r.n < 5) [...tr.children].slice(-2).forEach(c => c.classList.add("sanko"));
      if (yosou) tr.append(yosouTd(r, yo));
      if (buy.size) { const c = document.createElement("td"); c.className = "buycell"; if (buy.has(r)) c.append(buyLink(buy.get(r))); tr.append(c); }
    }
    t.append(tr);
  }
  wrap.append(t);
  return wrap;
}

// 見出しの行を上に残す。画面に収まる表は CSS の sticky、横にはみ出す表（スマホ）は見出しの写しを重ねる
function fitTables() {
  document.querySelectorAll(".headcopy").forEach(h => h.remove());
  const ws = [...document.querySelectorAll("#honban .tablewrap, #practice .tablewrap")];
  ws.forEach(w => { w.classList.remove("fit"); w.style.marginTop = ""; });
  const m = ws.map(w => ({fit: w.scrollWidth <= w.clientWidth + 1, h: w.querySelector("tr").offsetHeight, tw: w.querySelector("table").offsetWidth,
                          cols: [...w.querySelector("tr").children].map(c => c.getBoundingClientRect().width)}));
  ws.forEach((w, i) => {
    w.classList.toggle("fit", m[i].fit);
    if (m[i].fit) return;
    const box = document.createElement("div"), t = document.createElement("table"), row = w.querySelector("tr").cloneNode(true);
    box.className = w.classList.contains("mtx") ? "headcopy mtx" : "headcopy"; box.setAttribute("aria-hidden", "true");
    t.style.width = `${m[i].tw}px`;
    [...row.children].forEach((c, k) => { c.style.width = `${m[i].cols[k]}px`; c.style.boxSizing = "border-box"; });
    t.append(row); box.append(t);
    box.style.height = `${m[i].h}px`; w.style.marginTop = `${-m[i].h}px`;
    w.before(box);
    const pin = w.classList.contains("mtx") ? row.firstChild : null;   // 左の列を残す表は、見出しの左端も残す
    const sync = () => { t.style.transform = `translateX(${-w.scrollLeft}px)`; if (pin) pin.style.transform = `translateX(${w.scrollLeft}px)`; };
    w.onscroll = sync; sync();
  });
}
let fitW = innerWidth;
addEventListener("resize", () => { if (innerWidth !== fitW) { fitW = innerWidth; fitTables(); } });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTables);

function card(title, sub, content) {
  const c = document.createElement("div");
  c.className = "card";
  const h = document.createElement("h2");
  h.textContent = title;
  c.append(h);
  if (sub) { const n = document.createElement("div"); n.className = "note"; n.textContent = sub; c.append(n); }
  c.append(content);
  return c;
}

const cellHref = (page, c) => { const q = new URLSearchParams({k: c.book || "本番"}); if (c.round !== null) q.set("r", c.round); if (page.old.includes(c.subject) || page.subs[0] !== c.subject) q.set("s", c.subject); return `${ROOT}shuukei/${page.id}.html?${q}`; };
function goTo(id) {
  const el = document.getElementById(id); if (!el) return false;
  el.scrollIntoView({behavior: "instant", block: "start"});
  const h = el.querySelector("h2"); if (h) { h.tabIndex = -1; h.focus({preventScroll: true}); }
  return true;
}
// 表や字の読みこみで位置が動くので、少し待ってからもう一度合わせる（自分で動かしはじめたら、合わせない）
function settle(fn) {
  let moved = false; ["wheel", "touchstart", "keydown", "pointerdown"].forEach(t => addEventListener(t, () => { moved = true; }, {once: true, passive: true}));
  [60, 500, 1200].forEach(ms => setTimeout(() => { if (!moved) fn(); }, ms));
}

// 全科目の合計（1000点満点）：科目ごとの「本番換算」を足す。国語200・数学200・英語200・理科2科目200・社会100・情報100。1科目でも足りない回は出さない
// ± は、科目ごとの ± に、全科目がそろって外れる分（19点）を合わせた目安（_横断/予想平均点/v2/zu_v2.py と同じ）
const GOUKEI = {course: "ri", ri: {rika: "物理,化学", shakai: "地理総合・地理探究"}, bun: {rika: "化学基礎,生物基礎", shakai: "歴史総合・日本史探究,歴史総合・世界史探究"}};
const pairs = (list, ng) => list.flatMap((a, i) => list.slice(i + 1).filter(b => !(ng && ng(a, b))).map(b => [a + "," + b, [a, b].map(x => /基礎$/.test(x) ? x : GNAME[x] || x).join("・")]));
const GNAME = {"数学IA": "数学IA", "数学IIBC": "数学IIBC", "物理基礎": "物基", "化学基礎": "化基", "生物基礎": "生基", "地学基礎": "地基", "情報I": "情報I", "地理総合・地理探究": "地理", "歴史総合・日本史探究": "日本史", "歴史総合・世界史探究": "世界史", "公共・倫理": "倫理", "公共・政治経済": "政経"};
const SHAKAI = ["地理総合・地理探究", "歴史総合・日本史探究", "歴史総合・世界史探究", "公共・倫理", "公共・政治経済"];
const GOPT = {
  ri: {rika: ["理科", pairs(["物理", "化学", "生物", "地学"])], shakai: ["社会", SHAKAI.map(s => [s, GNAME[s]])]},
  bun: {rika: ["理科基礎", pairs(["物理基礎", "化学基礎", "生物基礎", "地学基礎"])], shakai: ["社会", pairs(SHAKAI, (a, b) => /^公共/.test(a) && /^公共/.test(b))]},   // 公民どうしの2科目は受けられない
};
// 2021〜2024年は、社会は前の課程の科目（日本史B など）を使う。情報は無かったので、2025・2026年の平均を入れる（本試験は本試験どうし、追試験は追試験どうし。± は2つの年の差の半分）
const SHAKAI_OLD = {"地理総合・地理探究": "地理B", "歴史総合・日本史探究": "日本史B", "歴史総合・世界史探究": "世界史B", "公共・倫理": "倫理", "公共・政治経済": "政治・経済"};
function goukeiRows(subs) {
  const cells = (window.HONBAN_YOSOU || {}).cells || {}, by = new Map(), out = [];
  Object.keys(cells).forEach(k => { const [s, b, r] = k.split("|"), id = b + "|" + r; if (!by.has(id)) by.set(id, {book: b, round: r === "" ? null : +r, c: {}}); by.get(id).c[s] = cells[k]; });
  const jouhou = kind => { const v = [2025, 2026].map(y => cells[`情報I|${y}${kind}|`]); return v[0] && v[1] ? [(v[0][0] + v[1][0]) / 2, Math.abs(v[0][0] - v[1][0]) / 2] : null; };
  by.forEach(x => {
    if (/^センター/.test(x.book)) return;
    const old = /^202[1-4](本試|追試|第[12]日程)/.test(x.book);
    const v = subs.map(s => !old ? x.c[s] : s === "情報I" ? jouhou(/追試|第2日程/.test(x.book) ? "追試" : "本試") : x.c[SHAKAI_OLD[s] || s]);
    const keys0 = s => keyOf(s, x.book, x.round);
    if (!v.every(Boolean)) {   // 模試・予想問題集・パックは、予想の出ていない科目があっても、半分より多くそろえば「—」のまま載せる（2026-12-29 本人「穴あきでも」）。合計は出さない
      if (["模試", "予想問題集", "パック"].includes(shelfOf(x)) && v.filter(Boolean).length * 2 > v.length) out.push({book: x.book, round: x.round, old, v, keys: subs.map(keys0), total: null, pm: null, ana: v.filter(Boolean).length});
      return;
    }
    const main = v.filter((y, i) => !(old && subs[i] === "情報I"));   // 全科目がそろって外れる分（19点）は、公表の平均だけの回には足さない
    const keys = subs.map(s => old && s === "情報I" ? null : keyOf(old && SHAKAI_OLD[s] || s, x.book, x.round));
    out.push({book: x.book, round: x.round, old, v, keys, total: v.reduce((a, y) => a + y[0], 0),
      pm: v.every(y => y.length === 1) ? null : Math.sqrt(v.reduce((a, y) => a + (y[1] || 0) ** 2, 0) + (main.every(y => y.length === 1) ? 0 : 361))});
  });
  return out.sort(byCellOrder);
}
// 偏差値：2021〜2026年の本試験（6回）の平均点の中で、その回がどのあたりか（科目ごと）。どの科目も、どの問題集も、同じ6回とくらべる
// 追試験は入れない（2026-12-28 本人。2022追試の1回だけで、数学IAの散らばりが大きく広がるため）
// 2024年までの社会は旧課程の科目でくらべる。6回（情報I は2回）では散らばりが決まりにくいので、どの科目も、全科目の本試験の散らばり（4回分の重み）と合わせて見積もる
const KAKO = /^202[1-6](本試|第1日程)$/;
const gMax = s => s === "国語" ? 200 : /基礎$/.test(s) ? 50 : 100;
const heikin = l => l.reduce((a, x) => a + x, 0) / l.length, bunsan = l => { const m = heikin(l); return l.reduce((a, x) => a + (x - m) ** 2, 0) / l.length; };
function kijun() {   // 科目ごとの、くらべる平均点 m と散らばり sd（どちらも点）
  const by = {}, name = {}, out = {}; Object.entries(SHAKAI_OLD).forEach(([n, o]) => { name[o] = n; });
  Object.entries((window.HONBAN_YOSOU || {}).cells || {}).forEach(([k, v]) => { const [s0, b] = k.split("|"); if (!KAKO.test(b)) return; const s = /^202[1-4]/.test(b) && name[s0] || s0; (by[s] = by[s] || []).push(v[0] / gMax(s)); });
  const many = Object.values(by).filter(l => l.length >= 5), all = many.reduce((a, l) => a + l.length, 0); if (!all) return out;
  const v0 = many.reduce((a, l) => a + bunsan(l) * l.length, 0) / all;
  Object.entries(by).forEach(([s, l]) => { if (l.length >= 2) out[s] = {m: heikin(l) * gMax(s), sd: Math.sqrt((bunsan(l) * l.length + v0 * 4) / (l.length + 4)) * gMax(s), n: l.length}; });
  return out;
}
function monosashi(subs, rows) {
  const K = kijun(), f = (m, sd) => sd > 0 ? x => 50 + 10 * (x - m) / sd : null, t = rows.filter(r => KAKO.test(r.book)).map(r => r.total);
  return {each: subs.map(s => K[s] ? f(K[s].m, K[s].sd) : null), total: t.length >= 5 ? f(heikin(t), Math.sqrt(bunsan(t))) : null};
}
// 回の平均点の高さは5段階で出す（2026-12-29 持ち主「偏差値は5段階にするか」）。境は偏差値の 35・45・55・65
// 5人未満の回は「参考」。予想の当たり外れを確かめたのは、5人以上が解いた本試験だけ（計算方法のページ）
// 点数を送った人の数。3人未満の回は集計に数が無い。予想は2人からしか出ないので、予想のある回なら2人
const ninOf = k => { const i = k.indexOf("|"), o = INDEX && INDEX.nin && INDEX.nin[k.slice(0, i)]; return !(INDEX && INDEX.nin) ? null : (o && o[k.slice(i + 1)]) || 2; };
const fewOf = k => !!(INDEX && INDEX.few && INDEX.few.includes(k)), sankoTag = () => { const s = document.createElement("small"); s.className = "sanko-t"; s.textContent = "参考"; return s; };
const GODAN = ["低い", "低め", "並", "高め", "高い"], godan = p => p < 35 ? 0 : p < 45 ? 1 : p < 55 ? 2 : p < 65 ? 3 : 4;
const godanText = (h, v, pm) => { const a = godan(h(v - (pm || 0))), b = godan(h(v + (pm || 0))); return a === b ? GODAN[a] : `${GODAN[a]}〜${GODAN[b]}`; };
const SHUPPAN = ["駿台 実戦問題集（青本）", "河合 共通テスト総合問題集（黒本）", "Z会 実戦模試（緑本）", "代ゼミ 実戦問題集（白本）"];
// 予想問題集ごとの平均：解いた人数に関わらず、どの回も同じ重みで平均する。1回ずつの行と同じ強さで言うために、±と幅も付ける（12/29）
// ±：科目ごとに √（各回の±²の和）÷回数、そこへ全科目がそろって外れる分 19点を、いちばん回数の少ない科目の回数で割って足す。2回以下の科目は「参考」、半分より多くが参考なら合計も「参考」
function shuppanRows(subs) {
  const cells = Object.entries((window.HONBAN_YOSOU || {}).cells || {});
  return SHUPPAN.map(b => ({book: b, v: subs.map(s => { const l = cells.filter(([k]) => k.startsWith(`${s}|${b}|`)).map(x => x[1]); return l.length ? {n: l.length, hito: cells.filter(([k]) => k.startsWith(`${s}|${b}|`)).reduce((a, x) => a + (ninOf(x[0]) || 0), 0), m: l.reduce((a, x) => a + x[0], 0) / l.length, e: Math.sqrt(l.reduce((a, x) => a + (x[1] || 0) ** 2, 0)) / l.length} : null; })}))
    .filter(r => r.v.some(Boolean)).map(r => ({...r, total: r.v.every(Boolean) ? r.v.reduce((a, x) => a + x.m, 0) : null, pm: r.v.every(Boolean) ? Math.sqrt(r.v.reduce((a, x) => a + x.e ** 2, 361 / Math.min(...r.v.map(x => x.n)))) : null, sanko: r.v.filter(x => x && x.n <= 2).length * 2 > r.v.length}));
}
function goukeiCard() {
  const box = document.createElement("div"), seg = document.createElement("div"), sels = document.createElement("div"), body = document.createElement("div");
  seg.className = "seg"; seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "理系・文系"); sels.className = "inline goukei-sel"; body.className = "goukei-wide";
  [["ri", "理系"], ["bun", "文系"]].forEach(([k, l]) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = l; b.dataset.course = k;
    b.addEventListener("click", () => { GOUKEI.course = k; pick(); draw(); fitTables(); }); seg.append(b);
  });
  function pick() {
    seg.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.course === GOUKEI.course)));
    sels.innerHTML = "";
    ["rika", "shakai"].forEach(k => {
      const now = GOUKEI[GOUKEI.course], [l, o] = GOPT[GOUKEI.course][k], d = document.createElement("div"), lb = document.createElement("label"), se = document.createElement("select"); lb.textContent = l; lb.htmlFor = se.id = "goukei-" + k;
      o.forEach(([v, t]) => { const p = document.createElement("option"); p.value = v; p.textContent = t; se.append(p); }); se.value = now[k];
      se.addEventListener("change", () => { now[k] = se.value; draw(); fitTables(); }); d.append(lb, se); sels.append(d);
    });
  }
  const small = t => { const e = document.createElement("small"); e.textContent = t; return e; };
  const dist = document.createElement("div"); dist.className = "dist"; dist.hidden = true; dist.setAttribute("role", "region"); dist.setAttribute("aria-label", "選んだ回の点数分布");
  let on = null, zmode = true;   // いま分布を出しているマス。本試験は全国の分布から見せる
  const canvas = document.createElement("canvas"); canvas.setAttribute("role", "img");
  function paint() {   // 科目のページの「分布と順位」と同じ描き方
    if (dist.hidden || !on || !on.cell) return;
    const W = canvas.clientWidth, H = canvas.clientHeight, dpr = window.devicePixelRatio || 1, ctx = canvas.getContext("2d");
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    COLOR = pageColors();
    const z = !!zenOf(on.cell) && (zmode || !on.cell.ranking);
    const g = z ? drawZenkoku(ctx, W, H, on.cell, myFirstScore(on.cell), false) : drawHistogram(ctx, W, H, on.cell, myFirstScore(on.cell), false);
    canvas.setAttribute("aria-label", "点数分布。" + geomText(g));
    body.style.setProperty("--dist-h", `${dist.offsetHeight}px`);
  }
  addEventListener("resize", () => { if (dist.isConnected) paint(); });
  function closeDist(back) {
    if (!on) return;
    const t = on.tile, y = t.getBoundingClientRect().top; t.setAttribute("aria-pressed", "false"); on = null; dist.hidden = true; body.style.removeProperty("--dist-h");
    if (back && t.isConnected) { scrollBy({top: t.getBoundingClientRect().top - y, behavior: "instant"}); t.focus({preventScroll: true}); }
  }
  dist.addEventListener("keydown", e => { if (e.key === "Escape") closeDist(true); });
  body.addEventListener("keydown", e => { if (e.key === "Escape") closeDist(true); });
  async function openDist(tile, key, info) {
    if (on && on.tile === tile) { closeDist(true); return; }
    const y = tile.getBoundingClientRect().top; if (on) on.tile.setAttribute("aria-pressed", "false");
    const me = on = {tile, cell: null}; tile.setAttribute("aria-pressed", "true"); dist.hidden = false; dist.innerHTML = "";
    const [subject, book, round] = key.split("|"), to = pageOfSub(subject);
    let cell = CELLS.find(c => c.key === key);
    if (!cell) {
      const only = {subject, book, round: round === "" ? null : +round, key, max: gMax(subject)};
      if (zenOf(only)) cell = only;   // 本試験は、全国の分布だけなら読みこまない
      else {
        dist.textContent = "読み込んでいます…";
        try { await loadPages([to.id]); } catch (e) { if (on === me) dist.textContent = "読み込めませんでした。時間をおいてもう一度押してください。"; return; }
        if (on !== me) return;
        cell = CELLS.find(c => c.key === key) || null; dist.innerHTML = "";
      }
    }
    on.cell = cell;
    const x = document.createElement("button"); x.type = "button"; x.className = "link"; x.textContent = "閉じる"; x.addEventListener("click", () => closeDist(true));
    if (!cell) { const p = document.createElement("p"); p.textContent = "この回は、まだ分布を出せる人数がありません。"; dist.append(p, x); return; }
    const l = document.createElement("div"), h = document.createElement("h3"), p1 = document.createElement("p"), p2 = document.createElement("p"), acts = document.createElement("div");
    h.textContent = `${dispSub(cell.subject, cell.book)}｜${cellBase(cell)}`;
    const sentLine = c => { p1.textContent = ""; p1.append(`送った ${c.n}人の平均 `); const b1 = document.createElement("b"); b1.textContent = `${fmt(c.mean)}点`; p1.append(b1, `・中央値 ${fmt(c.median)}点`); };
    if (cell.ranking) sentLine(cell);
    p2.append(info.kouhyou ? "全国の平均 " : "本番換算 "); const b2 = document.createElement("b"); b2.textContent = (info.kouhyou ? "" : "約") + info.text + "点"; p2.append(b2, info.h === null ? "" : `・本試験6回の中では「${info.h}」`);
    l.append(h, p1, p2);
    const mine = myFirstScore(cell), rk = mine === null ? null : myRank(cell, mine);
    const z = zenOf(cell);
    if (z) {
      const p4 = document.createElement("p"); if (mine !== null) zenLine(cell, mine, p4); else p4.textContent = `全国の8割以上 ${pctText(zenTop(z, cell.max * .8), z.s)}・9割以上 ${pctText(zenTop(z, cell.max * .9), z.s)}`; l.append(p4); if (rk) l.append(siteLine(cell, rk));
      const sw = document.createElement("button"), name = () => { sw.textContent = zmode || !on.cell.ranking ? "送った人の分布" : "全国の分布"; }; sw.type = "button"; sw.className = "link";
      if (!cell.ranking) zmode = true;
      name();
      sw.addEventListener("click", async () => {
        if (!on.cell.ranking) {
          sw.disabled = true;
          try { await loadPages([to.id]); } catch (e) { sw.disabled = false; return; }
          const full = CELLS.find(c => c.key === key); sw.disabled = false;
          if (!on || on !== me) return;
          if (!full) { p1.textContent = "送った点数は、まだ分布を出せる人数がありません。"; sw.hidden = true; return; }
          on.cell = full; sentLine(full); zmode = false;
        } else zmode = !zmode;
        name(); paint();
      });
      acts.append(sw);
    }
    if (!z && mine !== null) { if (natOf(cell)) { const p5 = document.createElement("p"); zenLine(cell, mine, p5); l.append(p5); } if (rk) l.append(siteLine(cell, rk)); }
    const more = document.createElement("a"); more.className = "go-dist"; more.href = cellHref(to, cell); more.textContent = z ? "点数を入れる" : "ランキングを見る";
    acts.className = "acts"; acts.append(more, x); l.append(acts); dist.append(l, canvas); paint();
    // 押したマスを同じ場所に保つ。分布に隠れるときは、見える所まで下げる
    const now = tile.getBoundingClientRect().top, low = (parseFloat(getComputedStyle(dist).top) || 0) + dist.offsetHeight + 48;
    scrollBy({top: now - Math.max(y, low), behavior: "instant"});
  }
  // マス1つ。分布のある回（key）はボタンにする
  const mass = (text, v, h, cls, key, name, kouhyou, pm) => {
    const p = h ? h(v) : null, ht = p === null ? null : godanText(h, v, pm), c = td("", cls || ""), cell = key && pageOfSub(key.split("|")[0]), t = document.createElement(cell ? "button" : "div");
    t.className = "tile"; if (p !== null) c.classList.add("g" + godan(p) * 2); t.textContent = text; if (h) t.append(small(ht)); if (key && !kouhyou) { const n = ninOf(key), few = fewOf(key); if (few) c.classList.add("sanko"); if (n) t.append(small(n + "人")); else if (few) t.append(sankoTag()); }   // 人数を書くので「参考」の字は重ねない。薄い色はそのまま
    if (cell) { t.type = "button"; t.setAttribute("aria-pressed", "false"); t.title = "この回の分布を見る"; t.setAttribute("aria-label", `${name} ${text}点${ht ? "、平均点は" + ht : ""}。分布を見る`); t.addEventListener("click", () => openDist(t, key, {text, h: ht, kouhyou})); }
    c.append(t); c.tile = t; return c;
  };
  function draw() {
    const now = GOUKEI[GOUKEI.course], sha = now.shakai.split(","), subs = ["英語R", "英語L", "数学IA", "数学IIBC", "国語", "情報I", ...now.rika.split(","), ...sha];
    const rows = goukeiRows(subs), wrap = document.createElement("div"), t = document.createElement("table"), head = document.createElement("tr"); wrap.className = "tablewrap mtx";
    closeDist(false); body.innerHTML = "";
    if (!rows.length) { const p = document.createElement("p"); p.className = "note"; p.textContent = "この組み合わせで、全科目の予想がそろった回は、まだありません。"; body.append(p); return; }
    const {each: H, total: HT} = monosashi(subs, rows);
    const lg = document.createElement("p"); lg.className = "goukei-legend"; if (INDEX && INDEX.respondents && INDEX.activity && INDEX.activity.total) lg.append(`もとにしているのは、${INDEX.respondents.toLocaleString("ja-JP")}人が送った点数 ${INDEX.activity.total.toLocaleString("ja-JP")}件です（同じ人の同じ回は、最初の1回だけを使います）。`);
    lg.append("マスの「24人」のような数は、その回の点数を送った人の数です。人数の少ない回は、1人増えるだけで数点動くことがあります。5人未満の回は、参考として薄い色にしています。半分以上の科目が5人未満の回は、合計の高い・低いを出さず、「参考」とだけ書きます。「公表」の行は、全国の受験生の平均点です。マスの下の字は、2021〜2026年の本試験6回とくらべた、平均点の高さです。「低い」は、本番より難しめの回です。問題の良し悪しを表す物ではありません。「±」は、3回に2回ほど入る幅です。問題集ごとの平均では、予想が2回分以下の科目を、同じように薄い色にしています。「解く」「入れる」のマスは、まだ人数が足りない科目です。科目のマスを押すと、その回の点数分布が出ます。色：");
    const bar = document.createElement("span"); bar.className = "bar"; GODAN.forEach((x, i) => { const e = document.createElement("span"); e.className = "g" + i * 2; e.textContent = x; bar.append(e); }); lg.append(bar);
    head.append(th("問題集"), th("合計"), ...subs.map(x => th(GNAME[x] || x))); t.append(head);
    const pr = new Date() < BUY_UNTIL; if (pr) head.append(th("", "buyhead")); if (rows.some(r => buyPack(r.book))) $("buyNote").hidden = false;
    const kugiri = x => { const tr = document.createElement("tr"), c = document.createElement("td"), n = document.createElement("span"); n.textContent = x; c.append(n); tr.className = "shelf"; c.colSpan = head.children.length; tr.append(c); t.append(tr); };
    let shelf = "", done = false;
    const matome = () => {
      done = true; const l = shuppanRows(subs); if (!l.length) return;
      kugiri("予想問題集ごとの平均（本番換算）");
      l.forEach(r => {
        const tr = document.createElement("tr"), g = r.total === null ? td("—", "goukei") : mass("約" + Math.round(r.total), r.total, HT, "goukei", null, "", false, r.pm), usui = c => c.classList.add("sanko");
        if (g.tile) { g.tile.append(small("±" + Math.round(r.pm))); if (r.sanko) usui(g); } tr.append(td(r.book), g);
        r.v.forEach((x, i) => { if (!x) { tr.append(td("—")); return; } const c = mass(x.m.toFixed(1), x.m, H[i]); c.tile.append(small(x.n + "回")); if (x.hito) c.tile.append(small(`のべ${x.hito}人`)); if (x.n <= 2) usui(c); tr.append(c); });
        if (pr) { const c = document.createElement("td"), bk = CONFIG.books.find(x => x.name === r.book), b = bk && bookPage(bk.id); c.className = "buycell"; if (b) c.append(buyLink(b)); tr.append(c); } t.append(tr);
      });
    };
    rows.forEach(r => {
      if (shelfOf(r) !== shelf) { shelf = shelfOf(r); if (!done && shelf !== "パック" && !/^過去問/.test(shelf)) matome(); kugiri(shelf + (/^過去問/.test(shelf) ? "" : "（本番換算の平均点）")); }
      // 半分以上の科目が5人未満の回は、合計で「低い」「高い」と言わない（12/29）。±の幅も5人以上の回で決めた物なので出さない。色のかわりに灰色の地、「参考」と人数だけ
      const nk = r.keys.filter((k, i) => k && r.v[i] && r.v[i].length > 1), usu = !r.ana && nk.length > 0 && nk.filter(fewOf).length * 2 >= r.v.length, hs = usu ? nk.map(ninOf).filter(Boolean) : [];
      const tr = document.createElement("tr"), g = r.ana ? td("—", "goukei") : usu ? mass("約" + Math.round(r.total), r.total, null, "goukei usui") : mass((r.pm === null ? "" : "約") + Math.round(r.total), r.total, HT, "goukei", null, "", false, r.pm); if (r.ana) { const s = small(`${r.ana}／${r.v.length}科目`); s.className = "ana"; g.append(s); } else if (usu) { g.tile.append(sankoTag()); if (hs.length) { const a = Math.min(...hs), b = Math.max(...hs); g.tile.append(small(a === b ? `各${a}人` : `${a}〜${b}人`)); } } else g.tile.append(small(r.pm === null ? "公表" : "±" + Math.round(r.pm)));
      const nm = td(r.book); if (r.round !== null) { const n = document.createElement("span"); n.style.whiteSpace = "nowrap"; n.textContent = `第${r.round}回`; nm.append(" ", n); }
      // パック：点数を入れた科目のマスだけ開く。合計は、全部の科目を入れると開く
      const lk = isPack(r.book) ? r.keys.map(k => locked(k.split("|")[0], r.book)) : [], nl = lk.filter(Boolean).length;
      const span = from => { let n = 0; while (from + n < lk.length && lk[from + n]) n++; return n; };
      const kagiTd = (n, i, lead) => { const c = document.createElement("td"); c.className = "kagi-td"; c.colSpan = n; c.append(kagiBody(r.book, subs[i], n >= 4, lead)); return c; };
      let skip = 0; tr.append(nm);
      if (!nl) tr.append(g);
      else if (lk[0]) { const n = span(0); if (n + 1 >= 4) { tr.append(kagiTd(n + 1, 0, "ここのタイルを見るには：")); skip = n; } else tr.append(td(`あと${nl}科目`, "kagi-td")); }
      else tr.append(td(`あと${nl}科目`, "kagi-td"));
      r.v.forEach((v, i) => {
        if (skip > 0) { skip--; return; }
        if (lk[i]) { const n = span(i); if (n >= 4) { tr.append(kagiTd(n, i, "ここのタイルを見るには：")); skip = n - 1; } else tr.append(kagiTd(1, i)); return; }
        if (!v) { const c = td("—"), k = tarinai({book: r.book, round: r.round, subject: subs[i]}, false); if (k) { c.textContent = ""; c.className = "kagi-td"; c.append(k); } tr.append(c); return; }
        const s = subs[i], c = mass(v.length === 1 ? v[0].toFixed(1) : String(Math.round(v[0])), v[0], H[i], "", r.keys[i], `${r.book}${r.round === null ? "" : ` 第${r.round}回`} ${GNAME[s] || s}`, v.length === 1);
        if (r.old) { const o = s === "情報I" ? "※" : s === "数学IIBC" ? "IIB" : SHAKAI_OLD[s]; if (o) c.tile.append(small(o === "政治・経済" ? "政経" : o)); }
        tr.append(c);
      });
      if (pr) { const c = document.createElement("td"), b = buyPack(r.book); c.className = "buycell"; if (b) c.append(buyLink(b)); tr.append(c); }
      t.append(tr);
    });
    if (!done) matome();
    wrap.append(t); body.append(lg, dist, wrap);
    const q = document.createElement("p"); q.className = "note"; q.style.marginTop = "16px"; q.textContent = "「低い・低め・並・高め・高い」は、2021〜2026年の本試験の平均点の中で、その回がどのあたりかを、科目ごとに5つに分けたものです。並なら、6年分の本試験の平均と同じくらいの点が出る回です。本試験は6回（情報Iは2回）しかないので、散らばりは、ほかの科目の本試験も合わせて見積もっています。合計は±の幅が広いので、「並〜高い」のように幅で出します。「予想問題集ごとの平均」は、解いた人数に関わらず、どの回も同じ重みで平均しています。マスの「○回」は、予想の出ている回の数です。"; body.append(q);
    if (rows.some(r => r.old)) { const p = document.createElement("p"); p.className = "note"; p.style.marginTop = "16px"; p.textContent = "※ 2021〜2024年の共通テストには情報がありません。2025年と2026年の平均を入れています（本試験には本試験、追試験には追試験の平均）。社会は、小さく科目名を出した旧課程の科目です。得点調整のあった科目（2021年の物理・化学、2023年の化学・生物など）は、調整する前の点の予想です。"; body.append(p); }
  }
  pick(); draw(); box.append(seg, sels, body);
  const how = document.createElement("a"); how.href = "#keisan"; how.className = "k-link"; how.textContent = "計算方法について ↓"; box.prepend(how);
  const c = (card("全科目の合計（1000点満点）", "全国の受験生が本番で受けたときの、合計点の予想です。予想問題集・パック・模試の点も、本番に換算した平均点です。模試の実際の平均点ではありません。", box));
  c.id = "s-合計"; return c;
}
function renderList() {
  const view = $("view").value;
  $("yosouNote").hidden = view !== "main" || !window.HONBAN_YOSOU;
  if (window.HONBAN_YOSOU) $("yosouDate").textContent = HONBAN_YOSOU.date;
  const honban = STATS.honban;
  $("honban").innerHTML = "";
  const toc = [["detailCard", "分布と順位", null]];
  if (honban.length) {
    const c = card("2027 本番の自己採点", view === "bands" ? "学力帯は、同じ回答者コードで送られた予想問題集の記録から集計しています" : view === "grades" ? "現役・浪人別の平均点" : "",
      table(honban, [{label: "科目", get: r => `${r.subject}（${r.max}点）`}], view));
    c.id = "honban-card"; $("honban").append(c); toc.push(["honban-card", "本番の自己採点", honban.length]);
  }
  $("practice").innerHTML = "";
  const main = s => ((CONFIG && CONFIG.subjects) || []).find(x => x.name === s);
  // 呼び名の違う年度（2024以前の数学IIB など）も、満点が同じなら1つの表にまとめる。満点の違う センター英語（筆記200点・リスニング50点）だけは別の表
  const byLabel = (s, rows) => { const m = new Map(); rows.forEach(r => { const l = !main(s) || r.max === main(s).max ? s : dispSub(s, r.book); if (!m.has(l)) m.set(l, []); m.get(l).push(r); }); return [...m]; };
  const block = (label, rows, title, withName) => {
    // 満点の違う年度が混ざるときは行ごとに満点を出す
    const common = new Set(rows.map(r => r.max)).size === 1 ? rows[0].max : null, adj = adjTextsOf(rows.map(r => [r.book, r.subject]));
    const s = rows[0].subject;
    const kind = view === "bands" ? "学力帯別の平均点" : view === "grades" ? "現役・浪人別の平均点" : "";
    return card(title(common), kind + (adj.length ? (kind ? "。" : "") + adj.join("") : ""),
      table(rows, [
        {label: "問題集", get: r => r.book + (dispSub(r.subject, r.book) !== label && dispSub(r.subject, r.book) !== s ? `（${dispSub(r.subject, r.book)}）` : "") + (common ? "" : `（${r.max}点満点）`)},
        {label: "回", get: r => r.round === null ? "" : `第${r.round}回`},
      ], view, STATS.practice.some(r => r.subject === s && yosouOf(r))));
  };
  const own = name => STATS.practice.filter(r => r.subject === name).sort(byCellOrder);
  KINDS.slice(1).forEach(([kind, kname]) => {
    let n = 0, first = null;
    PAGE.subs.forEach(s => byLabel(s, own(s).filter(r => kindOf(r) === kind)).forEach(([label, rows]) => {
      const c = block(label, rows, common => kname + (label !== PAGE.name ? `（${label}${common ? `・${common}点満点` : ""}）` : common ? `（${common}点満点）` : ""));
      if (!first) { first = c; c.id = kind; }
      $("practice").append(c); n += rows.length;
    }));
    if (n) toc.push([kind, kname, n]);
  });
  const oldBox = document.createElement("div"); oldBox.id = "kyukatei";
  let oldN = 0;
  PAGE.old.forEach(s => byLabel(s, own(s)).forEach(([label, rows]) => {
    const c = block(label, rows, common => label + (common ? `（${common}点満点）` : ""));
    c.id = "s-" + label; oldBox.append(c); oldN += rows.length;
  }));
  if (oldN) {
    const h = document.createElement("p"); h.className = "kyu-h"; h.textContent = "旧課程"; oldBox.prepend(h); $("practice").append(oldBox);
    toc.push(["kyukatei", "旧課程", oldN]);
  }
  if (!honban.length && !STATS.practice.length) {
    const p = document.createElement("div"); p.className = "note"; p.textContent = "まだ集計できる記録がありません。";
    $("practice").append(card("記録", "", p));
  }
  const nav = $("pageToc"); nav.innerHTML = "";
  toc.forEach(([id, name, n]) => {
    if (id === "detailCard" && $("detailCard").hidden) return;
    const a = document.createElement("a"); a.href = "#" + id; a.textContent = name; if (n !== null) { const s = document.createElement("small"); s.textContent = ` ${n}`; a.append(s); }
    a.addEventListener("click", ev => { ev.preventDefault(); history.replaceState(null, "", location.search + "#" + id); goTo(id); });
    nav.append(a);
  });
  fitTables();
}

// ---- 読み込み ----
// 10分ごとに書き出している data/*.json を読む（速い・集計サーバーを呼ばない）。
// 無い・読めない・この端末が30分以内に点数を送って、まだ書き出しに入っていないときだけ、集計サーバーから最新を読む（全科目分で重いため）
const getJson = u => fetch(ROOT + u, {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null);
let INDEX = null, FULL = null;
const loaded = new Map();
function isStale() {
  const sentAt = (() => { try { return Math.max(0, ...["hoshitobu-survey:mine", "hoshitobu-link:mine"].flatMap(k => JSON.parse(localStorage.getItem(k) || "[]")).map(m => Date.parse(m && m.at) || 0).concat(Number(localStorage.getItem("hoshitobu-survey:wdAt")) || 0)); } catch (e) { return 0; } })();
  return !INDEX || (sentAt > Date.parse(INDEX.generatedAt) && Date.now() - sentAt < 30 * 60 * 1000);
}
// 2人の欄は、平均×2から自分の点を引けば相手の点がわかるので、集計サーバーから直接読んだときも出さない
const fullStats = () => FULL || (FULL = window.surveyApi.get("stats").then(d => { if (!d.ok) throw new Error(d.error); if (d.minN < 3) { d.minN = 3; [...d.practice, ...d.honban].forEach(c => { if (c.n !== null && c.n < 3) c.n = c.mean = c.median = c.ranking = c.sections = c.items = c.bandSections = null; }); } return d; }));
async function pageData(id) {
  const page = PAGES.find(p => p.id === id), mine = r => page.subs.includes(r.subject) || page.old.includes(r.subject);
  const pick = d => ({d, practice: d.practice.filter(mine), honban: d.honban.filter(mine), generatedAt: d.generatedAt, minN: d.minN});
  if (isStale()) { try { return pick(await fullStats()); } catch (e) { /* つながらなければ、書き出してある分を出す */ } }
  const d = await getJson(`shuukei/data/${id}.json`);
  if (d) { d.generatedAt = (INDEX && INDEX.generatedAt) || d.generatedAt; return pick(d); }
  return pick(await fullStats());
}
function loadPages(ids) {
  return Promise.all([...new Set(ids)].map(id => loaded.get(id) || (loaded.set(id, pageData(id).then(x => {
    STATS.minN = x.minN; STATS.generatedAt = x.generatedAt;
    x.practice.forEach(c => { c.key = keyOf(c.subject, c.book, c.round); });
    x.honban.forEach(c => { c.book = ""; c.round = null; c.key = keyOf(c.subject, "", null); });
    STATS.practice.push(...x.practice);    /* 本番の点は、ここには出さない（人数だけを honban.html に出す。2026-12-29） */
    if (!STATS.bandLabels.length) STATS.bandLabels = ((x.practice[0] || x.honban[0] || {}).bands || []).map(b => b.band);
    CELLS.push(...[...x.honban, ...x.practice].filter(c => c.ranking || (PAGE && natOf(c))));
    new Set(x.practice.map(c => c.subject)).forEach(s => { ANCHORS[s] = anchorOf(s); });
  }).catch(e => { loaded.delete(id); throw e; })), loaded.get(id))));
}

// 時点は「2026/12/1 22:46」の形（秒は出さない）
function stamp(t) { const g = t ? new Date(t) : null; return g && !isNaN(g) ? `${g.getFullYear()}/${g.getMonth() + 1}/${g.getDate()} ${g.getHours()}:${String(g.getMinutes()).padStart(2, "0")}` : ""; }

// 回答者コードがある機種だけ、部品を読む。読めなくても、ふつうの表示で続ける
const zenbu = () => new Promise(ok => {
  let c = ""; try { c = (localStorage.getItem("hoshitobu-link:code") || "") + (localStorage.getItem("hoshitobu-survey:code") || ""); } catch (e) {}
  if (!c) { ok(false); return; }
  const s = document.createElement("script"); s.src = `${ROOT}zenbu.js?v=20261229a`; s.onerror = () => ok(false);
  s.onload = () => window.HSZENBU().then(ok, () => ok(false)); document.head.append(s);
});
async function loadBase() {
  const zb = zenbu();
  // 科目・問題集の決まり：先に config.json（10分ごとに書き出している）、無ければ集計サーバー。予想平均点：3時間ごとの honban-yosou.json。読めなければ、前に置いた honban-yosou.js の数のまま
  const [ij, cj, yj] = await Promise.all([getJson("shuukei/data/index.json"), getJson("config.json"), getJson("honban-yosou.json")]);
  ZENBU = await zb;
  INDEX = ij;
  try { const c = cj && cj.ok ? cj : await window.surveyApi.get("config"); if (c && c.ok) CONFIG = c; } catch (e) { /* なくても表示できる */ }
  if (CONFIG && CONFIG.books) CONFIG.books.forEach(function (b) { if (b.id === "plearnsc" || b.id === "psundaiv") { b.group = "予想問題集"; b.roundsBy = b.roundsBy || {}; } });   // 直前演習とパックVは、何回分も解く本なので「予想問題集」の棚
  if (yj && yj.cells) window.HONBAN_YOSOU = yj;
  try { MINE = JSON.parse(localStorage.getItem("hoshitobu-survey:mine") || "[]"); } catch (e) { MINE = []; }
  if (INDEX) STATS.minN = INDEX.minN;
}
const fail = () => { $("summary").textContent = "集計サーバーにつながりませんでした。時間をおいて再読み込みしてください。"; const k = $("skel"); if (k) k.remove(); };

// ---- 入口（results.html） ----
function renderKinds() {
  document.querySelectorAll("#mokuji li[data-page]").forEach(li => {
    const p = INDEX && INDEX.pages[li.dataset.page], box = li.querySelector(".mk-n"); box.innerHTML = "";
    if (!p) return;
    const href = li.querySelector("a").getAttribute("href");
    [...KINDS.map(([k, n]) => [k, n, p.kinds[k]]), ["kyukatei", "旧課程", p.old]].forEach(([k, n, v]) => {
      if (!v) return;
      const a = document.createElement("a"), s = document.createElement("small"); a.href = `${href}#${k}`; a.textContent = k === "honban" ? "本番" : n; s.textContent = ` ${v}`; a.append(s); box.append(a);
    });
  });
}
async function initTop() {
  await loadBase();
  renderKinds();
  if (INDEX) {
    const answers = INDEX.activity && typeof INDEX.activity.total === "number" ? INDEX.activity.total : null, updated = stamp(INDEX.generatedAt);
    $("summary").textContent = (INDEX.respondents === null ? "参加者 " + DASH : `参加者 ${INDEX.respondents}人`)
      + (answers === null ? "" : ` ／ 記録された点数 ${answers.toLocaleString("ja-JP")}件`)
      + (updated ? `（${updated} 時点）` : "");
  } else $("summary").textContent = "集計を読み込めませんでした。時間をおいて再読み込みしてください。";
  document.querySelectorAll(".minN").forEach(el => { el.textContent = STATS.minN; });
  if (window.HONBAN_YOSOU) $("practice").append(goukeiCard());
  if (window.HONBAN_YOSOU && window.drawKeisan) drawKeisan(); else $("keisan").hidden = true;
  $("skel").remove();
  $("keisanBack").addEventListener("click", e => { e.preventDefault(); goTo("s-合計"); history.replaceState(null, "", "#s-合計"); });
  fitTables();
  // あなたの記録：送った科目のデータだけを読む
  const ids = [...new Set(MINE.map(m => (pageOfSub(m.subject) || {}).id).filter(Boolean))];
  if (ids.length) {
    try { await loadPages(ids); renderMine(); }
    catch (e) { $("mineCard").hidden = false; $("mineMsg").textContent = "記録の順位を読み込めませんでした。時間をおいて再読み込みしてください。"; }
  }
  const h = decodeURIComponent(location.hash.slice(1));
  if (h && document.querySelector(".md") && $(h) && $(h).closest(".md")) settle(() => $(h).scrollIntoView({behavior: "instant", block: "start"}));   // 計算方法の中の見出し。上の表が読みこまれてから動く
  else if (h === "s-合計" || /^k-/.test(h)) settle(() => goTo(h));
  else if (h === "mine" && !$("mineCard").hidden) $("mineCard").scrollIntoView();
}

// ---- 科目のページ ----
async function initPage() {
  const mini = document.querySelector(".mini-d"); if (mini) mini.open = matchMedia("(min-width: 761px)").matches;   // スマホでは、科目の切りかえをたたんでおく
  try { await loadBase(); await loadPages([PAGE.id]); } catch (e) { fail(); return; }
  document.querySelectorAll(".minN").forEach(el => { el.textContent = STATS.minN; });
  const all = [...STATS.honban, ...STATS.practice], n = all.reduce((a, r) => a + (r.n || 0), 0), updated = stamp(STATS.generatedAt);
  $("summary").textContent = `記録された点数 ${n.toLocaleString("ja-JP")}件（${STATS.minN}人以上の回の合計）` + (updated ? `・${updated} 時点` : "");
  if (CELLS.length) {
    fillCellSelect();
    $("detailCell").addEventListener("change", () => { showAll = false; renderDetail(); const c = currentCell(); if (c) history.replaceState(null, "", cellQuery(c)); });
    $("showAll").addEventListener("click", () => { showAll = !showAll; renderDetail(); });
    $("savePng").addEventListener("click", savePng);
    [["zenAll", true], ["zenSent", false]].forEach(([id, on]) => $(id).addEventListener("click", () => { ZENPREF = on; try { sessionStorage.setItem("shuukei.bunpu", on ? "all" : "sent"); } catch (e) {} $("tip").hidden = true; renderDetail(); }));
    $("zenScore").addEventListener("input", () => { $("tip").hidden = true; renderDetail(); });
    $("hist").addEventListener("pointermove", showTip);
    $("hist").addEventListener("pointerdown", showTip);
    $("hist").addEventListener("pointerleave", () => { $("tip").hidden = true; });
    window.addEventListener("resize", () => { const c = currentCell(); if (c) renderChart(c); });
    if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { const c = currentCell(); if (c) renderChart(c); });
    // URL で指定の回 → 自分の記録のある回 → 新しい共通テスト本試験のうち人数の多い回
    const mineCell = MINE.map(m => CELLS.find(c => c.key === keyOf(m.subject, m.book, m.round))).filter(Boolean).pop();
    const first = cellFromQuery() || mineCell || [...CELLS].sort((a, b) => (isOld(a.subject) - isOld(b.subject)) || byCellOrder(a, b) || b.n - a.n)[0];
    $("detailCard").hidden = false;
    $("detailCell").value = first.key;
    renderDetail();
  }
  if (gradeLabels().length) $("view").add(new Option("現役・浪人別の平均点", "grades"));   // この科目に現役・浪人の集計があるときだけ
  $("view").addEventListener("change", renderList);
  renderList();
  $("skel").remove();
  const h = decodeURIComponent(location.hash.slice(1));
  if (h) settle(() => goTo(h));
  else if (new URLSearchParams(location.search).get("k")) settle(() => $("detailCard").scrollIntoView({behavior: "instant", block: "start"}));
}

if (PAGE) initPage(); else initTop();
