/* 問題用紙への書き込み（解く画面の左。2026-12-29 本人「問題用紙pdfに書き込めるようにした方がいい」）
 * - 「書き込む」を押すと、ペン・指・マウスで、問題の上に線が引ける。ペンでさわったときは、押さなくても書ける
 * - ペンで書いたことがある端末では、指は紙を動かす役にする（「指で書く」で変えられる）。2本指はいつも、拡大と移動
 * - 線は、ページの横幅を 1000 とした座標で持つ。拡大しても、見開きにしても、同じ所に出る
 * - 残すのはこの端末の中（IndexedDB、ノートと同じ箱）だけ。送らない。端末どうしの同期にも入れない
 *   キー kaki:試験id … {vk: 回の印, k: {ページ（白紙は "s番号"）: [線…]}, at}　／　kaki:試験id@前 … 1つ前の回（新しい回を始めると、ここへ移す）
 *   線 = {c: 色の番号, w: 太さ, p: [x, y, 筆圧, …]}
 */
const COLORS = ["#17191f", "#c8283c", "#1f56c4", "#ffe14d"], NAMES = ["黒のペン", "赤のペン", "青のペン", "マーカー"], PEN = 2.6, MARK = 24, MAXPX = 5e6;
const h = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ls = {get: k => { try { return localStorage.getItem("hoshitobu-kaki." + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem("hoshitobu-kaki." + k, v); } catch (e) {} }};
const open = () => new Promise((ok, ng) => { const q = indexedDB.open("hoshitobu-note", 1); q.onupgradeneeded = () => q.result.createObjectStore("note"); q.onsuccess = () => ok(q.result); q.onerror = () => ng(q.error); });
const tx = (mode, f) => open().then(db => new Promise((ok, ng) => { let out; const t = db.transaction("note", mode); t.oncomplete = () => { db.close(); ok(out); }; t.onerror = t.onabort = () => { db.close(); ng(t.error); }; f(t.objectStore("note"), v => { out = v; }); }));
const get = key => tx("readonly", (s, done) => { const q = s.get(key); q.onsuccess = () => done(q.result); });
const has = D => !!D && Object.values(D.k || {}).some(L => L.length);

function line(g, l, from) {             // from 番目の点から描き足す
  const p = l.p, n = p.length / 3, m = l.c === 3; g.strokeStyle = g.fillStyle = COLORS[l.c] || COLORS[0]; g.lineCap = g.lineJoin = "round";
  if (n === 1) { g.beginPath(); g.arc(p[0], p[1], l.w * (m ? .5 : .6), 0, 7); g.fill(); return; }
  for (let i = Math.max(1, from); i < n; i++) {
    const a = (i - 1) * 3, b = i * 3, z = Math.max(0, i - 2) * 3;
    g.lineWidth = m ? l.w : l.w * (.55 + .9 * p[b + 2] / 100); g.beginPath();
    g.moveTo((p[z] + p[a]) / 2, (p[z + 1] + p[a + 1]) / 2); g.quadraticCurveTo(p[a], p[a + 1], (p[a] + p[b]) / 2, (p[a + 1] + p[b + 1]) / 2);
    if (i === n - 1) g.lineTo(p[b], p[b + 1]);
    g.stroke();
  }
}

/* o = {id, vk(): いまの回の印, say(文, 注意か), onMode(): 入・切が変わったとき} */
export function mountKaki(o) {
  const touchy = navigator.maxTouchPoints > 0; let D = {vk: "", k: {}}, prev = null, old = false, loaded = false, alive = true, on = false, hand = false, tool = Math.min(3, +ls.get("tool") || 0), erase = false, pen = ls.get("pen") === "1", finger = ls.get("finger") === null ? !pen : ls.get("finger") === "1", dirty = false, tm = 0, pane = null, cur = null;
  const undo = [], redo = [], KEY = "kaki:" + o.id, touches = new Set();
  const B = (t, label, f, cls) => h("button", {type: "button", textContent: t, title: label, ariaLabel: label, onclick: f, className: cls || ""});
  const pens = COLORS.map((c, i) => { const b = B("", NAMES[i], () => { tool = i; erase = hand = false; ls.set("tool", i); draw(); }, "kkn-pen" + (i === 3 ? " is-mark" : "")); b.style.setProperty("--c", c); return b; });
  const hb = B("動かす", "問題をつかんで動かす（スペースキーを押しながらでも動かせます）", () => { hand = !hand; if (hand) { erase = false; drop(); } draw(); });
  const er = B("消しゴム", "消しゴム（さわった線を消す）", () => { erase = !erase; hand = false; draw(); }), ub = B("戻す", "1つ戻す", () => step(undo, redo)), rb = B("やり直す", "戻した線をもう一度出す", () => step(redo, undo));
  const fb = B("指で書く", "指で書くか、指で紙を動かすか", () => { finger = !finger; ls.set("finger", finger ? "1" : "0"); draw(); o.say(finger ? "指で書けます。紙を動かすときは、2本指です" : "指は、紙を動かします"); });
  const pb = B("前の回を見る", "前の回の書き込みを見る", () => { old = !old; paintAll(); draw(); });
  const st = h("span", {className: "kkn-st"}); st.setAttribute("role", "status");
  const bar = h("div", {className: "kkv-kaki"}, hb, ...pens, er, ub, rb, fb, pb, st); bar.hidden = true; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "問題への書き込み");
  const lines = n => ((old ? prev : D).k || {})[n] || [];

  function draw() {
    bar.hidden = !on; pens.forEach((b, i) => { b.setAttribute("aria-pressed", String(!erase && !hand && tool === i)); b.disabled = old; }); er.setAttribute("aria-pressed", String(erase)); hb.setAttribute("aria-pressed", String(hand)); er.disabled = old;
    ub.disabled = old || !undo.length; rb.disabled = old || !redo.length; fb.hidden = !touchy; fb.setAttribute("aria-pressed", String(finger)); pb.hidden = !has(prev); pb.setAttribute("aria-pressed", String(old)); pb.textContent = old ? "いまの回にもどる" : "前の回を見る";
    if (pane) { pane.scroll.classList.toggle("is-kaki", on && !old); if (pane.look) pane.look(); }
  }
  // ---- 1ページぶんの、すき通った紙
  function paint(p) {
    const L = lines(p.n); if (!p.canvas || (!L.length && !(cur && cur.p === p))) { if (p.ink) { p.ink.width = 0; p.ink.remove(); p.ink = p.ig = null; } return; }
    const k = Math.min(1, Math.sqrt(MAXPX / (p.canvas.width * p.canvas.height))), w = Math.round(p.canvas.width * k), hh = Math.round(p.canvas.height * k);
    if (!p.ink) { p.ink = h("canvas", {className: "kkv-ink"}); p.ink.setAttribute("aria-hidden", "true"); }
    p.ink.width = w; p.ink.height = hh; if (p.ink.parentNode !== p.el) p.el.append(p.ink);
    p.ig = p.ink.getContext("2d"); p.ig.setTransform(w / 1000, 0, 0, w / 1000, 0, 0); L.forEach(l => line(p.ig, l, 0));
  }
  const paintAll = () => pane && pane.pages.forEach(paint), sheet = n => pane && pane.pages.find(p => p.n === n);
  // ---- 残す
  function touch() { dirty = true; clearTimeout(tm); tm = setTimeout(save, 700); }
  function save() { clearTimeout(tm); if (!dirty) return Promise.resolve(); dirty = false; D.at = Date.now(); const v = JSON.parse(JSON.stringify(D)); return tx("readwrite", s => { if (has(v)) s.put(v, KEY); else s.delete(KEY); }).then(() => { st.textContent = ""; }, () => { dirty = true; st.textContent = "この端末に残せませんでした"; }); }
  async function load() {               // 回の印がちがうときは、前の回のものとして分けておく
    const vk = o.vk(); let a = null, b = null; try { a = await get(KEY); b = await get(KEY + "@前"); } catch (e) { st.textContent = "この端末には残せません"; }
    if (!alive) return; prev = b || null;
    if (a && a.vk === vk) D = a; else { D = {vk, k: {}}; if (has(a)) { prev = a; tx("readwrite", s => { s.put(a, KEY + "@前"); s.delete(KEY); }).catch(() => {}); } }
    loaded = true; if (pane && pane.arrange) pane.arrange(); paintAll(); draw();
  }
  async function round() { await save(); undo.length = redo.length = 0; old = false; loaded = false; await load(); }
  // ---- 書く・消す
  const pt = (p, e) => { const r = p.el.getBoundingClientRect(), k = 1000 / r.width; return [Math.round((e.clientX - r.left) * k * 10) / 10, Math.round((e.clientY - r.top) * k * 10) / 10]; };
  const press = e => e.pointerType === "pen" ? Math.round(Math.min(1, Math.max(.05, e.pressure || .5)) * 100) : 50;
  function cut(p, x, y) {
    const L = D.k[p.n] || [], R = Math.max(8, 12 * 1000 / p.el.offsetWidth), gone = [];
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i].p; let hit = false;
      for (let j = 0; j < q.length && !hit; j += 3) {
        const a = Math.max(0, j - 3), dx = q[j] - q[a], dy = q[j + 1] - q[a + 1], d = dx * dx + dy * dy, t = d ? Math.max(0, Math.min(1, ((x - q[a]) * dx + (y - q[a + 1]) * dy) / d)) : 0;
        hit = Math.hypot(q[a] + t * dx - x, q[a + 1] + t * dy - y) < R + L[i].w / 2;
      }
      if (hit) gone.push([i, L.splice(i, 1)[0]]);
    }
    if (gone.length) { undo.push({t: "del", n: p.n, gone}); redo.length = 0; paint(p); touch(); draw(); }
  }
  function step(from, to) {
    const x = from.pop(); if (!x) return; const L = D.k[x.n] = D.k[x.n] || [], back = from === undo;
    if (x.t === "add") { if (back) { const i = L.indexOf(x.l); if (i >= 0) L.splice(i, 1); } else L.push(x.l); }
    else if (back) x.gone.slice().reverse().forEach(([i, l]) => L.splice(i, 0, l)); else x.gone.forEach(([, l]) => { const i = L.indexOf(l); if (i >= 0) L.splice(i, 1); });
    to.push(x); const p = sheet(x.n); if (p) paint(p); touch(); draw();
  }
  function drop() { if (cur && cur.l) { const L = D.k[cur.p.n], i = L.indexOf(cur.l), p = cur.p; if (i >= 0) L.splice(i, 1); cur = null; paint(p); } cur = null; }   // 書きかけの線を捨てる
  const down = e => {
    if (e.pointerType === "touch") { if (e.isPrimary) touches.clear(); touches.add(e.pointerId); if (cur && !cur.touch) return; if (touches.size > 1) { drop(); return; } }
    const ispen = e.pointerType === "pen"; if (!loaded || old || (on && hand) || pane.scroll.classList.contains("is-grab") && on || (!on && !ispen) || (e.pointerType === "mouse" && e.button) || (e.pointerType === "touch" && !finger)) return;
    const el = e.target.closest(".kkv-page"), p = el && pane.pages.find(x => x.el === el); if (!p || !p.canvas) return;
    if (cur) { if (!ispen) return; drop(); }
    if (ispen && !pen) { pen = true; ls.set("pen", "1"); if (ls.get("finger") === null) { finger = false; o.say("指は紙を動かします。指でも書くときは「指で書く」を押します"); } }
    if (!on) mode(true);
    e.preventDefault(); try { pane.scroll.setPointerCapture(e.pointerId); } catch (x) {}
    const [x, y] = pt(p, e); cur = {p, id: e.pointerId, touch: e.pointerType === "touch", l: null, at: [x, y]};
    if (erase || (ispen && (e.buttons & 32) > 0)) { cut(p, x, y); return; }
    cur.l = {c: tool, w: tool === 3 ? MARK : PEN, p: [x, y, press(e)]}; (D.k[p.n] = D.k[p.n] || []).push(cur.l); if (p.ig) line(p.ig, cur.l, 0); else paint(p);
  };
  const move = e => {
    if (!cur || cur.id !== e.pointerId) return; const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [], q = cur.l && cur.l.p, from = q ? q.length / 3 : 0, min = 1.4 * 1000 / cur.p.el.offsetWidth;
    for (const v of evs.length ? evs : [e]) { const [x, y] = pt(cur.p, v); if (!q) { const [a, b] = cur.at, m = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 10)); for (let i = 1; i <= m; i++) cut(cur.p, a + (x - a) * i / m, b + (y - b) * i / m); cur.at = [x, y]; continue; }   // 速く動かしても、間の線を消す
      const n = q.length; if (Math.hypot(x - q[n - 3], y - q[n - 2]) >= min) q.push(x, y, press(v)); }
    if (q && q.length / 3 > from && cur.p.ig) line(cur.p.ig, cur.l, from);
  };
  const up = e => {
    touches.delete(e.pointerId); if (!cur || cur.id !== e.pointerId) return;
    if (cur.l) { undo.push({t: "add", n: cur.p.n, l: cur.l}); if (undo.length > 200) undo.shift(); redo.length = 0; touch(); draw(); } cur = null;
  };
  const hold = e => { if (on && hand) return; if (cur || (e.changedTouches[0] && e.changedTouches[0].touchType === "stylus")) e.preventDefault(); };   // 書いている間は、紙を動かさない（iPad のペンも）
  function mode(v) { on = v; if (!on) { drop(); old = hand = false; paintAll(); save(); } draw(); o.onMode(on); }
  const key = e => { if (!on || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; e.preventDefault(); if (e.shiftKey) { if (!rb.disabled) rb.click(); } else if (!ub.disabled) ub.click(); };
  const hide = () => { if (document.visibilityState === "hidden") save(); };
  document.addEventListener("keydown", key); document.addEventListener("visibilitychange", hide); window.addEventListener("pagehide", save);
  load();
  return {bar, get on() { return on; }, get hand() { return hand || old; }, get D() { return D; }, has: n => lines(n).length > 0, mode, paint, round,
    attach(x) { pane = x; const s = x.scroll; s.addEventListener("pointerdown", down); s.addEventListener("pointermove", move); s.addEventListener("pointerup", up); s.addEventListener("pointercancel", up); ["touchstart", "touchmove"].forEach(n => s.addEventListener(n, hold, {passive: false})); draw(); },
    destroy() { alive = false; save(); document.removeEventListener("keydown", key); document.removeEventListener("visibilitychange", hide); window.removeEventListener("pagehide", save); }};
}
