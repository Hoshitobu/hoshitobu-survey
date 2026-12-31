/* 週の表（yotei.html の「週」）。2026-12-03
 * 本人「毎日過去問やっても、二次試験とかがきつくなったりするし、生活時間の問題もある。どうせなら、塾の時間や、学校の時間、通学時間も含めて、Google calendar みたいにやるべき」
 * 本人が自分のカレンダーの週の画面を見せて「こんな感じにしたらしっかりと見やすくなるよね」
 *   → 縦に時刻（6:00〜24:00）・横に7日（月曜はじまり）。予定は時間の長さの色の帯。時刻のない予定は上の「終日」の段。
 *     PC は左に小さな月の表・色の一覧（チェックで表示・非表示）・手がかり。スマホ（760px 以下）は3日分を左右にずらす。
 * 本人「冬休みの講習とかをまとめて入れられるようにしてもいいかもね」→ 期間の予定（hoshitobu-plan:periods）。
 * 予定は受験生が自分で組む（自動で埋めない）。ここは見せる・入れる・動かすだけ。データの読み書きは plan-store.js（window.HSPlan）。
 * Google カレンダーとはログインなしで行き来する（本人「1段目がいい」）：予定ごとのリンクと、.ics ファイルの書き出し・読みこみ。
 *
 * 予定を入れる・直す画面は yotei.html の1つだけ（2026-12-03 本人「同じ機能なのに別れてるから」）。帯・空いている時間・「＋毎週の予定」などは api.openFlow を呼ぶ。
 * 使い方：yotei.html が window.YTWeek(api) を呼ぶ。api = {P, esc, toast, openFlow, closeFlow, drawAll, itemHtml, hintsCompact, view}
 *   戻り値 {draw, goto(日)}。 */
