/* 予定の置き場（window.HSPlan）。予定の読み書きは、ここ1か所に集める（2026-12-02）。
 * 本人「これからの予定を決めるとかできたらいいよね。すごく」「この過去問をいつやるとか、決められたら受験生凄く楽」
 *
 * 2026-12-03 組み直し。本人「予定は、自分で組んだ方がいいよ。AI にいれさせるんじゃなくて。
 *   個人的なお勧めは日曜日に全部解いて、それで復習を平日にすること。そうしたら、僕の動画にも会うしね。」
 *   本人「一番、受験生が自分で考えて入れられる方法をね」
 * → 予定は本人が「何を・いつ・（なぜ）」を選んで入れる。自動で全部を埋める処理（autoFill）と、遅れた予定を予備の曜日へ回す処理は外した。
 *   日曜に過去問を入れた直後だけ、平日の復習の下書き（reviewDraft。大問ごと）を本人が開けば見せ、× で外してから applyDraft で入れる。
 *   残す自動：過去問演習で記録したときの × の解き直し（1・3・7・14日後。本人が解いた記録から入るもの）。
 *
 * 記録はこの端末の localStorage だけ（名前・メールは聞かない。サーバーには送らない）。鍵は全部 hoshitobu-plan: で始める（hikitsugi.html が運ぶ）。
 *   hoshitobu-plan:items … 予定の配列。1件＝{id, date:"YYYY-MM-DD", type:"kakomon"|"review"|"nijii"|"free", exam, q, items, title,
 *                                          state:"todo"|"done"|"skip", how, at, from?, src?, kaijo?, qs?, why?, start?, end?}
 *       how … "manual"（自分で入れた）／"osusume"（平日の復習の下書きから入れた）／"auto"（解き直しの自動。前の版の自動の割りふりも "auto"）
 *       nijii … 二次試験の対策。qs … 復習する大問の番号。why … なぜ入れたか（WHY の鍵。省ける）
 *       start・end … "HH:MM"。あってもなくてもよい（週の表で使う。時刻のない予定は、その日の「終日」の段に出る）
 *       kaijo … みんなで解こうの回の id（kaijo.html?r=<id>）
 *   hoshitobu-plan:setup … {sids:[受ける科目id], examDate:"2027-01-16"}。前の版の days・reserve が残っていても、そのまま置いておく（消さない）
 *   hoshitobu-plan:fixed … 毎週くり返す固定の予定（学校・塾・通学・部活など）。週の表（yotei.html の「週」）で使う
 *       1件＝{id, title, kind:"school"|"juku"|"commute"|"club"|"other", days:[0〜6], start, end, ex?:{もとの日: {off:true}|{date, start?, end?}}, uid?}
 *       ex … その日だけ消した（off）・その日だけ動かした（date・時刻）例外。uid … Google カレンダーから読みこんだもの（同じものを2回入れない）
 *   hoshitobu-plan:periods … 期間の予定（冬期講習など）。2026-12-03 本人「冬休みの講習とかをまとめて入れられるようにしてもいいかもね」
 *       1件＝{id, title, kind, from:"YYYY-MM-DD", to, days, start, end, ex?, uid?}（ex は固定の予定と同じ。休みの日は {off:true}）
 *   hoshitobu-plan:ui … {noReview:[日曜], view:"day"|"week"|"month", hide:[週の表で隠す色の種類]}
 * 日付は端末の時刻の日付（日本で使われる前提。UTC に直さない）。
 * 過去問の名前・解説動画は kakomon/kakomon-data.js（window.KAKOMON_EXAMS）、みんなで解こうの回は kaijo-data.js（window.KAIJO_ROUNDS）があるときだけ引く。
 */
