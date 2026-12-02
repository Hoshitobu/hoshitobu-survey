/* 予定の置き場（window.HSPlan）。予定の読み書きは、ここ1か所に集める（2026-12-02）。
 * 本人「これからの予定を決めるとかできたらいいよね。すごく」「この過去問をいつやるとか、決められたら受験生凄く楽」
 * → 開いたとき「今日やることが決まっている」状態にする。予定表は書きこむ道具ではなく、自動で埋まり、動かせるもの。
 *
 * 記録はこの端末の localStorage だけ（名前・メールは聞かない。サーバーには送らない）。
 *   hoshitobu-plan:items … 予定の配列。1件＝{id, date:"YYYY-MM-DD", type:"kakomon"|"review"|"free", exam, q, items, title,
 *                                          state:"todo"|"done"|"skip", how:"auto"|"manual", at, from?, src?}
 *   hoshitobu-plan:setup … {sids:[科目id], days:[使える曜日 0〜6], reserve:予備の曜日, examDate:"2027-01-16"}
 * 日付は端末の時刻の日付（日本で使われる前提。UTC に直さない）。
 * 過去問の名前・解説動画は kakomon/kakomon-data.js（window.KAKOMON_EXAMS）があるときだけ引く。なくても予定の読み書きはできる。
 */
