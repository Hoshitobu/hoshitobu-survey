/* 人とのつながりの部品（window.HSSocial）。2026-12-02
 * 本人「人とのつながりが、こういうサービスには最も重要だと思っていて」
 * 芯は「同じ時刻に、同じ問題を、同じように解いている人がいると分かること」。
 *
 * 集計サーバー（Cloudflare の worker.js「つながり」、使えないときは Apps Script の Code.gs の SOCIAL の節）の action を呼ぶ：
 *   ping（いま解いている人）・join（会場の回に参加）・say（決まった一言）・stamp（スタンプ）・kaijoScore（会場の回の点数）・social（まとめて読む）
 * - 名前・メールは聞かない。自由な文字は送らない（一言・スタンプは下の表の番号だけ）
 * - 端末ごとのランダムな文字列 dev は localStorage「hoshitobu-social:dev」。サーバーは dev をそのまま残さない
 * - サーバーが古い（action が無い・エラー・つながらない）ときは、どの関数も null を返す。呼ぶ側は部品ごと何も出さない（壊れない）
 * - 先に GET social を1回読み、使えないと分かったら POST も送らない
 * 一言・スタンプの表は Code.gs の SOCIAL.says・SOCIAL.stamps と同じ。変えるときは両方を同時に直す。
 */