(function () {
  "use strict";
  var KEY = "hoshitobu-plan:items", SETUP = "hoshitobu-plan:setup";
  var FIXED = "hoshitobu-plan:fixed", UI = "hoshitobu-plan:ui", PERIODS = "hoshitobu-plan:periods";   // 名前は hoshitobu-plan: の頭にそろえる（記録の引き継ぎ hikitsugi.html がこの頭で運ぶ）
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
  // 今週の日曜（週は月曜から数える。今日が日曜なら今日）
  function thisSunday(s) { s = s || today(); var w = wday(s); return w === 0 ? s : addDays(s, 7 - w); }

  // ---- 読み書き（使えない機種・容量いっぱいでも止まらない）
  function readJSON(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v === null ? d : v; } catch (e) { return d; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function changed() { try { window.dispatchEvent(new CustomEvent("hsplan:change")); } catch (e) { /* 古いブラウザ */ } }
  // 端末どうしの同期で、同じ予定が2つの形で残ることがある（両方の端末で日を動かした・片方で「できた」にした）。
  // 日を動かした予定（mvAt あり）が同じ id で2件あれば1件にする：終わったほうを先に、次に、あとで動かしたほう
  function newer(a, b) {
    var da = a.state !== "todo", db = b.state !== "todo";
    if (da !== db) return da ? a : b;
    return String(b.mvAt || "") > String(a.mvAt || "") ? b : a;
  }
  function all() {
    var a = readJSON(KEY, []), at = {}, out = [];
    if (!Array.isArray(a)) return out;
    a.forEach(function (x) {
      if (!x || !x.id || !parse(x.date)) return;
      if (at[x.id] === undefined) { at[x.id] = out.length; out.push(x); }
      else if (x.mvAt || out[at[x.id]].mvAt) out[at[x.id]] = newer(out[at[x.id]], x);
      else out.push(x);   // 日を動かしていないものは、これまでどおり
    });
    return out;
  }
  var TYPE_ORDER = {kakomon: 0, review: 1, nijii: 2, free: 3};
  function saveAll(list) {
    list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (TYPE_ORDER[a.type] || 0) - (TYPE_ORDER[b.type] || 0); });
    var ok = writeJSON(KEY, list); changed(); return ok;
  }
  // なぜ入れたか（省ける。予定のカードに小さく出す）
  var WHY = {mada: "まだ解いていない", weak: "弱い分野がある", minna: "みんなで解く", again: "もう一度"};
  function hm(s) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(s || "") ? s : null; }   // "HH:MM"
  var seq = 0;
  function newId() { return "p" + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6); }
  function make(it) {
    var x = {id: newId(), date: it.date || today(), type: it.type || "free", exam: it.exam || null, q: it.q == null ? null : it.q,
             items: it.items || null, title: String(it.title || "").slice(0, 80), state: "todo", how: it.how || "manual", at: new Date().toISOString()};
    if (it.src) x.src = it.src;
    if (it.kaijo) x.kaijo = it.kaijo;
    if (Array.isArray(it.qs) && it.qs.length) x.qs = it.qs.map(Number);
    if (WHY[it.why]) x.why = it.why;
    if (hm(it.start)) x.start = it.start;     // 時刻は、あってもなくてもよい（週の表で使う。update では消えない）
    if (hm(it.end)) x.end = it.end;
    return x;
  }
  function add(it) { var list = all(), x = make(it); list.push(x); saveAll(list); return x; }
  // まとめて入れる（1回の書きこみで）
  function addMany(arr) { var list = all(), out = arr.map(make); list.push.apply(list, out); saveAll(list); return out; }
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
  // 遅れた予定（今日より前で、まだのもの）。回すのは本人がボタンで（2026-12-03 本人「自分で組んだ方がいい」）
  function late() { var t = today(); return all().filter(function (x) { return x.state === "todo" && x.date < t; }); }

  function setup() {
    var s = readJSON(SETUP, null);
    if (!s || !Array.isArray(s.sids)) return null;
    s.examDate = parse(s.examDate) ? s.examDate : EXAM_DATE;
    return s;
  }
  // 前の版の days・reserve などは消さずに、渡したところだけ書きかえる
  function saveSetup(p) {
    var s = readJSON(SETUP, null) || {};
    Object.keys(p || {}).forEach(function (k) { s[k] = p[k]; });
    if (!Array.isArray(s.sids)) s.sids = [];
    if (!parse(s.examDate)) s.examDate = EXAM_DATE;
    var ok = writeJSON(SETUP, s); changed(); return ok;
  }
  function examDate() { var s = setup(); return s ? s.examDate : EXAM_DATE; }
  function daysLeft() { return diffDays(today(), examDate()); }

  // ---- 過去問の名前（kakomon-data.js があるとき）
  function exams() { return window.KAKOMON_EXAMS || []; }
  function examById(id) { var E = exams(); for (var i = 0; i < E.length; i++) if (E[i].id === id) return E[i]; return null; }
  function examFor(year, kind, sid) { var E = exams(); for (var i = 0; i < E.length; i++) if (E[i].year === year && E[i].kind === kind && E[i].sid === sid) return E[i]; return null; }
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
  function yearTitle(year, kind) { return year + (kind === "追試験" ? " 追試" : " 本試"); }
  // 解き直しの設問の名前（「ア–ウ」など）
  function itemLabels(x) {
    var e = examById(x.exam);
    if (!e || !x.items || !e.items) return [];
    return x.items.map(function (i) { return e.items[i] ? String(e.items[i][1]) : null; }).filter(Boolean);
  }
  // 解き直しの解き始め（2026-12-21 利用者の要望：数学など前の小問とつながる問題は、× の所だけ解き直しにくい）
  // 設問データに中問の区切りが無いので、数学は「× のある中問のはじめから」と言い、ほかは設問を挙げる。過去問演習の画面も同じ文言
  function restartHint(x) {
    if (!x || x.type !== "review") return "";
    var e = examById(x.exam), labs = itemLabels(x);
    if (!labs.length) return x.q != null ? "第" + x.q + "問を最初から" : "";
    if (e && /^math/.test(e.sid || "")) return "解き始め：× のある中問のはじめから（誘導がつながっているため）。× は " + labs.join("・");
    return "解き直す設問：" + labs.join("・");
  }
  function hrefOf(x) {
    if (!x.exam) return null;
    return "kakomon.html?exam=" + encodeURIComponent(x.exam) + (x.type === "review" ? "&fix=1" : "");
  }
  function videoOf(x) {
    var e = examById(x.exam);
    if (!e || !e.videos) return null;
    if (x.q != null && e.videos[x.q]) return e.videos[x.q];
    if (x.qs && x.qs.length && e.videos[x.qs[0]]) return e.videos[x.qs[0]];
    return x.type === "kakomon" ? e.videos["1"] || null : null;
  }
  function minutesOf(x) { var e = examById(x.exam); return e && x.type === "kakomon" ? e.minutes : null; }

  // ---- 解いたことがあるか（過去問演習の記録 kakomon.<試験id>.history が空でない）
  function solved(id) {
    try { var h = JSON.parse(localStorage.getItem("kakomon." + id + ".history") || "[]"); return Array.isArray(h) && h.length > 0; } catch (e) { return false; }
  }

  // ---- みんなで解こうの回（kaijo-data.js があるとき）
  function kaijoOn(date) { var R = window.KAIJO_ROUNDS || []; for (var i = 0; i < R.length; i++) if (R[i].date === date) return R[i]; return null; }
  function kaijoById(id) { var R = window.KAIJO_ROUNDS || []; for (var i = 0; i < R.length; i++) if (R[i].id === id) return R[i]; return null; }

  // 前の版の「自動の割りふり」で入った、今日から先のまだの過去問（予定のページから、まとめて消せるようにする）
  function isOldAuto(x, t) { return x.type === "kakomon" && x.how === "auto" && x.state === "todo" && x.date >= (t || today()); }
  function oldAuto() { var t = today(); return all().filter(function (x) { return isOldAuto(x, t); }); }
  function removeOldAuto() { var t = today(), list = all(), n = list.length; list = list.filter(function (x) { return !isOldAuto(x, t); }); saveAll(list); return n - list.length; }

  // ---- 記録の点数（過去問演習の最後の記録の合計点。なければ null）
  function score(id) {
    try { var h = JSON.parse(localStorage.getItem("kakomon." + id + ".history") || "[]"); var r = Array.isArray(h) && h.length ? h[h.length - 1] : null; return r && typeof r.total === "number" ? r.total : null; } catch (e) { return null; }
  }
  // 共通テストの前日までに残っている日曜の数（今日が日曜なら今日も数える）
  function sundaysLeft() { var n = 0, last = addDays(examDate(), -1); for (var d = thisSunday(); d <= last; d = addDays(d, 7)) n++; return n; }

  /* 平日の復習の下書き（2026-12-03 本人「個人的なお勧めは日曜日に全部解いて、それで復習を平日にすること」）
   *   日曜に過去問を入れた直後に、本人が「並べてみる」を押したときだけ作る。ここでは入れない（画面で × を外してから applyDraft）。
   *   その日曜に入っている過去問の大問（kakomon-data.js の qs）を、科目の順に、月曜から土曜（共通テストの前日まで）へ等しく分ける。
   *   1件＝{date, type:"review", exam, qs:[大問], title}。1日に2つの科目がまたがるときは、科目ごとに別の件にする。 */
  function reviewDraft(sunday) {
    var last = addDays(examDate(), -1), days = [];
    for (var i = 1; i <= 6; i++) { var d = addDays(sunday, i); if (d <= last) days.push(d); }
    var pairs = [];
    onDate(sunday).forEach(function (x) {
      if (x.type !== "kakomon" || x.state === "skip") return;
      var e = examById(x.exam); if (!e) return;
      (e.qs || []).forEach(function (q) { pairs.push({e: e, q: q[0]}); });
    });
    if (!days.length || !pairs.length) return [];
    var out = [], k = 0, base = Math.floor(pairs.length / days.length), extra = pairs.length % days.length;
    days.forEach(function (d, di) {
      var n = base + (di < extra ? 1 : 0), byExam = [];
      for (var j = 0; j < n; j++, k++) {
        var p = pairs[k], g = byExam.filter(function (b) { return b.e === p.e; })[0];
        if (!g) { g = {e: p.e, qs: []}; byExam.push(g); }
        g.qs.push(p.q);
      }
      byExam.forEach(function (g) {
        out.push({date: d, type: "review", exam: g.e.id, qs: g.qs, title: examTitle(g.e) + " 第" + g.qs.join("・") + "問の復習"});
      });
    });
    return out;
  }
  // 下書きから本人が残した分を入れる
  function applyDraft(items) {
    var list = all(), add2 = (items || []).map(function (it) { var o = {}; Object.keys(it).forEach(function (k) { o[k] = it[k]; }); o.how = "osusume"; return make(o); });
    list.push.apply(list, add2); saveAll(list);
    return add2.length;
  }
  // 「平日の復習も並べてみる？」を断った日曜（その週は、もう聞かない）
  function declined(sunday) { var u = readJSON(UI, {}); return !!(u && Array.isArray(u.noReview) && u.noReview.indexOf(sunday) >= 0); }
  function decline(sunday) { var u = readJSON(UI, {}) || {}; u.noReview = (Array.isArray(u.noReview) ? u.noReview : []).filter(function (d) { return d >= today(); }); if (u.noReview.indexOf(sunday) < 0) u.noReview.push(sunday); writeJSON(UI, u); }

  /* 毎週くり返す固定の予定（学校・塾・通学・部活など）。2026-12-03 本人「塾の時間や、学校の時間、通学時間も含めて、Google calendar みたいにやるべき」
   * 時間つきの週の表（yotei.html の「週」）で使う。その週だけ消す・ずらすは ex（例外）に持つ（2026-12-03）。
   *   hoshitobu-plan:fixed … [{id, title, kind:"school"|"juku"|"commute"|"club"|"other", days:[0〜6], start:"HH:MM", end:"HH:MM", ex?, uid?}] */
  var FIXED_KINDS = ["school", "juku", "commute", "club", "other"];
  function cleanEx(ex) {
    var out = {};
    if (ex && typeof ex === "object") Object.keys(ex).forEach(function (d) {
      var v = ex[d];
      if (!parse(d) || !v) return;
      if (v.off) out[d] = {off: true};
      else if (parse(v.date)) { var o = {date: v.date}; if (hm(v.start)) o.start = v.start; if (hm(v.end)) o.end = v.end; out[d] = o; }
    });
    return out;
  }
  function cleanRep(x) {
    var days = [];
    (x.days || []).map(Number).forEach(function (w) { if (w >= 0 && w <= 6 && days.indexOf(w) < 0) days.push(w); });
    days.sort();
    var o = {id: x.id || newId(), title: String(x.title || "").slice(0, 40), kind: FIXED_KINDS.indexOf(x.kind) >= 0 ? x.kind : "other",
             days: days, start: hm(x.start), end: hm(x.end), ex: cleanEx(x.ex)};
    if (x.uid) o.uid = String(x.uid).slice(0, 200);
    return o;
  }
  function fixed() {
    var a = readJSON(FIXED, []);
    return Array.isArray(a) ? a.filter(function (x) { return x && x.id && Array.isArray(x.days); }) : [];
  }
  function saveFixed(list) {
    var ok = writeJSON(FIXED, (list || []).filter(Boolean).map(cleanRep)); changed(); return ok;
  }
  function addFixed(x) { var list = fixed(), y = cleanRep(x); list.push(y); saveFixed(list); return y; }
  function updateFixed(id, patch) { var list = fixed(); list.forEach(function (x) { if (x.id === id) Object.keys(patch).forEach(function (k) { x[k] = patch[k]; }); }); saveFixed(list); }
  function removeFixed(id) { saveFixed(fixed().filter(function (x) { return x.id !== id; })); }

  /* 期間の予定（冬期講習など）。2026-12-03 本人「冬休みの講習とかをまとめて入れられるようにしてもいいかもね」
   *   名前・期間（from〜to）・曜日・時刻を1回入れると、その期間に並ぶ。休みの日は ex[日] = {off:true} で外す */
  function periods() {
    var a = readJSON(PERIODS, []);
    return Array.isArray(a) ? a.filter(function (x) { return x && x.id && Array.isArray(x.days) && parse(x.from) && parse(x.to); }) : [];
  }
  function cleanPeriod(x) {
    var o = cleanRep(x), f = parse(x.from) ? x.from : today(), t = parse(x.to) ? x.to : f;
    o.from = f <= t ? f : t; o.to = f <= t ? t : f;
    return o;
  }
  function savePeriods(list) {
    var ok = writeJSON(PERIODS, (list || []).filter(Boolean).map(cleanPeriod)); changed(); return ok;
  }
  function addPeriod(x) { var list = periods(), y = cleanPeriod(x); list.push(y); savePeriods(list); return y; }
  function updatePeriod(id, patch) { var list = periods(); list.forEach(function (x) { if (x.id === id) Object.keys(patch).forEach(function (k) { x[k] = patch[k]; }); }); savePeriods(list); }
  function removePeriod(id) { savePeriods(periods().filter(function (x) { return x.id !== id; })); }
  // その日だけの例外（which："fixed"｜"period"。v：null で元にもどす／{off:true}／{date, start, end}）
  function setEx(which, id, orig, v) {
    var list = which === "fixed" ? fixed() : periods();
    list.forEach(function (x) {
      if (x.id !== id) return;
      x.ex = x.ex || {};
      if (v) x.ex[orig] = v; else delete x.ex[orig];
    });
    if (which === "fixed") saveFixed(list); else savePeriods(list);
  }

  // ---- 色の種類（週の表の帯の色・色の一覧の並び。2026-12-03）
  var CATS = [["school", "学校"], ["juku", "塾・講習"], ["commute", "通学"], ["club", "部活"],
              ["kakomon", "共テの過去問"], ["review", "復習"], ["nijii", "二次の対策"], ["free", "そのほか"]];
  var KIND_NAME = {school: "学校", juku: "塾・講習", commute: "通学", club: "部活", other: "そのほか"};
  function catOfItem(x) { return TYPE_ORDER[x.type] != null ? x.type : "free"; }
  function catOfKind(k) { return KIND_NAME[k] && k !== "other" ? k : "free"; }

  // ---- 時刻（"HH:MM" ⇔ 分）
  function mins(s) { var m = /^(\d\d):(\d\d)$/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; }
  function fromMins(n) { n = Math.max(0, Math.min(n, 23 * 60 + 59)); return pad(Math.floor(n / 60)) + ":" + pad(n % 60); }
  function hmText(s) { var n = mins(s); return n == null ? "" : Math.floor(n / 60) + ":" + pad(n % 60); }   // 表に出す形（8:30）
  // 終わりの分（終わりがなければ1時間、始まりより前なら24時まで）
  function endMins(s, e) { var a = mins(s), b = mins(e); if (a == null) return null; if (b == null) return Math.min(a + 60, 1440); return b <= a ? 1440 : b; }

  /* 表に出す1件（予定・毎週の予定・期間の予定を同じ形に）。a〜b の日（"YYYY-MM-DD"）の分
   *   {key, src:"item"|"fixed"|"period", id, date, orig?, start, end, title, cat, state?, moved?, item?, rep?} */
  function repOcc(x, src, a, b, out) {
    var lo = a, hi = b, ex = x.ex || {};
    if (src === "period") { if (x.from > lo) lo = x.from; if (x.to < hi) hi = x.to; }
    for (var d = lo; d <= hi; d = addDays(d, 1)) {
      if (x.days.indexOf(wday(d)) < 0) continue;
      var e = ex[d];
      if (e && (e.off || e.date)) continue;   // その日だけ消した日・動かした日（動かした先は下で出す）
      out.push(occ(x, src, d, d, x.start, x.end, false));
    }
    Object.keys(ex).forEach(function (o) {
      var e = ex[o];
      if (!e || !e.date || e.date < a || e.date > b || !parse(o) || x.days.indexOf(wday(o)) < 0) return;
      if (src === "period" && (o < x.from || o > x.to)) return;
      out.push(occ(x, src, e.date, o, e.start || x.start, e.end || x.end, true));
    });
  }
  function occ(x, src, date, orig, s, e, moved) {
    return {key: (src === "fixed" ? "f:" : "p:") + x.id + ":" + orig, src: src, id: x.id, date: date, orig: orig,
            start: hm(s), end: hm(e), title: x.title || KIND_NAME[x.kind] || "予定", cat: catOfKind(x.kind), moved: moved, rep: x};
  }
  function itemOcc(x) {
    return {key: "i:" + x.id, src: "item", id: x.id, date: x.date, start: hm(x.start), end: hm(x.end), title: x.title, cat: catOfItem(x), state: x.state, item: x};
  }
  function occurrences(a, b) {
    var out = [];
    all().forEach(function (x) { if (x.date >= a && x.date <= b) out.push(itemOcc(x)); });
    fixed().forEach(function (x) { repOcc(x, "fixed", a, b, out); });
    periods().forEach(function (x) { repOcc(x, "period", a, b, out); });
    return out;
  }
  // 週の時間の内訳（月曜から7日。時刻のある予定だけ。見送ったものは数えない）。2026-12-03 共テと二次のつり合いを自分で見て決めるため
  function weekMinutes(monday) {
    var r = {kakomon: 0, review: 0, nijii: 0}, sun = addDays(monday, 6);
    all().forEach(function (x) {
      if (x.date < monday || x.date > sun || x.state === "skip" || !hm(x.start) || r[x.type] == null) return;
      r[x.type] += endMins(x.start, x.end) - mins(x.start);
    });
    return r;
  }
  function mondayOf(s) { return addDays(s, -((wday(s) + 6) % 7)); }

  // ---- Google カレンダーへ（ログインなし。Google カレンダーの「予定を作る」画面へのリンク）。2026-12-03 本人「1段目がいい」
  var SITE = "https://hoshitobu.github.io/hoshitobu-survey/";
  var BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  function dts(d, n) { return n >= 1440 ? addDays(d, 1).replace(/-/g, "") + "T000000" : d.replace(/-/g, "") + "T" + fromMins(n).replace(":", "") + "00"; }
  function dd(d) { return d.replace(/-/g, ""); }
  // 予定の説明（過去問のページと解説動画）
  function detailsOf(x) {
    var L = [], href = hrefOf(x), vid = videoOf(x), rh = restartHint(x);
    if (rh) L.push(rh);
    if (href) L.push((x.type === "review" ? "解き直す：" : "解く：") + SITE + href);
    if (vid) L.push("解説動画：" + vid);
    L.push("星飛ぶの勉強部屋の予定から：" + SITE + "yotei.html");
    return L.join("\n");
  }
  // くり返しの最初の日（今日から先。期間の予定は期間の中）
  function firstDay(rep, src) {
    var d = today();
    if (src === "period" && rep.from > d) d = rep.from;
    for (var i = 0; i < 7; i++, d = addDays(d, 1)) {
      if (src === "period" && d > rep.to) return null;
      if (rep.days.indexOf(wday(d)) >= 0) return d;
    }
    return null;
  }
  // UNTIL（期間の最後の日の終わり。時刻つきは UTC で書く決まり：日本時間の 23:59:59 ＝ 同じ日の 14:59:59Z）
  function untilOf(rep) { return rep.start ? dd(rep.to) + "T145959Z" : dd(rep.to); }
  function rruleOf(rep, src) {
    return "FREQ=WEEKLY;BYDAY=" + rep.days.map(function (w) { return BYDAY[w]; }).join(",") + (src === "period" ? ";UNTIL=" + untilOf(rep) : "");
  }
  function gcalLink(title, d, s, e, details, rule) {
    var q = ["action=TEMPLATE", "text=" + encodeURIComponent(title || "予定")];
    if (hm(s)) q.push("dates=" + dts(d, mins(s)) + "/" + dts(d, endMins(s, e)), "ctz=Asia%2FTokyo");
    else q.push("dates=" + dd(d) + "/" + dd(addDays(d, 1)));
    if (rule) q.push("recur=" + encodeURIComponent("RRULE:" + rule));
    if (details) q.push("details=" + encodeURIComponent(details));
    return "https://calendar.google.com/calendar/render?" + q.join("&");
  }
  function gcalItem(x) { return gcalLink(x.title, x.date, x.start, x.end, detailsOf(x)); }
  // 毎週の予定・期間の予定は、くり返しのまま入れる（その日だけの例外は入らない）
  function gcalRep(rep, src) {
    var d = firstDay(rep, src);
    return d ? gcalLink(rep.title || KIND_NAME[rep.kind], d, rep.start, rep.end, "", rruleOf(rep, src)) : null;
  }

  // ---- 画面の覚え（表示の切りかえ・隠す色。hoshitobu-plan:ui）
  function ui() { var u = readJSON(UI, {}); return u && typeof u === "object" ? u : {}; }
  function saveUi(p) { var u = ui(); Object.keys(p || {}).forEach(function (k) { u[k] = p[k]; }); writeJSON(UI, u); }

  // 前の版の「遅れた予定を予備の曜日へまとめて回す」は 2026-12-03 にやめた（本人が「別の日へ」「今週の日曜へ」で動かす）。
  // 古いページ（キャッシュに残ったトップなど）が呼んでも止まらないよう、名前だけ残す。何も動かさない
  function rollOver() { return {n: 0, to: null}; }

  /* ---- やっていない解き直し・復習を、本人がボタンを押したときだけ動かす（2026-12-28 利用者の要望）
   *   planReviews は計画を作るだけ。applyReviews で入れ、undoReviews で戻す。
   *   同じ大問の解き直し（1・3・7・14日後）は、先の回を動かした日数だけ後ろの回もずらす。同じ日に2回にしない。
   *   共通テストの前日までに入らない回は外す（after が null）。
   *   o … {mode:"today"}（今日に移す）／{mode:"spread"}（1日2件まで）／{mode:"delete"}／{mode:"one", id, date}
   *   戻り値 [{before: もとの1件, after: {date}|null}] */
  var PER_DAY = 2;
  function lateReviews() { return late().filter(function (x) { return x.type === "review"; }); }
  function chainKey(x) { return x.how === "auto" && x.q != null ? x.exam + "|" + x.q : x.id; }
  function byOrder(a, b) {
    var p = a.date + "|" + (a.at || "") + "|" + a.id, q = b.date + "|" + (b.at || "") + "|" + b.id;
    return p < q ? -1 : p > q ? 1 : 0;
  }
  function change(x, date) { return {before: JSON.parse(JSON.stringify(x)), after: date ? {date: date} : null}; }
  // chain の先頭を d へ。後ろの回は同じ日数だけずらす
  function shiftChain(chain, d, last, out) {
    var delta = diffDays(chain[0].date, d), dates = [d], i;
    var keep = Math.max(1, Math.min(chain.length, diffDays(d, last) + 1));
    for (i = 1; i < keep; i++) {
      var w = addDays(chain[i].date, delta), lo = addDays(dates[i - 1], 1);
      dates.push(w > lo ? w : lo);
    }
    for (i = keep - 1; i >= 1; i--) {
      var hi = i === keep - 1 ? last : addDays(dates[i + 1], -1);
      if (dates[i] > hi) dates[i] = hi;
    }
    chain.forEach(function (x, j) {
      if (j >= keep) out.push(change(x, null));
      else if (dates[j] !== x.date) out.push(change(x, dates[j]));
    });
  }
  // 1日 PER_DAY 件まで。日が足りないときだけ、少ない日に重ねる
  function spread(chains, t, last, out) {
    var count = {};
    var Q = chains.map(function (c) { return {c: c, i: 0, want: t, min: t}; });
    function free(d) { return (count[d] || 0) < PER_DAY; }
    while (Q.length) {
      Q.sort(function (a, b) { return a.want < b.want ? -1 : a.want > b.want ? 1 : a.i - b.i || byOrder(a.c[0], b.c[0]); });
      var e = Q.shift(), x = e.c[e.i];
      if (e.min > last) { e.c.slice(e.i).forEach(function (y) { out.push(change(y, null)); }); continue; }
      var room = addDays(last, -(e.c.length - 1 - e.i));   // 後ろの回の分を残す
      if (room < e.min) room = e.min;
      var want = e.want < room ? e.want : room;
      if (want < e.min) want = e.min;
      var d = null, k;
      for (k = want; k <= room && !d; k = addDays(k, 1)) if (free(k)) d = k;
      for (k = addDays(want, -1); k >= e.min && !d; k = addDays(k, -1)) if (free(k)) d = k;
      if (!d) for (k = room; k >= e.min; k = addDays(k, -1)) if (!d || (count[k] || 0) < (count[d] || 0)) d = k;
      count[d] = (count[d] || 0) + 1;
      if (d !== x.date) out.push(change(x, d));
      if (e.i + 1 < e.c.length) {
        var gap = Math.max(1, diffDays(x.date, e.c[e.i + 1].date));
        Q.push({c: e.c, i: e.i + 1, want: addDays(d, gap), min: addDays(d, 1)});
      }
    }
  }
  function planReviews(o) {
    var t = today(), last = addDays(examDate(), -1), out = [];
    if (o.mode === "delete") return lateReviews().map(function (x) { return change(x, null); });
    var todo = all().filter(function (x) { return x.type === "review" && x.state === "todo"; }).sort(byOrder);
    var chains = {}, keys = [];
    todo.forEach(function (x) { var k = chainKey(x); if (!chains[k]) { chains[k] = []; keys.push(k); } chains[k].push(x); });
    if (o.mode === "one") {
      var x = todo.filter(function (y) { return y.id === o.id; })[0];
      if (!x || !parse(o.date) || o.date > last || o.date === x.date) return out;
      if (o.date < x.date) return [change(x, o.date)];   // 前の日へ移すときは、その1件だけ
      var c = chains[chainKey(x)];
      shiftChain(c.slice(c.indexOf(x)), o.date, last, out);
      return out;
    }
    if (t > last) return out;
    var lates = keys.map(function (k) { return chains[k]; }).filter(function (c2) { return c2[0].date < t; });
    if (o.mode === "spread") spread(lates, t, last, out);
    else lates.forEach(function (c3) { shiftChain(c3, t, last, out); });
    return out;
  }
  function applyReviews(changes) {
    if (!changes.length) return;
    var now = new Date().toISOString(), by = {};
    changes.forEach(function (c) { by[c.before.id] = c; });
    saveAll(all().filter(function (x) { var c = by[x.id]; return !c || c.after; }).map(function (x) {
      var c = by[x.id];
      if (c) { x.from = x.from || x.date; x.date = c.after.date; x.mvAt = now; }
      return x;
    }));
  }
  // 戻すのは、動かしたあと手を付けていないものと、消えたままのものだけ
  function undoReviews(changes) {
    var list = all(), now = new Date().toISOString(), by = {};
    list.forEach(function (x) { by[x.id] = x; });
    changes.forEach(function (c) {
      var x = by[c.before.id], b = JSON.parse(JSON.stringify(c.before));
      if (!c.after) { if (!x) { b.mvAt = now; list.push(b); } return; }
      if (!x || x.state !== "todo" || x.date !== c.after.date) return;
      x.date = b.date; if (b.from) x.from = b.from; else delete x.from;
      x.mvAt = now;
    });
    saveAll(list);
  }

  /* ---- 予定をまとめて消す（2026-12-29 利用者の要望「一気に予定を削除できる機能が欲しい」）
   *   bulk(o) … 消す候補を種類ごとに分ける。o ＝ {from, to}（"YYYY-MM-DD"。省くと限りなし）
   *   戻り値 {kakomon, review, nijii, free（まだの予定）, done（できた予定など）, fixed, periods}。fixed・periods は日の範囲を見ず、まるごと
   *   removeBulk(list) … list ＝ {items, fixed, periods} を消す。restoreBulk(list) … 消えたままのものだけ戻す */
  function bulk(o) {
    o = o || {};
    var g = {kakomon: [], review: [], nijii: [], free: [], done: [], fixed: fixed(), periods: periods()};
    all().forEach(function (x) {
      if ((o.from && x.date < o.from) || (o.to && x.date > o.to)) return;
      (x.state !== "todo" ? g.done : g[x.type] && x.type !== "done" ? g[x.type] : g.free).push(x);
    });
    return g;
  }
  function without(list, gone) { var by = {}; (gone || []).forEach(function (x) { by[x.id] = 1; }); return list.filter(function (x) { return !by[x.id]; }); }
  function removeBulk(b) {
    if (b.items && b.items.length) saveAll(without(all(), b.items));
    if (b.fixed && b.fixed.length) saveFixed(without(fixed(), b.fixed));
    if (b.periods && b.periods.length) savePeriods(without(periods(), b.periods));
  }
  function restoreBulk(b) {
    var a = all(), f = fixed(), p = periods();
    if (b.items && b.items.length) saveAll(a.concat(without(b.items, a)));
    if (b.fixed && b.fixed.length) saveFixed(f.concat(without(b.fixed, f)));
    if (b.periods && b.periods.length) savePeriods(p.concat(without(b.periods, p)));
  }

  // 今日の予定（まだのもの。過去問 → 解き直し・復習 → 二次の対策 → そのほかの順）
  function todayTodo(max) {
    var t = today();
    var a = all().filter(function (x) { return x.date === t && x.state === "todo"; });
    return max ? a.slice(0, max) : a;
  }

  /* 過去問演習で記録を保存したとき（kakomon-core.js から呼ぶ）。
   *   1. その試験の今日以前の過去問の予定（まだのもの）を「できた」にする。前の版の自動で入れた先の予定も（前倒しで解いた）
   *   2. 今日以前の、その試験の解き直しの予定で、今回 ○× をつけた大問のものも「できた」にする。
   *      大問をいくつか決めた復習（qs）は、そのどれかに ○× をつけたら。大問を決めていない復習は、その試験を記録したら「できた」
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
      // まぐれで正解した設問（rec.luck。点数は ○ として数える）も、× と同じく解き直しに入れる（2026-12-21 利用者の要望）
      if (rec.marks[i] === "x" || (rec.luck && rec.luck[i])) (wrong[it[0]] = wrong[it[0]] || []).push(+i);
    });
    if (exam.mode === "sections" || !items.length) {
      (rec.per || []).forEach(function (p) { if (p.done) { markedQ[p.q] = true; if (p.max && p.got < p.max) wrong[p.q] = []; } });
    }
    list.forEach(function (x) {
      if (x.exam !== exam.id || x.state !== "todo") return;
      if (x.type === "kakomon" && (x.date <= t || x.how === "auto")) { x.state = "done"; x.doneAt = rec.at; done++; }
      else if (x.type === "review" && x.date <= t && (markedQ[x.q] || (x.qs && x.qs.some(function (q) { return markedQ[q]; })) || (x.q == null && !x.qs))) { x.state = "done"; x.doneAt = rec.at; done++; }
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

  /* ---- カレンダーのファイル（.ics）に書き出す。2026-12-03 時刻つき・毎週の予定・期間の予定も書けるように直した
   *   list … 予定（items）。opt.reps … 毎週の予定・期間の予定も入れる（Google カレンダーから読みこんだもの uid つきは、同じものが2つにならないよう入れない）
   *   時刻つきは Asia/Tokyo の時刻で書く（VTIMEZONE をつける）。時刻のない予定は終日 */
  function icsEsc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  // 1行75オクテットで折り返す（続きの行は空白1つで始める）。日本語は1文字3オクテット
  function fold(line) {
    var out = [], cur = "", n = 0;
    for (var i = 0; i < line.length; i++) {
      var c = line.charCodeAt(i), ch = line[i], b = c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < line.length) { ch += line[++i]; b = 4; }
      if (n + b > 75) { out.push(cur); cur = " "; n = 1; }
      cur += ch; n += b;
    }
    out.push(cur);
    return out.join("\r\n");
  }
  function icsTime(prop, d, n) { return n == null ? prop + ";VALUE=DATE:" + dd(d) : prop + ";TZID=Asia/Tokyo:" + dts(d, n); }
  function icsEvent(L, stamp, uid, title, d, s, e, more) {
    L.push("BEGIN:VEVENT", "UID:" + uid + "@hoshitobu-yotei", "DTSTAMP:" + stamp);
    if (hm(s)) {
      var en = endMins(s, e);
      L.push(icsTime("DTSTART", d, mins(s)), en >= 1440 ? "DTEND;TZID=Asia/Tokyo:" + dts(d, 1440) : icsTime("DTEND", d, en));
    } else {
      L.push("DTSTART;VALUE=DATE:" + dd(d), "DTEND;VALUE=DATE:" + dd(addDays(d, 1)));
    }
    L.push("SUMMARY:" + icsEsc(title || "予定"));
    (more || []).forEach(function (m) { L.push(m); });
    L.push("END:VEVENT");
  }
  function toICS(list, base, opt) {
    opt = opt || {};
    var stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//hoshitobu//yotei//JA", "CALSCALE:GREGORIAN", "X-WR-CALNAME:共通テストの予定", "X-WR-TIMEZONE:Asia/Tokyo",
             "BEGIN:VTIMEZONE", "TZID:Asia/Tokyo", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:JST", "END:STANDARD", "END:VTIMEZONE"];
    list.forEach(function (x) {
      var href = hrefOf(x), more = ["DESCRIPTION:" + icsEsc(detailsOf(x))];
      if (href) more.push("URL:" + SITE + href);
      if (!hm(x.start)) more.push("TRANSP:TRANSPARENT");
      icsEvent(L, stamp, x.id, x.title, x.date, x.start, x.end, more);
    });
    if (opt.reps) {
      var t = today();
      [["fixed", fixed()], ["period", periods()]].forEach(function (pair) {
        pair[1].forEach(function (rep) {
          if (rep.uid || !rep.days.length) return;
          var d = firstDay(rep, pair[0]);
          if (!d) return;
          var more = ["RRULE:" + rruleOf(rep, pair[0])], ex = rep.ex || {};
          Object.keys(ex).sort().forEach(function (o) {
            if (o < d || rep.days.indexOf(wday(o)) < 0) return;
            more.push(icsTime("EXDATE", o, hm(rep.start) ? mins(rep.start) : null));
          });
          icsEvent(L, stamp, rep.id, rep.title || KIND_NAME[rep.kind], d, rep.start, rep.end, more);
          // その日だけ動かした分は、別の予定として書く
          Object.keys(ex).forEach(function (o) {
            var e = ex[o];
            if (e && e.date && e.date >= t) icsEvent(L, stamp, rep.id + "-" + dd(o), rep.title || KIND_NAME[rep.kind], e.date, e.start || rep.start, e.end || rep.end);
          });
        });
      });
    }
    L.push("END:VCALENDAR");
    return L.map(fold).join("\r\n") + "\r\n";
  }

  /* ---- カレンダーのファイル（.ics）を読む（Google カレンダーから書き出したもの）。2026-12-03
   *   読むのはこのページの中だけ。どこにも送らない。
   *   読む：VEVENT の DTSTART・DTEND・SUMMARY・UID・RRULE（WEEKLY の BYDAY・UNTIL・COUNT、DAILY）・EXDATE・RECURRENCE-ID・STATUS
   *   戻り値：{rows:[{uid, title, as:"fixed"|"period", days, start, end, from?, to?, ex, kind, note?}], skip:{past, cancelled, other}}
   *     くり返しで終わりのないもの → 毎週の予定（fixed）。終わりのあるくり返し・1回だけの予定 → 期間の予定（period） */
  function icsUnesc(s) { return String(s).replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1"); }
  // 値の日付と時刻（Z つきは日本時間に直す。TZID つき・何もないものは、そのまま日本の時刻として読む）
  function icsWhen(v) {
    var m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(String(v || "").trim());
    if (!m) return null;
    if (!m[4]) return {date: m[1] + "-" + m[2] + "-" + m[3], time: null};
    if (m[7]) {
      var u = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 9, +m[5]));
      return {date: u.getUTCFullYear() + "-" + pad(u.getUTCMonth() + 1) + "-" + pad(u.getUTCDate()), time: pad(u.getUTCHours()) + ":" + pad(u.getUTCMinutes())};
    }
    return {date: m[1] + "-" + m[2] + "-" + m[3], time: m[4] + ":" + m[5]};
  }
  function guessKind(t) {
    t = String(t || "");
    if (/通学|登校|下校|電車|バス/.test(t)) return "commute";
    if (/塾|講習|予備校|ゼミ|講座|模試/.test(t)) return "juku";
    if (/部活|練習|試合|大会/.test(t)) return "club";
    if (/学校|授業|高校|ホームルーム|補習/.test(t)) return "school";
    return "other";
  }
  function parseICS(text) {
    var lines = String(text || "").replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
    var evs = [], cur = null;
    lines.forEach(function (ln) {
      if (ln === "BEGIN:VEVENT") { cur = {ex: []}; return; }
      if (ln === "END:VEVENT") { if (cur) evs.push(cur); cur = null; return; }
      if (!cur) return;
      var i = ln.indexOf(":"); if (i < 0) return;
      var head = ln.slice(0, i), val = ln.slice(i + 1), name = head.split(";")[0].toUpperCase();
      if (name === "DTSTART" || name === "DTEND" || name === "RECURRENCE-ID") cur[name] = icsWhen(val);
      else if (name === "SUMMARY") cur.title = icsUnesc(val).trim().slice(0, 40);
      else if (name === "UID") cur.uid = val.trim();
      else if (name === "RRULE") cur.rrule = val.trim();
      else if (name === "STATUS") cur.status = val.trim().toUpperCase();
      else if (name === "EXDATE") val.split(",").forEach(function (v) { var w = icsWhen(v); if (w) cur.ex.push(w.date); });
    });
    var t = today(), rows = [], skip = {past: 0, cancelled: 0, other: 0}, byUid = {};
    var overrides = evs.filter(function (e) { return e["RECURRENCE-ID"]; });
    evs.forEach(function (e) {
      if (e["RECURRENCE-ID"]) return;
      if (e.status === "CANCELLED") { skip.cancelled++; return; }
      var s = e.DTSTART; if (!s) { skip.other++; return; }
      var en = e.DTEND, start = s.time, end = en && en.time ? en.time : null;
      if (start && en && en.date !== s.date) end = en.date > s.date ? "23:59" : null;   // 日をまたぐ予定は、その日の終わりまで
      var row = {uid: e.uid || null, title: e.title || "予定", start: start, end: end, ex: {}, kind: guessKind(e.title)};
      e.ex.forEach(function (d) { row.ex[d] = {off: true}; });
      var r = {};
      (e.rrule || "").split(";").forEach(function (p) { var kv = p.split("="); if (kv[0]) r[kv[0].toUpperCase()] = kv[1] || ""; });
      var freq = r.FREQ, iv = +(r.INTERVAL || 1);
      if (e.rrule && (freq === "WEEKLY" || freq === "DAILY") && iv === 1) {
        var days = freq === "DAILY" ? [0, 1, 2, 3, 4, 5, 6]
          : (r.BYDAY ? r.BYDAY.split(",").map(function (b) { return BYDAY.indexOf(b.replace(/^[+-]?\d+/, "").toUpperCase()); }).filter(function (w) { return w >= 0; }) : [wday(s.date)]);
        row.days = days;
        var until = r.UNTIL ? icsWhen(r.UNTIL) : null, to = until ? until.date : null;
        if (!to && r.COUNT) {   // 回数で終わるくり返しは、最後の日を数えて出す
          var n = +r.COUNT, d = s.date;
          for (var k = 0; k < 3700 && n > 0; k++, d = addDays(d, 1)) if (days.indexOf(wday(d)) >= 0) { n--; if (!n) to = d; }
        }
        if (to) { row.as = "period"; row.from = s.date; row.to = to; if (to < t) { skip.past++; return; } }
        else row.as = "fixed";
      } else {
        // 1回だけの予定（終日で何日かにまたがるものは、その日数の期間）。読めない形のくり返しは、最初の1回だけ
        if (e.rrule) row.note = "くり返しの形が読めないため、最初の1回だけ入れます";
        var last = s.date;
        if (!start && en && en.date > s.date) last = addDays(en.date, -1);
        row.as = "period"; row.from = s.date; row.to = last;
        row.days = last === s.date ? [wday(s.date)] : [0, 1, 2, 3, 4, 5, 6];
        if (last < t) { skip.past++; return; }
      }
      if (row.uid) byUid[row.uid] = row;
      rows.push(row);
    });
    // その回だけ動かした・消した分（RECURRENCE-ID）は、もとの予定の例外にする
    overrides.forEach(function (e) {
      var row = e.uid && byUid[e.uid], o = e["RECURRENCE-ID"];
      if (!row || !row.days || !o) return;
      if (e.status === "CANCELLED") row.ex[o.date] = {off: true};
      else if (e.DTSTART) row.ex[o.date] = {date: e.DTSTART.date, start: e.DTSTART.time || row.start, end: (e.DTEND && e.DTEND.time) || row.end};
    });
    return {rows: rows, skip: skip};
  }

  window.HSPlan = {
    KEY: KEY, SETUP_KEY: SETUP, FIXED_KEY: FIXED, EXAM_DATE: EXAM_DATE, REVIEW_DAYS: REVIEW_DAYS, WD: WD, WHY: WHY,
    today: today, addDays: addDays, diffDays: diffDays, wday: wday, md: md, parse: parse, ymd: ymd, thisSunday: thisSunday, sundaysLeft: sundaysLeft,
    all: all, add: add, addMany: addMany, update: update, remove: remove, move: move, onDate: onDate, late: late,
    setup: setup, saveSetup: saveSetup, examDate: examDate, daysLeft: daysLeft,
    examById: examById, examFor: examFor, examTitle: examTitle, yearTitle: yearTitle, subjName: subjName, itemLabels: itemLabels, restartHint: restartHint,
    hrefOf: hrefOf, videoOf: videoOf, minutesOf: minutesOf, solved: solved, score: score, kaijoOn: kaijoOn, kaijoById: kaijoById,
    oldAuto: oldAuto, removeOldAuto: removeOldAuto, reviewDraft: reviewDraft, applyDraft: applyDraft, declined: declined, decline: decline,
    fixed: fixed, saveFixed: saveFixed, addFixed: addFixed, updateFixed: updateFixed, removeFixed: removeFixed,
    PERIODS_KEY: PERIODS, periods: periods, savePeriods: savePeriods, addPeriod: addPeriod, updatePeriod: updatePeriod, removePeriod: removePeriod, setEx: setEx,
    CATS: CATS, KIND_NAME: KIND_NAME, catOfItem: catOfItem, catOfKind: catOfKind, hm: hm, mins: mins, fromMins: fromMins, hmText: hmText, endMins: endMins,
    occurrences: occurrences, itemOcc: itemOcc, weekMinutes: weekMinutes, mondayOf: mondayOf, firstDay: firstDay,
    gcalItem: gcalItem, gcalRep: gcalRep, ui: ui, saveUi: saveUi, parseICS: parseICS, guessKind: guessKind,
    rollOver: rollOver, todayTodo: todayTodo, lateReviews: lateReviews, planReviews: planReviews, applyReviews: applyReviews, undoReviews: undoReviews, bulk: bulk, removeBulk: removeBulk, restoreBulk: restoreBulk, onRecord: onRecord, toICS: toICS
  };
})();
