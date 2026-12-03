// 勉強時間のタイマー（2026-12-02 本人「問題を解いたり、その復習をしている間にタイマーを動かしておいて、動かしていたら勉強時間がたまるタイマー」）。
// 全ページの右下に小さな札を出す（sitemap-nav.js が読みこむ）。押すと、開始・止める・今日と今週の合計・記録のページ（kiroku.html）への入口が出る。
// 記録はこの機種のブラウザだけ（送らない）：
//   hoshitobu-study:log  [[開始ms, 終了ms], ...]  終わった区間（引き継ぎでは和をとるので、2台で同じ区間が重なって数えられない）
//   hoshitobu-study:run  {s: 開始ms, seen: 最後に画面を見ていたms, auto: 過去問演習の時計で自動に始めたか, t: 何の勉強か}  動いている区間（引き継がない）
//   hoshitobu-study:cur  いま選んでいる「何の勉強か」  hoshitobu-study:books  自分で足した参考書の名前の配列
//   何の勉強か（log の3つめ）："kakomon"（過去問演習）／"pack:<出版社>:<科目>"（予想問題集。書影は出版社の了承ずみの img/books）／"own:<名前>"（自分で足した参考書）
//   本人「使っている参考書もこのタイマーで記録できるようにしたい」（2026-12-02）。みんなで登録できる参考書の一覧は、まだ（集計サーバーの作り直しと出版社の了承が要る）
// 過去問演習で時間を計り始める（html.kk-running）と自動で動き、終わると自動で止まる（自分で始めていたときは止めない）。
// 画面を閉じていた・スマホを伏せていた時間が30分を超えたら、次に開いたときに「その間も勉強していたか」を聞く（紙で解いている間も数えられるように）。
(function () {
  "use strict";
  if (window.HSStudy) return;
  var LOG = "hoshitobu-study:log", RUN = "hoshitobu-study:run", CUR = "hoshitobu-study:cur", OWN = "hoshitobu-study:books";
  var PUB = {sundai: "駿台", kawai: "河合塾", zkai: "Z会"};
  var SUBJ = {eng_r: "英語リーディング", eng_l: "英語リスニング", kokugo: "国語", math1a: "数学Ⅰ・A", math2bc: "数学Ⅱ・B・C", phys: "物理", phys_basic: "物理基礎",
    chem: "化学", chem_basic: "化学基礎", bio: "生物", bio_basic: "生物基礎", earth_basic: "地学基礎", info1: "情報Ⅰ", geo: "地理", jhist: "日本史", whist: "世界史", polieco: "政治・経済", ethics: "倫理"};
  var ASK_GAP = 30 * 60 * 1000, MAX_RUN = 16 * 3600 * 1000;
  var me = document.currentScript, base = me ? me.src.replace(/study-timer\.js(\?.*)?$/, "") : "";
  function rd(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function wr(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function log() { var l = rd(LOG, []); return Array.isArray(l) ? l.filter(function (x) { return Array.isArray(x) && x[1] > x[0]; }) : []; }
  function run() { var r = rd(RUN, null); return r && r.s ? r : null; }

  // 日ごとの秒数（日をまたぐ区間は分ける。日はこの機種の時刻で）
  function dayKey(t) { var d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function byDay(now) {
    var out = {}, list = log().slice(), r = run();
    if (r) list.push([r.s, now || Date.now()]);
    list.forEach(function (x) {
      var a = x[0], b = x[1];
      while (a < b) {
        var d = new Date(a); d.setHours(24, 0, 0, 0);
        var e = Math.min(b, d.getTime()), k = dayKey(a);
        out[k] = (out[k] || 0) + (e - a) / 1000; a = e;
      }
    });
    return out;
  }
  function weekStart(now) { var d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
  function sum(now) {
    now = now || Date.now();
    var m = byDay(now), today = m[dayKey(now)] || 0, week = 0, total = 0, ws = weekStart(now);
    Object.keys(m).forEach(function (k) { total += m[k]; var p = k.split("-"); if (new Date(+p[0], p[1] - 1, +p[2]).getTime() >= ws) week += m[k]; });
    // 続けて勉強した日（2026-12-02、国外の調べ：条件は軽く、切れても立て直せる形）：
    //   1分でもタイマーを動かした日・予定を「できた」にした日・過去問を記録した日は「勉強した日」。
    //   お休み券：週（月曜から）に1枚、勉強しなかった日を1日だけ自動で埋める。共通テストの前日・当日（1/15〜1/17）は休みでも切れない
    var did = {};
    Object.keys(m).forEach(function (k) { if (m[k] >= 60) did[k] = 1; });
    try { (JSON.parse(localStorage.getItem("hoshitobu-plan:items") || "[]") || []).forEach(function (x) { if (x && x.state === "done" && x.doneAt) did[dayKey(Date.parse(x.doneAt))] = 1; }); } catch (e) {}
    try { for (var i = 0; i < localStorage.length; i++) { var lk = localStorage.key(i); if (/^kakomon\..+\.history$/.test(lk)) (JSON.parse(localStorage.getItem(lk) || "[]") || []).forEach(function (r) { if (r && r.at) did[dayKey(Date.parse(r.at))] = 1; }); } } catch (e) {}
    var rest = function (k) { return /-01-1[567]$/.test(k); };
    var streak = 0, used = {}, d = new Date(now); d.setHours(12, 0, 0, 0);
    if (!did[dayKey(d.getTime())]) d.setDate(d.getDate() - 1);   // 今日まだなら、きのうまでの連続を数える
    for (var guard = 0; guard < 400; guard++) {
      var k = dayKey(d.getTime()), wk = dayKey(weekStart(d.getTime()));
      if (did[k]) streak++;
      else if (rest(k)) { /* 本番の前後は数えずに通す */ }
      else if (!used[wk] && streak > 0) used[wk] = k;   // その週のお休み券を使う
      else break;
      d.setDate(d.getDate() - 1);
    }
    var thisWeek = dayKey(weekStart(now));
    return {today: today, week: week, total: total, streak: streak, ticket: used[thisWeek] ? 0 : 1, days: m};
  }
  function hms(sec, withSec) {
    sec = Math.max(0, Math.floor(sec)); var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return withSec ? h + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0") : (h ? h + "時間" : "") + m + "分";
  }

  function cur() { var c = rd(CUR, ""); return typeof c === "string" ? c : ""; }
  function start(auto) { if (run()) return; var t = Date.now(), tag = auto ? "kakomon" : cur(); var r = {s: t, seen: t, auto: !!auto}; if (tag) r.t = tag; wr(RUN, r); draw(); }
  // 何の勉強かを変えたら、動いている区間をそこで区切って、新しいほうで数え直す
  function setTag(tag) { wr(CUR, tag || null); var r = run(); if (r && !r.auto && (r.t || "") !== (tag || "")) { stop(); start(false); } draw(); }
  function books() {
    var b = window.HOSHITOBU_BOOKS || {}, out = [];
    Object.keys(SUBJ).forEach(function (s) { if (b[s]) Object.keys(b[s]).forEach(function (p) { out.push({tag: "pack:" + p + ":" + s, subj: SUBJ[s], name: b[s][p].title, img: b[s][p].img}); }); });
    return out;
  }
  function own() { var o = rd(OWN, []); return Array.isArray(o) ? o.filter(function (x) { return typeof x === "string" && x; }) : []; }
  function label(tag) {
    if (!tag) return {name: "選ばない"};
    if (tag === "kakomon") return {name: "過去問演習"};
    if (tag.indexOf("own:") === 0) return {name: tag.slice(4)};
    var m = /^pack:([^:]+):(.+)$/.exec(tag), b = window.HOSHITOBU_BOOKS || {};
    if (m && b[m[2]] && b[m[2]][m[1]]) return {name: b[m[2]][m[1]].title, img: b[m[2]][m[1]].img};
    if (m) return {name: (PUB[m[1]] || m[1]) + "の予想問題集（" + (SUBJ[m[2]] || m[2]) + "）"};
    return {name: tag};
  }
  var booksP = null;
  function loadBooks() {
    if (window.HOSHITOBU_BOOKS) return Promise.resolve();
    return booksP || (booksP = new Promise(function (ok) { var s = document.createElement("script"); s.src = base + "books-data.js"; s.onload = s.onerror = function () { ok(); }; document.head.appendChild(s); }));
  }
  // 何の勉強かごとの秒数（from より後だけ）
  function byTag(from) {
    var out = {}, list = log().slice(), r = run(); if (r) list.push([r.s, Date.now(), r.t]);
    list.forEach(function (x) { var a = Math.max(x[0], from || 0); if (x[1] > a) out[x[2] || ""] = (out[x[2] || ""] || 0) + (x[1] - a) / 1000; });
    return out;
  }
  function stop(at) {
    var r = run(); if (!r) return;
    var e = Math.min(at || Date.now(), r.s + MAX_RUN);
    if (e - r.s >= 1000) { var l = log(); l.push(r.t ? [r.s, e, r.t] : [r.s, e]); wr(LOG, l); }
    wr(RUN, null); draw();
  }

  // 札と箱
  var css = '.hs-st{position:fixed;right:12px;bottom:calc(max(12px, env(safe-area-inset-bottom,0px)) + var(--hs-st-lift,0px));z-index:58;font-family:var(--sans,sans-serif)}' +
    '.hs-st-pill{display:flex;align-items:center;gap:7px;min-height:40px;padding:0 14px;border-radius:20px;border:1px solid var(--line-strong,#cfd3da);background:var(--surface,#fff);color:var(--ink,#15171c);font:700 14px/1 var(--sans,sans-serif);font-variant-numeric:tabular-nums;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.12)}' +
    '.hs-st-pill:hover{border-color:var(--ink,#15171c)}' +
    '.hs-st-dot{width:9px;height:9px;border-radius:50%;background:var(--faint,#888)}' +
    '.hs-st.is-on .hs-st-pill{background:var(--accent-fill,#2f3fd0);color:var(--on-accent,#fff);border-color:var(--accent-fill,#2f3fd0)}' +
    '.hs-st.is-on .hs-st-dot{background:#ffd76a;animation:hs-st-blink 1.6s ease-in-out infinite}' +
    '@keyframes hs-st-blink{50%{opacity:.35}}' +
    '.hs-st-box{position:absolute;right:0;bottom:52px;width:min(300px,calc(100vw - 24px));padding:18px;border-radius:10px;border:1px solid var(--line-strong,#cfd3da);background:var(--surface,#fff);color:var(--ink,#15171c);box-shadow:0 10px 30px rgba(0,0,0,.18)}' +
    '.hs-st-box[hidden]{display:none}' +
    '.hs-st-h{margin:0;font-size:13px;color:var(--sub,#454a55)}' +
    '.hs-st-big{margin:2px 0 12px;font-size:34px;font-weight:700;font-variant-numeric:tabular-nums;letter-spacing:.02em}' +
    '.hs-st-what{display:block;margin:0 0 12px}.hs-st-what>span:first-child{display:block;font-size:13px;color:var(--sub,#454a55);margin-bottom:4px}' +
    '.hs-st-sel{display:flex;gap:8px;align-items:center}.hs-st-sel select{flex:1;min-width:0;min-height:40px;font-size:14px;padding:6px 8px;border-radius:6px;border:1px solid var(--line-strong,#cfd3da);background:var(--field,#fff);color:var(--ink,#15171c)}' +
    '.hs-st-cover{width:30px;height:42px;object-fit:cover;border-radius:2px;box-shadow:0 1px 3px rgba(0,0,0,.25)}.hs-st-cover[hidden]{display:none}' +
    '.hs-st-go{width:100%;min-height:46px;border:0;border-radius:6px;background:var(--accent-fill,#2f3fd0);color:var(--on-accent,#fff);font:700 16px var(--sans,sans-serif);cursor:pointer}' +
    '.hs-st.is-on .hs-st-go{background:transparent;color:var(--ink,#15171c);border:1px solid var(--line-strong,#cfd3da)}' +
    '.hs-st-row{display:flex;justify-content:space-between;margin-top:12px;font-size:14px;color:var(--sub,#454a55);font-variant-numeric:tabular-nums}' +
    '.hs-st-row b{color:var(--ink,#15171c)}' +
    '.hs-st-note{margin:12px 0 0;font-size:12px;line-height:1.6;color:var(--faint,#686d78)}' +
    '.hs-st-note a{color:var(--accent,#2f3fd0)}' +
    '@media (prefers-reduced-motion:reduce){.hs-st.is-on .hs-st-dot{animation:none}}' +
    '@media print{.hs-st{display:none}}';
  var root, pill, box, big, go, sel, tick = 0;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
  function fillSel() {
    if (!sel) return;
    var r = run(), c = r ? (r.t || "") : cur(), groups = {};
    books().forEach(function (b) { (groups[b.subj] = groups[b.subj] || []).push(b); });
    var h = '<option value="">選ばない</option><option value="kakomon">過去問演習</option>';
    var o = own();
    if (o.length) h += '<optgroup label="自分の参考書">' + o.map(function (n) { return '<option value="own:' + esc(n) + '">' + esc(n) + "</option>"; }).join("") + "</optgroup>";
    Object.keys(groups).forEach(function (g) { h += '<optgroup label="予想問題集：' + esc(g) + '">' + groups[g].map(function (b) { return '<option value="' + b.tag + '">' + esc(b.name) + "</option>"; }).join("") + "</optgroup>"; });
    h += '<option value="+">＋ 参考書を足す…</option>';
    sel.innerHTML = h;
    if (c && !Array.prototype.some.call(sel.options, function (x) { return x.value === c; })) {
      var x = document.createElement("option"); x.value = c; x.textContent = label(c).name; sel.insertBefore(x, sel.options[1]);
    }
    sel.value = c;
    sel.disabled = !!(r && r.auto);
    var L = label(c), img = root.querySelector(".hs-st-cover");
    if (L.img) { img.src = base + L.img; img.hidden = false; } else img.hidden = true;
  }
  function mount() {
    if (root || !document.body) return;
    var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    root = document.createElement("div"); root.className = "hs-st";
    root.innerHTML = '<div class="hs-st-box" hidden role="dialog" aria-label="勉強時間のタイマー">' +
      '<p class="hs-st-h">今日の勉強時間</p><p class="hs-st-big">0:00:00</p>' +
      '<label class="hs-st-what"><span>何を勉強する？</span><span class="hs-st-sel"><img class="hs-st-cover" alt="" hidden><select></select></span></label>' +
      '<button type="button" class="hs-st-go">勉強を始める</button>' +
      '<div class="hs-st-row"><span>今週</span><b data-k="week"></b></div>' +
      '<div class="hs-st-row"><span>続けて勉強した日</span><b data-k="streak"></b></div>' +
      '<p class="hs-st-note">問題を解く・復習するあいだ動かしておくと、勉強時間がたまります。過去問演習で時間を計ると、自動で動きます。<a href="' + base + 'kiroku.html">記録を見る</a></p></div>' +
      '<button type="button" class="hs-st-pill" aria-expanded="false"><span class="hs-st-dot" aria-hidden="true"></span><span class="hs-st-t"><span class="hs-st-k"></span> <span class="hs-st-v"></span></span></button>';
    document.body.appendChild(root);
    pill = root.querySelector(".hs-st-pill"); box = root.querySelector(".hs-st-box"); big = root.querySelector(".hs-st-big"); go = root.querySelector(".hs-st-go");
    pill.addEventListener("click", function () { box.hidden = !box.hidden; pill.setAttribute("aria-expanded", String(!box.hidden)); if (!box.hidden) loadBooks().then(fillSel); draw(); });
    sel = root.querySelector(".hs-st-sel select");
    sel.addEventListener("change", function () {
      if (sel.value === "+") {
        var name = (window.prompt("参考書の名前（この機種だけに残ります）") || "").trim().slice(0, 60);
        if (name) { var o = own(); if (o.indexOf(name) < 0) { o.push(name); wr(OWN, o); } setTag("own:" + name); }
        fillSel(); return;
      }
      setTag(sel.value); fillSel();
    });
    go.addEventListener("click", function () {
      if (run()) { stop(); if (window.hsFx) window.hsFx.toast("おつかれさまです。今日は " + hms(sum().today) + " 勉強しました"); }
      else { start(false); if (window.hsFx) window.hsFx.toast("勉強時間を数えています"); }
    });
    document.addEventListener("click", function (e) { if (!box.hidden && !root.contains(e.target)) { box.hidden = true; pill.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !box.hidden) { box.hidden = true; pill.setAttribute("aria-expanded", "false"); pill.focus(); } });
    draw(); lift();
    setInterval(function () { draw(); if (++tick % 15 === 0) { seen(); lift(); } }, 1000);
  }
  function draw() {
    if (!root) return;
    var r = run(), s = sum();
    root.classList.toggle("is-on", !!r);
    root.querySelector(".hs-st-k").textContent = r ? "勉強中" : "今日";
    root.querySelector(".hs-st-v").textContent = hms(s.today, !!r);
    pill.setAttribute("aria-label", (r ? "勉強時間を数えています。" : "") + "今日の勉強時間 " + hms(s.today));
    if (!box.hidden) {
      big.textContent = hms(s.today, true);
      go.textContent = r ? "止める" : "勉強を始める";
      root.querySelector('[data-k="week"]').textContent = hms(s.week);
      root.querySelector('[data-k="streak"]').textContent = s.streak + "日" + (s.ticket ? "（お休み券 1枚）" : "");
    }
  }
  // 過去問演習・類題演習の下の帯（スマホ）と重ならないよう、帯の高さだけ上げる。
  // スマホの下の入口の帯（sitemap-nav.js）が出ているときは、そのすぐ上・右に（window.hsBnLift が帯の高さ＋すき間を返す）。
  // 過去問演習で時間を計っている最中（html.kk-running）は、時計の帯の中の置き場（.kk-dock-st）に札を入れる（2026-12-03 本人の決定）
  function lift() {
    if (!root) return;
    place();
    var h = 0;
    Array.prototype.forEach.call(document.querySelectorAll(".kk-dock, .rd-dock"), function (d) {
      var cs = getComputedStyle(d); if (cs.position === "fixed" && cs.display !== "none") h = Math.max(h, d.getBoundingClientRect().height + 8);
    });
    if (window.hsBnLift) h = Math.max(h, window.hsBnLift() || 0);
    root.style.setProperty("--hs-st-lift", h + "px");
  }
  function place() {
    var slot = document.querySelector(".kk-dock-st"), dock = slot && slot.closest(".kk-dock");
    var inDock = !!(dock && document.documentElement.classList.contains("kk-running") && getComputedStyle(dock).display !== "none");
    var to = inDock ? slot : document.body;
    if (root.parentNode !== to) to.appendChild(root);
    root.classList.toggle("in-dock", inDock);
  }
  // 画面を見ているあいだ、最後に見ていた時刻を残す（閉じていた時間を聞くため）
  function seen() { var r = run(); if (r && document.visibilityState === "visible") { r.seen = Date.now(); wr(RUN, r); } }
  function check() {
    var r = run(); if (!r) return;
    var now = Date.now();
    if (now - r.s > MAX_RUN) { stop(r.seen || r.s); return; }   // 16時間を超えたら、最後に見ていた時刻で止める
    if (now - (r.seen || r.s) > ASK_GAP) {
      var gap = Math.round((now - r.seen) / 60000);
      var keep = window.confirm("勉強時間のタイマーが動いたまま、" + (gap >= 60 ? Math.floor(gap / 60) + "時間" + (gap % 60) + "分" : gap + "分") + "たっています。\nその間も勉強していましたか？\n\n「OK」…その時間も数える\n「キャンセル」…画面を閉じたときに止めたことにする");
      if (keep) { r.seen = now; wr(RUN, r); } else stop(r.seen);
    } else seen();
    draw();
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") check(); else seen(); });
  window.addEventListener("pagehide", seen);
  window.addEventListener("storage", function (e) { if (e.key === LOG || e.key === RUN) draw(); });   // ほかのタブで始めた・止めた
  window.addEventListener("resize", lift);
  window.addEventListener("hs-bn", lift);   // 下の入口の帯が出た・隠れた

  // 過去問演習の時計と連動（html.kk-running が付いたら始め、外れたら、自動で始めた区間だけ止める）
  function watchKk() {
    var html = document.documentElement, was = html.classList.contains("kk-running");
    if (was) start(true);
    new MutationObserver(function () {
      var now = html.classList.contains("kk-running");
      if (now === was) return; was = now;
      if (now) { if (!run()) { start(true); if (window.hsFx) window.hsFx.toast("勉強時間も数えています"); } }
      else { var r = run(); if (r && r.auto) stop(); }
      setTimeout(lift, 50);
    }).observe(html, {attributes: true, attributeFilter: ["class"]});
  }

  window.HSStudy = {sum: sum, hms: hms, start: start, stop: stop, run: run, log: log, dayKey: dayKey, byTag: byTag, label: label, loadBooks: loadBooks, own: own, LOG: LOG, RUN: RUN, OWN: OWN, redraw: draw};
  function init() { mount(); check(); watchKk(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
