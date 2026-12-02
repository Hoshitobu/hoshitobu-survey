/* 週の表（yotei.html の「週」）。2026-12-03
 * 本人「毎日過去問やっても、二次試験とかがきつくなったりするし、生活時間の問題もある。どうせなら、塾の時間や、学校の時間、通学時間も含めて、Google calendar みたいにやるべき」
 * 本人が自分のカレンダーの週の画面を見せて「こんな感じにしたらしっかりと見やすくなるよね」
 *   → 縦に時刻（6:00〜24:00）・横に7日（月曜はじまり）。予定は時間の長さの色の帯。時刻のない予定は上の「終日」の段。
 *     PC は左に小さな月の表・色の一覧（チェックで表示・非表示）・手がかり。スマホ（760px 以下）は3日分を左右にずらす。
 * 本人「冬休みの講習とかをまとめて入れられるようにしてもいいかもね」→ 期間の予定（hoshitobu-plan:periods）。
 * 予定は受験生が自分で組む（自動で埋めない）。ここは見せる・入れる・動かすだけ。データの読み書きは plan-store.js（window.HSPlan）。
 * Google カレンダーとはログインなしで行き来する（本人「1段目がいい」）：予定ごとのリンクと、.ics ファイルの書き出し・読みこみ。
 *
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
    const S = {anchor: P.today(), mini: null, occ: {}, dlg: null, edit: null, imp: null, today: P.today()};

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
    function evHtml(x) {
      const o = x.o, top = (x.s - DAY0) / 60 * H, h = Math.max((x.e - x.s) / 60 * H - 2, 20);
      const cls = ["wk-ev", "c-" + o.cat, h < 34 ? "is-short" : "", h >= 70 ? "is-tall" : "", o.state === "done" ? "is-done" : "", o.state === "skip" ? "is-skip" : ""].filter(Boolean).join(" ");
      const tm = tText(x.s === DAY0 && P.mins(o.start) < DAY0 ? P.mins(o.start) : x.s) + "〜" + tText(P.endMins(o.start, o.end));
      const st = o.state === "done" ? "（できた）" : o.state === "skip" ? "（見送った）" : "";
      return `<button type="button" class="${cls}" data-k="${esc(o.key)}" style="top:${top.toFixed(1)}px;height:${h.toFixed(1)}px;left:calc(${(x.lane / x.n * 100).toFixed(3)}% + 2px);width:calc(${(100 / x.n).toFixed(3)}% - 4px)"` +
        ` title="${esc(o.title + " " + tm + st)}" aria-label="${esc(`${o.title}、${P.md(o.date)} ${tm}、${CAT[o.cat]}${st}`)}">` +
        `<b>${o.state === "done" ? "✓ " : ""}${esc(o.title)}</b><span>${tm}</span></button>`;
    }
    function chipHtml(o) {
      const st = o.state === "done" ? "（できた）" : o.state === "skip" ? "（見送った）" : "";
      return `<button type="button" class="wk-chip c-${o.cat}${o.state === "done" ? " is-done" : ""}${o.state === "skip" ? " is-skip" : ""}" data-k="${esc(o.key)}"` +
        ` title="${esc(o.title + st)}" aria-label="${esc(`${o.title}、${P.md(o.date)} 終日、${CAT[o.cat]}${st}`)}"><b>${o.state === "done" ? "✓ " : ""}${esc(o.title)}</b></button>`;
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
      return `<h3>色の一覧</h3><div class="wk-lgs"><p class="wk-lg-sub">毎週・期間の予定</p>${P.CATS.slice(0, 4).map(row).join("")}` +
        `<p class="wk-lg-sub">勉強の予定</p>${P.CATS.slice(4).map(row).join("")}</div>`;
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
      if (S.edit && $("wkEdTitle")) grabEd();
      $("wkFix").innerHTML = fixHtml();
      if ($("wkEvDlg").open) renderEv();
    }
    function shift(n) { S.anchor = P.addDays(S.anchor, n); S.mini = null; draw(); }
    function goto(d) { if (P.parse(d)) { S.anchor = d; S.mini = null; } }

    // ================= 帯を押したとき（小窓） =================
    function findOcc(key) {
      const [src, id, orig] = key.split(":");
      if (src === "i") { const x = P.all().find(y => y.id === id); return x ? P.itemOcc(x) : null; }
      const which = src === "f" ? "fixed" : "period", rep = (which === "fixed" ? P.fixed() : P.periods()).find(y => y.id === id);
      if (!rep) return null;
      const e = (rep.ex || {})[orig];
      if (e && e.off) return null;
      return {key, src: which, id, date: e && e.date ? e.date : orig, orig, start: P.hm(e && e.start || rep.start), end: P.hm(e && e.end || rep.end),
              title: rep.title || P.KIND_NAME[rep.kind], cat: P.catOfKind(rep.kind), moved: !!(e && e.date), rep};
    }
    function openEv(key) { S.dlg = key; renderEv(); const d = $("wkEvDlg"); if (S.dlg && !d.open) d.showModal(); }
    function renderEv() {
      const o = S.dlg && findOcc(S.dlg), body = $("wkEvBody");
      if (!o) { S.dlg = null; if ($("wkEvDlg").open) $("wkEvDlg").close(); return; }
      if (o.src === "item") {
        const x = o.item;
        $("wkEvH").textContent = CAT[o.cat];
        body.innerHTML = api.itemHtml(x, {del: true, showDate: true}) +
          `<div class="wk-box"><p class="yt-step">時刻</p><div class="wk-in"><input type="time" id="wkTs" step="300" aria-label="始まりの時刻" value="${esc(x.start || "")}">` +
          `<span aria-hidden="true">〜</span><input type="time" id="wkTe" step="300" aria-label="終わりの時刻" value="${esc(x.end || "")}"></div>` +
          `<div class="yt-acts2"><button type="button" class="primary" data-wk="time">この時刻にする</button>` +
          (x.start ? `<button type="button" class="secondary" data-wk="notime">時刻を外す（終日の段へ）</button>` : "") + `</div><div id="wkEvMsg"></div></div>`;
        return;
      }
      const rep = o.rep, isF = o.src === "fixed", g = rep.uid ? null : P.gcalRep(rep, o.src), nm = isF ? "毎週の予定" : "期間の予定";
      $("wkEvH").textContent = nm;
      body.innerHTML = `<p class="wk-ek c-${o.cat}"><i aria-hidden="true"></i>${esc(P.KIND_NAME[rep.kind])}</p>` +
        `<p class="wk-et">${esc(o.title)}</p><p class="wk-ed">${esc(P.md(o.date))} ${timeText(o.start, o.end)}</p>` +
        `<p class="wk-ed">${esc(repDesc(rep, o.src))}</p>` +
        (o.moved ? `<p class="okbox">この日だけ動かしています（もとは ${esc(P.md(o.orig))}）。<button type="button" class="link" data-wk="exreset">もとにもどす</button></p>` : "") +
        `<div class="wk-box"><p class="yt-step">この日だけ</p>` +
        `<div class="wk-in"><input type="date" id="wkXd" aria-label="日" value="${esc(o.date)}"><input type="time" id="wkXs" step="300" aria-label="始まりの時刻" value="${esc(o.start || "")}">` +
        `<span aria-hidden="true">〜</span><input type="time" id="wkXe" step="300" aria-label="終わりの時刻" value="${esc(o.end || "")}"></div>` +
        `<div class="yt-acts2"><button type="button" class="primary" data-wk="exmove">この日だけ変える</button><button type="button" class="secondary yt-del" data-wk="exoff">この日だけ消す</button></div><div id="wkEvMsg"></div></div>` +
        `<div class="wk-box"><p class="yt-step">${nm}ぜんぶ</p><div class="yt-acts2"><button type="button" class="secondary" data-wk="repedit" data-which="${o.src}" data-id="${esc(rep.id)}">直す・消す</button>` +
        (g ? `<a class="yt-go" href="${esc(g)}" target="_blank" rel="noopener">Google カレンダーに入れる ↗</a>` : "") + `</div>` +
        (g ? `<p class="yt-hnote">Google カレンダーには${isF ? "毎週の" : "期間の"}くり返しとして入ります（この日だけの変更は入りません）。</p>` : "") +
        (rep.uid ? `<p class="yt-hnote">Google カレンダーから読みこんだ予定です。</p>` : "") + `</div>`;
    }
    const evMsg = m => { const el = $("wkEvMsg"); if (el) el.innerHTML = `<p class="warnbox">${esc(m)}</p>`; };
    function evAction(a) {
      const o = findOcc(S.dlg || ""); if (!o) return;
      if (a === "time" || a === "notime") {
        if (a === "notime") { P.update(o.id, {start: undefined, end: undefined}); toast("終日の段へ移しました"); api.drawAll(); return; }
        const s = P.hm($("wkTs").value), e = P.hm($("wkTe").value);
        if (!s) { evMsg("始まりの時刻を入れてください。"); return; }
        if (e && P.mins(e) <= P.mins(s)) { evMsg("終わりの時刻は、始まりより後にしてください。"); return; }
        P.update(o.id, {start: s, end: e || P.fromMins(Math.min(P.mins(s) + 60, 23 * 60 + 59))});
        toast(`${timeText(s, e)}にしました`); api.drawAll(); return;
      }
      if (a === "exreset") { P.setEx(o.src, o.id, o.orig, null); toast("もとにもどしました"); api.drawAll(); return; }
      if (a === "exoff") { P.setEx(o.src, o.id, o.orig, {off: true}); toast(`${P.md(o.orig)}の「${o.title}」を消しました`); $("wkEvDlg").close(); api.drawAll(); return; }
      if (a === "exmove") {
        const d = $("wkXd").value, s = P.hm($("wkXs").value), e = P.hm($("wkXe").value);
        if (!P.parse(d)) { evMsg("日を選んでください。"); return; }
        if (s && e && P.mins(e) <= P.mins(s)) { evMsg("終わりの時刻は、始まりより後にしてください。"); return; }
        const same = d === o.orig && (s || null) === (o.rep.start || null) && (e || null) === (o.rep.end || null);
        P.setEx(o.src, o.id, o.orig, same ? null : {date: d, start: s, end: e});
        S.dlg = `${o.src === "fixed" ? "f" : "p"}:${o.id}:${o.orig}`;
        toast(same ? "もとにもどしました" : `${P.md(d)}${s ? " " + P.hmText(s) : ""}に変えました（この日だけ）`);
        if (d < days()[0] || d > days()[days().length - 1]) goto(d);
        api.drawAll();
      }
    }

    // ================= 毎週の予定・期間の予定 =================
    function repRow(x, which) {
      const ex = x.ex || {}, offs = Object.keys(ex).filter(d => ex[d].off).sort(), moved = Object.keys(ex).filter(d => ex[d].date).length;
      const more = (offs.length ? `・外す日 ${offs.slice(0, 6).map(shortMd).join("・")}${offs.length > 6 ? ` ほか${offs.length - 6}日` : ""}` : "") + (moved ? `・この日だけ変えた日 ${moved}日` : "");
      return `<li class="wk-rep c-${P.catOfKind(x.kind)}"><i aria-hidden="true"></i><div><b>${esc(x.title || P.KIND_NAME[x.kind])}</b>` +
        `<small>${esc(P.KIND_NAME[x.kind])}・${esc(repDesc(x, which))}${esc(more)}${x.uid ? "・Google カレンダーから" : ""}</small></div>` +
        `<div class="wk-ra"><button type="button" class="secondary" data-wk="repedit" data-which="${which}" data-id="${esc(x.id)}">直す</button>` +
        `<button type="button" class="secondary yt-del" data-wk="repdel" data-which="${which}" data-id="${esc(x.id)}">消す</button></div></li>`;
    }
    function edHtml() {
      const E = S.edit, isF = E.which === "fixed", ex = E.ex || {};
      const exRows = Object.keys(ex).sort().map(d => `<li>${esc(shortMd(d))}${ex[d].off ? " 外す" : ` → ${esc(shortMd(ex[d].date))}${ex[d].start ? " " + esc(P.hmText(ex[d].start)) : ""}`}` +
        `<button type="button" data-wk="edoffx" data-v="${d}" aria-label="${esc(P.md(d))}をもとにもどす">×</button></li>`).join("");
      return `<div class="wk-edit" id="wkEdit"><p class="yt-step">${E.id ? "直す：" : "新しい"}${isF ? "毎週の予定" : "期間の予定"}</p>` +
        `<label class="yt-text">名前<input type="text" id="wkEdTitle" maxlength="40" autocomplete="off" value="${esc(E.title || "")}" placeholder="${isF ? "例：学校" : "例：冬期講習"}"></label>` +
        `<p class="yt-step">種類</p><div class="yt-chips" role="group" aria-label="種類">${KINDS.map(k => `<button type="button" class="yt-chip" data-wk="edkind" data-v="${k}" aria-pressed="${E.kind === k}">${esc(P.KIND_NAME[k])}</button>`).join("")}</div>` +
        (isF ? "" : `<p class="yt-step">期間</p><div class="wk-in"><input type="date" id="wkEdFrom" aria-label="始まりの日" value="${esc(E.from || "")}"><span aria-hidden="true">〜</span><input type="date" id="wkEdTo" aria-label="終わりの日" value="${esc(E.to || "")}"></div>`) +
        `<p class="yt-step">曜日<small><button type="button" class="link" data-wk="edweek" data-v="5" style="font-size:14px">月〜金</button>　<button type="button" class="link" data-wk="edweek" data-v="6" style="font-size:14px">月〜土</button></small></p>` +
        `<div class="wk-days" role="group" aria-label="曜日">${WEEK.map(w => `<button type="button" data-wk="edday" data-v="${w}" aria-pressed="${E.days.indexOf(w) >= 0}">${P.WD[w]}</button>`).join("")}</div>` +
        `<p class="yt-step">時刻</p><div class="wk-in"><input type="time" id="wkEdS" step="300" aria-label="始まりの時刻" value="${esc(E.start || "")}"><span aria-hidden="true">〜</span><input type="time" id="wkEdE" step="300" aria-label="終わりの時刻" value="${esc(E.end || "")}"></div>` +
        `<p class="yt-step">外す日<small>休みの日など</small></p><div class="wk-in"><input type="date" id="wkEdOff" aria-label="外す日"${!isF && E.from ? ` min="${esc(E.from)}"` : ""}${!isF && E.to ? ` max="${esc(E.to)}"` : ""}><button type="button" class="secondary" data-wk="edoff" style="width:auto;margin:0;min-height:40px">外す</button></div>` +
        (exRows ? `<ul class="wk-offs">${exRows}</ul>` : "") +
        `<div class="yt-acts2"><button type="button" class="primary" data-wk="edsave">${E.id ? "この形にする" : "入れる"}</button><button type="button" class="secondary" data-wk="edcancel">やめる</button></div><div id="wkEdMsg"></div></div>`;
    }
    function fixHtml() {
      const F = P.fixed(), Pd = P.periods(), E = S.edit;
      const ed = which => E && E.which === which ? edHtml() : "";
      return `<p class="yt-hnote" style="margin:0 0 4px">学校・塾・通学・部活は、曜日と時刻を1回入れると毎週出ます。冬期講習のような期間の予定は、期間を決めてまとめて入れます。その週だけ消す・ずらすは、表の帯を押します。</p>` +
        `<h3 class="yt-sub2">毎週の予定</h3>` + (F.length ? `<ul class="wk-reps">${F.map(x => repRow(x, "fixed")).join("")}</ul>` : `<p class="note" style="margin:0 0 8px;font-size:15px">まだありません。</p>`) +
        (ed("fixed") || `<button type="button" class="secondary" data-wk="newrep" data-which="fixed" style="width:auto;margin-top:4px">＋毎週の予定</button>`) +
        `<h3 class="yt-sub2">期間の予定（講習など）</h3>` + (Pd.length ? `<ul class="wk-reps">${Pd.map(x => repRow(x, "period")).join("")}</ul>` : `<p class="note" style="margin:0 0 8px;font-size:15px">まだありません。</p>`) +
        (ed("period") || `<button type="button" class="secondary" data-wk="newrep" data-which="period" style="width:auto;margin-top:4px">＋期間の予定</button>`);
    }
    function grabEd() {
      const E = S.edit, v = id => ($(id) || {}).value;
      if (!E || !$("wkEdTitle")) return;
      E.title = v("wkEdTitle"); E.start = P.hm(v("wkEdS")); E.end = P.hm(v("wkEdE"));
      if (E.which === "period") { E.from = v("wkEdFrom"); E.to = v("wkEdTo"); }
    }
    function openEditor(which, id, pre) {
      const x = id ? (which === "fixed" ? P.fixed() : P.periods()).find(y => y.id === id) : null;
      $("wkFix").innerHTML = "";   // 前の入力欄を消してから（draw の grabEd が古い欄を読まないように）
      S.edit = x ? {which, id: x.id, title: x.title, kind: x.kind, days: x.days.slice(), start: x.start, end: x.end, from: x.from, to: x.to, ex: JSON.parse(JSON.stringify(x.ex || {}))}
                 : Object.assign({which, id: null, title: "", kind: which === "period" ? "juku" : "school", days: [], start: null, end: null, ex: {},
                                  from: P.today(), to: P.today()}, pre || {});
      if (api.view() !== "week") api.setView("week"); else api.drawAll();
      const el = $("wkEdit");
      if (el) { el.scrollIntoView({block: "start", behavior: "smooth"}); const t = $("wkEdTitle"); if (t) t.focus({preventScroll: true}); }
    }
    const edMsg = m => { const el = $("wkEdMsg"); if (el) el.innerHTML = `<p class="warnbox">${esc(m)}</p>`; };
    function edSave() {
      grabEd();
      const E = S.edit, isF = E.which === "fixed";
      if (!E.days.length) { edMsg("曜日を1つ以上選んでください。"); return; }
      if (!E.start || !E.end) { edMsg("始まりと終わりの時刻を入れてください。"); return; }
      if (P.mins(E.end) <= P.mins(E.start)) { edMsg("終わりの時刻は、始まりより後にしてください。"); return; }
      if (!isF && (!P.parse(E.from) || !P.parse(E.to) || E.to < E.from)) { edMsg("期間の始まりと終わりの日を入れてください（終わりは始まりと同じか後）。"); return; }
      const rec = {title: (E.title || "").trim() || P.KIND_NAME[E.kind], kind: E.kind, days: E.days, start: E.start, end: E.end, ex: E.ex};
      if (!isF) { rec.from = E.from; rec.to = E.to; }
      if (E.id) { if (isF) P.updateFixed(E.id, rec); else P.updatePeriod(E.id, rec); }
      else if (isF) P.addFixed(rec); else P.addPeriod(rec);
      let n = 0;
      if (!isF) for (let d = rec.from; d <= rec.to; d = P.addDays(d, 1)) if (rec.days.indexOf(P.wday(d)) >= 0 && !(rec.ex[d] && rec.ex[d].off)) n++;
      toast(isF ? `「${rec.title}」を毎週の予定に${E.id ? "しました" : "入れました"}` : `「${rec.title}」を${n}日分${E.id ? "直しました" : "入れました"}`);
      if (!isF && !E.id) goto(rec.from);
      S.edit = null; api.drawAll();
    }
    function edAction(a, v) {
      const E = S.edit; if (!E) return;
      grabEd();
      if (a === "edkind") E.kind = v;
      else if (a === "edday") { const w = +v, i = E.days.indexOf(w); if (i >= 0) E.days.splice(i, 1); else E.days.push(w); }
      else if (a === "edweek") E.days = +v === 6 ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      else if (a === "edoff") {
        const d = ($("wkEdOff") || {}).value;
        if (!P.parse(d)) { edMsg("外す日を選んでください。"); return; }
        if (E.days.indexOf(P.wday(d)) < 0) { edMsg(`${P.md(d)}は、選んだ曜日に入っていません。`); return; }
        E.ex[d] = {off: true};
      }
      else if (a === "edoffx") delete E.ex[v];
      else if (a === "edcancel") { S.edit = null; }
      else if (a === "edsave") { edSave(); return; }
      $("wkFix").innerHTML = fixHtml();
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
      // 小窓の外（暗いところ）を押したら閉じる
      if (t.tagName === "DIALOG" && t.classList.contains("wk-dlg")) { t.close(); return; }
      const go = t.closest("[data-wkgo]");
      if (go) { goto(go.dataset.wkgo); draw(); return; }
      const k = t.closest("#wkGrid [data-k]");
      if (k) { openEv(k.dataset.k); return; }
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
      else if (a === "hintgrid") api.openFlow({what: "kakomon"});
      else if (a === "flowclose") $("wkFlowDlg").close();
      else if (a === "evclose") $("wkEvDlg").close();
      else if (a === "slotfix") {
        const d = b.dataset.d, s = b.dataset.s;
        api.closeFlow();
        openEditor("fixed", null, {days: [P.wday(d)], start: s, end: P.fromMins(Math.min(P.mins(s) + 60, 23 * 60 + 59))});
      }
      else if (["time", "notime", "exreset", "exoff", "exmove"].indexOf(a) >= 0) evAction(a);
      else if (a === "repedit") { if ($("wkEvDlg").open) $("wkEvDlg").close(); openEditor(b.dataset.which, b.dataset.id); }
      else if (a === "repdel") {
        const which = b.dataset.which, x = (which === "fixed" ? P.fixed() : P.periods()).find(y => y.id === b.dataset.id);
        if (x && confirm(`「${x.title || P.KIND_NAME[x.kind]}」を消しますか？（${which === "fixed" ? "毎週の分" : "期間の分"}が、すべて表から消えます）`)) {
          if (which === "fixed") P.removeFixed(x.id); else P.removePeriod(x.id);
          if (S.edit && S.edit.id === x.id) S.edit = null;
          toast("消しました"); api.drawAll();
        }
      }
      else if (a === "newrep") openEditor(b.dataset.which, null);
      else if (a.indexOf("ed") === 0) edAction(a, b.dataset.v);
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
    $("wkEvDlg").addEventListener("close", () => { S.dlg = null; });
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
