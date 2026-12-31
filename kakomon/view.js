/* 解く画面：問題・時計・音声・解答欄・メモ・手書きのノートを、1つの画面に並べる（2026-12-28 利用者の「音声を聞きながら問題を表示できない」から）
 * - 時計・音声・記録は kakomon-core.js のものをそのまま使う（B = つなぎ役）。ここは、並べて見せるだけ
 * - 表紙は本物（hyoshi/ の画像）。描く問題の前と後ろに付けて、1冊に見せる
 * - 採点したら「解説」が開く。復習の時計を動かすと、右の下に解説の冊子が出る（解いている間は出さない。2026-12-28 本人）
 * - 2021〜2023年の問題は、このサイトの PDF を pdf.js で描く。2024年からは、センターの PDF を枠の中に出す（写しは置かない）。
 *   枠に出せない端末（スマホ・タブレット）と、枠に出したくない人は、保存した PDF を入れる（この端末の中だけ。narabete.html と同じ箱）
 * - 「開始」までは、問題を表紙で隠す（2026-12-28 本人）
 * - 大問ごとのタイマー：上の段に、いまの大問の残り。札に、使った時間と目安
 * - 解答欄は jikosaiten/jiko-core.js の部品。採点したら、点と ○× を元の画面の自己採点へ渡す
 */
