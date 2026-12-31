/* 自己採点の部品（入力・紙の読み取り・採点）。jikosaiten.html と、ほかのページ（会場 kaijo.html など）から呼べる形にしたもの。
 * 本人の言葉（2026-12-02）：「マークシートは、紙に書き込むのも、画面に入力するのも、両方ともできるようにしておいた方がいい」
 *
 * ■ 読みこみ（ページのはじめの方で。jikosaiten-config.js が無ければ、この部品が自分で読みこむ）
 *     <script src="jikosaiten/jikosaiten-config.js"></script>   … 本番の科目・日程
 *     <script src="kakomon/hoshitobu-link.js"></script>          … 「みんなの集計に送る」を使うときだけ
 *     <script src="jikosaiten/jiko-core.js"></script>
 *   紙の読み取り（sheet-layout.js・omr.js）は、ボタンを押したときに自分で読みこむ。
 *
 * ■ 使い方
 *   var ctrl = HSJiko.mount(要素, 試験id, opts)
 *     試験id … jikosaiten/answers/index.json の id（例 "2026-honshi-chem"・"2026-IA"）か、本番の id（例 "2027-honshi-chem"）
 *     opts.cards    … true（既定）：入力と結果を .card で囲む。false：囲まない（すでに .card の中に置くとき）
 *     opts.send     … true（既定）：結果に「みんなの集計に送る」「このサイトの集計と比べる」を出す
 *     opts.omr      … "auto"（既定）：練習の年度だけ「用紙を印刷する」「塗った用紙を撮って読み取る」を出す。true / false で決め打ち
 *     opts.noScroll … true なら開いたときにスクロールしない
 *     opts.onChange(id, 入力の数) … 答えが変わったとき
 *     opts.onScore({id, sid, title, total, full, per, sections}) … 「採点する」を押して点が出たとき
 *         sections は大問ごとの点の配列（J.qs の順。入れていない大問・数えない選択問題は null）
 *   ctrl.refresh() … 設定（1日目の夜は点数を見ない など）を変えたあとに描き直す
 *   ctrl.destroy() … 片づける
 *   HSJiko.inputCount(試験id) … この機種に保存した答えの数
 *
 * ■ 会場ページ（kaijo.html）の約束の関数
 *   window.KaijoSheet.mount(el, {round, exams}) … exams（kakomon-data.js の行）から科目を選んで、上の部品を入れる。
 *   採点したら window.HSKaijo.setScore(sid, total, sections) を呼ぶ（送るのは本人が確かめてから）。
 *
 * 保存：localStorage「hoshitobu-jikosaiten:<試験id>」= {a: {解答のキー: 記号}, omr: {解答のキー: 読み取りの印}, n, nq, scored, at}
 *       設定「hoshitobu-jikosaiten:settings」= {hide: 1日目の夜は点数を見ない, pad: キーパッドで入れる}
 */