(function () {
  "use strict";
  window.YTWeek = function (api) {
    const {P, esc, toast} = api;
    const $ = id => document.getElementById(id);
    const DAY0 = 6 * 60, DAY1 = 24 * 60, H = 44;      // 表の始まり・終わり（分）と、1時間の高さ（px。yotei.html の --H と同じ）
    const WEEK = [1, 2, 3, 4, 5, 6, 0];                 // 月曜はじまり
    const KINDS = ["school", "juku", "commute", "club", "other"];
    const CAT = {}; P.CATS.forEach(([k, n]) => { CAT[k] = n; });
    const mq = window.matchMedia("(max-width: 760px)");
    const S = {anchor: P.today(), mini: null, occ: {}, imp: null, today: P.today()};

    // ================= 小さな道具 =================
    const pad = n => (n < 10 ? "0" : "") + n;
    const shortMd = d => { const D = P.parse(d); return (D.getMonth() + 1) + "/" + D.getDate(); };
    const tText = n => n >= DAY1 ? "24:00" : Math.floor(n / 60) + ":" + pad(n % 60);
    const timeText = (s, e) => P.hm(s) ? tText(P.mins(s)) + "〜" + tText(P.endMins(s, e)) : "終日";
    function dur(m) { if (!m) return "0時間"; const h = Math.floor(m / 60), r = m % 60; return (h ? h + "時間" : "") + (r ? r + "分" : ""); }
    // 曜日の並び（3日以上続くところは「月〜金」）
    function daysLabel(ds) {
      const idx = WEEK.map((w, i) => ds.indexOf(w) >= 0 ? i : -1).filter(i => i >= 0);
      if (idx.length === 7) return "毎日";
      const parts = [];
      for (let i = 0; i < idx.length;) {
        let j = i; while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
        if (j - i >= 2) parts.push(P.WD[WEEK[idx[i]]] + "〜" + P.WD[WEEK[idx[j]]]);
        else for (let k = i; k <= j; k++) parts.push(P.WD[WEEK[idx[k]]]);
        i = j + 1;
      }
      return parts.join("・");
    }
    function repDesc(x, which) {
      const dl = daysLabel(x.days), tm = timeText(x.start, x.end);
      if (which === "fixed") return (dl === "毎日" ? "毎日" : "毎週 " + dl) + " " + tm;
      if (x.from === x.to) return P.md(x.from) + " " + tm;
      return shortMd(x.from) + "〜" + shortMd(x.to) + "・" + dl + " " + tm;
    }
    function days() {
      if (mq.matches) return [0, 1, 2].map(i => P.addDays(S.anchor, i));
      const m = P.mondayOf(S.anchor);
      return [0, 1, 2, 3, 4, 5, 6].map(i => P.addDays(m, i));
    }
    function rangeTitle(a, b) {
      const A = P.parse(a), B = P.parse(b);
      return `${A.getFullYear()}年${A.getMonth() + 1}月${A.getDate()}日〜` + (B.getFullYear() !== A.getFullYear() ? B.getFullYear() + "年" : "") +
        (B.getMonth() !== A.getMonth() ? (B.getMonth() + 1) + "月" : "") + B.getDate() + "日";
    }

    // ================= 週の表 =================
    // 重なる帯は横に並べる（重なりの組ごとに列の数をそろえる）
    function lay(list) {
      const ev = list.map(o => {
        let s = P.mins(o.start), e = P.endMins(o.start, o.end);
        if (e <= DAY0) { s = DAY0; e = DAY0 + 30; }          // 6:00 より前の予定は、いちばん上に小さく
        s = Math.max(s, DAY0); e = Math.min(e, DAY1);
        return {o, s, e, ve: Math.max(e, s + 30)};
      }).sort((a, b) => a.s - b.s || b.e - a.e);
      let group = [], lanes = [], gEnd = -1;
      const flush = () => { group.forEach(x => { x.n = lanes.length; }); group = []; lanes = []; };
      ev.forEach(x => {
        if (x.s >= gEnd) { flush(); gEnd = -1; }
        let li = lanes.findIndex(end => end <= x.s);
        if (li < 0) { li = lanes.length; lanes.push(0); }
        lanes[li] = x.ve; x.lane = li; group.push(x); gEnd = Math.max(gEnd, x.ve);
      });
      flush();
      return ev;
    }
    // 解き直しの解き始め（2026-12-21 利用者の要望）。狭い表なので title だけに出す
    function hintOf(o) { const r = o.item && P.restartHint ? P.restartHint(o.item) : ""; return r ? "\n" + r : ""; }
    function evHtml(x) {
      const o = x.o, top = (x.s - DAY0) / 60 * H, h = Math.max((x.e - x.s) / 60 * H - 2, 20);
      const cls = ["wk-ev", "c-" + o.cat, h < 34 ? "is-short" : "", h >= 70 ? "is-tall" : "", o.state === "done" ? "is-done" : "", o.state === "skip" ? "is-skip" : ""].filter(Boolean).join(" ");
      const tm = tText(x.s === DAY0 && P.mins(o.start) < DAY0 ? P.mins(o.start) : x.s) + "〜" + tText(P.endMins(o.start, o.end));
      const st = o.state === "done" ? "（できた）" : o.state === "skip" ? "（見送った）" : "";
      return `<button type="button" class="${cls}" data-k="${esc(o.key)}" style="top:${top.toFixed(1)}px;height:${h.toFixed(1)}px;left:calc(${(x.lane / x.n * 100).toFixed(3)}% + 2px);width:calc(${(100 / x.n).toFixed(3)}% - 4px)"` +
        ` title="${esc(o.title + " " + tm + st + hintOf(o))}" aria-label="${esc(`${o.title}、${P.md(o.date)} ${tm}、${CAT[o.cat]}${st}`)}">` +
        `<b>${o.state === "done" ? "✓ " : ""}${esc(o.title)}</b><span>${tm}</span></button>`;
    }
    function chipHtml(o) {
      const st = o.state === "done" ? "（できた）" : o.state === "skip" ? "（見送った）" : "";
      return `<button type="button" class="wk-chip c-${o.cat}${o.state === "done" ? " is-done" : ""}${o.state === "skip" ? " is-skip" : ""}" data-k="${esc(o.key)}"` +
        ` title="${esc(o.title + st + hintOf(o))}" aria-label="${esc(`${o.title}、${P.md(o.date)} 終日、${CAT[o.cat]}${st}`)}"><b>${o.state === "done" ? "✓ " : ""}${esc(o.title)}</b></button>`;
    }
    function nowMin() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
    function gridHtml(ds) {
      const t = P.today(), ex = P.examDate(), hide = new Set(P.ui().hide || []);
      const occ = P.occurrences(ds[0], ds[ds.length - 1]).filter(o => !hide.has(o.cat));
      S.occ = {}; occ.forEach(o => { S.occ[o.key] = o; });
      const cols = `style="--n:${ds.length}"`;
      let h = `<div class="wk-row wk-head" ${cols}><span></span>` + ds.map(d => {
        const D = P.parse(d);
        return `<div class="wk-dh${d === t ? " is-today" : ""}${d === ex ? " is-exam" : ""}"><span>${P.WD[D.getDay()]}${d === ex ? "・本番" : d === t ? "・今日" : ""}</span><br><b>${D.getDate()}</b></div>`;
      }).join("") + `</div>`;
      h += `<div class="wk-row wk-allday" ${cols}><span class="wk-gl">終日</span>` + ds.map(d =>
        `<div class="wk-ad" data-d="${d}">${occ.filter(o => o.date === d && !o.start).map(chipHtml).join("")}</div>`).join("") + `</div>`;
      let times = "";
      for (let hr = 6; hr < 24; hr++) times += `<span style="top:${(hr - 6) * H}px">${hr}:00</span>`;
      h += `<div class="wk-row wk-body" ${cols}><div class="wk-times" aria-hidden="true">${times}</div>` + ds.map(d => {
        const evs = lay(occ.filter(o => o.date === d && o.start)).map(evHtml).join("");
        const n = nowMin(), now = d === t && n >= DAY0 ? `<div class="wk-now" style="top:${((n - DAY0) / 60 * H).toFixed(1)}px" aria-hidden="true"></div>` : "";
        return `<div class="wk-col${d === t ? " is-today" : ""}" data-d="${d}" aria-label="${esc(P.md(d))}">${evs}${now}</div>`;
      }).join("") + `</div>`;
      return h;
    }
    function sumHtml(ds) {
      const mon = P.mondayOf(ds[0]), r = P.weekMinutes(mon), t = P.today();
      const label = t >= mon && t <= P.addDays(mon, 6) ? "今週" : `${shortMd(mon)}からの週`;
      // 数字だけ（足りない・多すぎるは出さない）。共テと二次のつり合いは自分で見て決める
      return `${label}：共テ <b>${dur(r.kakomon)}</b>・二次 <b>${dur(r.nijii)}</b>・復習 <b>${dur(r.review)}</b><span class="hs-sr" style="position:absolute;left:-9999px">（時刻を入れた予定から数えています）</span>`;
    }

    // ---- 左：小さな月の表と色の一覧
    function miniHtml(ds) {
      const m = S.mini || S.anchor.slice(0, 7), [y, mo] = m.split("-").map(Number), t = P.today();
      const first = P.ymd(new Date(y, mo - 1, 1)), start = P.addDays(first, -((P.wday(first) + 6) % 7));
      const has = new Set(P.all().map(x => x.date));
      let h = `<div class="wk-mhead"><button type="button" data-wk="mprev" aria-label="前の月">‹</button><span>${y}年${mo}月</span><button type="button" data-wk="mnext" aria-label="次の月">›</button></div>` +
        `<div class="wk-mgrid">` + WEEK.map(w => `<span class="wk-mw" aria-hidden="true">${P.WD[w]}</span>`).join("");
      for (let i = 0; i < 42; i++) {
        const d = P.addDays(start, i);
        if (i >= 35 && d.slice(0, 7) !== m) break;
        const cls = ["wk-md", d.slice(0, 7) !== m ? "is-out" : "", ds.indexOf(d) >= 0 ? "is-in" : "", has.has(d) ? "is-has" : "", d === t ? "is-today" : ""].filter(Boolean).join(" ");
        h += `<button type="button" class="${cls}" data-wkgo="${d}" aria-label="${esc(P.md(d))}${has.has(d) ? "、予定あり" : ""}">${P.parse(d).getDate()}</button>`;
      }
      return h + `</div>`;
    }
    function legendHtml() {
      const hide = new Set(P.ui().hide || []);
      const row = ([k, n]) => `<label class="wk-lg c-${k}"><input type="checkbox" data-wkcat="${k}"${hide.has(k) ? "" : " checked"}><i aria-hidden="true"></i>${esc(n)}</label>`;
      return `<h3>色の一覧</h3><div class="wk-lgs"><p class="wk-lg-sub">勉強の予定</p>${P.CATS.slice(4).map(row).join("")}` +
        `<p class="wk-lg-sub">学校・塾など</p>${P.CATS.slice(0, 4).map(row).join("")}</div>`;
    }

    function draw() {
      if (!$("wkGrid")) return;
      S.today = P.today();
      const ds = days();
      $("wkTitle").textContent = mq.matches ? `${shortMd(ds[0])}（${P.WD[P.wday(ds[0])]}）〜${shortMd(ds[2])}（${P.WD[P.wday(ds[2])]}）` : rangeTitle(ds[0], ds[6]);
      $("wkPrev").setAttribute("aria-label", mq.matches ? "前の3日" : "前の週");
      $("wkNext").setAttribute("aria-label", mq.matches ? "次の3日" : "次の週");
      $("wkSum").innerHTML = sumHtml(ds);
      $("wkGrid").innerHTML = gridHtml(ds);
      $("wkMini").innerHTML = miniHtml(ds);
      $("wkLegend").innerHTML = legendHtml();
      $("wkHints").innerHTML = `<h3>手がかり</h3>` + api.hintsCompact();
      $("wkFix").innerHTML = fixHtml();
    }
    function shift(n) { S.anchor = P.addDays(S.anchor, n); S.mini = null; draw(); }
    function goto(d) { if (P.parse(d)) { S.anchor = d; S.mini = null; } }

    // 帯を押したとき：yotei.html の「予定を入れる・直す画面」（1つにまとめた。2026-12-03）を、中身が入った状態で開く

    // ================= 毎週の予定・期間の予定 =================
    function repRow(x, which) {
      const ex = x.ex || {}, offs = Object.keys(ex).filter(d => ex[d].off).sort(), moved = Object.keys(ex).filter(d => ex[d].date).length;
      const more = (offs.length ? `・外す日 ${offs.slice(0, 6).map(shortMd).join("・")}${offs.length > 6 ? ` ほか${offs.length - 6}日` : ""}` : "") + (moved ? `・この日だけ変えた日 ${moved}日` : "");
      return `<li class="wk-rep c-${P.catOfKind(x.kind)}"><i aria-hidden="true"></i><div><b>${esc(x.title || P.KIND_NAME[x.kind])}</b>` +
        `<small>${esc(P.KIND_NAME[x.kind])}・${esc(repDesc(x, which))}${esc(more)}${x.uid ? "・Google カレンダーから" : ""}</small></div>` +
        `<div class="wk-ra"><button type="button" class="secondary" data-wk="repedit" data-which="${which}" data-id="${esc(x.id)}">直す</button>` +
        `<button type="button" class="secondary yt-del" data-wk="repdel" data-which="${which}" data-id="${esc(x.id)}">消す</button></div></li>`;
    }
    // ＋毎週の予定・＋期間の予定・直す は、どれも同じ「予定を入れる・直す画面」を開く（本人 2026-12-03「同じ機能なのに別れてるから」）
    function fixHtml() {
      const F = P.fixed(), Pd = P.periods();
      return `<p class="yt-hnote" style="margin:0 0 4px">学校・塾・通学・部活は、「＋入れる」で種類を選び、くり返しを「毎週」にすると毎週出ます。冬期講習のような期間の予定は「期間」にします。その日だけ消す・ずらすは、表の帯を押します。</p>` +
        `<h3 class="yt-sub2">毎週の予定</h3>` + (F.length ? `<ul class="wk-reps">${F.map(x => repRow(x, "fixed")).join("")}</ul>` : `<p class="note" style="margin:0 0 8px;font-size:15px">まだありません。</p>`) +
        `<button type="button" class="secondary" data-wk="newrep" data-which="fixed" aria-haspopup="dialog" style="width:auto;margin-top:4px">＋毎週の予定</button>` +
        `<h3 class="yt-sub2">期間の予定（講習など）</h3>` + (Pd.length ? `<ul class="wk-reps">${Pd.map(x => repRow(x, "period")).join("")}</ul>` : `<p class="note" style="margin:0 0 8px;font-size:15px">まだありません。</p>`) +
        `<button type="button" class="secondary" data-wk="newrep" data-which="period" aria-haspopup="dialog" style="width:auto;margin-top:4px">＋期間の予定</button>`;
    }

    // ================= Google カレンダーから読みこむ（.ics） =================
    function kindOpts(sel, blank) {
      return (blank ? `<option value="">選ぶ</option>` : "") + KINDS.map(k => `<option value="${k}"${k === sel ? " selected" : ""}>${esc(P.KIND_NAME[k])}</option>`).join("");
    }
    function drawImp() {
      const I = S.imp, box = $("wkImp");
      if (!I) { box.innerHTML = ""; return; }
      const notes = [];
      if (I.skip.past) notes.push(`終わった予定 ${I.skip.past}件`);
      if (I.skip.cancelled) notes.push(`取り消された予定 ${I.skip.cancelled}件`);
      if (I.dup) notes.push(`前に読みこんだ予定 ${I.dup}件`);
      const on = I.rows.filter(x => x.on).length, shown = I.rows.slice(0, 300);
      box.innerHTML = `<p class="okbox">今日から先の予定が ${I.rows.length}件ありました。${notes.length ? `（${esc(notes.join("・"))}は外しました）` : ""}</p>` +
        (I.rows.length ? `<p class="yt-hnote" style="margin:8px 0 0">入れる予定にチェックをつけ、種類を選んでください。くり返しのない予定は、その日だけの「期間の予定」になります。</p>` +
          `<div class="wk-iall"><span>種類をまとめて選ぶ</span><select data-wkiall="1" aria-label="種類をまとめて選ぶ">${kindOpts("", true)}</select></div>` +
          `<ul class="wk-irows">${shown.map((x, i) => `<li class="wk-irow"><input type="checkbox" data-wki="${i}"${x.on ? " checked" : ""} aria-label="${esc(x.title)}を入れる">` +
            `<div><b>${esc(x.title)}</b><small>${x.as === "fixed" ? "毎週の予定" : "期間の予定"}・${esc(repDesc(x, x.as))}${x.note ? "・" + esc(x.note) : ""}</small></div>` +
            `<select data-wkik="${i}" aria-label="${esc(x.title)}の種類">${kindOpts(x.kind)}</select></li>`).join("")}</ul>` +
          (I.rows.length > shown.length ? `<p class="yt-hnote">多いので、はじめの ${shown.length}件だけ出しています。</p>` : "") +
          `<div class="yt-acts2"><button type="button" class="primary" data-wk="impok"${on ? "" : " disabled"}>選んだ ${on}件を入れる</button><button type="button" class="secondary" data-wk="impno">やめる</button></div>`
          : `<div class="yt-acts2"><button type="button" class="secondary" data-wk="impno">閉じる</button></div>`);
    }
    function impOk() {
      const I = S.imp, rows = I.rows.slice(0, 300).filter(x => x.on);
      const f = rows.filter(x => x.as === "fixed").map(x => ({title: x.title, kind: x.kind, days: x.days, start: x.start, end: x.end, ex: x.ex, uid: x.uid}));
      const p = rows.filter(x => x.as === "period").map(x => ({title: x.title, kind: x.kind, days: x.days, start: x.start, end: x.end, ex: x.ex, uid: x.uid, from: x.from, to: x.to}));
      if (f.length) P.saveFixed(P.fixed().concat(f));
      if (p.length) P.savePeriods(P.periods().concat(p));
      toast(`${rows.length}件を入れました${api.view() === "week" ? "" : "（「週」の表に出ます）"}`);
      S.imp = null; $("wkIcsFile").value = ""; drawImp(); api.drawAll();
    }
    $("wkIcsFile").addEventListener("change", e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      if (f.size > 8e6) { toast("ファイルが大きすぎます（8MB まで）", true); return; }
      const rd = new FileReader();
      rd.onload = () => {
        const r = P.parseICS(String(rd.result || ""));
        const have = new Set(P.fixed().concat(P.periods()).map(x => x.uid).filter(Boolean));
        const rows = r.rows.filter(x => !(x.uid && have.has(x.uid))).sort((a, b) => (a.as === b.as ? 0 : a.as === "fixed" ? -1 : 1) || String(a.from || "").localeCompare(String(b.from || "")));
        rows.forEach(x => { x.on = true; });
        S.imp = {rows, skip: r.skip, dup: r.rows.length - rows.length};
        drawImp();
      };
      rd.onerror = () => toast("ファイルを読めませんでした", true);
      rd.readAsText(f);
    });

    // ================= 押したとき =================
    document.addEventListener("click", e => {
      const t = e.target;
      // 小窓の外（暗いところ）を押したら閉じる（小窓の中の余白を押しても閉じない。入れかけの中身を落とさないように）
      if (t.tagName === "DIALOG" && t.classList.contains("wk-dlg")) {
        const r = t.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) t.close();
        return;
      }
      const go = t.closest("[data-wkgo]");
      if (go) { goto(go.dataset.wkgo); draw(); return; }
      const k = t.closest("#wkGrid [data-k]");
      if (k) { api.openFlow({key: k.dataset.k}); return; }
      const col = t.closest("#wkGrid .wk-col");
      if (col) {
        const r = col.getBoundingClientRect(), m = Math.min(DAY0 + Math.max(0, Math.floor((e.clientY - r.top) / (H / 2))) * 30, 23 * 60 + 30);
        api.openFlow({date: col.dataset.d, start: P.fromMins(m)});
        return;
      }
      const ad = t.closest("#wkGrid .wk-ad");
      if (ad) { api.openFlow({date: ad.dataset.d}); return; }
      const b = t.closest("[data-wk]"); if (!b) return;
      const a = b.dataset.wk;
      if (a === "today") { S.anchor = P.today(); S.mini = null; draw(); }
      else if (a === "prev") shift(mq.matches ? -3 : -7);
      else if (a === "next") shift(mq.matches ? 3 : 7);
      else if (a === "add") api.openFlow({});
      else if (a === "mprev" || a === "mnext") {
        const [y, m] = (S.mini || S.anchor.slice(0, 7)).split("-").map(Number);
        S.mini = P.ymd(new Date(y, m - 1 + (a === "mnext" ? 1 : -1), 1)).slice(0, 7);
        $("wkMini").innerHTML = miniHtml(days());
      }
      else if (a === "hintgrid") api.openFlow({cat: "kakomon"});
      else if (a === "flowclose") $("wkFlowDlg").close();
      else if (a === "repedit") api.openFlow({edit: {src: b.dataset.which, id: b.dataset.id}});
      else if (a === "repdel") {
        const which = b.dataset.which, x = (which === "fixed" ? P.fixed() : P.periods()).find(y => y.id === b.dataset.id);
        if (x && confirm(`「${x.title || P.KIND_NAME[x.kind]}」を消しますか？（${which === "fixed" ? "毎週の分" : "期間の分"}が、すべて表から消えます）`)) {
          if (which === "fixed") P.removeFixed(x.id); else P.removePeriod(x.id);
          toast("消しました"); api.drawAll();
        }
      }
      else if (a === "newrep") api.openFlow(b.dataset.which === "fixed" ? {cat: "school", rep: "weekly"} : {cat: "juku", rep: "period"});
      else if (a === "impok") impOk();
      else if (a === "impno") { S.imp = null; $("wkIcsFile").value = ""; drawImp(); }
    });
    document.addEventListener("change", e => {
      const t = e.target;
      if (t.dataset.wkcat) {
        const hide = new Set(P.ui().hide || []);
        if (t.checked) hide.delete(t.dataset.wkcat); else hide.add(t.dataset.wkcat);
        P.saveUi({hide: [...hide]}); draw(); return;
      }
      if (!S.imp) return;
      if (t.dataset.wki != null) { S.imp.rows[+t.dataset.wki].on = t.checked; drawImp(); }
      else if (t.dataset.wkik != null) S.imp.rows[+t.dataset.wkik].kind = t.value;
      else if (t.dataset.wkiall && t.value) { S.imp.rows.forEach(x => { x.kind = t.value; }); drawImp(); }
    });
    // スマホ：左右にすべらせて3日ずつ動かす
    let tx = null, ty = 0;
    $("wkGrid").addEventListener("touchstart", e => { if (e.touches.length === 1) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } }, {passive: true});
    $("wkGrid").addEventListener("touchend", e => {
      if (tx == null || !mq.matches) return;
      const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
      tx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shift(dx < 0 ? 3 : -3);
    }, {passive: true});
    mq.addEventListener("change", () => { if (api.view() === "week") draw(); });
    // 今の時刻の線を1分ごとに動かす（日が変わったら描き直す）
    setInterval(() => {
      if (api.view() !== "week") return;
      if (P.today() !== S.today) { draw(); return; }
      const el = document.querySelector("#wkGrid .wk-now"), n = nowMin();
      if (el) el.style.top = ((n - DAY0) / 60 * H).toFixed(1) + "px";
    }, 60000);

    return {draw, goto};
  };
})();
