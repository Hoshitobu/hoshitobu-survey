/* 手書きのノート（解く画面の右上と、note.html で使う。2026-12-28 本人「タブレット限定でノートもつければいい」「パソコンにも置く。気づかれないのが困るから」）
 * - ペン・指・マウスで書ける。ペンで書いたことがある端末では、指は紙を動かす役にする（手のひらで線が入らないように）
 * - 2本指で動かす・拡大。Ctrl＋ホイールと＋／−でも拡大（0.5〜4倍）
 * - 書いた線と、取りこんだ PDF・画像は、この端末の中（IndexedDB）だけに残す。送らない。端末どうしの同期にも入れない（大きくなるため）
 * - ノートの形：{v:1, bg:"line|grid|none", pages:[[線…]…], back:{"紙の番号":{id,p}}, info:{title,score,full,at}, at:最後に書いた時刻}
 *   線 = {c:色の番号, w:太さ, p:[x,y,筆圧, …]}（紙は横1000×縦1320。整数。拡大して書いた点は小数1けた）。back は背景がある紙だけ（古い版で開いても壊れないように、pages とは別）
 * - キー：試験id（いまのノート）／試験id@時刻（前の回）／free:時刻（自由なノート）／pdf:乱数（取りこんだファイルの中身）
 */
const W = 1000, H = 1320, COLORS = ["#17191f", "#c8283c", "#1f56c4"], NAMES = ["黒", "赤", "青"], WIDTHS = [2.4, 4.2, 14];
const MAXPX = 12e6, BACKPX = 8e6, ZMIN = .5, ZMAX = 4, MAXIN = 60;
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ls = {get: k => { try { return localStorage.getItem("hoshitobu-note." + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem("hoshitobu-note." + k, v); } catch (e) {} }};
const at = p => new URL(p, import.meta.url).href;

/* ---------- 箱（IndexedDB）。版は上げない ---------- */
const open = () => new Promise((ok, ng) => { const q = indexedDB.open("hoshitobu-note", 1); q.onupgradeneeded = () => q.result.createObjectStore("note"); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
const tx = (mode, f) => open().then(db => new Promise((ok, ng) => {
  let out; const t = db.transaction("note", mode);
  t.oncomplete = () => { db.close(); ok(out); }; t.onerror = t.onabort = () => { db.close(); ng(t.error); };
  f(t.objectStore("note"), v => { out = v; });
}));
const get = key => tx("readonly", (s, done) => { const q = s.get(key); q.onsuccess = () => done(q.result); });
const put = (key, v) => tx("readwrite", s => { s.put(v, key); });
const hasLines = D => D.pages.some(p => p.length);
const hasContent = D => hasLines(D) || Object.keys(D.back || {}).length > 0;
const stays = (D, key) => hasContent(D) || key.includes("@") || key.startsWith("free:");
const valid = d => !!d && Array.isArray(d.pages) && d.pages.length > 0;
const allNotes = (s, f) => { const k = s.getAllKeys(), v = s.getAll(); v.onsuccess = () => f(k.result.map((key, i) => ({key: String(key), D: v.result[i]})).filter(x => !x.key.startsWith("pdf:") && valid(x.D))); };
// どのノートも使っていない、取りこんだファイルを消す（ids に挙げたものだけ）
function sweep(s, ids) {
  if (!ids.length) return;
  allNotes(s, list => { const used = new Set(list.flatMap(x => Object.values(x.D.back || {}).map(b => b.id))); ids.filter(id => !used.has(id)).forEach(id => s.delete("pdf:" + id)); });
}
const backIds = D => [...new Set(Object.values(D && D.back || {}).map(b => b.id))];

export const listNotes = () => tx("readonly", (s, done) => allNotes(s, done));
export const deleteNote = key => tx("readwrite", s => { const q = s.get(key); q.onsuccess = () => { s.delete(key); sweep(s, backIds(q.result)); }; });
// ノートを開いていないときの「前の回へ写す」「点を入れる」
export const archiveNote = (key, info) => tx("readwrite", (s, done) => {
  done(null); const q = s.get(key);
  q.onsuccess = () => { const D = q.result; if (!valid(D) || !hasContent(D)) return; if (info) D.info = {...D.info, ...info}; const to = key + "@" + Date.now(); s.put(D, to); s.delete(key); done(to); };
});
export const setNoteInfo = (key, info) => tx("readwrite", s => { const q = s.get(key); q.onsuccess = () => { const D = q.result; if (!valid(D)) return; D.info = {...D.info, ...info}; s.put(D, key); }; });

/* ---------- 取りこんだ PDF・画像（背景） ---------- */
let PDFJS = null;
const pdfjs = () => PDFJS || (PDFJS = import("../narabete/pdfjs/pdf.min.mjs").then(m => { m.GlobalWorkerOptions.workerSrc = at("../narabete/pdfjs/pdf.worker.min.mjs"); return m; }, e => { PDFJS = null; throw e; }));
const N = "../narabete/pdfjs/";
const openPdf = async data => (await pdfjs()).getDocument({data: new Uint8Array(data), cMapUrl: at(N + "cmaps/"), cMapPacked: true, standardFontDataUrl: at(N + "standard_fonts/"), wasmUrl: at(N + "wasm/"), iccUrl: at(N + "iccs/")}).promise;
const isPdf = u => u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46;
const isImg = u => (u[0] === 0xff && u[1] === 0xd8) || (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47);
function backs() {                    // 開いたファイルは使い回す
  const map = new Map();
  const load = id => {
    if (!map.has(id)) map.set(id, get("pdf:" + id).then(async data => {
      if (!data) throw new Error("no file");
      return isImg(new Uint8Array(data, 0, 4)) ? {img: await createImageBitmap(new Blob([data]))} : {doc: await openPdf(data.slice(0))};
    }).catch(e => { map.delete(id); throw e; }));
    return map.get(id);
  };
  // full = 紙の横幅ぶんの画素数。紙の中に全体が入るように置く
  async function render(ref, full) {
    const src = await load(ref.id), page = src.doc ? await src.doc.getPage(ref.p) : null;
    const v = page ? page.getViewport({scale: 1}) : src.img, k = Math.min(W / v.width, H / v.height);
    const w = v.width * k, hh = v.height * k, px = Math.max(1, Math.min(full * w / W, Math.sqrt(BACKPX * w / hh)));
    const c = document.createElement("canvas"); c.width = Math.round(px); c.height = Math.max(1, Math.round(px * hh / w));
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    if (page) await page.render({canvas: c, viewport: page.getViewport({scale: c.width / v.width})}).promise;
    else g.drawImage(src.img, 0, 0, c.width, c.height);
    return {c, x: (W - w) / 2, y: (H - hh) / 2, w, h: hh, full};
  }
  return {render, destroy() { map.forEach(p => p.then(s => s.doc ? s.doc.destroy() : s.img.close && s.img.close(), () => {})); map.clear(); }};
}

/* ---------- 紙を描く ---------- */
function rules(bg) {                  // 罫線・方眼の線の位置
  const out = [];
  if (bg !== "none") for (let y = 60; y < H; y += bg === "grid" ? 40 : 60) out.push([0, y, W, y]);
  if (bg === "grid") for (let x = 40; x < W; x += 40) out.push([x, 0, x, H]);
  return out;
}
function line(g, l, from) {           // from 番目の点から描き足す
  const p = l.p, n = p.length / 3; g.strokeStyle = g.fillStyle = COLORS[l.c] || COLORS[0]; g.lineCap = g.lineJoin = "round";
  if (n === 1) { g.beginPath(); g.arc(p[0], p[1], l.w * .6, 0, 7); g.fill(); return; }
  for (let i = Math.max(1, from); i < n; i++) {
    const a = (i - 1) * 3, b = i * 3, z = Math.max(0, i - 2) * 3;
    g.lineWidth = l.w * (.55 + .9 * p[b + 2] / 100); g.beginPath();
    g.moveTo((p[z] + p[a]) / 2, (p[z + 1] + p[a + 1]) / 2);
    g.quadraticCurveTo(p[a], p[a + 1], (p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2);
    if (i === n - 1) g.lineTo(p[b], p[b + 1]);
    g.stroke();
  }
}
function paper(g, D, i, bmp) {        // 紙の座標に合わせた g に、1枚ぶんを描く
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  if (D.back && D.back[i]) { if (bmp) g.drawImage(bmp.c, bmp.x, bmp.y, bmp.w, bmp.h); }
  else { g.strokeStyle = "#d5dbe6"; g.lineWidth = 1; g.beginPath(); rules(D.bg).forEach(([a, b, c, d]) => { g.moveTo(a, b); g.lineTo(c, d); }); g.stroke(); }
  for (const l of D.pages[i] || []) line(g, l, 0);
}
let thumbBacks = null;
export async function drawThumb(cv, D, width) {    // 1枚目の小さな絵
  const px = Math.round(width * Math.min(2, window.devicePixelRatio || 1)), ref = D.back && D.back[0];
  let bmp = null;
  if (ref) { thumbBacks = thumbBacks || backs(); try { bmp = await thumbBacks.render(ref, px); } catch (e) {} }
  cv.width = px; cv.height = Math.round(px * H / W);
  const g = cv.getContext("2d"); g.setTransform(px / W, 0, 0, px / W, 0, 0);
  paper(g, {...D, pages: [(D.pages[0] || []).map(l => ({...l, w: l.w * 2.5}))]}, 0, bmp);   // 小さい絵でも線が見えるように太くする
}

/* ---------- PDF にする（線はベクターのまま） ---------- */
const enc = new TextEncoder();
async function deflate(bytes) {
  if (!window.CompressionStream) return null;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}
const f = v => +v.toFixed(2);
const rgb = c => [1, 3, 5].map(i => +(parseInt(c.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
function strokeOps(l) {               // 画面と同じ曲線。太さが同じ区間は、まとめて1本の道にする
  const p = l.p, n = p.length / 3, c = rgb(COLORS[l.c] || COLORS[0]);
  if (n === 1) return `${c} RG ${f(l.w * 1.2)} w ${p[0]} ${p[1]} m ${p[0]} ${p[1]} l S\n`;
  let out = c + " RG\n", last = -1;
  for (let i = 1; i < n; i++) {
    const a = (i - 1) * 3, b = i * 3, z = Math.max(0, i - 2) * 3, wd = Math.round(l.w * (.55 + .9 * p[b + 2] / 100) * 10) / 10;
    const x0 = (p[z] + p[a]) / 2, y0 = (p[z + 1] + p[a + 1]) / 2, x2 = (p[a] + p[b]) / 2, y2 = (p[a + 1] + p[b + 1]) / 2;
    if (wd !== last) { if (last >= 0) out += "S\n"; out += `${wd} w ${f(x0)} ${f(y0)} m\n`; last = wd; }
    out += `${f(x0 + 2 / 3 * (p[a] - x0))} ${f(y0 + 2 / 3 * (p[a + 1] - y0))} ${f(x2 + 2 / 3 * (p[a] - x2))} ${f(y2 + 2 / 3 * (p[a + 1] - y2))} ${f(x2)} ${f(y2)} c\n`;
    if (i === n - 1) out += `${p[b]} ${p[b + 1]} l\n`;
  }
  return out + "S\n";
}
async function makePDF(D, title) {
  const PW = 595.28, k = PW / W, PH = H * k, objs = [null, null, null], images = new Map(), src = backs();
  const add = o => objs.push(o);      // 番号を返す（1から）
  const stream = (dict, bytes) => [enc.encode(`<< ${dict}/Length ${bytes.length} >>\nstream\n`), bytes, enc.encode("\nendstream")];
  const kids = [];
  try {
    for (let i = 0; i < D.pages.length; i++) {
      let ops = "", res = "";
      const ref = D.back && D.back[i];
      if (ref) {
        const key = ref.id + ":" + ref.p;
        if (!images.has(key)) {       // 読めない背景があるときは、書き出しを止める（抜けた PDF を「保存できた」にしない）
          const b = await src.render(ref, 1654);
          const jpg = await new Promise((ok, ng) => b.c.toBlob(x => x ? x.arrayBuffer().then(ok, ng) : ng(new Error("jpeg")), "image/jpeg", .85));
          const no = add(stream(`/Type /XObject /Subtype /Image /Width ${b.c.width} /Height ${b.c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode `, new Uint8Array(jpg)));
          images.set(key, {no, x: b.x, y: b.y, w: b.w, h: b.h}); b.c.width = b.c.height = 0;
        }
        const m = images.get(key);
        ops += `q ${f(m.w * k)} 0 0 ${f(m.h * k)} ${f(m.x * k)} ${f(PH - (m.y + m.h) * k)} cm /Im Do Q\n`; res = `/XObject << /Im ${m.no} 0 R >> `;
      }
      ops += `q ${k.toFixed(6)} 0 0 ${(-k).toFixed(6)} 0 ${f(PH)} cm 1 J 1 j\n`;    // ここから紙の座標（左上が原点）
      if (!ref && D.bg !== "none") ops += `${rgb("#d5dbe6")} RG 1 w\n` + rules(D.bg).map(([a, b, c, d]) => `${a} ${b} m ${c} ${d} l`).join("\n") + "\nS\n";
      ops += D.pages[i].map(strokeOps).join("") + "Q\n";
      const raw = enc.encode(ops), z = await deflate(raw);
      const body = add(stream(z ? "/Filter /FlateDecode " : "", z || raw));
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${f(PH)}] /Resources << ${res}>> /Contents ${body} 0 R >>`));
    }
  } finally { src.destroy(); }
  const hex = s => "<FEFF" + Array.from({length: s.length}, (_, i) => s.charCodeAt(i).toString(16).padStart(4, "0")).join("") + ">";
  objs[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(n => n + " 0 R").join(" ")}] >>`;
  objs[2] = `<< /Title ${hex(title)} >>`;
  const parts = [], off = []; let len = 0;
  const w = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
  w("%PDF-1.5\n"); w(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  objs.forEach((o, i) => { off.push(len); w(`${i + 1} 0 obj\n`); (Array.isArray(o) ? o : [o]).forEach(w); w("\nendobj\n"); });
  const xref = len;
  w(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, "0") + " 00000 n \n").join(""));
  w(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, {type: "application/pdf"});
}
const IOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function fileName(D, title) {
  const d = new Date(D.at || Date.now()), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return `ノート_${title.replace(/[\\/:*?"<>|\s　]+/g, "_").slice(0, 60)}_${day}.pdf`;
}
function download(blob, name) {
  const a = h("a", {href: URL.createObjectURL(blob), download: name}); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function deliver(blob, name, host) {     // iPhone・iPad は共有の画面へ。それ以外は保存
  const file = window.File ? new File([blob], name, {type: "application/pdf"}) : null;
  if (!(IOS() && file && navigator.canShare && navigator.canShare({files: [file]}))) { download(blob, name); return "PDFを保存しました"; }
  try { await navigator.share({files: [file]}); return ""; }
  catch (e) {
    if (e.name === "AbortError") return "";
    if (e.name !== "NotAllowedError") { download(blob, name); return "PDFを保存しました"; }
    // 作るのに時間がかかると、もう一度押してもらう必要がある
    const box = h("div", {className: "kkn-offer"});
    box.append(h("p", {textContent: "PDFができました。"}),
      h("button", {type: "button", textContent: "保存する", onclick: () => navigator.share({files: [file]}).then(() => box.remove(), x => { if (x.name !== "AbortError") { download(blob, name); box.remove(); } })}),
      h("button", {type: "button", textContent: "閉じる", onclick: () => box.remove()}));
    style(); host.append(box); return "";
  }
}
async function exportNote(D, title, host) {
  const t = title || (D.info && D.info.title) || "ノート";
  return deliver(await makePDF(D, t), fileName(D, t), host);
}
export async function savePDF(key, title, host) {
  const D = await get(key); if (!valid(D)) throw new Error("no note");
  return exportNote(D, title, host || document.body);
}

let styled = false;
function style() {
  if (styled) return; styled = true;
  document.head.append(h("link", {rel: "stylesheet", href: at("note.css?v=20261228d")}));
}

/* ---------- 書く画面 ---------- */
export function mountNote(root, key, opts = {}) {
  style();
  let D = {v: 1, bg: ls.get("bg") || "line", pages: [[]]}, tool = 0, wide = 0, erase = false, alive = true, dirty = false, tm = 0;
  let loaded = false, noStore = false, onDisk = false, zoom = 1, baseW = 0, zt = 0, raf = 0, stT = 0;
  let pen = ls.get("pen") === "1", finger = ls.get("finger") === "1";
  const undo = [], redo = [], sheets = [], src = backs();
  const st = h("span", {className: "kkn-st"}); st.setAttribute("role", "status");
  const say = (t, keep) => { clearTimeout(stT); st.textContent = t; st.classList.toggle("is-on", !!t); if (t && !keep) stT = setTimeout(() => st.classList.remove("is-on"), 2600); };
  const B = (t, label, fn, cls) => { const b = h("button", {type: "button", className: cls || "", textContent: t, title: label, onclick: fn}); b.setAttribute("aria-label", label); return b; };
  const G = (cls, label, ...kids) => { const g = h("div", {className: cls}, ...kids); g.setAttribute("role", "group"); g.setAttribute("aria-label", label); return g; };
  const pens = COLORS.map((c, i) => { const b = B("", NAMES[i] + "のペン", () => { tool = i; erase = false; draw(); }, "kkn-pen"); b.style.setProperty("--c", c); return b; });
  const size = B("細い", "線の太さを変える", () => { wide = (wide + 1) % 2; erase = false; draw(); });
  const er = B("消しゴム", "消しゴム（さわった線を消す）", () => { erase = !erase; draw(); });
  const ub = B("戻す", "1つ戻す", () => step(undo, redo)), rb = B("やり直す", "戻した線をもう一度出す", () => step(redo, undo));
  const bgs = [["line", "罫線"], ["grid", "方眼"], ["none", "無地"]].map(([v, t]) => { const b = B(t, t + "の紙にする", () => { if (D.bg === v) return; D.bg = v; ls.set("bg", v); if (hasContent(D) || key.startsWith("free:")) touch(); draw(); paintAll(); }); b.dataset.bg = v; return b; });
  const zm = B("−", "小さくする", () => setZoom(zoom / 1.25)), zp = B("＋", "大きくする", () => setZoom(zoom * 1.25)), zr = B("100%", "幅に合わせる", () => { setZoom(1); wrap.scrollLeft = 0; }, "kkn-zr");
  const menu = h("div", {className: "kkn-menu", hidden: true});
  const mb = B("PDF・その他", "PDFの保存と取りこみ、そのほか", () => openMenu(menu.hidden));
  const item = (t, fn) => h("button", {type: "button", textContent: t, onclick: () => { openMenu(false); fn(); }});
  const ex = item("PDFで保存", () => exportPDF());
  const inp = h("input", {type: "file", accept: "application/pdf,.pdf,image/jpeg,image/png", hidden: true, onchange: () => { const file = inp.files[0]; inp.value = ""; if (file) take(file); }});
  const im = item("PDF・画像を取りこむ", () => inp.click());
  const fb = item("", () => { finger = !finger; ls.set("finger", finger ? "1" : "0"); draw(); say(finger ? "指でも書けます" : "指は紙を動かします"); });
  const all = item("全部消す", () => {
    if (!hasContent(D) || !confirm("このノートを全部消します。書いた線と、取りこんだ紙が消えます。よろしいですか？")) return;
    const ids = backIds(D); D.pages = [[]]; delete D.back; undo.length = redo.length = 0; touch(); build(); draw();
    save().then(() => tx("readwrite", s => sweep(s, ids))).catch(() => {});
  });
  all.className = "kkn-danger";
  menu.append(ex, im, fb, all);
  const bar = h("div", {className: "kkn-bar"},
    G("kkn-g", "ペン", ...pens, size, er, ub, rb),
    h("div", {className: "kkn-g"}, G("kkn-seg", "紙の種類", ...bgs), G("kkn-seg", "拡大と縮小", zm, zr, zp), mb), menu, inp);
  const wrap = h("div", {className: "kkn-wrap"});
  root.replaceChildren(bar, wrap, st);

  function openMenu(on) { menu.hidden = !on; mb.setAttribute("aria-expanded", String(on)); if (on) menu.style.top = mb.offsetTop + mb.offsetHeight + 4 + "px"; }
  openMenu(false);
  const outside = e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== mb) openMenu(false); };
  const esc = e => { if (e.key === "Escape" && !menu.hidden) { openMenu(false); mb.focus(); } };
  document.addEventListener("pointerdown", outside, true); root.addEventListener("keydown", esc);

  function draw() {
    pens.forEach((b, i) => b.setAttribute("aria-pressed", String(!erase && tool === i)));
    er.setAttribute("aria-pressed", String(erase));
    size.textContent = wide ? "太い" : "細い"; size.setAttribute("aria-label", `線の太さ：${wide ? "太い" : "細い"}（押すと変わる）`);
    bgs.forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.bg === D.bg)); b.disabled = !loaded; });
    fb.hidden = !pen; fb.textContent = finger ? "指：書く（押すと、動かすに変える）" : "指：動かす（押すと、書くに変える）";
    ub.disabled = !loaded || !undo.length; rb.disabled = !loaded || !redo.length;
    ex.disabled = im.disabled = all.disabled = !loaded;
    zr.textContent = Math.round(zoom * 100) + "%"; zm.disabled = zoom <= ZMIN + .001; zp.disabled = zoom >= ZMAX - .001;
    if (more) more.disabled = !loaded;
  }
  // ---- 保存
  function touch() { D.at = Date.now(); dirty = true; say(""); clearTimeout(tm); tm = setTimeout(save, 700); }
  function save() {
    clearTimeout(tm); if (!dirty || noStore) return Promise.resolve(); dirty = false;
    const keep = stays(D, key);
    return tx("readwrite", s => { if (keep) s.put(D, key); else s.delete(key); }).then(
      () => { onDisk = keep; say("この端末に残しました"); },
      () => { dirty = true; say("残せませんでした（端末の空きを確かめてください）", true); });
  }
  function adopt(d) { D = d; D.bg = D.bg || "line"; }
  const vis = () => {
    if (document.visibilityState === "hidden") { save(); return; }
    // ほかのタブで書いた・消したノートを、古い中身で上書きしないように読み直す
    if (!loaded || dirty || noStore || cur) return;
    get(key).then(d => {
      if (!alive || !loaded || dirty || cur) return;
      if (valid(d) ? d.at !== D.at : onDisk) { onDisk = valid(d); adopt(valid(d) ? d : {v: 1, bg: D.bg, pages: [[]]}); undo.length = redo.length = 0; build(); draw(); }
    }).catch(() => {});
  };
  document.addEventListener("visibilitychange", vis); window.addEventListener("pagehide", save);

  // ---- 紙
  const visible = s => { const w = wrap.getBoundingClientRect(), r = s.el.getBoundingClientRect(); return {x0: w.left - r.left, y0: w.top - r.top, x1: w.right - r.left, y1: w.bottom - r.top, w: r.width, h: r.height, mx: w.width * .3, my: w.height * .3}; };
  function paint(s) {
    const w = s.el.clientWidth, ht = s.el.clientHeight; if (!w || !ht || !s.on) return;
    let r = Math.min(2.5, window.devicePixelRatio || 1), x = 0, y = 0, rw = w, rh = ht;
    s.tile = null;
    if (w * ht * r * r > MAXPX) {      // 大きく拡大したときは、見えている所の周りだけを、細かく描く
      const v = visible(s);
      x = Math.max(0, Math.floor(v.x0 - v.mx)); y = Math.max(0, Math.floor(v.y0 - v.my));
      rw = Math.max(1, Math.min(w, Math.ceil(v.x1 + v.mx)) - x); rh = Math.max(1, Math.min(ht, Math.ceil(v.y1 + v.my)) - y);
      r = Math.min(r, Math.sqrt(MAXPX / (rw * rh)));
      s.tile = {x0: x, y0: y, x1: x + rw, y1: y + rh, w};
    }
    const px = Math.max(1, Math.floor(rw * r)), py = Math.max(1, Math.floor(rh * r));
    if (s.cv.width !== px || s.cv.height !== py) { s.cv.width = px; s.cv.height = py; }
    Object.assign(s.cv.style, {left: x / w * 100 + "%", top: y / ht * 100 + "%", width: rw / w * 100 + "%", height: rh / ht * 100 + "%"});
    const g = s.g = s.cv.getContext("2d"), kx = px / rw * w / W, ky = py / rh * ht / H;
    g.setTransform(kx, 0, 0, ky, -x * px / rw, -y * py / rh);
    paper(g, D, s.i, s.bmp);
    const ref = D.back && D.back[s.i], need = w * r;
    if (ref && !s.busy && !s.bad && (!s.bmp || (need > s.bmp.full * 1.2 && s.bmp.c.width * s.bmp.c.height < BACKPX * .95))) {
      s.busy = true;
      src.render(ref, need).then(b => { s.busy = false; if (alive && s.on && sheets[s.i] === s) { s.bmp = b; paint(s); } },
        () => { s.busy = false; s.bad = true; say("取りこんだ紙の背景を読みこめませんでした", true); });
    }
  }
  const paintAll = () => sheets.forEach(paint);
  const io = new IntersectionObserver(es => es.forEach(e => {      // 見えている紙だけ描く（iPad は、大きな絵をたくさん持てない）
    const s = sheets.find(x => x.el === e.target); if (!s) return;
    s.on = e.isIntersecting; if (s.on) paint(s); else { s.cv.width = s.cv.height = 1; s.g = null; s.bmp = null; s.bad = false; }
  }), {root: wrap, rootMargin: "300px 0px"});
  function addSheet(i) {
    const cv = h("canvas", {className: "kkn-cv"}), el = h("div", {className: "kkn-page"}, cv, h("span", {className: "kkn-no", textContent: i + 1 + "枚目"}));
    cv.setAttribute("aria-label", `ノート ${i + 1}枚目`);
    if (baseW) el.style.width = baseW * zoom + "px";
    const s = {i, el, cv, on: false}; sheets.push(s); wrap.insertBefore(el, more); io.observe(el);
  }
  const more = B("＋ 紙を足す", "紙を1枚足す", () => { if (!loaded) return; D.pages.push([]); addSheet(D.pages.length - 1); touch(); sheets.at(-1).el.scrollIntoView({block: "nearest", behavior: "smooth"}); }, "kkn-more");
  function build() { sheets.forEach(s => io.unobserve(s.el)); sheets.length = 0; wrap.replaceChildren(more); D.pages.forEach((_, i) => addSheet(i)); }
  function layout() { baseW = Math.max(0, wrap.clientWidth - 20); if (baseW) sheets.forEach(s => { s.el.style.width = baseW * zoom + "px"; }); }
  const later = () => { clearTimeout(zt); zt = setTimeout(paintAll, 120); };
  const ro = new ResizeObserver(() => { layout(); later(); }); ro.observe(wrap);
  wrap.addEventListener("scroll", () => {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; for (const s of sheets) {
      const t = s.tile; if (!s.on || !t || t.w !== s.el.clientWidth) continue;
      const v = visible(s);
      if (Math.max(0, v.x0) < t.x0 - 1 || Math.max(0, v.y0) < t.y0 - 1 || Math.min(v.w, v.x1) > t.x1 + 1 || Math.min(v.h, v.y1) > t.y1 + 1) paint(s);
    } });
  });
  // ---- 拡大：画面の (cx,cy) にある紙の点が、動かないようにする
  function anchor(cx, cy) {
    let best = null, d = Infinity;
    for (const s of sheets) { const r = s.el.getBoundingClientRect(), dd = cy < r.top ? r.top - cy : cy > r.bottom ? cy - r.bottom : 0; if (dd < d) { d = dd; best = {s, fx: (cx - r.left) / r.width, fy: (cy - r.top) / r.height}; } }
    return best;
  }
  function move(a, z, cx, cy) {
    const next = Math.min(ZMAX, Math.max(ZMIN, z));
    if (next !== zoom) { zoom = next; layout(); draw(); later(); }
    if (!a) return;
    const r = a.s.el.getBoundingClientRect();
    wrap.scrollLeft += r.left + a.fx * r.width - cx; wrap.scrollTop += r.top + a.fy * r.height - cy;
  }
  function setZoom(z, cx, cy) {
    const r = wrap.getBoundingClientRect(); if (cx === undefined) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
    move(anchor(cx, cy), z, cx, cy);
  }
  wrap.addEventListener("wheel", e => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); setZoom(zoom * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .004), e.clientX, e.clientY); }, {passive: false});

  // ---- 書く・消す・動かす
  const fingers = new Map(); let cur = null, pan = null;
  const pt = (s, e) => { const r = s.el.getBoundingClientRect(); const q = zoom > 1 ? 10 : 1; return [Math.round((e.clientX - r.left) / r.width * W * q) / q, Math.round((e.clientY - r.top) / r.height * H * q) / q]; };   // 拡大して書くときは、小数1けたまで残す
  const press = e => e.pointerType === "pen" ? Math.round(Math.min(1, Math.max(.05, e.pressure || .5)) * 100) : 50;
  function cut(s, x, y) {
    const L = D.pages[s.i], R = 14, gone = [];
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i].p; let hit = false;
      for (let j = 0; j < p.length && !hit; j += 3) {
        const ax = p[Math.max(0, j - 3)], ay = p[Math.max(0, j - 3) + 1], bx = p[j], by = p[j + 1], d = (bx - ax) ** 2 + (by - ay) ** 2;
        const t = d ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / d)) : 0;
        hit = Math.hypot(ax + t * (bx - ax) - x, ay + t * (by - ay) - y) < R + L[i].w / 2;
      }
      if (hit) gone.push([i, L.splice(i, 1)[0]]);
    }
    if (gone.length) { undo.push({t: "del", i: s.i, gone}); redo.length = 0; paint(s); touch(); draw(); }
  }
  function step(from, to) {
    const o = from.pop(); if (!o) return; const L = D.pages[o.i];
    if (!L) return draw();
    const back = from === undo;
    if (o.t === "add") { if (back) L.splice(L.indexOf(o.l), 1); else L.push(o.l); }
    else if (back) [...o.gone].reverse().forEach(([i, l]) => L.splice(i, 0, l)); else o.gone.forEach(([i]) => L.splice(i, 1));
    to.push(o); touch(); draw(); const s = sheets[o.i]; if (s) { paint(s); if (!s.on) s.el.scrollIntoView({block: "nearest"}); }
  }
  function grab() {                    // 指の数が変わるたびに、基準を取り直す
    const v = [...fingers.values()]; if (!v.length) { pan = null; return; }
    const x = v.reduce((a, p) => a + p.x, 0) / v.length, y = v.reduce((a, p) => a + p.y, 0) / v.length;
    pan = {a: anchor(x, y), z: zoom, d: v.length > 1 ? Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) : 0};
  }
  function drag() {
    const v = [...fingers.values()], x = v.reduce((a, p) => a + p.x, 0) / v.length, y = v.reduce((a, p) => a + p.y, 0) / v.length;
    move(pan.a, pan.d > 20 && v.length > 1 ? pan.z * Math.hypot(v[0].x - v[1].x, v[0].y - v[1].y) / pan.d : zoom, x, y);
  }
  function drop() {                    // 書きかけの線を取り消す（2本目の指が来たとき）
    if (cur && cur.l) { const L = D.pages[cur.s.i], i = L.indexOf(cur.l); if (i >= 0) L.splice(i, 1); paint(cur.s); }
    cur = null;
  }
  wrap.addEventListener("pointerdown", e => {
    if (e.target.closest("button")) return;
    const s = sheets.find(x => x.el.contains(e.target));
    if (e.pointerType === "touch") {
      if (cur && !cur.touch) return;   // ペンで書いている間の手のひらは、何もしない
      if (e.isPrimary) { fingers.clear(); pan = null; }
      fingers.set(e.pointerId, {x: e.clientX, y: e.clientY});
      if ((pen && !finger) || fingers.size > 1 || !s) {
        if (cur) drop();
        if (s || pan) { grab(); try { e.target.setPointerCapture(e.pointerId); } catch (x) {} } else fingers.delete(e.pointerId);
        return;
      }
    }
    if (!s || !loaded || (e.pointerType === "mouse" && e.button)) return;
    if (cur) { if (e.pointerType !== "pen" || !cur.touch) return; drop(); }
    if (e.pointerType === "pen") { fingers.clear(); pan = null; if (!pen) { pen = true; ls.set("pen", "1"); draw(); if (!finger) say("指は紙を動かします。指で書くときは「PDF・その他」で変えます", true); } }
    if (!s.g) { s.on = true; paint(s); }
    e.preventDefault(); try { s.el.setPointerCapture(e.pointerId); } catch (x) {}
    const [x, y] = pt(s, e), er2 = erase || (e.pointerType === "pen" && (e.buttons & 32) > 0);
    cur = {s, id: e.pointerId, touch: e.pointerType === "touch", l: null};
    if (er2) { cut(s, x, y); return; }
    cur.l = {c: tool, w: WIDTHS[wide], p: [x, y, press(e)]}; D.pages[s.i].push(cur.l); line(s.g, cur.l, 0);
  });
  wrap.addEventListener("pointermove", e => {
    if (fingers.has(e.pointerId)) { fingers.set(e.pointerId, {x: e.clientX, y: e.clientY}); if (pan) { drag(); return; } }
    if (!cur || cur.id !== e.pointerId) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [], p = cur.l && cur.l.p, from = p ? p.length / 3 : 0;
    for (const v of evs.length ? evs : [e]) {
      const [x, y] = pt(cur.s, v);
      if (!p) { cut(cur.s, x, y); continue; }
      const n = p.length; if (Math.hypot(x - p[n - 3], y - p[n - 2]) >= 2 / Math.max(1, zoom)) p.push(x, y, press(v));
    }
    if (p && p.length / 3 > from && cur.s.g) line(cur.s.g, cur.l, from);
  });
  function finish() {
    if (cur && cur.l) { undo.push({t: "add", i: cur.s.i, l: cur.l}); if (undo.length > 200) undo.shift(); redo.length = 0; touch(); draw(); }
    cur = null;
  }
  const up = e => {
    if (fingers.delete(e.pointerId) && pan) grab();
    if (cur && cur.id === e.pointerId) finish();
  };
  wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
  // iPad：書いている間に、画面の拡大・文字の選択が始まらないように
  ["touchstart", "touchmove"].forEach(n => wrap.addEventListener(n, e => { if (e.touches.length > 1 || e.target.closest(".kkn-page")) e.preventDefault(); }, {passive: false}));
  ["gesturestart", "gesturechange"].forEach(n => wrap.addEventListener(n, e => e.preventDefault()));

  // ---- PDF の保存と取りこみ
  async function exportPDF() {
    await ready; finish(); say("PDFを作っています", true);
    try { say(await exportNote(D, D.info && D.info.title, root)); } catch (e) { console.warn(e); say("PDFを作れませんでした。もう一度試してください", true); }
  }
  async function take(file) {
    await ready; if (!loaded) return;
    finish(); say("取りこんでいます", true);
    let data, n = 1, total = 1;
    try {
      data = await file.arrayBuffer();
      const u = new Uint8Array(data, 0, Math.min(4, data.byteLength));
      if (isImg(u)) { const b = await createImageBitmap(new Blob([data])); if (b.close) b.close(); }
      else if (isPdf(u)) {
        try { await pdfjs(); } catch (e) { say("取りこみの部品を読みこめませんでした。電波のよい所で試してください", true); return; }
        const doc = await openPdf(data.slice(0)); total = doc.numPages; n = Math.min(MAXIN, total); doc.destroy();
      } else { say("PDFか、画像（JPEG・PNG）を選んでください", true); return; }
    } catch (e) { say(e && e.name === "PasswordException" ? "パスワードのついたPDFは取りこめません" : "このファイルは読めませんでした", true); return; }
    if (noStore) { say("この端末には残せないため、取りこめません", true); return; }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    try { await put("pdf:" + id, data); } catch (e) { say("この端末に残せませんでした。空きを確かめてください", true); return; }
    const first = D.pages.length; D.back = D.back || {};
    for (let p = 1; p <= n; p++) { const i = D.pages.push([]) - 1; D.back[i] = {id, p}; if (alive) addSheet(i); }
    touch(); await save(); draw();
    if (alive && sheets[first]) sheets[first].el.scrollIntoView({block: "start"});
    if (!dirty) say(total > n ? `はじめの${n}ページを取りこみました（全部で${total}ページ）` : `${n}枚の紙を足しました`, total > n);
  }

  build(); draw();
  const exam = (window.KAKOMON_EXAMS || []).find(x => x.id === key.split("@")[0]);
  const titled = () => { const t = opts.title || (D.info && D.info.title) || (exam && exam.title); if (t) D.info = {...D.info, title: t}; };
  const ready = get(key).then(d => {
    if (d !== undefined && !valid(d)) throw new Error("bad note");     // 知らない形は、上書きしない
    if (d) { adopt(d); onDisk = true; }
    titled(); loaded = true; if (alive) { build(); draw(); }
  }).catch(() => { noStore = true; titled(); loaded = true; say("ノートを読みこめませんでした。いま書いた線は残りません", true); if (alive) draw(); });

  return {
    ready, save, exportPDF,
    setInfo(info) {
      const set = () => { D.info = {...D.info, ...info}; if (stays(D, key)) { dirty = true; return save(); } return Promise.resolve(); };
      return loaded ? set() : ready.then(set);
    },
    async archive() {
      await ready; finish();
      if (noStore || !hasContent(D)) return null;
      const to = key + "@" + Date.now(), old = D;
      clearTimeout(tm); dirty = false; loaded = false; draw();
      try { await tx("readwrite", s => { s.put(old, to); s.delete(key); }); }
      catch (e) { loaded = true; dirty = true; draw(); say("前の回のノートを残せませんでした", true); throw e; }
      D = {v: 1, bg: old.bg, pages: [[]]}; titled(); onDisk = false; undo.length = redo.length = 0; loaded = true;
      if (alive) { build(); draw(); }
      return to;
    },
    destroy() {
      finish(); const done = save(); alive = false; clearTimeout(zt); clearTimeout(stT); io.disconnect(); ro.disconnect(); src.destroy();
      document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", save);
      document.removeEventListener("pointerdown", outside, true); root.removeEventListener("keydown", esc); root.replaceChildren();
      return done;
    },
  };
}