(function () {
  "use strict";
  if (window.HSJiko) return;
  var SELF = document.currentScript && document.currentScript.src;
  var BASE = SELF ? new URL("../", SELF).href : new URL("./", location.href).href;
  var KANA = "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン";
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]; }); };
  var ls = {
    get: function (k) { try { return JSON.parse(localStorage.getItem("hoshitobu-jikosaiten:" + k) || "null"); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem("hoshitobu-jikosaiten:" + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem("hoshitobu-jikosaiten:" + k); } catch (e) {} },
  };
  var toast = function (m, warn, heart) { if (window.hsFx) window.hsFx.toast(m, warn, heart); };
  var settings = function () { var s = ls.get("settings") || {}; return {hide: s.hide !== false, pad: s.pad}; };
  var saveSetting = function (k, v) { var s = ls.get("settings") || {}; s[k] = v; ls.set("settings", s); };
  var disp = function (v) { return v === "-" ? "−" : v === "" || v === undefined || v === null ? "・" : v; };
  var OPENED = Date.now();

  // ------------------------------------------------ 読みこみの道具
  var CACHE = {};
  function fetchJson(path, fresh) {
    if (!fresh && CACHE[path]) return CACHE[path];
    var p = fetch(BASE + path, {cache: fresh ? "no-cache" : "default"}).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    CACHE[path] = p.then(function (x) { if (!x) delete CACHE[path]; return x; });
    return CACHE[path];
  }
  var SCRIPTS = {};
  function loadScript(path) {
    if (SCRIPTS[path]) return SCRIPTS[path];
    SCRIPTS[path] = new Promise(function (resolve, reject) {
      var s = document.createElement("script"); s.src = BASE + path;
      s.onload = resolve; s.onerror = function () { delete SCRIPTS[path]; reject(new Error("load " + path)); };
      document.head.appendChild(s);
    });
    return SCRIPTS[path];
  }
  function ready() { return window.JIKOSAITEN ? Promise.resolve() : loadScript("jikosaiten/jikosaiten-config.js?v=20261229a"); }
  function loadOmr() {
    return (window.HSSheet ? Promise.resolve() : loadScript("jikosaiten/sheet-layout.js?v=20261228a"))
      .then(function () { return window.HSOmr ? null : loadScript("omr.js?v=20261202b"); });
  }
  var answersPath = function (id) { return "jikosaiten/answers/" + encodeURIComponent(id) + ".json"; };
  function inputCount(id) { var r = ls.get(id); return r && r.a ? Object.keys(r.a).filter(function (k) { return r.a[k] !== ""; }).length : 0; }

  // ------------------------------------------------ 見た目（このページだけで完結するように、部品が自分で入れる）
  var CSS = [
    ".js-days{margin:0 0 4px}.js-days h3{font-size:15px;font-weight:700;color:var(--sub);margin:16px 0 8px}.js-days h3:first-child{margin-top:4px}",
    ".js-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}",
    ".js-pick button{margin:0;text-align:left;padding:8px 12px;font-size:15px;line-height:1.45;min-height:52px}",
    ".js-pick button small{display:block;font-size:14px;font-weight:400;color:var(--sub)}",
    ".js-pick button[aria-current=\"true\"]{border-color:var(--ink);box-shadow:inset 0 0 0 1px var(--ink)}",
    ".js-box{margin:0}.js-box+.js-box{margin-top:24px}.js-box>h2.js-h{font-size:17px;margin:0 0 12px}",
    ".js-status{font-size:16px;margin:0 0 12px}.js-src{font-size:14px;color:var(--sub);margin:8px 0 0}",
    ".js-q{margin:0 0 20px}.js-q h3{font-size:16px;font-weight:700;margin:0 0 6px;padding-bottom:4px;border-bottom:1px solid var(--line-strong)}",
    ".js-q h3 small{font-weight:400;color:var(--sub);font-size:14px}",
    ".js-row{display:grid;grid-template-columns:2.6em minmax(0,1fr);align-items:center;gap:0 6px;padding:3px 0;border-bottom:1px solid var(--line);border-radius:var(--radius);scroll-margin:80px 0 140px}",
    ".js-row:focus{outline:2px solid var(--accent);outline-offset:1px}",
    ".js-row>b{font-size:15px;text-align:center;font-variant-numeric:tabular-nums;cursor:pointer}",
    ".js-row.is-cur{box-shadow:inset 3px 0 0 var(--accent);background:var(--accent-soft)}",
    ".js-row.omr-double,.js-row.omr-faint{box-shadow:inset 3px 0 0 var(--warn);background:var(--warn-soft)}",
    ".js-row.omr-blank{box-shadow:inset 3px 0 0 var(--faint);background:var(--tint)}",
    ".js-why{grid-column:2;font-size:14px;color:var(--ink);margin:2px 0 1px;line-height:1.5}",
    ".js-bub{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:3px}",
    ".js-bub button{margin:0;padding:0;height:34px;min-width:0;border:1px solid var(--line-strong);border-radius:999px;background:transparent;color:var(--sub);font-size:14px;font-family:inherit;cursor:pointer}",
    ".js-bub button:hover{border-color:var(--ink);color:var(--ink)}",
    ".js-bub button[aria-pressed=\"true\"]{background:var(--ink);border-color:var(--ink);color:var(--bg);font-weight:700}",
    ".js-more{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 0}.js-more button{width:auto;margin:0;padding:6px 12px;font-size:14px}",
    ".js-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}.js-acts button,.js-acts a.js-btn{width:auto;margin:0;min-height:44px;padding:0 18px}",
    "a.js-btn{display:inline-flex;align-items:center;border:1px solid var(--line-strong);border-radius:var(--radius);color:var(--ink);font-size:16px;font-weight:700;text-decoration:none}a.js-btn:hover{border-color:var(--ink)}",
    ".js-total{font-size:16px;margin:0 0 12px}.js-total b{font-size:40px;font-weight:300;letter-spacing:.02em;margin-right:4px}",
    ".js-tbl{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums}",
    ".js-tbl th,.js-tbl td{padding:6px 4px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}",
    ".js-tbl th{color:var(--sub);font-weight:700}.js-tbl th:first-child,.js-tbl td:first-child{text-align:left}",
    ".js-tbl td.ans{white-space:normal}.js-tbl tr.is-off td{color:var(--faint)}",
    ".js-mk{font-weight:700;display:inline-block;min-width:1.2em;text-align:center}.js-mk.o{color:var(--ok)}.js-mk.x{color:var(--warn)}.js-mk.p{color:var(--ink)}",
    "details.js-det{margin-top:16px}details.js-det summary{cursor:pointer;font-size:16px;font-weight:700}",
    ".js-scroll{overflow-x:auto}.js-form{display:grid;gap:10px;margin-top:12px}.js-form label.ttl{font-size:15px;font-weight:700}.js-cmp{margin-top:12px}",
    ".js-opt{display:flex;gap:10px;align-items:flex-start;font-size:16px;cursor:pointer}.js-opt input{width:18px;height:18px;flex:none;margin:4px 0 0}",
    ".js-omr{margin:0 0 16px;padding:12px 14px;border:1px solid var(--line-strong);border-radius:var(--radius);background:var(--surface-2)}",
    ".js-omr h3{font-size:16px;margin:0 0 4px}.js-omr .js-acts{margin-top:10px}",
    ".js-omr details{margin-top:10px}.js-omr details summary{cursor:pointer;font-size:15px;color:var(--sub)}",
    ".js-omr canvas,.js-omr img{display:block;max-width:100%;height:auto;margin-top:8px;border:1px solid var(--line-strong)}",
    ".js-padopt{margin:0 0 12px}",
    ".js-pad{position:sticky;bottom:0;z-index:6;margin:12px -4px 0;padding:10px 4px calc(10px + env(safe-area-inset-bottom,0px));background:var(--surface);border-top:1px solid var(--line-strong);box-shadow:0 -6px 16px rgba(0,0,0,.08)}",
    ".js-pad[hidden]{display:none}",
    ".js-pad-h{display:flex;align-items:center;gap:6px;margin-bottom:8px}.js-pad-h b{flex:1;font-size:16px;min-width:0}",
    ".js-pad-h button{width:auto;margin:0;padding:6px 10px;font-size:14px;min-height:36px}",
    ".js-pad-k{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:6px}",
    ".js-pad-k button{margin:0;padding:0;min-height:46px;font-size:18px;font-weight:700;border:1px solid var(--line-strong);border-radius:var(--radius);background:var(--surface);color:var(--ink);cursor:pointer;font-family:inherit}",
    ".js-pad-k button:active,.js-pad-k button[aria-pressed=\"true\"]{background:var(--ink);color:var(--bg)}",
    "@media print{.js-pad{display:none}}"
  ].join("\n");
  function injectCss() {
    if (document.getElementById("hs-jiko-css")) return;
    var s = document.createElement("style"); s.id = "hs-jiko-css"; s.textContent = CSS; document.head.appendChild(s);
  }

  // ------------------------------------------------ 部品の本体
  function mount(root, id, opts) {
    opts = opts || {};
    injectCss();
    var alive = true, ctrl = {id: id, refresh: function () {}, destroy: function () { alive = false; setLift(0); root.innerHTML = ""; }};
    root.innerHTML = '<p class="note">読みこんでいます…</p>';
    ready().then(function () { if (alive) build(); }, function () { root.innerHTML = '<p class="warnbox">部品を読みこめませんでした。開き直してください。</p>'; });
    return ctrl;

    function setLift(px) { try { document.documentElement.style.setProperty("--hs-st-lift", px ? px + "px" : "0px"); } catch (e) {} }

    function build() {
      var CFG = window.JIKOSAITEN, L = window.HoshitobuLink, HON = CFG.honban, HIDE_UNTIL = Date.parse(HON.hideUntil);
      var hideText = function () { var d = new Date(HIDE_UNTIL); return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0"); };
      var cards = opts.cards !== false, wantSend = opts.send !== false;
      var box = function (cls, key, title, hidden) {
        return cards ? '<section class="card ' + cls + '" data-r="' + key + '"' + (hidden ? " hidden" : "") + "><h2" + (key === "in" ? ' data-r="title"' : "") + ">" + esc(title) + "</h2>"
                     : '<div class="js-box ' + cls + '" data-r="' + key + '"' + (hidden ? " hidden" : "") + '><h2 class="js-h"' + (key === "in" ? ' data-r="title"' : "") + ">" + esc(title) + "</h2>";
      };
      var end = cards ? "</section>" : "</div>";
      root.innerHTML =
        box("js-in", "in", "マークを入れる") +
          '<p class="js-status" data-r="status"></p>' +
          '<div data-r="omr"></div>' +
          '<div class="js-padopt" data-r="padopt"></div>' +
          '<div data-r="sheet"></div>' +
          '<div class="js-pad" data-r="pad" hidden></div>' +
          '<div class="js-acts"><button type="button" class="primary" data-r="score">採点する</button><button type="button" class="secondary" data-r="clear">入力を全部消す</button></div>' +
          '<p class="js-src" data-r="src"></p>' + end +
        box("js-res", "res", "結果", true) + '<div data-r="result"></div>' + end;
      var $ = function (k) { return root.querySelector('[data-r="' + k + '"]'); };

      var CUR = null, J = null, TPL = null, REC = null, LAST = null, CURROW = 0, PAGES_READ = {};
      var SLOT = opts.slot || id;   // 解く画面は、自己採点のページと別の場所に答えを残す（前に採点した答えが、解く前に見えないように）
      function record(x) { var r = ls.get(x) || {}; r.a = r.a || {}; r.omr = r.omr || {}; return r; }
      function saveRec() { REC.at = new Date().toISOString(); ls.set(SLOT, REC); if (opts.onChange) try { opts.onChange(CUR.id, inputCount(SLOT)); } catch (e) {} }
      function isHidden() { return !!(CUR && CUR.honban && settings().hide && Date.now() < HIDE_UNTIL); }
      function useOmr() { return opts.omr === true || (opts.omr !== false && CUR && !CUR.honban); }

      // ---------------- 開く
      var hon = HON.exams.filter(function (e) { return e.id === id; })[0];
      if (hon) { CUR = {id: id, honban: true, sid: hon.sid, full: hon.full, day: hon.day, template: hon.template, title: HON.label + "　" + CFG.names[hon.sid]}; start(); }
      else {
        $("status").textContent = "正解表を読みこんでいます…";
        fetchJson(answersPath(id)).then(function (ans) {
          if (!alive) return;
          if (!ans) { $("status").innerHTML = '<span class="warnbox" style="display:block;margin:0">正解表を読みこめませんでした。電波の良いところで開き直してください。</span>'; return; }
          CUR = {id: id, honban: false, sid: ans.sid, year: ans.year, title: ans.title}; J = ans; start();
        });
      }
      function start() {
        REC = record(SLOT);
        if (!opts.slot) try { localStorage.setItem("hoshitobu-jikosaiten:last", id); } catch (e) {}
        $("title").textContent = CUR.title;
        if (!opts.noScroll && cards) $("in").scrollIntoView({behavior: "smooth", block: "start"});
        if (J) { drawAll(); return; }
        $("status").textContent = "正解表を読みこんでいます…";
        fetchJson(answersPath(id), true).then(function (ans) {
          if (!alive) return;
          if (ans) { J = ans; drawAll(); return; }
          fetchJson(answersPath(CUR.template)).then(function (t) { if (!alive) return; TPL = t; drawAll(); });
        });
      }
      function drawAll() { drawOmrBox(); drawPadOpt(); drawSheet(); }
      ctrl.refresh = function () { if (CUR && (J || TPL)) drawSheet(); };

      // ---------------- 解答の並び：正解があればその解答番号、まだなら見本（前の年）の並び＋足した数
      function layout() {
        if (J) return {kind: J.input, choices: J.choices, groups: J.qs.map(function (x) { return {q: x.q, max: x.max, keys: J.keys.filter(function (k) { return k.q === x.q; })}; })};
        if (!TPL) return null;
        if (TPL.input === "num") {
          var nums = TPL.keys.map(function (k) { return +k.k; }), st = Math.min.apply(null, nums);
          var n = REC.n || TPL.keys.length, keys = [];
          for (var i = 0; i < n; i++) keys.push({k: String(st + i), l: String(st + i)});
          var gs = [];
          for (var j = 0; j < keys.length; j += 10) gs.push({head: "解答番号 " + keys[j].l + "〜" + keys[Math.min(j + 9, keys.length - 1)].l, keys: keys.slice(j, j + 10)});
          return {kind: "num", choices: TPL.choices, groups: gs, pre: true};
        }
        var nq = REC.nq || {};
        return {kind: "kana", choices: TPL.choices, pre: true, groups: TPL.qs.map(function (x) {
          var b = TPL.keys.filter(function (k) { return k.q === x.q; }).length, n = nq[x.q] || b, ks = [];
          for (var i = 0; i < n && i < KANA.length; i++) ks.push({k: x.q + "-" + KANA[i], l: KANA[i]});
          return {q: x.q, keys: ks};
        })};
      }
      var WHY = {double: "2つ以上塗られているように読めました。正しい方を押してください。", faint: "塗りが薄いか、消し残りがあるように読めました。用紙と見比べてください。", blank: "空いているように読めました。塗ったのなら押して入れてください。"};
      function rowHtml(lay, g, k, cols) {
        var v = REC.a[k.k] || "", fl = REC.omr[k.k] || "";
        return '<div class="js-row' + (fl ? " omr-" + fl : "") + '" tabindex="0" data-k="' + esc(k.k) + '" aria-label="' + esc((lay.kind === "kana" ? "第" + g.q + "問 " : "解答番号 ") + k.l) + '"><b>' + esc(k.l) + '</b><div class="js-bub" style="--cols:' + cols + '">' +
          lay.choices.split("").map(function (c) {
            return '<button type="button" data-v="' + esc(c) + '" aria-pressed="' + (v === c) + '" aria-label="' + esc(k.l + " に " + disp(c)) + '">' + esc(disp(c)) + "</button>";
          }).join("") + "</div>" + (fl ? '<div class="js-why">' + esc(WHY[fl]) + "</div>" : "") + "</div>";
      }
      function drawSheet() {
        var lay = layout();
        if (!lay) { $("status").textContent = "入力の並びを読みこめませんでした。電波の良いところで開き直してください。"; return; }
        var cols = lay.choices.length <= 11 ? lay.choices.length : Math.ceil(lay.choices.length / 2);
        var hidden = isHidden();
        $("status").innerHTML = J
          ? (CUR.honban ? '<span class="okbox" style="display:block;margin:0">正解が公表されました。入れ終わったら「採点する」を押してください。</span>' : "入れ終わったら「採点する」を押してください。") +
            (hidden ? '<br><span class="note">「1日目の夜は点数を見ない」をオンにしているので、' + hideText() + " までは点数を出さず、入力だけ保存します。</span>" : "")
          : '<span class="warnbox" style="display:block;margin:0"><b>正解の公表を待っています。</b>大学入試センターが試験の日の夜に公表したら、このページで採点できるようになります。それまでに入れた答えは、この機種に保存されます。</span>' +
            '<span class="note" style="display:block;margin-top:8px">解答番号の数は、2026年の本試験に合わせて仮に並べています。足りないときは下のボタンで足してください。</span>';
        var html = lay.groups.map(function (g) {
          var head = g.head || ("第" + g.q + "問" + (g.max ? "<small>（" + g.max + "点）</small>" : ""));
          var opt = J && J.optional.indexOf(g.q) >= 0 ? "<small>　選択問題</small>" : "";
          return '<div class="js-q"' + (g.q ? ' data-q="' + g.q + '"' : "") + '><h3>' + head + opt + "</h3>" + g.keys.map(function (k) { return rowHtml(lay, g, k, cols); }).join("") +
            (lay.pre && lay.kind === "kana" ? '<div class="js-more"><button type="button" class="secondary" data-addq="' + g.q + '">＋ 記号を足す</button>' +
            (g.keys.length > 1 ? '<button type="button" class="secondary" data-subq="' + g.q + '">− 最後の記号を消す</button>' : "") + "</div>" : "") + "</div>";
        }).join("");
        if (lay.pre && lay.kind === "num") html += '<div class="js-more"><button type="button" class="secondary" data-r="addN">＋ 解答番号を足す</button><button type="button" class="secondary" data-r="subN">− 最後の解答番号を消す</button></div>';
        $("sheet").innerHTML = html;
        $("score").hidden = !J;
        $("src").textContent = J ? "正解：大学入試センター公表" + (J.year < HON.year ? "（" + J.year + "年度 本試験）。全国の正答率・平均点：大学入試センター「設問別得点率及び正答率」。" : "。") : "";
        drawPad();
        countLine();
        if (J && (REC.scored || isHidden())) score(true);
      }
      function rows() { return [].slice.call($("sheet").querySelectorAll(".js-row")); }
      function countLine() {
        var n = rows().filter(function (r) { return REC.a[r.dataset.k]; }).length;
        $("score").textContent = "採点する（入力 " + n + " / " + rows().length + "）";
      }
      function setMark(row, v, keep) {
        var k = row.dataset.k, cur = REC.a[k] || "";
        var nv = cur === v && !keep ? "" : v;
        if (nv) REC.a[k] = nv; else delete REC.a[k];
        row.querySelectorAll(".js-bub button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === nv)); });
        if (REC.omr[k]) { delete REC.omr[k]; row.classList.remove("omr-double", "omr-faint", "omr-blank"); var w = row.querySelector(".js-why"); if (w) w.remove(); }
        saveRec(); countLine();
        if (J && REC.scored) score(true);
        return nv;
      }

      // ---------------- 続けて入れる：キーパッド（本番は、問題冊子の答えを見ながら速く入れるために既定でオン）
      function padOn() { if (opts.solve) return false; var s = settings().pad; return s === undefined ? !!CUR.honban : !!s; }
      function drawPadOpt() {
        $("padopt").innerHTML = '<label class="js-opt"><input type="checkbox" data-r="padOn"' + (padOn() ? " checked" : "") + '><span>下のキーパッドで続けて入れる<br><span class="note">記号を押すと、次の解答番号へ進みます。行の番号を押すと、そこから入れられます。</span></span></label>';
        $("padOn").addEventListener("change", function () { saveSetting("pad", this.checked); drawPad(); if (this.checked) focusRow(CURROW, true); });
      }
      function drawPad() {
        var lay = layout(), pad = $("pad");
        if (!lay || !padOn()) { pad.hidden = true; setLift(0); markCur(); return; }
        var ch = lay.choices.split(""), cols = ch.length <= 6 ? ch.length : ch.length <= 12 ? Math.ceil(ch.length / 2) : Math.ceil(ch.length / 3);
        pad.innerHTML = '<div class="js-pad-h"><b data-r="padLabel"></b><button type="button" class="secondary" data-pad="prev" aria-label="前の解答番号へ">← 前</button><button type="button" class="secondary" data-pad="next" aria-label="次の解答番号へ">次 →</button><button type="button" class="secondary" data-pad="del">消す</button></div>' +
          '<div class="js-pad-k" style="--cols:' + cols + '">' + ch.map(function (c) { return '<button type="button" data-pv="' + esc(c) + '">' + esc(disp(c)) + "</button>"; }).join("") + "</div>";
        pad.hidden = false;
        var rs = rows();
        if (CURROW >= rs.length) CURROW = 0;
        markCur();
        setLift(pad.offsetHeight + 8);
      }
      function markCur() {
        var rs = rows(), on = padOn();
        rs.forEach(function (r, i) { r.classList.toggle("is-cur", on && i === CURROW); });
        var lab = $("padLabel"), r = rs[CURROW];
        if (lab && r) {
          var v = REC.a[r.dataset.k];
          lab.textContent = r.getAttribute("aria-label") + "：" + (v ? disp(v) : "まだ");
          $("pad").querySelectorAll("[data-pv]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.pv === v)); });
        }
      }
      // 次の行が画面の下に隠れそうなら、少しだけ送る（キーパッドの上に見えるように）
      function focusRow(i, center) {
        var rs = rows();
        if (!rs.length) return;
        CURROW = Math.max(0, Math.min(rs.length - 1, i));
        markCur();
        var r = rs[CURROW], rect = r.getBoundingClientRect(), padH = padOn() ? $("pad").offsetHeight : 0;
        if (opts.box) {   // 解く画面：窓でなく、解答欄の枠の中だけを動かす
          var bx = opts.box.getBoundingClientRect(), low = bx.bottom - 90;
          if (center || rect.bottom > low) opts.box.scrollTop += rect.bottom - low + (center ? 0 : rect.height); else if (rect.top < bx.top + 8) opts.box.scrollTop += rect.top - bx.top - 40;
          return;
        }
        var bottom = window.innerHeight - padH - 24;
        if (center) r.scrollIntoView({behavior: "smooth", block: "center"});
        else if (rect.bottom > bottom) window.scrollBy({top: rect.bottom - bottom + rect.height, behavior: "smooth"});
        else if (rect.top < 70) window.scrollBy({top: rect.top - 90, behavior: "smooth"});
      }
      $("pad").addEventListener("click", function (e) {
        var rs = rows(), r = rs[CURROW], b = e.target.closest("button");
        if (!b || !r) return;
        if (b.dataset.pv !== undefined) { setMark(r, b.dataset.pv, true); if (CURROW < rs.length - 1) focusRow(CURROW + 1); else { markCur(); toast("最後の解答番号まで入れました"); } }
        else if (b.dataset.pad === "prev") focusRow(CURROW - 1);
        else if (b.dataset.pad === "next") focusRow(CURROW + 1);
        else if (b.dataset.pad === "del") { if (REC.a[r.dataset.k]) setMark(r, REC.a[r.dataset.k]); markCur(); }
      });

      $("sheet").addEventListener("click", function (e) {
        var b = e.target.closest(".js-bub button"), row = e.target.closest(".js-row");
        if (b) {
          var nv = setMark(row, b.dataset.v), i = rows().indexOf(row);
          // 押したら次の解答番号へ（消したときは、その行にとどまる）
          if (nv && i < rows().length - 1) focusRow(i + 1); else { CURROW = i; markCur(); }
          return;
        }
        if (row && e.target.tagName === "B") { focusRow(rows().indexOf(row)); return; }
        var lay = layout(), t = e.target;
        if (t.dataset.r === "addN") { REC.n = (REC.n || TPL.keys.length) + 1; saveRec(); drawSheet(); }
        else if (t.dataset.r === "subN") { var n = (REC.n || TPL.keys.length); if (n > 1) { REC.n = n - 1; saveRec(); drawSheet(); } }
        else if (t.dataset.addq || t.dataset.subq) {
          var q = +(t.dataset.addq || t.dataset.subq), g = lay.groups.filter(function (x) { return x.q === q; })[0];
          REC.nq = REC.nq || {};
          REC.nq[q] = Math.max(1, Math.min(KANA.length, g.keys.length + (t.dataset.addq ? 1 : -1)));
          saveRec(); drawSheet();
        }
      });
      // パソコンでは、行を選んで数字のキーで入れられる（入れたら次の行へ）
      $("sheet").addEventListener("keydown", function (e) {
        var row = e.target.closest(".js-row");
        if (!row || e.ctrlKey || e.metaKey || e.altKey) return;
        var key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        var choices = [].map.call(row.querySelectorAll(".js-bub button"), function (b) { return b.dataset.v; });
        var next = function (d) { var rs = rows(), i = rs.indexOf(row) + d; if (rs[i]) { rs[i].focus(); CURROW = i; markCur(); } };
        if (choices.indexOf(key) >= 0) { e.preventDefault(); setMark(row, key, true); next(1); }
        else if (key === "Backspace" || key === "Delete") { e.preventDefault(); if (REC.a[row.dataset.k]) setMark(row, REC.a[row.dataset.k]); }
        else if (key === "ArrowDown" || key === "Enter") { e.preventDefault(); next(1); }
        else if (key === "ArrowUp") { e.preventDefault(); next(-1); }
      });
      $("clear").addEventListener("click", function () {
        if (!CUR || !window.confirm(CUR.title + " に入れた答えを全部消します。よろしいですか？")) return;
        var vk = REC.vk; ls.del(SLOT); REC = record(SLOT); if (vk) { REC.vk = vk; ls.set(SLOT, REC); } LAST = null; PAGES_READ = {}; $("res").hidden = true; CURROW = 0; drawSheet();
        var m = $("omrMsg"); if (m) m.innerHTML = "";
        if (opts.onChange) try { opts.onChange(CUR.id, 0); } catch (e) {}
        if (opts.onReset) opts.onReset();
        toast("入力を消しました");
      });

      // ---------------- 紙のマークシート：印刷と、撮った写真の読み取り（練習の年度だけ。本番はマークシートが回収される）
      function drawOmrBox() {
        if (!useOmr() || !J) { $("omr").innerHTML = ""; return; }
        $("omr").innerHTML = '<div class="js-omr"><h3>紙のマークシートで解いたとき</h3>' +
          '<p class="note" style="margin:0">印刷した用紙に塗ったら、撮るだけで答えを入れられます。写真はこの機種の中だけで読み、どこにも送りません。</p>' +
          '<div class="js-acts"><button type="button" class="primary" data-r="omrCam">塗った用紙を撮って読み取る</button>' +
          '<button type="button" class="secondary" data-r="omrPick">保存した写真から選ぶ</button>' +
          '<a class="js-btn" href="' + esc(BASE + "marksheet.html?exam=" + encodeURIComponent(CUR.id)) + '" target="_blank" rel="noopener">用紙を印刷する</a></div>' +
          '<input type="file" accept="image/*" capture="environment" data-r="omrCamIn" hidden><input type="file" accept="image/*" data-r="omrPickIn" hidden>' +
          '<div data-r="omrMsg"></div><details data-r="omrView" hidden><summary>読み取った用紙を見る（緑＝読んだ答え・赤＝確かめてほしい所）</summary><div data-r="omrImg"></div></details></div>';
        $("omrCam").addEventListener("click", function () { $("omrCamIn").click(); });
        $("omrPick").addEventListener("click", function () { $("omrPickIn").click(); });
        [$("omrCamIn"), $("omrPickIn")].forEach(function (inp) {
          inp.addEventListener("change", function () { var f = inp.files && inp.files[0]; inp.value = ""; if (f) readPhoto(f); });
        });
      }
      function readPhoto(file) {
        var msg = $("omrMsg"), btns = [$("omrCam"), $("omrPick")];
        msg.innerHTML = '<p class="note" style="margin:10px 0 0">読み取っています…（数秒かかります）</p>';
        btns.forEach(function (b) { b.disabled = true; });
        loadOmr().then(function () { return window.HSOmr.read(file, J); }).then(function (res) {
          if (!alive) return;
          if (!res.ok) { msg.innerHTML = '<p class="warnbox">' + esc(res.reason === "other" ? otherMsg(res.code) : res.message) + "</p>"; toast("読み取れませんでした", true); return; }
          applyOmr(res);
        }).catch(function () {
          msg.innerHTML = '<p class="warnbox">読み取りの部品を読みこめませんでした。電波の良いところで、もう一度押してください。</p>';
        }).then(function () { btns.forEach(function (b) { if (b) b.disabled = false; }); });
      }
      function otherMsg(code) {
        var nm = CFG.names[code.sid] || code.sid;
        return "この写真は「" + code.year + " " + code.kind + "　" + nm + "」の用紙です。いま開いている " + CUR.title + " の用紙を撮ってください。";
      }
      function applyOmr(res) {
        var lay = window.HSSheet.build(J), keys = lay.pages[res.page].rows.map(function (r) { return r.key; }).filter(Boolean);
        // 選択問題で、大問ごと空いているものは「解かなかった大問」とみなして、空きの印を付けない
        J.optional.forEach(function (q) {
          var ks = keys.filter(function (k) { return lay.pages[res.page].rows.some(function (r) { return r.key === k && r.q === q; }); });
          if (ks.length && ks.every(function (k) { return res.flags[k] === "blank"; })) ks.forEach(function (k) { delete res.flags[k]; });
        });
        var diff = keys.filter(function (k) { return REC.a[k] && REC.a[k] !== (res.answers[k] || ""); }).length;
        if (diff && !window.confirm("いま入っている答えのうち " + diff + " 個を、読み取った答えで置きかえます。よろしいですか？")) { $("omrMsg").innerHTML = ""; return; }
        keys.forEach(function (k) {
          if (res.answers[k]) REC.a[k] = res.answers[k]; else delete REC.a[k];
          if (res.flags[k]) REC.omr[k] = res.flags[k]; else delete REC.omr[k];
        });
        PAGES_READ[res.page] = true;
        saveRec(); drawSheet();
        var c = {double: 0, faint: 0, blank: 0};
        keys.forEach(function (k) { if (res.flags[k]) c[res.flags[k]]++; });
        var n = keys.filter(function (k) { return res.answers[k]; }).length, warn = c.double + c.faint;
        var h = '<p class="okbox">読み取りました' + (res.pages > 1 ? "（" + (res.page + 1) + " / " + res.pages + " 枚目）" : "") + "。答え " + n + " 個を入れました。</p>";
        var items = [];
        if (c.double) items.push("<li><b>2つ塗り</b>：" + c.double + " か所</li>");
        if (c.faint) items.push("<li><b>薄い・消し残り</b>：" + c.faint + " か所</li>");
        if (c.blank) items.push("<li><b>空き</b>：" + c.blank + " か所</li>");
        h += items.length ? '<p class="note" style="margin:8px 0 0">色の付いた行を、用紙と見比べてください。押して直すと、色が消えます。</p><ul class="note" style="margin:4px 0 0;padding-left:1.2em">' + items.join("") + "</ul>"
                          : '<p class="note" style="margin:8px 0 0">確かめてほしい所はありませんでした。念のため用紙と見比べてから、採点してください。</p>';
        var left = [];
        for (var p = 0; p < res.pages; p++) if (!PAGES_READ[p]) left.push(p + 1);
        if (left.length) h += '<p class="warnbox">この科目の用紙は ' + res.pages + " 枚です。" + left.join("・") + " 枚目も撮ってください。</p>";
        $("omrMsg").innerHTML = h;
        var v = $("omrView"); v.hidden = false; v.open = false;
        $("omrImg").innerHTML = ""; $("omrImg").appendChild(res.overlay);
        toast(warn ? "読み取りました。色の付いた " + warn + " か所を見直してください" : "読み取りました");
        var first = $("sheet").querySelector(".omr-double, .omr-faint");
        if (first) setTimeout(function () { first.scrollIntoView({behavior: "smooth", block: "center"}); }, 300);
      }

      // ---------------- 採点（この機種の中だけ）
      function scoreAll() {
        var unitOf = {};
        J.units.forEach(function (u) { u.keys.forEach(function (k, i) { unitOf[k] = {u: u, i: i}; }); });
        var keyOk = function (k) { var x = unitOf[k]; return x && (REC.a[k] || "") === x.u.ans[x.i]; };
        var res = J.units.map(function (u) {
          var vals = u.keys.map(function (k) { return REC.a[k] || ""; }), got = 0;
          if (u.mode === "set") {
            var need = u.ans.slice(), hit = 0;
            vals.forEach(function (v) { var i = need.indexOf(v); if (v && i >= 0) { need.splice(i, 1); hit++; } });
            got = u.each ? hit * u.each : hit === u.ans.length ? u.pts : 0;
          } else {
            var cands = u.ok || [u.ans];
            if (cands.some(function (c) { return c.every(function (x, i) { return x === vals[i]; }); })) got = u.pts;
            else (u.partial || []).forEach(function (p) { if (vals.length === 1 && p.v.indexOf(vals[0]) >= 0) got = Math.max(got, p.p); });
          }
          var miss = !!(got && u.req && !u.req.every(keyOk));   // 答えは合っているが、ほかの欄がまちがっているので点が入らない
          if (miss) got = 0;
          (u.alt || []).forEach(function (a) { if (Object.keys(a["if"]).every(function (k) { return REC.a[k] === a["if"][k]; })) got = Math.max(got, a.p); });
          return {u: u, vals: vals, got: got, miss: miss && !got, answered: vals.some(Boolean)};
        });
        var per = J.qs.map(function (x) {
          var rs = res.filter(function (r) { return r.u.q === x.q; });
          return {q: x.q, max: x.max, avg: x.avg, got: rs.reduce(function (a, r) { return a + r.got; }, 0), answered: rs.some(function (r) { return r.answered; })};
        });
        // 選択問題：入れた大問を数える。決められた数より多く入れていたら、点の高い順に選んだものとして数える
        var chosen = J.required.slice(), note = "";
        if (J.optional.length) {
          var opt = per.filter(function (p) { return J.optional.indexOf(p.q) >= 0; });
          var ans = opt.filter(function (p) { return p.answered; });
          var pickFrom = ans.length > J.pick ? ans.slice().sort(function (a, b) { return b.got - a.got || a.q - b.q; }).slice(0, J.pick) : ans;
          if (ans.length > J.pick) note = "選択問題を " + ans.length + " 問ぶん入れているので、点の高い " + J.pick + " 問で数えています。本番では、解答した大問だけが採点されます。";
          if (ans.length < J.pick) note = "選択問題は " + J.pick + " 問選びます。入れた大問が " + ans.length + " 問なので、残りは 0 点で数えています。";
          chosen = chosen.concat(pickFrom.map(function (p) { return p.q; }));
        }
        per.forEach(function (p) { p.on = chosen.indexOf(p.q) >= 0; });
        var total = per.reduce(function (a, p) { return a + (p.on ? p.got : 0); }, 0);
        return {res: res, per: per, total: total, note: note, chosen: chosen,
                ignored: Object.keys(REC.a).filter(function (k) { return REC.a[k] && !unitOf[k]; }).length};
      }
      $("score").addEventListener("click", function () {
        var rs = rows(); if (opts.beforeScore && !opts.beforeScore(rs.filter(function (r) { return REC.a[r.dataset.k]; }).length, rs.length)) return;
        REC.scored = true; saveRec(); score(false); });
      function score(quiet) {
        if (!J) return;
        LAST = scoreAll();
        $("res").hidden = false;
        var out = $("result");
        if (isHidden()) {
          out.innerHTML = '<p class="okbox" style="margin-top:0">入力を保存しました（' + Object.keys(REC.a).length + " 個）。<br>「1日目の夜は点数を見ない」をオンにしているので、点数は " + hideText() + " から出します。</p>" +
            '<div class="js-acts"><button type="button" class="secondary" data-r="showNow">いま点数を見る</button></div>';
          $("showNow").addEventListener("click", function () {
            if (!window.confirm("「1日目の夜は点数を見ない」をオフにして、本番の点数をいま出します。よろしいですか？")) return;
            saveSetting("hide", false);
            var hb = document.getElementById("jsHide"); if (hb) { hb.checked = false; hb.dispatchEvent(new Event("change")); }
            score(false);
          });
          if (!quiet) toast("入力を保存しました");
          return;
        }
        var R = LAST, past = J.year < HON.year;
        var h = '<p class="js-total"><b>' + R.total + "</b>/ " + J.full + " 点</p>";
        if (R.note) h += '<p class="note">' + esc(R.note) + "</p>";
        if (R.ignored) h += '<p class="note">正解表にない解答番号に入れた ' + R.ignored + " 個は、数えていません。</p>";
        h += '<div class="js-scroll"><table class="js-tbl"><thead><tr><th>大問</th><th>あなた</th><th>配点</th>' + (past ? "<th>全国平均</th>" : "") + "</tr></thead><tbody>" +
          R.per.map(function (p) {
            return '<tr class="' + (p.on ? "" : "is-off") + '"><td>第' + p.q + "問" + (p.on ? "" : "（数えていない）") + "</td><td><b>" + p.got + "</b></td><td>" + p.max + "</td>" +
              (past ? "<td>" + (p.avg == null ? "—" : p.avg.toFixed(1)) + "</td>" : "") + "</tr>";
          }).join("") + "</tbody></table></div>";
        var hasRate = R.res.some(function (r) { return r.u.rate != null; });
        h += '<details class="js-det" open><summary>設問ごとの ○×（正解つき）</summary><div class="js-scroll"><table class="js-tbl"><thead><tr><th>解答</th><th>あなた</th><th>正解</th><th>点</th>' +
          (hasRate ? "<th>全国の正答率</th>" : "") + "</tr></thead><tbody>" +
          R.res.map(function (r) {
            var u = r.u, mk = r.got === u.pts ? '<span class="js-mk o">○</span>' : r.got ? '<span class="js-mk p">△</span>' : '<span class="js-mk x">×</span>';
            var right = u.ok ? u.ok.map(function (c) { return c.map(disp).join(" "); }).join(" か ") : u.ans.map(disp).join(" ") + (u.mode === "set" ? "（順不同）" : "");
            if (u.partial) right += u.partial.map(function (p) { return "（" + p.v.join("・") + " なら " + p.p + "点）"; }).join("");
            if (u.req) right += "（" + u.req.map(function (k) { return k.replace(/^\d+-/, ""); }).join("・") + (u.req.length > 1 ? " が全部" : " が") + "正解のときだけ点が入る）";
            if (u.alt) right += u.alt.map(function (a) { return "（" + Object.keys(a["if"]).map(function (k) { return k.replace(/^\d+-/, "") + "が" + disp(a["if"][k]); }).join("・") + " なら " + a.p + "点）"; }).join("");
            var off = R.chosen.indexOf(u.q) < 0;
            return '<tr class="' + (off ? "is-off" : "") + '"><td>' + (J.input === "kana" ? "第" + u.q + "問 " : "") + esc(u.label) + "</td><td>" + r.vals.map(disp).join(" ") + '</td><td class="ans">' + esc(right) + "</td><td>" +
              mk + " " + r.got + "/" + u.pts + (r.miss ? '<br><small>答えは合っています</small>' : "") + "</td>" + (hasRate ? "<td>" + (u.rate == null ? "—" : u.rate.toFixed(1) + "%") + "</td>" : "") + "</tr>";
          }).join("") + "</tbody></table></div></details>";
        h += '<p class="js-src">正解：大学入試センター公表' + (past ? "。全国の正答率・平均点：大学入試センター「設問別得点率及び正答率」" : "") + "</p>";
        if (wantSend) h += '<div class="js-acts"><button type="button" class="primary" data-r="send">みんなの集計に送る</button><button type="button" class="secondary" data-r="cmp">このサイトの集計と比べる</button></div>' +
          '<div data-r="sendBox"></div><div data-r="cmpBox" class="js-cmp"></div>';
        out.innerHTML = h;
        if (wantSend) { $("send").addEventListener("click", sendFlow); $("cmp").addEventListener("click", compare); }
        if (opts.onResult) try { opts.onResult({id: CUR.id, total: R.total, full: J.full, per: R.per, res: R.res, chosen: R.chosen, keys: J.keys.map(function (k) { return k.k; }), disp: disp, past: past}); } catch (e) {}
        if (!quiet) {
          toast(J.title + "：" + R.total + "点");
          if (!opts.box) $("res").scrollIntoView({behavior: "smooth", block: "start"});
          if (opts.onScore) try {
            opts.onScore({id: CUR.id, sid: J.sid, title: J.title, total: R.total, full: J.full, per: R.per, res: R.res,
              sections: R.per.map(function (p) { return p.on && p.answered ? p.got : null; })});
          } catch (e) {}
        }
      }

      // ---------------- みんなの集計に送る（点数を入れると同じ集計。送る前に確認する）
      function surveyRow() {
        var R = LAST;
        if (CUR.honban) return {mode: "honban", row: {subject: J.survey.subjectId, score: R.total}};
        var row = {subject: J.survey.subjectId, book: J.survey.bookId, score: R.total,
                   sections: R.per.filter(function (p) { return p.on; }).map(function (p) { return {q: p.q, score: p.got, max: p.max}; })};
        if (J.itemsMatch) row.items = R.res.map(function (r) { return R.chosen.indexOf(r.u.q) < 0 ? "-" : r.got === r.u.pts ? "o" : "x"; }).join("");
        return {mode: "practice", row: row};
      }
      function sendFlow() {
        var bx = $("sendBox"), btn = $("send");
        L = window.HoshitobuLink;
        if (!L) { bx.innerHTML = '<p class="warnbox">集計につながる部品を読みこめませんでした。開き直してください。</p>'; return; }
        var s = surveyRow(), p = L.profile();
        var needBand = s.mode === "practice";
        if (!p.consent || !L.CODE_RE.test(p.code) || (needBand && !p.band)) { askProfile(needBand); return; }
        var what = (CUR.honban ? HON.label : J.survey.book) + "・" + CFG.names[J.sid] + " の " + s.row.score + "点" + (s.row.sections ? "（大問ごとの点数つき）" : "");
        if (!window.confirm(what + " を、みんなの集計に送ります。よろしいですか？\n名前やメールは送りません（回答者コードと点数だけ）。")) return;
        btn.disabled = true; btn.textContent = "送っています…";
        var job = s.mode === "practice" ? L.fitRows([s.row]).then(function (rs) {
          if (!rs.length) throw new Error("この年度・科目は、集計にありません");
          return L.send(rs);
        }) : sendHonban(s.row);
        job.then(function () {
          bx.innerHTML = '<p class="okbox">送りました。<a href="' + esc(BASE + "results.html#mine") + '">集計ページで自分の位置を見る →</a></p>';
          toast("集計に送りました", false, true);
        }, function (err) {
          bx.innerHTML = '<p class="warnbox">' + esc(err && err.message && !/fetch|network|JSON/i.test(err.message) ? err.message : "送れませんでした。電波の良いところで、もう一度送ってください。") + "</p>";
        }).then(function () { btn.disabled = false; btn.textContent = "みんなの集計に送る"; });
      }
      // 本番の自己採点：点数集計の「本番の自己採点」と同じ形（回答者コード・科目・点数だけ）
      function sendHonban(row) {
        return L.config().then(function (cfg) {
          if (!cfg.honbanEnabled) throw new Error("本番の点数の受け付けは、まだ始まっていません。始まったら送れるようになります。");
          if (cfg.passphraseRequired) throw new Error("いまは合言葉が必要です。「点数を入れる」のページから送ってください。");
          var wait = 3500 - (Date.now() - OPENED);
          return new Promise(function (r) { setTimeout(r, Math.max(0, wait)); }).then(function () {
            var p = L.profile();
            return L.post({mode: "honban", code: p.code, website: "", fillMs: Date.now() - OPENED, rows: [row]});
          }).then(function (res) {
            if (!res.ok) throw new Error(res.error || "送れませんでした");
            var s = cfg.subjects.filter(function (x) { return x.id === row.subject; })[0];
            try {
              var mine = JSON.parse(localStorage.getItem("hoshitobu-survey:mine") || "[]");
              mine.push({kind: "honban", subject: s ? s.name : row.subject, book: "", round: null, score: row.score, at: new Date().toISOString(), sections: null});
              localStorage.setItem("hoshitobu-survey:mine", JSON.stringify(mine.slice(-300)));
              if (!localStorage.getItem("hoshitobu-survey:code")) localStorage.setItem("hoshitobu-survey:code", L.profile().code);
            } catch (e) {}
            return res;
          });
        });
      }
      function askProfile(needBand) {
        var bx = $("sendBox"), p = L.profile();
        bx.innerHTML = '<p class="note">はじめて送るときだけ、次を決めてください。</p><p class="note">読みこんでいます…</p>';
        L.config().then(function (cfg) {
          var grades = needBand && cfg.grades && cfg.grades.length ? cfg.grades : null;
          bx.innerHTML = '<div class="js-form">' +
            (needBand ? '<label class="ttl">学力帯（直近の模試の偏差値）<select data-r="band"><option value="">選んでください</option>' +
              cfg.bands.map(function (b) { return '<option value="' + esc(b.id) + '"' + (p.band === b.id ? " selected" : "") + ">" + esc(b.label) + "</option>"; }).join("") + "</select></label>" : "") +
            (grades ? '<label class="ttl">現役・浪人（任意）<select data-r="grade"><option value="">選んでください</option>' +
              grades.map(function (g) { return '<option value="' + esc(g.id) + '"' + (p.grade === g.id ? " selected" : "") + ">" + esc(g.label) + "</option>"; }).join("") + "</select></label>" : "") +
            (cfg.grades || cfg.solvedDate ? '<p class="note">現役・浪人と解いた日は、入れた分だけ一緒に送ります。</p>' : "") +
            '<label class="consent"><input type="checkbox" data-r="consent"' + (p.consent ? " checked" : "") + '><span>点数は匿名で集計し、YouTube『星飛ぶ』の動画で使用します。<b>名前・学校名などの個人情報は送りません。</b>（同意する）</span></label>' +
            '<button type="button" class="primary" data-r="profGo">決めて送る</button></div>';
          $("profGo").addEventListener("click", function () {
            var band = needBand ? $("band").value : p.band;
            if (needBand && !band) { toast("学力帯を選んでください", true); return; }
            if (!$("consent").checked) { toast("同意にチェックを入れてください", true); return; }
            L.saveProfile({band: band || "", consent: true, code: L.CODE_RE.test(p.code) ? p.code : L.newCode(), grade: grades ? $("grade").value : undefined});
            bx.innerHTML = "";
            sendFlow();
          });
        }, function () { bx.innerHTML = '<p class="warnbox">集計につながりませんでした。時間をおいて、もう一度押してください。</p>'; });
      }
      // ---------------- このサイトの集計と比べる（押したときだけ読む。人数・時刻・かたよりを必ず添える）
      function compare() {
        var bx = $("cmpBox");
        L = window.HoshitobuLink;
        if (!L) { bx.innerHTML = '<p class="warnbox">集計につながる部品を読みこめませんでした。開き直してください。</p>'; return; }
        bx.innerHTML = '<p class="note">集計を読みこんでいます…</p>';
        L.stats().then(function (st) {
          var name = CFG.surveyNames[J.sid];
          var cell = CUR.honban ? (st.honban || []).filter(function (c) { return c.subject === name; })[0]
            : (st.practice || []).filter(function (c) { return c.subject === name && c.book === J.survey.book && c.round === null; })[0];
          var at = new Date(st.generatedAt), when = (at.getMonth() + 1) + "月" + at.getDate() + "日 " + at.getHours() + "時" + String(at.getMinutes()).padStart(2, "0") + "分";
          if (!cell || !cell.ranking) {
            bx.innerHTML = '<p class="note">このサイトで同じ試験の点数を送った人が、まだ少ないので比べられません（集計 ' + (cell ? cell.n : 0) + " 人・" + when + " 時点）。</p>";
            return;
          }
          var sc = LAST.total, rank = 1 + cell.ranking.filter(function (r) { return r.score > sc; }).length;
          bx.innerHTML = '<ul class="note" style="margin:0;padding-left:1.2em">' +
            "<li>このサイトで送られた点数の平均：<b>" + cell.mean + "</b> 点（中央値 " + cell.median + " 点）</li>" +
            "<li>あなたの点数は、上から <b>" + rank + "</b> 番目くらい（" + Math.max(cell.n, rank) + " 人の中で）</li></ul>" +
            '<p class="note" style="margin-top:8px">集計 ' + cell.n + " 人・" + when + " 時点。このサイトの利用者だけの数字なので、全国の受験生とはかたよりがあります。</p>";
        }, function () { bx.innerHTML = '<p class="warnbox">集計を読みこめませんでした。時間をおいて、もう一度押してください。</p>'; });
      }
    }
  }

  injectCss();   // 科目を選ぶボタン（.js-pick）も同じ見た目にするので、読みこんだ時点で入れる
  window.HSJiko = {mount: mount, inputCount: inputCount, base: BASE, ready: ready};

  // ------------------------------------------------ 会場ページ（kaijo.html）の約束の関数
  // 本人の企画「みんなで解こう」の会場で、その回の科目を選んで入れる。採点したら HSKaijo.setScore に点を渡す（送るのは本人が確かめてから）。
  if (!window.KaijoSheet) window.KaijoSheet = {
    mount: function (el, ctx) {
      var exams = ((ctx && ctx.exams) || []).filter(function (e) { return e && e.id; });
      if (!el) return;
      if (!exams.length) { el.innerHTML = ""; return; }
      injectCss();
      el.innerHTML = '<p class="note">読みこんでいます…</p>';
      var cur = null;
      Promise.all([ready(), fetchJson("jikosaiten/answers/index.json", true)]).then(function (r) {
        var idx = (r[1] && r[1].exams) || [], have = idx.map(function (x) { return x.id; });
        var xs = exams.filter(function (e) { return have.indexOf(e.id) >= 0; });
        if (!xs.length) { el.innerHTML = '<p class="note">この回の科目は、まだ画面で採点できません。</p>'; return; }
        var names = window.JIKOSAITEN.names;
        el.innerHTML = '<p class="note">解き終えたら、答えを入れて採点できます。紙のマークシートに塗った人は、撮って読み取れます。入れた答えは、この機種にだけ保存します。</p>' +
          (xs.length > 1 ? '<div class="js-pick" data-kj="pick" style="margin-top:12px">' + xs.map(function (e) {
            return '<button type="button" class="secondary" data-id="' + esc(e.id) + '">' + esc(names[e.sid] || e.title || e.id) + "<small></small></button>";
          }).join("") + "</div>" : "") + '<div data-kj="host" style="margin-top:16px"></div>';
        var host = el.querySelector('[data-kj="host"]'), pick = el.querySelector('[data-kj="pick"]');
        function counts() {
          if (!pick) return;
          pick.querySelectorAll("button").forEach(function (b) {
            var n = inputCount(b.dataset.id);
            b.querySelector("small").textContent = n ? "入力 " + n + " 個" : "まだ入れていない";
            b.setAttribute("aria-current", String(cur && cur.id === b.dataset.id));
          });
        }
        function open(id) {
          if (cur) cur.destroy();
          cur = mount(host, id, {cards: false, send: false, noScroll: true, onChange: counts,
            onScore: function (info) { if (window.HSKaijo && typeof window.HSKaijo.setScore === "function") window.HSKaijo.setScore(info.sid, info.total, info.sections); }});
          counts();
        }
        if (pick) pick.addEventListener("click", function (e) { var b = e.target.closest("button[data-id]"); if (b) open(b.dataset.id); });
        counts();
        if (xs.length === 1) open(xs[0].id);
      });
    }
  };
})();
