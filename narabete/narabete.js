import * as pdfjs from "./pdfjs/pdf.min.mjs";
const at = p => new URL(p, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = at("pdfjs/pdf.worker.min.mjs");
const DOC_OPT = {disableStream: true, rangeChunkSize: 65536, cMapUrl: at("pdfjs/cmaps/"), cMapPacked: true, standardFontDataUrl: at("pdfjs/standard_fonts/"),
  wasmUrl: at("pdfjs/wasm/"), iccUrl: at("pdfjs/iccs/"), disableAutoFetch: true};

const $ = id => document.getElementById(id);
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const store = {get: k => { try { return localStorage.getItem("narabete." + k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem("narabete." + k, v); } catch (e) {} }};

const INDEX = window.NARABETE_INDEX, CONF = window.NARABETE_CONFIG;
const SUBJECTS = [["math1a", "数学ⅠA"], ["math2bc", "数学ⅡBC・ⅡB"], ["eng_r", "英語R"], ["eng_l", "英語L"], ["phys", "物理"],
  ["chem", "化学"], ["bio", "生物"], ["earth", "地学"], ["info1", "情報Ⅰ"], ["jkb", "情報関係基礎"], ["phys_basic", "物理基礎"], ["chem_basic", "化学基礎"], ["bio_basic", "生物基礎"], ["earth_basic", "地学基礎"], ["geo", "地理"], ["polieco", "公共・政経"]];
const VER = new URL(import.meta.url).search;
const params = new URLSearchParams(location.search);
const eid = INDEX[params.get("e")] ? params.get("e") : "2026-IA";
const me = INDEX[eid];
const kaiOf = i => INDEX[i].year * 10 + (INDEX[i].tsui ? 0 : 1);        // 年度と本試験・追試験
const examsOf = key => Object.keys(INDEX).filter(i => INDEX[i].key === key).sort((a, b) => kaiOf(b) - kaiOf(a));
for (const [k, name] of SUBJECTS) if (examsOf(k).length) $("subj").append(h("option", {value: k, textContent: name, selected: k === me.key}));
$("subj").append(h("option", {value: "kokugo", textContent: "国語（問題に重ねて見る）"}));      // 国語は、別のページ（kasane/）へ送る
for (const i of examsOf(me.key)) $("year").append(h("option", {value: i, textContent: INDEX[i].year + (INDEX[i].tsui ? " 追試験" : " 本試験"), selected: i === eid}));
const goExam = i => location.replace("?e=" + encodeURIComponent(i));      // 1回の「戻る」で、来たページに戻れるように
$("subj").onchange = () => {
  if ($("subj").value === "kokugo") { $("subj").value = me.key; return location.assign(at("../kasane/") + "#q" + (!me.tsui && me.year >= 2024 ? me.year : 2026) + "-1-2"); }
  const l = examsOf($("subj").value); goExam(l.find(i => kaiOf(i) === kaiOf(eid)) || l.find(i => INDEX[i].year === me.year) || l[0]); };
$("year").onchange = () => goExam($("year").value);
$("back").onclick = e => { if (history.length > 1) { e.preventDefault(); history.back(); } };
await new Promise((ok, ng) => document.head.append(h("script", {src: at("data/" + eid + ".js") + VER, onload: ok, onerror: ng})));
const D = window.NARABETE_DATA;
const place = (tpl, path) => tpl.replace("{file}", path).replace("{path}", path);
D.kaisetsu.file = place(CONF.kaisetsu, D.kaisetsu.file);
D.mondai.file = D.mondai.self ? place(CONF.mondaiSelf, D.mondai.self) : null;
const seikai = !D.seikai ? null : D.seikai.startsWith("http") ? D.seikai : at(place(CONF.seikaiSelf, D.seikai));

/* 本人が入れた問題のPDF（この機種の中だけに置く。送らない） */
const idb = () => new Promise((ok, ng) => { const q = indexedDB.open("narabete", 1); q.onupgradeneeded = () => q.result.createObjectStore("pdf"); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
const box = (mode, f) => idb().then(db => new Promise((ok, ng) => { const q = f(db.transaction("pdf", mode).objectStore("pdf")); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); }));
if (D.mondai.url) D.mondai.data = await box("readonly", s => s.get(eid)).catch(() => null);

const subs = [];
D.secs.forEach((s, si) => s.subs.forEach(u => {
  const nums = !D.kana && u.syms.length > 1 ? u.syms[0] + "〜" + u.syms.at(-1) : u.syms.join(",");
  subs.push(Object.assign(u, {si, sec: s, id: s.q + "-" + u.syms[0],
    short: /^[A-C]?問/.test(u.label) ? u.label : (u.label === "まとめ" || !u.label ? "" : u.label + " ") +
      (u.syms.length > 2 ? u.syms[0] + "〜" + u.syms.at(-1) : u.syms.join("・")), nums}));
}));
// ?q=大問-解答番号（記号）。小問の途中の番号でも、大問だけでも開ける
const want = (params.get("q") || "").split("-"), inQ = u => u.id.split("-")[0] === want[0];
let cur = subs.findIndex(u => u.id === params.get("q"));
if (cur < 0 && want[1]) cur = subs.findIndex(u => inQ(u) && u.syms.includes(want[1]));
if (cur < 0) cur = Math.max(0, subs.findIndex(inQ));
let qAt = cur;                       // 問題の側を最後に合わせた小問
const revealed = new Set();

/* ---------- PDF の面 ---------- */
class Pane {
  constructor(key, root, name, info, onScroll) {
    // せまい画面では、始めは余白の分だけ大きくして字を読みやすくする
    const narrow = matchMedia("(max-width:599px)").matches;
    this.key = key + (narrow ? ".s" : ""); this.info = info; this.pages = [];
    this.zoom = +store.get("zoom." + this.key) || (narrow ? (key === "m" ? 1.22 : 1.12) : 1);
    this.scroll = h("div", {className: "scroll", tabIndex: 0});
    const zoomBy = f => () => this.setZoom(this.zoom * f);
    this.tools = h("div", {className: "tools"}, h("h2", {textContent: name}),
      h("button", {type: "button", textContent: "−", ariaLabel: name + "を小さく", onclick: zoomBy(1 / 1.25)}),
      h("button", {type: "button", textContent: "＋", ariaLabel: name + "を大きく", onclick: zoomBy(1.25)}),
      h("a", {href: info.data ? info.url : at(info.file), target: "_blank", rel: "noopener", textContent: "PDF"}));
    root.replaceChildren();
    root.append(this.tools, this.scroll);
    this.want = 1;
    this.lastTop = 0;
    this.scroll.addEventListener("scroll", () => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw();
        const moved = this.scroll.scrollTop !== this.lastTop; this.lastTop = this.scroll.scrollTop;
        if (onScroll && moved && !this.auto) onScroll(); this.auto = false; });
    });
    this.width = 0;
    new ResizeObserver(() => { if (this.scroll.clientWidth !== this.width) this.layout(); }).observe(this.scroll);
    this.load();
  }
  away() {                             // ここでは表示できないとき：別の窓で開く
    this.scroll.replaceChildren(h("div", {className: "msg"}, h("div", {textContent: "読みこめませんでした。PDFを直接開いてください。"}),
      h("a", {href: this.info.url || at(this.info.file), target: "_blank", rel: "noopener", textContent: "PDFを開く"})));
    this.pages = [];
  }
  async load() {
    this.scroll.replaceChildren(h("p", {className: "msg", textContent: "読みこみ中"}));
    try {
      this.doc = await pdfjs.getDocument({...(this.info.data ? {data: new Uint8Array(this.info.data.slice(0))} : {url: at(this.info.file)}), ...DOC_OPT}).promise;
      const first = (await this.doc.getPage(1)).getViewport({scale: 1});
      this.pages = Array.from({length: this.doc.numPages}, (_, i) =>
        ({n: i + 1, ratio: first.height / first.width, el: h("div", {className: "page"})}));
      this.scroll.replaceChildren(...this.pages.map(p => p.el));
      this.width = 0; this.layout(); this.go(this.want);
    } catch (e) {
      console.warn(e);
      this.away();
    }
  }
  anchor() {                          // 今読んでいる頁と、その中の位置
    const top = this.scroll.scrollTop;
    const p = this.pages.findLast(p => p.el.offsetTop <= top + 1) || this.pages[0];
    return p && {p, f: (top - p.el.offsetTop) / (p.el.offsetHeight || 1)};
  }
  size(p) { const w = Math.floor(this.width * this.zoom); p.el.style.width = w + "px"; p.el.style.height = Math.round(w * p.ratio) + "px"; }
  layout() {
    if (!this.pages.length || !this.scroll.clientWidth) return;
    const a = this.width ? this.anchor() : null;
    this.width = this.scroll.clientWidth;
    this.pages.forEach(p => this.size(p));
    if (a) this.to(a.p.el.offsetTop + a.f * a.p.el.offsetHeight);
    this.center();
    this.draw();
  }
  center() { this.scroll.scrollLeft = (this.scroll.scrollWidth - this.scroll.clientWidth) / 2; }
  setZoom(z) {
    this.zoom = Math.min(4, Math.max(.6, z));
    store.set("zoom." + this.key, this.zoom);
    const s = this.scroll, mid = (s.scrollLeft + s.clientWidth / 2) / (s.scrollWidth || 1);
    this.width = this.width || s.clientWidth;
    const a = this.anchor();
    this.pages.forEach(p => this.size(p));
    if (a) this.to(a.p.el.offsetTop + a.f * a.p.el.offsetHeight);
    s.scrollLeft = mid * s.scrollWidth - s.clientWidth / 2;
    this.draw();
  }
  to(y) { const before = this.scroll.scrollTop; this.scroll.scrollTop = y; if (this.scroll.scrollTop !== before) this.auto = true; }
  go(n) {
    this.want = n;
    const p = this.pages[n - 1];
    if (p) { this.center(); this.to(p.el.offsetTop); this.draw(); }
  }
  get page() {                        // 面の上のほうに見えている頁
    const s = this.scroll, first = this.pages[0];
    if (!first) return this.want;
    const y = s.scrollTop + Math.min(s.clientHeight * .3, first.el.offsetHeight * .5);
    return (this.pages.findLast(p => p.el.offsetTop <= y) || first).n;
  }
  draw() {                            // 見えている頁の前後だけ描き、離れた頁は捨てる
    const s = this.scroll, top = s.scrollTop, bottom = top + s.clientHeight;
    for (const p of this.pages) {
      const y = p.el.offsetTop, z = y + p.el.offsetHeight;
      if (z >= top - s.clientHeight * .7 && y <= bottom + s.clientHeight * .7) this.render(p);
      else if (p.canvas) this.drop(p);
    }
  }
  drop(p) { p.task?.cancel(); p.canvas.width = p.canvas.height = 0; p.canvas.remove(); p.canvas = p.task = null; p.scale = 0; }
  async render(p) {
    const cssW = parseFloat(p.el.style.width);
    const dpr = (window.devicePixelRatio || 1) * Math.max(1, window.visualViewport?.scale || 1);
    const px = Math.min(cssW * dpr, Math.sqrt(12e6 / p.ratio));
    if (p.scale && Math.abs(p.scale - px) < 2) return;
    p.scale = px;
    const page = await this.doc.getPage(p.n);
    if (p.scale !== px) return;
    const base = page.getViewport({scale: 1});
    const ratio = base.height / base.width;
    if (Math.abs(ratio - p.ratio) > .001) { p.ratio = ratio; this.size(p); }
    const vp = page.getViewport({scale: px / base.width});
    const canvas = h("canvas", {width: Math.floor(vp.width), height: Math.floor(vp.height)});
    canvas.setAttribute("aria-label", p.n + "頁");
    p.task?.cancel();
    const task = p.task = page.render({canvas, viewport: vp});
    try { await task.promise; } catch (e) { if (e.name !== "RenderingCancelledException") console.error(e); return; }
    if (p.scale !== px) return;
    if (p.canvas) p.canvas.width = 0;
    p.el.replaceChildren(canvas); p.canvas = canvas;
  }
}

