(function () {
  "use strict";
  if (window.HoshitobuSync) return;
  var PREFIXES = ["kakomon.", "ruidai.", "hoshitobu-survey:", "hoshitobu-link:", "hoshitobu-hayaoshi:", "hoshitobu-study:", "hoshitobu-plan:", "hoshitobu-jikosaiten:", "hansha_zukei_", "keiryo_card_"];
  var EXACT = ["hoshitobu-books-pub", "sendScheduler"];
  var KEY = "hoshitobu-sync:key", STATUS = "hoshitobu-sync:status";
  var MAX_C = 900000, KEEPALIVE_MAX = 60000, TICK = 10000, SYNC_GAP = 600000;
  var PULL_GAP = 120000, RETRY_GAP = 60000;
  var isScore = function (k) { return k === "hoshitobu-survey:mine" || k === "hoshitobu-link:mine" || /^kakomon\..+\.history$/.test(k); };
  var ours = function (k) {
    return !!k && k !== "hoshitobu-hikitsugi:backup" && k !== "hoshitobu-study:run" && k.indexOf("hoshitobu-sync:") !== 0 &&
      (EXACT.indexOf(k) >= 0 || PREFIXES.some(function (p) { return k.indexOf(p) === 0; }));
  };
  var enc = new TextEncoder(), dec = new TextDecoder();

  function b64(bytes) { var s = ""; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  function unb64(s) { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function pipe(bytes, stream) { return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function sha256(text) { return crypto.subtle.digest("SHA-256", enc.encode(text)).then(function (b) { return new Uint8Array(b); }); }
  function parse(v) { try { return JSON.parse(v); } catch (e) { return undefined; } }
  function randomKey() { var u = new Uint8Array(16); crypto.getRandomValues(u); return b64(u); }

  function ids(key) {
    return Promise.all([sha256("hoshitobu-sync:id:" + key), sha256("hoshitobu-sync:enc:" + key)]).then(function (r) {
      return crypto.subtle.importKey("raw", r[1], {name: "AES-GCM"}, false, ["encrypt", "decrypt"]).then(function (k) { return {id: b64(r[0]), cryptoKey: k}; });
    });
  }
  function seal(obj, cryptoKey) {
    var raw = enc.encode(JSON.stringify(obj));
    var zipped = typeof CompressionStream === "function" ? pipe(raw, new CompressionStream("deflate-raw")).then(function (z) { return ["S1", z]; }, function () { return ["S0", raw]; }) : Promise.resolve(["S0", raw]);
    return zipped.then(function (m) {
      var iv = new Uint8Array(12); crypto.getRandomValues(iv);
      return crypto.subtle.encrypt({name: "AES-GCM", iv: iv}, cryptoKey, m[1]).then(function (ct) {
        var ctb = new Uint8Array(ct), all = new Uint8Array(12 + ctb.length); all.set(iv, 0); all.set(ctb, 12);
        return m[0] + "." + b64(all);
      });
    });
  }
  function open(c, cryptoKey) {
    var m = /^(S[01])\.([A-Za-z0-9_-]+)$/.exec(c || "");
    if (!m) return Promise.reject(new Error("bad"));
    var all = unb64(m[2]);
    return crypto.subtle.decrypt({name: "AES-GCM", iv: all.subarray(0, 12)}, cryptoKey, all.subarray(12)).then(function (pt) {
      var u = new Uint8Array(pt);
      if (m[1] === "S1") { if (typeof DecompressionStream !== "function") throw new Error("old"); return pipe(u, new DecompressionStream("deflate-raw")); }
      return u;
    }).then(function (u) {
      var o = JSON.parse(dec.decode(u));
      if (!o || o.v !== 1 || !o.d || typeof o.d !== "object") throw new Error("bad");
      return o;
    });
  }

  var tOf = function (x) { return x && typeof x === "object" ? (Date.parse(x.at || x.date || x.savedAt || x.finishedAt || "") || null) : null; };
  function sortByTime(out) { if (out.length && out.every(function (x) { return tOf(x) !== null; })) out.sort(function (p, q) { return tOf(p) - tOf(q); }); return out; }
  function mergeAny(a, b) {
    if (a === undefined || a === null) return b;
    if (b === undefined || b === null) return a;
    if (Array.isArray(a) && Array.isArray(b)) {
      var seen = {}, out = [];
      a.concat(b).forEach(function (x) { var s = JSON.stringify(x); if (!seen[s]) { seen[s] = 1; out.push(x); } });
      return sortByTime(out);
    }
    if (typeof a === "number" && typeof b === "number") return Math.max(a, b);
    if (typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      var o = {}; Object.keys(a).forEach(function (k) { o[k] = a[k]; });
      Object.keys(b).forEach(function (k) { o[k] = mergeAny(a[k], b[k]); });
      return o;
    }
    if (typeof a === "string" && typeof b === "string" && a.length > b.length && a.indexOf(b) === 0) return a;
    return b;
  }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function isObj(x) { return x && typeof x === "object" && !Array.isArray(x); }
  function merge3Any(b, m, c) {
    if (same(m, c)) return m;
    if (b === undefined) return mergeAny(m, c);
    if (same(m, b)) return c;
    if (same(c, b)) return m;
    if (m === undefined) return c;
    if (c === undefined) return m;
    if (Array.isArray(m) && Array.isArray(c)) {
      var bs = {}, ms = {}, cs = {}, out = [], done = {};
      (Array.isArray(b) ? b : []).forEach(function (x) { bs[JSON.stringify(x)] = 1; });
      m.forEach(function (x) { ms[JSON.stringify(x)] = 1; });
      c.forEach(function (x) { cs[JSON.stringify(x)] = 1; });
      m.concat(c).forEach(function (x) {
        var s = JSON.stringify(x); if (done[s]) return; done[s] = 1;
        if (ms[s] && cs[s]) out.push(x);
        else if (ms[s]) { if (!bs[s]) out.push(x); }
        else if (!bs[s]) out.push(x);
      });
      return sortByTime(out);
    }
    if (isObj(m) && isObj(c)) {
      var o = {}, bb = isObj(b) ? b : {}, seen = {};
      Object.keys(m).concat(Object.keys(c)).forEach(function (k) {
        if (seen[k]) return; seen[k] = 1;
        var v = merge3Any(bb[k], m[k], c[k]); if (v !== undefined) o[k] = v;
      });
      return o;
    }
    if (typeof m === "string" && typeof c === "string") {
      if (m.length > c.length && m.indexOf(c) === 0) return m;
      if (c.length > m.length && c.indexOf(m) === 0) return c;
    }
    return same(m, b) ? c : m;
  }
  function merge3Raw(b, m, c) {
    if (m === c) return m;
    if (b !== undefined && m === b) return c;
    if (b !== undefined && c === b) return m;
    if (m === undefined) return c;
    if (c === undefined) return m;
    var pm = parse(m), pc = parse(c), pb = b === undefined ? undefined : parse(b);
    if (pm === undefined || pc === undefined) {
      if (m.length > c.length && m.indexOf(c) === 0) return m;
      if (c.length > m.length && c.indexOf(m) === 0) return c;
      return b !== undefined && m !== b ? m : c;
    }
    return JSON.stringify(merge3Any(b === undefined || pb === undefined ? undefined : pb, pm, pc));
  }
  function mergeAll(base, mine, cloud) {
    var out = {}, seen = {};
    Object.keys(mine).concat(Object.keys(cloud)).forEach(function (k) {
      if (seen[k] || !ours(k)) return; seen[k] = 1;
      var v = merge3Raw(base ? base[k] : undefined, mine[k], cloud[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  function mapSame(a, b) {
    var ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every(function (k) { return a[k] === b[k]; });
  }

  function collect() {
    var d = {};
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (ours(k)) d[k] = localStorage.getItem(k); } } catch (e) {}
    return d;
  }
  function idb(mode, fn) {
    return new Promise(function (ok) {
      try {
        var rq = indexedDB.open("hoshitobu-sync", 1);
        rq.onupgradeneeded = function () { rq.result.createObjectStore("kv"); };
        rq.onerror = function () { ok(undefined); };
        rq.onsuccess = function () {
          var db = rq.result, res;
          try {
            var tx = db.transaction("kv", mode); res = fn(tx.objectStore("kv"));
            tx.oncomplete = function () { db.close(); ok(res && "result" in res ? res.result : undefined); };
            tx.onerror = tx.onabort = function () { db.close(); ok(undefined); };
          } catch (e) { try { db.close(); } catch (x) {} ok(undefined); }
        };
      } catch (e) { ok(undefined); }
    });
  }
  function baseGet(id) { return idb("readonly", function (s) { return s.get(id); }); }
  function baseSet(id, d) { return idb("readwrite", function (s) { return s.put(d, id); }); }
  function baseDel(id) { return idb("readwrite", function (s) { return s.delete(id); }); }

  function dbUrl() {
    var u = window.HOSHITOBU_SYNC_URL || (window.HOSHITOBU_FIREBASE && window.HOSHITOBU_FIREBASE.databaseURL) || "";
    return String(u).replace(/\/+$/, "");
  }
  function docUrl(id) { var b = dbUrl(); return b ? b + "/sync/" + id + ".json" : ""; }
  function fail(code, msg) { var e = new Error(msg); e.code = code; return e; }
  function http(method, url, headers, body, keepalive) {
    return fetch(url, {method: method, headers: headers, body: body, cache: "no-store", keepalive: !!keepalive}).catch(function () { throw fail("net", "通信できませんでした"); });
  }
  function readDoc(url) {
    return http("GET", url, {"X-Firebase-ETag": "true"}).then(function (r) {
      if (r.status === 401 || r.status === 403) throw fail("deny", "つなぎ先がまだ使えません");
      if (!r.ok) throw fail("http", "つなぎ先から、うまく読めませんでした");
      var etag = r.headers.get("ETag");
      return r.json().then(function (j) { return {etag: etag, doc: j && typeof j.c === "string" ? j : null}; });
    });
  }
  function newVer() { var u = new Uint8Array(9); crypto.getRandomValues(u); return b64(u); }
  function readVer(url) {
    return http("GET", url.replace(/\.json$/, "/v.json"), {}).then(function (r) {
      if (r.status === 401 || r.status === 403) throw fail("deny", "つなぎ先がまだ使えません");
      if (!r.ok) throw fail("http", "つなぎ先から、うまく読めませんでした");
      return r.json().then(function (j) { return typeof j === "string" ? j : ""; });
    });
  }
  function writeDoc(url, c, etag, keepalive, ver) {
    var h = {"Content-Type": "application/json", "X-Firebase-ETag": "true"}; if (etag) h["if-match"] = etag;
    return http("PUT", url, h, JSON.stringify({c: c, v: ver, at: {".sv": "timestamp"}}), keepalive).then(function (r) {
      if (r.status === 412) return "conflict";
      if (r.status === 401 || r.status === 403) throw fail("deny", "つなぎ先がまだ使えません");
      if (!r.ok) throw fail("http", "つなぎ先に、うまく送れませんでした");
      return r.headers.get("ETag") || "";
    });
  }

  function setStatus(ok, msg, code) {
    try { localStorage.setItem(STATUS, JSON.stringify({at: Date.now(), ok: !!ok, msg: msg, code: code || ""})); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent("hoshitobu-sync-status", {detail: {ok: !!ok, msg: msg}})); } catch (e) {}
  }
  function getStatus() { try { return JSON.parse(localStorage.getItem(STATUS) || "null"); } catch (e) { return null; } }
  function getKey() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }

  var running = null, lastEtag = "", lastSyncAt = 0, failedAt = 0;
  function syncOnce() {
    var key = getKey();
    if (!key) return Promise.resolve({skipped: true});
    if (!window.crypto || !crypto.subtle) { setStatus(false, "このブラウザでは、記録をそろえられません", "old"); return Promise.resolve({ok: false}); }
    var url, me;
    return ids(key).then(function (x) {
      me = x; url = docUrl(me.id);
      if (!url) throw fail("conf", "つなぎ先が決まっていません");
      return baseGet(me.id);
    }).then(function (baseRec) {
      var base = baseRec && baseRec.d ? baseRec.d : null;
      if (base && baseRec.v && mapSame(collect(), base)) {
        return readVer(url).then(function (v) {
          if (v && v === baseRec.v) { lastSyncAt = Date.now(); setStatus(true, "そろっています"); return {ok: true, changed: []}; }
          return attempt(1);
        });
      }
      var knownEtag = baseRec && baseRec.etag || lastEtag;
      if (base && baseRec.v && knownEtag) {
        return readVer(url).then(function (v) {
          if (!v || v !== baseRec.v) return attempt(1);
          var mine = collect(), ver = newVer();
          return seal({v: 1, at: new Date().toISOString(), d: mine}, me.cryptoKey).then(function (c) {
            if (c.length > MAX_C) return attempt(1);
            return writeDoc(url, c, knownEtag, false, ver).then(function (res) {
              if (res === "conflict") return attempt(1);
              lastEtag = res || "";
              return baseSet(me.id, {d: mine, at: Date.now(), v: ver, etag: lastEtag}).then(function () {
                lastSyncAt = Date.now(); setStatus(true, "そろえました"); return {ok: true, changed: []};
              });
            });
          });
        });
      }
      function attempt(n) {
        return readDoc(url).then(function (r) {
          var mine = collect(), cloud = null;
          var open_ = r.doc ? open(r.doc.c, me.cryptoKey).then(function (o) { cloud = o.d; }, function () { throw fail("dec", "クラウドの記録を読めませんでした（合言葉がちがう可能性があります）"); }) : Promise.resolve();
          return open_.then(function () {
            var merged = cloud ? mergeAll(base, mine, cloud) : mergeAll(null, mine, {});
            var needPush = !cloud || !mapSame(merged, cloud);
            var tooBig = false, step = Promise.resolve(null), ver = r.doc && typeof r.doc.v === "string" ? r.doc.v : "";
            if (needPush) {
              step = seal({v: 1, at: new Date().toISOString(), d: merged}, me.cryptoKey).then(function (c) {
                if (c.length > MAX_C) { tooBig = true; return null; }
                ver = newVer();
                return writeDoc(url, c, r.etag || "", false, ver);
              });
            }
            return step.then(function (res) {
              if (res === "conflict") { if (n >= 3) throw fail("busy", "ほかの機種と同時になり、そろえられませんでした"); return attempt(n + 1); }
              if (typeof res === "string") lastEtag = res; else lastEtag = r.etag || "";
              var changed = [];
              Object.keys(merged).forEach(function (k) {
                if (localStorage.getItem(k) === (k in mine ? mine[k] : null) && merged[k] !== mine[k]) { try { localStorage.setItem(k, merged[k]); changed.push(k); } catch (e) {} }
              });
              Object.keys(mine).forEach(function (k) {
                if (!(k in merged) && localStorage.getItem(k) === mine[k]) { try { localStorage.removeItem(k); changed.push(k); } catch (e) {} }
              });
              var after = tooBig ? Promise.resolve() : baseSet(me.id, {d: merged, at: Date.now(), v: ver, etag: lastEtag});
              return after.then(function () {
                lastSyncAt = Date.now();
                if (tooBig) setStatus(false, "記録が多すぎて送れません", "big"); else setStatus(true, "そろえました");
                if (changed.length) redraw(changed);
                return {ok: !tooBig, changed: changed};
              });
            });
          });
        });
      }
      return attempt(1);
    }).catch(function (e) {
      setStatus(false, e && e.code && e.message ? e.message : "そろえられませんでした", e && e.code || "err");
      return {ok: false, code: e && e.code};
    });
  }
  function redraw(changed) {
    try { window.dispatchEvent(new CustomEvent("hoshitobu-sync", {detail: {changed: changed}})); } catch (e) {}
    try { window.dispatchEvent(new StorageEvent("storage", {key: null})); } catch (e) {}
    try {
      var el = document.activeElement;
      if (window.ScoreGrid && !(el && el.classList && el.classList.contains("sg-in") && !el.readOnly) && changed.some(isScore)) window.ScoreGrid.refresh();
    } catch (e) {}
  }
  function syncNow() {
    if (running) return running;
    running = syncOnce().then(function (r) { running = null; if (r && r.ok === false) failedAt = Date.now(); return r; }, function () { running = null; failedAt = Date.now(); return {ok: false}; });
    return running;
  }

  var cachedBase = null, cachedId = "";
  function dirtyLevel() {
    var key = getKey(); if (!key) return Promise.resolve(0);
    return ids(key).then(function (me) {
      return baseGet(me.id).then(function (rec) {
        cachedId = me.id; cachedBase = rec && rec.d || null;
        var mine = collect();
        if (!cachedBase) return 1;
        if (mapSame(mine, cachedBase)) return 0;
        return Object.keys(mine).concat(Object.keys(cachedBase)).some(function (k) { return isScore(k) && mine[k] !== cachedBase[k]; }) ? 2 : 1;
      });
    }).catch(function () { return 0; });
  }
  function tick() {
    if (document.visibilityState !== "visible" || !getKey() || Date.now() - failedAt < RETRY_GAP) return;
    dirtyLevel().then(function (d) {
      var gap = Date.now() - lastSyncAt;
      if (d === 2 || (d === 1 && gap >= SYNC_GAP) || (d === 0 && gap >= PULL_GAP)) syncNow();
    });
  }
  function pushOnHide() {
    var key = getKey(); if (!key || running) return;
    ids(key).then(function (me) {
      return baseGet(me.id).then(function (rec) {
        var base = rec && rec.d, mine = collect();
        var et = rec && rec.etag || lastEtag;
        if (!base || mapSame(mine, base) || !et) return;
        return seal({v: 1, at: new Date().toISOString(), d: mine}, me.cryptoKey).then(function (c) {
          if (c.length > KEEPALIVE_MAX) return;
          var u = docUrl(me.id); if (!u) return;
          var ver = newVer();
          return writeDoc(u, c, et, true, ver).then(function (res) {
            if (typeof res === "string" && res !== "conflict") { lastEtag = res; return baseSet(me.id, {d: mine, at: Date.now(), v: ver, etag: res}); }
          }).catch(function () {});
        });
      });
    }).catch(function () {});
  }

  var started = false;
  function start() {
    if (started || !getKey()) return; started = true;
    var first = function () { syncNow(); };
    if (typeof requestIdleCallback === "function") requestIdleCallback(function () { setTimeout(first, 300); }, {timeout: 1500}); else setTimeout(first, 1500);
    setInterval(tick, TICK);
    var back = function () { if (getKey() && Date.now() - lastSyncAt > 30000) syncNow(); };
    window.addEventListener("pageshow", function (e) { if (e.persisted) back(); });
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "hidden") pushOnHide();
      else if (Date.now() - lastSyncAt > 30000) syncNow();
    });
  }

  function connect(key) {
    if (!/^[A-Za-z0-9_-]{22}$/.test(key || "")) return false;
    try { localStorage.setItem(KEY, key); } catch (e) { return false; }
    started = false; lastEtag = ""; start(); return true;
  }
  function disconnect() {
    var key = getKey();
    try { localStorage.removeItem(KEY); localStorage.removeItem(STATUS); } catch (e) {}
    if (!key) return Promise.resolve();
    return ids(key).then(function (me) { return baseDel(me.id); }).catch(function () {});
  }
  function deleteCloud() {
    var key = getKey(); if (!key) return Promise.resolve(false);
    return ids(key).then(function (me) {
      var u = docUrl(me.id); if (!u) throw fail("conf", "つなぎ先が決まっていません");
      return http("DELETE", u, {}).then(function (r) {
        if (r.status === 401 || r.status === 403) throw fail("deny", "つなぎ先がまだ使えません");
        if (!r.ok) throw fail("http", "消せませんでした");
        return baseDel(me.id);
      });
    }).then(function () { return true; });
  }
  window.HoshitobuSync = {newKey: randomKey, key: getKey, status: getStatus, connect: connect, disconnect: disconnect, syncNow: syncNow, deleteCloud: deleteCloud, supported: function () { return !!(window.crypto && crypto.subtle && window.indexedDB); }};
  start();
})();
