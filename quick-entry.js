// 「点数だけ入れる」（点数集計の回答フォーム）。もとは index.html にあったスクリプトをそのまま移したもの。
// 画面は kakomon.html の #quickPanel にある（予想問題集・過去問・センター試験の点数をまとめて送る／本番の自己採点）。
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";  // 0/O/1/I を除外（サーバーと同じ）
const CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const OPENED_AT = performance.now();
let CFG = null;
let mode = "practice";

const $ = id => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem("hoshitobu-survey:" + k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem("hoshitobu-survey:" + k, v); } catch (e) { /* 保存できない環境でも回答は可能 */ } },
};

function newCode() {
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  return Array.from(a, x => CODE_CHARS[x % CODE_CHARS.length]).join("");
}

function setCode(code, isNew) {
  $("codeView").textContent = code;
  $("codeNew").hidden = !isNew;
  store.set("code", code);
}

function option(value, text) {
  const o = document.createElement("option");
  o.value = value; o.textContent = text;
  return o;
}

function monthOptions() {
  const now = new Date(Date.now() + 9 * 3600 * 1000);  // 日本時間の今月まで
  let y = now.getUTCFullYear(), m = now.getUTCMonth() + 1;
  const [minY, minM] = CFG.limits.minMonth.split("-").map(Number);
  const out = [];
  while (y > minY || (y === minY && m >= minM)) {
    out.push([`${y}-${String(m).padStart(2, "0")}`, `${y}年${m}月`]);
    if (--m === 0) { m = 12; y--; }
  }
  return out;
}

// 年度ごとの違い（Code.gs と同じ）: センター英語は筆記200・リスニング50、存在しない科目は選べない
function maxOf(subject, book) {
  return book && book.max && book.max[subject.id] !== undefined ? book.max[subject.id] : subject.max;
}
function labelOf(subject, book) { return (book && book.labels && book.labels[subject.id]) || subject.name; }
function excluded(subject, book) { return !!(book && book.exclude && book.exclude.includes(subject.id)); }

function updateRow(el) {
  const book = mode === "practice" ? CFG.books.find(b => b.id === el.querySelector('[data-f="book"]').value) : null;
  const select = el.querySelector('[data-f="subject"]');
  for (const o of select.options) {
    const s = CFG.subjects.find(x => x.id === o.value);
    if (!s) continue;
    o.textContent = `${labelOf(s, book)}（${maxOf(s, book)}点）`;
    o.disabled = o.hidden = excluded(s, book);
  }
  let subject = CFG.subjects.find(s => s.id === select.value);
  if (subject && excluded(subject, book)) { select.value = ""; subject = null; }
  const roundWrap = el.querySelector("[data-round]");
  roundWrap.hidden = mode !== "practice" || (book && book.rounds === "none");
  const rs = roundWrap.querySelector("select"), top = book && (book.roundsBy || book.group === "予想問題パック") && (book.roundsBy && subject && book.roundsBy[subject.id] || book.roundCount) || CFG.roundMax;   // その問題集にある回だけ選べる
  for (const o of rs.options) o.hidden = o.disabled = Number(o.value) > top;
  if (Number(rs.value) > top) rs.value = "";
  roundWrap.querySelector("label").textContent = book && book.rounds === "optional" ? "回（任意）" : "回";
  el.querySelector("[data-max]").textContent = subject ? maxOf(subject, book) : "—";
  el.querySelector('[data-f="score"]').max = subject ? maxOf(subject, book) : "";
  buildSections(el, subject, book);
}

