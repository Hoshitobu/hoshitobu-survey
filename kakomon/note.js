/* 手書きのノート（解く画面の右上に置く。2026-12-28 本人「タブレット限定でノートもつければいい」「パソコンにも置く。気づかれないのが困るから」）
 * - ペン・指・マウスで書ける。ペンで書いたことがある端末では、指は紙を動かす役にする（手のひらで線が入らないように）
 * - 書いた線は、この端末の中（IndexedDB）だけに残す。送らない。端末どうしの同期にも入れない（大きくなるため）
 * - 形：{v:1, bg:"line|grid|none", pages:[[線…]…]}、線 = {c:色の番号, w:太さ, p:[x,y,筆圧, …]}（紙の横幅を1000とした整数）
 */
const W = 1000, H = 1320, COLORS = ["#17191f", "#c8283c", "#1f56c4"], NAMES = ["黒", "赤", "青"], WIDTHS = [2.4, 4.2, 14];
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ls = {get: k => { try { return localStorage.getItem("hoshitobu-note." + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem("hoshitobu-note." + k, v); } catch (e) {} }};
const open = () => new Promise((ok, ng) => { const q = indexedDB.open("hoshitobu-note", 1); q.onupgradeneeded = () => q.result.createObjectStore("note"); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
const box = (mode, f) => open().then(db => new Promise((ok, ng) => { const t = db.transaction("note", mode), q = f(t.objectStore("note")); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); ng(t.error); }; }));

export function mountNote(root, key) {
  let D = {v: 1, bg: ls.get("bg") || "line", pages: [[]]}, tool = 0, wide = 0, erase = false, alive = true, dirty = false, tm = 0;
  let pen = ls.get("pen") === "1", finger = ls.get("finger") === "1";
  const undo = [], redo = [], sheets = [];
  const st = h("span", {className: "kkn-st"}); st.setAttribute("role", "status");
  const B = (t, label, f, cls) => { const b = h("button", {type: "button", className: cls || "", textContent: t, title: label, onclick: f}); b.setAttribute("aria-label", label); return b; };
  const pens = COLORS.map((c, i) => { const b = B("", NAMES[i] + "のペン", () => { tool = i; erase = false; draw(); }, "kkn-pen"); b.style.setProperty("--c", c); return b; });
  const size = B("細", "線の太さを変える", () => { wide = (wide + 1) % 2; erase = false; draw(); });
  const er = B("消しゴム", "消しゴム（さわった線を消す）", () => { erase = !erase; draw(); });
  const ub = B("戻す", "1つ戻す", () => step(undo, redo)), rb = B("やり直す", "戻した線をもう一度出す", () => step(redo, undo));
  const fb = B("", "指の使い方を変える", () => { finger = !finger; ls.set("finger", finger ? "1" : "0"); draw(); });
  const bg = B("", "紙の種類を変える", () => { D.bg = {line: "grid", grid: "none", none: "line"}[D.bg] || "line"; ls.set("bg", D.bg); touch(); draw(); sheets.forEach(s => paint(s)); });
  const all = B("全部消す", "ノートを全部消す", () => { if (!D.pages.some(p => p.length) || !confirm("この過去問のノートを全部消します。よろしいですか？")) return; D.pages = [[]]; undo.length = redo.length = 0; touch(); build(); draw(); });
  const bar = h("div", {className: "kkn-bar"}, ...pens, size, er, ub, rb, bg, fb, all, st);
  const wrap = h("div", {className: "kkn-wrap"});
  root.replaceChildren(bar, wrap);

  function draw() {
    pens.forEach((b, i) => b.setAttribute("aria-pressed", String(!erase && tool === i)));
    er.setAttribute("aria-pressed", String(erase));
    size.textContent = wide ? "太い線" : "細い線";
    bg.textContent = {line: "罫線", grid: "方眼", none: "無地"}[D.bg];
    fb.hidden = !pen; fb.textContent = finger ? "指：書く" : "指：動かす";
    ub.disabled = !undo.length; rb.disabled = !redo.length;
  }
  // ---- 保存
  const say = t => { st.textContent = t; };
  function touch() { dirty = true; say(""); clearTimeout(tm); tm = setTimeout(save, 700); }
  function save() {
    clearTimeout(tm); if (!dirty) return Promise.resolve(); dirty = false;
    return box("readwrite", s => D.pages.some(p => p.length) ? s.put(D, key) : s.delete(key)).then(() => say("この端末に残しました"), () => { dirty = true; say("残せませんでした（端末の空きを確かめてください）"); });
  }
  const hide = () => { if (document.visibilityState === "hidden") save(); };
  document.addEventListener("visibilitychange", hide); window.addEventListener("pagehide", save);

  // ---- 紙
  function paint(s) {
    const w = s.el.clientWidth; if (!w || !s.on) return;
    const r = Math.min(2.5, window.devicePixelRatio || 1), px = Math.round(w * r), py = Math.round(px * H / W);
    if (s.cv.width !== px || s.cv.height !== py) { s.cv.width = px; s.cv.height = py; }
    const g = s.g = s.cv.getContext("2d"), k = s.k = px / W;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#fff"; g.fillRect(0, 0, px, py); g.setTransform(k, 0, 0, k, 0, 0);
    g.strokeStyle = "#d5dbe6"; g.lineWidth = 1; g.beginPath();
    if (D.bg !== "none") for (let y = 60; y < H; y += D.bg === "grid" ? 40 : 60) { g.moveTo(0, y); g.lineTo(W, y); }
    if (D.bg === "grid") for (let x = 40; x < W; x += 40) { g.moveTo(x, 0); g.lineTo(x, H); }
    g.stroke();
    for (const l of D.pages[s.i]) line(g, l, 0);
  }
  function line(g, l, from) {        // from 番目の点から描き足す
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
  const io = new IntersectionObserver(es => es.forEach(e => {      // 見えている紙だけ描く（iPad は、大きな絵をたくさん持てない）
    const s = sheets.find(x => x.el === e.target); if (!s) return;
    s.on = e.isIntersecting; if (s.on) paint(s); else { s.cv.width = s.cv.height = 1; }
  }), {root: wrap, rootMargin: "300px 0px"});
  function addSheet(i) {
    const cv = h("canvas", {className: "kkn-cv"}), el = h("div", {className: "kkn-page"}, cv, h("span", {className: "kkn-no", textContent: i + 1 + "枚目"}));
    cv.setAttribute("aria-label", `ノート ${i + 1}枚目`);
    const s = {i, el, cv, on: false}; sheets.push(s); wrap.insertBefore(el, more); io.observe(el);
  }
  const more = B("＋ 紙を足す", "紙を1枚足す", () => { D.pages.push([]); addSheet(D.pages.length - 1); touch(); sheets.at(-1).el.scrollIntoView({block: "start", behavior: "smooth"}); }, "kkn-more");
  function build() { sheets.forEach(s => io.unobserve(s.el)); sheets.length = 0; wrap.replaceChildren(more); D.pages.forEach((_, i) => addSheet(i)); }
  const ro = new ResizeObserver(() => sheets.forEach(paint)); ro.observe(wrap);

  // ---- 書く・消す・動かす
  const fingers = new Map(); let cur = null, pan = null;
  const at = (s, e) => { const r = s.cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)]; };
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
  const mid = () => { const v = [...fingers.values()]; return v.reduce((a, p) => a + p, 0) / v.length; };
  wrap.addEventListener("pointerdown", e => {
    const s = sheets.find(x => x.cv === e.target);
    if (e.pointerType === "touch") {
      fingers.set(e.pointerId, e.clientY);
      if ((pen && !finger) || fingers.size > 1 || !s) {
        if (cur && cur.touch) { if (cur.l) { D.pages[cur.s.i].pop(); paint(cur.s); } cur = null; }
        if (s || pan) { pan = {y: mid(), top: wrap.scrollTop}; try { e.target.setPointerCapture(e.pointerId); } catch (x) {} }
        return;
      }
    }
    if (!s || cur || (e.pointerType === "mouse" && e.button)) return;
    if (e.pointerType === "pen" && !pen) { pen = true; ls.set("pen", "1"); draw(); }
    e.preventDefault(); try { s.cv.setPointerCapture(e.pointerId); } catch (x) {}
    const [x, y] = at(s, e), er2 = erase || (e.pointerType === "pen" && (e.buttons & 32) > 0);
    cur = {s, id: e.pointerId, touch: e.pointerType === "touch", l: null};
    if (er2) { cut(s, x, y); return; }
    cur.l = {c: tool, w: WIDTHS[wide], p: [x, y, press(e)]}; D.pages[s.i].push(cur.l); line(s.g, cur.l, 0);
  });
  wrap.addEventListener("pointermove", e => {
    if (fingers.has(e.pointerId)) { fingers.set(e.pointerId, e.clientY); if (pan) { wrap.scrollTop = pan.top + pan.y - mid(); return; } }
    if (!cur || cur.id !== e.pointerId) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [], p = cur.l && cur.l.p, from = p ? p.length / 3 : 0;
    for (const v of evs.length ? evs : [e]) {
      const [x, y] = at(cur.s, v);
      if (!p) { cut(cur.s, x, y); continue; }
      const n = p.length; if (Math.hypot(x - p[n - 3], y - p[n - 2]) >= 2) p.push(x, y, press(v));
    }
    if (p && p.length / 3 > from) line(cur.s.g, cur.l, from);
  });
  const up = e => {
    fingers.delete(e.pointerId); if (!fingers.size) pan = null; else if (pan) pan = {y: mid(), top: wrap.scrollTop};
    if (!cur || cur.id !== e.pointerId) return;
    if (cur.l) { undo.push({t: "add", i: cur.s.i, l: cur.l}); if (undo.length > 200) undo.shift(); redo.length = 0; touch(); draw(); }
    cur = null;
  };
  wrap.addEventListener("pointerup", up); wrap.addEventListener("pointercancel", up);
  // iPad：書いている間に、画面の拡大・文字の選択が始まらないように
  ["touchstart", "touchmove"].forEach(n => wrap.addEventListener(n, e => { if (e.target.classList.contains("kkn-cv")) e.preventDefault(); }, {passive: false}));

  build(); draw();
  box("readonly", s => s.get(key)).then(d => { if (alive && d && Array.isArray(d.pages) && d.pages.length && !dirty) { D = d; build(); draw(); } }).catch(() => say("ノートを読みこめませんでした"));
  return {save, destroy() { save(); alive = false; io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", save); root.replaceChildren(); }};
}
