/* 解いた日をまとめて入れる（2026-12-29 持ち主「過去問を解いた日付をあとから編集して送信できるように」）。
 * kakomon.html?view=quick のマス目の下の <div data-kaita></div> に出す。#kaita で直接開く。
 * 点数集計の config に solvedDate があるときだけ出す（grades があれば現役・浪人も直せる）。
 * 並べるのは、この端末の「送った記録」（hoshitobu-survey:mine と hoshitobu-link:mine）。
 * 送る形：{action:"solved", code, grade?, rows:[{subject, book, round?, date}]}。date は "YYYY-MM-DD"、消すときは ""。
 * 送れた日付は、記録に solved として残す。
 */
(function () {
  "use strict";
  var host = document.querySelector("[data-kaita]");
  if (!host || !window.HoshitobuLink) return;
  var L = window.HoshitobuLink;
  var SV = "hoshitobu-survey:", LK = "hoshitobu-link:";
  var CHUNK = 100, GAP = 5000;   // 1回に送る行の上限と、続けて送るときの間隔
  var get = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var set = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 保存できなくても送れる */ } };
  var list = function (k) { try { var a = JSON.parse(get(k) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  var jstDay = function (t) { return new Date(t + 9 * 3600000).toISOString().slice(0, 10); };
  var slash = function (d) { return d.replace(/-/g, "/"); };

  var CFG = null, ui = {}, items = [], lastPost = 0, busy = false, stale = false;
  var mode = get("hoshitobu-survey:kaitaView") === "subject" ? "subject" : "year";
  var drafts = {};     // 記録の key → 手で入れた（まとめて入れた）日付。送れるまで消さない
  var bulkVal = {};    // まとまりの id → 「まとめて入れる」の欄の値
  var fromBulk = {};   // 記録の key → その値を入れた まとまりの id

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
      if (c !== null && c !== undefined && c !== false) el.append(c);
    }
    return el;
  }
  function minDay() { return CFG.limits && CFG.limits.minMonth ? CFG.limits.minMonth + "-01" : "2000-01-01"; }
  function dayOk(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= minDay() && d <= jstDay(Date.now()); }
  function rangeText() { return slash(minDay()) + "から今日までの日付を入れてください"; }

  // ---- この端末の「送った記録」
  function codes() {
    var sv = get(SV + "code") || get(LK + "code") || "", lk = get(LK + "code") || get(SV + "code") || "";
    return {sv: sv, lk: lk};
  }
  var sig = function (r) { return [r.subject, r.book, r.round || "", r.at].join("|"); };
  // 2つの控えを読み、記録ごとのコードを決める（code が無い記録は、送った側の控えのコード）
  function readBoth() {
    var c = codes(), sv = list(SV + "mine"), lk = list(LK + "mine");
    var linkSig = {};
    lk.forEach(function (r) { if (r) linkSig[sig(r)] = r.code || c.lk; });
    var code = function (r, fallback) { return r.code || linkSig[sig(r)] || fallback; };
    return {sv: sv, lk: lk, svCode: function (r) { return code(r, c.sv); }, lkCode: function (r) { return code(r, c.lk); }};
  }
  function byName(listOf, name) { return listOf.find(function (x) { return x.name === name; }); }
  function idsOf(r) {
    if (!r || r.kind !== "practice") return null;
    var s = byName(CFG.subjects, r.subject), b = byName(CFG.books, r.book);
    if (!s || !b) return null;
    return {s: s, b: b, round: b.rounds !== "none" && r.round ? r.round : null};
  }
  var keyOf = function (code, x) { return [code, x.s.id, x.b.id, x.round || ""].join("|"); };
  function loadItems() {
    var d = readBoth(), map = {};
    function add(r, code) {
      var x = idsOf(r);
      if (!x || !L.CODE_RE.test(code)) return;
      var key = keyOf(code, x), t = Date.parse(r.at) || 0;
      var it = map[key] || (map[key] = {key: key, code: code, s: x.s, b: x.b, round: x.round, score: r.score, at: t, solved: undefined, solvedAt: -1});
      if (t && (!it.at || t < it.at)) { it.at = t; it.score = r.score; }   // 集計に数えるのは、最初に送った点
      if (typeof r.solved === "string" && t >= it.solvedAt) { it.solved = r.solved; it.solvedAt = t; }
    }
    d.sv.forEach(function (r) { if (r) add(r, d.svCode(r)); });
    d.lk.forEach(function (r) { if (r) add(r, d.lkCode(r)); });
    items = Object.keys(map).map(function (k) { return map[k]; });
    items.forEach(function (it) { it.hist = it.solved === undefined ? historyDay(it) : ""; });
  }
  // ---- 演習の記録の日：点数が同じで、送る前に記録した回のうち、いちばん新しいもの
  function examId(it) {
    var round = it.round || (it.b.group === "予想問題パック" ? 1 : null);
    if (round) {
      var subs = window.KAKOMON_WB && window.KAKOMON_WB.subjects;
      var sub = Array.isArray(subs) && subs.find(function (x) { return x && x.sid === it.s.id; });
      return sub ? "wb-" + it.b.id + "-" + (sub.part || sub.sid) + "-" + round : null;
    }
    var e = (window.KAKOMON_EXAMS || []).find(function (x) { return x && x.survey && x.survey.bookId === it.b.id && x.survey.subjectId === it.s.id; });
    return e ? e.id : null;
  }
  function historyDay(it) {
    var id = examId(it), best = 0;
    if (!id) return "";
    list("kakomon." + id + ".history").forEach(function (r) {
      if (!r || r.complete !== true || Math.round(r.total) !== it.score) return;
      var t = Date.parse(r.at);
      if (isFinite(t) && t <= it.at + 60000 && t > best) best = t;
    });
    var day = best ? jstDay(best) : "";
    return dayOk(day) ? day : "";
  }
  var baseOf = function (it) { return it.solved || ""; };
  var valOf = function (it) { return drafts[it.key] !== undefined ? drafts[it.key] : it.solved !== undefined ? it.solved : it.hist; };
  var changed = function () { return items.filter(function (it) { return valOf(it) !== baseOf(it); }); };

  // ---- 現役・浪人
  function gradeNow() {
    var v = get(SV + "grade"); if (v === null) v = get(LK + "grade") || "";
    return (CFG.grades || []).some(function (g) { return g.id === v; }) ? v : "";
  }
  function gradeSentMap() { try { return JSON.parse(get(SV + "gradeSent") || "{}") || {}; } catch (e) { return {}; } }
  // そのコードで最後に送った現役・浪人（点と一緒に送った分と、この欄から送った分の新しいほう）
  function gradeSent(code) {
    var d = readBoth(), last = gradeSentMap()[code] || {g: "", t: 0};
    [[d.sv, d.svCode], [d.lk, d.lkCode]].forEach(function (p) {
      p[0].forEach(function (r) {
        var t = r && r.grade ? Date.parse(r.at) || 0 : 0;
        if (t > last.t && p[1](r) === code) last = {g: r.grade, t: t};
      });
    });
    return last.g;
  }
  function allCodes() { return items.map(function (it) { return it.code; }).filter(function (c, i, a) { return a.indexOf(c) === i; }); }
  function gradeCodes() {
    var g = gradeNow();
    return g ? allCodes().filter(function (c) { return gradeSent(c) !== g; }) : [];
  }

  // ---- まとまり
  function groups() {
    var bo = function (b) { return CFG.books.indexOf(b); }, so = function (s) { return CFG.subjects.indexOf(s); };
    var sorted = items.slice().sort(function (a, b) {
      var x = mode === "year" ? bo(a.b) - bo(b.b) || (a.round || 0) - (b.round || 0) || so(a.s) - so(b.s)
        : so(a.s) - so(b.s) || bo(a.b) - bo(b.b) || (a.round || 0) - (b.round || 0);
      return x || (a.code < b.code ? -1 : 1);
    });
    var out = [], map = {};
    var bookName = function (it) { return (it.b.short || it.b.name) + (it.round ? " 第" + it.round + "回" : ""); };
    sorted.forEach(function (it) {
      var id = mode === "year" ? "y|" + it.b.id + "|" + (it.round || "") : "s|" + it.s.id;
      var g = map[id];
      if (!g) { g = map[id] = {id: id, label: mode === "year" ? bookName(it) : it.s.name, rows: []}; out.push(g); }
      g.rows.push({it: it, name: mode === "year" ? it.s.name : bookName(it)});
    });
    return out;
  }

  // ---- 画面
  function render() {
    if (busy) { stale = true; return; }
    stale = false;
    loadItems();
    var body = ui.body;
    body.textContent = ""; ui.rows = {}; ui.go = null;
    if (!items.length) { body.append(h("p", {class: "sg-note", text: "点数を送ると、ここで日付を入れられます。"})); return; }
    body.append(h("p", {class: "sg-note", text: "解いた日がわかると、本番なら何点かの予想に使えます。"}));
    if (CFG.grades && CFG.grades.length) {
      var sel = h("select", {"aria-label": "現役・浪人"}, h("option", {value: "", text: "選んでください"}));
      CFG.grades.forEach(function (g) { sel.append(h("option", {value: g.id, text: g.label})); });
      sel.value = gradeNow();
      sel.addEventListener("change", function () {
        set(SV + "grade", sel.value); set(LK + "grade", sel.value);
        // 「送る人の情報」の欄と、詳しい入力の欄にも同じ値を入れる
        document.querySelectorAll('.sg-prof select[aria-label="現役・浪人"], #grade').forEach(function (x) { x.value = sel.value; });
        count();
      });
      body.append(h("div", {class: "kt-grade"},
        h("label", {class: "sg-f"}, h("span", {text: "現役・浪人（任意）"}), h("div", {class: "sg-sel"}, sel)),
        h("p", {class: "sg-note", text: "選んで送ると、同じ回答者コードで送った全部の点に付きます。"})));
    }
    var tabs = h("div", {class: "kt-tabs", role: "group", "aria-label": "並べ方"});
    [["year", "年度・回ごと"], ["subject", "科目ごと"]].forEach(function (m) {
      tabs.append(h("button", {type: "button", "aria-pressed": String(mode === m[0]), "data-mode": m[0], on: {click: function () {
        if (mode === m[0]) return;
        mode = m[0]; set("hoshitobu-survey:kaitaView", mode); bulkVal = {}; fromBulk = {};
        render(); ui.body.querySelector('.kt-tabs [data-mode="' + m[0] + '"]').focus();
      }}}, m[1]));
    });
    body.append(tabs);
    var many = allCodes().length > 1;
    groups().forEach(function (g) {
      var bulk = h("input", {type: "date", min: minDay(), max: jstDay(Date.now()), "aria-label": g.label + "にまとめて入れる日付"});
      bulk.value = bulkVal[g.id] || "";
      var bulkErr = h("p", {class: "kt-err", role: "alert"});
      var onBulk = function () {
        var v = bulk.value;
        if (bulk.validity && bulk.validity.badInput) return;
        if (v && v < "1000") return;   // 年を打っている途中
        if (v && !dayOk(v)) { bulkErr.textContent = rangeText(); return; }
        bulkErr.textContent = ""; bulkVal[g.id] = v;
        g.rows.forEach(function (r) {
          var k = r.it.key;
          if (fromBulk[k] !== g.id && valOf(r.it) !== "") return;   // 空いている行と、この欄で入れた行だけ
          if (v) { drafts[k] = v; fromBulk[k] = g.id; }
          else if (fromBulk[k] === g.id) { drafts[k] = ""; delete fromBulk[k]; }
          paint(r.it);
        });
        count();
      };
      bulk.addEventListener("input", onBulk); bulk.addEventListener("change", onBulk);
      var ul = h("ul", {class: "kt-rows"});
      g.rows.forEach(function (r) {
        var it = r.it;
        var input = h("input", {type: "date", min: minDay(), max: jstDay(Date.now()), "aria-label": g.label + " " + r.name + "の解いた日"});
        input.value = valOf(it);
        var onRow = function () {
          drafts[it.key] = input.value; delete fromBulk[it.key];
          input.classList.remove("is-bad"); ui.msg.textContent = "";
          paint(it, true); count();
        };
        input.addEventListener("input", onRow); input.addEventListener("change", onRow);
        var tag = h("span", {class: "kt-tag"});
        var same = it.at ? jstDay(it.at) : "";
        var clear = h("button", {type: "button", class: "kt-small", on: {click: function () {
          drafts[it.key] = ""; delete fromBulk[it.key]; paint(it); count();
        }}}, "消す");
        ui.rows[it.key] = {input: input, tag: tag, clear: clear};
        ul.append(h("li", {"data-key": it.key},
          h("div", {class: "kt-name"}, h("span", {class: "kt-n", text: r.name}), h("span", {class: "kt-score", text: it.score + "点" + (many ? "・コード " + it.code : "")}), tag),
          h("div", {class: "kt-ctl"}, input,
            dayOk(same) ? h("button", {type: "button", class: "kt-small", title: slash(same), on: {click: function () {
              drafts[it.key] = same; delete fromBulk[it.key]; paint(it); count();
            }}}, "送った日と同じ") : null,
            clear)));
        paint(it);
      });
      body.append(h("section", {class: "kt-g"},
        h("div", {class: "kt-head"}, h("h4", {text: g.label}), h("label", {class: "kt-bulk"}, h("span", {text: "まとめて入れる"}), bulk)),
        bulkErr, ul));
    });
    ui.go = h("button", {type: "button", class: "sg-btn", on: {click: send}});
    ui.status = h("div", {class: "sg-status", "aria-live": "polite"});
    ui.msg = h("div", {class: "sg-msg", role: "alert"});
    body.append(h("div", {class: "kt-send"}, h("div", {class: "sg-actions"}, ui.go, ui.status), ui.msg));
    count();
  }
  // 1行の表示を、いまの値に合わせる（keep：打っている途中の欄は書きかえない）
  function paint(it, keep) {
    var r = ui.rows[it.key]; if (!r) return;
    var v = valOf(it), base = baseOf(it);
    if (!keep) { r.input.value = v; r.input.classList.remove("is-bad"); }
    var t = "";
    if (v !== base) t = !v ? "日付を消します（未送信）" : drafts[it.key] === undefined ? "演習の記録の日（未送信）" : "未送信";
    else if (base) t = "送信済み";
    r.tag.textContent = t;
    r.tag.classList.toggle("is-new", v !== base);
    r.clear.hidden = !v;
  }
  function count() {
    if (!ui.go) return;
    var n = changed().length, g = gradeCodes().length;
    ui.go.textContent = n && g ? "日付（" + n + "件）と現役・浪人を送る" : g ? "現役・浪人を送る" : "日付を送る（" + n + "件）";
  }

  // ---- 送る
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function countdown(ms) {
    var end = Date.now() + ms;
    var tick = function () {
      var left = Math.ceil((end - Date.now()) / 1000);
      if (left <= 0) return Promise.resolve();
      ui.status.textContent = "あと" + left + "秒で続きを送ります";
      return sleep(Math.min(1000, end - Date.now())).then(tick);
    };
    return tick();
  }
  // 送れた分を、両方の控えに残す
  function remember(code, rows) {
    var want = {}; rows.forEach(function (it) { want[it.key] = drafts[it.key] !== undefined ? drafts[it.key] : valOf(it); });
    var d = readBoth();
    [[SV + "mine", d.sv, d.svCode], [LK + "mine", d.lk, d.lkCode]].forEach(function (p) {
      var hit = false;
      // コードは書きかえる前にまとめて決める（控えどうしの照らし合わせを崩さないため）
      p[1].forEach(function (r) {
        var x = idsOf(r); if (!x) return;
        var c = p[2](r); if (c !== code) return;
        var k = keyOf(c, x); if (want[k] === undefined) return;
        r.solved = want[k]; r.code = c; hit = true;
      });
      if (hit) set(p[0], JSON.stringify(p[1]));
    });
    rows.forEach(function (it) { it.solved = want[it.key]; delete drafts[it.key]; delete fromBulk[it.key]; });
  }
  function problem(text, input) {
    ui.msg.textContent = text;
    if (input) { input.classList.add("is-bad"); input.focus(); }
  }
  async function send() {
    if (busy) return;
    ui.msg.textContent = ""; ui.status.textContent = "";
    var bad = ui.body.querySelector("input[type=date]:invalid");
    var typing = [].find.call(ui.body.querySelectorAll("input[type=date]"), function (x) { return x.validity && x.validity.badInput; });
    var rows = changed();
    var wrong = rows.find(function (it) { var v = valOf(it); return v !== "" && !dayOk(v); });
    if (wrong) return problem(rangeText(), ui.rows[wrong.key].input);
    if (typing || bad) return problem(rangeText(), typing || bad);
    var grade = gradeNow(), gc = gradeCodes();
    if (!rows.length && !gc.length) return problem("直した行がありません");
    var jobs = [];
    allCodes().forEach(function (code) {
      var mine = rows.filter(function (it) { return it.code === code; });
      for (var i = 0; i < mine.length; i += CHUNK) jobs.push({code: code, rows: mine.slice(i, i + CHUNK)});
      if (!mine.length && gc.indexOf(code) >= 0) jobs.push({code: code, rows: []});
    });
    busy = true; ui.go.disabled = true;
    ui.body.querySelectorAll("input, select, .kt-tabs button, .kt-small").forEach(function (x) { x.disabled = true; });
    var done = 0, gradeDone = false, error = "", missing = [];
    try {
      for (var j = 0; j < jobs.length && !error; j++) {
        var job = jobs[j], tries = 0, res;
        for (;;) {
          var wait = lastPost + GAP - Date.now();
          if (wait > 0) await countdown(wait);
          ui.status.textContent = "送信中…" + (jobs.length > 1 ? "（" + (j + 1) + "/" + jobs.length + "）" : "");
          var body = {action: "solved", code: job.code, rows: job.rows.map(function (it) {
            var r = {subject: it.s.id, book: it.b.id, date: valOf(it)};
            if (it.round) r.round = it.round;
            return r;
          })};
          if (grade) body.grade = grade;
          try { res = await L.post(body); } finally { lastPost = Date.now(); }
          var m = res && !res.ok && /(\d+)秒/.exec(res.error || "");
          if (m && /空けて/.test(res.error) && tries < 2 && +m[1] <= 60) { tries++; await countdown((+m[1] + 1) * 1000); continue; }
          break;
        }
        if (!res || !res.ok) { error = (res && res.error) || "送れませんでした"; break; }
        // 日付を入れた行があるのに1行も直らないときは、そのコードの点が集計に無い
        // その分は未送信のまま残し、ほかのコードの分は続けて送る
        if (res.n === 0 && job.rows.some(function (it) { return valOf(it) !== ""; })) { if (missing.indexOf(job.code) < 0) missing.push(job.code); continue; }
        done += job.rows.length;
        remember(job.code, job.rows);
        if (grade) { var map = gradeSentMap(); map[job.code] = {g: grade, t: Date.now()}; set(SV + "gradeSent", JSON.stringify(map)); gradeDone = true; }
      }
    } catch (e) {
      error = "通信に失敗しました。電波の良いところでもう一度送ってください";
    }
    busy = false;
    if (!error && missing.length) error = "回答者コード " + missing.join("・") + " の点が、集計に見つかりませんでした";
    render();
    if (!ui.msg) return;
    if (error) ui.msg.textContent = (done ? done + "件は送れました。残りは送れませんでした：" : "") + error;
    else {
      var text = done ? done + "件の日付を送りました。" : gradeDone ? "現役・浪人を送りました。" : "";
      ui.status.textContent = text;
      if (window.hsFx && text) window.hsFx.toast(text.replace(/。$/, ""), false, true);
    }
  }

  // ---- 開く
  function openHash() {
    if (location.hash !== "#kaita" || !ui.box) return;
    var panel = document.getElementById("quickPanel");
    if (panel && panel.hidden) { var tab = document.querySelector('#viewTabs [data-view="quick"]'); if (tab) tab.click(); }
    ui.box.open = true; render();
    // 上のマス目ができてから動かす（先に動かすと、位置がずれる）
    var n = 0, t = setInterval(function () {
      if (!document.querySelector("#quickPanel .sg-table") && ++n < 40) return;
      clearInterval(t);
      ui.box.scrollIntoView({block: "start", behavior: "instant"});
    }, 150);
  }
  function refresh() {
    if (!ui.box || !ui.box.open) return;
    var a = document.activeElement;
    if (a && a.tagName === "INPUT" && ui.body.contains(a)) { stale = true; return; }   // 打っている途中は描き直さない
    render();
  }
  L.config().then(function (cfg) {
    if (!cfg.solvedDate) return;
    CFG = cfg;
    ui.body = h("div", {class: "kt-body"});
    ui.box = h("details", {class: "sg kt", id: "kaita"}, h("summary", {text: "解いた日をまとめて入れる"}), ui.body);
    ui.box.addEventListener("toggle", function () { if (ui.box.open) refresh(); });
    ui.body.addEventListener("focusout", function () { setTimeout(function () { if (stale) refresh(); }, 300); });
    host.append(ui.box);
    window.addEventListener("hoshitobu-mine", refresh);
    window.addEventListener("hoshitobu-sync", refresh);
    window.addEventListener("hashchange", openHash);
    // 同じ #kaita のリンクをもう一度押したとき
    document.addEventListener("click", function (ev) {
      var a = ev.target.closest && ev.target.closest('a[href$="#kaita"]');
      if (a && location.hash === "#kaita") setTimeout(openHash, 0);
    });
    openHash();
  }, function () { /* つながらないときは、マス目の側で知らせる */ });
})();