// ---- 大問ごとの点数（任意）。予想問題集だけ。配点の初期値は本番（2026本試）の配点で、問題集に合わせて直せる ----
function sectionTpl(subject, book) {  // 過去問はその年の配点、予想問題集は本番の配点（Code.gs の sectionTpl_ と同じ）
  if (mode !== "practice" || !subject || !book || !CFG.sections) return null;
  if (book.sections) return book.sections[subject.id] || null;
  if (!(CFG.sectionGroups || []).includes(book.group)) return null;
  return CFG.sections[subject.id] || null;
}
function readSections(el) {
  return [...el.querySelectorAll("[data-q]")].map(c => ({
    q: Number(c.dataset.q), score: c.querySelector("[data-ss]").value.trim(), max: c.querySelector("[data-sm]").value.trim(),
  })).filter(x => x.score !== "");
}
function updateSectionSum(el, auto) {
  const subject = CFG.subjects.find(x => x.id === el.querySelector('[data-f="subject"]').value);
  const book = CFG.books.find(b => b.id === el.querySelector('[data-f="book"]').value);
  const box = el.querySelector("[data-secsum]");
  const list = readSections(el);
  if (!list.length || !subject) { box.textContent = ""; box.classList.remove("bad"); return; }
  const sumS = list.reduce((a, x) => a + (+x.score || 0), 0), sumM = list.reduce((a, x) => a + (+x.max || 0), 0);
  if (auto) el.querySelector('[data-f="score"]').value = sumS;   // 合計点は大問の合計から自動で入れる
  const full = Math.min(maxOf(subject, book), sumM);              // この記録の満点 = min(科目の満点, 入れた大問の配点の合計)
  const ok = sumS <= full;
  box.textContent = `合計 ${sumS} / ${full}点` + (sumM < maxOf(subject, book) ? `（入れた大問だけ。科目の満点は${maxOf(subject, book)}点）` : "") +
    (ok ? "" : " … 点数の合計が満点を超えています");
  box.classList.toggle("bad", !ok);
}
function buildSections(el, subject, book) {
  const wrap = el.querySelector("[data-sections]");
  const tpl = sectionTpl(subject, book);
  wrap.hidden = !tpl;
  const key = tpl ? subject.id + "|" + book.id : "";
  if (wrap.dataset.key === key) return;
  wrap.dataset.key = key;
  const grid = el.querySelector("[data-secgrid]");
  grid.innerHTML = "";
  if (!tpl) return;
  const ask = tpl.some(x => x === null);   // 大問ごとの配点が年度で変わる科目（地学・理科基礎・社会）は、配点も本人が入れる
  el.querySelector("[data-secnote]").textContent = ask
    ? "この科目は大問ごとの配点が年度で変わるので、問題集に書いてある配点も入れてください。"
    : book.sections
      ? "配点はこの年の実際の配点を入れてあります。" + (tpl.reduce((a, x) => a + x, 0) > maxOf(subject, book) ? "選ばなかった大問は空欄のままにしてください。" : "")
      : subject.id === "math2bc"
        ? "選ばなかった大問は空欄のままにしてください。配点は本番の配点を入れてあります。問題集で違うときは直してください。"
        : "配点は本番の配点を入れてあります。問題集で違うときは直してください。";
  tpl.forEach((mx, i) => {
    const c = document.createElement("div");
    c.className = "cell"; c.dataset.q = String(i + 1);
    c.innerHTML = `<b>第${i + 1}問</b><div class="pair"><input type="number" data-ss min="0" step="1" inputmode="numeric" aria-label="第${i + 1}問の点数">` +
      `/ <input type="number" data-sm min="1" step="1" inputmode="numeric" value="${mx === null ? "" : mx}" placeholder="配点" aria-label="第${i + 1}問の配点"></div>`;
    grid.append(c);
  });
  grid.addEventListener("input", () => updateSectionSum(el, true));
  updateSectionSum(el, false);
}

// 棚：過去問（本試験・追試験）・センター試験・予想問題集・パック・模試。先に棚を選ぶと、問題集の欄がその棚の物だけになる
const SHELVES = ["過去問（本試験）", "過去問（追試験）", "センター試験", "予想問題集", "パック", "模試", "その他"];
function shelfOf(b) {
  if (b.group === "共通テスト過去問") return /追試|第2日程/.test(b.name) ? SHELVES[1] : SHELVES[0];
  return {"センター試験過去問": "センター試験", "予想問題集": "予想問題集", "予想問題パック": "パック", "模試": "模試"}[b.group] || "その他";
}
function fillBooks(el, value) {  // 棚の欄に合わせて、問題集の選択肢を作り直す
  const sel = el.querySelector('[data-f="book"]'), shelf = el.querySelector("[data-shelf]").value;
  const list = CFG.books.filter(b => shelfOf(b) === shelf);
  sel.replaceChildren(option("", shelf ? "選んでください" : "先に種類を選んでください"), ...list.map(b => option(b.id, b.name)));
  sel.disabled = !shelf;
  sel.value = value && list.some(b => b.id === value) ? value : list.length === 1 ? list[0].id : "";
}

function renumber() {
  const rows = [...$("records").children];
  rows.forEach((el, i) => {
    el.querySelector("[data-title]").textContent = `記録 ${i + 1}`;
    el.querySelector("[data-remove]").hidden = rows.length === 1;
  });
  $("addRow").hidden = rows.length >= CFG.limits.maxRows;
}