/* 2024年から：センターのサイトのPDFを、枠の中にそのまま出す（写しは置かない） */
class FramePane {
  constructor(root, info, onPick) {
    this.info = info; this.now = 0;
    // 枠の中にPDFを出せない機種（スマホ・タブレット）では、開くボタンと、入れるボタンを出す
    this.can = navigator.pdfViewerEnabled && !(navigator.maxTouchPoints > 1 && /iPhone|iPad|Mac|Android/.test(navigator.userAgent));
    this.at = h("span", {className: "at"});
    this.input = h("input", {type: "file", accept: "application/pdf,.pdf", hidden: true, onchange: () => this.input.files[0] && onPick(this.input.files[0])});
    const pick = cls => h("button", {type: "button", className: cls, textContent: "保存したPDFを入れる", onclick: () => this.input.click()});
    const open = () => h("a", {href: info.url, target: "_blank", rel: "noopener", textContent: "別の窓で開く"});
    this.tools = h("div", {className: "tools frame"}, h("h2", {textContent: "問題"}), this.at, this.can ? pick("") : "", open(), this.input);
    this.body = h("div", {className: "scroll"});
    if (!this.can) this.body.append(h("div", {className: "msg"},
      h("p", {textContent: "この年度の問題は、大学入試センターのサイトにあります。問題の画像は、解説の冊子にも小問ごとに入っています。"}),
      h("p", {}, open()),
      h("p", {textContent: "問題のPDFを保存してここに入れると、小問を押したときに、問題も同じ所へ動きます。1回入れれば、次からは自動で出ます。"}),
      pick("big"),
      h("p", {className: "small", textContent: "入れたPDFは、この機種の中だけで使います。どこにも送りません。"})));
    this.note = h("p", {className: "small err", role: "alert", hidden: true});
    root.replaceChildren(this.tools, this.note, this.body);
  }
  go(n) {
    if (this.now === n) return;
    this.now = n; this.at.textContent = "この小問は、PDFの" + n + "ページ";
    if (!this.can) return;
    clearTimeout(this.t);
    this.t = setTimeout(() => this.body.replaceChildren(h("p", {className: "msg wait", textContent: "大学入試センターのサイトから読みこみ中"}), h("iframe", {title: "問題（大学入試センターのPDF）", src: this.info.url + "#page=" + n + "&view=FitH&toolbar=0&navpanes=0"})), 250);
  }
  draw() {}
}

