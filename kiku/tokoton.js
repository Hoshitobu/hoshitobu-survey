// 1問をとことん。会話はこの機種の中にだけ残し、中継役には会話の全部を毎回送る（中継役は印だけを持ち、同じ会話かを確かめる）
(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); }, API = window.KIKU_API || "", busy = false, IMG = ["", ""], R = null, MAX = 15, NE = false, ZA = false, MO = false;
  var ls = {get: function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }, del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }};
  var DEV = ls.get("kiku:dev", "");
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(DEV)) { DEV = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); ls.set("kiku:dev", DEV); }
  function el(t, c, s) { var e = document.createElement(t); if (c) e.className = c; if (s != null) e.textContent = s; return e; }
  function text(box, s) {
    box.textContent = "";
    var parts = String(s).split(/(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\begin\{(align\*?|aligned|cases|gather\*?)\}[\s\S]+?\\end\{\2\})/), p = null;
    // split は2つの組を返すので、2つ目（環境の名前）は飛ばす
    for (var i = 0; i < parts.length; i++) {
      if (i % 3 === 2 || parts[i] == null || parts[i] === "") continue;
      if (i % 3 === 1) { box.appendChild(el("div", "", parts[i])); continue; }
      parts[i].split(/\n+/).forEach(function (line) {
        if (!line.trim()) return;
        p = el("p"); box.appendChild(p);
        line.split(/\*\*([^*$]+)\*\*/).forEach(function (x, n) { if (x) p.appendChild(n % 2 ? el("strong", "", x) : document.createTextNode(x)); });
      });
    }
    math(box);
  }
  function math(box) {
    if (window.renderMathInElement) renderMathInElement(box, {throwOnError: false, strict: "ignore", trust: false, delimiters: [
      {left: "$$", right: "$$", display: true}, {left: "\\[", right: "\\]", display: true}, {left: "\\(", right: "\\)", display: false}, {left: "$", right: "$", display: false},
      {left: "\\begin{align*}", right: "\\end{align*}", display: true}, {left: "\\begin{align}", right: "\\end{align}", display: true},
      {left: "\\begin{gather*}", right: "\\end{gather*}", display: true}]});
  }
  var MAN = {used: 1, today: 1, end: 1, man: 1, net: 1};
  function kyou() { return new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); }   // 朝7時で変わる日付（中継役と同じ）
  function annai(w) { $("tk-man").hidden = !MAN[w]; $("tk-mo").hidden = !(MO && w === "used" && ls.get("kiku:mo", "") !== kyou()); $("tk-mo2").hidden = true; }
  Array.prototype.forEach.call(document.querySelectorAll("[data-mo]"), function (b) {
    b.onclick = function () {
      var s = $("tk-mo2"); s.hidden = false; s.textContent = "送っています。";
      post({a: "tokomo", v: b.dataset.mo}).then(function (r) { return r.json(); }).then(function (z) { if (!z.ok) throw 0; ls.set("kiku:mo", kyou()); $("tk-mo").hidden = true; s.textContent = "ありがとうございます。回数を決めるときの参考にします。"; })
        .catch(function () { s.textContent = "送れませんでした。もう一度押してください。"; });
    };
  });
  function kirokuids() { var r = []; try { for (var i = 0; i < localStorage.length; i++) { var m = /^kakomon\.(.+)\.history$/.exec(localStorage.key(i)); if (m) r.push(m[1]); } } catch (e) {} return r; }
  function kirokuhist(id) { try { var h = JSON.parse(localStorage.getItem("kakomon." + id + ".history")); return Array.isArray(h) ? h.filter(function (r) { return r && r.complete && typeof r.total === "number" && r.at; }) : []; } catch (e) { return []; } }
  function kirokuari() { return kirokuids().some(function (i) { return kirokuhist(i).length; }); }
  function kiroku() {
    return fetch("kiku/shiken.json" + (window.KIKU_V || "")).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (S) {
      var l = []; kirokuids().forEach(function (id) { if (S[id]) kirokuhist(id).forEach(function (r) { l.push({s: S[id], r: r}); }); });
      var fun = function (ms) { return ms >= 60000 ? "・" + Math.round(ms / 60000) + "分" : ""; };
      return l.sort(function (a, b) { return a.r.at < b.r.at ? 1 : -1; }).slice(0, 8).map(function (y) {
        var d = new Date(y.r.at), p = Array.isArray(y.r.per) ? y.r.per : [];
        return (d.getMonth() + 1) + "月" + d.getDate() + "日 " + y.s[0] + "（" + y.s[1] + "分" + (y.s[3] ? "、平均" + y.s[3] + "点" : "") + "）" + y.r.total + "/" + y.s[2] + "点" + fun(y.r.ms) + (p.length ? "。" + p.map(function (q) { return "第" + q.q + "問 " + q.got + "/" + q.max + fun(q.ms); }).join("、") : "");
      }).join("\n").slice(0, 1800);
    });
  }
  function msg(s, err) { annai(""); $("tk-msg").textContent = s || ""; $("tk-msg").className = "note" + (err ? " kk-err" : ""); }
  function post(b) { b.dev = DEV; return fetch(API, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(b)}); }
  function keep() { if (ls.set("kiku:toko", R)) return; if (R.img1) { var y = R.img1; R.img1 = ""; var k = ls.set("kiku:toko", R); R.img1 = y; if (k) return; } if (R.img0) { var x = R.img0; R.img0 = ""; var w = R.img1; R.img1 = ""; ls.set("kiku:toko", R); R.img0 = x; R.img1 = w; } }
  var WHY = {used: "今日の分は、もう使っています。次の朝7時に、また1回使えるようになります。", today: "今日の受け付けは、終わりました。次の朝7時からまた始めます。", end: "用意した分は、全部なくなりました。使ってくれて、ありがとうございました。", man: "いま、たくさんの人が使っています。10分ほどしてから、もう一度開いてください。",
    net: "同じ Wi-Fi から始められる数が、今日の上限になりました。スマホの回線に切りかえると、始められることがあります。", off: "いま準備をしています。もう少し待ってください。", busy: "混み合っていて、答えを作れませんでした。往復の数は減っていません。もう一度送ってください。", no: "この内容には答えられませんでした。書き方を変えて、もう一度送ってください。", img: "写真を読めませんでした。撮り直すか、文字で書いてください。",
    matte: "前に送った分の答えを、まだ作っています。3分ほど待ってから、もう一度送ってください。", toji: "この部屋は、もう閉じています。", kawatta: "この機種に残っている会話と、部屋の会話がちがうので、続けられません。", bad: "送れませんでした。書いた量や写真を確かめてください。"};
  function pic(n) {
    var b = document.querySelectorAll(".tk-pic")[n], i = b.querySelector("img"), x = b.querySelector("button.link");
    i.hidden = x.hidden = !IMG[n]; if (IMG[n]) i.src = "data:image/jpeg;base64," + IMG[n]; else i.removeAttribute("src"); b.querySelector("input").value = "";
  }
  function photo(f, n) {
    if (!f) return;
    var u = URL.createObjectURL(f), i = new Image();
    i.onload = function () {
      var k = Math.min(1, 1500 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas"), g, q = .8, s;
      c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
      g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height);
      do { s = c.toDataURL("image/jpeg", q); q -= .15; } while (s.length > 880000 && q > .2);
      URL.revokeObjectURL(u);
      if (s.length > 880000 || s.indexOf("data:image/jpeg;base64,/9j/") !== 0) { msg("この写真は使えませんでした。文字で書いてください。", true); return; }
      IMG[n] = s.slice(23); pic(n); msg("");
    };
    i.onerror = function () { URL.revokeObjectURL(u); msg("この写真は開けませんでした。スクリーンショットにするか、文字で書いてください。", true); };
    i.src = u;
  }
  function hitotsu(q, a, n) {
    var d = el("div", "tk-one"), m = el("div", "tk-me"), x = el("div", "tk-ai");
    m.appendChild(el("span", "tk-who", "自分" + (n ? "（" + n + "）" : ""))); var t = el("div", "tk-b"); text(t, q);
    // 長い問題文はたたむ。返事まで、すぐに届くようにする
    if (q.length > 220) { var de = el("details", "tk-tata"), su = el("summary", "", "送った文を見る（" + q.length + "字）"); de.appendChild(su); de.appendChild(t); m.appendChild(de); } else m.appendChild(t);
    x.appendChild(el("span", "tk-who", "AI")); var b = el("div", "tk-b"); if (a) text(b, a); x.appendChild(b);
    d.appendChild(m); d.appendChild(x); $("tk-list").appendChild(d); return b;
  }
  function draw() {
    var on = !!R;
    $("tk-heya").hidden = !on; $("tk-hajime").hidden = on;
    if (!on) return;
    $("tk-list").textContent = ""; R.hist.forEach(function (x, i) { hitotsu(x.q, x.a, i + 1); });
    var ka = R.id === "saku"; $("tk-ugo").hidden = document.querySelectorAll(".tk-pic")[1].hidden = ka; $("tk-tl").textContent = ka ? "返事を書く" : "やってみた所を送る"; $("tk-ts").textContent = ka ? "ひと言でも、反対の意見でも大丈夫です" : "途中まででも、間違っていても大丈夫です";
    $("tk-n").textContent = R.st === 1 ? (ka ? "作戦が決まりました（" : "解き終わりました（") + R.n + "往復）" : R.n + "往復しました。あと" + Math.max(0, MAX - R.n) + "往復まで話せます。";
    $("tk-hen").hidden = !!R.st; owari();
  }
  function owari() {
    var e = $("tk-owari"); e.textContent = ""; e.hidden = !R.st; if (!R.st) return;
    if (R.st === 1) e.appendChild(el("p", "kk-title", R.id === "saku" ? "作戦会議は、これで終わりです。" : "この1問は、これで終わりです。"));
    if (R.st === 3) e.appendChild(el("p", "kk-title", MAX + "往復になったので、ここで終わりです。"));
    if (R.st === 9) e.appendChild(el("p", "kk-title", "この部屋は、もう閉じています。"));
    if (R.st !== 9) {
      if (!R.v) {
        var g = el("div", "tk-btn");
        [["good", R.id === "saku" ? "これでいく" : R.st === 1 ? "わかった" : "進めた"], ["bad", R.id === "saku" ? "まだ迷っている" : "まだ分からない"]].forEach(function (v) {
          var b = el("button", "secondary", v[1]); b.type = "button";
          b.onclick = function () {
            R.v = v[0]; keep(); post({a: "tokov", h: R.h, v: v[0]}).catch(function () {});
            if (v[0] === "bad" && R.st === 1 && R.n < MAX) { ake(); return; }
            owari();
          };
          g.appendChild(b);
        });
        e.appendChild(g);
      } else e.appendChild(el("p", "note", "教えてくれて、ありがとうございます。"));
    }
    if (R.st === 1 || R.st === 3) zairyo(e);
    // 解き終わった人だけに、X で知らせるリンクを出す。問題や会話の中身は入れない
    if (R.st === 1) {
      var xp = el("p", "tk-x"), xa = el("a", "", "X に投稿する");
      xa.href = "https://x.com/intent/post?text=" + encodeURIComponent((R.id === "saku" ? "AI との作戦会議で、試験の作戦が決まりました。" : "分からなかった1問を、" + R.n + "往復で解き終わりました。") + "\n1問を、解けるまで｜星飛ぶの勉強部屋\n") + "&url=" + encodeURIComponent("https://hoshitobu.github.io/hoshitobu-survey/tokoton.html");
      xa.target = "_blank"; xa.rel = "noopener noreferrer"; xp.appendChild(xa); xp.appendChild(el("small", "", "問題や会話の中身は入りません。文は、投稿する前に直せます。")); e.appendChild(xp);
    }
    if (R.st === 1 || R.st === 3) nedan(e);
    var ko = el("button", "link", "直してほしい所を送る"); ko.type = "button";
    ko.onclick = koe;
    e.appendChild(ko);
    var s = el("button", "link", "この会話をしまって、はじめに戻る"); s.type = "button";
    s.onclick = function () { if (confirm("この会話は、この機種から消えます。よいですか？")) { R = null; ls.del("kiku:toko"); IMG = ["", ""]; pic(0); pic(1); draw(); jokyo(); window.scrollTo(0, 0); } };
    e.appendChild(s);
  }
  // この会話で出てきた疑問を、冊子の材料にしてよいか。「使ってよい」を押したときだけ、まとめを作ってもらう
  function zairyo(e) {
    if (!ZA) return;
    if (R.za) { e.appendChild(el("p", "note", R.za === "yes" ? "ありがとうございます。解説冊子づくりの材料にします。" : "分かりました。材料にはしません。")); return; }
    var d = el("div", "tk-ne tk-za"), g = el("div", "tk-btn"), p = el("p", "note"), y = el("button", "secondary", "使ってよい"), n = el("button", "secondary", "やめておく");
    d.appendChild(el("p", "tk-l", "この会話で出てきた疑問を、解説冊子を作るための材料にしてもよいですか"));
    d.appendChild(el("p", "note small", "どこで止まり、何で動き出したかだけを、AI が短くまとめて残します。会話の文と写真は残しません。名前、学校名、点数も入れません。"));
    y.type = n.type = "button"; p.setAttribute("role", "status"); g.appendChild(y); g.appendChild(n); d.appendChild(g); d.appendChild(p);
    n.onclick = function () { R.za = "no"; keep(); owari(); };
    y.onclick = function () {
      var X = R; y.disabled = n.disabled = true; p.textContent = "送っています。";
      post({a: "tokozai", id: R.id, h: R.h, hist: R.hist, img0: R.img0 || "", h1: R.h1 || "", p1: R.p1 || 0, img1: R.img1 || ""}).then(function (r) { return r.json(); }).then(function (z) { if (!z.ok) throw 0; if (R !== X) return; R.za = "yes"; keep(); owari(); })
        .catch(function () { y.disabled = n.disabled = false; p.textContent = "送れませんでした。もう一度押してください。"; });
    };
    e.appendChild(d);
  }
  // 値段の声。1台で1回だけ聞く
  function nedan(e) {
    if (!NE || ls.get("kiku:ne", 0)) return;
    var L = [["100円で", [1, 2, 3, 5, 10]], ["500円で", [5, 10, 15, 20, 30, 50]], ["2,000円で", [20, 40, 60, 80, 100, 200]]], f = el("form", "tk-ne"), S = [];
    f.appendChild(el("p", "tk-l", "もし有料の分ができたら、何問できれば使いたいですか"));
    f.appendChild(el("p", "note small", "いまは無料です。値段を考えるための質問で、答えても買うことにはなりません。1つだけでも大丈夫です。"));
    L.forEach(function (x, i) {
      var l = el("label", "tk-nr"), s = el("select"), o = function (v, t) { var y = el("option", "", t); y.value = v; s.appendChild(y); };
      l.appendChild(el("span", "", x[0])); o("", "選んでください"); x[1].forEach(function (n) { o(n, n + "問"); }); o(0, "使わない"); s.id = "tk-ne" + i; l.appendChild(s); f.appendChild(l); S.push(s);
    });
    var b = el("button", "secondary", "送る"), p = el("p", "note"); b.type = "submit"; p.setAttribute("role", "status"); f.appendChild(b); f.appendChild(p);
    f.onsubmit = function (ev) {
      ev.preventDefault();
      var v = S.map(function (s) { return s.value === "" ? null : Number(s.value); });
      if (v.every(function (x) { return x === null; })) { p.textContent = "どれか1つを選んでください。"; return; }
      b.disabled = true; p.textContent = "送っています。";
      post({a: "tokone", v: v}).then(function (r) { return r.json(); }).then(function (z) { if (!z.ok) throw 0; ls.set("kiku:ne", 1); f.textContent = ""; f.appendChild(el("p", "note", "ありがとうございます。値段を決めるときの参考にします。")); })
        .catch(function () { b.disabled = false; p.textContent = "送れませんでした。もう一度押してください。"; });
    };
    e.appendChild(f);
  }
  // 終わりになったあとでも、分からなければ上限までの残りで続けられる
  function ake() {
    post({a: "tokoake", h: R.h}).then(function (r) { return r.json(); }).then(function (z) {
      if (!z.ok) { msg(WHY.toji, true); owari(); return; }
      R.st = 0; R.v = ""; keep(); draw(); msg(R.id === "saku" ? "続けられます。どこを迷っているかを、書いて送ってください。" : "続けられます。どこがまだ分からないかを、書いて送ってください。"); $("tk-t").focus();
    }).catch(function () { R.v = ""; keep(); owari(); msg("つながりませんでした。もう一度押してください。", true); });
  }
  function okuru(b, q, ok) {
    busy = true; $("tk-go").disabled = $("tk-sgo").disabled = $("tk-send").disabled = true; msg("");
    var hj = !R, ans = "", fin = null, last = 0, box;
    if (hj) { $("tk-hajime").hidden = true; $("tk-heya").hidden = false; $("tk-hen").hidden = true; $("tk-list").textContent = ""; $("tk-n").textContent = ""; }
    box = hitotsu(q, "", (R ? R.hist.length : 0) + 1); box.appendChild(el("p", "kk-wait", "考えています。10〜30秒ほどかかります。"));
    box.parentNode.scrollIntoView({block: "center", behavior: "smooth"});
    function kaku() {
      last = Date.now(); var t = ans, open = "", at = 0;
      t.replace(/\$\$|\$|\*\*/g, function (m, i) { if (!open) { open = m; at = i; } else if (open === m || (open === "$" && m === "$$")) open = ""; return m; });
      if (open) t = t.slice(0, at);
      if (t.trim()) text(box, t);
    }
    b.a = "toko"; b.age = true;
    post(b).then(function (r) {
      var rd = r.body.getReader(), dec = new TextDecoder(), buf = "";
      return (function next() { return rd.read().then(function (z) {
        if (!z.done) buf += dec.decode(z.value, {stream: true});
        var l = buf.split("\n"); buf = z.done ? "" : l.pop();
        l.forEach(function (y) { if (!y.trim()) return; var o = JSON.parse(y); if (o.t) ans += o.t; else if (o.w && !ans) box.firstChild.textContent = o.w + "。このまま待っていてください。"; else if (o.end) fin = o.end; else if (o.ok === false) fin = o; });
        if (ans && Date.now() - last > 250) kaku();
        return z.done ? null : next();
      }); })();
    }).then(function () { if (!fin) throw new Error("切れた"); return fin; }).catch(function () { return {ok: false, error: "kire"}; }).then(function (z) {
      busy = false; $("tk-go").disabled = $("tk-sgo").disabled = $("tk-send").disabled = false;
      if (z.ok) {
        if (hj) R = {h: z.h, id: b.id, hist: [], img0: b.img || ""}; else if (b.img) R.img1 = b.img;
        R.h1 = z.h1 || ""; R.p1 = z.p1 || 0; if (!R.h1) R.img1 = "";
        MAX = z.max; R.hist.push({q: q, a: z.a}); R.n = z.n; R.st = z.st; R.v = ""; keep(); ok(); draw(); $("tk-list").lastChild.lastChild.scrollIntoView({block: "start"}); return;
      }
      if (!hj && (z.error === "toji" || z.error === "kawatta")) { R.st = 9; keep(); }
      draw(); if (hj && z.error !== "busy" && z.error !== "no" && z.error !== "img" && z.error !== "bad" && z.error !== "kire") $("tk-hajime").hidden = true;
      msg(z.error === "kire" ? "途中でつながらなくなりました。書いた文は残っています。" + (hj ? "もう一度送ってください。" : "3分ほど待ってから、もう一度送ってください。") : WHY[z.error] || WHY.busy, true); annai(z.error);
    });
  }
  // 中継役が受けとれる物。古い中継役のときは、受けとれない質問を画面に出さない
  function hata(z) { NE = !!z.ne; ZA = !!z.za; MO = !!z.mo; Array.prototype.forEach.call(document.querySelectorAll(".tk-nk"), function (x) { x.hidden = !ZA; }); }
  function jokyo() {
    if (!API) { msg(WHY.off); return; }
    if (R) { post({a: "tokost"}).then(function (r) { return r.json(); }).then(function (z) { hata(z); if (R && !busy) owari(); }).catch(function () {}); return; }
    $("tk-hajime").hidden = true; msg("受け付けているかを、確かめています。");
    post({a: "tokost"}).then(function (r) { return r.json(); }).then(function (z) { if (R) return; MAX = z.max || MAX; hata(z); $("tk-tab").hidden = !z.kai; document.querySelector(".tk-kai").hidden = !z.kai; if (z.can) { msg(""); $("tk-hajime").hidden = false; } else { msg(WHY[z.why] || WHY.off); annai(z.why); } })
      .catch(function () { msg("受け付けの様子を読みこめませんでした。送ることはできます。"); $("tk-hajime").hidden = false; });
  }
  var KARA = /^(特に)?(なし|無し|ない|分かりません|わかりません|分からない|わからない|全部|ぜんぶ)?[。．.！!]*$/;
  $("tk-form").onsubmit = function (e) {
    e.preventDefault(); if (busy) return;
    var q = $("tk-q").value.trim(), y = $("tk-y").value.trim(), k = $("tk-k").value.trim();
    if (q.length < 8 && !IMG[0]) { msg("問題を書くか、写真を付けてください。", true); $("tk-q").focus(); return; }
    if (KARA.test(y) && KARA.test(k)) { msg("「自分でやった所」か「困っていること」の、どちらかを書いてください。「どの公式を使うのか分からない」くらいで大丈夫です。", true); $("tk-k").focus(); return; }
    if (!$("tk-age").checked) { msg("年齢か、保護者の了解の欄に印を付けてください。", true); $("tk-age").focus(); return; }
    var s = "【問題】\n" + (q || "（写真を見てください）") + "\n【自分でやった所】\n" + (y || "（なし）") + "\n【困ったこと】\n" + (k || "（なし）");
    okuru({id: $("tk-id").value, q: s, img: IMG[0]}, s, function () { $("tk-form").reset(); $("tk-q").style.height = ""; $("tk-de").hidden = true; IMG[0] = ""; pic(0); });
  };
  function tab(n) {
    $("tk-form").hidden = n !== 1; $("tk-sform").hidden = n !== 2; msg("");
    Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) { b.setAttribute("aria-pressed", String(Number(b.dataset.tab) === n)); });
  }
  Array.prototype.forEach.call(document.querySelectorAll("[data-tab]"), function (b) { b.onclick = function () { tab(Number(b.dataset.tab)); }; });
  if (/[?&]de=2\b/.test(location.search)) tab(2);   // 過去問演習の成績表から「作戦会議」で来たとき
  if (kirokuari()) {
    $("tk-kiroku").hidden = false;
    $("tk-kiroku").onclick = function () { var b = this, t = $("tk-s2"); b.disabled = true; kiroku().then(function (s) { t.value = ((t.value.trim() ? t.value.trim() + "\n" : "") + s).slice(0, 1800); t.rows = 8; msg("新しい順に、8回分までを入れました。目標の点も書いてください。見せたくない行は、送る前に消せます。"); }).catch(function () { msg("記録を読みこめませんでした。手で書いてください。", true); }).then(function () { b.disabled = false; }); };
  }
  $("tk-sform").onsubmit = function (e) {
    e.preventDefault(); if (busy) return;
    var v = [0, 1, 2, 3].map(function (i) { return $("tk-s" + i).value.trim(); }), M = ["試験と科目", "残りの日数と、1日に使える時間", "いまの点数と、目標", "いつも困ること"];
    if (!v[0]) { msg("どの試験の、どの科目かを書いてください。", true); $("tk-s0").focus(); return; }
    if (!v[2] && !v[3]) { msg("「いまの点数と、目標」か「いつも困ること」の、どちらかを書いてください。", true); $("tk-s3").focus(); return; }
    if (!$("tk-sage").checked) { msg("年齢か、保護者の了解の欄に印を付けてください。", true); $("tk-sage").focus(); return; }
    var s = M.map(function (m, i) { return "【" + m + "】\n" + (v[i] || "（書いていない）"); }).join("\n");
    okuru({id: "saku", q: s}, s, function () { $("tk-sform").reset(); });
  };
  $("tk-hen").onsubmit = function (e) {
    e.preventDefault(); if (busy || !R) return;
    var t = $("tk-t").value.trim();
    if (!t && !IMG[1]) { msg(R.id === "saku" ? "返事を書いてください。" : "やってみた所を書くか、ノートの写真を付けてください。", true); $("tk-t").focus(); return; }
    var s = t || "（ノートの写真を送った）";
    okuru({id: R.id, h: R.h, hist: R.hist, img0: R.img0, k1: 1, h1: R.h1 || "", p1: R.p1 || 0, img1: IMG[1] ? "" : R.img1 || "", q: s, img: IMG[1]}, s, function () { $("tk-t").value = ""; IMG[1] = ""; pic(1); });
  };
  $("tk-ks").onchange = function () { $("tk-kt2").hidden = this.selectedIndex !== 1; };
  // 直してほしい所。サイトへの連絡と同じ所へ送る（report.js と同じ形）。会話の文は入れない
  $("tk-kform").onsubmit = function (e) {
    e.preventDefault();
    var t = $("tk-kt").value.trim(), o = $("tk-id"), b = $("tk-ksend"), m = function (s, ng) { $("tk-kmsg").textContent = s; $("tk-kmsg").className = "note" + (ng ? " kk-err" : ""); };
    if (Array.from(t).length < 5) { m("どこを直してほしいかを、もう少し書いてください。", true); $("tk-kt").focus(); return; }
    if (!window.SURVEY_API_URL) { m("いまは送れません。時間をおいて、もう一度開いてください。", true); return; }
    var ka = !R ? "" : R.id === "saku" ? "作戦会議" : (Array.prototype.filter.call(o.options, function (x) { return x.value === R.id; })[0] || {text: ""}).text;
    var w = "1問を解けるまで：" + ($("tk-ks").value || "選んでいない") + (R ? "／" + ka + R.n + "往復・" + ({0: "途中", 1: "終わった", 3: "上限"}[R.st] || "閉じた") : "");
    b.disabled = true; m("送っています。");
    fetch(window.SURVEY_API_URL, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify({action: "report", dev: DEV, sid: "site", where: w.slice(0, 60), text: t})})
      .then(function (r) { return r.json(); }).then(function (z) { if (z && z.ok) { $("tk-kt").value = $("tk-ks").value = ""; m("ありがとうございます。読んで、直すのに使います。"); } else m((z && z.error) || "送れませんでした。時間をおいて、もう一度送ってください。", true); })
      .catch(function () { m("送れませんでした。書いた文は残っています。時間をおいて、もう一度送ってください。", true); }).then(function () { b.disabled = false; });
  };
  function koe() { $("tk-koe").open = true; $("tk-koe").scrollIntoView({block: "start", behavior: "smooth"}); }
  $("tk-kohe").onclick = koe;
  $("tk-kt").oninput = function () { $("tk-kmsg").textContent = ""; };
  // 「例えば」の問題。押すと問題の欄に入るだけで、送るのは本人が書き足してから
  var REI = {"26-3": ["2026年 第3問", "座標空間内の原点を中心とする半径5の球面をSとする。S上の相異なる3点P，Q，Rが次の条件を満たすように動く。\n条件：P，Qはxy平面上にあり，三角形PQRの重心はG(2，0，1)である。\n以下の問いに答えよ。\n(1) 線分PQの中点Mの軌跡をxy平面上に図示せよ。\n(2) 線分PQが通過する範囲をxy平面上に図示せよ。"], "25-5": ["2025年 第5問", "nを2以上の整数とする。1からnまでの数字が書かれた札が各1枚ずつ合計n枚あり，横一列におかれている。1以上(n-1)以下の整数iに対して，次の操作(T_i)を考える。\n(T_i) 左からi番目の札の数字が，左から(i+1)番目の札の数字よりも大きければ，これら2枚の札の位置を入れかえる。そうでなければ，札の位置をかえない。\n最初の状態において札の数字は左からA_1，A_2，…，A_nであったとする。この状態から(n-1)回の操作(T_1)，(T_2)，…，(T_{n-1})を順に行った後，続けて(n-1)回の操作(T_{n-1})，…，(T_2)，(T_1)を順に行ったところ，札の数字は左から1，2，…，nと小さい順に並んだ。以下の問いに答えよ。\n(1) A_1とA_2のうち少なくとも一方は2以下であることを示せ。\n(2) 最初の状態としてありうる札の数字の並び方A_1，A_2，…，A_nの総数をc_nとする。nが4以上の整数であるとき，c_nをc_{n-1}とc_{n-2}を用いて表せ。"], "26-6": ["2026年 第6問", "nを正の整数とする。nの正の約数のうち，3で割って1余るものの個数をf(n)，3で割って2余るものの個数をg(n)とする。\n(1) f(2800)，g(2800) を求めよ。\n(2) f(n)≧g(n) を示せ。\n(3) g(n)=15 であるとき，f(n) がとりうる値を求めよ。"]};
  Array.prototype.forEach.call(document.querySelectorAll("[data-rei]"), function (b) { b.onclick = function () {
    var r = REI[b.getAttribute("data-rei")], q = $("tk-q"), now = q.value.trim();
    if (now && !Object.keys(REI).some(function (k) { return REI[k][1] === now; }) && !confirm("書いた問題を消して、この問題を入れます。よいですか？")) return;
    q.value = r[1]; $("tk-id").value = "free"; IMG[0] = ""; pic(0); $("tk-de").querySelector("span").textContent = r[0]; $("tk-de").hidden = false;
    msg("問題を入れました。自分でやった所か、困っていることを書いて、始めてください。"); q.style.height = "auto"; q.style.height = q.scrollHeight + 4 + "px"; q.scrollIntoView({block: "center", behavior: "smooth"});
  }; });
  $("tk-ugo").onclick = function () { $("tk-t").value = "手が動かなかった。どこから書けばいいか分からない"; $("tk-t").focus(); };
  Array.prototype.forEach.call(document.querySelectorAll(".tk-pic"), function (b, n) { b.querySelector("input").onchange = function () { photo(this.files[0], n); }; b.querySelector("button.link").onclick = function () { IMG[n] = ""; pic(n); }; });
  $("tk-kesu").onclick = function () { if (!busy && confirm("この機種に残っている会話を消しますか？ 途中の問題は、続けられなくなります。")) { R = null; ls.del("kiku:toko"); draw(); jokyo(); } };
  R = ls.get("kiku:toko", null); if (R && !(R.h && Array.isArray(R.hist))) R = null;
  draw(); jokyo(); window.addEventListener("load", function () { if (R) draw(); });
})();