function carryOver(el) {
  if (!el) return null;
  const v = {};
  for (const f of ["book", "round", "month"]) v[f] = el.querySelector(`[data-f="${f}"]`).value;
  return v;
}

function addRow(carry) {
  const el = $("rowTpl").content.firstElementChild.cloneNode(true);
  const shelf = el.querySelector("[data-shelf]");
  shelf.append(option("", "選んでください"), ...SHELVES.filter(n => CFG.books.some(b => shelfOf(b) === n)).map(n => option(n, n)));
  const had = carry && CFG.books.find(b => b.id === carry.book);
  if (had) shelf.value = shelfOf(had);
  fillBooks(el, had && had.id);
  shelf.addEventListener("change", () => fillBooks(el));
  const round = el.querySelector('[data-f="round"]');
  round.append(option("", "選んでください"));
  for (let n = 1; n <= Math.max(CFG.roundMax, ...CFG.books.flatMap(b => [b.roundCount || 0, ...Object.values(b.roundsBy || {})])); n++) round.append(option(String(n), `第${n}回`));
  const subject = el.querySelector('[data-f="subject"]');
  subject.append(option("", "選んでください"), ...CFG.subjects.map(s => option(s.id, `${s.name}（${s.max}点）`)));
  const month = el.querySelector('[data-f="month"]');
  month.append(option("", "—"), ...monthOptions().map(([v, t]) => option(v, t)));
  if (carry) {  // 同じ問題集・回で科目だけ変えて続けて入力しやすいように引き継ぐ
    for (const f of ["round", "month"]) el.querySelector(`[data-f="${f}"]`).value = carry[f];
  }
  el.querySelectorAll("[data-practice-only]").forEach(x => { x.hidden = mode !== "practice"; });
  el.addEventListener("change", () => updateRow(el));
  el.querySelector("[data-remove]").addEventListener("click", () => { el.remove(); renumber(); });
  $("records").append(el);
  updateRow(el);
  renumber();
}

function setMode(next) {
  mode = next;
  document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
  document.querySelectorAll("[data-practice-only]").forEach(x => { x.hidden = mode !== "practice"; });
  $("honbanNote").hidden = mode !== "honban";
  $("profileCard").hidden = mode === "honban" && !CFG.passphraseRequired;
  [...$("records").children].forEach(updateRow);
}

function intOrNull(v) { return v === "" ? null : Number(v); }

function collect() {
  let ok = true;
  const rows = [...$("records").children].map(el => {
    const get = f => el.querySelector(`[data-f="${f}"]`).value.trim();
    const err = el.querySelector("[data-err]");
    const subject = CFG.subjects.find(s => s.id === get("subject"));
    const book = CFG.books.find(b => b.id === get("book"));
    const score = get("score");
    const problems = [];
    if (mode === "practice" && !book) problems.push("問題集を選んでください");
    if (mode === "practice" && book && book.rounds === "required" && !get("round")) problems.push("回を選んでください");
    const max = subject ? maxOf(subject, mode === "practice" ? book : null) : 0;
    if (!subject) problems.push("科目を選んでください");
    else if (!/^\d+$/.test(score) || +score > max) problems.push(`点数を0〜${max}の整数で入力してください`);
    const minutes = get("minutes");
    if (mode === "practice" && minutes && (!/^\d+$/.test(minutes) || +minutes < 1 || +minutes > CFG.limits.maxMinutes)) {
      problems.push(`所要時間は1〜${CFG.limits.maxMinutes}分で入力してください`);
    }
    let sections = null;
    if (mode === "practice" && sectionTpl(subject, book)) {
      const list = readSections(el);
      if (list.length) {
        const noMax = list.find(x => x.max === "");
        const bad = list.find(x => !/^\d+$/.test(x.score) || !/^\d+$/.test(x.max) || +x.max < 1 || +x.score > +x.max);
        const sumS = list.reduce((a, x) => a + (+x.score || 0), 0), sumM = list.reduce((a, x) => a + (+x.max || 0), 0);
        if (noMax) problems.push(`第${noMax.q}問の配点を入れてください`);
        else if (bad) problems.push(`第${bad.q}問の点数は0〜配点の整数で入力してください`);
        else if (/^\d+$/.test(score) && sumS !== +score) problems.push(`大問ごとの点数の合計（${sumS}点）が、点数（${score}点）と合いません`);
        sections = list.map(x => ({q: x.q, score: Number(x.score), max: Number(x.max)}));
      }
    }
    err.textContent = problems.join(" / ");
    if (problems.length) ok = false;
    if (mode === "honban") return {subject: get("subject"), score: intOrNull(score)};
    const row = {subject: get("subject"), book: get("book"), score: intOrNull(score)};
    if (sections) row.sections = sections;
    if (book && book.rounds !== "none" && get("round")) row.round = Number(get("round"));
    if (minutes) row.minutes = Number(minutes);
    if (get("month")) row.month = get("month");
    return row;
  });
  return ok ? rows : null;
}