/* ---------- 画面 ---------- */
$("title").textContent = D.title;
document.title = D.title + "｜問題と解説を並べて見る — 星飛ぶの勉強部屋";
$("src").textContent = "出典：大学入試センター　" + me.year + "年度" + (me.tsui ? "追試験" : "本試験") + "の問題・正解";
if (me.key === "eng_l" && D.audio) {
  const src = D.audio.startsWith("http") ? D.audio : at(place(CONF.audioSelf, D.audio));
  $("au").hidden = false;
  $("au").querySelector("audio").src = src;
}

const PM = $("pm");
let pm = D.mondai.file || D.mondai.data ? new Pane("m", PM, "問題", D.mondai) : new FramePane(PM, D.mondai, pickPdf);
if (D.mondai.data) dropButton();
async function pickPdf(file) {           // 入れたPDFが、この回の問題かを確かめてから使う
  const data = await file.arrayBuffer();
  const err = t => { pm.note.textContent = t; pm.note.hidden = false; };
  try {
    const doc = await pdfjs.getDocument({data: new Uint8Array(data.slice(0)), ...DOC_OPT}).promise, n = doc.numPages;
    doc.destroy();
    if (n !== D.mondai.pages) return err("この回の問題は" + D.mondai.pages + "ページです。入れたPDFは" + n + "ページでした。科目と年度を確かめてください。");
  } catch (e) { return err("PDFとして読めませんでした。"); }
  D.mondai.data = data;
  box("readwrite", s => s.put(data, eid)).catch(() => {});
  pm = new Pane("m", PM, "問題", D.mondai);
  dropButton();
  pm.go(subs[cur].mp);
  window.narabete.pm = pm;
}
function dropButton() {
  pm.tools.insertBefore(h("button", {type: "button", className: "drop", textContent: "入れたPDFを外す", onclick: () => box("readwrite", s => s.delete(eid)).finally(() => location.reload())}), pm.tools.children[1]);
}
const pk = new Pane("k", $("pk"), "解説", D.kaisetsu, follow);
const sync = h("button", {type: "button", textContent: "問題もここに合わせる", hidden: true,
  onclick: () => { qAt = cur; pm.go(subs[cur].mp); paint(); }});