import PAGES from "./view-data.js?v=20261228a";
import SIRO from "./siro-data.js?v=20261229a";      // PDFで省かれている白紙のページ
import covers from "./cover-data.js?v=20261228e";
import PARTS from "./part-data.js?v=20261228e";
import {mountKaki} from "./kakikomi.js?v=20261229d";
const at = p => new URL(p, import.meta.url).href;
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k !== null && k !== "")); return e; };
const btn = (text, onclick, cls, label) => { const b = h("button", {type: "button", textContent: text, onclick, className: cls || ""}); if (label) { b.setAttribute("aria-label", label); b.title = label; } return b; };
const ls = {get: k => { try { return localStorage.getItem("hoshitobu-view." + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem("hoshitobu-view." + k, v); } catch (e) {} }};
const toast = (m, w) => window.hsFx && window.hsFx.toast ? window.hsFx.toast(m, w) : 0;
const TOUCH = navigator.maxTouchPoints > 0;
const PHONE = TOUCH && Math.min(screen.width, screen.height) < 560;
const TABLET = TOUCH && !PHONE && /iPad|Macintosh|Android/.test(navigator.userAgent);

let PDFJS = null;
const pdfjs = () => PDFJS || (PDFJS = import("../narabete/pdfjs/pdf.min.mjs").then(m => { m.GlobalWorkerOptions.workerSrc = at("../narabete/pdfjs/pdf.worker.min.mjs"); return m; }, e => { PDFJS = null; throw e; }));
const N = "../narabete/pdfjs/";
const DOC_OPT = {disableStream: true, rangeChunkSize: 65536, cMapUrl: at(N + "cmaps/"), cMapPacked: true, standardFontDataUrl: at(N + "standard_fonts/"), wasmUrl: at(N + "wasm/"), iccUrl: at(N + "iccs/"), disableAutoFetch: true};
const idb = () => new Promise((ok, ng) => { const q = indexedDB.open("narabete", 1); q.onupgradeneeded = () => q.result.createObjectStore("pdf"); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
const box = (mode, f) => idb().then(db => new Promise((ok, ng) => { const t = db.transaction("pdf", mode), q = f(t.objectStore("pdf")); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); ng(t.error); }; }));

export const canView = id => !!PAGES[id];
// 印刷のページ番号と照らせていない回。ここだけ「ずらす」を出す。ほかの218回は左右が合っているので、押すとかえってずれる（2026-12-29）
const ZURASU = /^202[456]-(honshi|tsuishi)-(chiri_a|gensha|nihonshi_[ab]|rinri|rinsei|sekaishi_[ab]|ethics|jhist|whist)$|^2026-tsuishi-(chem|earth)_basic$/;

/* ---------- 問題（pdf.js で描く） ---------- */
class Pane {
  constructor(root, src, right, o = {}) {       // src = {url} か {data}。o = {cov: [表紙の画像…], key: 倍率を覚える名前, what: "解説"}
    this.root = root; this.src = src; this.right = right; this.o = o; this.zk = "zoom" + (o.key || "") + (PHONE ? ".s" : ""); this.wantF = 0; this.pages = []; this.width = 0; this.wantPage = 1; this.dead = false;
    this.zoom = +ls.get(this.zk) || (PHONE && !o.key ? 1.2 : 1);
    this.two = !o.key && ls.get("two") === "1" && !PHONE; this.shift = false;
    this.scroll = h("div", {className: "kkv-scroll", tabIndex: 0});
    root.replaceChildren(this.scroll);
    this.scroll.addEventListener("scroll", () => { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); });
    this.ro = new ResizeObserver(() => { if (this.scroll.clientWidth !== this.width) this.layout(); }); this.ro.observe(this.scroll);
    this.pinch(); this.grab(); if (this.o.ink) this.o.ink.attach(this); this.load();
  }
  destroy() { this.dead = true; this.off(); this.ro.disconnect(); this.pages.forEach(p => p.canvas && this.drop(p)); if (this.doc) this.doc.destroy(); this.root.replaceChildren(); }
  async load() {
    this.scroll.replaceChildren(h("p", {className: "kkv-msg", textContent: (this.o.what || "問題") + "を読みこんでいます"}));
    try {
      const L = await pdfjs(), doc = await L.getDocument({...(this.src.data ? {data: new Uint8Array(this.src.data.slice(0))} : {url: this.src.url}), ...DOC_OPT}).promise;
      if (this.dead) { doc.destroy(); return; }
      this.doc = doc;
      const v = (await doc.getPage(1)).getViewport({scale: 1});
      this.pages = Array.from({length: doc.numPages}, (_, i) => ({n: i + 1, ratio: v.height / v.width, el: h("div", {className: "kkv-page"})}));
      const im = (n, src) => { const p = {n, img: true, ratio: 728 / 516, el: h("div", {className: "kkv-page is-cov"}, h("img", {src, alt: n ? "問題冊子の裏の表紙" : "問題冊子の表紙", decoding: "async"}))}; return p; };
      const [c1, c2] = this.o.cov || []; if (c1) this.pages.unshift(im(0, c1)); if (c2) this.pages.push(im(doc.numPages + 1, c2));
      const sr = this.o.siro && this.o.siro[0] === doc.numPages ? this.o.siro[1] : [];     // 冊子では白紙で、PDFには無いページを差しこむ（見開きの左右がそろう）
      for (const [at, n] of sr) { const p = {n: "s" + n, no: n, siro: true, ratio: v.height / v.width, el: h("div", {className: "kkv-page is-siro"})}; this.pages.splice(this.pages.findIndex(x => x.n === at) + 1, 0, p); }
      this.all = this.pages; this.pages = []; this.arrange(); this.width = 0; this.mode(); this.layout(); this.go(this.wantPage, this.wantF);
    } catch (e) {
      if (this.dead) return;
      console.warn(e);
      this.scroll.replaceChildren(h("div", {className: "kkv-msg"}, h("p", {textContent: (this.o.what || "問題") + "を読みこめませんでした。電波のよい所で、もう一度試してください。"}), btn("もう一度読みこむ", () => this.load(), "kkv-b")));
    }
  }
  arrange() {                           // 白紙は、見開きのときに出す。1ページずつのときは、書き込みのある白紙だけ
    if (!this.all) return; const L = this.all.filter(p => !p.siro || this.two || (this.o.ink && this.o.ink.has(p.n))); if (L.length === this.pages.length && L.every((p, i) => p === this.pages[i])) return;
    const n = this.pages.length && this.width ? this.page : null; this.pages.forEach(p => { if (p.canvas && !L.includes(p)) this.drop(p); }); this.pages = L; this.scroll.replaceChildren(...L.map(p => p.el));
    if (n !== null) { this.mode(); this.resize(); this.go(n); }
  }
  mode() {                              // 1ページずつ／見開き（冊子と同じ組にする）
    this.scroll.classList.toggle("is-two", this.two);
    const r = this.right !== this.shift; this.pages.forEach(p => { p.el.style.gridColumn = !this.two ? "" : p.img ? "1 / 3" : p.n === 1 ? (r ? "2" : "1") : ""; });
  }
  setTwo(on) { const n = this.page; this.two = on; ls.set("two", on ? "1" : "0"); this.arrange(); this.mode(); this.resize(); this.go(n); }
  setShift() { const n = this.page; this.shift = !this.shift; this.mode(); this.resize(); this.go(n); }
  size(p) { const w = Math.floor((this.width - (this.two ? 0 : 0)) * this.zoom / (this.two ? 2 : 1)); p.el.style.width = w + "px"; p.el.style.height = Math.round(w * p.ratio) + "px"; }
  resize() { this.pages.forEach(p => this.size(p)); }
  anchor(y) { const t = this.scroll.scrollTop + y, p = this.pages.findLast(p => p.el.offsetTop <= t + 1) || this.pages[0]; return p && {p, f: (t - p.el.offsetTop) / (p.el.offsetHeight || 1)}; }
  layout() {
    if (!this.pages.length || !this.scroll.clientWidth) return;
    const a = this.width ? this.anchor(0) : null; this.width = this.scroll.clientWidth; this.resize();
    if (a) this.scroll.scrollTop = a.p.el.offsetTop + a.f * a.p.el.offsetHeight;
    this.center(); this.draw();
  }
  center() { this.scroll.scrollLeft = (this.scroll.scrollWidth - this.scroll.clientWidth) / 2; }
  setZoom(z, cx, cy, lazy) {
    const s = this.scroll; if (!this.pages.length) return;
    if (cx === undefined) { cx = s.clientWidth / 2; cy = 0; }
    this.zoom = Math.min(4, Math.max(.5, z)); ls.set(this.zk, this.zoom);
    const fx = (s.scrollLeft + cx) / (s.scrollWidth || 1), a = this.anchor(cy); this.resize();
    s.scrollTop = a.p.el.offsetTop + a.f * a.p.el.offsetHeight - cy; s.scrollLeft = fx * s.scrollWidth - cx;
    if (!lazy) this.draw();
  }
  pinch() {                             // 2本の指で大きく・小さく
    let st = null; const two = e => { const [a, b] = e.touches, r = this.scroll.getBoundingClientRect(); return {d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top}; };
    this.scroll.addEventListener("touchstart", e => { if (e.touches.length === 2) { st = {...two(e), z: this.zoom}; st.px = st.x; st.py = st.y; } }, {passive: true});
    this.scroll.addEventListener("touchmove", e => { if (!st || e.touches.length !== 2) return; e.preventDefault(); const t = two(e); if (!this.pz) this.pz = requestAnimationFrame(() => { this.pz = 0; if (!st) return; this.scroll.scrollLeft -= t.x - st.px; this.scroll.scrollTop -= t.y - st.py; st.px = t.x; st.py = t.y; this.setZoom(st.z * t.d / st.d, t.x, t.y, true); }); }, {passive: false});
    const end = () => { if (st) { st = null; this.draw(); } };
    this.scroll.addEventListener("touchend", end); this.scroll.addEventListener("touchcancel", end);
  }
  grab() {                              // マウスでつかんで動かす（2026-12-29 本人「問題pdfを、動かせるようにしたい」）。書き込み中は「動かす」・スペースキー・真ん中のボタン
    const s = this.scroll, ink = this.o.ink; let st = null, sp = false, over = false;
    const free = () => !ink || !ink.on || ink.hand || sp, look = () => s.classList.toggle("is-grab", free());
    this.look = look; look();
    s.addEventListener("dragstart", e => e.preventDefault());
    s.addEventListener("pointerenter", () => { over = true; }); s.addEventListener("pointerleave", () => { over = false; });
    s.addEventListener("pointerdown", e => {
      if (e.pointerType !== "mouse" || !(e.button === 1 || (e.button === 0 && free())) || e.target.closest("button, a, input")) return;
      const r = s.getBoundingClientRect(); if (e.clientX - r.left > s.clientWidth || e.clientY - r.top > s.clientHeight) return;   // スクロールバー
      e.preventDefault(); s.focus({preventScroll: true}); st = {id: e.pointerId, x: e.clientX, y: e.clientY, l: s.scrollLeft, t: s.scrollTop}; try { s.setPointerCapture(e.pointerId); } catch (x) {} s.classList.add("is-grabbing");
    });
    s.addEventListener("pointermove", e => { if (st && e.pointerId === st.id) { s.scrollLeft = st.l - (e.clientX - st.x); s.scrollTop = st.t - (e.clientY - st.y); } });
    const end = e => { if (st && e.pointerId === st.id) { st = null; s.classList.remove("is-grabbing"); } };
    s.addEventListener("pointerup", end); s.addEventListener("pointercancel", end);
    s.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = s.getBoundingClientRect(); this.setZoom(this.zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 240), e.clientX - r.left, e.clientY - r.top); }, {passive: false});
    const key = e => {
      if (e.code !== "Space") return; if (e.type === "keyup") { if (sp) { sp = false; look(); } return; }
      if (!over || !ink || !ink.on || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; e.preventDefault(); sp = true; look();
    };
    document.addEventListener("keydown", key); document.addEventListener("keyup", key); this.off = () => { document.removeEventListener("keydown", key); document.removeEventListener("keyup", key); };
  }
  go(n, f = 0) { this.wantPage = n; this.wantF = f; const p = this.pages.find(p => p.n === n); if (p) { this.center(); this.scroll.scrollTop = p.el.offsetTop + f * p.el.offsetHeight; this.draw(); } }
  get page() { const s = this.scroll, f = this.pages[0]; if (!f) return this.wantPage; const y = s.scrollTop + Math.min(s.clientHeight * .3, f.el.offsetHeight * .5); const row = this.pages.findLast(p => p.el.offsetTop <= y) || f; const i = this.pages.indexOf(row), q = this.pages.find(p => p.el.offsetTop === row.el.offsetTop && !p.siro) || this.pages.slice(0, i + 1).findLast(p => !p.siro) || f; return q.n; }
  draw() { const s = this.scroll, a = s.scrollTop, b = a + s.clientHeight, m = s.clientHeight * .7; for (const p of this.pages) { const y = p.el.offsetTop, z = y + p.el.offsetHeight; if (z >= a - m && y <= b + m) this.render(p); else if (p.canvas) this.drop(p); } }
  drop(p) { p.task?.cancel(); if (p.ink) { p.ink.width = 0; p.ink.remove(); p.ink = p.ig = null; } p.canvas.width = p.canvas.height = 0; p.canvas.remove(); p.canvas = p.task = null; p.scale = 0; }
  async white(p, px) {                  // 白紙のページ（科目名・ページ番号・灰色の見出しだけ）
    p.scale = px; const im = p.pic || (p.pic = new Image()); if (!im.src) im.src = new URL("./siro/" + this.o.id + "_" + p.no + ".svg", import.meta.url).href;
    try { await im.decode(); } catch (e) { p.pic = null; } if (p.scale !== px || this.dead) return;
    const c = h("canvas", {width: Math.floor(px), height: Math.floor(px * p.ratio)}), g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); if (p.pic) g.drawImage(im, 0, 0, c.width, c.height);
    c.setAttribute("aria-label", "白紙のページ（" + p.no + "ページ）"); if (p.canvas) p.canvas.width = 0; p.el.replaceChildren(c); p.canvas = c; if (this.o.ink) this.o.ink.paint(p);
  }
  async render(p) {
    if (p.img) return;
    const w = parseFloat(p.el.style.width), px = Math.min(w * (window.devicePixelRatio || 1), Math.sqrt(12e6 / p.ratio));
    if (!w || (p.scale && Math.abs(p.scale - px) < 2)) return;
    if (p.siro) { this.white(p, px); return; }
    p.scale = px; const page = await this.doc.getPage(p.n); if (p.scale !== px || this.dead) return;
    const b = page.getViewport({scale: 1}), r = b.height / b.width; if (Math.abs(r - p.ratio) > .001) { p.ratio = r; this.size(p); }
    const vp = page.getViewport({scale: px / b.width}), canvas = h("canvas", {width: Math.floor(vp.width), height: Math.floor(vp.height)});
    canvas.setAttribute("aria-label", p.n + "ページ"); p.task?.cancel();
    const task = p.task = page.render({canvas, viewport: vp});
    try { await task.promise; } catch (e) { if (e.name !== "RenderingCancelledException") console.error(e); return; }
    if (p.scale !== px) return; if (p.canvas) p.canvas.width = 0; p.el.replaceChildren(canvas); p.canvas = canvas; if (this.o.ink) this.o.ink.paint(p);
  }
}