// 現役・浪人（任意）。config に grades があるときだけ、学力帯のとなりに足す（2026-12-29 持ち主）
function setupGrade() {
  if (CFG.solvedDate || (CFG.grades && CFG.grades.length)) {
    const note = document.createElement("div");
    note.className = "note"; note.textContent = "現役・浪人と解いた日は、入れた分だけ点数と一緒に送ります。";
    $("consent").closest(".card").append(note);
  }
  if (!CFG.grades || !CFG.grades.length) return;
  const wrap = document.createElement("div");
  wrap.setAttribute("data-practice-only", "");
  wrap.hidden = mode !== "practice";
  const label = document.createElement("label");
  label.textContent = "現役・浪人（任意）"; label.htmlFor = "grade";
  const sel = document.createElement("select");
  sel.id = "grade";
  sel.append(option("", "選んでください"), ...CFG.grades.map(g => option(g.id, g.label)));
  let v = store.get("grade");
  if (v === null) { try { v = localStorage.getItem("hoshitobu-link:grade"); } catch (e) { v = null; } }
  sel.value = v || "";
  if (sel.selectedIndex < 0) sel.value = "";
  sel.addEventListener("change", () => {
    store.set("grade", sel.value);
    try { localStorage.setItem("hoshitobu-link:grade", sel.value); } catch (e) { /* 保存できなくても送れる */ }
    document.querySelectorAll('.sg-prof select[aria-label="現役・浪人"]').forEach(x => { x.value = sel.value; });
    window.dispatchEvent(new Event("hoshitobu-mine"));
  });
  wrap.append(label, sel);
  $("band").closest(".inline").append(wrap);
}

// 送信した自分の点数をこの端末に保存する（集計ページで順位・分布上の位置を表示するため）
function saveMine(rows, code, grade) {
  let mine = [];
  try { mine = JSON.parse(store.get("mine") || "[]"); } catch (e) { mine = []; }
  const at = new Date().toISOString();
  for (const r of rows) {
    const subject = CFG.subjects.find(s => s.id === r.subject);
    const book = CFG.books.find(b => b.id === r.book);
    mine.push({
      kind: mode, subject: subject.name, book: book ? book.name : "",
      round: r.round === undefined ? null : r.round, score: r.score, at,
      sections: r.sections || null,   // 集計ページの「成績表」で、大問ごとの復習の提案に使う
      code: code || undefined, grade: grade || undefined,
    });
  }
  store.set("mine", JSON.stringify(mine.slice(-300)));
  window.dispatchEvent(new Event("hoshitobu-mine"));
}

async function submit(ev) {
  ev.preventDefault();
  const msg = $("msg");
  msg.textContent = "";
  $("done").hidden = true;
  if (!$("consent").checked) { msg.textContent = "「はじめに」の内容を確認して、同意にチェックを入れてください"; return; }
  const body = {
    mode,
    code: $("codeView").textContent,
    website: $("website").value,
    fillMs: Math.round(performance.now() - OPENED_AT),
  };
  if (mode === "practice") {
    if (!$("band").value) { msg.textContent = "学力帯（直近の模試の偏差値）を選んでください"; return; }
    body.band = $("band").value;
    if ($("nickname").value.trim()) body.nickname = $("nickname").value.trim();
    else if (CFG.nickname.required || $("ranking").checked) { msg.textContent = $("ranking").checked ? "ランキングに載せるには、ニックネームを入れてください" : "ニックネームを入れてください"; return; }
    body.ranking = $("ranking").checked;
    if ($("grade") && $("grade").value) body.grade = $("grade").value;
  }
  if (CFG.passphraseRequired) body.passphrase = $("passphrase").value;
  const rows = collect();
  if (!rows) { msg.textContent = "赤字の項目を確認してください"; return; }
  body.rows = rows;
  const btn = $("submit");
  btn.disabled = true; btn.textContent = "送信中…";
  try {
    const res = await window.surveyApi.post(body);
    if (!res.ok) { msg.textContent = res.error || "送信できませんでした"; return; }
    if (mode === "practice") {
      store.set("nickname", $("nickname").value.trim());
      store.set("band", $("band").value);
      store.set("ranking", $("ranking").checked ? "1" : "");
    }
    if (CFG.passphraseRequired) store.set("passphrase", $("passphrase").value);
    saveMine(rows, body.code, body.grade);
    store.set("consent", "1");
    if (window.ScoreGrid) window.ScoreGrid.refresh();   // 送った点数をマス目にも反映する
    $("done").innerHTML = "";
    $("done").append(`${rows.length}件の記録を送信しました。 `);
    const a = document.createElement("a"); a.href = "results.html#mine"; a.textContent = "自分の順位と分布を見る →";
    $("done").append(a);
    $("done").hidden = false;
    const keep = carryOver($("records").lastElementChild);
    $("records").innerHTML = "";
    addRow(keep);
  } catch (e) {
    msg.textContent = "通信に失敗しました。電波の良いところでもう一度送ってください";
  } finally {
    btn.disabled = false; btn.textContent = "送信する";
  }
}