pk.tools.insertBefore(sync, pk.tools.children[1]);

D.secs.forEach((s, i) => $("secs").append(h("button", {type: "button",
  textContent: "第" + s.q + "問" + (s.sub ? "〔" + s.sub + "〕" : ""), title: s.name,
  onclick: () => select(subs.findIndex(u => u.si === i), true, true)})));

function follow() {                   // 解説を読み進めたら、札だけ合わせる
  const n = pk.page;
  let i = -1;
  subs.forEach((u, j) => { if (u.kp <= n) i = j; });
  const si = D.secs.findLastIndex(s => s.kp <= n);
  if (si >= 0 && (i < 0 || subs[i].si < si)) i = subs.findIndex(u => u.si === si);
  if (i >= 0 && i !== cur) select(i, false);
}

function select(i, jump, cover) {
  cur = i;
  const u = subs[i];
  if (jump) { qAt = i; pm.go(u.mp); pk.go(cover ? u.sec.kp : u.kp); }
  history.replaceState(null, "", "?e=" + encodeURIComponent(eid) + "&q=" + encodeURIComponent(u.id));
  paint();
}

let shownSec = -1;
function paint() {
  const u = subs[cur];
  if (shownSec !== u.si) {
    shownSec = u.si;
    $("subs").replaceChildren(...subs.map((v, j) => v.si === u.si ? h("button", {type: "button", textContent: v.short,
      onclick: () => select(j, true)}) : null).filter(Boolean));
    $("subs").querySelectorAll("button").forEach(b => b.dataset.first = subs.findIndex(v => v.si === u.si));
  }
  const mark = (row, k) => [...$(row).children].forEach((b, j) => {
    if (j === k) {
      b.setAttribute("aria-current", "true");
      const r = $(row), l = b.offsetLeft - r.offsetLeft;
      if (l < r.scrollLeft || l + b.offsetWidth > r.scrollLeft + r.clientWidth) r.scrollLeft = l - 40;
    } else b.removeAttribute("aria-current");
  });
  mark("secs", u.si);
  mark("subs", cur - subs.findIndex(v => v.si === u.si));
  $("now").textContent = "第" + u.sec.q + "問" + (u.sec.sub ? "〔" + u.sec.sub + "〕" : "") + " " + u.short;
  const none = !u.ans.length;          // 正解表が無い試験・小問
  const open = !none && ($("all").checked || revealed.has(u.id));
  $("answer").hidden = !open;
  $("show").hidden = none || $("all").checked;
  $("all").parentElement.hidden = none;
  $("show").textContent = open ? "答えを隠す" : "答えを見る";
  $("answer").replaceChildren(...(open ? u.ans : []).map(a => {
    const row = h("span", {});
    a.k.forEach((k, j) => row.append(D.kana ? k : "解答番号" + k, h("strong", {textContent: a.v[j]})));
    row.append(h("small", {textContent: (a.set ? "順不同　" : "") + a.pts + "点" + (a.rate == null ? "" : "　正答率" + a.rate.toFixed(1) + "%")}));
    return row;
  }));
  $("sei").hidden = !(none && seikai);
  sync.hidden = qAt === cur;
}

