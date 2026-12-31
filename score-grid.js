/* 点数のマス目（行＝試験、列＝科目）。入れたマスをまとめて点数集計に送り、サイト内の平均・全国平均を見られる。
 *
 *   <link rel="stylesheet" href="score-grid.css">
 *   <script src="app-config.js"></script>        … window.surveyApi / SURVEY_API_URL（集計サーバーの場所）
 *   <script src="national-stats.js"></script>    … window.NATIONAL_STATS（全国平均。なくても動く）
 *   <script src="score-grid.js"></script>
 *   <div data-score-grid></div>                              … 表と科目を選べる全体のマス目
 *   <div data-score-grid data-books="honshi2025,tsuishi2025" data-subjects="chem"></div>   … 行・列を固定（選ぶ欄は出ない）
 *
 * 属性: data-books=問題集の id（カンマ区切り。行になる。予想問題集は第1回〜の行に展開）/ data-subjects=科目の id（列）/ data-avg="1"|"0"（平均の表示の初期値）
 * 解いた日・現役と浪人（2026-12-29 持ち主）：config に solvedDate / grades があるときだけ欄を出し、rows の month と grade を送る。まとめて直すのは kaita.js。
 * JS: ScoreGrid.mount(el, {books, subjects, avg}) / ScoreGrid.refresh()（この端末の「送った記録」を読み直して描き直す）
 * 大問ごと（2026-12-28 利用者の要望）：マスを押すと下に「大問ごとに入れる」が出る。大問の合計がマスに入り、送る行に sections が付く（quick-entry.js と同じ形）。
 * kakomon.html に依存しない。「はじめに」へのリンクは、このスクリプト自身の場所から見た kakomon.html?view=quick。
 */