function setupDetailToggle() {   // 詳しい入力（大問ごと・所要時間・本番の自己採点）は、マス目の下にたたんである
  const btn = $("detailToggle");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const open = $("detailBox").hidden;
    $("detailBox").hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? "大問ごと・所要時間の入力を閉じる" : "大問ごと・所要時間も入れる";
  });
}

async function init() {
  setupDetailToggle();
  try {
    // 先に config.json（10分ごとに書き出している。速い）、無い・読めないときは集計サーバー
    const cj = await fetch("config.json", {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null);
    CFG = cj && cj.ok ? cj : await window.surveyApi.get("config");
    if (CFG && CFG.books) CFG.books.forEach(function (b) { if (b.id === "plearnsc" || b.id === "psundaiv") { b.group = "予想問題集"; b.roundsBy = b.roundsBy || {}; } });   // 直前演習とパックVは、何回分も解く本なので「予想問題集」の棚（roundsBy があると、回の数を roundCount で決める）
    if (!CFG.ok) throw new Error(CFG.error);
  } catch (e) {
    $("loadError").textContent = "集計サーバーにつながりませんでした。時間をおいて再読み込みしてください。";
    $("loadError").hidden = false;
    return;
  }
  const saved = store.get("code");
  if (saved && CODE_RE.test(saved)) setCode(saved, false); else setCode(newCode(), true);
  $("band").append(...CFG.bands.map(b => option(b.id, b.label)));
  $("band").value = store.get("band") || "";
  $("nickname").maxLength = CFG.nickname.maxLength;
  $("nickname").value = store.get("nickname") || "";
  $("ranking").checked = store.get("ranking") === "1";
  $("consent").checked = store.get("consent") === "1";   // マス目（score-grid.js）と同じ保存を使う
  $("consent").addEventListener("change", () => store.set("consent", $("consent").checked ? "1" : ""));
  $("nickMax").textContent = CFG.nickname.maxLength;
  $("nickReq").textContent = CFG.nickname.required ? "必須" : "任意";
  $("maxRows").textContent = CFG.limits.maxRows;
  setupGrade();
  $("passWrap").hidden = !CFG.passphraseRequired;
  $("passphrase").value = CFG.passphraseRequired ? (store.get("passphrase") || "") : "";
  $("modeCard").hidden = true;   // 本番の点数は honban.html で入れる（2026-12-29）
  document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("copyCode").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("codeView").textContent); $("copyCode").textContent = "コピーしました"; }
    catch (e) { $("copyCode").textContent = "長押しでコピーしてください"; }
  });
  $("toggleCodeInput").addEventListener("click", () => { $("codeInputWrap").hidden = !$("codeInputWrap").hidden; });
  $("useCode").addEventListener("click", () => {
    const v = $("codeInput").value.trim().toUpperCase();
    if (!CODE_RE.test(v)) { $("msg").textContent = "回答者コードは6文字の英数字です（0・O・1・I は使われていません）"; return; }
    $("msg").textContent = "";
    setCode(v, false);
    $("codeInputWrap").hidden = true;
  });
  $("addRow").addEventListener("click", () => addRow(carryOver($("records").lastElementChild)));
  $("form").addEventListener("submit", submit);
  addRow(null);
  $("form").hidden = false;
}

init();
