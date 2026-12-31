
(function () {
  "use strict";
  const DEFAULT_API = "https://script.google.com/macros/s/AKfycbzweAZmpLGl2PB5OcjPVMm3oakEWJh2av8DbAeorch-Sr1iaYU9E_GSY6SR0z0EjDlx/exec";
  const L = {
    siteUrl: "https://hoshitobu.github.io/hoshitobu-survey/",
    schedulerUrl: "",
    ANCHOR_MIN: 10,
    GAP: 15,
  };
  const apiUrl = () => window.SURVEY_API_URL || DEFAULT_API;
  const OPENED = Date.now();

  let CFG = null, STATS = null;
  L.get = action => window.surveyApi ? window.surveyApi.get(action) : fetch(apiUrl() + (apiUrl().includes("?") ? "&" : "?") + "action=" + action).then(r => r.json());
  L.config = () => CFG || (CFG = fetch(new URL("../config.json", SELF).href, {cache: "no-cache"})
    .then(r => r.ok ? r.json() : null).catch(() => null)
    .then(c => c && c.ok ? c : L.get("config"))
    .then(c => { if (!c.ok) throw new Error(c.error || "config"); return c; })
    .catch(err => { CFG = null; throw err; }));
  const SELF = (document.currentScript && document.currentScript.src) || location.href;
  const sentAt = () => { try { return Math.max(0, ...["hoshitobu-survey:mine", "hoshitobu-link:mine"].flatMap(k => JSON.parse(localStorage.getItem(k) || "[]")).map(m => Date.parse(m && m.at) || 0)); } catch (e) { return 0; } };
  const fromServer = () => L.get("stats").then(s => { if (!s.ok) throw new Error(s.error || "stats"); return s; });
  L.stats = (fresh) => (!fresh && STATS) || (STATS = (fresh ? fromServer()
    : fetch(new URL("../stats.json", SELF).href, {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null)
      .then(s => s && s.ok && Date.now() - Date.parse(s.generatedAt) < 30 * 60 * 1000 && !(sentAt() > Date.parse(s.generatedAt)) ? s : fromServer()))
    .catch(err => { STATS = null; throw err; }));
  L.post = body => window.surveyApi ? window.surveyApi.post(body) : fetch(apiUrl(), {
    method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body),
  }).then(r => r.json());

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  L.CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
  L.newCode = () => { const a = new Uint32Array(6); crypto.getRandomValues(a); return Array.from(a, x => CODE_CHARS[x % CODE_CHARS.length]).join(""); };
  L.profile = () => ({
    code: ls.get("hoshitobu-link:code") || ls.get("hoshitobu-survey:code") || "",
    band: ls.get("hoshitobu-link:band") || ls.get("hoshitobu-survey:band") || "",
    nickname: ls.get("hoshitobu-link:nickname") ?? ls.get("hoshitobu-survey:nickname") ?? "",
    ranking: (ls.get("hoshitobu-link:ranking") ?? ls.get("hoshitobu-survey:ranking")) === "1",
    grade: ls.get("hoshitobu-link:grade") ?? ls.get("hoshitobu-survey:grade") ?? "",
    consent: ls.get("hoshitobu-link:consent") === "1",
    auto: ls.get("hoshitobu-link:auto") === "1",
  });
  L.saveProfile = p => {
    for (const k of ["code", "band", "nickname"]) if (p[k] !== undefined) ls.set("hoshitobu-link:" + k, String(p[k] || ""));
    for (const k of ["ranking", "consent", "auto"]) if (p[k] !== undefined) ls.set("hoshitobu-link:" + k, p[k] ? "1" : "");
    if (p.grade !== undefined) for (const k of ["hoshitobu-link:grade", "hoshitobu-survey:grade"]) ls.set(k, String(p.grade || ""));
  };
  L.hasSent = (subjectName, bookName, round) => L.mine().some(m => m.subject === subjectName && m.book === bookName &&
    (m.round === null || m.round === undefined ? !round : m.round === round));
  L.mine = () => { try { return JSON.parse(ls.get("hoshitobu-link:mine") || "[]"); } catch (e) { return []; } };

  const jstDay = t => new Date(t + 9 * 3600000).toISOString().slice(0, 10);

  L.send = async rows => {
    const p = L.profile();
    if (!p.consent) throw new Error("点数集計に送るには、設定で「匿名で集計し、動画で使用すること」への同意が必要です");
    if (!L.CODE_RE.test(p.code)) throw new Error("回答者コード（6文字）を設定してください");
    if (!p.band) throw new Error("学力帯（直近の模試の偏差値）を設定してください");
    if (!rows.length) throw new Error("点数集計に送れる記録がありません");
    const wait = 3500 - (Date.now() - OPENED);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    const newer = await L.config().catch(() => null);
    const today = jstDay(Date.now()), first = newer && newer.limits && newer.limits.minMonth ? newer.limits.minMonth + "-01" : "2000-01-01";
    rows = rows.map(({solvedAt, ...r}) => {
      const t = Date.parse(solvedAt);
      if (newer && newer.solvedDate && isFinite(t)) { const d = jstDay(t); if (d >= first && d <= today) r.month = d; }
      return r;
    });
    const grade = newer && (newer.grades || []).some(g => g.id === p.grade) ? p.grade : "";
    const body = {mode: "practice", code: p.code, band: p.band, ranking: !!p.ranking && !!p.nickname,
                  website: "", fillMs: Date.now() - OPENED, rows};
    if (p.nickname) body.nickname = p.nickname;
    if (grade) body.grade = grade;
    const res = await L.post(body);
    if (!res.ok) throw new Error(res.error || "送信できませんでした");
    const cfg = await L.config();
    const mine = L.mine(), at = new Date().toISOString();
    for (const r of rows) {
      const s = cfg.subjects.find(x => x.id === r.subject), b = cfg.books.find(x => x.id === r.book);
      mine.push({kind: "practice", subject: s ? s.name : r.subject, book: b ? b.name : r.book,
                 round: r.round === undefined ? null : r.round, score: r.score, at, sections: r.sections || null,
                 code: p.code, solved: r.month, grade: grade || undefined});
    }
    ls.set("hoshitobu-link:mine", JSON.stringify(mine.slice(-300)));
    try {
      const sv = JSON.parse(ls.get("hoshitobu-survey:mine") || "[]");
      for (const m of mine.slice(-rows.length)) sv.push(m);
      ls.set("hoshitobu-survey:mine", JSON.stringify(sv.slice(-300)));
      if (!ls.get("hoshitobu-survey:code")) ls.set("hoshitobu-survey:code", p.code);
    } catch (e) {}
    STATS = null;
    try { window.dispatchEvent(new Event("hoshitobu-mine")); } catch (e) {}
    return res;
  };

  const popStats = xs => {
    const n = xs.length, m = xs.reduce((a, x) => a + x, 0) / n;
    return {n, m, sd: Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / n)};
  };
  L.popStats = popStats;
  L.anchorOf = (stats, nat, subject) => {
    const zs = [];
    for (const book in nat) {
      const n = nat[book][subject];
      const cell = stats.practice.find(c => c.subject === subject && c.book === book && c.ranking);
      if (!n || !cell) continue;
      cell.ranking.forEach(r => zs.push((r.score - n.mean) / n.sd));
    }
    if (zs.length < L.ANCHOR_MIN) return {ok: false, n: zs.length};
    const z = popStats(zs);
    return z.sd > 0.05 ? {ok: true, n: z.n, d: z.m, k: z.sd} : {ok: false, n: z.n};
  };
  L.report = (stats, nat, subject, book, round, score, sections) => {
    const cell = stats.practice.find(c => c.subject === subject && c.book === book && (c.round === null ? round === null || round === undefined : c.round === round));
    if (!cell || !cell.ranking) return {cell: cell || null, ok: false, n: cell ? cell.n : 0, minN: stats.minN,
                                        rank: null, top: null, siteMean: null, siteDev: null, natDev: null, natMean: null, natKind: "", review: []};
    const st = popStats(cell.ranking.map(r => r.score));
    const rank = 1 + cell.ranking.filter(r => r.score > score).length;
    const of = Math.max(st.n, rank);
    const out = {cell, ok: true, n: st.n, of, rank, top: Math.max(1, Math.round(rank / of * 100)), siteMean: st.m,
                 siteDev: st.sd > 0 ? 50 + 10 * (score - st.m) / st.sd : null, natDev: null, natMean: null, natKind: ""};
    const n = nat && nat[book] && nat[book][subject];
    if (n) { out.natDev = 50 + 10 * (score - n.mean) / n.sd; out.natMean = n.mean; out.natKind = "全国（実際の本試）"; }
    else {
      const a = L.anchorOf(stats, nat || {}, subject);
      out.anchor = a;
      if (a.ok && st.sd > 0) {
        out.natDev = 50 + 10 * (a.d + a.k * (score - st.m) / st.sd);
        out.natMean = st.m - a.d * st.sd / a.k;
        out.natKind = "本番換算（推定）";
      }
    }
    if (sections && sections.length) {
      out.review = sections.map(x => {
        const mine = 100 * x.score / x.max;
        const site = cell.sections ? (cell.sections.find(c => c.q === x.q) || {}).rate : null;
        const ns = n && n.sections ? n.sections.find(c => c.q === x.q) : null;
        const ref = ns ? 100 * ns.mean / ns.max : (site === undefined ? null : site);
        return {q: x.q, mine, ref, gap: ref === null ? null : ref - mine, refKind: ns ? "全国" : "みんな"};
      }).filter(r => r.gap !== null && r.gap >= L.GAP).sort((a, b) => b.gap - a.gap);
    }
    return out;
  };

  L.bookOf = setId => {
    let m = /^honshi_(\d{4})$/.exec(setId);
    if (m) { const y = +m[1]; return y >= 2022 ? {book: "honshi" + y} : y === 2021 ? {book: "day1_2021"} : y >= 2010 ? {book: "center_honshi" + y} : null; }
    m = /^tsuishi_(\d{4})$/.exec(setId);
    if (m) { const y = +m[1]; return y >= 2022 ? {book: "tsuishi" + y} : y >= 2010 && y <= 2020 ? {book: "center_tsuishi" + y} : null; }
    m = /^(kawai|sundai|zkai|toshin)_wb_\d{4}_(\d+)$/.exec(setId);
    if (m) return {book: m[1], round: +m[2]};
    return null;
  };
  const ONE = {physics: "phys", chemistry: "chem", biology: "bio", chigaku: "earth", joho: "info1", kokugo: "kokugo",
               chiri: "geo", nihonshi: "jhist", sekaishi: "whist", koukyo_rinri: "ethics", koukyo_seikei: "polieco",
               kiso_butsuri: "phys_basic", kiso_kagaku: "chem_basic", kiso_seibutsu: "bio_basic", kiso_chigaku: "earth_basic"};
  const qOf = name => { const m = /第(\d+)問/.exec(name); return m ? +m[1] : null; };
  L.rowsFromTracker = (setId, scores, sections) => {
    const b = L.bookOf(setId);
    const rows = [], skipped = [];
    if (!b) return {rows, skipped: ["この問題セットは点数集計にありません（模試など）"]};
    const base = sid => ({book: b.book, ...(b.round ? {round: b.round} : {}), subject: sid});
    const secList = (obj, prefix) => Object.entries(obj || {})
      .filter(([name]) => !prefix || name.startsWith(prefix))
      .map(([name, v]) => ({q: qOf(name.replace(prefix || "", "")), score: v.score, max: v.max}))
      .filter(x => x.q && Number.isInteger(x.score) && Number.isInteger(x.max));
    for (const [sid, score] of Object.entries(scores)) {
      if (ONE[sid]) {
        if (!Number.isInteger(score)) { skipped.push(`${sid}：点数が整数でない`); continue; }
        const s = secList(sections && sections[sid]);
        rows.push({...base(ONE[sid]), score, ...(s.length && s.reduce((a, x) => a + x.score, 0) === score ? {sections: s} : {})});
      } else if (sid === "math" || sid === "english") {
        const parts = sid === "math" ? [["IA", "math1a"], ["IIBC", "math2bc"], ["IIB", "math2bc"]] : [["R", "eng_r"], ["L", "eng_l"]];
        const sec = (sections && sections[sid]) || {};
        let used = false;
        for (const [prefix, target] of parts) {
          const names = Object.keys(sec).filter(n => n.startsWith(prefix) && !(prefix === "IIB" && n.startsWith("IIBC")));
          if (!names.length) continue;
          const s = names.map(n => ({q: qOf(n.slice(prefix.length)), score: sec[n].score, max: sec[n].max}));
          const total = s.reduce((a, x) => a + x.score, 0);
          if (!Number.isInteger(total)) continue;
          const perQ = names.every(n => !/〜|合計/.test(n)) && s.every(x => x.q && Number.isInteger(x.score) && Number.isInteger(x.max));
          rows.push({...base(target), score: total, ...(perQ ? {sections: s} : {})});
          used = true;
        }
        if (!used) skipped.push(sid === "math" ? "数学：IA と IIBC に分けられない（大問別得点を入れると送れます）" : "英語：R と L に分けられない（大問別得点を入れると送れます）");
      } else {
        skipped.push(`${sid}：点数集計にない科目`);
      }
    }
    return {rows, skipped};
  };

  L.rowsFromKakomon = (exam, rec) => {
    const s = exam.survey;
    if (!s || !s.subjectId || !s.bookId) return [];
    const row = {subject: s.subjectId, book: s.bookId, score: Math.round(rec.total)};
    if (s.round) row.round = s.round;
    if (rec.at) row.solvedAt = rec.at;
    const sec = exam.mode === "sections";
    const per = (rec.per || []).filter(p => p.max && (sec ? p.done : p.done === p.all))
      .map(p => Object.assign({q: p.q, score: Math.round(p.got), max: Math.round(p.max)}, p.ms >= 60000 ? {min: Math.round(p.ms / 60000)} : {}));
    if (per.length && per.reduce((a, x) => a + x.score, 0) === row.score) row.sections = per;
    if (!sec && exam.items && exam.items.length && rec.marks && Object.keys(rec.marks).length) {
      row.items = exam.items.map((_, i) => rec.marks[i] === "o" || rec.marks[i] === "x" ? rec.marks[i] : "-").join("");
    }
    return [row];
  };

  L.fitRows = async rows => {
    const cfg = await L.config();
    return rows.map(r => {
      const subject = cfg.subjects.find(s => s.id === r.subject), book = cfg.books.find(b => b.id === r.book);
      if (!subject || !book || (book.exclude || []).includes(subject.id)) return null;
      const tpl = book.sections ? (book.sections[subject.id] || null) : (cfg.sectionGroups || []).includes(book.group) ? (cfg.sections || {})[subject.id] : null;
      const out = {...r};
      if (!tpl || !r.sections || r.sections.some(x => x.q > tpl.length)) delete out.sections;
      else if (!cfg.sectionMinutes) out.sections = r.sections.map(({min, ...x}) => x);
      const nItems = book.items ? book.items[subject.id] : null;
      if (!nItems || !r.items || r.items.length !== nItems) delete out.items;
      if (book.rounds === "none") delete out.round;
      return out;
    }).filter(Boolean);
  };

  L.addSchedulerLink = () => {
    if (!L.schedulerUrl) return;
    const nav = document.querySelector("header nav");
    if (!nav || nav.querySelector("[data-scheduler-link]")) return;
    const a = document.createElement("a");
    a.href = L.schedulerUrl; a.textContent = "受験スケジューラ ↗"; a.target = "_blank"; a.rel = "noopener";
    a.dataset.schedulerLink = "1";
    nav.append(a);
  };

  window.HoshitobuLink = L;
})();
