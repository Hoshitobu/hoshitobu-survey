// 送った点の取り寄せ（2026-12-29 本人「点数がつながって見えない。スマホとパソコン合わせたのよ」）
// 回答者コードで送った点は集計の表に残っている。コードを入れた機種へ、表からその点を取り寄せて、この機種の「送った記録」に足す。
// 別のコードで送った点がこの機種にあるときは、聞いてから、表の側を1つのコードに書きかえる（Code.gs の toriPost_）。
// 使う側：HSTORI.mount(要素)／HSTORI.set(コード) でコードを使い始める。1度取り寄せた機種は、30分おきに自動で取り寄せる（sitemap-nav.js が読みこむ）。
(function () {
  if (window.HSTORI) return;
  var SV = "hoshitobu-survey:", LK = "hoshitobu-link:", RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
  function get(k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function put(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function list(k) { try { var a = JSON.parse(get(k) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function code() { return get(SV + "code") || get(LK + "code"); }
  function key(r) { return [r.subject, r.book, r.round || ""].join("|"); }
  function own(r) { return r && r.kind === "practice"; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function ask(body) {
    return window.surveyApi.post(body).then(function (r) { if (!r || !r.ok) throw new Error(r && r.error || "取り寄せられませんでした"); return r; },
      function () { throw new Error("通信に失敗しました。電波の良いところでもう一度押してください"); });
  }
  var ready = null;
  function can() { return ready || (ready = window.surveyApi.get("config").then(function (c) { return !!(c && c.matome); }).catch(function () { ready = null; return false; })); }

  // 送った記録のうち、別のコードで送ったもの：{コード: 件数}
  function others(to) {
    var n = {}, now = {}; now[SV] = get(SV + "code") || get(LK + "code"); now[LK] = get(LK + "code") || now[SV];
    var seen = {};
    [SV, LK].forEach(function (p) { list(p + "mine").forEach(function (r) {
      var c = own(r) && (r.code || now[p]); if (!c || c === to || !RE.test(c) || seen[c + key(r)]) return;
      seen[c + key(r)] = 1; n[c] = (n[c] || 0) + 1;
    }); });
    return n;
  }
  // コードを入れかえる前に、コードの書いていない記録へ、送ったときのコードを書いておく
  function stamp() {
    var c = {}; c[SV] = get(SV + "code") || get(LK + "code"); c[LK] = get(LK + "code") || c[SV];
    [SV, LK].forEach(function (p) { var a = list(p + "mine"), hit = false; a.forEach(function (r) { if (own(r) && !r.code && c[p]) { r.code = c[p]; hit = true; } }); if (hit) put(p + "mine", JSON.stringify(a)); });
  }
  function use(to) { stamp(); put(SV + "code", to); put(LK + "code", to); }
  function told() {
    try { window.dispatchEvent(new Event("hoshitobu-mine")); } catch (e) {}
    try { window.dispatchEvent(new StorageEvent("storage", {key: null})); } catch (e) {}
    try { var a = document.activeElement; if (window.ScoreGrid && !(a && a.classList.contains("sg-in") && !a.readOnly)) window.ScoreGrid.refresh(); } catch (e) {}
  }
  // 表の点を、この機種の控えに合わせる。返り値：{add, fix, del}
  function merge(got, c) {
    var mine = list(SV + "mine"), at = {}, o = {add: 0, fix: 0, del: 0};
    mine.forEach(function (r, i) { if (own(r)) at[key(r)] = i; });
    (got.rows || []).forEach(function (r) {
      var i = at[key(r)], x = {kind: "practice", subject: r.subject, book: r.book, round: r.round, score: r.score, at: r.at || new Date(0).toISOString(), sections: r.sections || null, code: c, solved: r.solved};
      if (i === undefined) { at[key(r)] = mine.push(x) - 1; o.add++; return; }
      var m = mine[i], d = (Date.parse(r.at) || 0) - (Date.parse(m.at) || 0);
      if (m.score !== r.score && d > 3e5) { mine[i] = x; o.fix++; }          // ほかの機種で、あとから入れ直した点
      else if (m.score === r.score && !m.solved && r.solved) { m.solved = r.solved; o.fix++; }
    });
    var gone = {}; (got.gone || []).forEach(function (r) { gone[key(r)] = Date.parse(r.at) || 0; });   // ほかの機種で取り消した点
    function cut(a) { return a.filter(function (r) { return !(own(r) && gone[key(r)] && gone[key(r)] > (Date.parse(r.at) || 0)); }); }
    var left = cut(mine), lk = list(LK + "mine"), lk2 = cut(lk); o.del = mine.length - left.length;
    left.sort(function (a, b) { return (Date.parse(a && a.at) || 0) - (Date.parse(b && b.at) || 0); });
    if (o.add || o.fix || o.del) { if (!put(SV + "mine", JSON.stringify(left.slice(-300)))) throw new Error("この機種に保存できませんでした"); }
    if (lk2.length !== lk.length) put(LK + "mine", JSON.stringify(lk2));
    if (o.add || o.fix || o.del) told();
    return o;
  }
  function tori() {
    var c = code(); if (!RE.test(c)) return Promise.reject(new Error("この機種には、まだ回答者コードがありません"));
    return ask({action: "mine", code: c}).then(function (got) { var o = merge(got, c); o.all = got.rows.length; put(SV + "tori", "1"); put("hoshitobu-tori:at", String(Date.now())); return o; });
  }
  // 表の側を1つのコードにまとめ、控えのコードも書きかえる
  function matome(to) {
    stamp();
    return Object.keys(others(to)).reduce(function (p, from) {
      return p.then(function () { return ask({action: "matome", from: from, to: to}); }).then(function () {
        [SV, LK].forEach(function (k) { var a = list(k + "mine"); a.forEach(function (r) { if (own(r) && r.code === from) r.code = to; }); if (a.length) put(k + "mine", JSON.stringify(a)); });
      });
    }, Promise.resolve());
  }

  var CSS = ".hst{font-size:16px;line-height:1.75}.hst-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-top:10px}.hst-row input{width:9em;min-height:44px;padding:8px 10px;font-size:16px;letter-spacing:.12em;text-transform:uppercase;border:1px solid var(--line);border-radius:6px;background:var(--bg,transparent);color:inherit}.hst-row button{width:auto;margin:0;min-height:44px;padding:9px 16px}.hst-msg{margin:10px 0 0}.hst-msg:empty{display:none}.hst-q{margin-top:12px;padding:12px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}.hst-q p{margin:0}";
  function say(e, o) { e.textContent = o.add || o.fix || o.del ? [o.add && o.add + "件の点を取り寄せました", o.fix && o.fix + "件を新しい点に直しました", o.del && "取り消した" + o.del + "件を外しました"].filter(Boolean).join("。") + "。" : o.all ? "このコードで送った" + o.all + "件は、もう全部この機種にあります。" : "このコードで送った点は、まだありません。"; }
  function mount(box) {
    return can().then(function (y) {
      if (!y) { box.hidden = true; return; }
      var wrap = box.closest("[data-tori-wrap]"); if (wrap) wrap.hidden = false;
      if (!document.getElementById("hstCss")) { var st = el("style"); st.id = "hstCss"; st.textContent = CSS; document.head.appendChild(st); }
      box.textContent = ""; box.hidden = false; box.classList.add("hst");
      var row = el("div", "hst-row"), inp = el("input"), go = el("button", "primary", "点を取り寄せる"), q = el("div", "hst-q"), msg = el("p", "hst-msg");
      inp.maxLength = 6; inp.autocomplete = "off"; inp.spellcheck = false; inp.setAttribute("autocapitalize", "characters"); inp.setAttribute("aria-label", "回答者コード（6文字）"); inp.placeholder = "6文字"; inp.value = code();
      go.type = "button"; q.hidden = true; msg.setAttribute("role", "status"); row.append(inp, go); box.append(row, q, msg);
      function busy(b) { box.querySelectorAll("button,input").forEach(function (x) { x.disabled = b; }); }
      function run(p) { busy(true); msg.textContent = "取り寄せています…"; return p().then(tori).then(function (o) { say(msg, o); }).catch(function (e) { msg.textContent = e.message; }).then(function () { busy(false); q.hidden = true; }); }
      go.addEventListener("click", function () {
        var to = inp.value.trim().toUpperCase(); inp.value = to; msg.textContent = "";
        if (!RE.test(to)) { msg.textContent = "回答者コードは6文字の英数字です（0・O・1・I は使われていません）"; return; }
        var ot = others(to), cs = Object.keys(ot), same = function () { use(to); return Promise.resolve(); };
        if (!cs.length) { run(same); return; }
        q.textContent = ""; q.hidden = false;
        q.append(el("p", "", "この機種には、別のコード（" + cs.join("・") + "）で送った点が" + cs.reduce(function (a, c) { return a + ot[c]; }, 0) + "件あります。" + to + " にまとめると、どの機種でも全部の点が見え、集計でも1人の記録になります。"));
        var r = el("div", "hst-row"), yes = el("button", "primary", to + " にまとめる"), no = el("button", "secondary", "まとめずに取り寄せる"); yes.type = no.type = "button";
        yes.addEventListener("click", function () { run(function () { return matome(to).then(function () { use(to); }); }); });
        no.addEventListener("click", function () { run(same); }); r.append(yes, no); q.append(r); yes.focus();
      });
    });
  }
  window.HSTORI = {mount: mount, tori: tori, can: can, others: others};
  document.querySelectorAll("[data-tori]").forEach(function (b) { b.hidden = true; mount(b); });
  // 1度取り寄せた機種では、30分おきに自動で取り寄せる（本番の点数が集まる夜は休む）
  if (get(SV + "tori") === "1" && RE.test(code()) && Date.now() - (+get("hoshitobu-tori:at") || 0) > 18e5 && !(Date.now() > Date.parse("2027-01-16T18:00:00+09:00") && Date.now() < Date.parse("2027-01-19T00:00:00+09:00"))) {
    put("hoshitobu-tori:at", String(Date.now()));
    can().then(function (y) { if (y) tori().catch(function () {}); });
  }
})();