(function () {
  "use strict";
  var SRC = (document.currentScript && document.currentScript.src) || "";
  function near(path) { try { return new URL(path, SRC || location.href).href; } catch (e) { return path; } }
  var INTRO_URL = near("kakomon.html?view=quick");
  var RESULTS_URL = near("results.html#mine");
  // 類題演習（2026-11-24 から数学ⅠAの図形だけ公開）。数学ⅠAの本試験の点数を送った人にだけ案内する
  var RUIDAI_URL = near("ruidai/index.html");
  function ruidaiLine() {
    var p = document.createElement("p"); p.className = "sg-note sg-ruidai";
    var a = document.createElement("a"); a.href = RUIDAI_URL; a.textContent = "類題演習へ →";
    p.append("数学ⅠAの図形は、テーマごとに同じ型の問題を解けます。"); p.append(a);
    return p;
  }

  var CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
  var COOLDOWN = 31;       // 続けて送るときの間隔（秒）。サーバーの既定は30秒
  var MIN_FILL_MS = 3500;  // サーバーは開いてすぐの送信を受け付けない

  // ---- この端末の保存（quick-entry.js と同じキー）
  var P = "hoshitobu-survey:";
  var sget = function (k) { try { return localStorage.getItem(P + k); } catch (e) { return null; } };
  var sset = function (k, v) { try { localStorage.setItem(P + k, v); } catch (e) { /* 保存できなくても使える */ } };
  var lget = function (k) { try { return localStorage.getItem("hoshitobu-link:" + k); } catch (e) { return null; } };
  var lset = function (k, v) { try { localStorage.setItem("hoshitobu-link:" + k, v); } catch (e) { /* 保存できなくても使える */ } };
  var KAITA_URL = near("kakomon.html?view=quick#kaita");
  function jstDay(t) { return new Date(t + 9 * 3600000).toISOString().slice(0, 10); }   // 日本時間の日付
  function minDay(cfg) { return cfg.limits && cfg.limits.minMonth ? cfg.limits.minMonth + "-01" : "2000-01-01"; }
  function dayOk(cfg, d) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= minDay(cfg) && d <= jstDay(Date.now()); }
  function mineChanged() { try { window.dispatchEvent(new Event("hoshitobu-mine")); } catch (e) { /* 古いブラウザ */ } }

  function newCode() {
    var a = new Uint32Array(6);
    crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (x) { return CODE_CHARS[x % CODE_CHARS.length]; }).join("");
  }

  // ---- 集計サーバー
  function apiGet(action) {
    if (window.surveyApi) return window.surveyApi.get(action);
    var url = window.SURVEY_API_URL || "/api";
    return fetch(url + (url.indexOf("?") >= 0 ? "&" : "?") + "action=" + action).then(function (r) { return r.json(); });
  }
  function apiPost(body) {
    if (window.surveyApi) return window.surveyApi.post(body);
    return fetch(window.SURVEY_API_URL || "/api", {
      method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body),
    }).then(function (r) { return r.json(); });
  }
  var CFGP = null, STATSP = null;
  function getConfig() {
    // 先に config.json（10分ごとに書き出している。速い）、無い・読めないときは集計サーバー
    if (!CFGP) CFGP = fetch(new URL("config.json", SRC || location.href).href, {cache: "no-cache"})
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (c) { return c && c.ok ? c : apiGet("config"); })
      .then(function (c) { if (!c.ok) throw new Error(c.error || "config"); return c; })
      .catch(function (e) { CFGP = null; throw e; });
    return CFGP;
  }
  // 集計：送った直後（fresh）は集計サーバーから最新を。それ以外は先に stats.json（10分ごとに書き出している。速い）を読み、
  // 無い・読めない・30分より古い（10分ごとの自動の更新が止まっている、またはしばらく新しい点数がない）・この端末がそのあとに点数を送っているときは集計サーバーへ
  function sentAtLocal() {
    var t = 0;
    ["hoshitobu-survey:mine", "hoshitobu-link:mine"].forEach(function (k) {
      try { JSON.parse(localStorage.getItem(k) || "[]").forEach(function (m) { t = Math.max(t, Date.parse(m && m.at) || 0); }); } catch (e) { /* 読めなくてもよい */ }
    });
    try { t = Math.max(t, Number(localStorage.getItem("hoshitobu-survey:wdAt")) || 0); } catch (e) { /* 取り消した時刻。このあとは集計サーバーから最新を読む */ }
    return t;
  }
  function getStats(fresh) {
    if (fresh || !STATSP) {
      var server = function () { return apiGet("stats").then(function (s) { if (!s.ok) throw new Error(s.error || "stats"); return s; }); };
      STATSP = (fresh ? server() : fetch(new URL("stats.json", SRC || location.href).href, {cache: "no-cache"})
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; })
        .then(function (s) { return s && s.ok && Date.now() - Date.parse(s.generatedAt) < 30 * 60 * 1000 && !(sentAtLocal() > Date.parse(s.generatedAt)) ? s : server(); }))
        .catch(function (e) { STATSP = null; throw e; });
    }
    return STATSP;
  }

  // ---- 科目・問題集の決まり（Code.gs と同じ）
  function maxOf(s, book) { return book && book.max && book.max[s.id] !== undefined ? book.max[s.id] : s.max; }
  function excluded(s, book, round) {
    if (book && round && book.roundCount && (book.roundsBy || book.group === "予想問題パック") && round > ((book.roundsBy || {})[s.id] || book.roundCount)) return true;   // その科目に無い回
    return !!(book && book.exclude && book.exclude.indexOf(s.id) >= 0);
  }
  var SHORT = {kokugo: "国語", eng_r: "英R", eng_l: "英L", math1a: "IA", math2bc: "IIBC", chem: "化学", bio: "生物", phys: "物理", earth: "地学",
    info1: "情報I", chem_basic: "化基", bio_basic: "生基", phys_basic: "物基", earth_basic: "地基", geo: "地理", jhist: "日本史", whist: "世界史",
    ethics: "倫理", polieco: "政経", chirekikou: "地歴公",
    chiri_b: "地理B", chiri_a: "地理A", nihonshi_b: "日本史B", nihonshi_a: "日本史A", sekaishi_b: "世界史B", sekaishi_a: "世界史A",
    gensha: "現社", rinri: "倫理", seikei: "政経", rinsei: "倫政"};
  // 旧課程の社会（2024年までの共通テスト・センター試験）
  var OLD_SOCIAL = ["chiri_b", "chiri_a", "nihonshi_b", "nihonshi_a", "sekaishi_b", "sekaishi_a", "gensha", "rinri", "seikei", "rinsei"];
  var LABEL_SHORT = {"数学IIB": "IIB", "英語（筆記）": "英R", "英語（リスニング）": "英L"};
  function shortOf(s) { return s.short || SHORT[s.id] || s.name; }
  function rowShort(s, book) {  // その試験だけ呼び名が違う科目（2024以前の数学IIB など）
    var l = book && book.labels && book.labels[s.id];
    return l ? (LABEL_SHORT[l] || l) : shortOf(s);
  }
  var PREF = ["kokugo", "eng_r", "eng_l", "math1a", "math2bc", "info1", "phys", "chem", "bio", "earth", "phys_basic", "chem_basic", "bio_basic",
    "earth_basic", "geo", "jhist", "whist", "ethics", "polieco", "chirekikou"].concat(OLD_SOCIAL);
  // 「枠」の列（選んだ科目が入る列）：理科・社会・理科基礎の解答科目。列の id は "@" + 枠の id
  // 社会は新課程の科目と、2024年までの旧課程の対応科目を1列にまとめる（行ごとに、その試験にある方を使う）
  var SOCIALS = [{id: "geo", old: "chiri_b"}, {id: "jhist", old: "nihonshi_b"}, {id: "whist", old: "sekaishi_b"},
    {id: "ethics", old: "rinri"}, {id: "polieco", old: "seikei"}, {id: "chirekikou", old: null}];
  var SOCIAL_IDS = SOCIALS.map(function (x) { return x.id; });
  var SCI = ["phys", "chem", "bio", "earth"], BASIC = ["phys_basic", "chem_basic", "bio_basic", "earth_basic"];
  var SLOTS = {
    sci1: {label: "理科 第1解答科目", kind: "sci", pair: "sci2", def: "phys", choices: SCI},
    sci2: {label: "理科 第2解答科目", kind: "sci", pair: "sci1", def: "chem", choices: SCI},
    soc: {label: "社会", kind: "soc", pair: null, def: "geo", choices: SOCIAL_IDS},
    soc1: {label: "社会 第1解答科目", kind: "soc", pair: "soc2", def: "geo", choices: SOCIAL_IDS},
    soc2: {label: "社会 第2解答科目", kind: "soc", pair: "soc1", def: "jhist", choices: SOCIAL_IDS},
    bas1: {label: "理科基礎 第1", kind: "bas", pair: "bas2", def: "chem_basic", choices: BASIC},
    bas2: {label: "理科基礎 第2", kind: "bas", pair: "bas1", def: "bio_basic", choices: BASIC},
  };
  function socialDef(id) { return SOCIALS.find(function (x) { return x.id === id; }) || SOCIALS[0]; }
  // その行の試験で実際に使う科目（列がまとめ列なら、あるものの先頭）。なければ null
  function resolveSub(col, book, round) {
    if (col.merged) return col.merged.filter(Boolean).find(function (x) { return !excluded(x, book, round); }) || null;
    return excluded(col, book, round) ? null : col;
  }
  var FIXED = ["kokugo", "eng_r", "eng_l", "math1a", "math2bc", "info1"];
  var PRESETS = [
    {id: "sci", name: "理系", ids: FIXED.concat(["@sci1", "@sci2", "@soc"])},
    {id: "arts", name: "文系", ids: FIXED.concat(["@soc1", "@soc2", "@bas1", "@bas2"])},
    {id: "old", name: "旧課程の社会（2024年まで）", ids: OLD_SOCIAL},
    {id: "custom", name: "自分で選ぶ"},
  ];
  // 前の版で保存された組み合わせ → いまの組み合わせ（理系の理科の選びも引き継ぐ）
  var OLD_PRESETS = {sci2: {preset: "sci", slots: {sci1: "chem", sci2: "bio"}}, arts2: {preset: "arts"}};
  function slotIds(preset) {
    return (preset && preset.ids ? preset.ids : []).filter(function (id) { return id.charAt(0) === "@"; }).map(function (id) { return id.slice(1); });
  }

  // ---- DOM の小道具
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k === "on") for (var ev in v) el.addEventListener(ev, v[ev]);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  function option(value, text) { var o = document.createElement("option"); o.value = value; o.textContent = text; return o; }
  function fmt(x) { return String(Math.round(x * 10) / 10); }

  // ---- 表（行の組）の一覧
  function roundRows(book, long) {
    var out = [];
    var most = book.roundCount || CFGROUND; for (var k in book.roundsBy || {}) most = Math.max(most, book.roundsBy[k]);
    for (var n = 1; n <= most; n++) out.push({book: book, round: n, label: long ? book.name + " 第" + n + "回" : "第" + n + "回"});
    return out;
  }
  var CFGROUND = 6;
  function buildTables(cfg) {
    var out = [], groups = [];
    cfg.books.forEach(function (b) { if (b.group && b.group !== "予想問題集" && b.group !== "その他" && groups.indexOf(b.group) < 0) groups.push(b.group); });
    // パックは、はじめに開く表（過去問）の次に出す
    var pi = groups.indexOf("予想問題パック");
    if (pi === 0 && groups.length > 1) { groups.splice(0, 1); groups.splice(1, 0, "予想問題パック"); }
    groups.forEach(function (g) {
      var rows = [];
      cfg.books.filter(function (b) { return b.group === g; }).forEach(function (b) {
        if (b.roundCount && b.rounds !== "none") {   // 模試：回ごとに1行（河合 全統共通テスト模試 第1回 …）
          var most = b.roundCount; for (var k in b.roundsBy || {}) most = Math.max(most, b.roundsBy[k]);
          for (var n = 1; n <= most; n++) rows.push({book: b, round: n, label: (b.short || b.name) + " 第" + n + "回"});
        } else {
          rows.push({book: b, round: null, label: b.short || b.name});
        }
      });
      out.push({id: "g:" + g, label: g, group: "", rows: rows});
    });
    cfg.books.filter(function (b) { return b.group === "予想問題集"; }).forEach(function (b) {
      out.push({id: "b:" + b.id, label: b.name, group: "予想問題集", rows: roundRows(b, false)});
    });
    return out;
  }
  function rowsForIds(cfg, ids) {
    var rows = [];
    ids.forEach(function (id) {
      var b = cfg.books.find(function (x) { return x.id === id; });
      if (!b) return;
      if (b.rounds === "required") rows = rows.concat(roundRows(b, true));
      else rows.push({book: b, round: null, label: b.name});
    });
    return rows;
  }

  // ---- この端末の「送った記録」
  function readMine() { try { return JSON.parse(sget("mine") || "[]"); } catch (e) { return []; } }
  function mineKey(subjectName, bookName, round) { return subjectName + "|" + bookName + "|" + (round || ""); }
  function mineMap() {
    var m = {};
    readMine().forEach(function (r) {
      if (r && r.kind === "practice") m[mineKey(r.subject, r.book, r.round)] = r.score;
    });
    return m;
  }
  function saveMine(cells, code) {
    var mine = readMine(), at = new Date().toISOString();
    var keys = {};
    cells.forEach(function (c) { keys[mineKey(c.subject.name, c.book.name, c.round)] = true; });
    mine = mine.filter(function (r) { return !(r && r.kind === "practice" && keys[mineKey(r.subject, r.book, r.round)]); });  // 上書きは1件にまとめる
    cells.forEach(function (c) {
      mine.push({kind: "practice", subject: c.subject.name, book: c.book.name, round: c.round === null ? null : c.round, score: c.score, at: at, sections: c.sections || null, code: code || undefined,
        solved: c.solved || undefined, grade: c.grade || undefined});
    });
    sset("mine", JSON.stringify(mine.slice(-300)));
    mineChanged();
  }
  // 取り消し：送った記録（この端末の控え）から、そのマスの分をすべて消す。取り消した時刻を残す（集計は取り消し後の最新を読むため）
  function findMine(subjectName, bookName, round) {
    var k = mineKey(subjectName, bookName, round), hit = null;
    readMine().forEach(function (r) { if (r && r.kind === "practice" && mineKey(r.subject, r.book, r.round) === k) hit = r; });
    return hit;
  }
  function removeMine(subjectName, bookName, round) {
    var k = mineKey(subjectName, bookName, round);
    sset("mine", JSON.stringify(readMine().filter(function (r) { return !(r && r.kind === "practice" && mineKey(r.subject, r.book, r.round) === k); })));
    // 解いた直後に送った分の控えからも消す（残ると、日付をまとめて入れる一覧に出る）
    try {
      var lk = JSON.parse(lget("mine") || "[]");
      lset("mine", JSON.stringify(lk.filter(function (r) { return !(r && r.kind === "practice" && mineKey(r.subject, r.book, r.round) === k); })));
    } catch (e) { /* 読めなくてもよい */ }
    sset("wdAt", String(Date.now()));
    mineChanged();
  }
  function undoStyle() {
    if (document.head.querySelector("#sg-undo-style")) return;
    var st = document.createElement("style"); st.id = "sg-undo-style";
    st.textContent =
      ".sg .sg-undo{position:sticky;bottom:8px;z-index:3;margin-top:12px;padding:12px 14px;background:var(--sg-bg);border:1px solid var(--sg-line-strong);border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,.12)}" +
      ".sg .sg-undo[hidden]{display:none}" +
      ".sg .sg-undo-t{margin:0 0 10px;font-size:16px;line-height:1.7}" +
      ".sg .sg-undo-row{display:flex;flex-wrap:wrap;gap:8px}" +
      ".sg .sg-undo-row button{min-height:44px;min-width:44px;padding:0 18px;font:inherit;font-size:16px;border-radius:4px;cursor:pointer;border:1px solid var(--sg-line-strong);background:transparent;color:var(--sg-ink)}" +
      ".sg .sg-undo-row .sg-undo-go{border-color:var(--sg-warn);color:var(--sg-warn);font-weight:700}" +
      ".sg .sg-undo-row button:disabled{opacity:.5;cursor:default}" +
      ".sg .sg-undo-msg{margin:8px 0 0;font-size:15px;color:var(--sg-warn)}" +
      ".sg .sg-undo-msg:empty{display:none}" +
      ".sg .sg-in.is-sent:not(:disabled){cursor:pointer}" +
      "@media (max-width:760px){.sg .sg-undo{bottom:84px}}";   // 画面の下のタブ（記録・解く…）の上に出す
    document.head.appendChild(st);
  }

  // ---- 集計の平均
  function statsCell(stats, subjectName, bookName, round) {
    return (stats.practice || []).find(function (c) {
      return c.subject === subjectName && c.book === bookName && (c.round === null ? !round : c.round === round);
    }) || null;
  }
  function siteText(stats, c) {
    if (!stats) return null;
    var cell = statsCell(stats, c.subject.name, c.book.name, c.round);
    return cell && cell.mean !== null && cell.mean !== undefined ? {mean: cell.mean, n: cell.n} : {mean: null};
  }
  function natMean(c) {
    var n = window.NATIONAL_STATS && window.NATIONAL_STATS[c.book.name] && window.NATIONAL_STATS[c.book.name][c.subject.name];
    return n && typeof n.mean === "number" ? n.mean : null;
  }
  // 全国の平均点・標準偏差からの偏差値（本試験だけ）。60以上をお祝いする
  var GREAT = 60, SUPER = 70;
  function natDev(c, score) {
    var n = window.NATIONAL_STATS && window.NATIONAL_STATS[c.book.name] && window.NATIONAL_STATS[c.book.name][c.subject.name];
    if (!n || typeof n.mean !== "number" || !(n.sd > 0) || score === "" || score === null || isNaN(+score)) return null;
    return 50 + 10 * (+score - n.mean) / n.sd;
  }

  // ---- 目標の得点率（%）・全国偏差値での色づけ（この端末の保存）
  function goalRead() { var n = parseFloat(sget("grid-goal")); return n > 0 && n <= 100 ? n : 0; }
  // 全国偏差値を5段階に（0〜4）。全国の平均・標準偏差がない試験は null
  function devStep(dev) { return dev === null ? null : dev < 45 ? 0 : dev < 50 ? 1 : dev < 55 ? 2 : dev < 60 ? 3 : 4; }
  // ---- 共通テスト過去問の「解く」リンク（kakomon.html のときだけ。KAKOMON_EXAMS が無ければ出さない）
  var EXAM_IDX = null;
  function examId(bookId, subjectId) {
    var L = window.KAKOMON_EXAMS;
    if (!Array.isArray(L)) return null;
    if (!EXAM_IDX || EXAM_IDX.n !== L.length) {
      EXAM_IDX = {n: L.length, m: {}};
      L.forEach(function (e) {
        var sv = e && e.survey;
        if (sv && sv.bookId && sv.subjectId) { var k = sv.bookId + "|" + sv.subjectId; if (!(k in EXAM_IDX.m)) EXAM_IDX.m[k] = e.id; }
      });
    }
    return EXAM_IDX.m[bookId + "|" + subjectId] || null;
  }
  // ---- 演習で記録した点数（2026-12-21 利用者の要望：「時間を計って解く」の点数を「点数を入れる」に反映してほしい）
  // 過去問演習の記録 kakomon.<試験id>.history のうち、at がいちばん新しく complete のものの total。無ければ null
  // 試験 id：過去問は examId、予想問題集（row.round あり）は wb-<問題集>-<科目コード>-<回>（seiseki.js の examInfo と同じ決まり）
  function practiceScore(row, s, mx) {
    var id = null;
    if (row.round || row.book.group === "予想問題パック") {
      var WB = window.KAKOMON_WB, subs = WB && WB.subjects;
      if (!Array.isArray(subs)) return null;
      var sub = subs.filter(function (x) { return x && x.sid === s.id; })[0];
      if (!sub) return null;
      id = "wb-" + row.book.id + "-" + (sub.part || sub.sid) + "-" + (row.round || 1);
    } else id = examId(row.book.id, s.id);
    if (!id) return null;
    var arr;
    try { arr = JSON.parse(localStorage.getItem("kakomon." + id + ".history") || "[]"); } catch (e) { return null; }
    if (!Array.isArray(arr)) return null;
    var best = null;
    arr.forEach(function (r) {
      if (!r || r.complete !== true || typeof r.total !== "number" || !isFinite(r.total)) return;
      var t = Date.parse(r.at);
      if (!isFinite(t)) return;
      if (!best || t > best.t) best = {t: t, total: r.total};
    });
    if (!best || best.total < 0 || best.total > mx || Math.floor(best.total) !== best.total) return null;
    return {total: best.total, t: best.t};
  }
  function solveHref(eid) { return near("kakomon.html?exam=" + encodeURIComponent(eid)); }

  // ---- 得点調整のあった試験（kakomon/kakomon-adjust.js の window.KAKOMON_ADJUST。なければ何も出さない）
  // 注記の文は項目ごと（各項目の text）。同じ文は1回だけ出す
  function adjTexts() {
    var A = window.KAKOMON_ADJUST, out = {};
    if (!A) return out;
    Object.keys(A).forEach(function (id) {
      var a = A[id];
      if (a && a.bookId && a.subjectId && a.text) out[a.bookId + "|" + a.subjectId] = a.text;
    });
    return out;
  }
  function adjText(book, subject) { return (book && subject && adjTexts()[book.id + "|" + subject.id]) || ""; }
  function isAdj(book, subject) { return !!adjText(book, subject); }
  function addText(list, t) { if (t && list.indexOf(t) < 0) list.push(t); }
  function adjNoteEls(list) { return list.map(function (t) { return h("p", {class: "sg-note sg-adjnote", text: t}); }); }

  var instances = [];

  function mount(el, opts) {
    opts = opts || {};
    var ds = el.dataset || {};
    var split = function (s) { return s ? String(s).split(",").map(function (x) { return x.trim(); }).filter(Boolean) : null; };
    var fixedBooks = opts.books || split(ds.books), fixedSubjects = opts.subjects || split(ds.subjects);
    var embedded = !!(fixedBooks || fixedSubjects);
    var avgDefault = opts.avg !== undefined ? !!opts.avg : ds.avg !== undefined ? ds.avg === "1" : embedded;
    var openedAt = performance.now();
    var S = {cfg: null, tables: [], table: null, preset: "sci", slots: {}, custom: [], drafts: {}, secs: {}, secKey: null, secOpen: false, noAuto: {}, avgOn: avgDefault, stats: null, busy: false, tint: true};
    var ui = {};

    el.classList.add("sg");
    el.textContent = "";
    el.append(h("p", {class: "sg-note", text: "読み込み中…"}));

    function build(cfg) {
      cfg.books.forEach(function (b) { if (b.id === "plearnsc" || b.id === "psundaiv") { b.group = "予想問題集"; b.roundsBy = b.roundsBy || {}; } });   // 直前演習とパックVは、何回分も解く本なので「予想問題集」の棚（roundsBy があると、回の数を roundCount で決める）
      S.cfg = cfg; CFGROUND = cfg.roundMax || 6;
      S.tables = buildTables(cfg);
      var savedAvg = sget("grid-avg");
      if (!embedded && opts.avg === undefined && ds.avg === undefined && (savedAvg === "1" || savedAvg === "0")) S.avgOn = savedAvg === "1";
      S.tint = sget("grid-dev") !== "0";
      var t = sget("grid-table");
      S.table = S.tables.find(function (x) { return x.id === t; }) || S.tables[0];
      var pr = sget("grid-subjects"), saved = {};
      try { saved = JSON.parse(sget("grid-slots") || "{}") || {}; } catch (e) { saved = {}; }
      if (typeof saved !== "object" || Array.isArray(saved)) saved = {};
      var oldP = OLD_PRESETS[pr];
      if (oldP) {   // 前の版の組み合わせ：理系・文系にまとめ、理科の選びは引き継ぐ
        pr = oldP.preset; sset("grid-subjects", pr);
        if (oldP.slots && !saved.sci1 && !saved.sci2) saved = Object.assign({}, saved, oldP.slots);
      }
      S.preset = PRESETS.some(function (x) { return x.id === pr; }) ? pr : "sci";
      var oldSoc = sget("grid-social");
      if (!saved.soc && oldSoc) saved.soc = oldSoc;
      Object.keys(SLOTS).forEach(function (k) {
        var d = SLOTS[k], v = saved[k];
        S.slots[k] = d.choices.indexOf(v) >= 0 && S.cfg.subjects.some(function (x) { return x.id === v; }) ? v : d.def;
      });
      Object.keys(SLOTS).forEach(function (k) {   // 組の2つが同じ科目なら、2つめを既定に戻す（それも同じなら別の科目に）
        var d = SLOTS[k];
        if (d.pair && k > d.pair && S.slots[k] === S.slots[d.pair]) {
          S.slots[k] = d.def !== S.slots[d.pair] ? d.def : d.choices.filter(function (c) { return c !== S.slots[d.pair]; })[0];
        }
      });
      try { S.custom = JSON.parse(sget("grid-custom") || "[]"); } catch (e) { S.custom = []; }
      if (!Array.isArray(S.custom)) S.custom = [];
      el.textContent = "";
      layout();
      renderGrid();
      loadStats();
    }

    // ---- 列（科目）・行
    function subjectList() {
      var all = S.cfg.subjects, byId = function (id) { return all.find(function (s) { return s.id === id; }); };
      var ids;
      if (fixedSubjects) ids = fixedSubjects;
      else if (S.preset === "custom") ids = S.custom.slice().sort(function (a, b) { return PREF.indexOf(a) - PREF.indexOf(b); });
      else ids = PRESETS.find(function (p) { return p.id === S.preset; }).ids;
      return ids.map(function (id) {
        if (id.charAt(0) !== "@") return byId(id);
        var k = id.slice(1), d = SLOTS[k], nw = d && byId(S.slots[k]);
        if (!nw) return null;
        if (d.kind !== "soc") return nw;   // 理科・理科基礎は、年が変わっても同じ科目の id
        var sd = socialDef(nw.id), od = sd.old ? byId(sd.old) : null;
        return Object.assign({}, nw, {id: id, short: SHORT[nw.id], merged: [nw, od]});
      }).filter(Boolean);
    }
    function presetSlots() {
      return fixedSubjects ? [] : slotIds(PRESETS.find(function (x) { return x.id === S.preset; }));
    }
    // 選んだ科目の欄（いまの組み合わせにある枠だけ）。組の2つに同じ科目は選べない（選ぶと相手と入れ替わる）
    function renderSlots() {
      if (!ui.slots) return;
      var ids = presetSlots();
      ui.slots.textContent = ""; ui.slots.hidden = !ids.length; ui.slotSel = {};
      ids.forEach(function (k) {
        var d = SLOTS[k], sel = h("select", {"aria-label": d.label, "data-slot": k});
        d.choices.forEach(function (sid) {
          var sj = S.cfg.subjects.find(function (x) { return x.id === sid; });
          if (sj) sel.append(option(sid, sj.name));
        });
        sel.value = S.slots[k];
        sel.addEventListener("change", function () {
          var v = sel.value;
          if (d.pair && S.slots[d.pair] === v) S.slots[d.pair] = S.slots[k];
          S.slots[k] = v;
          sset("grid-slots", JSON.stringify(S.slots));
          ids.forEach(function (x) { ui.slotSel[x].value = S.slots[x]; });
          clearResult(); renderGrid();
        });
        ui.slotSel[k] = sel;
        ui.slots.append(field(d.label, sel));
      });
    }
    function rowList() { return fixedBooks ? rowsForIds(S.cfg, fixedBooks) : S.table.rows; }
    function cellKey(row, s) { return row.book.id + "|" + (row.round || "") + "|" + s.id; }

    // ---- 画面の骨組み
    function layout() {
      var ctl = h("div", {class: "sg-ctl"});
      if (!fixedBooks) {
        ui.table = h("select", {"aria-label": "表"});
        // 過去問・予想問題集・パック・模試の棚に分ける
        var SHELF = {"g:共通テスト過去問": ["過去問", "共通テスト（本試験・追試験）"], "g:センター試験過去問": ["過去問", "センター試験（本試験・追試験）"], "g:予想問題パック": ["パック", "予想問題パック（青・緑・桃など）"]};
        var shelves = {};
        ["過去問", "予想問題集", "パック", "模試"].forEach(function (n) { shelves[n] = h("optgroup", {label: n}); });
        S.tables.forEach(function (t) {
          var p = SHELF[t.id] || [t.group || t.label, t.label];
          (shelves[p[0]] || (shelves[p[0]] = h("optgroup", {label: p[0]}))).append(option(t.id, p[1]));
        });
        Object.keys(shelves).forEach(function (n) { if (shelves[n].children.length) ui.table.append(shelves[n]); });
        ui.table.value = S.table.id;
        ui.table.addEventListener("change", function () {
          S.table = S.tables.find(function (x) { return x.id === ui.table.value; }) || S.tables[0];
          sset("grid-table", S.table.id); clearResult(); renderGrid();
        });
        ctl.append(field("表", ui.table));
      }
      if (!fixedSubjects) {
        ui.subj = h("select", {"aria-label": "科目"});
        PRESETS.forEach(function (p) { ui.subj.append(option(p.id, p.name)); });
        ui.subj.value = S.preset;
        ui.subj.addEventListener("change", function () {
          var prev = PRESETS.find(function (p) { return p.id === S.preset; });
          S.preset = ui.subj.value; sset("grid-subjects", S.preset);
          if (S.preset === "custom" && !S.custom.length && prev && prev.ids) {  // はじめて「自分で選ぶ」にしたときは、直前の組み合わせから始める
            S.custom = prev.ids.map(function (id) { return id.charAt(0) === "@" ? S.slots[id.slice(1)] : id; })
              .filter(function (id) { return S.cfg.subjects.some(function (x) { return x.id === id; }); });
            sset("grid-custom", JSON.stringify(S.custom));
            [].forEach.call(ui.custom.querySelectorAll("input"), function (x) { x.checked = S.custom.indexOf(x.value) >= 0; });
          }
          ui.custom.hidden = S.preset !== "custom"; renderSlots(); clearResult(); renderGrid();
        });
        ctl.append(field("科目", ui.subj));
        ui.slots = h("div", {class: "sg-slots"});
        ctl.append(ui.slots);
        renderSlots();
      }
      ui.avg = h("label", {class: "sg-chk"}, h("input", {type: "checkbox"}), h("span", {text: "平均点を出す"}));
      ui.avg.firstChild.checked = S.avgOn;
      ui.avg.firstChild.addEventListener("change", function () {
        S.avgOn = ui.avg.firstChild.checked; if (!embedded) sset("grid-avg", S.avgOn ? "1" : "0"); renderGrid();
      });
      ctl.append(ui.avg);
      if (!embedded) {
        ui.goal = h("input", {type: "number", min: 1, max: 100, step: 1, inputmode: "numeric", class: "sg-goal-in", placeholder: "例 80", "aria-label": "目標の得点率（%）"});
        var g0 = goalRead(); if (g0) ui.goal.value = String(g0);
        ui.goal.addEventListener("input", function () {
          var n = parseFloat(ui.goal.value);
          sset("grid-goal", n > 0 && n <= 100 ? String(n) : "");
          ui.goal.classList.toggle("is-bad", ui.goal.value.trim() !== "" && !(n > 0 && n <= 100));
          renderGrid();
        });
        ctl.append(h("label", {class: "sg-goal"}, h("span", {text: "目標の得点率"}), ui.goal, h("span", {text: "%"})));
        ui.tint = h("label", {class: "sg-chk"}, h("input", {type: "checkbox"}), h("span", {text: "全国偏差値で色をつける"}));
        ui.tint.firstChild.checked = S.tint;
        ui.tint.firstChild.addEventListener("change", function () { S.tint = ui.tint.firstChild.checked; sset("grid-dev", S.tint ? "1" : "0"); renderGrid(); });
        ctl.append(ui.tint);
      }
      el.append(ctl);

      ui.custom = h("div", {class: "sg-custom", hidden: S.preset !== "custom" || !!fixedSubjects});
      PREF.forEach(function (id) {
        var s = S.cfg.subjects.find(function (x) { return x.id === id; });
        if (!s) return;
        if (id === OLD_SOCIAL[0]) ui.custom.append(h("div", {class: "sg-custom-h", text: "旧課程の社会（2024年まで）"}));
        var cb = h("input", {type: "checkbox", value: id});
        cb.checked = S.custom.indexOf(id) >= 0;
        cb.addEventListener("change", function () {
          S.custom = [].slice.call(ui.custom.querySelectorAll("input")).filter(function (x) { return x.checked; }).map(function (x) { return x.value; });
          sset("grid-custom", JSON.stringify(S.custom)); clearResult(); renderGrid();
        });
        ui.custom.append(h("label", {class: "sg-chk"}, cb, h("span", {text: s.name})));
      });
      el.append(ui.custom);

      if (!embedded) { ui.power = h("section", {class: "sg-power", "aria-label": "いまの実力"}); el.append(ui.power); }
      el.append(nickBox());
      el.append(h("p", {class: "sg-note", text: "大問ごとの点数も入れられます。まだ送っていないマスを押すと、下に「大問ごとに入れる」が出ます（出ない試験もあります）。"}));
      el.append(h("p", {class: "sg-note", text: "まちがえて送った点数は、マスを押すと取り消せます。"}));
      if (!embedded) el.append(h("p", {class: "sg-note"}, h("button", {type: "button", class: "sg-itibtn", on: {click: openSheet}}, "入れた点を1枚の表で見る（合計・PDF）")));
      ui.scroll = h("div", {class: "sg-scroll", tabindex: "-1"});
      el.append(ui.scroll);
      ui.sec = h("div", {class: "sg-sec", hidden: true});
      el.append(ui.sec);
      undoStyle();
      ui.undoText = h("p", {class: "sg-undo-t", role: "status", "aria-live": "polite"});
      ui.undoGo = h("button", {type: "button", class: "sg-undo-go", on: {click: doUndo}}, "取り消す");
      ui.undoNo = h("button", {type: "button", on: {click: function () { hideUndo(true); }}}, "やめる");
      ui.undoMsg = h("p", {class: "sg-undo-msg", role: "alert"});
      ui.undo = h("div", {class: "sg-undo", role: "group", "aria-label": "点数の取り消し", hidden: true}, ui.undoText, h("div", {class: "sg-undo-row"}, ui.undoGo, ui.undoNo), ui.undoMsg);
      el.append(ui.undo);
      el.addEventListener("focusin", function (ev) {   // 送ったマスと取り消しの欄の外にフォーカスが移ったら、取り消しの欄をしまう
        var t = ev.target;
        if (ui.undo.hidden || ui.undo.contains(t) || (t && t.classList && t.classList.contains("sg-in") && t.readOnly)) return;
        hideUndo(false);
      });
      el.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !ui.undo.hidden) hideUndo(true); });

      ui.msg = h("div", {class: "sg-msg", role: "alert"});
      ui.status = h("div", {class: "sg-status", "aria-live": "polite"});
      ui.send = h("button", {type: "button", class: "sg-btn", on: {click: send}}, "入れたマスをまとめて送る");
      ui.date = null;
      if (S.cfg.solvedDate) {   // この回に送るマスに付ける日付（任意）
        ui.date = h("input", {type: "date", min: minDay(S.cfg), max: jstDay(Date.now()), "aria-label": "解いた日（任意）"});
        el.append(h("div", {class: "sg-date"},
          h("label", {class: "sg-f"}, h("span", {text: "解いた日（任意）"}), ui.date),
          h("p", {class: "sg-note", text: "解いた日がわかると、本番なら何点かの予想に使えます。演習で記録した点は、その記録の日を送ります。"})));
      }
      el.append(h("div", {class: "sg-actions"}, ui.send, ui.status), h("p", {class: "sg-note", text: "低い点ほど、集計の役に立ちます。このサイトには、高い点が多く集まっているからです。"}), ui.msg);

      el.append(profileBox());
      ui.result = h("div", {class: "sg-result", hidden: true});
      el.append(ui.result);
    }
    function field(label, control) {
      return h("label", {class: "sg-f"}, h("span", {text: label}), h("div", {class: "sg-sel"}, control));
    }

    // ---- ニックネームとランキング：たたまず、マス目のすぐ上に出す（保存は profileBox の save で行う）
    function nickBox() {
      var cfg = S.cfg;
      var nick = sget("nickname"); if (nick === null) nick = lget("nickname") || "";
      ui.nick = h("input", {type: "text", maxlength: cfg.nickname.maxLength, autocomplete: "off", placeholder: "例: ほしのこ", "aria-label": "ニックネーム"});
      ui.nick.value = nick;
      var rk = sget("ranking"); if (rk === null) rk = lget("ranking");
      ui.rank = h("input", {type: "checkbox"}); ui.rank.checked = rk === "1";
      return h("div", {class: "sg-nick"},
        h("label", {class: "sg-f"}, h("span", {text: "ニックネーム（" + cfg.nickname.maxLength + "文字まで・" + (cfg.nickname.required ? "必須" : "任意") + "）"}), ui.nick),
        h("label", {class: "sg-chk"}, ui.rank, h("span", {text: "得点率7割以上なら、ニックネームを集計ページのランキングに載せる"})));
    }

    // ---- 送る人の情報（登録ずみならたたむ）
    function profileBox() {
      var cfg = S.cfg;
      var code = sget("code") || lget("code") || "";
      if (!CODE_RE.test(code)) code = newCode();
      sset("code", code);
      ui.code = code;
      var band = sget("band") || lget("band") || "";
      var consent = sget("consent") === "1" || lget("consent") === "1";
      ui.consent = h("input", {type: "checkbox"}); ui.consent.checked = consent;
      ui.band = h("select", {"aria-label": "学力帯"}, option("", "選んでください"));
      cfg.bands.forEach(function (b) { ui.band.append(option(b.id, b.label)); });
      ui.band.value = band;
      ui.grade = null;
      if (cfg.grades && cfg.grades.length) {   // 現役・浪人（任意）。config に無いあいだは出さない
        ui.grade = h("select", {"aria-label": "現役・浪人"}, option("", "選んでください"));
        cfg.grades.forEach(function (g) { ui.grade.append(option(g.id, g.label)); });
        var gr = sget("grade"); if (gr === null) gr = lget("grade") || "";
        ui.grade.value = gr; if (ui.grade.selectedIndex < 0) ui.grade.value = "";
        ui.grade.addEventListener("change", function () { sset("grade", ui.grade.value); lset("grade", ui.grade.value); sumUp();
          var q = document.getElementById("grade"); if (q) q.value = ui.grade.value;   // 詳しい入力の欄もそろえる
          mineChanged();
        });
      }
      ui.pass = cfg.passphraseRequired ? h("input", {type: "text", autocomplete: "off", "aria-label": "合言葉"}) : null;
      if (ui.pass) ui.pass.value = sget("passphrase") || "";
      ui.hp = h("input", {tabindex: "-1", autocomplete: "off", "aria-hidden": "true"});
      ui.codeView = h("span", {class: "sg-code", text: code});
      ui.codeIn = h("input", {type: "text", maxlength: 6, autocomplete: "off", autocapitalize: "characters", spellcheck: "false", placeholder: "6文字", "aria-label": "前に発行されたコード"});
      ui.codeWrap = h("div", {class: "sg-codein", hidden: true}, ui.codeIn,
        h("button", {type: "button", class: "sg-link", on: {click: function () {
          var v = ui.codeIn.value.trim().toUpperCase();
          if (!CODE_RE.test(v)) { ui.msg.textContent = "回答者コードは6文字の英数字です（0・O・1・I は使われていません）"; return; }
          ui.msg.textContent = ""; ui.code = v; sset("code", v); ui.codeView.textContent = v; ui.codeWrap.hidden = true; sumUp();
          var tw = document.querySelector("details[data-tori-wrap]:not([hidden])"), ti = tw && tw.querySelector("input");
          if (ti) { tw.open = true; ti.value = v; ui.status.textContent = "このコードで前に送った点は、下の「ほかの機種で送った点を取り寄せる」で出せます。"; }
        }}}, "このコードを使う"));
      ui.copy = h("button", {type: "button", class: "sg-link", on: {click: function () {
        var done = function (t) { ui.copy.textContent = t; };
        try { navigator.clipboard.writeText(ui.code).then(function () { done("コピーしました"); }, function () { done("長押しでコピーしてください"); }); }
        catch (e) { done("長押しでコピーしてください"); }
      }}}, "コピー");
      ui.sum = h("span", {class: "sg-sum"});
      var save = function () {
        sset("consent", ui.consent.checked ? "1" : ""); sset("band", ui.band.value); sset("nickname", ui.nick.value.trim());
        sset("ranking", ui.rank.checked ? "1" : ""); if (ui.pass) sset("passphrase", ui.pass.value); sumUp();
      };
      [ui.consent, ui.band, ui.nick, ui.rank, ui.pass].forEach(function (x) { if (x) x.addEventListener("change", save); });

      var consentLine = h("label", {class: "sg-chk sg-consent"}, ui.consent,
        h("span", null, "回答は匿名で集計し、YouTube『星飛ぶ』の動画で使用します。名前・学校名などの個人情報は入力しないでください（同意する）。",
          cfg.grades || cfg.solvedDate ? "現役・浪人と解いた日は、入れた分だけ一緒に送ります。" : null,
          h("a", {href: INTRO_URL, text: "くわしく"})));
      ui.prof = h("details", {class: "sg-prof"},
        h("summary", null, h("span", {text: "送る人の情報"}), ui.sum),
        h("div", {class: "sg-prof-body"},
          consentLine,
          h("div", {class: "sg-two"},
            h("label", {class: "sg-f"}, h("span", {text: "学力帯（直近の模試の偏差値）"}), h("div", {class: "sg-sel"}, ui.band)),
            ui.grade ? h("label", {class: "sg-f sg-grade"}, h("span", {text: "現役・浪人（任意）"}), h("div", {class: "sg-sel"}, ui.grade)) : null),
          ui.pass ? h("label", {class: "sg-f"}, h("span", {text: "合言葉"}), ui.pass) : null,
          h("div", {class: "sg-codeline"}, h("span", {class: "sg-k", text: "回答者コード"}), ui.codeView, ui.copy,
            h("button", {type: "button", class: "sg-link", on: {click: function () { ui.codeWrap.hidden = !ui.codeWrap.hidden; }}}, "別のコードを入力")),
          ui.codeWrap,
          h("div", {class: "sg-hp", "aria-hidden": "true"}, h("label", null, "Webサイト", ui.hp))));
      sumUp();
      ui.prof.open = !(consent && band);
      return ui.prof;
    }
    function sumUp() {
      var b = S.cfg.bands.find(function (x) { return x.id === ui.band.value; });
      var g = ui.grade && (S.cfg.grades.find(function (x) { return x.id === ui.grade.value; }));
      ui.sum.textContent = (ui.consent.checked && b ? "学力帯 " + b.label : "未設定") + (g ? "・" + g.label : "") + "・コード " + ui.code;
    }

    // ---- マス目
    function renderGrid() {
      var left = ui.scroll.scrollLeft, top = ui.scroll.scrollTop;
      if (ui.undo && !S.undoing) { ui.undo.hidden = true; S.undoCell = null; }
      var subs = subjectList(), rows = rowList(), mine = mineMap();
      renderPower(subs, rows, mine);
      ui.scroll.textContent = "";
      ui.autoNote = h("p", {class: "sg-note sg-auto-note", hidden: true, text: "演習で記録した点数を、まだ送っていないマスに入れました。送るときは「入れたマスをまとめて送る」を押してください。"});
      ui.scroll.append(ui.autoNote);
      if (!subs.length) { ui.scroll.append(h("p", {class: "sg-note", text: "科目を選んでください。"})); updateCount(); return; }
      var showTotal = !embedded, goal = goalRead(), anyNat = false, anyAdj = [], autoN = 0;
      var head = h("tr", null, h("th", {class: "sg-rh", scope: "col"}));
      subs.forEach(function (s) { head.append(h("th", {scope: "col", title: s.name, text: shortOf(s)})); });
      if (showTotal) head.append(h("th", {scope: "col", class: "sg-tot", text: "合計"}));
      var body = h("tbody");
      rows.forEach(function (row) {
        var tr = h("tr", null, h("th", {class: "sg-rh", scope: "row", text: row.label}));
        var sum = 0, mxAll = 0, mxSent = 0, n = 0, got = 0, devs = [], devAll = true;
        subs.forEach(function (col) {
          var td = h("td"), s = resolveSub(col, row.book, row.round);
          if (!s) {
            td.append(h("div", {class: "sg-cell sg-na"}, h("input", {class: "sg-in", disabled: true, "aria-label": row.label + " " + col.name + "（この試験にはありません）"})));
          } else {
            var k = cellKey(row, s), sent = mine[mineKey(s.name, row.book.name, row.round)], mx = maxOf(s, row.book);
            n++; mxAll += mx;
            if (sent !== undefined) {
              got++; sum += sent; mxSent += mx;
              var dv = natDev({book: row.book, subject: s}, sent);
              if (dv !== null) devs.push(dv); else devAll = false;
            } else devAll = false;
            // 送った点数が無く、まだ手で入れていないマスには、この端末の演習の記録の点数をあらかじめ入れる（送るのは本人。自動では送らない）
            var auto = sent === undefined && S.drafts[k] === undefined && !S.noAuto[k] ? practiceScore(row, s, mx) : null;
            var val = S.drafts[k] !== undefined ? S.drafts[k] : sent !== undefined ? String(sent) : auto !== null ? String(auto.total) : "";
            var tag = col.merged ? (s !== col.merged[0] ? h("span", {class: "sg-tag", text: shortOf(s)}) : null) : rowShort(s, row.book) !== shortOf(s) ? h("span", {class: "sg-tag", text: rowShort(s, row.book)}) : null;
            var input = h("input", {class: "sg-in", type: "number", min: 0, max: mx, step: 1, inputmode: "numeric",
              placeholder: String(mx), "aria-label": row.label + " " + s.name + "（" + mx + "点満点）", "data-k": k});
            input.value = val;
            if (sent !== undefined) { input.readOnly = true; input.title = "送った点数（押すと取り消せます）"; }  // 集計は最初に送った点数だけを数えるので、送ったマスは書き換えない（まちがえたときは取り消してから入れ直す）
            input._cell = {row: row, subject: s, key: k, sent: sent, goal: goal};
            var autoTag = null;
            if (auto !== null) {
              autoN++; input._auto = auto.total; input._autoAt = auto.t;
              autoTag = h("span", {class: "sg-auto-tag", title: "時間を計って解くで記録した点数です（まだ送っていません）", text: "演習"});
              input._autoTag = autoTag;
            }
            input.addEventListener("input", function () {
              S.drafts[k] = input.value.trim(); mark(input); updateCount();
              if (input._autoTag) input._autoTag.hidden = true;   // 書きかえたら、ふつうの下書き
              if (S.secKey === k) secSum();
            });
            input.addEventListener("focus", function () { offerSec(this); });
            if (sent !== undefined) {   // 送ったマスを押す（または Tab で入る）と、取り消しの欄を出す。Enter・Delete で取り消しのボタンへ
              input.addEventListener("focus", function () { showUndo(input); });
              input.addEventListener("click", function () { showUndo(input); });
              input.addEventListener("keydown", function (ev) {
                if (ev.key === "Enter" || ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); showUndo(input); ui.undoGo.focus(); }
              });
            }
            mark(input);
            var eid = row.round ? null : examId(row.book.id, s.id);
            var adjT = sent !== undefined ? adjText(row.book, s) : "";
            var adjMark = adjT ? (addText(anyAdj, adjT), h("span", {class: "sg-adj", title: adjT, text: "調整"})) : null;
            var solve = eid ? h("a", {class: "sg-solve", href: solveHref(eid), title: row.label + " " + s.name + "を解く", text: "解く"}) : null;
            td.append(h("div", {class: "sg-cell"}, input, tag, autoTag, adjMark, solve, S.avgOn && (sent !== undefined || S.zenbu) ? h("div", {class: "sg-avg", "data-avg": k}) : null));
          }
          tr.append(td);
        });
        if (showTotal) {
          var tot = h("td", {class: "sg-tot"});
          if (n) {
            var done = got === n;
            tot.append(h("div", {class: "sg-tot-n" + (done ? " is-done" : ""), text: sum + " / " + mxAll}));
            if (got && n === got && devAll && devs.length) {
              anyNat = true;
              tot.append(h("div", {class: "sg-tot-s", title: "この行の各科目の全国偏差値の平均", text: "平均偏差値 " + (devs.reduce(function (a, b) { return a + b; }, 0) / devs.length).toFixed(1)}));
            }
            if (goal && got) {
              var rate = Math.round(100 * sum / mxSent);
              tot.append(h("div", {class: "sg-tot-s" + (100 * sum / mxSent >= goal ? " is-goal" : ""), text: rate + "% / 目標" + fmt(goal) + "%"}));
            }
          }
          tr.append(tot);
        }
        body.append(tr);
      });
      ui.autoNote.hidden = !autoN;
      ui.scroll.append(h("table", {class: "sg-table" + (S.tint ? " is-tint" : "")}, h("thead", null, head), body));
      adjNoteEls(anyAdj).forEach(function (el) { ui.scroll.append(el); });
      if (!embedded && S.tint) {
        var lg = h("div", {class: "sg-legend", "aria-label": "全国偏差値の色"}, h("span", {class: "sg-lg-t", text: "全国偏差値"}));
        ["〜45", "45〜", "50〜", "55〜", "60〜"].forEach(function (t, i) {
          lg.append(h("span", {class: "sg-lg-i"}, h("i", {class: "sg-dv" + i}), t));
        });
        ui.scroll.append(lg);
      }
      ui.scroll.scrollLeft = left; ui.scroll.scrollTop = top;
      fillAvg(); updateCount();
      if (S.secKey) {   // 表を切りかえて、そのマスが無くなった・送ったあとは、大問の欄をしまう
        var si = inputOf(S.secKey);
        if (!si || si.readOnly) closeSec();
      }
    }

    // ---- 1枚の表（2026-12-31 利用者の要望）。いま選んでいる科目と試験のうち、点が入っている行だけを、スマホの幅に収まる小さい字で並べる。印刷から PDF にもできる
    function openSheet() {
      var subs = subjectList(), mine = mineMap(), body = h("tbody"), rowsN = 0, back = document.activeElement;
      rowList().forEach(function (row) {
        var tr = h("tr", null, h("th", {scope: "row", text: row.label})), sum = 0, mx = 0, all = 0, got = 0;
        subs.forEach(function (col) {
          var s = resolveSub(col, row.book, row.round), v = "", k;
          if (s) {
            k = cellKey(row, s); all += maxOf(s, row.book);
            v = mine[mineKey(s.name, row.book.name, row.round)];
            if (v === undefined) v = S.drafts[k];
            if (v === undefined || v === "") { var au = S.noAuto[k] ? null : practiceScore(row, s, maxOf(s, row.book)); v = au ? au.total : ""; }
            if (v !== "" && isFinite(v)) { got++; sum += +v; mx += maxOf(s, row.book); } else v = "";
          }
          tr.append(h("td", {class: s ? "" : "na", text: String(v)}));
        });
        if (!got) return;
        rowsN++;
        tr.append(h("td", {class: "tot"}, h("b", {text: String(sum)}), h("small", {text: "/" + mx}), mx < all ? h("i", {text: "途中"}) : null));
        body.append(tr);
      });
      var d = new Date(), box = h("div", {class: "sg-sheet", role: "dialog", "aria-modal": "true", "aria-label": "入れた点の一覧"});
      function close() { box.remove(); document.documentElement.classList.remove("sg-sheeton"); document.removeEventListener("keydown", esc); if (back && back.focus) back.focus(); }
      function esc(ev) { if (ev.key === "Escape") close(); }
      var x = h("button", {type: "button", on: {click: close}}, "閉じる");
      box.append(h("div", {class: "sg-sh-bar"}, x, rowsN ? h("button", {type: "button", class: "is-go", on: {click: function () { window.print(); }}}, "印刷・PDF にする") : null),
        h("h2", {text: "点数の一覧　" + (S.table ? S.table.label : "")}),
        h("p", {text: d.getFullYear() + "年" + (d.getMonth() + 1) + "月" + d.getDate() + "日"}));
      if (rowsN) {
        var hd = h("tr", null, h("th"));
        subs.forEach(function (s) { hd.append(h("th", {scope: "col", text: shortOf(s)})); });
        hd.append(h("th", {scope: "col", class: "tot", text: "合計"}));
        box.append(h("table", null, h("thead", null, hd), body),
          h("p", {text: "合計の「/」のあとは、点を入れた科目の満点です。「途中」は、まだ点を入れていない科目がある行です。"}),
          h("p", {class: "sg-sh-how", text: "PDF にするには、「印刷・PDF にする」を押し、プリンターの欄で「PDF に保存」を選びます。iPhone・iPad は、印刷の画面で共有の印を押し、「ファイルに保存」を選びます。"}));
      } else box.append(h("p", {text: "まだ点が入っていません。表のマスに点を入れると、ここに並びます。"}));
      document.body.append(box); document.documentElement.classList.add("sg-sheeton"); document.addEventListener("keydown", esc); x.focus();
    }

    // ---- 大問ごとの点数。配点の決まりは quick-entry.js の sectionTpl と同じ
    function inputOf(key) { return ui.scroll.querySelector('input[data-k="' + key.replace(/"/g, '\\"') + '"]'); }
    function sectionTpl(s, book) {
      if (!S.cfg.sections) return null;
      if (book.sections) return book.sections[s.id] || null;
      if ((S.cfg.sectionGroups || []).indexOf(book.group) < 0) return null;
      return S.cfg.sections[s.id] || null;
    }
    function secList(key) {   // 点を入れた大問だけ。値は文字のまま
      var v = S.secs[key] || {};
      return Object.keys(v).filter(function (q) { return v[q].score !== ""; }).map(function (q) { return {q: Number(q), score: v[q].score, max: v[q].max}; });
    }
    function closeSec() { S.secKey = null; S.secOpen = false; ui.sec.hidden = true; ui.sec.textContent = ""; }
    function offerSec(input) {
      var c = input._cell;
      if (c.sent !== undefined || !sectionTpl(c.subject, c.row.book)) { closeSec(); return; }
      if (S.secKey === c.key) return;
      S.secKey = c.key; S.secOpen = false;
      if (S.secs[c.key]) openSec(false); else barSec(c);
    }
    function secName(c) { return c.row.label + " " + c.subject.name; }
    function barSec(c) {
      ui.sec.textContent = ""; ui.sec.hidden = false; ui.sec.classList.remove("is-open");
      ui.sec.append(h("span", {class: "sg-sec-name", text: secName(c)}),
        h("button", {type: "button", class: "sg-sec-go", on: {click: function () { openSec(true); }}}, "大問ごとに入れる"));
    }
    function openSec(move) {
      var input = S.secKey && inputOf(S.secKey);
      if (!input) return;
      var c = input._cell, tpl = sectionTpl(c.subject, c.row.book), max = maxOf(c.subject, c.row.book);
      var vals = S.secs[c.key] || {}, ask = tpl.some(function (x) { return x === null; });
      S.secOpen = true;
      ui.sec.textContent = ""; ui.sec.hidden = false; ui.sec.classList.add("is-open");
      var grid = h("div", {class: "sg-sec-grid"});
      tpl.forEach(function (mx, i) {
        var q = i + 1, v = vals[q] || {score: "", max: mx === null ? "" : String(mx)};
        var sc = h("input", {type: "number", min: 0, step: 1, inputmode: "numeric", "data-q": q, "aria-label": "第" + q + "問の点数"});
        var sm = h("input", {type: "number", min: 1, step: 1, inputmode: "numeric", placeholder: "配点", "aria-label": "第" + q + "問の配点"});
        sc.value = v.score; sm.value = v.max;
        var on = function () {
          var k = c.key;
          if (!S.secs[k]) S.secs[k] = {};
          S.secs[k][q] = {score: sc.value.trim(), max: sm.value.trim()};
          secFill(k);
        };
        sc.addEventListener("input", on); sm.addEventListener("input", on);
        grid.append(h("div", {class: "sg-sec-cell"}, h("b", {text: "第" + q + "問"}), h("div", {class: "sg-sec-pair"}, sc, h("span", {text: "/"}), sm)));
      });
      var note = ask ? "配点は年度や問題集で変わるので、書いてある配点も入れてください。"
        : "配点が違うときは直してください。" + (tpl.reduce(function (a, x) { return a + x; }, 0) > max ? "選ばなかった大問は空欄のままにしてください。" : "");
      ui.secSum = h("p", {class: "sg-sec-sum", "aria-live": "polite"});
      ui.sec.append(h("div", {class: "sg-sec-head"}, h("strong", {text: secName(c) + "　大問ごと"}),
          h("button", {type: "button", class: "sg-link", on: {click: function () { S.secOpen = false; barSec(c); }}}, "閉じる")),
        h("p", {class: "sg-note", text: note}), grid, ui.secSum,
        h("p", {class: "sg-note", text: "合計はマスに入ります。送るときは「入れたマスをまとめて送る」を押してください。"}));
      secSum();
      if (move) { ui.sec.scrollIntoView({block: "nearest", behavior: "smooth"}); var f = grid.querySelector("input"); if (f) f.focus({preventScroll: true}); }
    }
    // 大問の合計を、マスに入れる
    function secFill(key) {
      var input = inputOf(key); if (!input) return;
      var list = secList(key);
      var v = list.length ? String(list.reduce(function (a, x) { return a + (+x.score || 0); }, 0)) : "";
      input.value = v; S.drafts[key] = v;
      if (input._autoTag) input._autoTag.hidden = true;
      mark(input); updateCount(); secSum();
    }
    function secSum() {
      if (!S.secOpen || !S.secKey) return;
      var input = inputOf(S.secKey); if (!input) return;
      var list = secList(S.secKey), bad = secProblem(list, input.value.trim());
      var sum = list.reduce(function (a, x) { return a + (+x.score || 0); }, 0);
      ui.secSum.textContent = !list.length ? "" : bad || "合計 " + sum + "点";
      if (list.length && !bad && sum > maxOf(input._cell.subject, input._cell.row.book)) { bad = "合計が満点を超えています"; ui.secSum.textContent = bad; }
      ui.secSum.classList.toggle("is-bad", !!(list.length && bad));
    }
    function secProblem(list, score) {
      if (!list.length) return "";
      var noMax = list.find(function (x) { return x.max === ""; });
      if (noMax) return "第" + noMax.q + "問の配点を入れてください";
      var bad = list.find(function (x) { return !/^\d+$/.test(x.score) || !/^\d+$/.test(x.max) || +x.max < 1 || +x.score > +x.max; });
      if (bad) return "第" + bad.q + "問の点数は0〜配点の整数で入れてください";
      var sum = list.reduce(function (a, x) { return a + +x.score; }, 0);
      return sum === Number(score) ? "" : "大問の合計（" + sum + "点）と、マスの点数（" + score + "点）が合いません";
    }
    // ---- いまの実力（全体のマス目だけ）：進み具合の円グラフと、本番予想点数
    function donut(done, total) {
      var NS = "http://www.w3.org/2000/svg", R = 52, C = 2 * Math.PI * R;
      function se(tag, a) { var x = document.createElementNS(NS, tag); for (var k in a) x.setAttribute(k, a[k]); return x; }
      var svg = se("svg", {viewBox: "0 0 120 120", width: 120, height: 120, class: "sg-donut", role: "img", "aria-label": done + " / " + total});
      svg.append(se("circle", {cx: 60, cy: 60, r: R, fill: "none", "stroke-width": 10, class: "sg-d-track"}));
      if (total > 0 && done > 0) {
        svg.append(se("circle", {cx: 60, cy: 60, r: R, fill: "none", "stroke-width": 10, class: "sg-d-fill", transform: "rotate(-90 60 60)",
          "stroke-dasharray": (C * done / total).toFixed(2) + " " + C.toFixed(2)}));
      }
      var tx = se("text", {x: 60, y: 60, "text-anchor": "middle", "dominant-baseline": "central", class: "sg-d-num"});
      tx.textContent = done + " / " + total;
      svg.append(tx);
      return svg;
    }
    function natRef(s) {  // その科目の全国平均・標準偏差がある、いちばん新しい年の本試験
      var ns = window.NATIONAL_STATS || {}, keys = Object.keys(ns).filter(function (k) { return /^\d{4}/.test(k); })
        .sort(function (a, b) { return parseInt(b, 10) - parseInt(a, 10); });
      for (var i = 0; i < keys.length; i++) {
        var n = ns[keys[i]][s.name];
        if (n && typeof n.mean === "number" && n.sd > 0) return {key: keys[i], year: parseInt(keys[i], 10), mean: n.mean, sd: n.sd};
      }
      return null;
    }
    // 2026・2025・2024年の本試験の平均点・標準偏差で、それぞれ点数に戻す（2026-12-29 持ち主「2026,2025,2024で全て並列で予測点数を出せるように」）。その年に無い科目（2024年の情報Ⅰ）は null
    var PRED_YEARS = [2026, 2025, 2024];
    function yearPreds(s, dev) {
      var ns = window.NATIONAL_STATS || {}, vs = s.merged ? s.merged.filter(Boolean) : [s];
      return PRED_YEARS.map(function (y) {
        var b = ns[y + "本試"] || {}, v = vs.find(function (x) { return b[x.name] && typeof b[x.name].mean === "number" && b[x.name].sd > 0; });
        return v ? Math.max(0, Math.min(s.max, Math.round(b[v.name].mean + b[v.name].sd * (dev - 50) / 10))) : null;
      });
    }
    // 年ごとの合計：予想のある科目だけを足す。list は [{max, years}]
    function yearTotals(list) {
      return PRED_YEARS.map(function (y, i) {
        var has = list.filter(function (x) { return x.years[i] !== null; });
        return {year: y, n: has.length, sum: has.reduce(function (a, x) { return a + x.years[i]; }, 0), max: has.reduce(function (a, x) { return a + x.max; }, 0)};
      });
    }
    function predictFor(s, entries) {
      var ns = window.NATIONAL_STATS || {}, att = [], adjUsed = [];
      var variants = s.merged ? s.merged.filter(Boolean) : [s];  // 社会の列は、新旧どちらの科目で解いた記録も合わせる
      entries.forEach(function (r) {
        var sub = variants.find(function (x) { return x.name === r.subject; });
        var n = sub && ns[r.book] && ns[r.book][sub.name];
        var bk = S.cfg.books.find(function (b) { return b.name === r.book; });
        if (sub && bk) addText(adjUsed, adjText(bk, sub));
        if (!sub || !n || typeof n.mean !== "number" || !(n.sd > 0) || typeof r.score !== "number" || isNaN(r.score)) return;
        att.push({dev: 50 + 10 * (r.score - n.mean) / n.sd, at: String(r.at || "")});
      });
      if (!att.length) return null;
      att.sort(function (a, b) { return a.at < b.at ? 1 : a.at > b.at ? -1 : 0; });
      att = att.slice(0, 5);
      var w = 0, sum = 0;
      att.forEach(function (a, i) { var wt = 5 - i; w += wt; sum += wt * a.dev; });
      var dev = sum / w, ref = natRef(s.merged ? s.merged[0] : s);
      if (!ref) return null;
      var pred = Math.round(ref.mean + ref.sd * (dev - 50) / 10);
      return {dev: dev, adj: adjUsed, n: att.length, ref: ref, years: yearPreds(s, dev), score: Math.max(0, Math.min(s.max, pred))};
    }
    // 次に解く1回：予想偏差値がいちばん低い科目（まだ解いていない科目があればそちら）の、未提出の本試験でいちばん新しい年
    function nextPick(subs, preds, mine) {
      var books = S.cfg.books.filter(function (b) { return /^honshi\d{4}$/.test(b.id); })
        .sort(function (a, b) { return parseInt(b.id.slice(6), 10) - parseInt(a.id.slice(6), 10); });
      var need = Array.isArray(window.KAKOMON_EXAMS), cands = [];
      preds.forEach(function (x) {
        for (var i = 0; i < books.length; i++) {
          var b = books[i], a = resolveSub(x.s, b);
          if (!a || mine[mineKey(a.name, b.name, null)] !== undefined) continue;
          var eid = examId(b.id, a.id);
          if (need && !eid) continue;
          cands.push({s: a, b: b, eid: eid, dev: x.p ? x.p.dev : -1});
          return;
        }
      });
      if (!cands.length) return null;
      cands.sort(function (a, b) { return a.dev - b.dev; });  // まだ解いていない科目（-1）が先頭。同じなら列の順
      return cands[0];
    }
    function renderPower(subs, rows, mine) {
      if (!ui.power) return;
      var box = ui.power; box.textContent = "";
      var done = 0, total = 0, per = [];
      subs.forEach(function (s) {
        var d = 0, t = 0;
        rows.forEach(function (row) {
          var a = resolveSub(s, row.book, row.round);
          if (!a) return;
          t++; if (mine[mineKey(a.name, row.book.name, row.round)] !== undefined) d++;
        });
        if (t) per.push({s: s, d: d, t: t});
        done += d; total += t;
      });
      var list = h("ul", {class: "sg-pw-list"});
      per.forEach(function (p) {
        var bar = h("span", {class: "sg-pw-bar", "aria-hidden": "true"}, h("i", {style: "width:" + (100 * p.d / p.t).toFixed(1) + "%"}));
        list.append(h("li", null, h("span", {class: "sg-pw-s", title: p.s.name, text: shortOf(p.s)}), bar, h("span", {class: "sg-pw-c", text: p.d + "/" + p.t})));
      });
      var prog = h("div", {class: "sg-pw-prog"},
        h("div", {class: "sg-pw-dn"}, donut(done, total), h("p", {class: "sg-pw-cap", text: (S.table ? S.table.label : "") + " " + total + "回分のうち" + done + "回分"})),
        list);

      var entries = readMine().filter(function (r) { return r && r.kind === "practice"; });
      var preds = subs.map(function (s) { return {s: s, p: predictFor(s, entries)}; });
      var any = preds.filter(function (x) { return x.p; });
      var pl = h("tbody"), yhead = h("tr", null, h("th", {scope: "col", text: "科目"}));
      PRED_YEARS.forEach(function (y) { yhead.append(h("th", {scope: "col", text: y + "年なら"})); });
      preds.forEach(function (x) {
        var tr = h("tr", null, h("th", {scope: "row", title: x.s.name}, x.p ? h("a", {href: near("seiseki.html") + "?s=" + encodeURIComponent(x.s.name) + "#yosou", text: shortOf(x.s)}) : shortOf(x.s), x.p ? h("small", {text: "偏差値 " + x.p.dev.toFixed(1) + "・" + x.p.n + "回分"}) : null));
        PRED_YEARS.forEach(function (y, i) { var v = x.p ? x.p.years[i] : null; tr.append(h("td", {class: v === null ? "is-none" : null, text: v === null ? "—" : v + "点"})); });
        pl.append(tr);
      });
      var pred = h("div", {class: "sg-pw-pred"}, h("p", {class: "sg-pw-t2", text: "本番予想点数（目安）"}), h("table", {class: "sg-pw-3y"}, h("thead", null, yhead), pl));
      if (any.length) {
        var sumTr = h("tr", null, h("th", {scope: "row", text: "合計"}));
        yearTotals(any.map(function (x) { return {max: x.s.max, years: x.p.years}; })).forEach(function (t) {
          sumTr.append(h("td", null, t.n ? t.sum + "点" : "—", t.n ? h("small", {text: t.max + "点満点"}) : null));
        });
        pred.querySelector("table").append(h("tfoot", null, sumTr));
        pred.append(h("p", {class: "sg-note", text: "過去問（本試験）の全国偏差値から、2026・2025・2024年の本試験と同じ平均点・散らばりだった場合の点数を出しています。合計は、予想が出ている" + any.length + "科目を足した点です。2024年には情報Ⅰがありません。"}));
        var predAdj = []; any.forEach(function (x) { x.p.adj.forEach(function (t) { addText(predAdj, t); }); });
        adjNoteEls(predAdj).forEach(function (el) { pred.append(el); });
        // 2026-12-19 本人の文（一字も変えない）。seiseki.html の予想得点の下と同じ
        pred.append(h("p", {class: "sg-note", text: "この予想得点はあくまで現在での伸びを反映した値です。今までやってきた知識、技術、思考力が結晶化し、ブーストがかかればもっと伸びる可能性があります。あきらめずにがんばってください。"}),
          h("p", {class: "sg-note"}, h("a", {href: near("seiseki.html"), text: "科目ごとの点数と偏差値の推移を見る →"})));
      } else {
        pred.append(h("p", {class: "sg-note", text: "過去問の点数を入れると、ここに予想が出ます。"}));
      }
      var nx = nextPick(subs, preds, mine);
      box.append(h("h3", {class: "sg-pw-t", text: "いまの実力"}), h("div", {class: "sg-pw-body"}, prog, pred),
        nx ? h("p", {class: "sg-pw-next"}, h("span", {class: "sg-k", text: "次に解くなら："}),
          h("strong", {text: nx.s.name + " " + nx.b.name}), "（まだ解いていない年のうち最新）",
          nx.eid ? h("a", {class: "sg-solve", href: solveHref(nx.eid), text: "解く"}) : null) : "");
    }
    function mark(input) {
      var c = input._cell, v = input.value.trim();
      var sent = c.sent !== undefined && v === String(c.sent);
      input.classList.toggle("is-sent", sent);
      var isAuto = input._auto !== undefined && S.drafts[c.key] === undefined && v === String(input._auto);
      input.classList.toggle("is-auto", isAuto);
      input.classList.toggle("is-new", v !== "" && !sent && !isAuto);
      var dev = sent ? natDev({book: c.row.book, subject: c.subject}, v) : null;
      input.classList.toggle("is-great", dev !== null && dev >= GREAT);
      input.classList.toggle("is-super", dev !== null && dev >= SUPER);
      var st = S.tint && dev !== null ? devStep(dev) : null;
      for (var q = 0; q < 5; q++) input.classList.toggle("sg-dv" + q, st === q);
      var mxc = maxOf(c.subject, c.row.book);
      input.classList.toggle("is-goal", sent && c.goal > 0 && mxc > 0 && 100 * (+v) / mxc >= c.goal);
      if (dev !== null) input.title = "送った点数・全国偏差値 " + dev.toFixed(1) + (isAdj(c.row.book, c.subject) ? "（目安）" : "");
      input.classList.remove("is-bad");
    }
    function fillAvg() {
      if (!S.avgOn) return;
      ui.scroll.querySelectorAll("[data-avg]").forEach(function (box) {
        var input = ui.scroll.querySelector('input[data-k="' + box.getAttribute("data-avg").replace(/"/g, '\\"') + '"]');
        if (!input) return;
        var c = input._cell, cc = {subject: c.subject, book: c.row.book, round: c.row.round};
        var site = siteText(S.stats, cc), nat = natMean(cc);
        box.textContent = "";
        // パックの平均点は、その科目の点数を送った人にだけ出す（集計ページと同じ。2026-12-29）
        if (cc.book.group === "予想問題パック" && c.sent === undefined && !S.zenbu) { box.append(h("span", {text: "送ると平均が出ます"})); return; }
        box.append(h("span", {text: "サイト " + (!S.stats ? "…" : site.mean !== null ? fmt(site.mean) : "まだ少ない")}),
          h("span", {text: "全国 " + (nat !== null ? fmt(nat) : "—")}));
      });
    }
    // 運営のコードの機種では、送っていないパックの平均も出す（zenbu.js）
    function zenbu() {
      var go = function () { window.HSZENBU().then(function (v) { if (v !== !!S.zenbu) { S.zenbu = v; if (S.avgOn) renderGrid(); } }); };
      if (window.HSZENBU) { go(); return; }
      var s = document.createElement("script"); s.src = near("zenbu.js?v=20261229a"); s.onload = go; document.head.appendChild(s);
    }
    function loadStats(fresh) {
      zenbu();
      return getStats(fresh).then(function (s) { S.stats = s; fillAvg(); return s; }, function () { return null; });
    }
    function dirtyInputs() {
      return [].slice.call(ui.scroll.querySelectorAll("input.sg-in:not(:disabled)")).filter(function (i) {
        var v = i.value.trim();
        return v !== "" && !(i._cell.sent !== undefined && v === String(i._cell.sent));
      });
    }
    function updateCount() {
      var n = dirtyInputs().length;
      ui.send.textContent = "入れたマスをまとめて送る" + (n ? "（" + n + "件）" : "");
    }
    function clearResult() { ui.result.hidden = true; ui.result.textContent = ""; ui.msg.textContent = ""; }

    // ---- 送信
    function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
    function countdown(sec, text) {
      return new Promise(function (res) {
        var n = sec;
        ui.status.textContent = text(n);
        var t = setInterval(function () {
          n--;
          if (n <= 0) { clearInterval(t); ui.status.textContent = ""; res(); } else ui.status.textContent = text(n);
        }, 1000);
      });
    }
    // 入力ミスは、その欄をシェイク（左右に揺らす）して知らせる（sitemap-nav.js の hsFx。無いページでは揺らさない）
    function problem(text, focus) {
      ui.msg.textContent = text; if (focus) focus.focus();
      var fx = window.hsFx, el = focus && (focus.type === "checkbox" ? focus.closest("label") : focus);
      if (fx && el) fx.shake(el);
      return false;
    }

    async function send() {
      if (S.busy) return;
      ui.msg.textContent = ""; ui.result.hidden = true;
      var inputs = dirtyInputs();
      if (!inputs.length) { ui.msg.textContent = "送るマスに点数を入れてください"; return; }
      var bad = null, cells = [], cfg = S.cfg, day = "";
      if (ui.date) {
        day = ui.date.value;
        if ((ui.date.validity && ui.date.validity.badInput) || (day && !dayOk(cfg, day)))
          return void problem("解いた日は、" + minDay(cfg).replace(/-/g, "/") + "から今日までの日付を入れてください", ui.date);
      }
      inputs.forEach(function (i) {
        var c = i._cell, v = i.value.trim(), max = maxOf(c.subject, c.row.book);
        if (!/^\d+$/.test(v) || +v > max) { i.classList.add("is-bad"); if (!bad) bad = {i: i, max: max, c: c}; return; }
        var list = sectionTpl(c.subject, c.row.book) ? secList(c.key) : [], why = secProblem(list, v);
        if (why) { if (!bad) bad = {i: i, why: why, c: c}; return; }
        var solved = "";
        if (cfg.solvedDate) {   // 演習の記録から入ったままのマスは、その記録の日
          if (i._auto !== undefined && S.drafts[c.key] === undefined && v === String(i._auto)) { var ad = jstDay(i._autoAt); solved = dayOk(cfg, ad) ? ad : ""; }
          else solved = day;
        }
        cells.push({subject: c.subject, book: c.row.book, round: c.row.round, score: Number(v), label: c.row.label, key: c.key, solved: solved,
          sections: list.length ? list.map(function (x) { return {q: x.q, score: Number(x.score), max: Number(x.max)}; }) : null});
      });
      if (bad) return void problem(bad.c.row.label + "の" + bad.c.subject.name + "：" + (bad.why || "点数は0〜" + bad.max + "の整数で入れてください"), bad.i);
      if (!ui.consent.checked) { ui.prof.open = true; return void problem("送るには、匿名で集計して動画で使うことへの同意が必要です。「送る人の情報」にチェックを入れてください", ui.consent); }
      if (!ui.band.value) { ui.prof.open = true; return void problem("学力帯（直近の模試の偏差値）を選んでください", ui.band); }
      var nick = ui.nick.value.trim();
      if (!nick && (cfg.nickname.required || ui.rank.checked)) { return void problem(ui.rank.checked ? "ランキングに載せるには、ニックネームを入れてください" : "ニックネームを入れてください", ui.nick); }
      var base = {mode: "practice", code: ui.code, band: ui.band.value, ranking: ui.rank.checked, website: ui.hp.value};
      if (nick) base.nickname = nick;
      if (cfg.passphraseRequired) base.passphrase = ui.pass.value;
      var grade = ui.grade ? ui.grade.value : "";
      if (grade) { base.grade = grade; cells.forEach(function (c) { c.grade = grade; }); }
      sset("consent", "1"); sset("band", ui.band.value); sset("nickname", nick); sset("ranking", ui.rank.checked ? "1" : "");
      sumUp();

      S.busy = true; ui.send.disabled = true;
      var size = (cfg.limits && cfg.limits.maxRows) || 20, chunks = [], sentAll = [];
      for (var i = 0; i < cells.length; i += size) chunks.push(cells.slice(i, i + size));
      try {
        for (var ci = 0; ci < chunks.length; ci++) {
          var chunk = chunks[ci], tries = 0, res;
          for (;;) {
            var wait = MIN_FILL_MS - (performance.now() - openedAt);
            if (wait > 0) await sleep(wait);
            ui.status.textContent = "送信中…" + (chunks.length > 1 ? "（" + (ci + 1) + "/" + chunks.length + "）" : "");
            var body = Object.assign({}, base, {fillMs: Math.round(performance.now() - openedAt), rows: chunk.map(function (c) {
              var r = {subject: c.subject.id, book: c.book.id, score: c.score};
              if (c.book.rounds !== "none" && c.round) r.round = c.round;
              if (c.sections) r.sections = c.sections;
              if (c.solved) r.month = c.solved;
              return r;
            })});
            res = await apiPost(body);
            var m = !res.ok && /(\d+)秒/.exec(res.error || "");
            if (m && /空けて/.test(res.error) && tries < 2 && +m[1] <= 60) {  // 前の送信から間もないときは、あけてから自動でもう一度
              tries++;
              await countdown(+m[1] + 1, function (n) { return "あと" + n + "秒で続きを送ります"; });
              continue;
            }
            break;
          }
          if (!res.ok) {
            ui.status.textContent = "";
            ui.msg.textContent = (sentAll.length ? sentAll.length + "件は送れました。残りは送れませんでした：" : "") + (res.error || "送信できませんでした");
            break;
          }
          saveMine(chunk, ui.code);
          chunk.forEach(function (c) { delete S.drafts[c.key]; delete S.secs[c.key]; });
          sentAll = sentAll.concat(chunk);
          renderGrid();
          if (ci < chunks.length - 1) await countdown(COOLDOWN, function (n) { return "あと" + n + "秒で続きを送ります（" + (ci + 2) + "/" + chunks.length + "）"; });
        }
      } catch (e) {
        ui.msg.textContent = (sentAll.length ? sentAll.length + "件は送れました。" : "") + "通信に失敗しました。電波の良いところでもう一度送ってください";
      } finally {
        S.busy = false; ui.send.disabled = false; ui.status.textContent = "";
      }
      if (sentAll.length) {
        if (ui.date && sentAll.length === cells.length) ui.date.value = "";   // 次に送る分に、同じ日が気づかず付かないように
        renderGrid();
        if (window.hsFx) window.hsFx.toast(sentAll.length + "件の点数を送りました", false, true);   // 結果の表は下に出るので、送れたことを先に短く知らせる
        showResult(sentAll, null);
        var stats = await loadStats(true);
        showResult(sentAll, stats || false);
        refreshOthers();
      }
    }

    // ---- 送った点数の取り消し：集計から外れ、そのマスにもう一度入れられる（Code.gs の withdrawPost_）
    function showUndo(input) {
      var c = input._cell; if (!c || c.sent === undefined || S.busy || S.quiet) return;
      S.undoCell = {input: input, row: c.row, subject: c.subject, score: c.sent};
      ui.undoText.textContent = c.row.label + " " + c.subject.name + " " + c.sent + "点 を取り消します。集計から外れ、このマスにもう一度入れられます。";
      ui.undoMsg.textContent = "";
      ui.undo.hidden = false;
    }
    function hideUndo(back) {
      var u = S.undoCell; S.undoCell = null; ui.undo.hidden = true; ui.undoMsg.textContent = "";
      if (back && u && u.input && u.input.isConnected) { S.quiet = true; u.input.focus(); S.quiet = false; }   // 戻すだけ（また開かない）
    }
    function doUndo() {
      var u = S.undoCell; if (!u || S.busy) return;
      var row = u.row, s = u.subject, mineRec = findMine(s.name, row.book.name, row.round);
      var body = {action: "withdraw", code: (mineRec && mineRec.code) || ui.code, kind: "practice", subject: s.id, book: row.book.id};
      if (row.book.rounds !== "none" && row.round) body.round = row.round;
      S.busy = true; S.undoing = true; ui.undoGo.disabled = true; ui.undoNo.disabled = true; ui.undoMsg.textContent = "";
      var label = row.label + " " + s.name;
      apiPost(body).then(function (res) {
        if (!res || !res.ok) { ui.undoMsg.textContent = (res && res.error) || "取り消せませんでした。時間をおいてもう一度押してください"; return; }
        removeMine(s.name, row.book.name, row.round);
        delete S.drafts[u.input._cell.key];
        S.noAuto[u.input._cell.key] = true;   // 取り消したマスに、演習の点数をまた入れない
        S.undoing = false; S.busy = false;
        renderGrid();
        var again = ui.scroll.querySelector('input[data-k="' + u.input._cell.key.replace(/"/g, '\\"') + '"]');
        if (again && !again.readOnly) again.focus();
        ui.msg.textContent = "";
        if (window.hsFx) window.hsFx.toast(label + "の点数を取り消しました", false, true);
        else ui.status.textContent = label + "の点数を取り消しました。このマスにもう一度入れられます。";
        refreshOthers();
        loadStats(true);
      }).catch(function () {
        ui.undoMsg.textContent = "通信に失敗しました。電波の良いところでもう一度押してください";
      }).then(function () {
        S.busy = false; S.undoing = false; ui.undoGo.disabled = false; ui.undoNo.disabled = false;
      });
    }

    // ---- 送ったあと：自分の点数・サイト内の平均・全国平均
    function showResult(sent, stats) {
      var r = ui.result;
      r.hidden = false; r.textContent = "";
      var minN = (S.stats && S.stats.minN) || S.cfg.minN || 3;
      var tbody = h("tbody"), best = null, anyAdjR = [];
      sent.forEach(function (c) {
        addText(anyAdjR, adjText(c.book, c.subject));
        var dev = natDev(c, c.score);
        if (dev !== null && dev >= GREAT && (!best || dev > best.dev)) best = {c: c, dev: dev};
        var site = stats === null ? "…" : stats === false ? "読み込めませんでした" : (function () {
          var s = siteText(stats, c);
          return s.mean !== null ? fmt(s.mean) + "点（" + s.n + "人）" : "まだ少ない";
        })();
        var nat = natMean(c);
        tbody.append(h("tr", {class: dev !== null && dev >= SUPER ? "is-super" : dev !== null && dev >= GREAT ? "is-great" : null},
          h("th", {scope: "row", text: c.label}), h("td", {text: c.subject.name}),
          h("td", {class: "sg-n sg-you", text: c.score + "点"}), h("td", {class: "sg-n", text: site}), h("td", {class: "sg-n", text: nat !== null ? fmt(nat) + "点" : "—"}),
          h("td", {class: "sg-n", text: dev !== null ? dev.toFixed(1) : "—"})));
      });
      var table = h("table", {class: "sg-table sg-rt"},
        h("thead", null, h("tr", null, h("th", {scope: "col", class: "sg-rh", text: "試験"}), h("th", {scope: "col", text: "科目"}),
          h("th", {scope: "col", text: "あなた"}), h("th", {scope: "col", text: "サイト内の平均"}), h("th", {scope: "col", text: "全国平均"}),
          h("th", {scope: "col", text: "全国偏差値"}))), tbody);
      if (best) {
        r.append(h("div", {class: "sg-congrats" + (best.dev >= SUPER ? " is-super" : "")},
          h("p", {class: "sg-congrats-t", text: "Congratulations!"}),
          h("p", {class: "sg-congrats-d", text: best.c.label + "の" + best.c.subject.name + "は" + best.c.score + "点、全国偏差値 " + best.dev.toFixed(1) + "。" +
            (best.dev >= SUPER ? "全国でもごく一部しか取れない点数です。" : "全国の平均点を大きく上回っています。")})));
      }
      r.append(h("p", {class: "sg-done", text: sent.length + "件を送りました。"}), h("div", {class: "sg-scroll"}, table),
        h("p", {class: "sg-note"}, "サイト内の平均は、" + minN + "人以上の点数がたまると出ます。全国平均は本試験だけです。",
          h("a", {href: RESULTS_URL, text: "自分の順位と分布を見る →"})));
      adjNoteEls(anyAdjR).forEach(function (el) { r.append(el); });
      if (S.cfg.solvedDate) r.append(h("p", {class: "sg-note sg-kaita"}, h("a", {href: KAITA_URL, text: "送った点の解いた日を直す →"})));
      if (sent.some(function (c) { return c.book && /^(honshi202[1-6]|day1_2021)$/.test(c.book.id) && c.subject && c.subject.id === "math1a"; })) r.append(ruidaiLine());
    }

    function refreshOthers() { instances.forEach(function (x) { if (x.el !== el) x.refresh(); }); }

    var inst = {
      el: el,
      refresh: function () { if (S.cfg && !S.busy) { renderGrid(); } },
    };
    instances.push(inst);
    getConfig().then(build, function () {
      el.textContent = "";
      el.append(h("p", {class: "sg-note sg-err", text: "集計サーバーにつながりませんでした。時間をおいて再読み込みしてください。"}));
    });
    return inst;
  }

  function mountAll() { document.querySelectorAll("[data-score-grid]").forEach(function (el) { if (!el.classList.contains("sg")) mount(el); }); }
  window.ScoreGrid = {
    mount: mount,
    mountAll: mountAll,
    refresh: function () { instances.forEach(function (x) { x.refresh(); }); },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountAll); else mountAll();
})();