(function () {
  "use strict";
  // 点数集計の Apps Script（kakomon/hoshitobu-link.js と同じ）。app-config.js の SURVEY_API_URL があればそちら
  var DEFAULT_API = "https://script.google.com/macros/s/AKfycbzweAZmpLGl2PB5OcjPVMm3oakEWJh2av8DbAeorch-Sr1iaYU9E_GSY6SR0z0EjDlx/exec";
  function apiUrl() { return window.SURVEY_API_URL || DEFAULT_API; }

  var SAYS = [
    "時間が足りなかった",
    "前半で時間を使いすぎた",
    "途中の大問で手が止まった",
    "マークを塗るのに時間がかかった",
    "計算ミスが多かった",
    "知らない知識が出てきた",
    "集中が続かなかった",
    "見直しの時間が残った",
    "思ったより解けた",
    "最後まで解ききった"
  ];
  var STAMPS = ["おつかれ", "自分も", "わかる", "次がんばろう", "ナイス"];

  // ---- この端末に残すもの（使えない機種でも止まらない）
  var ls = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 容量・プライベート */ } }
  };
  var DEV_KEY = "hoshitobu-social:dev", MINE_KEY = "hoshitobu-social:mine";
  var memDev = null;
  function dev() {
    var d = ls.get(DEV_KEY);
    if (d && /^[A-Za-z0-9_-]{16,64}$/.test(d)) return d;
    if (!memDev) {
      var a = new Uint8Array(18), chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      (window.crypto || window.msCrypto).getRandomValues(a);
      memDev = Array.prototype.map.call(a, function (x) { return chars[x % 64]; }).join("");
    }
    ls.set(DEV_KEY, memDev);
    return memDev;
  }
  // 押したもの（参加・一言・スタンプ・点数）を覚えておく。ボタンの「押した」表示のためだけ
  function mine() { try { var m = JSON.parse(ls.get(MINE_KEY) || "{}"); return m && typeof m === "object" ? m : {}; } catch (e) { return {}; } }
  function remember(key, val) { var m = mine(); m[key] = val; ls.set(MINE_KEY, JSON.stringify(m)); }

  // ---- サーバー
  var state = "unknown";        // unknown | ok | off
  var SUM = null, SUM_AT = 0, SUM_P = null;
  // 受け口は2つ。新しい方（Cloudflare。順番待ちが無い）が使えればそちら、使えなければ今までの Apps Script（2026-12-29 本人「Cloudflareに移行したほうがいい」）
  var CF = "https://hoshitobu-question.hoshitobu.workers.dev/t", via = "";
  function getCF() {
    var c = window.AbortController ? new AbortController() : null, t = c && setTimeout(function () { c.abort(); }, 4000);
    return fetch(CF, {cache: "no-store", signal: c ? c.signal : undefined}).then(function (r) { return r.json(); }).then(function (s) { clearTimeout(t); return s && s.ok === true && s.v === 2 && s.join ? s : null; }, function () { clearTimeout(t); return null; });
  }
  function getSum() {
    if (via === "gas") return getJSON("social");
    return getCF().then(function (s) { if (s) { via = "cf"; return s; } if (via === "cf") throw new Error("cf"); via = "gas"; return getJSON("social"); });
  }
  function getJSON(action) {
    var u = apiUrl();
    return fetch(u + (u.indexOf("?") >= 0 ? "&" : "?") + "action=" + action, {cache: "no-store"}).then(function (r) { return r.json(); });
  }
  function postJSON(body) {
    // text/plain で送ると CORS のプリフライトが起きず、Apps Script でも受け取れる（hoshitobu-link.js と同じ）
    return fetch(via === "cf" ? CF : apiUrl(), {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)})
      .then(function (r) { return r.json(); });
  }
  // サーバーの一言・スタンプの表が、この表と同じか
  function sameTable(s) {
    return Array.isArray(s.says) && Array.isArray(s.stamps) && s.says.join("\n") === SAYS.join("\n") && s.stamps.join("\n") === STAMPS.join("\n");
  }
  /** まとめて読む（30秒は手元の写しを使う）。使えないときは null */
  function summary(fresh) {
    if (state === "off") return Promise.resolve(null);
    if (!fresh && SUM && Date.now() - SUM_AT < 30000) return Promise.resolve(SUM);
    if (!fresh && SUM_P) return SUM_P;
    SUM_P = getSum().then(function (s) {
      if (!s || s.ok !== true || typeof s.join !== "object" || typeof s.score !== "object") { state = "off"; return null; }
      state = "ok"; s.tableOk = sameTable(s); SUM = s; SUM_AT = Date.now(); return s;
    }).catch(function () { if (SUM) return SUM; state = "off"; return null; })   // 1回でも読めていれば、次に読めなくても前の数のまま続ける
      .then(function (s) { SUM_P = null; return s; });
    return SUM_P;
  }
  function ready() { return state === "ok" ? Promise.resolve(true) : summary().then(function (s) { return !!s; }); }
  /** 送る。使えないときは null、はじかれたときは {ok:false, error} */
  // サーバーが順番待ちで受け取れなかったとき（「混み合っています」。記録はされていない）は、間をあけて自動で送り直す。
  // つながらなかったときは、記録されたか分からないので送り直さない（2026-12-29）
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function post(body, left, onWait) {
    return postJSON(body).catch(function () { return null; }).then(function (r) {
      if (!r || r.ok || !left || !/混み合/.test(String(r.error || ""))) return r;
      if (onWait) onWait();
      return wait(2500 + Math.random() * 5000).then(function () { return post(body, left - 1, null); });
    });
  }
  function send(body, retry, onWait) {
    return ready().then(function (ok) {
      if (!ok) return null;
      body.dev = dev();
      return post(body, retry === undefined ? 5 : retry, onWait);
    }).then(function (r) {
      if (r && r.ok) SUM_AT = 0;   // 次に読むときは新しく
      return r || null;
    });
  }
  function tgt(t) { return t && t.round ? {round: String(t.round)} : t && t.exam ? {exam: String(t.exam)} : null; }
  function key(t) { return t.round ? "r:" + t.round : "e:" + t.exam; }

  window.HSSocial = {
    SAYS: SAYS, STAMPS: STAMPS,
    dev: dev, mine: mine, key: function (t) { var x = tgt(t); return x ? key(x) : ""; },
    available: ready,
    /** 受け口："cf"（人数を数えても混み合わない）か "gas" */
    get via() { return via; },
    summary: summary,
    /** いま解いている人。t = {exam} か {round}。返り値 {ok, n}（直近90分の人数。自分を含む）か null */
    ping: function (t) {
      var x = tgt(t); if (!x) return Promise.resolve(null);
      var b = {action: "ping"}; Object.keys(x).forEach(function (k) { b[k] = x[k]; });
      // サーバーは同じ端末を90分のあいだ1回だけ数える。だから送るのも90分に1回にして、人数は「読む」方（順番待ちがいらない）で取る
      var pk = "hoshitobu-social:ping:" + key(x), at = +ls.get(pk) || 0, read = function () { return summary().then(function (s) { return s ? {ok: true, n: (s.now && s.now[key(x)]) || 0} : null; }); };
      if (Date.now() - at < 91 * 60000) return read();
      return wait(Math.random() * 12000).then(function () { return send(b, 0); }).then(function (r) { if (r && r.ok) { ls.set(pk, Date.now()); return r; } return read(); });
    },
    join: function (round, onWait) {
      return send({action: "join", round: String(round)}, 5, onWait).then(function (r) { if (r && r.ok) remember("join:" + round, Date.now()); return r; });
    },
    say: function (t, i) {
      var x = tgt(t); if (!x) return Promise.resolve(null);
      var b = {action: "say", say: i}; Object.keys(x).forEach(function (k) { b[k] = x[k]; });
      return send(b).then(function (r) { if (r && r.ok) remember("say:" + key(x), i); return r; });
    },
    stamp: function (t, sayIdx, stampIdx) {
      var x = tgt(t); if (!x) return Promise.resolve(null);
      var b = {action: "stamp", say: sayIdx, stamp: stampIdx}; Object.keys(x).forEach(function (k) { b[k] = x[k]; });
      return send(b).then(function (r) { if (r && r.ok) remember("stamp:" + key(x) + ":" + sayIdx + ":" + stampIdx, 1); return r; });
    },
    /** 会場の回の点数。sections は大問ごとの点の配列（入れていない大問は null）か省略 */
    kaijoScore: function (round, sid, score, sections, onWait) {
      var b = {action: "kaijoScore", round: String(round), sid: String(sid), score: score};
      if (sections && sections.length) b.sections = sections;
      return send(b, 5, onWait).then(function (r) {
        if (r && r.ok) remember("score:" + round + ":" + sid, {score: score, sections: sections || null, at: Date.now()});
        return r;
      });
    }
  };
})();