(function () {
  "use strict";
  var KEY = "hoshitobu-plan:items", SETUP = "hoshitobu-plan:setup";
  var EXAM_DATE = "2027-01-16";          // 2027年度の共通テスト（1日目）
  var REVIEW_DAYS = [1, 3, 7, 14];       // 解き直しを入れる日（記録した日から）
  var WD = ["日", "月", "火", "水", "木", "金", "土"];

  // ---- 日付（端末の日付のまま。"YYYY-MM-DD" の文字で持つ）
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function ymd(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function parse(s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ""); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  function today() { return ymd(new Date()); }
  function addDays(s, n) { var d = parse(s); d.setDate(d.getDate() + n); return ymd(d); }
  function diffDays(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }   // b − a（日）
  function wday(s) { return parse(s).getDay(); }
  function md(s) { var d = parse(s); return (d.getMonth() + 1) + "/" + d.getDate() + "（" + WD[d.getDay()] + "）"; }

  // ---- 読み書き（使えない機種・容量いっぱいでも止まらない）
  function readJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v === null ? d : v; } catch (e) { return d; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function changed() { try { window.dispatchEvent(new CustomEvent("hsplan:change")); } catch (e) { /* 古いブラウザ */ } }
  function all() { var a = readJSON(KEY, []); return Array.isArray(a) ? a.filter(function (x) { return x && x.id && parse(x.date); }) : []; }
  function saveAll(list) {
    list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : TYPE_ORDER[a.type] - TYPE_ORDER[b.type]; });
    var ok = writeJSON(KEY, list); changed(); return ok;
  }
  var TYPE_ORDER = {kakomon: 0, review: 1, free: 2};
  var seq = 0;
  function newId() { return "p" + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); }
  function add(it) {
    var list = all();
    var x = {id: newId(), date: it.date || today(), type: it.type || "free", exam: it.exam || null, q: it.q == null ? null : it.q,
             items: it.items || null, title: String(it.title || "").slice(0, 80), state: "todo", how: it.how || "manual", at: new Date().toISOString()};
    if (it.src) x.src = it.src;
    list.push(x); saveAll(list); return x;
  }
  function update(id, patch) {
    var list = all(), hit = null;
    list.forEach(function (x) { if (x.id === id) { Object.keys(patch).forEach(function (k) { x[k] = patch[k]; }); hit = x; } });
    if (hit) saveAll(list);
    return hit;
  }
  function remove(id) { saveAll(all().filter(function (x) { return x.id !== id; })); }
  // 別の日へ（最初の日を from に残す。遅れて回したことが分かるように）
  function move(id, date) { var x = all().filter(function (y) { return y.id === id; })[0]; if (!x || !parse(date)) return null; return update(id, {date: date, from: x.from || x.date}); }
  function onDate(s) { return all().filter(function (x) { return x.date === s; }); }

  function setup() {
    var s = readJSON(SETUP, null);
    if (!s || !Array.isArray(s.sids)) return null;
    return {sids: s.sids, days: Array.isArray(s.days) ? s.days : [], reserve: s.reserve == null ? 0 : +s.reserve, examDate: parse(s.examDate) ? s.examDate : EXAM_DATE};
  }
  function saveSetup(s) { var ok = writeJSON(SETUP, {sids: s.sids || [], days: s.days || [], reserve: s.reserve == null ? 0 : +s.reserve, examDate: s.examDate || EXAM_DATE}); changed(); return ok; }
  function examDate() { var s = setup(); return s ? s.examDate : EXAM_DATE; }
  function daysLeft() { return diffDays(today(), examDate()); }

  // ---- 過去問の名前（kakomon-data.js があるとき）
  function exams() { return window.KAKOMON_EXAMS || []; }
  function examById(id) { var E = exams(); for (var i = 0; i < E.length; i++) if (E[i].id === id) return E[i]; return null; }
  // 科目の短い名前：数学は「数学ⅠA」「数学ⅡBC」（旧課程は「数学ⅡB」）、ほかはデータの正式名（「（旧課程）」は外す）
  function subjName(e) {
    if (!e) return "";
    if (e.sid === "math1a") return "数学ⅠA";
    if (e.sid === "math2bc") return e.part === "IIB" ? "数学ⅡB" : "数学ⅡBC";
    return String(e.label || e.subject || "").replace(/（旧課程）$/, "");
  }
  function examTitle(e) {
    if (!e) return "";
    if (e.kind === "workbook") return e.title || "";
    return e.year + (e.kind === "追試験" ? " 追試" : "") + " " + subjName(e);
  }
  // 解き直しの設問の名前（「ア–ウ」など）
  function itemLabels(x) {
    var e = examById(x.exam);
    if (!e || !x.items || !e.items) return [];
    return x.items.map(function (i) { return e.items[i] ? String(e.items[i][1]) : null; }).filter(Boolean);
  }
  function hrefOf(x) {
    if (!x.exam) return null;
    return "kakomon.html?exam=" + encodeURIComponent(x.exam) + (x.type === "review" ? "&fix=1" : "");
  }
  function videoOf(x) {
    var e = examById(x.exam);
    if (!e || !e.videos) return null;
    if (x.q != null && e.videos[x.q]) return e.videos[x.q];
    return x.type === "kakomon" ? e.videos["1"] || null : null;
  }
  function minutesOf(x) { var e = examById(x.exam); return e && x.type === "kakomon" ? e.minutes : null; }

  // ---- 解いたことがあるか（過去問演習の記録 kakomon.<試験id>.history が空でない）
  function solved(id) {
    try { var h = JSON.parse(localStorage.getItem("kakomon." + id + ".history") || "[]"); return Array.isArray(h) && h.length > 0; } catch (e) { return false; }
  }

  // ---- 次の予備の曜日（from の日をふくむ。共通テストの前日まで）
  function nextReserve(from) {
    var s = setup(), last = addDays(examDate(), -1);
    if (!s) return null;
    for (var d = from; d <= last; d = addDays(d, 1)) if (wday(d) === s.reserve) return d;
    return null;
  }

  /* 自動の割りふり：共通テストの前日までの「使える曜日」（予備の曜日は除く）に、まだ記録のない本試験を新しい年度から順に入れる。
   * 1日1つが基本。年度の中では、選んだ科目の順にかわるがわる（2026 数学ⅠA → 2026 化学 → … → 2025 数学ⅠA …）。
   * 前に自動で入れたまだの予定（今日から先）は組み直す。自分で入れた予定・解き直し・終わった予定はそのまま。 */
  function autoFill() {
    var s = setup();
    if (!s) return {placed: 0, left: 0};
    var t = today(), last = addDays(s.examDate, -1);
    var list = all().filter(function (x) { return !(x.type === "kakomon" && x.how === "auto" && x.state === "todo" && x.date >= t); });
    var planned = {}, busy = {};
    list.forEach(function (x) {
      if (x.type !== "kakomon" || x.state === "skip") return;
      planned[x.exam] = true;
      if (x.state === "todo") busy[x.date] = true;
    });
    var order = s.sids.slice();
    var cand = exams().filter(function (e) { return e.kind === "本試験" && order.indexOf(e.sid) >= 0 && !solved(e.id) && !planned[e.id]; })
      .sort(function (a, b) { return b.year - a.year || order.indexOf(a.sid) - order.indexOf(b.sid); });
    var slots = [];
    for (var d = t; d <= last; d = addDays(d, 1)) {
      var w = wday(d);
      if (s.days.indexOf(w) >= 0 && w !== s.reserve && !busy[d]) slots.push(d);
    }
    var n = Math.min(slots.length, cand.length);
    for (var i = 0; i < n; i++) {
      list.push({id: newId(), date: slots[i], type: "kakomon", exam: cand[i].id, q: null, items: null, title: examTitle(cand[i]),
                 state: "todo", how: "auto", at: new Date().toISOString()});
    }
    saveAll(list);
    return {placed: n, left: cand.length - n, slots: slots.length};
  }

  /* 遅れた予定は翌日に積まず、次の予備の曜日にまとめて回す（毎日に積みあがると、開かなくなるため）。
   * 予備の曜日が共通テストまでに残っていなければ、動かさない。戻り値：{n, to} */
  function rollOver() {
    var t = today(), to = nextReserve(t);
    if (!to) return {n: 0, to: null};
    var list = all(), n = 0;
    list.forEach(function (x) { if (x.state === "todo" && x.date < t) { x.from = x.from || x.date; x.date = to; n++; } });
    if (n) saveAll(list);
    return {n: n, to: to};
  }

  // 今日の予定（まだのもの。過去問 → 解き直し → 自分の予定の順）
  function todayTodo(max) {
    var t = today();
    var a = all().filter(function (x) { return x.date === t && x.state === "todo"; });
    return max ? a.slice(0, max) : a;
  }

  /* 過去問演習で記録を保存したとき（kakomon-core.js から呼ぶ）。
   *   1. その試験の今日以前の過去問の予定（まだのもの）を「できた」にする。自動で入れた先の予定も（前倒しで解いた）
   *   2. 今日以前の、その試験の解き直しの予定で、今回 ○× をつけた大問のものも「できた」にする
   *   3. × の設問があれば、大問ごとに 1・3・7・14 日後へ解き直しを入れる（同じ大問のまだの解き直しは、新しい × で入れ直す）
   *      大問ごとに点数を入れる試験（設問の ○× がない）は、満点でない大問を解き直す
   * 戻り値：{done, reviews:[大問番号], days} */
  function onRecord(exam, rec) {
    if (!exam || !rec) return {done: 0, reviews: []};
    var t = ymd(new Date(rec.at || Date.now())), last = addDays(examDate(), -1);
    var list = all(), done = 0;
    var markedQ = {};
    var wrong = {};   // 大問 → [設問の番号]（設問のない試験は []）
    var items = exam.items || [];
    Object.keys(rec.marks || {}).forEach(function (i) {
      var it = items[+i]; if (!it) return;
      markedQ[it[0]] = true;
      if (rec.marks[i] === "x") (wrong[it[0]] = wrong[it[0]] || []).push(+i);
    });
    if (exam.mode === "sections" || !items.length) {
      (rec.per || []).forEach(function (p) { if (p.done) { markedQ[p.q] = true; if (p.max && p.got < p.max) wrong[p.q] = []; } });
    }
    list.forEach(function (x) {
      if (x.exam !== exam.id || x.state !== "todo") return;
      if (x.type === "kakomon" && (x.date <= t || x.how === "auto")) { x.state = "done"; x.doneAt = rec.at; done++; }
      else if (x.type === "review" && x.date <= t && markedQ[x.q]) { x.state = "done"; x.doneAt = rec.at; done++; }
    });
    var qs = Object.keys(wrong).map(Number).sort(function (a, b) { return a - b; });
    // 同じ記録を記録し直したとき（replaces）や、同じ大問のまだの解き直しは、今回の × で入れ直す
    list = list.filter(function (x) {
      if (x.type !== "review" || x.exam !== exam.id || x.state !== "todo" || x.how !== "auto") return true;
      if (rec.replaces && x.src === rec.replaces) return false;
      return !(x.date > t && qs.indexOf(x.q) >= 0);
    });
    var name = examTitle(exam), days = [];
    qs.forEach(function (q) {
      var ids = wrong[q].length ? wrong[q] : null;
      REVIEW_DAYS.forEach(function (k) {
        var d = addDays(t, k);
        if (d > last) return;   // 共通テストの当日より後には入れない
        if (days.indexOf(k) < 0) days.push(k);
        list.push({id: newId(), date: d, type: "review", exam: exam.id, q: q, items: ids,
                   title: name + " 第" + q + "問の解き直し" + (ids ? "（" + ids.length + "問）" : ""),
                   state: "todo", how: "auto", at: new Date().toISOString(), src: rec.at});
      });
    });
    saveAll(list);
    return {done: done, reviews: days.length ? qs : [], days: days};
  }

  // ---- 端末のカレンダーへ（.ics。終日の予定）
  function icsEsc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function toICS(list, base) {
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//hoshitobu//yotei//JA", "CALSCALE:GREGORIAN", "X-WR-CALNAME:共通テストの予定"];
    list.forEach(function (x) {
      var href = hrefOf(x);
      L.push("BEGIN:VEVENT", "UID:" + x.id + "@hoshitobu-yotei", "DTSTAMP:" + stamp,
             "DTSTART;VALUE=DATE:" + x.date.replace(/-/g, ""), "DTEND;VALUE=DATE:" + addDays(x.date, 1).replace(/-/g, ""),
             "SUMMARY:" + icsEsc(x.title || "予定"));
      if (href && base) L.push("URL:" + new URL(href, base).href);
      L.push("TRANSP:TRANSPARENT", "END:VEVENT");
    });
    L.push("END:VCALENDAR");
    // 1行75オクテットで折り返す決まりは、日本語の短い題なので超えにくい。念のため長い題は切ってある（add の slice）
    return L.join("\r\n") + "\r\n";
  }

  window.HSPlan = {
    KEY: KEY, SETUP_KEY: SETUP, EXAM_DATE: EXAM_DATE, REVIEW_DAYS: REVIEW_DAYS, WD: WD,
    today: today, addDays: addDays, diffDays: diffDays, wday: wday, md: md, parse: parse, ymd: ymd,
    all: all, add: add, update: update, remove: remove, move: move, onDate: onDate,
    setup: setup, saveSetup: saveSetup, examDate: examDate, daysLeft: daysLeft,
    examById: examById, examTitle: examTitle, subjName: subjName, itemLabels: itemLabels,
    hrefOf: hrefOf, videoOf: videoOf, minutesOf: minutesOf, solved: solved,
    nextReserve: nextReserve, autoFill: autoFill, rollOver: rollOver, todayTodo: todayTodo,
    onRecord: onRecord, toICS: toICS
  };
})();