$("all").checked = store.get("all") === "1";
$("all").onchange = () => { store.set("all", $("all").checked ? "1" : "0"); paint(); };
$("show").onclick = () => { const id = subs[cur].id; revealed.has(id) ? revealed.delete(id) : revealed.add(id); paint(); };

if (seikai) $("sei").href = seikai;
const hasM = () => D.mondai.file || D.mondai.data;
document.body.dataset.view = hasM() ? "m" : "k";
if (!hasM()) $("swap").textContent = "問題を見る";
$("swap").onclick = () => {
  const k = document.body.dataset.view === "m";
  document.body.dataset.view = k ? "k" : "m";
  $("swap").textContent = k ? "問題を見る" : "解説を見る";
};

/* 間の線 */
const setLeft = pct => { pct = Math.min(75, Math.max(25, pct)); $("main").style.setProperty("--left", pct + "%"); store.set("left", pct); };
if (store.get("left")) setLeft(+store.get("left"));
$("bar").onpointerdown = e => {
  $("bar").setPointerCapture(e.pointerId);
  $("bar").onpointermove = ev => { const r = $("main").getBoundingClientRect(); setLeft((ev.clientX - r.left) / r.width * 100); };
  $("bar").onpointerup = $("bar").onpointercancel = () => { $("bar").onpointermove = null; };
};
$("bar").onkeydown = e => {
  const d = e.key === "ArrowLeft" ? -5 : e.key === "ArrowRight" ? 5 : 0;
  if (d) setLeft($("pm").offsetWidth / $("main").clientWidth * 100 + d);
};
window.visualViewport?.addEventListener("resize", () => { pm.draw(); pk.draw(); });

select(cur, true);
window.narabete = {subs, pm, pk, select};   // 確かめ用