/* ---------- 画面 ---------- */
let V = null;
export function openView(B) {
  if (V) return V;
  const E = B.exam(), id = E.id, [pages, right, starts] = PAGES[id], P = B.pdf, self = P.host === "self", LIS = E.sid === "eng_l", COV = covers(id), PT = LIS ? {} : PARTS[id] || {}; B.parts(PT);
  const root = h("div", {className: "kkv"}); root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", E.title + " を解く");
  const back = document.activeElement;
  // ---- 大問ごとのタイマー（リスニングは音声の順に進むので出さない）
  const lapN = h("span", {className: "kkv-lapn"}), lapT = h("b", {className: "kkv-lapt"}), lapG = h("small", {}), lapI = h("i", {});
  const lap = h("button", {type: "button", className: "kkv-lap", title: "目安の時間を変える", onclick: () => root.append(goals())}, lapN, lapT, lapG, h("span", {className: "kkv-lapbar"}, lapI)); lap.hidden = LIS;
  const said = new Set();
  // ---- 復習の時計（採点したあと）。動いている間は、右の下に解説
  const fkT = h("b", {className: "kkv-lapt"}), fkB = btn("", () => fuku(!B.fuku().on), "kkv-b"), fkb = h("div", {className: "kkv-fuku"}, h("span", {textContent: "復習"}), fkT, fkB); fkb.hidden = true;
  // ---- 上の段
  const clock = h("b", {className: "kkv-clock"}), left = h("small", {}), run = btn("", () => { B.toggle(); tick(); }, "kkv-run");
  const auSt = h("span", {className: "kkv-aust"}), auB = btn("", () => { B.auButton(); tick(); }, "kkv-b"), auOn = h("input", {type: "checkbox", onchange: () => { B.setAudio(auOn.checked); tick(); }});
  const auMv = h("span", {className: "kkv-aumv"}, btn("−10秒", () => B.auMove(-10), "kkv-b", "音声を10秒戻す"), btn("＋10秒", () => B.auMove(10), "kkv-b", "音声を10秒進める"));
  const au = h("div", {className: "kkv-au"}, h("label", {}, auOn, "音声"), auMv, auB, auSt); au.hidden = !B.hasAudio();
  const tabs = {mark: btn("解答欄", () => tab("mark")), kai: btn("解説", () => { if (!open()) toast("解説は、採点したあとに出ます。", true); else tab("kai"); }), memo: btn("メモ", () => tab("memo")), note: btn("ノート", () => note())};
  const top = h("header", {className: "kkv-top"}, btn("← 閉じる", () => history.back(), "kkv-b kkv-close"), h("span", {className: "kkv-t", textContent: E.title.replace(/　/g, " ")}),
    h("div", {className: "kkv-time"}, clock, left, run), lap, fkb, au, h("div", {className: "kkv-tabs"}, tabs.mark, tabs.kai, tabs.memo, tabs.note));
  // ---- 大問の札と、問題の道具（〔1〕〔2〕や A・B で分かれている大問は、札も分ける。まとめて計る設定のときは分けない）
  const gr = !!B.state().groups;
  const chips = h("div", {className: "kkv-chips"}, ...E.qs.flatMap((q, i) => {
    const one = j => { const nm = j < 0 ? "" : B.partName(q[0], j), b = btn((j > 0 ? "" : "第" + q[0] + "問") + (j > 0 ? nm.trim() : nm), () => goQ(i, j)); b.dataset.q = q[0]; if (j >= 0) { b.dataset.i = j; b.setAttribute("aria-label", "第" + q[0] + "問" + nm); if (j) b.classList.add("is-sub"); } if (!LIS) b.append(h("small", {})); return b; };
    return PT[q[0]] && !gr ? PT[q[0]][1].map((_, j) => one(j)) : [one(-1)];
  }));
  const covB = btn("表紙", () => { if (pane) pane.go(0); else { st.cov = true; cover(); } }, "kkv-covc"); if (COV.length) chips.prepend(covB);
  const rev = btn("見直し", () => { B.goKey("rev"); tick(); }, "kkv-rev"); rev.append(h("small", {})); if (!LIS) chips.append(rev);
  const gset = btn("目安を変える", () => root.append(goals()), "kkv-gset"); if (!LIS) chips.append(gset);
  const tw = btn("見開き", () => { pane.setTwo(!pane.two); tools(); }, "kkv-b", "冊子と同じ2ページの見開きで見る"), sh = btn("ずらす", () => pane.setShift(), "kkv-b", "見開きの組み方を1ページずらす");
  const zo = [btn("−", () => pane.setZoom(pane.zoom / 1.2), "kkv-b", "問題を小さく"), btn("＋", () => pane.setZoom(pane.zoom * 1.2), "kkv-b", "問題を大きく")];
  const kakT = v => PHONE ? "✎ 書く" : v ? "✎ 書き込みをやめる" : "✎ 問題に書き込む";
  const kakB = btn(kakT(false), () => ink.mode(!ink.on), "kkv-b kkv-kb", "問題用紙に書き込む");
  const vk = () => { const S = B.state(); if (!S.vk) { S.vk = Date.now().toString(36); B.save(); } return S.vk; };
  const ink = mountKaki({id, vk, say: (m, w) => toast(m, w), onMode: v => { kakB.textContent = kakT(v); kakB.setAttribute("aria-pressed", String(v)); }}); kakB.setAttribute("aria-pressed", "false");
  const inp = h("input", {type: "file", accept: "application/pdf,.pdf", hidden: true, onchange: () => { const f = inp.files[0]; inp.value = ""; if (f) pick(f); }});
  const put = btn("保存したPDFを入れる", () => inp.click(), "kkv-b"), out = btn("入れたPDFを外す", () => box("readwrite", s => s.delete(id)).finally(() => problem()), "kkv-b");
  const win = h("a", {href: P.url, target: "_blank", rel: "noopener", className: "kkv-b", textContent: "別の窓 ↗"});
  const bar = h("nav", {className: "kkv-qs"}, chips, h("div", {className: "kkv-tools"}, ...(PHONE ? [kakB, ...zo, tw, sh] : []), put, out, win, inp)); bar.setAttribute("aria-label", "大問");
  const hint = h("p", {className: "kkv-hint"}); hint.setAttribute("role", "status");
  // 問題の道具は、問題のすぐ上に置く（スマホは大問の札のとなり）。2026-12-29 本人「場所わかりにくくね？」
  const pbar = h("div", {className: "kkn-bar kkv-pbar"}, ...(PHONE ? [] : [kakB]), ink.bar, ...(PHONE ? [] : [h("span", {className: "kkv-pz"}, ...zo, tw, sh)])); pbar.setAttribute("aria-label", "問題の道具"); pbar.setAttribute("role", "toolbar");
  // ---- 中身
  const pp = h("div", {className: "kkv-pb"}), cov = h("div", {className: "kkv-cover"}), pw = h("section", {className: "kkv-p"}, pbar, pp, cov), pn = h("section", {className: "kkv-n"}), pa = h("section", {className: "kkv-a"}), pk = h("section", {className: "kkv-k"});
  pw.setAttribute("aria-label", "問題"); pn.setAttribute("aria-label", "手書きのノート"); pa.setAttribute("aria-label", "解答欄とメモ"); pk.setAttribute("aria-label", "解説");
  const mk = h("div", {className: "kkv-mark"}), mm = h("div", {className: "kkv-memo"}); pa.append(mk, mm);
  const g1 = h("div", {className: "kkv-g1"}), g2 = h("div", {className: "kkv-g2"}), rr = h("div", {className: "kkv-r"}, pn, g2, pa, pk), main = h("div", {className: "kkv-main"}, pw, g1, rr);
  [g1, g2].forEach((g, i) => { g.tabIndex = 0; g.setAttribute("role", "separator"); g.setAttribute("aria-label", i ? "ノートと解答欄の境目" : "問題と解答欄の境目"); });
  root.append(top, bar, hint, main);

  let pane = null, frame = null, jiko = null, noteC = null, wl = null, qi = 0, qj = 0, kai = null, R = null;
  const st = {tab: ls.get("tab") === "memo" ? "memo" : "mark", note: !PHONE && (ls.get("note") === null ? TABLET : ls.get("note") === "1")};

  const open = () => !B.running() && (st.scored || !!B.state().savedAt);   // 解説を見てよいか
  const place = () => { const x = PT[E.qs[qi][0]] && !gr && PT[E.qs[qi][0]][1][qj]; return x ? [x[0], x[1] / 1000] : [starts[qi] || 1, 0]; };
  function goQ(i, j = 0) {
    qi = i; qj = Math.max(0, j); const n = E.qs[i][0], [pg, f] = place(), x = PT[n] && !gr && PT[n][1][qj];
    if (st.cov) { st.cov = false; cover(); }
    if (pane) pane.go(pg, f); else if (frame) frame(pg);
    if (!LIS && !st.scored) { const r = B.goQ(n); if (r === "no") toast(`第${n}問は、選んでいない大問です。解答欄の上で選べます。`, true); else if (x) B.goPart(n, qj); }
    if (st.tab === "kai") kaiQ();
    const row = x && qj ? mk.querySelector(`.js-row[data-k="${x[2]}"]`) : mk.querySelector(`.js-q[data-q="${n}"]`); if (row && !st.scored) pa.scrollTop += row.getBoundingClientRect().top - pa.getBoundingClientRect().top - 8;
    tick();
  }
  function tools() { const p = !!pane; zo.forEach(b => b.hidden = !p); kakB.hidden = !p; pbar.classList.toggle("is-off", !p); if (!p && ink.on) ink.mode(false); tw.hidden = sh.hidden = !p || PHONE; if (p) { tw.setAttribute("aria-pressed", String(pane.two)); sh.hidden = !pane.two || PHONE || !ZURASU.test(id); } put.hidden = self || p || !frame; out.hidden = self || !p; win.hidden = p; }
  // ---- 問題を出す
  async function problem() {
    if (pane) { pane.destroy(); pane = null; } frame = null;
    if (self) pane = new Pane(pp, {url: P.url}, !!right, {cov: COV, ink, id, siro: SIRO[id]});
    else {
      const data = await box("readonly", s => s.get(id)).catch(() => null); if (!V) return;
      if (data) pane = new Pane(pp, {data}, !!right, {cov: COV, ink, id, siro: SIRO[id]});
      else if (navigator.pdfViewerEnabled && !(TOUCH && /iPhone|iPad|Macintosh|Android/.test(navigator.userAgent))) {
        let now = 0; const f = n => { if (now === n) return; now = n; pp.replaceChildren(h("p", {className: "kkv-msg", textContent: "大学入試センターのサイトから読みこんでいます"}), h("iframe", {title: "問題（大学入試センターのPDF）", src: `${P.url}#page=${n}&view=FitH&navpanes=0`})); };
        frame = f;
      } else pp.replaceChildren(h("div", {className: "kkv-scroll"}, h("div", {className: "kkv-msg kkv-put"},
        h("p", {}, h("b", {textContent: "問題のPDFを、1回だけ入れてください"})),
        h("p", {textContent: "この年度の問題は、大学入試センターのサイトにあります。入れると、この画面の中に問題が出ます。"}),
        h("ol", {}, h("li", {}, h("a", {href: P.url, target: "_blank", rel: "noopener", textContent: "センターの問題PDFを開く ↗"}), h("br"), "開いたら、端末に保存します。iPhone・iPad は、共有のボタンから「“ファイル”に保存」です。"),
          h("li", {}, "この画面に戻って、保存したPDFを選びます。", h("br"), btn("保存したPDFを入れる", () => inp.click(), "kkv-b kkv-main1"))),
        h("p", {className: "kkv-s", textContent: "入れたPDFは、この端末の中だけで使います。どこにも送りません。次に開いたときは、自動で出ます。"}))));
    }
    cover(); tools(); const [pg, f] = qi || qj ? place() : [1, 0]; if (pane) pane.go(pg, f); else if (frame) frame(pg);
  }
  // ---- 表紙：「開始」まで、問題を隠す
  let covT = 0;
  const covered = () => { const S = B.state(); return !S.started && !S.savedAt && !st.scored && !st.peek && !!(pane || frame); };
  function cover() {
    const hide = covered(), on = hide || !!(st.cov && frame), v = hide ? "1" : on ? "2" : ""; if (v === (cov.dataset.on || "")) return;
    cov.dataset.on = v; clearTimeout(covT); cov.classList.remove("is-open"); pp.inert = on;
    if (!on) { if (!cov.firstChild) return; cov.classList.add("is-open"); covT = setTimeout(() => cov.replaceChildren(), 700); return; }
    const t = E.title.split(/　/), go = btn("開始", () => { B.toggle(); tick(); }, "kkv-run");
    const paper = COV.length ? h("div", {className: "kkv-cvs"}, ...COV.map((src, i) => h("img", {src, alt: i ? "問題冊子の裏の表紙" : "問題冊子の表紙"}))) : h("div", {className: "kkv-paper"},
      h("p", {className: "kkv-seal", textContent: "「開始」を押すまで，この問題の中は見えません。"}),
      h("div", {className: "kkv-ttl"}, h("small", {textContent: t[0] || ""}), h("h2", {textContent: t.slice(1).join(" ") || E.title}), h("span", {}, h("i", {textContent: `${E.full}点`}), h("i", {textContent: `${E.minutes}分`}))),
      h("h3", {textContent: "注意事項"}),
      h("ol", {}, h("li", {textContent: LIS ? "「開始」を押すと，表紙がめくれて，時計と音声が一緒に始まります。" : "「開始」を押すと，表紙がめくれて，時計が動きます。"}),
        LIS ? "" : h("li", {textContent: "大問を移るときは，上の「第2問」などを押します。大問ごとの時間も計れます。"}),
        E.optional.length ? h("li", {textContent: `第${E.optional.join("・")}問は，いずれか${E.pick}問を選びます。解答欄の上で選べます。`}) : "",
        h("li", {textContent: "解き終えたら，解答欄の「採点する」を押します。点と，大問ごとの結果が出ます。"}),
        h("li", {textContent: "途中で閉じても，時計と入れた答えは残ります。"})));
    if (!hide) { cov.replaceChildren(paper, h("div", {className: "kkv-covbar"}, btn("問題に戻る", () => { st.cov = false; cover(); }, "kkv-b kkv-main1"))); return; }
    cov.replaceChildren(paper, h("div", {className: "kkv-covbar"}, go, h("span", {className: "kkv-covs"}, LIS ? "時計と音声が一緒に始まります" : "表紙がめくれて、時計が動きます"), btn("時計なしで問題を見る", () => { st.peek = true; cover(); tick(); }, "kkv-peek")));
  }
  // ---- 目安を変える
  function goals() {
    const g = h("div", {className: "kkv-guide"}), list = h("div", {className: "kkv-goals"}), note = h("p", {className: "kkv-gn"}); note.setAttribute("role", "status");
    const draw = () => { note.textContent = B.goalNote(); list.replaceChildren(...B.laps().filter(x => x.goal).map(x => { const i = h("input", {type: "number", min: 1, max: E.minutes, value: x.goal, inputMode: "numeric", onchange: () => { B.setGoal(x.k, i.value); draw(); tick(); }}); return h("label", {}, h("span", {textContent: x.label}), i, "分", h("small", {textContent: x.ms ? `使った時間 ${B.fmt(x.ms)}` : ""})); })); };
    const from = (t, w) => btn(t, () => { B.goalFrom(w); draw(); tick(); }, "kkv-b"); draw();
    g.append(h("div", {}, h("h2", {textContent: "大問ごとの目安"}), h("p", {textContent: "目安を過ぎると、タイマーの色が変わります。"}), list, h("div", {className: "kkv-acts"}, from("配点から作る", "haiten"), from("前回の自分", "last"), from("この目安を保存", "save")), note, btn("閉じる", () => g.remove(), "kkv-b kkv-main1")));
    g.addEventListener("click", e => { if (e.target === g) g.remove(); }); return g;
  }
  async function pick(file) {
    const data = await file.arrayBuffer(); let n = 0;
    try { const L = await pdfjs(), d = await L.getDocument({data: new Uint8Array(data.slice(0)), ...DOC_OPT}).promise; n = d.numPages; d.destroy(); } catch (e) { alert("PDFとして読めませんでした。別のファイルを選んでください。"); return; }
    if (n !== pages) { alert(`この回の問題は ${pages}ページです。入れたPDFは ${n}ページでした。年度と科目を確かめてください。`); return; }
    try { await box("readwrite", s => s.put(data, id)); } catch (e) { toast("この端末に残せませんでした。今回だけ使います。", true); if (pane) pane.destroy(); frame = null; pane = new Pane(pp, {data}, !!right, {cov: COV, ink, id, siro: SIRO[id]}); tools(); return; }
    problem();
  }
  // ---- 解答欄
  function sels() {
    if (!E.optional.length) return "";
    const el = h("div", {className: "kkv-sel"}, h("span", {textContent: `選択問題（${E.pick}問）`}));
    E.optional.forEach(n => { const b = btn("第" + n + "問 " + ((E.qs.find(x => x[0] === n) || [])[1] || ""), () => { B.setSel(n); [...el.querySelectorAll("button")].forEach(x => x.setAttribute("aria-pressed", String(B.state().sel.includes(+x.dataset.n)))); tick(); }); b.dataset.n = n; b.setAttribute("aria-pressed", String(B.state().sel.includes(n))); el.append(b); });
    return el;
  }
  async function marks() {
    if (jiko) { jiko.destroy(); jiko = null; }
    const S = B.state(), slot = "kai." + id; vk();
    let r = null; try { r = JSON.parse(localStorage.getItem("hoshitobu-jikosaiten:" + slot) || "null"); } catch (e) {}
    if (!r || r.vk !== S.vk) { try { localStorage.setItem("hoshitobu-jikosaiten:" + slot, JSON.stringify({a: {}, vk: S.vk})); } catch (e) {} r = null; }
    st.scored = !!(r && r.scored);
    const host = h("div", {}), done = h("div", {className: "kkv-done"}); done.hidden = !st.scored;
    const say = h("p", {}), miss = h("div", {className: "kkv-miss"}), msg = h("p", {className: "kkv-s"}); msg.setAttribute("role", "status");
    const so = B.sendable(), sendC = h("input", {type: "checkbox", checked: !!(so && so.on)}), rec = btn(B.state().savedAt ? "記録を直す" : "この回を記録する", async () => {
      rec.disabled = true; const r = await B.record(so && sendC.checked); rec.disabled = false; if (!V) return; msg.replaceChildren(r.text + " ", ...(r.ok ? [h("a", {href: "note.html", textContent: "「ノート」で、これまでの記録を見る"})] : [])); if (r.ok) { rec.textContent = "記録を直す"; info(); }
    }, "kkv-b");
    done.append(say, h("div", {className: "kkv-acts"}, btn("解説を見て復習する", () => fuku(true), "kkv-b kkv-main1"), rec, btn("設問ごとの結果", () => { const r = host.querySelector('[data-r="res"]'); if (r) pa.scrollTop += r.getBoundingClientRect().top - pa.getBoundingClientRect().top - 8; }, "kkv-b"), btn("成績表を見る", () => { B.toSave = true; history.back(); }, "kkv-b"), btn("新しい回で解き直す", again, "kkv-b")),
      so ? h("label", {className: "kkv-send"}, sendC, "記録するとき、「点数集計」にも送る（匿名）") : "", msg, miss);
    const total = (t, full, n) => say.replaceChildren(...(t === undefined ? [] : [h("b", {className: "kkv-ten", textContent: t}), ` / ${full}点`, h("br")]), "採点しました。", ...(n ? [h("br"), `欄の分け方がちがう ${n}か所は、○× を入れていません。元の画面で確かめてください。`] : []));
    total();
    const ok = await B.hasAnswers().catch(() => false); if (!V) return;
    if (!ok) { mk.replaceChildren(h("p", {className: "kkv-msg", textContent: "解答欄を読みこめませんでした。電波のよい所で、開き直してください。"}), btn("もう一度読みこむ", marks, "kkv-b")); return; }
    mk.replaceChildren(sels(), done, host);
    jiko = window.HSJiko.mount(host, id, {cards: false, send: false, omr: false, noScroll: true, slot, box: pa, solve: true,
      beforeScore: (n, all) => { const live = B.running(), m = (n < all ? `まだ入れていない欄が ${all - n}個あります。` : "") + (live ? "採点すると、時計が止まり、正解が出ます。" : n < all ? "採点すると、正解が出ます。" : ""); if (m && !confirm(m + "\n採点しますか？")) return false; if (live) B.toggle(); tick(); return true; },
      onScore: info => { const left2 = B.take(info); st.scored = true; done.hidden = false; pa.scrollTop = 0; total(info.total, info.full, left2); },
      onResult: r => { R = r; if (!st.scored) { st.scored = true; done.hidden = false; } total(r.total, r.full); missed(miss); strip(); tick(); },
      onReset: () => { st.scored = false; R = null; done.hidden = true; fuku(false); if (st.tab === "kai") tab("mark"); }});
  }
  async function again() {
    if (!B.state().savedAt && !confirm("いまの回は、まだ記録していません。記録せずに、新しい回を始めますか？")) return;
    st.peek = false; B.fukuGo(false); B.newRound(); st.scored = false; R = null; if (st.tab === "kai") tab("mark");
    marks(); ink.round(); goQ(0); if (pane) pane.go(1); tick();
    try { if (noteC) await noteC.archive(); else await (await noteMod()).archiveNote(id); } catch (e) { console.warn(e); }   // 書いたノートは、前の回のものとして「ノート」に残す
  }
  const noteMod = () => import("./note.js?v=20261228d");
  const info = () => { if (R) { const o = {score: R.total, full: R.full, at: B.state().savedAt}; (noteC ? Promise.resolve(noteC.setInfo(o)) : noteMod().then(m => m.setNoteInfo(id, o))).catch(() => {}); } };
  // ---- まちがえた問題（正答率つき）。押すと、左に問題、右に解説
  const wrong = () => { if (!R) return []; const V2 = B.rates(R.res.map(r => r.u)); return R.res.map((r, i) => ({r, u: r.u, k: r.u.keys[0], rate: V2[i] ? V2[i].v : null, src: V2[i] ? V2[i].src : "", name: `第${r.u.q}問 ${r.u.label}`})).filter(x => R.chosen.includes(x.u.q) && x.r.got < x.u.pts); };
  const AUU = ((window.KAKOMON_PDF || {})[id] || {}).audio || "";
  let OT = null, kiA = null, kiN = null;
  if (LIS) import("./oto-data.js?v=20261231a").then(m => { OT = m.default[id] || null; if (V && R) { missed(miss); strip(); } }, () => {});
  const kiDraw = () => root.querySelectorAll("[data-ki]").forEach(b => { const on = !!kiN && b.dataset.ki === String(kiN[0]) && !kiA.paused; b.textContent = (on ? "■ " : "▶ ") + (b.dataset.nm || ""); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", b.dataset.full + (on ? "を止める" : "を聞く")); });
  function kiGo(x) {
    if (kiA && kiN === x && !kiA.paused) { kiA.pause(); return; }
    if (!kiA) {
      kiA = new Audio(); kiA.preload = "auto";
      kiA.addEventListener("loadedmetadata", () => { if (kiN && kiA.currentTime < kiN[0] - 1) kiA.currentTime = kiN[0]; });
      kiA.addEventListener("timeupdate", () => { if (kiN && kiA.currentTime >= kiN[1]) kiA.pause(); });
      ["play", "pause", "ended"].forEach(n => kiA.addEventListener(n, kiDraw));
      kiA.addEventListener("error", () => { if (V) toast("音声を読みこめませんでした。電波のよい所で、もう一度試してください。", true); });
      kiA.src = new URL(/^https?:/.test(AUU) ? AUU : "kakomon/" + AUU, location.href).href + "#t=" + x[0];
    }
    kiN = x; if (kiA.readyState >= 1) kiA.currentTime = x[0];
    const p = kiA.play(); if (p && p.catch) p.catch(() => {}); kiDraw();
  }
  const kiB = (k, nm) => { const x = OT && AUU && OT.find(o => o[3].includes(k)); if (!x) return ""; const b = btn("", e => { e.stopPropagation(); kiGo(x); }, "kkv-b kkv-ki"); b.dataset.ki = x[0]; b.dataset.nm = nm ? "音声を聞く" : ""; b.dataset.full = x[2] + "の音声"; b.textContent = "▶ " + b.dataset.nm; b.setAttribute("aria-label", b.dataset.full + "を聞く"); return b; };
  let order = ls.get("miss") === "no" ? "no" : "rate";
  const sorted = L => order === "rate" ? L.slice().sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1)) : L;
  function missed(el) {
    const L = wrong(), has = L.some(x => x.rate != null), D = R.disp, lost = L.reduce((a, x) => a + x.u.pts - x.r.got, 0);
    if (!L.length) { el.replaceChildren(h("p", {textContent: "まちがえた問題はありません。"})); return; }
    const sw = (t, v) => { const b = btn(t, () => { order = v; ls.set("miss", v); missed(el); strip(); }, "kkv-b"); b.setAttribute("aria-pressed", String(order === v)); return b; };
    el.replaceChildren(h("h3", {textContent: "まちがえた問題"}), h("p", {className: "kkv-s", textContent: `${L.length}か所、${lost}点ぶんです。押すと、その問題と解説が並びます。` + (has && order === "rate" ? "ほかの人が取れている問題から並べています。" : "")}),
      has ? h("div", {className: "kkv-acts"}, sw("正答率の高い順", "rate"), sw("番号順", "no")) : "",
      h("table", {}, h("thead", {}, h("tr", {}, ...["問題", "自分", "正解", "点", ...(has ? ["正答率"] : [])].map(t => h("th", {textContent: t})))), h("tbody", {}, ...(has ? sorted(L) : L).map(x => {
        const right = (x.u.ok ? x.u.ok.map(c => c.map(D).join(" ")).join(" か ") : x.u.ans.map(D).join(" ")) + (x.r.miss ? `（答えは合っています。${x.u.req.map(k => k.replace(/^\d+-/, "")).join("・")} が${x.u.req.length > 1 ? "全部" : ""}正解のときだけ点）` : ""), b = btn(x.name, () => see(x.k), "kkv-missb");
        return h("tr", {onclick: e => { if (e.target !== b) see(x.k); }}, h("td", {}, kiB(x.k), b), h("td", {textContent: x.r.vals.map(D).join(" ")}), h("td", {className: "ans", textContent: right}), h("td", {textContent: `${x.r.got}/${x.u.pts}`}),
          ...(has ? [h("td", {className: "kkv-rate"}, x.rate == null ? "—" : h("span", {textContent: x.rate.toFixed(1) + "%"}), x.rate == null ? "" : h("i", {style: `width:${x.rate}%`}))] : []));
      }))), h("p", {className: "kkv-s", textContent: has ? "正答率：" + (L.some(x => x.src === "みんな") ? "このサイトで解いた人" : "大学入試センター「設問別得点率及び正答率」") : "この回の設問ごとの正答率は、このサイトにはありません。"}));
  }
  // ---- 解説：冊子を右の下に出す。採点するまでは出さない
  let KD = null, kaiP = null; const ks = h("div", {className: "kkv-ks"}), kb = h("div", {className: "kkv-pb"}); pk.append(ks, kb);
  const kaiData = () => kaiP || (kaiP = import("./kaisetsu-data.js?v=20261228e").then(m => m.default[id] || null, e => { kaiP = null; throw e; }));
  const keyAt = k => R ? R.keys.indexOf(k) : -1;
  async function kaiOpen() {
    try { KD = await kaiData(); } catch (e) { kb.replaceChildren(h("p", {className: "kkv-msg", textContent: "解説を読みこめませんでした。電波のよい所で、もう一度試してください。"})); return; }
    if (!V || kai) return;
    if (!Array.isArray(KD)) { kb.replaceChildren(h("div", {className: "kkv-msg"}, h("p", {textContent: "この回の解説は、このサイトにはまだありません。"}), KD ? h("p", {}, h("a", {href: KD, target: "_blank", rel: "noopener", textContent: "東進の解説（PDF）を開く ↗"})) : "")); strip(); return; }
    kai = new Pane(kb, {url: new URL("/kaisetsu-pdf/" + KD[0], location.href).href}, false, {key: ".k", what: "解説"}); strip(); if (seeK) see(seeK); else kaiQ();
  }
  let seeK = null, nowK = null;
  function kaiQ() {                     // いまの大問の解説へ
    if (!kai || !R) return; const n = E.qs[qi][0], x = PT[n] && !gr && PT[n][1][qj], i = x ? keyAt(x[2]) : R.keys.findIndex((k, i) => (R.res.find(r => r.u.keys.includes(k)) || {u: {}}).u.q === n);
    if (i >= 0) kai.go(KD[2][i]);
  }
  function see(k) {
    seeK = k; if (st.tab !== "kai") { st.tab = "kai"; lay(); } const i = keyAt(k); if (i < 0) return;
    const u = R.res.find(r => r.u.keys.includes(k)); if (u) { qi = Math.max(0, E.qs.findIndex(q => q[0] === u.u.q)); const p = PT[u.u.q] && !gr && PT[u.u.q][1]; qj = p ? Math.max(0, p.findLastIndex(x => keyAt(x[2]) <= i)) : 0; }
    const pg = kai ? KD[3][i] : place()[0]; if (pane) pane.go(pg); else if (frame) frame(pg); if (kai) { kai.go(KD[2][i]); seeK = null; }
    [...ks.querySelectorAll("[data-k]")].forEach(b => b.setAttribute("aria-current", String(b.dataset.k === k))); nowK = k; kiStrip(k); tick();
  }
  function strip() {
    const L = sorted(wrong()); ks.replaceChildren(...(L.length ? [h("span", {textContent: "まちがえた問題"}), h("div", {className: "kkv-ksl"}, ...L.map(x => { const b = btn(x.name, () => see(x.k), "kkv-b"); b.dataset.k = x.k; if (x.rate != null) b.append(h("small", {textContent: Math.round(x.rate) + "%"})); return b; }))] : [h("div", {className: "kkv-ksl"})]),
      h("span", {className: "kkv-kio"}),
      kai ? h("span", {className: "kkv-kz"}, btn("−", () => kai.setZoom(kai.zoom / 1.2), "kkv-b", "解説を小さく"), btn("＋", () => kai.setZoom(kai.zoom * 1.2), "kkv-b", "解説を大きく"), h("a", {href: kai.src.url, target: "_blank", rel: "noopener", className: "kkv-b", textContent: "別の窓 ↗"})) : "");
    kiStrip(nowK);
  }
  function kiStrip(k) { const s = ks.querySelector(".kkv-kio"); if (s) { const b = k && kiB(k, true); s.replaceChildren(...(b ? [b] : [])); kiDraw(); } }
  function fuku(on) { B.fukuGo(on); if (on && !kai && !seeK) { const w = sorted(wrong())[0]; if (w) seeK = w.k; } if (on && st.tab !== "kai") { st.tab = "kai"; lay(); } tick(); }
  // ---- 右側：解答欄・メモ・ノート
  function tab(t) { st.tab = st.tab === t ? "" : t; if (st.tab && st.tab !== "kai") ls.set("tab", st.tab); lay(); }
  function note() {
    if (PHONE) { root.append(guide()); return; }
    st.note = !st.note; ls.set("note", st.note ? "1" : "0"); lay();
  }
  function guide() {                    // iPhone：ノートは iPad へ案内する（置いておくのは、あることに気づいてもらうため）
    const g = h("div", {className: "kkv-guide"}), url = new URL("kakomon.html?exam=" + encodeURIComponent(id) + "&open=1", location.href).href, no = () => g.remove();
    g.append(h("div", {}, h("h2", {textContent: "手書きのノートは、iPad で使えます"}), h("p", {textContent: "問題の横に、ペンや指で書けるノートが出ます。スマホの画面には小さいので、iPad などのタブレットか、タッチできるパソコンで開いてください。"}),
      h("ol", {}, h("li", {}, "iPad で、このページを開きます。", h("br"), btn("このページのURLをコピー", e => (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => { e.target.textContent = "コピーしました"; }, () => prompt("このURLをコピーしてください", url)), "kkv-b")),
        h("li", {}, "点数やメモも iPad で見たいときは、", h("a", {href: "hikitsugi.html", textContent: "2台の記録をつなぎます"}), "。")), btn("閉じる", no, "kkv-b kkv-main1")));
    g.addEventListener("click", e => { if (e.target === g) no(); }); return g;
  }
  function lay() {
    main.dataset.tab = st.tab; main.dataset.note = st.note ? "1" : ""; main.dataset.right = st.tab || st.note ? "1" : "";
    Object.entries(tabs).forEach(([k, b]) => b.setAttribute("aria-pressed", String(k === "note" ? st.note : st.tab === k)));
    mk.hidden = st.tab !== "mark"; mm.hidden = st.tab !== "memo"; pk.hidden = st.tab !== "kai"; pa.hidden = !st.tab || st.tab === "kai"; if (st.tab === "kai" && !kai) kaiOpen(); pn.hidden = !st.note; g2.hidden = !(st.tab && st.note); g1.hidden = rr.hidden = !(st.tab || st.note);
    if (st.note && !noteC) noteMod().then(m => { if (!V || noteC) return; const el = h("div", {className: "kkn"}); pn.replaceChildren(el); if (!TOUCH) pn.prepend(h("p", {className: "kkv-tip", textContent: "マウスでも書けます。iPad やタッチできるパソコンで開くと、ペンや指で書けます。"})); noteC = m.mountNote(el, id, {title: E.title}); }, () => { pn.replaceChildren(h("p", {className: "kkv-msg", textContent: "ノートを読みこめませんでした。"})); });
    if (st.tab === "memo") B.memo(mm);
  }
  // ---- 境目を動かす
  const grip = (g, name, f) => {
    const nm = () => name + (st.tab === "kai" ? "k" : ""), set = v => { main.style.setProperty(nm(), v + "%"); ls.set(nm(), v); }; [name, name + "k"].forEach(n => { const s = +ls.get(n); if (s) main.style.setProperty(n, s + "%"); });
    g.onpointerdown = e => { g.setPointerCapture(e.pointerId); root.classList.add("is-drag"); g.onpointermove = m => set(f(m)); g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; root.classList.remove("is-drag"); }; };
    g.onkeydown = e => { const d = {ArrowLeft: -4, ArrowUp: -4, ArrowRight: 4, ArrowDown: 4}[e.key]; if (d) { e.preventDefault(); set(lim(parseFloat(getComputedStyle(main).getPropertyValue(nm())) + d)); } };
  };
  const lim = v => Math.round(Math.min(82, Math.max(18, v)) * 10) / 10, col = () => getComputedStyle(main).flexDirection === "column";
  grip(g1, "--p", e => { const r = main.getBoundingClientRect(); return lim(col() ? (e.clientY - r.top) / r.height * 100 : (e.clientX - r.left) / r.width * 100); });
  grip(g2, "--n", e => { const r = rr.getBoundingClientRect(); return lim(getComputedStyle(rr).flexDirection === "column" ? (e.clientY - r.top) / r.height * 100 : (e.clientX - r.left) / r.width * 100); });
  // ---- 時計の表示
  function tick() {
    const T = B.time(), S = B.state(); clock.textContent = T.clock; left.textContent = T.left; run.textContent = T.label; root.classList.toggle("is-run", T.running); root.classList.toggle("is-over", T.over);
    const F = B.fuku(), ok = open(); if (F.on && T.running) B.fukuGo(false); fkb.hidden = !ok; fkT.textContent = B.fmt(F.ms); fkB.textContent = F.on ? "止める" : F.ms ? "続ける" : "始める"; fkb.classList.toggle("is-on", F.on); run.hidden = st.scored && !T.running; lap.hidden = LIS || ok; tabs.kai.classList.toggle("is-lock", !ok);
    cover(); covB.disabled = covered();
    if (!LIS) {
      const L = B.laps(), c = L.find(x => x.on) || L[0], over = c.goal && c.ms > c.goal * 60000, d = Math.abs(c.goal * 60000 - c.ms);
      lapN.replaceChildren(c.label, ...(c.goal ? [h("i", {textContent: over ? " 目安より" : " 残り"})] : [])); lapT.textContent = c.goal ? (over ? "＋" : "") + B.fmt(d) : B.fmt(c.ms); lapG.textContent = c.goal ? `目安 ${c.goal}分` : "";
      lapI.style.width = c.goal ? Math.min(100, c.ms / c.goal / 600) + "%" : "0"; lap.classList.toggle("is-over", !!over);
      [...chips.children].forEach(b => { const n = +b.dataset.q, x = b === rev ? L[L.length - 1] : L.find(y => y.k === n + "-" + b.dataset.i) || L.find(y => y.qs.includes(n)), s = b.querySelector("small"); if (!s) return; const f = x && (b === rev || x.qs[0] === n && (x.part !== undefined || !(+b.dataset.i > 0)));
        s.textContent = !f ? " " : x.goal ? (x.ms >= 1000 ? `${B.fmt(x.ms)} / ${x.goal}分` : `${x.goal}分`) : B.fmt(x.ms); b.classList.toggle("is-over", !!(f && x.goal && x.ms > x.goal * 60000)); });
      rev.hidden = !S.started || ok; gset.hidden = ok; rev.setAttribute("aria-current", String(S.cur === "rev"));
      if (over && !said.has(c.k)) { said.add(c.k); if (T.running && c.ms - c.goal * 60000 < 3000) toast(`${c.label}の目安 ${c.goal}分になりました`); } else if (!over) said.delete(c.k);
    }
    const lv = !LIS && S.cur && !ok, cur = lv ? B.curQs() : [E.qs[qi][0]], on = lv && B.laps().find(x => x.on), pj = on && on.part !== undefined ? on.part : lv ? -1 : qj; [...chips.children].filter(b => b.dataset.q).forEach(b => { b.setAttribute("aria-current", String(cur.includes(+b.dataset.q) && (b.dataset.i === undefined || pj < 0 || +b.dataset.i === pj))); b.classList.toggle("is-off", E.optional.includes(+b.dataset.q) && !S.sel.includes(+b.dataset.q)); });
    if (!au.hidden) { const a = B.audio(); auOn.checked = a.on; auSt.classList.toggle("is-pos", !(a.err || a.held)); auSt.textContent = a.err || a.held ? a.text : a.on && S.started ? a.pos : ""; auMv.hidden = !a.move; auB.hidden = !a.button; auB.textContent = a.button; }
    const t = S.savedAt && !st.scored && !T.running ? "この回は記録ずみです。もう一度解くときは、「新しい回で解き直す」を押してください。" : S.started || covered() ? "" : LIS && B.audio().on ? "「開始」を押すと、時計と音声が一緒に始まります。" : "「開始」で時計が動きます。" + (LIS ? "" : "大問を移るときは、上の「第2問」などを押すと、大問ごとの時間も計れます。");
    if (hint.dataset.t !== t) { hint.dataset.t = t; hint.replaceChildren(t, S.savedAt && t ? btn("新しい回で解き直す", again, "kkv-b") : ""); hint.hidden = !t; }
    if ((T.running || F.on) && !wl && navigator.wakeLock && document.visibilityState === "visible") { wl = "wait"; navigator.wakeLock.request("screen").then(w => { wl = w; w.addEventListener("release", () => { wl = null; }); if (!V) w.release(); }, () => { wl = "no"; }); }
    else if (!T.running && !F.on && wl && wl.release) wl.release();
  }
  // 札が横に長いときは、いまの札が見える所まで動かす
  let chipNow = null; const chipSee = () => { const b = [...chips.children].find(x => x.dataset.q && x.getAttribute("aria-current") === "true"); if (b && b !== chipNow) { chipNow = b; chips.scrollTo({left: b.offsetLeft - chips.offsetLeft - (chips.clientWidth - b.offsetWidth) / 2, behavior: "smooth"}); } };
  const tm = setInterval(() => { tick(); chipSee(); }, 300);
  const key = e => { if (e.key === "Escape") { const g = root.querySelector(".kkv-guide"); if (g) g.remove(); } };
  root.addEventListener("keydown", key);
  // ---- 閉じる（端末の「戻る」でも閉じる。時計と音声は、動いたまま）
  function close() {
    if (!V) return; V = null; if (kiA) kiA.pause(); clearInterval(tm); if (wl && wl.release) wl.release(); B.fukuGo(false); if (pane) pane.destroy(); if (kai) kai.destroy(); ink.destroy(); if (noteC) noteC.destroy(); if (jiko) jiko.destroy();
    window.removeEventListener("popstate", close); document.documentElement.classList.remove("kkv-open"); [...document.body.children].forEach(x => { if (x.inert && x.dataset.kkv) { x.inert = false; delete x.dataset.kkv; } });
    root.remove(); B.closed(); if (back && back.focus && !B.toSave) back.focus({preventScroll: true});
  }
  V = {root, close, ink, get pane() { return pane; }, get kai() { return kai; }, st, see, tick, problem};
  document.body.append(root); [...document.body.children].forEach(x => { if (x !== root && !x.inert && !/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(x.tagName) && !/toast/i.test(x.className + x.id)) { x.inert = true; x.dataset.kkv = "1"; } });
  document.documentElement.classList.add("kkv-open");
  history.pushState({kkv: 1}, ""); window.addEventListener("popstate", close);
  lay(); problem(); marks(); tick(); run.focus({preventScroll: true});
  return V;
}
