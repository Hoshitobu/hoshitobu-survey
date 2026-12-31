/* 過去問演習の本体（公開サイトとスケジューラで共通）。
 *
 *   Kakomon.mount(root, {exams, stages, host})
 *
 * host（置き場所ごとの違い）：
 *   kind          "public" | "scheduler"
 *   store         {get(key), set(key, value)}   … 途中経過と表示の設定（この端末だけ）
 *   loadHistory() → Promise<{examId: [記録…]}>
 *   saveRecord(exam, rec, extras) → Promise<{history: [記録…], message}>
 *   deleteRecord(exam, at) → Promise<{history: [記録…]}>
 *   peers(exam)   → Promise<{label, scores: number[] | null, minN, empty}>   … 「仲間の中での偏差値」
 *   saveOptions(exam, minutes) → HTML（任意。記録ボタンの上に出す選択肢）
 *   readSaveOptions(root) → extras（任意）
 *   hostNote(exam) → HTML（任意。記録ボタンの下の説明）
 * 問題文は扱わない（センターの公式ページへのリンクだけ）。
 * 正解は、2025・2026 の本試験だけ、センターの許諾を得て置いた正解表（jikosaiten/answers/<試験id>.json）を自己採点の欄に出せる。
 * それ以外の試験は、正解の PDF を欄の上に出す（2026-12-21 利用者の要望「正誤入力画面で、解答の確認も同時にできるように」）。
 *
 * 記録（rec）に足したキー（2026-12-21 利用者の要望）：
 *   luck    {設問の番号: 1}  まぐれで当たった ○（選んだ大問の分だけ。無い記録もある）
 *   groups  [{qs, ms, goal}] 大問をまとめて計ったとき（無い記録もある）
 *   edited  直した時刻（あとから開いて直したとき。at は解いた日のまま）
 */
(function () {
  "use strict";
  const VIEWV = "20261231c";   // 解く画面の部品（view.js・view.css・jiko-core.js）の版
  const SELF_SRC = (document.currentScript && document.currentScript.src) || "";   // 正解表 JSON の場所を、このファイルの場所から決める
  // 落とした理由の選択肢：科目ごとに変える（前は数学向けの4つだけだった）。自分で書いた理由は、科目のまとまりごとにこの端末に残す
  const WHY_SETS = {
    math: ["計算ミス", "読み落とし", "方針が立たない", "公式・定理を忘れた", "時間切れ"],
    sci: ["知識があいまい", "計算ミス", "図・グラフの読み取り", "読み落とし", "時間切れ"],
    eng_r: ["単語・熟語・文法", "本文の読み違い", "設問の読み落とし", "選択肢で迷った", "時間切れ"],
    eng_l: ["聞き取れなかった", "単語・熟語", "先読みが間に合わない", "設問の読み落とし", "選択肢で迷った"],
    kokugo: ["本文の読み違い", "語句・文法（古文・漢文）", "選択肢で迷った", "設問の読み落とし", "時間切れ"],
    info: ["知識があいまい", "プログラムの読み違い", "計算ミス", "資料の読み取り", "時間切れ"],
    soc: ["知識があいまい", "資料・グラフの読み取り", "選択肢で迷った", "読み落とし", "時間切れ"],
  };
  const whyGroup = sid => /^math/.test(sid || "") ? "math" : /^(phys|chem|bio|earth)/.test(sid || "") ? "sci"
    : sid === "eng_r" || sid === "eng_l" || sid === "kokugo" ? sid : sid === "info1" ? "info" : "soc";
  const WHY_MAX_CUSTOM = 8, WHY_MAX_LEN = 16;
  // 学校専売などの問題集（自分で一覧に足す）。この端末だけに記録し、点数集計には送らない（同じ本を解いた人と比べられないため）
  const OWN_ROUNDS = 20;
  // 解説の冊子がある試験は、採点した後の画面から「問題と解説を並べて見る」ページ（narabete.html）へ送る（2026-12-26）。
  // スケジューラからも開けるよう絶対 URL。冊子を足したら、この式にも足す（work/narabete/data にある試験と同じ）
  const NARABE = "https://hoshitobu.github.io/hoshitobu-survey/narabete.html?e=";
  const hasNarabe = id => /^202[1-6]-(IA|IIBC?|honshi-(bio|chem|phys|earth|eng_[lr]|geo|polieco|info1|chiri_b|seikei|(?:phys|chem|bio|earth)_basic))$|^202[4-6]-tsuishi-(math1a|math2bc|bio|chem|phys|earth|eng_[lr]|geo|polieco|info1|chiri_b|seikei)$/.test(id);
  const REVIEW_MIN = 6;   // 目安の初期値：見直しに残す分
  // 1分に満たない大問は、その時間で解けたのではなく「たどり着けなかった」とみなす（目安や平均の計算に使わない）
  const REACH_MS = 60000;
  const GOOD_RATE = 0.8;   // 想定時間は、その大問で8割以上取れた回の時間から作る
  const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  // 得点調整のあった試験か（kakomon-adjust.js の bookId・subjectId で、点数集計の本・科目と突き合わせる）
  const adjOf = e => { const A = window.KAKOMON_ADJUST || {}, sv = e && e.survey; return sv ? Object.keys(A).map(k => A[k]).find(a => a.bookId === sv.bookId && a.subjectId === sv.subjectId) || null : null; };
  const fmt = ms => { const t = Math.floor(ms / 1000); return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0"); };
  // 大問の時間の表示：1分に満たなければ「たどり着けなかった？」（はかっていないときは —）
  const qTime = (ms, anyTime) => ms >= 60000 ? fmt(ms) : anyTime ? '<span class="kk-faint" title="1分に満たない大問は、目安や平均に使いません">1分未満</span>' : "—";
  const comma = n => Number(n).toLocaleString("ja-JP");
  const dev = (x, mean, sd) => 50 + 10 * (x - mean) / sd;
  const topTxt = t => t < 0.1 ? "0.1%未満" : t.toFixed(1) + "%";
  // 大問をまとめて計るときの組：1つの大問だけの組は大問の番号そのもの、2つ以上は "g1_2"（2026-12-21 利用者の要望）
  const gKey = g => g.length === 1 ? g[0] : "g" + g.join("_");
  const gQs = k => String(k).slice(1).split("_").map(Number);
  const kOf = s => s === "rev" ? "rev" : /^g/.test(s) ? s : +s;
  const labelOf = k => k === "rev" ? "見直し" : /^g/.test(String(k)) ? `第${gQs(k).join("・")}問` : `第${k}問`;
  const gLabel = g => `第${g.join("・")}問`;
  // 前の大問を多めにして、前半と後半に分ける
  const halves = ks => ks.length < 2 ? [ks.slice()] : [ks.slice(0, Math.ceil(ks.length / 2)), ks.slice(Math.ceil(ks.length / 2))];
  // 保存した組を、いまの大問（ks）に合わせる：ks に無い大問は外し、どの組にも無い大問は1つずつの組にする
  function fitGroups(gs, ks) {
    if (!Array.isArray(gs) || !gs.length || !ks.length) return null;
    const ix = n => gs.findIndex(g => Array.isArray(g) && g.includes(n));
    const out = [];
    let cur = [];
    ks.forEach((n, i) => { if (i && !(ix(n) >= 0 && ix(n) === ix(ks[i - 1]))) { out.push(cur); cur = []; } cur.push(n); });
    if (cur.length) out.push(cur);
    return out;
  }
  // 記録は、いつも解いた順（at の昇順）。同じ at が重なったら、直した時刻（edited）が新しいほうだけ残す（端末の間で記録をそろえると重なることがある）
  const normList = arr => {
    const by = new Map();
    (arr || []).forEach(r => { if (!r) return; const k = String(r.at || ""), o = by.get(k); if (!o || String(r.edited || "") > String(o.edited || "")) by.set(k, r); });
    return [...by.values()].sort((a, b) => String(a.at || "") < String(b.at || "") ? -1 : String(a.at || "") > String(b.at || "") ? 1 : 0);
  };
  const normAll = o => Object.fromEntries(Object.entries(o || {}).map(([id, h]) => [id, normList(h)]));
  const md = iso => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()}`; };
  // 画面に出す科目名：Ⅰ・Ⅱ・全角の英字を半角で組む（科目の選択肢の「数学IIBC」とそろえる。データの正式名は変えない）
  const disp = s => String(s).replace(/Ⅱ/g, "II").replace(/Ⅰ/g, "I").replace(/[Ａ-Ｚ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));

  // 成績表の下の「AI に質問」への入口。無料で開けているあいだだけ出す（有料にするとき・終わるときは false にする）
  const AI_ON = true;

  // 予想問題集（点数集計の問題集・科目・配点の初期値と同じ。kakomon-data.js の KAKOMON_WB）。
  // 設問ごとのデータはないので、大問ごとに点数を入れる。ID は wb-問題集-科目-回（数学は前からの IA／IIBC のまま）
  const WB_ID = /^wb-([a-z]+)-([A-Za-z0-9_]+)-(\d+)$/;
  const wbCode = s => s.part || s.sid;
  // その問題集の回の数。パック（1回分の全科目セット）は1回で、回を出さない（one）
  const wbRounds = (WBD, b, sid) => b && b.own ? OWN_ROUNDS : b && b.nx && b.nx[sid] || b && b.n || WBD.rounds || 6;   // nx＝科目で回の数が違うとき
  function workbookExam(WBD, book, code, round) {
    const b = (WBD.books || []).find(x => x.id === book), s = (WBD.subjects || []).find(x => wbCode(x) === code);
    if (!b || !s || (b.ex || []).includes(s.sid) || !(round >= 1 && round <= wbRounds(WBD, b, s.sid))) return null;
    return {id: `wb-${book}-${code}-${round}`, kind: "workbook", mode: "sections", book, bookName: b.name, own: !!b.own, sid: s.sid, part: s.part, round,
            subject: s.subject, label: s.label, title: `${b.name}　${s.label}${b.one ? "" : `　第${round}回`}`, minutes: s.minutes, full: s.full,
            required: s.required, optional: s.optional, pick: s.pick, mean: null, sd: null, n: null, dist: null,
            qs: s.max.map((mx, i) => [i + 1, s.names[i] || (s.optional.includes(i + 1) ? "選択" : ""), mx, null]), items: [], videos: {},
            survey: b.own ? null : {subject: s.subject, book: b.name, round: b.one ? null : round, subjectId: s.sid, bookId: b.id}};
  }

  function mount(root, opt) {
    const STAGES = opt.stages || {}, host = opt.host;
    const EXAMS = (opt.exams || []).map(e => Object.assign({mode: "items", full: 100}, e));
    const WBD = Object.assign({books: [], subjects: [], rounds: 6}, opt.wb || window.KAKOMON_WB || {});
    const WB_ON = opt.workbooks !== false && WBD.books.length > 0;   // 予想問題集（点数集計の数字で比べる）を選べるようにするか
    const store = host.store;
    // 自分で足した問題集（学校専売など）：id は "u" ＋小文字（WB_ID に合わせる）、{id, name}
    const BASE_BOOKS = WBD.books.slice();
    const readJSON = (k, d) => { try { const v = JSON.parse(store.get(k) || "null"); return v === null ? d : v; } catch (e) { return d; } };
    // 外した問題集は hidden にして残す（同じ名前で足し直すと、前の記録がまた見られる）
    const ownAll = () => readJSON("ownBooks", []).filter(b => b && /^u[a-z]+$/.test(b.id) && b.name);
    const ownBooks = () => ownAll().filter(b => !b.hidden);
    // パック（one が付いている）は、点数集計がそのパックを知っているときだけ一覧に出す（集計サーバーの貼りかえより先に公開しても、送れない物が出ないように）
    let PACK_OK = false;
    const syncBooks = () => { WBD.books = [...BASE_BOOKS.filter(b => PACK_OK || !("one" in b)), ...ownBooks().map(b => ({id: b.id, name: b.name, own: true}))]; };
    syncBooks();
    // 自分で書いた落とした理由（科目のまとまりごと）
    const customWhys = g => readJSON("whyCustom", {})[g] || [];
    const setCustomWhys = (g, list) => { const all = readJSON("whyCustom", {}); all[g] = list; store.set("whyCustom", JSON.stringify(all)); };
    const whysOf = () => { const g = whyGroup(E.sid); return {g, base: WHY_SETS[g], custom: customWhys(g)}; };
    // E＝いまの試験。WB＝予想問題集、SEC＝大問ごとに点数を入れる、NATR＝全国の成績分布がある（全国の順位を出せる）
    let E = null, QMAX = {}, S = null, H = {}, PEERS = null, tick = 0, WB = false, SEC = false, NATR = false, WBS = null;
    let FIXNOTE = null, GEDIT = false, ANS = null, ANSPDF = null;   // ?fix=1 で新しい回にしたときの知らせ／組の編集を開いているか／正解表／正解 PDF
    const q = sel => root.querySelector(sel);
    const NAT = () => E.mean !== null && E.mean !== undefined && E.sd > 0;   // 全国の平均点・標準偏差がある
    const subjName = e => e.part === "IIB" ? "数学IIB" : e.subject;

    root.classList.add("kk");
    root.innerHTML = `
<section class="kk-card" id="kk-herocard">
  <div class="kk-eyebrow"><h3>解く過去問・問題集</h3></div>
  <div class="kk-hero">
    <div>
      <div class="kk-tabs" role="tablist" id="kk-tabs">
        <button type="button" role="tab" data-tab="past">過去問</button>
        <button type="button" role="tab" data-tab="wb">予想問題集</button>
        <button type="button" role="tab" data-tab="pack" hidden>パック</button>
      </div>
      <div class="kk-pick" id="kk-pickpast">
        <label class="kk-select-wrap"><span>試験</span><select class="kk-select" id="kk-kind"></select></label>
        <label class="kk-select-wrap"><span>年度</span><select class="kk-select" id="kk-year"></select></label>
        <label class="kk-select-wrap kk-grow"><span>科目</span><select class="kk-select" id="kk-subj"></select></label>
      </div>
      <div class="kk-pick" id="kk-pickwb" hidden>
        <label class="kk-select-wrap kk-grow"><span id="kk-booklbl">問題集</span><select class="kk-select" id="kk-book"></select></label>
        <label class="kk-select-wrap" hidden><span>種類</span><select class="kk-select" id="kk-ptype"></select></label>
        <label class="kk-select-wrap"><span>回</span><select class="kk-select" id="kk-round"></select></label>
        <label class="kk-select-wrap kk-grow"><span>科目</span><select class="kk-select" id="kk-wbsubj"></select></label>
      </div>
      <div class="kk-ownbook" id="kk-ownadd" hidden>
        <label class="kk-select-wrap kk-grow"><span>足す問題集の名前</span><input type="text" class="kk-select" id="kk-ownname" maxlength="30" placeholder="例）学校で配られた共通テスト対策問題集" autocomplete="off"></label>
        <button type="button" class="kk-btn kk-btn-primary" id="kk-ownok">一覧に足す</button>
        <button type="button" class="kk-btn kk-btn-secondary" id="kk-ownno">やめる</button>
        <p class="kk-faint">学校専売などの問題集は、この端末だけに記録します。同じ本を解いた人の数字がないので、点数集計には送らず、ほかの人とは比べません。大問の配点は、点数の欄の「配点」で直せます。</p>
      </div>
      <p class="kk-faint kk-ownnote" id="kk-ownnote" hidden>自分で足した問題集です。記録はこの端末だけに残ります。<button type="button" class="kk-linkbtn" id="kk-owndel">この問題集を一覧から外す</button></p>
    </div>
    <div class="kk-hero-actions">
      <button type="button" class="kk-btn kk-btn-primary" id="kk-view" hidden>画面で解く</button>
      <a class="kk-btn kk-btn-secondary" id="kk-pdf-q" href="#" target="_blank" rel="noopener" hidden>問題（PDF）</a>
      <a class="kk-btn kk-btn-secondary" id="kk-pdf-a" href="#" target="_blank" rel="noopener" hidden>正解（PDF）</a>
      <a class="kk-btn kk-btn-secondary" id="kk-pdf-au" href="#" hidden>音声（Internet Archive）</a>
      <a class="kk-btn kk-btn-secondary" id="kk-pdf-sc" href="#" target="_blank" rel="noopener" hidden>スクリプト（Internet Archive）</a>
      <a class="kk-btn kk-btn-secondary" id="kk-dnc" href="https://www.dnc.ac.jp/kyotsu/kakomondai/" target="_blank" rel="noopener">問題と正解（大学入試センター）↗</a>
    </div>
    <div class="kk-meta" id="kk-meta"></div>
    <details class="kk-marktip" id="kk-marktip">
      <summary>過去問は、マークシートに塗って解こう（塗るのにも時間がかかります）</summary>
      <ul>
        <li><b>塗るだけで時間がかかります。</b>星飛ぶが試しに測ってみると、マークするだけで 3〜6分 かかりました。数学はマークが 90個ほどあるので、1マーク1秒というかなり速いペースでも、1分半はかかります。</li>
        <li><b>問題冊子とマークシートを見比べる時間もかかります。</b>どの解答欄に塗ったか、ずれていないかを確かめる時間です。</li>
        <li>なので、過去問は<b>本番と同じようにマークシートに塗って、その時間もふくめて</b>はかるのがおすすめです。問題用紙だけで解いていると、本番で時間が足りなくなります。</li>
        <li>マークシートは、教学社の<a href="https://akahon.net/book/detail/9001000" target="_blank" rel="noopener">赤本ノートプラス（共通テスト用）↗</a>（B5・30枚。各ページにマークシート小問60問分と分析シート。共通テスト過去問研究の全科目に対応）などが使えます。星飛ぶが数学で使ってみて、問題なく使えました。赤本（共通テスト過去問研究）にも、マークシート解答用紙がついています。</li>
        <li>塗ったマークシートは、下の「自己採点」の「マークシートの写真から入れる」で、そのまま採点に使えます。</li>
      </ul>
    </details>
    <p class="kk-faint kk-src" id="kk-srcnote"></p>
    <p class="kk-thanks" id="kk-thanks" hidden></p>
  </div>
</section>

<section class="kk-card" id="kk-selcard">
  <div class="kk-eyebrow"><span class="kk-step">1</span><h3>解く大問を選ぶ</h3><span class="kk-aside" id="kk-selnote"></span></div>
  <div class="kk-choices" id="kk-choices"></div>
  <div class="kk-warnline" id="kk-selmsg"></div>
</section>

<div class="kk-layout">
  <div class="kk-main">
    <section class="kk-card">
      <div class="kk-eyebrow"><span class="kk-step" data-n="ox"></span><h3>自己採点</h3><span class="kk-aside" id="kk-oxcount"></span></div>
      <div class="kk-openbar" id="kk-openbar" hidden></div>
      <div class="kk-newview" id="kk-newview" hidden>
        <p><b>ここは、紙で解いた人のためのページです</b>問題を見ながら解いて、採点と復習までできる画面もあります。</p>
        <button type="button" class="kk-btn kk-btn-primary" id="kk-view3">画面で解く →</button>
        
      </div>
      <p class="kk-muted" id="kk-oxnote"></p>
      <details class="kk-ai" id="kk-ai">
        <summary>マークシートの写真から入れる（手持ちのAIを使う）</summary>
        <ol class="kk-ai-steps">
          <li><button type="button" class="kk-btn kk-btn-secondary" id="kk-aicopy">AIに渡す文章をコピー</button><span class="kk-faint" id="kk-aicopied"></span></li>
          <li id="kk-aistep2"></li>
          <li>AIが返したコードを、下に貼って「反映する」を押す</li>
        </ol>
        <textarea id="kk-aicode" rows="5" spellcheck="false" placeholder="例）&#10;KAKOMON 2026-IA&#10;1: ooxoooxoooooooxo&#10;2: oooxoxoooooo"></textarea>
        <div class="kk-ai-actions"><button type="button" class="kk-btn kk-btn-primary" id="kk-aiapply">反映する</button><span class="kk-faint" id="kk-aimsg"></span></div>
        <p class="kk-faint">写真もコードも、このサイトからは外に送りません。反映したあとで見直してください。</p>
      </details>
      <label class="kk-toggle" id="kk-pickon-wrap" hidden><input type="checkbox" id="kk-pickon"><span>マークで採点する</span></label>
      <p class="kk-faint" id="kk-pickhelp" hidden>各行のマークを押すと、○× が自動で付きます。正解は出ません。押し直すと、判定もやり直します。</p>
      <label class="kk-toggle" id="kk-showans-wrap" hidden><input type="checkbox" id="kk-showans"><span>正解を出す</span></label>
      <div class="kk-ansbox" id="kk-ansbox" hidden></div>
      <label class="kk-toggle" id="kk-onlyprev-wrap" hidden><input type="checkbox" id="kk-onlyprev"><span id="kk-onlyprev-txt">前回 × だった所だけ表示する（解き直し）</span></label>
      <div id="kk-ox"></div>
    </section>
  </div>
  <aside class="kk-side">
    <section class="kk-card">
      <div class="kk-eyebrow"><span class="kk-step" data-n="timer"></span><h3>時間</h3><span class="kk-aside" id="kk-limit"></span></div>
      <div class="kk-ring" id="kk-ring">
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle class="kk-ring-track" cx="100" cy="100" r="88" fill="none" stroke-width="10"></circle>
          <circle class="kk-ring-fill" id="kk-ringfill" cx="100" cy="100" r="88" fill="none" stroke-width="10" stroke-linecap="round"
                  stroke-dasharray="552.92" stroke-dashoffset="552.92"></circle>
        </svg>
        <div class="kk-ring-center"><div class="kk-clock" id="kk-clock">00:00</div><div class="kk-clock-sub" id="kk-clocksub"></div></div>
      </div>
      <div class="kk-now" id="kk-now"></div>
      <div class="kk-au" id="kk-au" hidden>
        <label class="kk-au-sw"><input type="checkbox" id="kk-au-on"> 「開始」と同時に、音声も流す</label>
        <p class="kk-faint" id="kk-au-st" role="status"></p>
        <div class="kk-au-mv" id="kk-au-mv" hidden>
          <button type="button" class="kk-btn kk-btn-secondary" data-aumv="-10">10秒戻す</button>
          <button type="button" class="kk-btn kk-btn-secondary" data-aumv="10">10秒進める</button>
          <input type="range" id="kk-au-bar" min="0" max="1750" step="1" value="0" aria-label="音声の位置">
        </div>
        <button type="button" class="kk-btn kk-btn-secondary" id="kk-au-btn" hidden></button>
        <a class="kk-au-link" id="kk-au-link" href="#" target="_blank" rel="noopener" hidden>センターのサイトで音声を開く ↗</a>
        <button type="button" class="kk-btn kk-btn-secondary" id="kk-view2" hidden>問題を見ながら聞く</button>
      </div>
      <div class="kk-timer-actions">
        <button type="button" class="kk-btn kk-btn-primary" id="kk-start">開始</button>
        <button type="button" class="kk-btn kk-btn-secondary" id="kk-reset">リセット</button>
      </div>
      <div class="kk-tmode" id="kk-tmode" hidden></div>
      <div class="kk-qlist" id="kk-qlist"></div>
      <div class="kk-goalmake">
        <span class="kk-faint">目安を作る：</span>
        <button type="button" class="kk-chip" data-goalfrom="haiten">配点から</button>
        <button type="button" class="kk-chip" data-goalfrom="last">前回の自分</button>
        <button type="button" class="kk-chip" data-goalfrom="avg">自分の平均</button>
        <button type="button" class="kk-chip" data-goalfrom="fit">制限に合わせて縮める</button>
        <button type="button" class="kk-chip" id="kk-gfit" hidden>組の目安を、大問の目安の合計に合わせ直す</button>
        <button type="button" class="kk-chip is-save" id="kk-goalsave">この目安を保存</button>
      </div>
      <p class="kk-faint" id="kk-goalnote" style="margin:8px 2px 0"></p>
    </section>
    <section class="kk-card">
      <div class="kk-eyebrow"><h3>いまの点数</h3><span class="kk-aside" id="kk-minirest"></span></div>
      <div class="kk-mini">
        <div class="kk-wide"><div><div class="kk-k">点数</div><div class="kk-v" id="kk-miniscore">—<small> / 100</small></div></div><div class="kk-faint" id="kk-miniavg"></div></div>
        <div><div class="kk-k" id="kk-minidevlabel">全国偏差値</div><div class="kk-v" id="kk-minidev">—</div></div>
        <div><div class="kk-k" id="kk-minitoplabel">全国の上位</div><div class="kk-v" id="kk-minitop">—</div></div>
      </div>
    </section>
  </aside>
</div>

<section class="kk-card" id="kk-report">
  <div class="kk-eyebrow"><span class="kk-step" data-n="report"></span><h3>成績表</h3><span class="kk-aside" id="kk-repnote"></span></div>
  <div class="kk-kpis">
    <div class="kk-kpi is-main"><div class="kk-k">点数</div><div class="kk-v" id="kk-score">—</div><div class="kk-s" id="kk-scoresub"></div></div>
    <div class="kk-kpi"><div class="kk-k" id="kk-devlabel">全国の中での偏差値</div><div class="kk-v" id="kk-dev">—</div><div class="kk-s" id="kk-devsub"></div></div>
    <div class="kk-kpi"><div class="kk-k" id="kk-ranklabel">全国の順位</div><div class="kk-v" id="kk-rank">—</div><div class="kk-s" id="kk-ranksub"></div></div>
    <div class="kk-kpi"><div class="kk-k" id="kk-peerlabel">仲間の中での偏差値</div><div class="kk-v" id="kk-peer">—</div><div class="kk-s" id="kk-peersub"></div></div>
  </div>
  <p class="kk-faint" id="kk-adjnote" hidden></p>
  <div class="kk-prev" id="kk-prev" hidden></div>
  <div class="kk-pdfbanner" id="kk-pdfbanner" hidden></div>

  <div class="kk-sec">
    <h4>大問ごと</h4>
    <div class="kk-examvid" id="kk-examvid" hidden></div>
    <p class="kk-qreview" id="kk-qreview" hidden></p>
    <div class="kk-scroll"><table class="kk-table" id="kk-qtable"></table></div>
    <div class="kk-legend"><span><i></i>取れた点</span><span><i class="is-avg"></i><span id="kk-avglegend">全国平均（選択問題は、その大問を選んだ人の平均）</span></span></div>
  </div>

  <div class="kk-sec" id="kk-targetsec">
    <h4>目標点と目標時間</h4>
    <p class="kk-muted" id="kk-targetnote"></p>
    <div class="kk-targetpick" id="kk-targetpick" hidden><span class="kk-faint">目標にする学力帯：</span><select id="kk-targetband"></select>
      <button type="button" class="kk-chip" id="kk-targetuse">目標時間を自分の目安にする</button></div>
    <div class="kk-scroll"><table class="kk-table" id="kk-targettable"></table></div>
  </div>

  <div class="kk-split">
    <div class="kk-sec" id="kk-stagesec">
      <h4>どんな力で落としたか</h4>
      <p class="kk-muted">「力の種類」は星飛ぶの分け方です（全体概観の動画と同じ）。</p>
      <div class="kk-bars" id="kk-stages"></div>
    </div>
    <div class="kk-sec" id="kk-whysec">
      <h4>落とした理由</h4>
      <p class="kk-muted" id="kk-whynote">今回と、これまでの同じ教科の記録で数えます。</p>
      <div class="kk-bars" id="kk-whys"></div>
    </div>
  </div>

  <div class="kk-sec">
    <h4 id="kk-misstitle">落とした所</h4>
    <p class="kk-muted" id="kk-missnote">全国の正答率（2023年以降の本試験）が 70％以上なのに × だった所が、いちばん取り返しやすい所です。<a href="shindan.html">解いた年度・科目をまとめた「つまずき診断」</a></p>
    <ul class="kk-miss" id="kk-miss"></ul>
    <div class="kk-lucksec" id="kk-lucksec" hidden>
      <h5>まぐれで取れた所</h5>
      <p class="kk-muted">○ にしたうえで「まぐれ」を付けた欄です。点数には入っていますが、次は取れるとは限りません。</p>
      <ul class="kk-miss" id="kk-lucklist"></ul>
    </div>
  </div>

  <div class="kk-sec" id="kk-aisec" hidden>
    <h4>解けなかった問題を、AI と解き直す</h4>
    <p class="kk-muted">1問を選んで、解けるまで AI と話せます。いまの点をもとに、残りの日数の作戦も立てられます。どちらか1つを、1日1回、無料で使えます（デモ版）。</p>
    <div class="kk-aibtn"><a class="kk-btn kk-btn-secondary" href="tokoton.html?de=1">1問を AI に質問する</a><a class="kk-btn kk-btn-secondary" href="tokoton.html?de=2">AI と作戦会議をする</a></div>
    <p class="kk-faint">この画面の点数や問題は、自動では AI に送られません。作戦会議では、下の「この結果を記録する」を押した点数を、自分で選んで入れられます。</p>
  </div>

  <div class="kk-sec" id="kk-seriessec" hidden>
    <h4 id="kk-seriestitle"></h4>
    <p class="kk-muted" id="kk-seriesnote"></p>
    <ul class="kk-series" id="kk-serieslist"></ul>
  </div>

  <div class="kk-savebar">
  <div id="kk-saveopts"></div>
  <div class="kk-actions">
    <button type="button" class="kk-btn kk-btn-primary" id="kk-save">この結果を記録する</button>
    <button type="button" class="kk-btn kk-btn-secondary" id="kk-print">成績表を印刷・PDFで保存</button>
    <button type="button" class="kk-btn kk-btn-secondary" id="kk-png">成績表を画像で保存</button>
  </div>
  <div class="kk-flash" id="kk-flash" hidden></div>
  <div class="kk-muted kk-hostnote" id="kk-hostnote"></div>
  </div>
</section>

<section class="kk-card" id="kk-memocard">
  <div class="kk-eyebrow"><h3>メモ</h3><span class="kk-aside">書くと、すぐに残ります</span></div>
  <div class="kk-memoall" id="kk-memoall"></div>
</section>

<section class="kk-card" id="kk-trendcard">
  <div class="kk-eyebrow"><h3>点数の推移</h3><span class="kk-aside" id="kk-trendnote"></span></div>
  <div class="kk-trendtabs" role="group" aria-label="グラフの物差し">
    <button type="button" class="kk-chip is-on" data-trend="dev">偏差値</button>
    <button type="button" class="kk-chip" data-trend="pct">得点率</button>
  </div>
  <div id="kk-trendchart"></div>
  <div class="kk-scroll"><table class="kk-table" id="kk-trendtable"></table></div>
  <p class="kk-faint" id="kk-trendhelp">白丸は本番換算（全国の数字がない試験）。</p>
</section>

<section class="kk-card" id="kk-histcard">
  <div class="kk-eyebrow"><h3>これまでの記録</h3><span class="kk-aside" id="kk-histnote"></span></div>
  <div class="kk-scroll"><table class="kk-table" id="kk-hist"></table></div>
  <p class="kk-muted" id="kk-histempty">まだ記録はありません。</p>
  <div class="kk-memos" id="kk-memolist" hidden></div>
</section>

<p class="kk-foot">出典：大学入試センター「実施結果の概要」「科目別成績分布」「設問別得点率及び正答率」「正解（配点）」。平均点・標準偏差は、センターの公表値を kyotsu.org がまとめたものも使っています。偏差値＝(点数 − 平均点) ÷ 標準偏差 × 10 ＋ 50。全国の順位は、科目別成績分布（1点ごとの人数）がある 2023〜2026年の本試験だけで数えています。「みんなの正答率」は、このサイトで解いて点数集計に送った人の ○× から出しています。</p>

<div class="kk-dock" id="kk-dock"><div class="kk-clock" id="kk-dockclock">00:00</div><div class="kk-dock-now" id="kk-docknow"></div><div class="kk-dock-st"></div><button type="button" class="kk-btn kk-btn-primary" id="kk-dockbtn">開始</button><button type="button" class="kk-dock-menu" data-hs-menu aria-expanded="false" aria-label="サイトのメニュー"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14M5 12h14M5 16h14"/></svg><span>メニュー</span></button></div>`;

    // ------------------------------------------------ 過去問の切りかえ
    const hist = () => H[E.id] || [];
    // 前回＝開いている回より前で、いちばん新しい記録（開いていなければ最後の記録）。2026-12-21 利用者の要望
    const lastRec = () => {
      const h = S.savedAt ? hist().filter(r => String(r.at) < String(S.savedAt)) : hist();
      return h.length ? h[h.length - 1] : null;
    };
    const roundOf = at => hist().findIndex(r => r.at === at);   // 0 から。-1 は無い
    const roundTxt = i => i <= 0 ? "1回目" : `${i + 1}回目（解き直し${i}）`;
    const evenGoal = () => Math.max(1, Math.round((E.minutes - REVIEW_MIN) / Math.max(1, E.required.length + E.pick)));
    const defaultGoal = n => QMAX[n] ? Math.max(1, Math.round(QMAX[n] * (E.minutes - REVIEW_MIN) / E.full)) : evenGoal();
    // 自分で決めて保存した目安（試験ごと）。なければ同じ科目で保存した目安（大問の数が同じとき）、なければ配点から
    const GOALS_KEY = () => E.id + ".mygoals", SUBJ_GOALS_KEY = () => "subj." + (E.sid || E.id) + ".mygoals";
    function savedGoals() {
      for (const k of [GOALS_KEY(), SUBJ_GOALS_KEY()]) {
        try {
          const g = JSON.parse(store.get(k) || "null");
          if (g && E.qs.every(x => g[x[0]] > 0)) return {goals: g, from: k === GOALS_KEY() ? "exam" : "subject"};
        } catch (e) {}
      }
      return null;
    }
    // 大問のまとめ方は、科目ごとにこの端末に残す（次に同じ科目を開いたら使う）
    const GROUPS_KEY = () => "subj." + (E.sid || E.id) + ".groups";
    const fresh = () => {
      // 旧課程の数学ⅡBは、数列とベクトルを選ぶ人が多いので、うしろの2問から始める（2026-12-29 利用者「ベクトルの入力できるスペースがありません」）
      const sel = E.part === "IIB" ? E.optional.slice(-E.pick) : E.optional.slice(0, E.pick), ks = [...E.required, ...sel.slice().sort((a, b) => a - b)];
      return {pv: 1, sel, marks: {}, why: {}, luck: {}, pick: {}, memo: {}, part: {}, auto: {}, wbScore: {}, wbMax: {}, acc: {}, cur: null, since: null, started: false, savedAt: null,
              groups: fitGroups(readJSON(GROUPS_KEY(), null), ks), gGoals: {}, pgoals: readJSON(E.id + ".mygoals.p", {}) || {}, sacc: {}, sec: null, fuku: null,
              goals: Object.assign(Object.fromEntries(E.qs.map(x => [x[0], defaultGoal(x[0])])), (savedGoals() || {}).goals || {})};
    };
    const save = () => store.set(E.id + ".session", JSON.stringify(S));
    const chosen = () => [...E.required, ...S.sel.slice().sort((a, b) => a - b)];

    function examById(id) {
      const m = WB_ID.exec(id || "");
      if (m && WB_ON) { const w = workbookExam(WBD, m[1], m[2], +m[3]); if (w) return w; }
      return EXAMS.find(e => e.id === id) || null;
    }
    let WB_FRESH = false;   // 次に読むとき、集計サーバーから最新を読み直すか（記録・送信のあと）。はじめは stats.json（hoshitobu-link.js。この端末がそのあとに送っていれば最新を読む）
    function loadWB(tries) {   // 予想問題集・追試などは、点数集計（Apps Script）の数字で比べる。過去問の「みんなの正答率」、目標点・目標時間も
      if (!window.HoshitobuLink || !E.survey) { WBS = {error: true}; return; }
      if (WBS && !WBS.error && tries === undefined) return;
      WBS = {loading: true};
      const asked = E.id, fresh = WB_FRESH || tries !== undefined;
      WB_FRESH = false;
      window.HoshitobuLink.stats(fresh).then(st => { WBS = {stats: st}; }, () => {
        // 一時的に読めないことがあるので、少し間をおいて2回まで読み直す
        const n = (tries || 0) + 1;
        if (n <= 2) { setTimeout(() => { if (asked === E.id) loadWB(n); }, 2500 * n); return; }
        WBS = {error: true};
      }).then(() => { if (asked === E.id && WBS && !WBS.loading) { if (!SEC) drawOX(); drawMini(); drawReport(); } });   // 描くときのエラーを、読み込みの失敗と取り違えない
    }
    // 点数集計のこの欄（科目×問題集×回）
    const siteCell = () => WBS && WBS.stats && E.survey ? (WBS.stats.practice || []).find(c => c.subject === E.survey.subject && c.book === E.survey.book &&
      (c.round === null ? !E.survey.round : c.round === E.survey.round)) || null : null;
    // 設問の正答率：全国（センターの公表）、なければこのサイトの人の ○×
    function rateOf(i) {
      const it = E.items[i];
      if (it[3] !== null && it[3] !== undefined) return {v: it[3], src: "全国"};
      const c = siteCell(), x = c && c.items ? c.items[i] : null;
      return x && x.rate !== null && x.rate !== undefined ? {v: x.rate, src: "みんな", n: x.n} : null;
    }
    const usesSite = () => WB || SEC || !NATR || E.items.some(it => it[3] === null);
    // 2026-12-31：分数のある欄で、記号の並びが「コ・ケ」のように入れかわっていたのを直した。それより前に保存したマークは前の並びなので、読みかえる
    const PKNARABI = {"2022-IA":{10:[0,1,3,2,4]},"2022-tsuishi-math2bc":{34:[0,2,1]},"2023-IIB":{7:[0,2,1,3],21:[0,2,1],50:[0,2,1,3]},"2024-IIB":{18:[0,2,1],41:[1,0,3,2]}};
    function pkNarabi(id, o, pick) {
      const m = PKNARABI[id];
      if (m && o.pv !== 1) Object.keys(m).forEach(i => { const p = pick[i]; if (Array.isArray(p)) pick[i] = m[i].map(j => p[j] || ""); });
      return pick;
    }
    function loadExam(id) {
      E = examById(id) || EXAMS[0];
      WB = E.kind === "workbook";
      SEC = E.mode === "sections";
      NATR = !WB && !!E.dist && NAT();
      QMAX = Object.fromEntries(E.qs.map(x => [x[0], x[2]]));
      S = fresh();
      try { const raw = store.get(E.id + ".session"); if (raw) { const o = JSON.parse(raw); if (o.pick) pkNarabi(E.id, o, o.pick); S = Object.assign(fresh(), o, {pv: 1}); } } catch (e) {}
      S.sel = S.sel.filter(n => E.optional.includes(n));
      if (SEC) Object.entries(S.wbMax || {}).forEach(([n, mx]) => { if (n in QMAX && mx > 0) QMAX[n] = mx; });   // 配点を直していたら、それを使う
      S.luck = S.luck || {}; S.gGoals = S.gGoals || {};
      S.pick = S.pick || {}; S.memo = S.memo || {}; S.part = S.part || {}; S.auto = S.auto || {};
      if (S.groups) S.groups = fitGroups(S.groups, chosen());
      FIXNOTE = null; ANS = null; ANSPDF = null;
      if (!(E.id in H) && host.historyFor) H[E.id] = normList(host.historyFor(E.id));
      store.set("lastExam", E.id);
      store.set({past: "lastPast", wb: "lastWB", pack: "lastPack"}[tabOf()], E.id);
      syncPick();
      // 問題・正解の PDF：2024〜はセンターの PDF へ直接、消えた年度の数学・理科はこのサイトに置いたもの（kakomon-pdf.js）
      const PDF = WB ? null : (window.KAKOMON_PDF || {})[E.id] || null;
      const NOQ = !WB && window.KAKOMON_NO_MONDAI && window.KAKOMON_NO_MONDAI.ids.indexOf(E.id) >= 0 ? window.KAKOMON_NO_MONDAI.text : "";   // 自主的に置かない問題（2021〜2023 の国語）
      const pdfUrl = u => !u ? "" : /^https?:/.test(u) ? u : "kakomon/" + u;
      const MS = PDF && PDF.mself;   // 2024〜 のうち、第三者の出典が無い回は、問題だけこのサイトの中にも置いてある（2026-12-29）
      [["#kk-pdf-q", MS || PDF && PDF.mondai], ["#kk-pdf-a", PDF && PDF.seikai]].forEach(([sel, u]) => {
        const a = q(sel); a.hidden = !u; if (u) a.href = pdfUrl(u);
      });
      const ARC = !!(PDF && PDF.host === "archive");   // センターのサイトから消えた国語・英語は、Internet Archive に残る当時のファイル
      const DNC = !!(PDF && PDF.host === "dnc");       // 2024〜 の英語リスニングの音声は、センターのサイトの mp3 へ直接
      const SELF = !!(PDF && PDF.host === "self");     // センターのサイトから消えた年度（2021〜2023）は、このサイトに置いた当時のファイル（2026-12-19 から国語・英語も）
      [["#kk-pdf-au", PDF && PDF.audio, ARC || DNC || SELF], ["#kk-pdf-sc", PDF && PDF.script, ARC || SELF]].forEach(([sel, u, ok]) => {
        const a = q(sel); a.hidden = !(ok && u); if (ok && u) a.href = pdfUrl(u);
      });
      const AUX = !!(PDF && /^https?:/.test(PDF.audio || ""));   // 音声がよそのサイトにあるか。2024〜 の音声も、途切れないように 2026-12-25 からこのサイトに置いた
      auSetup(PDF && PDF.audio && (DNC || SELF) ? pdfUrl(PDF.audio) : "", DNC && AUX);
      // このサイトの音声は、戻るボタンのある oto.html で開く（mp3 をじかに開くと、ホーム画面のアプリでは戻れなくなる）
      if (PDF && PDF.audio) { const a = q("#kk-pdf-au"); if (AUX) { a.target = "_blank"; a.rel = "noopener"; } else { a.removeAttribute("target"); a.href = "oto.html?id=" + encodeURIComponent(E.id); } }
      q("#kk-pdf-au").textContent = DNC && AUX ? "音声（センター）↗" : DNC || SELF ? "音声だけを聞く" : "音声（Internet Archive）";
      q("#kk-pdf-sc").textContent = SELF ? "スクリプト（PDF）" : "スクリプト（Internet Archive）";
      q("#kk-pdf-q").textContent = PDF && PDF.host === "dnc" && !MS ? "問題（PDF・センター）↗" : ARC ? "問題PDF（Internet Archive）" : "問題（PDF）";
      q("#kk-pdf-a").textContent = PDF && PDF.host === "dnc" ? "正解（PDF・センター）↗" : ARC ? "正解PDF（Internet Archive）" : "正解（PDF）";
      q("#kk-dnc").hidden = WB || !!NOQ || !!(PDF && PDF.mondai);   // 予想問題集は手元の問題集で解く。PDF があればそちらを出す
      // 正解 PDF（自己採点の欄で見る用）。同じサイトの PDF とセンターの PDF は、frame に埋めこめることを確かめてある（X-Frame-Options・frame-ancestors なし）。Internet Archive などは、リンクだけ
      ANSPDF = PDF && PDF.seikai ? {url: pdfUrl(PDF.seikai), embed: PDF.host === "dnc" || PDF.host === "self"} : null;
      VPDF = PDF && PDF.mondai && (PDF.host === "self" || PDF.host === "dnc") && E.sid !== "kokugo" && !/kokugo/.test(E.id) ? MS ? {url: pdfUrl(MS), host: "self"} : {url: pdfUrl(PDF.mondai), host: PDF.host} : null;
      viewButtons();
      drawPaperMemo(q("#kk-memoall"));
      if (!WB) startAnswers(E.id);
      const opt = E.optional.length;
      const unknownMax = SEC && E.qs.some(x => !x[2]);
      q("#kk-meta").innerHTML = [
        `<span class="kk-pill">試験時間 <b>${E.minutes}分</b></span>`, `<span class="kk-pill"><b>${E.full}</b>点満点</span>`,
        opt ? `<span class="kk-pill">${E.required.length ? `第${E.required.join("・")}問 必答／` : ""}第${E.optional[0]}〜${E.optional[E.optional.length - 1]}問から <b>${E.pick}問</b></span>`
            : `<span class="kk-pill">全問 <b>必答</b></span>`,
        NATR ? `<span class="kk-pill">受験者 <b>${comma(E.n)}</b>人・平均 <b>${E.mean}</b>点</span>`
          : NAT() ? `<span class="kk-pill">全国平均 <b>${E.mean}</b>点${E.n ? `・受験者 ${comma(E.n)}人` : ""}</span>`
          : E.own ? `<span class="kk-pill">自分の記録だけ（ほかの人とは比べません）</span>`
          : `<span class="kk-pill">点数集計（このサイトの利用者）の数字で比べます</span>`,
      ].join("");
      q("#kk-srcnote").textContent = WB
        ? "問題集の問題・解答は載せていません。手元の問題集で解いてください。"
        : NOQ ? NOQ
        : PDF && PDF.host === "self"
        ? `出典：大学入試センター「令和${E.year - 2018}年度 大学入学共通テスト ${E.year === 2021 ? (E.kind === "本試験" ? "本試験（第1日程）" : "追試験（第2日程）") : E.kind} ${E.label.replace(/（旧課程）$/, "")}」問題・正解。センターのサイトから消えた年度の問題を、センターの許諾を得て掲載しています。`
        : MS
        ? `出典：大学入試センター「令和${E.year - 2018}年度 大学入学共通テスト ${E.kind} ${E.label.replace(/（旧課程）$/, "")}」問題${PDF.audio ? "・音声問題" : ""}。正解のボタンは、大学入試センターのサイトの PDF を開きます。`
        : ARC
        ? "Internet Archive に保存された、大学入試センターの当時のファイルが開きます" + (PDF.audio || PDF.script ? "（問題・正解・リスニングの音声とスクリプト）。" : "（問題・正解）。")
        : PDF && PDF.mondai
        ? (DNC && PDF.audio ? `問題と正解のボタンは、大学入試センターのサイトの PDF を開きます。音声の出典：大学入試センター「令和${E.year - 2018}年度 大学入学共通テスト ${E.kind} 英語（リスニング）」音声問題。` : "問題と正解のボタンは、大学入試センターのサイトの PDF を開きます。")
        : "問題と正解は、大学入試センターの「過去問題」のページから開いてください。";
      if (WB) q("#kk-srcnote").insertAdjacentHTML("beforeend", ' 持っていない人は、<a href="books.html">予想問題集の選び方</a>へ。');
      q("#kk-oxnote").textContent = SEC
        ? (WB ? (unknownMax ? "大問ごとの点数と配点を入れてください（この科目は、配点が問題集ごとに違います）。"
                            : "大問ごとの点数を入れてください。配点は本番の配点です（違うときは直してください）。")
              : `大問ごとの点数を入れてください。配点は${E.maxFrom ? `${E.maxFrom}の配点を仮に入れています（違うときは正解表の配点に直してください）` : "わかっている分を入れています"}。`)
        : "採点の単位ごとに ○ か × を押してください。「ア–ウ」のようにまとめた欄は、全部合っていれば ○ です。配点と正答率は、○× をつけた欄にだけ出ます。" +
          (E.items.some(it => it[3] === null) ? "この年度の正答率は、点数集計に送った人の ○× から出しています（みんなの正答率）。" : "");
      q("#kk-devlabel").textContent = NAT() ? "全国の中での偏差値" : "本番換算の偏差値";
      const zi = ichi(0); q("#kk-ranklabel").textContent = NATR ? "全国の順位" : zi ? (zi.pred ? "全国の順位（予想）" : "全国の順位") : "このサイトの中での順位";
      q("#kk-minidevlabel").textContent = NAT() ? "全国偏差値" : "本番換算";
      q("#kk-minitoplabel").textContent = NATR ? "全国の上位" : zi ? (zi.pred ? "全国の上位（予想）" : "全国の上位") : "サイト内の順位";
      q("#kk-avglegend").textContent = SEC ? "このサイトの人の得点率（点数集計で大問ごとを入れた人）" : "全国平均（選択問題は、その大問を選んだ人の平均）";
      q("#kk-whysec").hidden = SEC;
      q("#kk-aistep2").innerHTML = (SEC
        ? "手持ちのAIに、コピーした文章と、<b>解答用紙</b>・<b>問題集の解答と配点</b>を送る"
        : "手持ちのAIに、コピーした文章と、<b>マークシート</b>・<b>正解表</b>（大学入試センターの「過去問題」のページの正解の PDF など）を送る") +
        "<br><span class=\"kk-faint\">・マークシートは、撮った写真をそのまま渡すより、<b>写真を PDF にして</b>渡すほうが読み取りやすいです（スマホのスキャンの機能や、写真を PDF に変える機能で作れます）。正解表も PDF のまま渡してください。<br>" +
        "・試した範囲では、マークシートを読み取れたのは Claude だけでした（ChatGPT・Gemini では読み取れませんでした）。</span>";
      q("#kk-aicode").value = ""; q("#kk-aimsg").textContent = ""; q("#kk-aicopied").textContent = "";
      WBS = null;
      if (E.survey) loadWB();
      q("#kk-selcard").hidden = !opt;
      q("#kk-selnote").textContent = opt ? `第${E.optional.join("・")}問から${E.pick}問` : "";
      const base = opt ? 1 : 0;
      q('[data-n="ox"]').textContent = base + 1;
      q('[data-n="timer"]').textContent = base + 1;
      q('[data-n="report"]').textContent = base + 2;
      q("#kk-limit").textContent = `制限 ${E.minutes}分`;
      drawGoalNote();
      q("#kk-stagesec").hidden = !E.items.some(it => it[4]);
      {
        const T = window.KAKOMON_THANKS;
        q("#kk-thanks").hidden = !T;
        if (T) {
          // 人数・今日と今週の回数は点数集計から（回答者コードの数、送り直しは1回）。取れないとき・3人未満のときは、手で書いた人数を出す
          const url = new URL("kakomon.html", (window.HoshitobuLink || {}).siteUrl || location.href).href;
          const msg = "共通テストの過去問を、時間を計って解いて、自己採点・偏差値まで出せるサイトがあったよ。ログイン不要で、2021〜2026年の過去問が解ける。一緒にやろう！\n" + url;
          const draw = (n, act) => {
            let line = "", tier = "";
            if (act && Number.isInteger(act.today) && Number.isInteger(act.week) && act.week > 0) {
              line = `今週は <b>${act.week}回</b>、今日は <b>${act.today}回</b>、過去問が解かれました。`;
              const y = act.today;
              tier = y >= 11 ? `今日だけで${y}回も！本当にありがとうございます！！`
                : y >= 6 ? "今日はたくさん解いてもらっています！ありがとうございます！"
                : y >= 1 ? "今日も解いてくれている人がいます。コツコツ、ありがとうございます！" : "";
            }
            q("#kk-thanks").innerHTML = (n ? `このサイトで点数を送ってくれた人は、全部の科目を合わせて <b>${Number(n).toLocaleString("ja-JP")}人</b> になりました。ありがとうございます！！<br>` : "") +
              (line ? line + (tier ? tier : "") + "<br>" : "") + `解説動画も、順次投稿していきます。` +
              `<div class="kk-share"><span class="kk-faint">友達にも教えてあげてください：</span>` +
              `<a class="kk-btn kk-btn-secondary" href="https://line.me/R/share?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">LINEで送る</a>` +
              `<button type="button" class="kk-btn kk-btn-secondary" id="kk-sharecopy">文面をコピー</button></div>`;
            const cp = q("#kk-sharecopy");
            cp.onclick = () => (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(
              () => { cp.textContent = "コピーしました"; }, () => { window.prompt("この文面をコピーしてください", msg); });
          };
          draw(null, null);   // 人数は集計を読めてから出す（前は、読みこむまで仮の30人を出していた）
          const L = window.HoshitobuLink;
          if (L && L.stats) L.stats().then(st => draw(Number.isInteger(st.respondents) ? st.respondents : null, st.activity)).catch(() => {});
        }
      }
      {
        // 全問解説の動画（1本に全大問が入っている年度）は、サムネイルからも開ける
        const urls = Object.values(E.videos || {}), ids = urls.map(u => (/[?&]v=([\w-]+)/.exec(u) || [])[1]);
        const one = ids.length > 1 && ids[0] && ids.every(x => x === ids[0]) ? ids[0] : null;
        q("#kk-examvid").hidden = !one;
        // 数学は6年分を1本にした動画なので、その年度の最初の大問から開く（理科は 0:00 から）
        const t0 = Math.min(...Object.values(E.chapters || {}).map(c => c[0][0]), Infinity);
        if (one) q("#kk-examvid").innerHTML = `<a class="kk-vcard" href="https://www.youtube.com/watch?v=${esc(one)}${isFinite(t0) && t0 > 0 ? `&t=${t0}s` : ""}" target="_blank" rel="noopener">` +
          `<span class="kk-vthumb"><img src="https://i.ytimg.com/vi/${esc(one)}/mqdefault.jpg" alt="" loading="lazy"></span>` +
          `<span class="kk-vt"><small>解説動画</small>${(E.qs || []).length && ids.length >= E.qs.length ? "全問解説" : "解説"}（大問ごとにチャプターつき）</span></a>`;
      }
      {
        // 数学IAには、図形シリーズの動画を並べる。公開時刻（日本時間）前は「Coming soon」
        const S = E.part === "IA" && (window.KAKOMON_SERIES || {}).ia;
        q("#kk-seriessec").hidden = !S;
        if (S) {
          const now = Date.now();
          const md = d => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
          q("#kk-seriestitle").textContent = S.title;
          q("#kk-seriesnote").textContent = S.note || "";
          q("#kk-serieslist").innerHTML = S.items.map(v => {
            const t = new Date(v.at), live = now >= t.getTime();
            return live
              ? `<li><a class="kk-vcard" href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener">` +
                `<span class="kk-vthumb"><img src="https://i.ytimg.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy"></span>` +
                `<span class="kk-vt"><small>回${v.n}</small>${esc(v.title)}</span></a></li>`
              : `<li><div class="kk-vcard is-soon"><span class="kk-vthumb"><span class="kk-soon">Coming soon<small>${md(t)} 公開</small></span></span>` +
                `<span class="kk-vt"><small>回${v.n}</small>${esc(v.title)}</span></div></li>`;
          }).join("");
        }
      }
      q("#kk-hostnote").innerHTML = host.hostNote ? host.hostNote(E) : "";
      q("#kk-peerlabel").textContent = NATR ? (host.peerLabel || "仲間の中での偏差値") : "このサイトの中での偏差値（目安）";
      q("#kk-onlyprev").checked = false;
      q("#kk-flash").hidden = true;
      PEERS = null;
      drawAll();
      if (NATR) loadPeers();
    }
    function loadPeers() {
      const asked = E.id;   // 読み込み中に別の過去問へ切りかえても、取り違えない
      if (host.peers) host.peers(E).then(p => { if (asked !== E.id) return; PEERS = Object.assign({}, p, {examId: asked}); drawPeer(); })
        .catch(() => { if (asked === E.id) { PEERS = {error: true, examId: asked}; drawPeer(); } });
    }

    // ---- 選ぶところ：過去問は 年度 → 試験 → 科目、予想問題集は 問題集 → 科目 → 回
    const KINDS = ["本試験", "追試験"];
    const SUBJ_ORDER = [...new Set([...EXAMS.map(e => e.sid), ...WBD.subjects.map(s => s.sid)])];
    const years = [...new Set(EXAMS.map(e => e.year))].sort((a, b) => b - a);
    const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? " selected" : ""}>${esc(t)}</option>`).join("");
    const pastOf = (y, k) => EXAMS.filter(e => e.year === y && e.kind === k).sort((a, b) => SUBJ_ORDER.indexOf(a.sid) - SUBJ_ORDER.indexOf(b.sid));
    // 棚は3つ：過去問（試験 → 年度）・予想問題集（会社 → 回）・パック（パック → 種類 → 回）（2026-12-27 本人の案）
    const PACK_SETS = [
      ["青パック（駿台）", {psundai: "市販", psundaisch: "学校専売"}], ["緑パック（Z会）", {pzkai: "市販", pzkaisch: "学校専売"}], ["桃パック（河合）", {pkawai: "市販"}],
      ["K-パック（河合 学校専売）", {pkawaisch: "学校専売"}], ["プレパック（Benesse 学校専売）", {plearns: "学校専売"}]];
    const packSet = id => PACK_SETS.find(p => id in p[1]);
    const MAKERS = {sundai: "駿台（青本）", psundaiv: "駿台（パックV 学校専売）", kawai: "河合（黒本）", zkai: "Z会（緑本）", plearnsc: "Benesse（直前演習 学校専売）", yozemi: "代ゼミ（白本）", toshin: "東進（実戦問題集）"};
    const mkOrder = Object.keys(MAKERS), makerBooks = () => {
      const rank = b => mkOrder.includes(b.id) ? mkOrder.indexOf(b.id) : 99;
      return WBD.books.filter(b => !packSet(b.id)).map((b, i) => [b, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
    };
    const packHas = p => Object.keys(p[1]).filter(id => WBD.books.some(b => b.id === id));   // 点数集計が知っているものだけ
    const tabOf = () => !WB ? "past" : packSet(E.book) ? "pack" : "wb";
    function syncPick() {
      const tab = tabOf(), packs = PACK_SETS.filter(p => packHas(p).length);
      root.querySelectorAll("#kk-tabs [data-tab]").forEach(b => { const on = b.dataset.tab === tab; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", on); });
      q('#kk-tabs [data-tab="pack"]').hidden = !packs.length;
      q("#kk-tabs").hidden = !WB_ON;
      q("#kk-pickpast").hidden = WB;
      q("#kk-pickwb").hidden = !WB;
      q("#kk-ownadd").hidden = true;
      q("#kk-ownnote").hidden = !(WB && E.own);
      if (WB) {
        const PS = packSet(E.book), kinds = PS ? packHas(PS) : [];
        q("#kk-booklbl").textContent = PS ? "パック" : "会社・問題集";
        q("#kk-book").innerHTML = PS ? opts(packs.map(p => [packHas(p)[0], p[0]]), kinds[0])
          : opts(makerBooks().map(b => [b.id, MAKERS[b.id] || b.name]), E.book) + `<option value="__add">＋ ほかの問題集を足す…</option>`;
        q("#kk-ptype").innerHTML = opts(kinds.map(id => [id, PS[1][id]]), E.book);
        q("#kk-ptype").closest("label").hidden = kinds.length < 2;
        const WBK = WBD.books.find(b => b.id === E.book) || {};
        q("#kk-wbsubj").innerHTML = opts(WBD.subjects.filter(s => !(WBK.ex || []).includes(s.sid)).map(s => [wbCode(s), s.subject]), wbCode(E));
        q("#kk-round").innerHTML = opts(Array.from({length: wbRounds(WBD, WBK, E.sid)}, (_, i) => [i + 1, `第${i + 1}回`]), E.round);
        q("#kk-round").closest("label").hidden = !!WBK.one;
      } else {
        q("#kk-kind").innerHTML = opts(KINDS.filter(k => EXAMS.some(e => e.kind === k)).map(k => [k, k]), E.kind);
        q("#kk-year").innerHTML = opts(years.filter(y => pastOf(y, E.kind).length).map(y => [y, `${y}年${y === 2021 ? (E.kind === "本試験" ? "（第1日程）" : "（第2日程）") : ""}`]), E.year);
        q("#kk-subj").innerHTML = opts(pastOf(E.year, E.kind).map(e => [e.id, subjName(e) + (e.mode === "sections" ? "（大問ごとに入力）" : "")]), E.id);
      }
    }
    function go(id) {
      if (host.kind === "public") history.replaceState(null, "", "?exam=" + id);
      loadExam(id);
    }
    // 年度や試験を変えても、同じ科目があればその科目のまま
    function pickPast(y, k) {
      const list = pastOf(y, k).length ? pastOf(y, k) : pastOf(y, KINDS.find(x => pastOf(y, x).length));
      const same = list.find(e => e.sid === E.sid) || list.find(e => e.subject === E.subject) || list[0];
      if (same) go(same.id);
    }
    q("#kk-year").addEventListener("change", () => pickPast(+q("#kk-year").value, E.kind));
    q("#kk-kind").addEventListener("change", () => {   // いまの年度にその試験が無ければ、ある年度のうちいちばん新しい年度にする
      const k = q("#kk-kind").value;
      pickPast(pastOf(E.year, k).length ? E.year : years.find(y => pastOf(y, k).length), k);
    });
    q("#kk-subj").addEventListener("change", () => go(q("#kk-subj").value));
    const wbPick = ev => {
      if (q("#kk-book").value === "__add") {   // 学校専売などを足す：名前を聞く（選んだ表示は元の問題集に戻しておく）
        q("#kk-book").value = E.book; q("#kk-ownadd").hidden = false; q("#kk-ownname").value = ""; q("#kk-ownname").focus(); return;
      }
      // パックは「種類」（市販・学校専売）がどの冊子かを決める。パックを替えたら、同じ種類があればそれ、なければそのパックのはじめの種類
      let bid = q("#kk-book").value;
      const ps = packSet(bid);
      if (ps) {
        const has = packHas(ps), was = (packSet(E.book) || [0, {}])[1][E.book];
        bid = ev && ev.target.id === "kk-book" ? has.find(id => ps[1][id] === was) || has[0] : has.includes(q("#kk-ptype").value) ? q("#kk-ptype").value : has[0];
      }
      const b = WBD.books.find(x => x.id === bid);
      // その問題集に無い科目（地学など）を開いていたら、はじめの科目にする
      const c = q("#kk-wbsubj").value, sb = WBD.subjects.find(x => wbCode(x) === c), c2 = b && sb && (b.ex || []).includes(sb.sid) ? wbCode(WBD.subjects[0]) : c;
      const r = Math.min(+q("#kk-round").value || 1, wbRounds(WBD, b, (WBD.subjects.find(x => wbCode(x) === c2) || {}).sid));
      go(`wb-${bid}-${c2}-${r}`);
    };
    ["#kk-book", "#kk-ptype", "#kk-wbsubj", "#kk-round"].forEach(s => q(s).addEventListener("change", wbPick));
    function addOwnBook() {
      const name = q("#kk-ownname").value.replace(/\s+/g, " ").trim().slice(0, 30);
      if (!name) { q("#kk-ownname").focus(); return; }
      const list = ownAll();
      let b = list.find(x => x.name === name) || BASE_BOOKS.find(x => x.name === name);
      if (b && b.hidden) { delete b.hidden; store.set("ownBooks", JSON.stringify(list)); syncBooks(); }
      if (!b) {
        // id は u＋小文字。今の時刻から作り、重なったら文字を足す
        let id = "u" + Date.now().toString(36).replace(/[0-9]/g, d => "abcdefghij"[d]);
        while (WBD.books.some(x => x.id === id)) id += "a";
        b = {id, name}; list.push(b);
        store.set("ownBooks", JSON.stringify(list)); syncBooks();
      }
      go(`wb-${b.id}-${q("#kk-wbsubj").value || wbCode(E)}-1`);
    }
    q("#kk-ownok").addEventListener("click", addOwnBook);
    q("#kk-ownname").addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); addOwnBook(); } });
    q("#kk-ownno").addEventListener("click", () => { q("#kk-ownadd").hidden = true; });
    q("#kk-owndel").addEventListener("click", () => {
      if (!E.own || !window.confirm(`「${E.bookName}」を一覧から外しますか？（これまでの記録は、この端末に残ります。同じ名前でもう一度足すと、また見られます）`)) return;
      store.set("ownBooks", JSON.stringify(ownAll().map(x => x.id === E.book ? Object.assign(x, {hidden: true}) : x))); syncBooks();
      go(`wb-${(BASE_BOOKS.find(x => x.id === "sundai") || BASE_BOOKS[0]).id}-${wbCode(E)}-1`);
    });
    q("#kk-tabs").addEventListener("click", e => {
      const b = e.target.closest("[data-tab]"); if (!b || b.dataset.tab === tabOf()) return;
      if (b.dataset.tab === "wb") {
        const last = store.get("lastWB");
        // 前に開いた予想問題集、なければ いま開いている科目の駿台の第1回
        const code = E.part || E.sid;
        go(last && examById(last) ? last : examById(`wb-sundai-${code}-1`) ? `wb-sundai-${code}-1` : `wb-${WBD.books[0].id}-${wbCode(WBD.subjects[0])}-1`);
      } else if (b.dataset.tab === "pack") {
        // 前に開いたパック、なければ いま開いている科目のはじめのパック
        const last = store.get("lastPack"), ids = PACK_SETS.flatMap(packHas), code = E.part || E.sid;
        go(last && examById(last) ? last : (ids.map(id => `wb-${id}-${code}-1`).find(examById) || `wb-${ids[0]}-${wbCode(WBD.subjects[0])}-1`));
      } else {
        const last = store.get("lastPast");
        go(last && examById(last) ? last : (EXAMS.find(e => e.sid === E.sid && e.kind === "本試験") || EXAMS[0]).id);
      }
    });

    // ------------------------------------------------ 時間
    const spent = k => (S.acc[k] || 0) + (S.cur === k && S.since ? Date.now() - S.since : 0);
    const totalMs = () => Object.values(S.acc).reduce((a, v) => a + v, 0) + (S.cur && S.since ? Date.now() - S.since : 0);
    // 〔1〕〔2〕や A・B で分かれている大問は、分けた時間も持つ（S.sacc["1-0"]。大問の時間 S.acc[1] はそのまま合計。表 PARTS は解く画面が渡す。2026-12-28）
    let PARTS = {};
    const partsOf = k => !S.groups && PARTS[k] || null;
    function secNow() { const p = S.cur && partsOf(S.cur); if (!p) return null; if (!S.sec || S.sec.split("-")[0] !== String(S.cur)) S.sec = S.cur + "-0"; return S.sec; }
    const secSpent = s => ((S.sacc || {})[s] || 0) + (S.since && secNow() === s ? Date.now() - S.since : 0);
    function commit() { if (S.cur && S.since) { const d = Date.now() - S.since, s = secNow(); S.acc[S.cur] = (S.acc[S.cur] || 0) + d; if (s) { S.sacc = S.sacc || {}; S.sacc[s] = (S.sacc[s] || 0) + d; } S.since = Date.now(); } }
    // 分けた大問の目安：自分で入れていなければ、大問の目安を配点で分ける（足すと大問の目安になる）
    function partGoals(k) {
      const p = partsOf(k)[1], own = (S.pgoals || {})[k]; if (own && own.length === p.length && own.reduce((a, v) => a + v, 0) === S.goals[k]) return own;
      const t = p.reduce((a, x) => a + x[3], 0) || 1, g = S.goals[k] || 0, r = p.map(x => Math.max(1, Math.floor(g * x[3] / t)));
      for (let i = 0, n = g - r.reduce((a, v) => a + v, 0); i < n; i++) { let b = 0; p.forEach((x, j) => { if (g * x[3] / t - r[j] > g * p[b][3] / t - r[b]) b = j; }); r[b]++; }
      return r;
    }
    const partName = (k, i) => partsOf(k)[0] === "n" ? `〔${i + 1}〕` : " " + "ABCDE"[i];
    function switchTo(k) { commit(); S.cur = k; S.since = Date.now(); S.started = true; save(); drawTimer(); }
    // 時間を計る単位：大問ごと、または大問をまとめた組（S.groups があるとき）
    const timeKeys = () => S.groups ? S.groups.map(gKey) : chosen();
    const gOfKey = k => S.groups ? S.groups.find(g => gKey(g) === k) || null : null;
    // 組の目安（分）：自分で入れていなければ、組の大問の目安の合計
    const gGoalOf = g => g.length === 1 ? S.goals[g[0]] : S.gGoals[gKey(g)] > 0 ? S.gGoals[gKey(g)] : g.reduce((a, n) => a + (S.goals[n] || 0), 0);
    const goalOfKey = k => /^g/.test(String(k)) ? gGoalOf(gQs(k)) : S.goals[k];
    const maxOfKey = k => /^g/.test(String(k)) ? gQs(k).reduce((a, n) => a + (QMAX[n] || 0), 0) : QMAX[k];
    function toggleRun() {
      if (S.since) { commit(); S.since = null; }
      else {
        if (!S.started && store.get("showAns") === "1") { store.set("showAns", ""); drawAnsBox(); drawOX(); }   // 解き始めたら、正解は伏せる（解く前に見えないように）
        if (!S.cur) S.cur = timeKeys()[0]; S.since = Date.now(); S.started = true;
      }
      save(); drawTimer();
    }
    // 組を作り直す（区切りを変えたとき・選んだ大問が変わったとき）。いままでの時間は、残る組に移す
    function regroup(gs) {
      commit();
      const nk = new Set(gs.map(gKey)), ks = gs.flat();
      (S.groups || []).forEach(g => {
        const k = gKey(g); if (nk.has(k)) return;
        const to = g.length > 1 ? gs.find(x => x.some(n => g.includes(n))) || gs[0] : null;
        if (g.length > 1 && to) { const tk = gKey(to); S.acc[tk] = (S.acc[tk] || 0) + (S.acc[k] || 0); if (S.cur === k) S.cur = tk; }
        if (g.length > 1) delete S.acc[k];
        delete S.gGoals[k];
        if (g.length === 1 && S.cur === k && !ks.includes(k)) S.cur = null;
      });
      S.groups = gs;
      Object.keys(S.gGoals).forEach(k => { if (!nk.has(k)) delete S.gGoals[k]; });
      store.set(GROUPS_KEY(), JSON.stringify(gs));
    }
    function setTimeMode(on) {
      if (on === !!S.groups) return;
      commit();
      if (on) {
        const ks = chosen();
        regroupFresh(fitGroups(readJSON(GROUPS_KEY(), null), ks) || halves(ks));
        const g = S.cur !== null && S.cur !== "rev" ? S.groups.find(x => x.includes(+S.cur)) : null;
        if (g) S.cur = gKey(g);
      } else {
        const moved = (S.groups || []).filter(g => g.length > 1 && (S.acc[gKey(g)] || 0) > 0);
        if (moved.length && !confirm("まとめて計った時間は、各組のはじめの大問に入れます。大問ごとの計り方に戻しますか？")) return;
        moved.forEach(g => { S.acc[g[0]] = (S.acc[g[0]] || 0) + S.acc[gKey(g)]; delete S.acc[gKey(g)]; });
        if (typeof S.cur === "string" && /^g/.test(S.cur)) S.cur = gQs(S.cur)[0];
        S.groups = null; S.gGoals = {}; GEDIT = false;
        store.set(GROUPS_KEY(), "");
      }
      save(); drawAll();
    }
    const regroupFresh = gs => { S.groups = null; regroup(gs); };
    // ---- リスニングの音声：時計と一緒に始まり、一緒に止まる（2026-12-25 本人「タイマーをはじめたら音声が流れる」）
    // 音声はどの年度も29分前後で、30分の時計に収まる。play() は「開始」を押した流れの中で呼ぶ（スマホは、押した操作の中でしか鳴らせない）
    let AU = null;   // {el, url, dnc, mine:自分で止めた, starting, played, held:開き直したので押すまで待つ, err, test:音量の確かめ中}
    const auOn = () => store.get("audioWithTimer") !== "0";
    function auSetup(url, dnc) {
      if (AU) { const o = AU; AU = null; o.mine = true; clearTimeout(o.tm); o.el.pause(); o.el.removeAttribute("src"); }
      if (!url) return;
      const el = new Audio(); el.preload = "none"; el.src = url;
      const A = AU = {el, url, dnc, held: !!S.since, mine: false, seek: 0, pos: S.started && S.au > 0 ? S.au : 0, back: 0};
      const live = f => () => { if (AU === A) f(); };
      // 位置はこちらで覚えておく（A.pos）。iPhone は、止めている間に音声を読み直して、はじめに戻ることがある（2026-12-25 本人「再開したら最初になる」）
      const back = () => {   // 流し始めた位置より前に戻っていたら、そこへ動かす。動かないときに繰り返さないよう、8回まで
        if (!(A.seek > 1.5) || el.currentTime >= A.seek - 1.5) return false;
        if (A.back++ < 8) { try { el.currentTime = A.seek; } catch (e) {} }
        return true;
      };
      ["loadedmetadata", "canplay"].forEach(n => el.addEventListener(n, live(back)));
      el.addEventListener("playing", live(() => { A.played = true; A.starting = false; clearTimeout(A.tm); back(); auDraw(); }));
      el.addEventListener("timeupdate", live(() => { if (A.test) { if (el.currentTime >= 6) auTestEnd(); } else if (!el.paused && !back()) A.pos = el.currentTime; auDraw(); }));
      el.addEventListener("ended", live(auDraw));
      el.addEventListener("error", live(() => auFail()));
      // イヤホンが抜けた・電話が来たなどで音声だけが止まったら、時計も止める
      el.addEventListener("pause", live(() => {
        if (!el.paused || A.mine || A.test || el.ended || !S.since) return;
        commit(); S.since = null; A.cut = true; save(); drawTimer();
      }));
    }
    // 本当に最後まで流れたか（iPhone は、読み直しに失敗したときも ended になることがある）
    const auDone = A => A.el.ended && A.pos > (A.el.duration > 60 ? A.el.duration : 1720) - 8;
    // 流しているはずなのに7秒進まなければ、つなぎ直して、覚えている位置から。3回だめなら知らせる
    function auWatch() {
      const A = AU, el = A.el, now = Date.now();
      if (A.wt !== el.currentTime || !A.wa) { if (A.wt !== undefined && el.currentTime > A.wt && !el.paused) A.fix = 0; A.wt = el.currentTime; A.wa = now; return; }
      if (now - A.wa < 7000) return;
      A.wa = now; A.fix = (A.fix || 0) + 1;
      if (A.fix > 3) { auFail(); return; }
      const pos = A.pos; A.mine = true; el.src = A.url + (A.url.includes("?") ? "&" : "?") + "r=" + now; el.load(); auPlay(pos);
    }
    function auFail() {
      const A = AU; if (!A || A.err) return;
      clearTimeout(A.tm); A.err = true; A.starting = false; A.test = false; A.mine = true; A.el.pause();
      if (S.since && auOn()) {
        commit(); S.since = null;
        if (totalMs() < 30000) { S.acc = {}; S.sacc = {}; S.sec = null; S.cur = null; S.started = false; }   // 始まらなかったときは、時計を 0 に戻す
        save();
      }
      drawTimer();
    }
    function auPlay(from) {
      const A = AU, el = A.el;
      A.mine = false; A.starting = true; A.cut = false;
      A.seek = from !== null ? from : A.pos; A.pos = A.seek; A.back = 0;
      try { if (Math.abs(el.currentTime - A.seek) > 1.5) el.currentTime = A.seek; } catch (e) {}
      clearTimeout(A.tm); A.tm = setTimeout(() => { if (AU === A && A.starting) auFail(); }, 25000);
      const p = el.play();
      if (p) p.then(() => { A.starting = false; }, e => {
        A.starting = false; if (AU !== A || e.name === "AbortError") return;
        if (e.name === "NotAllowedError") { clearTimeout(A.tm); A.held = true; auDraw(); } else auFail();
      });
    }
    function auSync() {
      const A = AU; if (!A) { auDraw(); return; }
      const el = A.el, want = !!S.since && auOn() && !A.err && !A.held;
      if (A.test && S.since) { A.test = false; A.mine = true; el.pause(); A.played = false; }
      if (want) {
        const t = totalMs() / 1000;
        // 一度流していれば、止まった所の続きから。開き直したあとや、途中で音声を入れたときは、時計に合わせる
        const more = A.played || A.pos > 0 ? !auDone(A) : t < (el.duration || 1750);   // 戻して聞いたときは、時計が29分をこえても続きを流す
        if (more && el.paused && !A.starting) { A.wa = 0; auPlay(A.played || A.pos > 0 ? null : t > 3 ? t - 2 : 0); }
        else if (more) auWatch();
      } else if (!A.test) {
        if (!el.paused || A.starting) { A.mine = true; A.starting = false; clearTimeout(A.tm); el.pause(); }
        if (!S.started && (el.currentTime > 0 || A.pos > 0)) { A.played = false; A.seek = A.pos = 0; A.cut = false; el.currentTime = 0; }
        if (!S.since) A.held = false;
      }
      auDraw();
    }
    // 音声だけを動かす（時計はそのまま）。2026-12-25 本人「音声のところは元に戻るができないの困るかも」
    function auMove(to) {
      const A = AU; if (!A || A.err || !S.started) return;
      const el = A.el, dur = el.duration > 60 ? el.duration : 1746;
      A.pos = A.seek = Math.max(0, Math.min(dur - 1, to)); A.back = 0; A.wa = 0; A.played = true;
      try { el.currentTime = A.pos; } catch (e) {}
      auSync();
    }
    function auTestEnd() { const A = AU; A.test = false; A.mine = true; A.starting = false; clearTimeout(A.tm); A.el.pause(); A.played = false; A.seek = A.pos = 0; A.el.currentTime = 0; auDraw(); }
    function auDraw() {
      const box = q("#kk-au"), A = AU; box.hidden = !A; if (!A) return;
      if (S.started && !A.test && Math.abs((S.au || 0) - A.pos) >= 3 && A.pos > 0) { S.au = Math.floor(A.pos); save(); }   // 開き直しても続きから流せるように、位置も残す
      const el = A.el, on = auOn(), mmss = x => fmt(Math.floor(x) * 1000), len = el.duration > 0 && isFinite(el.duration) ? ` / ${mmss(el.duration)}` : "";
      q("#kk-au-on").checked = on;
      const set = (id, t) => { if (id === "#kk-au-st" && A.drag) return; const e = q(id); if (e.textContent !== t) e.textContent = t; };
      set("#kk-au-st", A.err ? `音声を流せませんでした。時計は止めてあります。${A.dnc ? "センターのサイトで音声を開いて、上の印を外してから「開始」を押すと、時計だけを動かせます。" : "電波のよい所で、もう一度試してください。"}`
        : A.test ? "音量を確かめています（はじめの6秒）…"
        : !on ? "時計だけを動かします。"
        : A.held ? "ページを開き直したので、音声が止まっています。"
        : auDone(A) ? "音声は終わりました。残りの時間で見直せます。"
        : S.since ? (A.starting && !A.played ? "音声を読みこんでいます…" : `音声を流しています　${mmss(A.pos)}${len}`)
        : A.cut ? "音声が止まったので、時計も止めました。「再開」で続きから流れます。"
        : S.started ? `「再開」で、音声も続き${A.pos > 0 ? `（${mmss(A.pos)}）` : ""}から流れます。`
        : `「開始」を押すと、音声も始まります（約29分・約9MB）。${A.dnc ? "大学入試センターのサイトの音声を流します。" : ""}`);
      const mv = q("#kk-au-mv"), bar = q("#kk-au-bar"); mv.hidden = !(on && S.started && !A.err && !A.held);
      if (!mv.hidden && !A.drag) { const d = Math.floor(el.duration > 60 ? el.duration : 1746); if (+bar.max !== d) bar.max = d; bar.value = Math.floor(A.pos); bar.setAttribute("aria-valuetext", mmss(A.pos)); }
      const b = q("#kk-au-btn"), t = A.err ? "もう一度試す" : on && A.held && S.since ? "音声を続きから流す" : A.test ? "止める" : on && !S.started ? "音量を確かめる" : "";
      b.hidden = !t; set("#kk-au-btn", t);
      const a = q("#kk-au-link"); a.hidden = !(A.err && A.dnc); if (!a.hidden) a.href = A.url;
    }
    q("#kk-au-on").addEventListener("change", e => {
      store.set("audioWithTimer", e.target.checked ? "" : "0");
      if (AU && e.target.checked && S.since) { AU.played = false; AU.pos = 0; AU.held = false; }   // 途中で入れたら、時計の位置から
      auSync(); drawTimer();
    });
    q("#kk-au-mv").addEventListener("click", e => { const b = e.target.closest("[data-aumv]"); if (b && AU) auMove(AU.pos + +b.dataset.aumv); });
    q("#kk-au-bar").addEventListener("input", e => { if (!AU) return; AU.drag = true; q("#kk-au-st").textContent = `音声を ${fmt(+e.target.value * 1000)} へ動かします`; });
    q("#kk-au-bar").addEventListener("change", e => { if (!AU) return; AU.drag = false; auMove(+e.target.value); });
    q("#kk-au-btn").addEventListener("click", () => {
      const A = AU; if (!A) return;
      if (A.err) { A.err = false; A.fix = 0; A.wa = 0; A.played = false; A.el.src = A.url; A.el.load(); auDraw(); return; }
      if (A.held && S.since) { A.held = false; A.played = false; auSync(); return; }
      if (A.test) { auTestEnd(); return; }
      if (!S.started) { A.test = true; auPlay(0); auDraw(); }
    });
    function drawTimer() {
      const total = totalMs(), limit = E.minutes * 60000, over = total > limit;
      const C = 552.92;
      q("#kk-ringfill").style.strokeDashoffset = String(C * (1 - Math.min(1, total / limit)));
      q("#kk-ring").classList.toggle("is-over", over);
      q("#kk-clock").textContent = fmt(total);
      q("#kk-clocksub").textContent = over ? `${fmt(total - limit)} 超過` : `残り ${fmt(limit - total)}`;
      const label = S.since ? "一時停止" : (S.started ? "再開" : "開始");
      q("#kk-start").textContent = label;
      q("#kk-dockbtn").textContent = label;
      // いまの大問の残り（目安まで）。上の時計のすぐ下と、狭い画面の下の帯に出す（2026-12-28 本人「大問ごとのタイマーも」）
      const cg = S.cur && S.cur !== "rev" ? goalOfKey(S.cur) * 60000 : 0, cs = cg ? spent(S.cur) : 0, cl = cg ? (cs > cg ? ` 目安 +${fmt(cs - cg)}` : ` 残り ${fmt(cg - cs)}`) : "";
      const now = S.started && S.cur ? (S.since ? `<span class="kk-live"></span>いま <b>${labelOf(S.cur)}</b>${cl}` : `一時停止中（${labelOf(S.cur)}${cl}）`)
        : `「開始」で${labelOf(S.cur || timeKeys()[0])}から計ります。${S.groups ? "組" : "大問"}を移るときは、その行を押してください。`;
      q("#kk-now").innerHTML = now;
      q("#kk-dockclock").textContent = fmt(total);
      q("#kk-docknow").innerHTML = S.started && S.cur ? (S.since ? `いま ${labelOf(S.cur)}${cl}` : `一時停止中`) : `${E.minutes}分${AU && auOn() ? "・音声が流れます" : ""}`;
      q("#kk-dock").classList.toggle("is-over", over);
      // 解いている最中は、周りの説明を控えめにする（kakomon.css の .is-running）
      root.classList.toggle("is-running", !!S.since);
      document.documentElement.classList.toggle("kk-running", !!S.since);
      auSync();
      socialTick();
      const keys = [...timeKeys(), "rev"];
      const list = q("#kk-qlist");
      const sig = keys.map(k => k + ':' + (maxOfKey(k) || '')).join();
      if (list.dataset.keys !== sig) {
        list.dataset.keys = sig;
        list.innerHTML = keys.map(k => `<div class="kk-qrow" role="button" tabindex="0" data-k="${k}">
            <span class="kk-qname">${labelOf(k)}${k === "rev" ? "" : `<span class="kk-faint" style="font-weight:400"> ${maxOfKey(k) || "?"}点</span>`}</span>
            <span class="kk-qtime" data-t></span><span class="kk-faint kk-qparts" data-parts hidden></span>
            ${k === "rev" ? "" : `<span class="kk-goal">目安 <input type="number" min="1" max="${E.minutes}" data-goal="${k}" aria-label="${labelOf(k)}の目安（分）"> 分</span><span class="kk-qleft" data-left></span><span class="kk-qbar"><i></i></span>`}
          </div>`).join("");
      }
      for (const row of list.children) {
        const k = kOf(row.dataset.k);
        const t = spent(k);
        row.querySelector("[data-t]").textContent = fmt(t);
        const pt = row.querySelector("[data-parts]"), pp = partsOf(k); pt.hidden = !(pp && t); if (pp && t) pt.textContent = pp[1].map((x, i) => partName(k, i).trim() + " " + fmt(secSpent(k + "-" + i))).join("　");
        row.classList.toggle("is-on", S.cur === k && !!S.since);
        if (k !== "rev") {
          const gm = goalOfKey(k);
          const g = gm * 60000;
          row.classList.toggle("is-over", t > g);
          row.querySelector(".kk-qbar i").style.width = Math.min(100, t / g * 100) + "%";
          row.querySelector("[data-left]").textContent = t > g ? `目安 +${fmt(t - g)}` : `残り ${fmt(g - t)}`;
          const inp = row.querySelector("input");
          if (document.activeElement !== inp) inp.value = gm;
        }
      }
    }
    // ---- いま解いている人（social.js の window.HSSocial があるときだけ。2026-12-02 本人「人とのつながりが、こういうサービスには最も重要だと思っていて」）
    // 時間を計り始めたら（kk-running が付いたら）その試験で1回だけ知らせ、「この90分で同じ問題を始めた人」を時計の下に出す
    let SOC_PINGED = "", SOC_SHOWN = "";
    function socialTick() {
      const SO = window.HSSocial; if (!SO || !E) return;
      let el = q("#kk-peersnow");
      if (!el) {
        const now = q("#kk-now"); if (!now) return;
        el = document.createElement("p"); el.id = "kk-peersnow"; el.className = "kk-faint"; el.hidden = true;
        el.style.cssText = "margin:4px 0 0;font-size:14px";
        now.parentNode.insertBefore(el, now.nextSibling);
      }
      const show = (n, at) => {
        if (!(n > 0)) { el.hidden = true; return; }
        const d = at ? new Date(at) : new Date();
        el.textContent = `この90分で同じ問題を始めた人 ${n}人（このサイトで時間を計り始めた人の数・${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")} 時点）`;
        el.hidden = false;
      };
      if (S.since && SOC_PINGED !== E.id) {
        SOC_PINGED = SOC_SHOWN = E.id;
        const id = E.id;
        SO.ping({exam: id}).then(r => { if (r && r.ok && E && E.id === id) show(r.n, null); });
      } else if (SOC_SHOWN !== E.id) {
        SOC_SHOWN = E.id; el.hidden = true;
        const id = E.id;
        SO.summary().then(s => { if (s && s.now && E && E.id === id && SOC_PINGED !== id) show(s.now["e:" + id] || 0, s.at); });
      }
    }
    q("#kk-qlist").addEventListener("click", e => {
      if (e.target.closest(".kk-goal")) return;   // 目安の入力欄は、大問の切りかえにしない
      const r = e.target.closest(".kk-qrow"); if (!r) return;
      switchTo(kOf(r.dataset.k));
    });
    q("#kk-qlist").addEventListener("keydown", e => {
      const r = e.target.closest(".kk-qrow");
      if (r && e.target === r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); switchTo(kOf(r.dataset.k)); }
    });
    q("#kk-qlist").addEventListener("change", e => {
      const n = e.target.dataset.goal; if (!n) return;
      if (/^g/.test(n)) {   // 組の目安
        const qs = gQs(n), v = Math.max(1, Math.min(E.minutes, Math.round(+e.target.value) || qs.reduce((a, x) => a + (S.goals[x] || 0), 0)));
        S.gGoals[n] = v; e.target.value = v; save(); drawTimer(); drawReport(); drawGoalNote();
        return;
      }
      const v = Math.max(1, Math.min(E.minutes, Math.round(+e.target.value) || defaultGoal(+n)));
      S.goals[n] = v; e.target.value = v; save(); drawTimer(); drawReport(); drawGoalNote();
    });
    // ---- 自分の想定時間：配点から／前回の自分の時間から／自分の平均から作って、保存できる
    function drawGoalNote(msg) {
      const sv = savedGoals();
      const sum = chosen().reduce((a, n) => a + (S.goals[n] || 0), 0);
      const base = sv ? (sv.from === "exam" ? "この試験で保存した目安" : "同じ科目で保存した目安") : "配点から作った目安";
      q("#kk-goalnote").textContent = (msg ? msg + " " : "") + `${base}・合計 ${sum}分` +
        (sum > E.minutes ? `（制限を${sum - E.minutes}分こえています）。` : `（見直しに ${E.minutes - sum}分）。`);
    }
    // 自分の記録から、大問ごとにかかった時間（分）。同じ試験の記録がなければ、同じ科目のほかの年度の記録
    function myTimes() {
      const own = (H[E.id] || []).filter(r => r.per && r.per.some(p => p.ms >= REACH_MS));
      if (own.length) return {recs: own, scope: "この試験"};
      const same = Object.entries(H).filter(([id]) => id !== E.id && (examById(id) || {}).sid === E.sid)
        .flatMap(([, h]) => h).filter(r => r.per && r.per.some(p => p.ms >= REACH_MS));
      return {recs: same, scope: "同じ科目のほかの回"};
    }
    root.querySelector(".kk-goalmake").addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.id === "kk-gfit") {   // 組の目安を、組の大問の目安の合計に戻す
        S.gGoals = {}; save(); drawTimer(); drawReport(); drawGoalNote("組の目安を、大問の目安の合計に合わせました。");
        return;
      }
      if (b.id === "kk-goalsave") {
        const g = Object.fromEntries(E.qs.map(x => [x[0], S.goals[x[0]] || defaultGoal(x[0])]));
        store.set(GOALS_KEY(), JSON.stringify(g));
        store.set(SUBJ_GOALS_KEY(), JSON.stringify(g));
        drawGoalNote("保存しました。");
        return;
      }
      const from = b.dataset.goalfrom;
      if (from === "fit") {   // 今の比率のまま、合計を（制限 − 見直し）分にそろえる
        const ks = chosen(), sum = ks.reduce((a, n) => a + (S.goals[n] || 0), 0), room = E.minutes - REVIEW_MIN;
        if (sum > 0) ks.forEach(n => { S.goals[n] = Math.max(1, Math.round(S.goals[n] * room / sum)); });
        save(); drawTimer(); drawReport(); drawGoalNote(`合計 ${room}分前後に縮めました。`);
        return;
      }
      if (from === "haiten") {
        E.qs.forEach(x => { S.goals[x[0]] = defaultGoal(x[0]); });
        save(); drawTimer(); drawReport(); drawGoalNote("配点から作り直しました。");
        return;
      }
      const {recs, scope} = myTimes();
      const use = from === "last" ? recs.slice(-1) : recs;
      if (!use.length) { drawGoalNote("まだ時間を計った記録がありません。一度計って記録すると、自分の時間から作れます。"); return; }
      // 1分に満たない大問（たどり着けなかった）は使わない。「自分の平均」は、その大問で8割以上取れた回の時間の平均
      // （8割以上の回がない大問は、たどり着いた回の平均にして、そのことを書く）
      let n = 0;
      const rough = [], none = [];
      E.qs.forEach(x => {
        const ps = use.map(r => r.per.find(p => p.q === x[0])).filter(p => p && p.ms >= REACH_MS);
        if (!ps.length) { if (chosen().includes(x[0])) none.push(x[0]); return; }
        let pick = ps;
        if (from === "avg") {
          const good = ps.filter(p => p.max && p.got >= GOOD_RATE * p.max);
          if (good.length) pick = good; else rough.push(x[0]);
        }
        S.goals[x[0]] = Math.max(1, Math.min(E.minutes, Math.round(pick.reduce((a, p) => a + p.ms, 0) / pick.length / 60000)));
        n++;
      });
      save(); drawTimer(); drawReport();
      const how = from === "last" ? "前回" : "8割以上取れた回の平均";
      drawGoalNote(!n ? "記録に、たどり着いた（1分以上かけた）大問の時間がありませんでした。" :
        `${scope}の${how}の時間から作りました（${n}問分）。` +
        (rough.length ? `第${rough.join("・")}問は8割以上取れた回がないので、たどり着いた回の平均です。` : "") +
        (none.length ? `第${none.join("・")}問は、たどり着いた記録がないので、そのままです。` : ""));
    });
    // 新しい回を始める：時間と ○× を消す。目安・選んだ大問・組のまとめ方は引き継ぐ
    function newRound() {
      const goals = S.goals, sel = S.sel, groups = S.groups, gGoals = S.gGoals, pgoals = S.pgoals;
      S = fresh(); S.goals = goals; S.sel = sel; S.groups = groups; S.gGoals = gGoals; S.pgoals = pgoals;
      q("#kk-flash").hidden = true;
      save(); drawAll();
    }
    q("#kk-start").addEventListener("click", toggleRun);
    q("#kk-dockbtn").addEventListener("click", toggleRun);
    q("#kk-reset").addEventListener("click", () => {
      if (!confirm("時間と ○× を消して、最初からにしますか？（記録したものは消えません）")) return;
      newRound();
    });
    setInterval(() => { if (!S || !S.since) return; drawTimer(); if (++tick % 4 === 0) { drawMini(); drawReport(); } }, 250);

    // ------------------------------------------------ 選ぶ大問
    function drawSel() {
      q("#kk-choices").innerHTML = E.optional.map(n => {
        const on = S.sel.includes(n);
        return `<label class="kk-choice ${on ? "is-on" : ""}"><input type="checkbox" data-sel="${n}" ${on ? "checked" : ""}>` +
          `<b>第${n}問</b>${esc(E.qs[n - 1][1])}</label>`;
      }).join("");
      q("#kk-selmsg").textContent = !E.optional.length || S.sel.length === E.pick ? "" : `いま ${S.sel.length}問 選んでいます。${E.pick}問にしてください。`;
    }
    q("#kk-choices").addEventListener("change", e => {
      const n = +e.target.dataset.sel; if (!n) return;
      if (e.target.checked) { if (!S.sel.includes(n)) S.sel.push(n); } else S.sel = S.sel.filter(x => x !== n);
      if (S.sel.length > E.pick) S.sel = S.sel.filter(x => x !== n).slice(-(E.pick - 1)).concat(n);   // 多く選んだら、いちばん前のを外す
      if (S.groups) regroup(fitGroups(S.groups, chosen()) || halves(chosen()));
      save(); drawAll();
    });

    // ------------------------------------------------ 計り方：大問ごと／まとめる（2026-12-21 利用者の要望「大問1〜2で35分、大問3〜4で35分、といった設定」）
    function drawTmode() {
      const box = q("#kk-tmode"), ks = chosen();
      box.hidden = ks.length < 2;
      q("#kk-gfit").hidden = !S.groups;
      if (box.hidden) return;
      const on = !!S.groups;
      let h = `<span class="kk-faint">計り方：</span>` +
        `<button type="button" class="kk-chip${on ? "" : " is-on"}" data-tmode="q" aria-pressed="${!on}">大問ごと</button>` +
        `<button type="button" class="kk-chip${on ? " is-on" : ""}" data-tmode="g" aria-pressed="${on}">まとめる</button>` +
        (on ? `<button type="button" class="kk-link" data-gtoggle aria-expanded="${GEDIT}">${GEDIT ? "区切りを閉じる" : "区切りを変える"}</button>` : "");
      if (on && GEDIT) {
        const cutAfter = i => !S.groups.some(g => g.includes(ks[i]) && g.includes(ks[i + 1]));
        h += `<div class="kk-gedit"><p class="kk-faint">大問のあいだで、区切るか、つなぐかを選びます。</p><div class="kk-gline">` +
          ks.map((n, i) => `<span class="kk-gq">第${n}問</span>` + (i < ks.length - 1
            ? `<button type="button" class="kk-gcut${cutAfter(i) ? " is-cut" : ""}" data-gcut="${i}">${cutAfter(i) ? "つなぐ" : "ここで区切る"}</button>` : "")).join("") + `</div></div>`;
      }
      box.innerHTML = h;
    }
    q("#kk-tmode").addEventListener("click", e => {
      const m = e.target.closest("[data-tmode]");
      if (m) { setTimeMode(m.dataset.tmode === "g"); return; }
      if (e.target.closest("[data-gtoggle]")) { GEDIT = !GEDIT; drawTmode(); return; }
      const c = e.target.closest("[data-gcut]"); if (!c || !S.groups) return;
      const i = +c.dataset.gcut, ks = chosen();
      // i番目と次の大問のあいだを切りかえる：切れているとき＝つなぐ（前後の組を1つに）、つながっているとき＝そこで2つに分ける
      const gs = S.groups.map(g => g.slice()), a = gs.findIndex(g => g.includes(ks[i]));
      if (gs[a].includes(ks[i + 1])) { const at = gs[a].indexOf(ks[i]); gs.splice(a, 1, gs[a].slice(0, at + 1), gs[a].slice(at + 1)); }
      else gs.splice(a, 2, gs[a].concat(gs[a + 1]));
      regroup(gs); save(); drawAll();
    });

    // ------------------------------------------------ ○×
    function qScore(n) {
      let got = 0, done = 0, all = 0;
      if (SEC) { const v = S.wbScore[n]; return {got: v === undefined ? 0 : v, done: v === undefined ? 0 : 1, all: 1}; }
      E.items.forEach((it, i) => { if (it[0] !== n) return; all++; if (S.marks[i]) done++; if (S.marks[i] === "o") got += it[2]; else if (S.marks[i] === "x" && S.part[i]) got += S.part[i]; });
      return {got, done, all};
    }
    const rateHtml = i => {
      const r = rateOf(i);
      if (!r) return `<span class="kk-faint">${WBS && WBS.loading ? "読み込み中…" : "正答率は集まり中"}</span>`;
      return `<span class="kk-track"><i style="width:${r.v}%"></i></span>${r.v.toFixed(1)}%${r.src === "みんな" ? `<small class="kk-faint">（みんな${r.n ? " " + r.n + "人" : ""}）</small>` : ""}`;
    };
    // × の欄の「理由」：科目ごとの選択肢＋自分で書いた理由（× で選択肢から消せる）＋「自分で書く」
    function whyRow(i) {
      const {base, custom} = whysOf(), cur = S.why[i];
      const list = [...base, ...custom.filter(w => !base.includes(w))];
      if (cur && !list.includes(cur)) list.push(cur);   // 消した自作の理由や、ほかの科目の理由を選んでいた記録も、選んだまま見せる
      const chip = w => `<button type="button" data-why="${i}" data-w="${esc(w)}" aria-pressed="${cur === w}">${esc(w)}</button>`;
      return `<div class="kk-why" data-whyrow="${i}"><span class="kk-whylab">理由</span>` +
        list.map(w => custom.includes(w)
          ? `<span class="kk-whyown">${chip(w)}<button type="button" class="kk-whydel" data-whydel="${esc(w)}" aria-label="「${esc(w)}」を選択肢から消す" title="選択肢から消す">×</button></span>`
          : chip(w)).join("") +
        `<button type="button" class="kk-whyadd" data-whyadd="${i}">＋ 自分で書く</button>` +
        `<span class="kk-whyform" hidden><input type="text" maxlength="${WHY_MAX_LEN}" placeholder="例）単位の換算" aria-label="落とした理由を書く（${WHY_MAX_LEN}文字まで）">` +
        `<button type="button" data-whyok="${i}">決める</button></span></div>`;
    }
    const redrawWhy = i => { const r = root.querySelector(`[data-whyrow="${i}"]`); if (r) r.outerHTML = whyRow(i); };
    function addCustomWhy(i, text) {
      const w = String(text || "").replace(/\s+/g, " ").trim().slice(0, WHY_MAX_LEN);
      if (!w || w === "理由なし") return;
      const {g, base, custom} = whysOf();
      if (!base.includes(w) && !custom.includes(w)) setCustomWhys(g, [...custom, w].slice(-WHY_MAX_CUSTOM));
      S.why[i] = w;
      save();
      root.querySelectorAll("[data-whyrow]").forEach(r => redrawWhy(+r.dataset.whyrow));   // ほかの × の欄にも新しい理由を出す
      drawReport();
    }
    q("#kk-ox").addEventListener("keydown", e => {
      const inp = e.target.closest(".kk-whyform input"); if (!inp || e.isComposing) return;
      if (e.key === "Enter") { e.preventDefault(); addCustomWhy(+inp.nextElementSibling.dataset.whyok, inp.value); }
      else if (e.key === "Escape") { const f = inp.parentNode; f.hidden = true; f.previousElementSibling.hidden = false; f.previousElementSibling.focus(); }
    });
    // ------------------------------------------------ マークして採点（2026-12-21 利用者の要望「選択肢を押して正誤判定。答えは見ない」）
    // 正解表（jikosaiten/answers）が欄と合うときだけ。単位の解答記号が全部マークされたら、jiko-core.js の scoreAll と同じ決まりで ○ か × を付ける。正解は出さない
    const pickOn = () => store.get("pickOn") !== "0";
    const pickAvail = () => !SEC && !WB && ansUsable();
    let PKMAP = null, PKFOR = null;
    function pkMaps() {
      const A = ANS.data;
      if (PKFOR === A) return PKMAP;
      const keyItem = {}, deps = {};
      A.units.forEach((u, i) => u.keys.forEach((k, j) => { keyItem[k] = [i, j]; }));
      A.units.forEach((u, d) => new Set((u.req || []).concat(...(u.alt || []).map(a => Object.keys(a.if)))).forEach(k => {
        const t = keyItem[k]; if (t && t[0] !== d && !(deps[t[0]] || []).includes(d)) (deps[t[0]] = deps[t[0]] || []).push(d);
      }));
      PKFOR = A; PKMAP = {keyItem, deps};
      return PKMAP;
    }
    function pkKeyOk(k) {
      const t = pkMaps().keyItem[k]; if (!t) return false;
      return (S.pick[t[0]] || [])[t[1]] === ANS.data.units[t[0]].ans[t[1]];
    }
    function unitGot(u, vals) {
      let got = 0;
      if (u.mode === "set") {
        const need = u.ans.slice(); let hit = 0;
        vals.forEach(v => { const x = need.indexOf(v); if (v && x >= 0) { need.splice(x, 1); hit++; } });
        got = u.each ? hit * u.each : hit === u.ans.length ? u.pts : 0;
      } else {
        const cands = u.ok || [u.ans];
        if (cands.some(c => c.every((x, i) => x === vals[i]))) got = u.pts;
        else (u.partial || []).forEach(p => { if (vals.length === 1 && p.v.indexOf(vals[0]) >= 0) got = Math.max(got, p.p); });
      }
      if (got && u.req && !u.req.every(pkKeyOk)) got = 0;
      // 2つ以上の解答にまたがる部分点（「11が2、12が1なら3点」など）。高いほうを取る
      (u.alt || []).forEach(a => {
        if (Object.keys(a.if).every(k => { const t = pkMaps().keyItem[k]; return t && (S.pick[t[0]] || [])[t[1]] === a.if[k]; })) got = Math.max(got, a.p);
      });
      return got;
    }
    // 答えは合っているのに、ほかの欄がまちがっているので点が入らないとき（センターの正解表の注の決まり）
    function reqMiss(u, vals) {
      return !!u.req && (u.ok || [u.ans]).some(c => c.every((x, i) => x === vals[i])) && !u.req.every(pkKeyOk);
    }
    // 1つの欄を、いまのマークから判定する。全部マークされていないときは、マークで付けた ○× だけ外す（手で付けたものは残す）
    function applyJudge(i) {
      const u = ANS.data.units[i], p = S.pick[i] || [];
      if (!u.keys.every((k, j) => p[j])) {
        if (S.auto[i]) { delete S.marks[i]; delete S.why[i]; delete S.luck[i]; delete S.part[i]; delete S.auto[i]; }
        return;
      }
      const got = unitGot(u, p), full = got >= u.pts, m = full ? "o" : "x";
      if (S.marks[i] !== m) { S.marks[i] = m; if (m !== "x") delete S.why[i]; if (m !== "o") delete S.luck[i]; }
      if (!full && got > 0) S.part[i] = got; else delete S.part[i];
      S.auto[i] = 1;
    }
    function pickRow(i) {
      const u = ANS.data.units[i], p = S.pick[i] || [], ch = [...(ANS.data.choices || "")];
      const sym = u.keys.some(k => /^\d+-\S/.test(k));
      const grp = u.keys.map((k, j) => `<div class="kk-pk"><span class="kk-pklab">${esc(sym ? k.replace(/^\d+-/, "") : k)}</span><span class="kk-pkbtns">` +
        ch.map(c => `<button type="button" data-pk="${i}" data-j="${j}" data-c="${esc(c)}" aria-pressed="${p[j] === c}" aria-label="${esc(E.items[i][1])} ${esc(sym ? k.replace(/^\d+-/, "") : k)} は ${c === "-" ? "マイナス" : esc(c)}">${c === "-" ? "−" : esc(c)}</button>`).join("") +
        `</span></div>`).join("");
      const part = S.marks[i] === "x" && S.part[i] ? `<span class="kk-pkstat">部分点 ${S.part[i]}点（${u.pts}点中）</span>` : S.auto[i] && S.marks[i] === "x" && reqMiss(u, p) ? `<span class="kk-pkstat">この答えは合っています。${esc(u.req.map(k => k.replace(/^\d+-/, "")).join("・"))} が${u.req.length > 1 ? "全部" : ""}正解のときだけ、点が入る問いです</span>` : "";
      return `<div class="kk-pick" role="group" aria-label="${esc(E.items[i][1])} のマーク">${grp}${part}</div>`;
    }
    function pickClick(b) {
      const i = +b.dataset.pk, j = +b.dataset.j, c = b.dataset.c, u = ANS.data.units[i]; if (!u) return;
      const p = (S.pick[i] || []).slice(); while (p.length < u.keys.length) p.push("");
      p[j] = p[j] === c ? "" : c;
      if (p.some(Boolean)) S.pick[i] = p; else delete S.pick[i];
      applyJudge(i);
      (pkMaps().deps[i] || []).forEach(d => { if (S.auto[d] || !S.marks[d]) applyJudge(d); });
      save();
      const y = window.scrollY; drawOX(); window.scrollTo(0, y);
      drawMini(); drawReport();
      const nb = q(`#kk-ox button[data-pk="${i}"][data-j="${j}"][data-c="${c}"]`);
      if (nb) nb.focus({preventScroll: true});
      if (S.marks[i] && window.hsFx && S.auto[i] && (S.pick[i] || []).every(Boolean)) window.hsFx.pop(q(`#kk-ox button[data-i="${i}"][data-m="${S.marks[i]}"]`), "hs-check");
    }
    q("#kk-pickon").addEventListener("change", e => {
      store.set("pickOn", e.target.checked ? "1" : "0");
      const y = window.scrollY; drawAnsBox(); drawOX(); window.scrollTo(0, y);
    });
    // ------------------------------------------------ メモ（2026-12-21 利用者の要望「より詳しい理由も記録したい。一覧でも見たい」）
    const MEMO_MAX = 200;
    function memoRow(i) {
      const v = S.memo[i] || "";
      return `<details class="kk-memo"${v ? " open" : ""}><summary>メモ${v ? `（${[...v].length}字）` : ""}</summary>` +
        `<textarea rows="2" maxlength="${MEMO_MAX}" data-memo="${i}" placeholder="例）符号を見落とした。式を書いてから代入する" aria-label="${esc(E.items[i][1])} のメモ（${MEMO_MAX}字まで）">${esc(v)}</textarea></details>`;
    }
    q("#kk-ox").addEventListener("input", e => {
      const t = e.target.closest("textarea[data-memo]"); if (!t) return;
      const i = +t.dataset.memo, v = t.value.slice(0, MEMO_MAX);
      if (v.trim()) S.memo[i] = v; else delete S.memo[i];
      const sm = t.parentNode.querySelector("summary"); if (sm) sm.textContent = "メモ" + (v.trim() ? `（${[...v].length}字）` : "");
      save();
    });
    function drawMemos() {
      const el = q("#kk-memolist");
      if (SEC || WB || !E.items.length) { el.hidden = true; el.innerHTML = ""; return; }
      const rows = [];
      hist().forEach((r, ri) => Object.keys(r.memo || {}).map(Number).sort((a, b) => a - b).forEach(i => {
        const t = r.memo[i], it = E.items[i];
        if (it && typeof t === "string" && t) rows.push(`<li><div class="kk-memohead"><b>第${it[0]}問 ${esc(it[1])}</b><span class="kk-faint">${esc(roundTxt(ri))}・${md(r.at)}${(r.why || {})[i] ? "・" + esc(r.why[i]) : ""}</span></div><div class="kk-memotext">${esc(t)}</div></li>`);
      }));
      el.hidden = false;
      el.innerHTML = rows.length
        ? `<details class="kk-memodet" open><summary>メモの一覧（${rows.length}件）</summary><ul class="kk-memoul">${rows.reverse().join("")}</ul></details>`
        : `<p class="kk-faint">メモはまだありません。自己採点の各行の「メモ」に書いて記録すると、ここに並びます。</p>`;
    }
    // 選んでいない大問も、見出しだけは採点の欄に出す。押すと、いちばん前に選んだ大問と入れかわる
    const offCard = n => { const out = S.sel.length >= E.pick ? S.sel[0] : null;
      return `<div class="kk-qcard is-off" data-qc="${n}"><div class="kk-qhead"><h4>第${n}問<span class="kk-qfield">${esc(E.qs[n - 1][1])}</span></h4>` +
        `<button type="button" class="kk-btn kk-btn-secondary" data-selon="${n}">${out ? `第${out}問と入れかえる` : "この大問を選ぶ"}</button></div></div>`; };
    const allQ = () => E.qs.map(x => x[0]);
    function drawOX() {
      if (SEC) {   // 大問ごとに「点数 / 配点」
        q("#kk-onlyprev-wrap").hidden = true;
        q("#kk-ox").innerHTML = allQ().map(n => !chosen().includes(n) ? offCard(n) : `<div class="kk-qcard" data-qc="${n}"><div class="kk-qhead"><h4>第${n}問<span class="kk-qfield">${esc(E.qs[n - 1][1])}</span></h4>` +
          `<span class="kk-qscore" data-qs="${n}"></span></div><div class="kk-wbrow">` +
          `<label>点数 <input type="number" min="0" step="1" inputmode="numeric" data-wbs="${n}" value="${S.wbScore[n] === undefined ? "" : S.wbScore[n]}" aria-label="第${n}問の点数"></label>` +
          `<span class="kk-faint">/</span><label>配点 <input type="number" min="1" max="${E.full}" step="1" inputmode="numeric" data-wbm="${n}" value="${QMAX[n] || ""}" placeholder="?" aria-label="第${n}問の配点"></label>` +
          `</div></div>`).join("");
        drawQScores();
        return;
      }
      const prev = lastRec();
      const prevX = prev && prev.marks ? new Set(Object.keys(prev.marks).filter(i => prev.marks[i] === "x").map(Number)) : new Set();
      // まぐれ（2026-12-21 利用者の要望）：前回 ○ にして「まぐれ」を付けた欄も、解き直しの対象にする
      const prevL = prev && prev.luck && prev.marks ? new Set(Object.keys(prev.luck).filter(i => prev.luck[i] && prev.marks[i] === "o").map(Number)) : new Set();
      const prevAll = new Set([...prevX, ...prevL]);
      q("#kk-onlyprev-wrap").hidden = prevAll.size === 0;
      q("#kk-onlyprev-txt").textContent = prevL.size ? "前回 × とまぐれの所だけ表示する（解き直し）" : "前回 × だった所だけ表示する（解き直し）";
      const only = q("#kk-onlyprev").checked && prevAll.size > 0;
      const showAns = ansMode() === "json" && store.get("showAns") === "1";
      const pickShow = pickAvail() && pickOn();
      const MATH = /^math/.test(E.sid || "");   // 数学は前の小問とつながって答えが出るので、中問のはじめから解き直す
      const html = allQ().map(n => {
        if (!chosen().includes(n)) return only ? "" : offCard(n);
        const all = E.items.map((it, i) => [it, i]).filter(([it]) => it[0] === n);
        // 設問のデータに中問の区切りは無いので、数学は × かまぐれのある大問の欄を全部出す
        const shown = !only ? all : MATH ? (all.some(([, i]) => prevAll.has(i)) ? all : []) : all.filter(([, i]) => prevAll.has(i));
        const rows = shown.map(([it, i]) => {
          const m = S.marks[i], lk = m === "o" && !!S.luck[i];
          return `<div class="kk-item ${m ? "is-" + m : ""}${lk ? " is-luck" : ""}">
              <div class="kk-lab">${esc(it[1])}${prevX.has(i) ? '<span class="kk-prevx">前回 ×</span>' : prevL.has(i) ? '<span class="kk-prevx">前回 まぐれ</span>' : ""}</div>
              <div class="kk-pts">${m ? `${it[2]}点` : ""}</div>
              <div class="kk-rate">${m ? rateHtml(i) : ""}</div>
              <div class="kk-oxcol"><button type="button" class="kk-luckbtn${m === "o" ? "" : " is-off"}" data-luck="${i}" aria-pressed="${lk}"${m === "o" ? "" : ' tabindex="-1" aria-hidden="true"'} title="まぐれで当たった ○ に付けます。点数は ○ のまま数えます。">まぐれ</button>
              <div class="kk-ox" role="group" aria-label="${esc(it[1])}"><button type="button" class="kk-o" data-i="${i}" data-m="o" aria-pressed="${m === "o"}" aria-label="${esc(it[1])} 正解">○</button><button type="button" class="kk-x" data-i="${i}" data-m="x" aria-pressed="${m === "x"}" aria-label="${esc(it[1])} 不正解">×</button></div></div>
              ${pickShow ? pickRow(i) : ""}
              ${showAns ? ansRow(i) : ""}
              ${m === "x" && it[2] > 1 && !S.auto[i] ? `<label class="kk-partin">部分点 <input type="number" inputmode="numeric" min="0" max="${it[2] - 1}" value="${S.part[i] || ""}" placeholder="0" data-part="${i}" aria-label="${esc(it[1])} の部分点（${it[2]}点中）"> 点<span class="kk-faint">／${it[2]}点（ないときは空のまま）</span></label>` : ""}
              ${m === "x" ? whyRow(i) : ""}
              ${m ? memoRow(i) : ""}
            </div>`;
        }).join("");
        if (only && !rows) return "";
        let note = "";
        if (only) {
          const labs = set => all.filter(([, i]) => set.has(i)).map(([it]) => esc(it[1])).join("・");
          note = MATH
            ? `<p class="kk-startnote">解き始め：${prevL.size && all.some(([, i]) => prevL.has(i)) ? (all.some(([, i]) => prevX.has(i)) ? "× やまぐれのある" : "まぐれのある") : "× のある"}中問のはじめから（誘導がつながっているため）。` +
              (all.some(([, i]) => prevX.has(i)) ? `× は ${labs(prevX)}。` : "") + (all.some(([, i]) => prevL.has(i)) ? `まぐれは ${labs(prevL)}。` : "") + `</p>`
            : `<p class="kk-startnote">解き直す設問：${labs(prevAll)}</p>`;
        }
        return `<div class="kk-qcard" data-qc="${n}"><div class="kk-qhead"><h4>第${n}問<span class="kk-qfield">${esc(E.qs[n - 1][1])}</span></h4>` +
          `<span class="kk-qprog" data-qp="${n}"><i></i></span><span class="kk-qscore" data-qs="${n}"></span></div>${note}${rows}</div>`;
      }).join("");
      q("#kk-ox").innerHTML = html || `<p class="kk-muted" style="margin-top:12px">表示する欄がありません。</p>`;
      drawQScores();
    }
    function drawQScores() {
      root.querySelectorAll("[data-qs]").forEach(el => {
        const r = qScore(+el.dataset.qs);
        el.innerHTML = `${r.done ? r.got : "—"}<small> / ${QMAX[el.dataset.qs] || "?"}</small>`;
      });
      root.querySelectorAll("[data-qp]").forEach(el => {
        const r = qScore(+el.dataset.qp);
        el.firstChild.style.width = (r.all ? r.done / r.all * 100 : 0) + "%";
        el.title = `採点 ${r.done} / ${r.all}`;
      });
      const R = result();
      q("#kk-oxcount").textContent = SEC ? `入力 ${R.done} / ${R.all}` : `採点 ${R.done} / ${R.all}`;
    }
    q("#kk-ox").addEventListener("click", e => {
      const so = e.target.closest("button[data-selon]");
      if (so) {
        const n = +so.dataset.selon, c = q(`#kk-choices [data-sel="${n}"]`), y = so.getBoundingClientRect().top;
        if (c) c.click();
        const card = q(`#kk-ox [data-qc="${n}"]`);
        if (card) scrollBy({top: card.getBoundingClientRect().top - y, behavior: "instant"});   // 押した大問が、押した場所に残るように
        return;
      }
      const pk = e.target.closest("button[data-pk]");
      if (pk) { pickClick(pk); return; }
      const w = e.target.closest("button[data-why]");
      if (w) {
        const i = +w.dataset.why;
        S.why[i] = S.why[i] === w.dataset.w ? undefined : w.dataset.w;
        if (!S.why[i]) delete S.why[i];
        redrawWhy(i);
        save(); drawReport(); return;
      }
      const add = e.target.closest("button[data-whyadd]");
      if (add) {
        const f = add.nextElementSibling; add.hidden = true; f.hidden = false; f.querySelector("input").focus(); return;
      }
      const ok = e.target.closest("button[data-whyok]");
      if (ok) { addCustomWhy(+ok.dataset.whyok, ok.previousElementSibling.value); return; }
      const del = e.target.closest("button[data-whydel]");
      if (del) {
        const {g, custom} = whysOf();
        setCustomWhys(g, custom.filter(x => x !== del.dataset.whydel));
        root.querySelectorAll("[data-whyrow]").forEach(r => redrawWhy(+r.dataset.whyrow));
        return;
      }
      const lk = e.target.closest("button[data-luck]");
      if (lk) {   // まぐれ：○ の欄だけ。点数は ○ のまま数える
        const i = +lk.dataset.luck;
        if (S.marks[i] !== "o") return;
        if (S.luck[i]) delete S.luck[i]; else S.luck[i] = 1;
        save();
        lk.setAttribute("aria-pressed", String(!!S.luck[i]));
        lk.closest(".kk-item").classList.toggle("is-luck", !!S.luck[i]);
        drawReport();
        return;
      }
      const b = e.target.closest("button[data-i]"); if (!b) return;
      const i = +b.dataset.i;
      S.marks[i] = S.marks[i] === b.dataset.m ? undefined : b.dataset.m;   // もう一度押すと取り消し
      if (!S.marks[i]) delete S.marks[i];
      if (S.marks[i] !== "x") delete S.why[i];
      if (S.marks[i] !== "o") delete S.luck[i];
      delete S.auto[i]; delete S.part[i];   // 手で付け直した ○×
      save();
      const keepScroll = window.scrollY;   // 描き直しても、見ている位置を動かさない
      drawOX(); window.scrollTo(0, keepScroll);
      drawMini(); drawReport();
      // チェックアニメ：つけた ○・× を短く弾ませて、押せたことを知らせる（取り消しのときは動かさない）
      if (S.marks[i] && window.hsFx) window.hsFx.pop(q(`#kk-ox button[data-i="${i}"][data-m="${S.marks[i]}"]`), "hs-check");
    });
    q("#kk-ox").addEventListener("input", e => {   // 大問ごとの点数・配点
      const n = +(e.target.dataset.wbs || e.target.dataset.wbm || 0); if (!n) return;
      const sv = q(`[data-wbs="${n}"]`).value.trim(), mv = q(`[data-wbm="${n}"]`).value.trim();
      const mx = /^\d+$/.test(mv) && +mv > 0 && +mv <= E.full ? +mv : (QMAX[n] || null);
      QMAX[n] = mx;
      if (mx) S.wbMax[n] = mx;
      if (/^\d+$/.test(sv)) S.wbScore[n] = Math.min(+sv, mx || E.full); else delete S.wbScore[n];
      save(); drawQScores(); drawMini(); drawReport(); drawTimer();
    });
    // 部分点を手で入れる（2026-12-21 利用者の要望「マルバツだけでなく、部分点も入れられるように」）
    q("#kk-ox").addEventListener("input", e => {
      const t = e.target.closest("input[data-part]"); if (!t) return;
      const i = +t.dataset.part, v = Math.min(Math.max(0, Math.floor(+t.value || 0)), E.items[i][2] - 1);
      if (v > 0) S.part[i] = v; else delete S.part[i];
      if (t.value !== "" && +t.value !== v) t.value = v || "";
      save(); drawQScores(); drawMini(); drawReport();
    });
    q("#kk-onlyprev").addEventListener("change", () => { drawOX(); drawReport(); });

    // ------------------------------------------------ 正解を見る（2026-12-21 利用者の要望「正誤入力画面で、解答の確認も同時にできるように」）
    // 2025・2026 の本試験は、センターの許諾を得て置いた正解表（jikosaiten/answers/<試験id>.json）を、欄ごとに出す。
    // それ以外は、正解の PDF を欄の上に出す。正解表が読めないときも、黙って PDF にする
    const ANS_CACHE = {};
    let VPDF = null;   // 解く画面に出す問題の PDF {url, host}
    let ANS_INDEX = null;
    const ansUrl = name => { try { return new URL("../jikosaiten/answers/" + name, SELF_SRC || location.href).href; } catch (e) { return null; } };
    const fetchJson = u => u ? fetch(u, {cache: "no-cache"}).then(r => r.ok ? r.json() : Promise.reject(new Error("no"))) : Promise.reject(new Error("no"));
    function startAnswers(id) {
      if (id in ANS_CACHE) { ANS = {id, data: ANS_CACHE[id]}; return; }
      ANS = {id, loading: true, data: null};
      const done = d => {
        ANS_CACHE[id] = d || null;
        if (E && E.id === id) { ANS = {id, data: d || null}; const y = window.scrollY; drawAnsBox(); drawOX(); window.scrollTo(0, y); }
      };
      if (!ANS_INDEX) ANS_INDEX = fetchJson(ansUrl("index.json")).catch(() => null);
      ANS_INDEX.then(idx => idx && (idx.exams || []).some(e => e.id === id) ? fetchJson(ansUrl(id + ".json")) : null).catch(() => null).then(done);
    }
    // 欄と 1 対 1 に合うときだけ、欄ごとに出す
    function ansUsable() {
      const A = ANS && ANS.id === E.id ? ANS.data : null;
      return !!(A && A.itemsMatch === true && Array.isArray(A.units) && A.units.length === E.items.length && A.units.every((u, i) => u.q === E.items[i][0]));
    }
    function ansMode() {
      if (SEC || WB) return "none";
      if (ANS && ANS.id === E.id && ANS.loading) return "wait";
      if (ansUsable()) return "json";
      return ANSPDF ? "pdf" : "none";
    }
    function ansRow(i) {
      const u = ANS.data.units[i]; if (!u || !Array.isArray(u.keys) || !Array.isArray(u.ans)) return "";
      const sym = u.keys.some(k => /^\d+-\S/.test(k));
      const one = a => a === "-" ? "−" : esc(a === undefined ? "" : a);
      const body = arr => sym
        ? u.keys.map((k, j) => `<span class="kk-asym">${esc(k.replace(/^\d+-/, ""))}</span> <b>${one(arr[j])}</b>`).join(" ")
        : "<b>" + arr.map(one).join(" ") + "</b>";
      const alts = (u.ok || []).filter(a => Array.isArray(a) && a.join("|") !== u.ans.join("|"));
      const star = [u.partial || u.alt ? "部分点あり" : "", u.req ? `${u.req.map(k => k.replace(/^\d+-/, "")).join("・")}が正解のときだけ点` : ""].filter(Boolean).join("。");
      return `<div class="kk-ans">${sym ? "" : '<span class="kk-alab">正解</span> '}${body(u.ans)}` +
        (u.mode === "set" ? ` <span class="kk-faint">（順不同）</span>` : "") +
        alts.map(a => ` <span class="kk-faint">又は</span> ${body(a)}`).join("") +
        (star ? ` <span class="kk-astar" title="${esc(star)}" aria-label="${esc(star)}">＊</span>` : "") + `</div>`;
    }
    function drawAnsBox() {
      const mode = ansMode(), on = store.get("showAns") === "1", box = q("#kk-ansbox");
      q("#kk-showans-wrap").hidden = !(mode === "json" || mode === "pdf" || (mode === "wait" && !!ANSPDF));
      q("#kk-showans").checked = on;
      const pa = pickAvail();
      q("#kk-pickon-wrap").hidden = !pa; q("#kk-pickon").checked = pickOn(); q("#kk-pickhelp").hidden = !(pa && pickOn());
      const sig = E.id + "|" + mode + "|" + on;
      if (box.dataset.sig === sig) return;
      box.dataset.sig = sig;
      let h = "";
      if (on && mode === "json") {
        h = ANS.data.units.some(u => u.partial || u.req || u.alt) ? `<p class="kk-faint">＊は条件つきの点です（部分点がある、または別の欄が正解のときだけ点）。印に触れると説明が出ます。</p>` : "";
      } else if (on && mode === "pdf") {
        const u = esc(ANSPDF.url);
        h = (ANSPDF.embed ? `<div class="kk-ansframe"><iframe src="${u}" title="正解（PDF）" loading="lazy"></iframe></div>` : "") +
          `<p class="kk-faint">${ANSPDF.embed ? "" : "この正解は、別のタブで開きます。"}<a class="kk-btn kk-btn-secondary" href="${u}" target="_blank" rel="noopener">正解（PDF）を別のタブで開く</a>` +
          (ANSPDF.embed ? `<br>スマホでは別のタブで開くほうが見やすいです。` : "") + `</p>`;
      }
      box.innerHTML = h; box.hidden = !h;
    }
    q("#kk-showans").addEventListener("change", e => {
      store.set("showAns", e.target.checked ? "1" : "");
      const y = window.scrollY; drawAnsBox(); drawOX(); window.scrollTo(0, y);
    });

    // ------------------------------------------------ マークシートの写真から（手持ちのAIで ○× のコードを作ってもらう）
    // 写真と正解表の照らし合わせは、AI に正解表と写真を渡してやってもらう（2025・2026 の本試験は、上の「正解を出す」でも見られる）。ここでは採点の単位の並びと、返ってきたコードの読み取りだけ
    const qsOf = () => [...new Set(E.items.map(it => it[0]))].sort((a, b) => a - b);
    function aiPrompt() {
      if (SEC) {
        return [
          "共通テスト形式の問題集の自己採点を手伝ってください。",
          `問題：${E.title}`,
          "添付した「解答用紙（マークシート）の写真」と「問題集の解答・配点」を照らし合わせて、大問ごとの点数を出してください。",
          "- 解いていない大問（選ばなかった選択問題など）は書かないでください。",
          "- 読み取れないマークがあったら、その大問の行の最後に「（読めない所あり）」と書いてください。",
          "進め方：まず、読み取ったマークを解答番号ごとに書き出し（私が見て確かめます）、次に解答と照らし合わせ、最後に次の形のコードを書いてください（「KAKOMON」の行から下には、コード以外を書かないでください）。「点数/配点」の形です。",
          "",
          `KAKOMON ${E.id}`,
          ...E.qs.map(x => `${x[0]}: 点数/配点`),
        ].join("\n");
      }
      const lines = qsOf().map(qn => {
        const labs = E.items.filter(it => it[0] === qn).map(it => it[1]);
        return `第${qn}問（${labs.length}個）：${labs.join(" / ")}`;
      });
      return [
        "共通テストの自己採点を手伝ってください。",
        `試験：${E.title}`,
        "添付した「マークシート（解答用紙）の写真」と「正解表」を照らし合わせて、下の「採点の単位」ごとに、正解なら o、不正解なら x を付けてください。",
        "- 「ア–ウ」「12–13」のように、いくつかの解答をまとめた単位は、全部合っていれば o、1つでも違えば x にしてください。",
        "- 「（AとB・順不同）」と書いた単位は、AとBの答えが入れかわっていても正解として、1つずつ o / x を付けてください。",
        "- 解いていない大問（選ばなかった選択問題など）と、読み取れないマークは - にしてください。",
        "- 大問ごとに、書いてある個数と同じ数の文字にしてください。",
        "進め方：",
        "1. まず、マークシートから読み取ったマークの番号（または記号）を、解答番号ごとに書き出してください（私が見て確かめます）。読み取りに自信がない所には「？」を付けてください。",
        "2. 次に、正解表と照らし合わせてください。",
        "3. 最後に、次の形のコードを書いてください（「KAKOMON」の行から下には、コード以外を書かないでください）。",
        "",
        `KAKOMON ${E.id}`,
        ...qsOf().map(qn => `${qn}: ${"?".repeat(E.items.filter(it => it[0] === qn).length)}`),
        "",
        "採点の単位（この順番で並べてください）：",
        ...lines,
      ].join("\n");
    }
    const OX = {"o": "o", "O": "o", "○": "o", "〇": "o", "◯": "o", "⭕": "o", "x": "x", "X": "x", "×": "x", "✕": "x", "✗": "x", "❌": "x",
                "-": "-", "ー": "-", "－": "-", "—": "-", "_": "-", "?": "-"};
    // 返ってきたコード → {q: 文字の並び}（大問の番号がないときは、全部を1つの並びとして "all"）
    function readCode(text) {
      let t = String(text || "").normalize("NFKC");
      const last = t.lastIndexOf("KAKOMON");
      if (last >= 0) t = t.slice(last);   // AI が先に書き出した「読み取ったマーク」は読まない
      const m = /KAKOMON\s+(\S+)/.exec(t);
      const out = {id: m ? m[1] : null, rows: {}};
      t.split(/\r?\n/).forEach(line => {
        const r = /^\s*(?:第)?(\d{1,2})\s*(?:問)?\s*[:：]\s*(.+)$/.exec(line);
        if (r) out.rows[+r[1]] = r[2];
      });
      if (!Object.keys(out.rows).length) out.rows.all = t.replace(/KAKOMON\s+\S+/, "");
      return out;
    }
    function applyCode(text) {
      const c = readCode(text);
      if (c.id && c.id !== E.id) return `このコードは別の試験（${c.id}）のものです。いま開いているのは ${E.id} です。`;
      if (SEC) {
        let n = 0;
        for (const [k, v] of Object.entries(c.rows)) {
          const qn = +k, r = /(\d+)\s*(?:\/\s*(\d+))?/.exec(v);
          if (!qn || !r || !(qn in QMAX)) continue;
          const mx = r[2] ? Math.min(+r[2], E.full) : QMAX[qn];
          if (mx) { QMAX[qn] = mx; S.wbMax[qn] = mx; }
          S.wbScore[qn] = Math.min(+r[1], mx || E.full);
          if (E.optional.includes(qn) && !S.sel.includes(qn) && S.sel.length < E.pick) S.sel.push(qn);
          n++;
        }
        if (!n) return "コードから大問ごとの点数を読み取れませんでした。「1: 15/15」のような行があるか確かめてください。";
        save(); drawAll();
        return `${n}問分の点数を入れました。`;
      }
      const sym = str => [...String(str).replace(/\s+/g, "")].map(ch => OX[ch]).filter(Boolean);
      const qs = qsOf(), byQ = {};
      if (c.rows.all !== undefined) {
        const all = sym(c.rows.all);
        if (all.length !== E.items.length) return `○×の数が合いません（コードは${all.length}個、この試験は${E.items.length}個）。大問ごとに「1: ooxo…」の形で貼ってください。`;
        let k = 0;
        qs.forEach(qn => { byQ[qn] = all.slice(k, k += E.items.filter(it => it[0] === qn).length); });
      } else {
        const bad = [];
        qs.forEach(qn => {
          if (c.rows[qn] === undefined) return;
          const need = E.items.filter(it => it[0] === qn).length, got = sym(c.rows[qn]);
          if (got.length !== need) bad.push(`第${qn}問（コード${got.length}個／正しくは${need}個）`);
          else byQ[qn] = got;
        });
        if (bad.length) return `○×の数が合わない大問があります：${bad.join("、")}。AI にもう一度頼むか、その行を直してください。`;
        if (!Object.keys(byQ).length) return "コードから ○× を読み取れませんでした。「1: ooxo…」のような行があるか確かめてください。";
      }
      let n = 0;
      qs.forEach(qn => {
        if (!byQ[qn]) return;
        const idx = E.items.map((it, i) => [it, i]).filter(([it]) => it[0] === qn).map(([, i]) => i);
        idx.forEach((i, j) => {
          const v = byQ[qn][j];
          if (v === "o" || v === "x") { S.marks[i] = v; n++; } else delete S.marks[i];
          if (S.marks[i] !== "x") delete S.why[i];
          if (S.marks[i] !== "o") delete S.luck[i];
          delete S.auto[i]; delete S.part[i];
        });
        // 選択問題：○× がついた大問を、選んだ大問にする
        if (E.optional.includes(qn) && byQ[qn].some(v => v !== "-") && !S.sel.includes(qn)) {
          S.sel.push(qn);
          if (S.sel.length > E.pick) S.sel = S.sel.slice(-E.pick);
        }
      });
      save(); drawAll();
      return `${n}か所に ○× を入れました。× の所は、落とした理由を選んでおくと、あとで役に立ちます。`;
    }
    async function copyText(t) {
      try { await navigator.clipboard.writeText(t); return true; }
      catch (e) {
        const ta = document.createElement("textarea"); ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        let ok = false; try { ok = document.execCommand("copy"); } catch (e2) {}
        ta.remove(); return ok;
      }
    }
    q("#kk-aicopy").addEventListener("click", async () => {
      const ok = await copyText(aiPrompt());
      q("#kk-aicopied").textContent = ok ? "　コピーしました" : "　コピーできませんでした（下の欄の例を参考に、AIに頼んでください）";
    });
    q("#kk-aiapply").addEventListener("click", () => {
      const msg = applyCode(q("#kk-aicode").value);
      q("#kk-aimsg").textContent = "　" + msg;
    });

    // ------------------------------------------------ 成績
    function result() {
      const per = chosen().map(n => ({q: n, ...qScore(n), max: QMAX[n], avg: E.qs[n - 1][3], name: E.qs[n - 1][1], ms: spent(n), goal: S.goals[n]}));
      // groups：大問をまとめて計ったときだけ。まとめた大問の per の ms は 0 のまま（ほかのファイルが per.ms を読む）
      const groups = S.groups ? S.groups.map(g => ({qs: g.slice(), ms: Math.round(spent(gKey(g))), goal: gGoalOf(g)})) : null;
      return {per, groups, total: per.reduce((a, r) => a + r.got, 0), done: per.reduce((a, r) => a + r.done, 0), all: per.reduce((a, r) => a + r.all, 0)};
    }
    // まとめて計った大問の、表に出す形（組の最初の行に時間、ほかの行は「上とまとめて」）。大問ごとに計った分があれば、そのまま大問ごとに出す
    function groupInfo() {
      const m = {};
      (S.groups || []).forEach(g => {
        if (g.length < 2) return;
        const gm = spent(gKey(g));
        if (!(gm > 0 || g.every(n => spent(n) === 0))) return;
        g.forEach((n, i) => { m[n] = {first: i === 0, label: gLabel(g), ms: gm, goal: gGoalOf(g)}; });
      });
      return m;
    }
    function rankOf(x) {
      const higher = E.dist.slice(Math.floor(x) + 1).reduce((a, v) => a + v, 0);
      return {rank: higher + 1, top: higher / E.n * 100, same: E.dist[Math.floor(x)] || 0};
    }
    // 大問ごと（配点がわかっていて、全部採点した／入れた大問）
    const secsOf = R => R.per.filter(r => r.max && (SEC ? r.done : r.done === r.all)).map(r => ({q: r.q, score: r.got, max: r.max}));
    // 点数集計（このサイトの利用者）の中での位置。全国の平均点がある試験は、偏差値だけ全国で出す
    function siteReport(R) {
      if (!WBS || !WBS.stats || !window.HoshitobuLink || !E.survey) return null;
      const rp = window.HoshitobuLink.report(WBS.stats, window.NATIONAL_STATS || {}, E.survey.subject, E.survey.book, E.survey.round || null, R.total, secsOf(R));
      if (NAT()) { rp.natDev = dev(R.total, E.mean, E.sd); rp.natMean = E.mean; rp.natKind = "全国"; }
      return rp;
    }
    // 全国の中の位置。公表の無い回は予想（zenkoku-ichi.js）。出せない回は null
    const ichi = v => !NATR && E.survey && window.HSICHI ? window.HSICHI(E.survey.subject, E.survey.book, E.survey.round || null, v, E.full) : null;
    const siteTxt = rp => `このサイトでは ${rp.of || rp.n}人中 ${rp.rank}位。${rp.natMean !== null && rp.natMean !== undefined ? window.HSICHI ? window.HSICHI.sa(rp.siteMean, rp.natMean, E.full, !NAT()) : "" : ""}`;
    const devNow = (R, rp) => NAT() ? dev(R.total, E.mean, E.sd) : rp && rp.natDev !== null && rp.natDev !== undefined ? rp.natDev : null;
    function siteWhy() {
      if (!E.survey) return E.own ? "自分で足した問題集は、ほかの人と比べません" : "点数集計の対象外です";
      if (!WBS || WBS.loading) return "点数集計を読み込み中…";
      if (WBS.error) return "点数集計を読み込めませんでした";
      return `${WB ? "この問題集・回" : "この試験・科目"}の記録が${(WBS.stats && WBS.stats.minN) || 3}人以上になると出ます`;
    }
    const doneWord = () => SEC ? "入力" : "採点";
    function drawMini() {
      const R = result(), on = R.done > 0;
      q("#kk-miniscore").innerHTML = `${on ? R.total : "—"}<small> / ${E.full}</small>`;
      q("#kk-minirest").textContent = R.done < R.all ? `未${doneWord()} ${R.all - R.done}` : `${doneWord()}おわり`;
      if (NATR) {
        q("#kk-miniavg").textContent = on ? `平均との差 ${R.total >= E.mean ? "+" : ""}${(R.total - E.mean).toFixed(1)}` : `全国平均 ${E.mean}`;
        q("#kk-minidev").textContent = on ? dev(R.total, E.mean, E.sd).toFixed(1) : "—";
        q("#kk-minitop").textContent = on ? topTxt(rankOf(R.total).top) : "—";
        return;
      }
      const rp = siteReport(R), d = devNow(R, rp);
      q("#kk-miniavg").textContent = NAT() ? (on ? `全国平均との差 ${R.total >= E.mean ? "+" : ""}${(R.total - E.mean).toFixed(1)}` : `全国平均 ${E.mean}`)
        : rp && rp.ok ? `サイト平均 ${rp.siteMean.toFixed(1)}` : "";
      q("#kk-minidev").textContent = on && d !== null ? d.toFixed(1) : "—";
      const zi = on && ichi(R.total); q("#kk-minitop").textContent = zi ? zi.text : on && !ichi(0) && rp && rp.ok ? `${rp.rank}位` : "—";
    }
    function drawPeer() {
      if (!NATR) return;   // 全国の順位がない試験は、drawReport で点数集計の数字を出す
      const v = q("#kk-peer"), sub = q("#kk-peersub");
      v.textContent = "—";
      if (!PEERS) { sub.textContent = "読み込み中…"; return; }
      if (PEERS.examId !== E.id) return;
      q("#kk-peerlabel").textContent = PEERS.label || "仲間の中での偏差値";
      if (PEERS.error) { sub.textContent = "読み込めませんでした"; return; }
      // scores（一人ずつの点数）か stats（人数・平均・標準偏差だけ）のどちらかで受け取る
      if (!PEERS.scores && !PEERS.stats) { sub.textContent = PEERS.empty || "この年度は対象外です"; return; }
      const xs = PEERS.scores || [];
      const n = PEERS.stats ? PEERS.stats.n : xs.length, minN = Math.max(3, PEERS.minN || 3);
      if (n < minN) { sub.textContent = (PEERS.fewText ? PEERS.fewText(n) : `記録 ${n}人`) + `（${minN}人から）`; return; }
      const m = PEERS.stats ? PEERS.stats.mean : xs.reduce((a, x) => a + x, 0) / n;
      const sd = PEERS.stats ? PEERS.stats.sd : Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / n);
      if (!(sd > 0)) { sub.textContent = `${n}人（点数がそろいすぎて出せません）`; return; }
      const R = result();
      v.textContent = R.done ? dev(R.total, m, sd).toFixed(1) : "—";
      sub.textContent = `${n}人・平均 ${m.toFixed(1)}点`;
    }
    function bar(label, sub, parts, max, val, cls) {
      const seg = parts.map(([w, c]) => `<span class="${c}" style="width:${max ? w / max * 100 : 0}%"></span>`).join("");
      return `<div class="kk-brow ${cls || ""}"><div class="kk-bname">${label}${sub ? `<small>${sub}</small>` : ""}</div>` +
        `<div class="kk-btrack">${seg}</div><div class="kk-bval">${val}</div></div>`;
    }
    // 大問ごとの比べる相手：全国平均（センターの公表）、なければこのサイトの人の得点率
    const hasNatQ = () => E.qs.some(x => x[3] !== null && x[3] !== undefined);
    const siteRate = (rp, n) => rp && rp.cell && rp.cell.sections ? ((rp.cell.sections.find(c => c.q === n) || {}).rate ?? null) : null;
    const refPct = (rp, r) => r.avg !== null && r.avg !== undefined ? (r.max ? r.avg / r.max * 100 : null) : siteRate(rp, r.q);
    // ---- 目標点・目標時間：点数集計に集まった、目標の学力帯の人の大問ごとの平均点と平均時間（点数を送った人にだけ見せる）
    let TARGET_BAND = null;   // 選んだ学力帯（ラベル）。null なら自動（自分の1つ上）
    function targetInfo() {
      const L = window.HoshitobuLink;
      if (!L || !E.survey) return {msg: E.own ? "自分で足した問題集は、同じ本を解いた人の数字がないので、目標点・目標時間は出ません。" : "点数集計の対象外の試験です。"};
      if (!WBS || WBS.loading) return {msg: "点数集計を読み込み中…"};
      if (WBS.error) return {msg: "点数集計を読み込めませんでした。"};
      if (!L.hasSent(E.survey.subject, E.survey.book, E.survey.round || null)) {
        return {msg: "この試験の点数を点数集計に送ると、目標の学力帯の人の大問ごとの点数と時間が出ます。"};
      }
      const cell = siteCell(), bs = cell && cell.bandSections;
      if (!bs) return {msg: "大問ごとの点数を送った人が3人以上になると出ます。"};
      const ready = bs.filter(b => b.band && b.sections);
      const labels = bs.map(b => b.band).filter(Boolean);
      // 自分の学力帯の1つ上（「わからない」や未設定なら、全員の平均）
      const prof = L.profile(), BAND_IDS = ["lt50", "50_55", "55_60", "60_65", "65_70", "70up"];
      const mineIdx = BAND_IDS.indexOf(prof.band);
      const auto = mineIdx >= 0 ? labels[Math.min(mineIdx + 1, 5)] : null;
      const want = TARGET_BAND !== null ? TARGET_BAND : auto;
      const pick = bs.find(b => b.band === want && b.sections) || bs[0];
      return {bs, ready, pick, want, auto, labels};
    }
    // 目標時間：8割以上取れた人の平均（min80）、なければ全員の平均（min、all: true）
    const targetMin = c => c && c.min80 !== null && c.min80 !== undefined ? {v: c.min80, all: false}
      : c && c.min !== null && c.min !== undefined ? {v: c.min, all: true} : null;
    function drawTarget() {
      const t = targetInfo(), sec = q("#kk-targetsec");
      q("#kk-targetpick").hidden = !t.pick;
      if (!t.pick) { q("#kk-targetnote").textContent = t.msg; q("#kk-targettable").innerHTML = ""; return; }
      const sel = q("#kk-targetband");
      const opts = [["", "全員の平均"], ...t.bs.filter(b => b.band).map(b => [b.band, b.band + (b.sections ? "" : "（人数が少なく出せません）")])];
      sel.innerHTML = opts.map(([v, lab]) => `<option value="${esc(v)}"${(t.pick.band || "") === v ? " selected" : ""}${v && !t.bs.find(b => b.band === v).sections ? " disabled" : ""}>${esc(lab)}</option>`).join("");
      const who = t.pick.band ? `学力帯「${t.pick.band}」の人（${t.pick.n}人）` : `大問ごとを送った全員（${t.pick.n}人）`;
      q("#kk-targetnote").textContent = (t.want && t.pick.band !== t.want ? `「${t.want}」の人はまだ少ないため、` : "") +
        `${who}の大問ごとの平均です。` + (t.auto && TARGET_BAND === null ? "（あなたの学力帯の1つ上）" : "");
      const R = result(), GI = groupInfo();
      let sumT = 0, sumMine = 0, any = false;
      const rows = R.per.map(r => {
        const c = t.pick.sections.find(x => x.q === r.q) || {};
        const tPts = c.rate !== null && c.rate !== undefined && r.max ? r.max * c.rate / 100 : null;
        if (tPts !== null) { sumT += tPts; any = true; }
        sumMine += r.got;
        const gap = tPts === null || !r.done ? "" : r.got >= tPts ? '<span class="kk-up">目標に届いた</span>' : `<span class="kk-down">あと ${(tPts - r.got).toFixed(1)}点</span>`;
        const tm = targetMin(c), gi = GI[r.q];
        return `<tr><td><b>第${r.q}問</b></td><td class="r">${r.done ? r.got : "—"} / ${r.max || "?"}</td><td class="r">${tPts === null ? "—" : tPts.toFixed(1)}</td><td>${gap}</td>` +
          `<td class="r">${gi ? (gi.first ? `<span class="kk-faint">${gi.label}で</span> ${qTime(gi.ms, totalMs() > 0)}` : '<span class="kk-faint">（上とまとめて）</span>') : qTime(r.ms, totalMs() > 0)}</td><td class="r">${tm === null ? "—" : Math.round(tm.v) + "分" + (tm.all ? '<span class="kk-faint">＊</span>' : "")}</td></tr>`;
      }).join("");
      q("#kk-targetnote").textContent += "目標時間は8割以上取れた人の平均（＊は全員の平均）。";
      q("#kk-targettable").innerHTML = `<thead><tr><th>大問</th><th class="r">あなた</th><th class="r">目標点</th><th></th><th class="r">あなたの時間</th><th class="r">目標時間</th></tr></thead><tbody>${rows}` +
        `<tr class="kk-total"><td>合計</td><td class="r">${sumMine}</td><td class="r">${any ? sumT.toFixed(1) : "—"}</td><td></td><td class="r">${fmt(totalMs())}</td><td></td></tr></tbody>`;
    }
    q("#kk-targetband").addEventListener("change", e => { TARGET_BAND = e.target.value || ""; drawTarget(); });
    q("#kk-targetuse").addEventListener("click", () => {
      const t = targetInfo(); if (!t.pick) return;
      let n = 0;
      t.pick.sections.forEach(c => { const tm = targetMin(c); if (tm && c.q in S.goals) { S.goals[c.q] = Math.max(1, Math.round(tm.v)); n++; } });
      save(); drawTimer(); drawReport();
      drawGoalNote(n ? `目標の学力帯の人の時間から、${n}問分の目安を作りました。` : "目標時間の出ている大問がありませんでした。");
    });

    // まぐれの欄（○ にして「まぐれ」を付けた、選んだ大問の設問）の番号
    const luckItems = () => SEC ? [] : E.items.map((it, i) => i).filter(i => S.marks[i] === "o" && S.luck[i] && chosen().includes(E.items[i][0]));
    function drawReport() {
      const R = result(), on = R.done > 0;
      q("#kk-aisec").hidden = !(AI_ON && on && host.kind === "public");
      const adj = (adjOf(E) || {}).text || "";
      q("#kk-adjnote").textContent = adj; q("#kk-adjnote").hidden = !adj;
      const rp = NATR ? null : siteReport(R);
      q("#kk-repnote").textContent = !on ? (SEC ? "大問ごとの点数を入れると、ここに出ます" : "○× をつけると、ここに出ます")
        : R.done < R.all ? `未${doneWord()} ${R.all - R.done}${SEC ? "問" : "個"}` : (SEC ? "全部の大問を入れました" : "全部の欄を採点しました");
      q("#kk-score").innerHTML = `${on ? R.total : "—"}<small> / ${E.full}</small>`;
      if (!NATR) {
        const d = devNow(R, rp);
        q("#kk-scoresub").textContent = NAT() ? `全国平均 ${E.mean}点` + (on ? `（${R.total >= E.mean ? "+" : ""}${(R.total - E.mean).toFixed(1)}）` : "")
          : rp && rp.ok ? `このサイトの平均 ${rp.siteMean.toFixed(1)}点` : "";
        q("#kk-dev").textContent = on && d !== null ? d.toFixed(1) : "—";
        q("#kk-devsub").textContent = NAT() ? `平均 ${E.mean}点・標準偏差 ${E.sd}`
          : rp && rp.natDev !== null ? "このサイトの人の本試の位置から換算"
          : rp && rp.anchor ? `本試の記録 ${window.HoshitobuLink.ANCHOR_MIN}人分から出ます（いま${rp.anchor.n}人分）` : "";
        const zi = ichi(R.total);
        q("#kk-rank").textContent = on && zi ? "上位 " + zi.text : on && rp && rp.ok ? `${rp.rank}位` : "—";
        q("#kk-ranksub").textContent = rp && rp.ok ? (on ? siteTxt(rp) : "") : zi ? "" : siteWhy();
        q("#kk-peer").textContent = on && rp && rp.ok && rp.siteDev !== null ? rp.siteDev.toFixed(1) : "—";
        q("#kk-peersub").textContent = rp && rp.ok ? `${rp.n}人・平均 ${rp.siteMean.toFixed(1)}点` : "";
      } else {
        q("#kk-scoresub").textContent = `全国平均 ${E.mean}点` + (on ? `（${R.total >= E.mean ? "+" : ""}${(R.total - E.mean).toFixed(1)}）` : "");
        q("#kk-dev").textContent = on ? dev(R.total, E.mean, E.sd).toFixed(1) : "—";
        q("#kk-devsub").textContent = `平均 ${E.mean}点・標準偏差 ${E.sd}`;
        if (on) {
          const k = rankOf(R.total);
          q("#kk-rank").textContent = "上位 " + topTxt(k.top);
          q("#kk-ranksub").textContent = `${comma(E.n)}人中 ${comma(k.rank)}位（同点 ${comma(k.same)}人）`;
        } else { q("#kk-rank").textContent = "—"; q("#kk-ranksub").textContent = `受験者 ${comma(E.n)}人`; }
        drawPeer();
      }
      const natQ = hasNatQ();
      // 解説動画：全問解説の動画のある試験（数学・理科の本試験）だけ、大問の名前の下に「解説（m:ssから）」を出す。
      // 数学IAは中問（〔1〕〔2〕）ごと。得点率7割未満の大問は目立たせ、満点の大問は控えめに。表は横に動くので、右端の列にはしない
      const hms = s => s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      const vidOf = r => {
        const url = (E.videos || {})[r.q];
        if (!url) return "";
        const rate = r.done && r.max ? r.got / r.max : null;
        const cls = rate === null ? "" : rate < 0.7 ? " is-weak" : rate >= 1 ? " is-full" : "";
        const chs = (E.chapters || {})[r.q];
        const a = (href, label) => `<a class="kk-vid${cls}" href="${esc(href)}" target="_blank" rel="noopener">${label}</a>`;
        if (!chs || !E.vid) return `<div class="kk-qvid">${a(url, "▶ 解説動画")}</div>`;
        const at = s => `https://www.youtube.com/watch?v=${E.vid}` + (s ? `&t=${s}s` : "");
        return `<div class="kk-qvid">` + chs.map(c => a(at(c[0]), `▶ 解説${esc(c[1] || "")}<span class="kk-nw">（${hms(c[0])}から）</span>`)).join("") + `</div>`;
      };
      const weak = on ? R.per.filter(r => r.done && r.max && r.got / r.max < 0.7 && (E.videos || {})[r.q]) : [];
      const refTxt = r => natQ ? (r.avg === null || r.avg === undefined ? "—" : r.avg.toFixed(1)) : (siteRate(rp, r.q) === null ? "—" : siteRate(rp, r.q).toFixed(1) + "%");

      // 前回
      const prev = lastRec(), pv = q("#kk-prev");
      pv.hidden = !prev;
      if (prev) {
        const px = Object.keys(prev.marks || {}).filter(i => prev.marks[i] === "x").map(Number);
        const pl = Object.keys(prev.luck || {}).filter(i => prev.luck[i] && (prev.marks || {})[i] === "o").map(Number);   // 前回のまぐれ
        const pa = [...px, ...pl];
        if (q("#kk-onlyprev").checked && pa.length) {
          // 解き直しの集計：× とまぐれを合わせて数える。まぐれは、今回 ○ でまぐれを付けていなければ、取れた所に数える
          const fixed = pa.filter(i => S.marks[i] === "o" && !(pl.includes(i) && S.luck[i]));
          const gain = fixed.filter(i => px.includes(i)).reduce((a, i) => a + E.items[i][2], 0);
          pv.innerHTML = `解き直し：前回（${md(prev.at)}）${pl.length ? "× かまぐれだった" : "× だった"} <b>${pa.length}か所</b>のうち、<span class="kk-up">${fixed.length}か所が ○</span>` + (px.length ? `（+${gain}点ぶん）` : "");
        } else {
          const d = on ? R.total - prev.total : null;
          pv.innerHTML = `前回（${md(prev.at)}）<b>${prev.total}点</b>・${fmt(prev.ms)}` +
            (d === null ? "" : `　→　今回 <b>${R.total}点</b>（<span class="${d >= 0 ? "kk-up" : "kk-down"}">${d >= 0 ? "+" : ""}${d}</span>）`);
        }
      }

      // 大問ごと
      const GI = groupInfo();
      q("#kk-qtable").innerHTML = `<thead><tr><th>大問</th><th style="width:34%">点数</th><th class="r"></th><th class="r">${natQ ? "全国平均" : "みんなの得点率"}</th>` +
        (prev ? `<th class="r">前回</th>` : "") + `<th class="r">時間 / 目安</th></tr></thead><tbody>` +
        R.per.map(r => {
          const p = prev && prev.per ? prev.per.find(x => x.q === r.q) : null;
          const ref = refPct(rp, r);
          return `<tr><td><b>第${r.q}問</b><div class="kk-faint">${esc(r.name)}</div>${vidOf(r)}</td>` +
            `<td><div class="kk-sbar"><i style="width:${r.done && r.max ? r.got / r.max * 100 : 0}%"></i>${ref === null ? "" : `<b style="left:calc(${ref}% - 1px)"></b>`}</div></td>` +
            `<td class="r"><b>${r.done ? r.got : "—"}</b> / ${r.max || "?"}</td><td class="r">${refTxt(r)}</td>` +
            (prev ? `<td class="r">${p ? p.got : "—"}</td>` : "") +
            (GI[r.q] ? (GI[r.q].first ? `<td class="r ${GI[r.q].ms > GI[r.q].goal * 60000 ? "kk-over" : ""}"><span class="kk-faint">${GI[r.q].label}で</span> ${qTime(GI[r.q].ms, totalMs() > 0)} / ${GI[r.q].goal}分</td>` : `<td class="r kk-faint">（上とまとめて）</td>`)
              : `<td class="r ${r.ms > r.goal * 60000 ? "kk-over" : ""}">${qTime(r.ms, totalMs() > 0)} / ${r.goal}分</td>`) + `</tr>`;
        }).join("") +
        `<tr class="kk-total"><td>合計</td><td></td><td class="r">${on ? R.total : "—"} / ${E.full}</td><td class="r">${natQ || NAT() ? (E.mean ?? "—") : (rp && rp.ok ? rp.siteMean.toFixed(1) : "—")}</td>` +
        (prev ? `<td class="r">${prev.total}</td>` : "") + `<td class="r">${fmt(totalMs())} / ${E.minutes}分</td></tr></tbody>`;
      // 7割に届かなかった大問は、表の上にも並べる（解説動画のその大問の始まりへ）
      // 採点したら、この試験の問題と解説を並べて見るページを、成績表の上の帯で出す。× とまぐれの所へは、番号から直接とべる
      const nb = hasNarabe(E.id) ? NARABE + encodeURIComponent(E.id) : "", nbq = {};
      if (nb) E.items.forEach((it, i) => { if (chosen().includes(it[0]) && (S.marks[i] === "x" || (S.marks[i] === "o" && S.luck[i]))) (nbq[it[0]] = nbq[it[0]] || []).push(it[1]); });
      // 国語（2024年からの本試験）は、問題冊子に重ねて見るページへ
      const ks = /^(202[4-6])-honshi-kokugo$/.exec(E.id);
      q("#kk-pdfbanner").hidden = !nb && !ks;
      q("#kk-pdfbanner").innerHTML = nb ? `<div class="kk-pb-txt"><b>問題と解説を並べて見る</b><span>${Object.keys(nbq).length ? "まちがえた所の番号を押すと、その小問の問題と解説が並んで開きます。" : "小問を押すと、問題と解説が並んで開きます。"}</span></div>` +
        `<a class="kk-pb-go" href="${esc(nb)}">最初から見る</a>` +
        (Object.keys(nbq).length ? `<div class="kk-pb-q">` + Object.keys(nbq).map(k => `<div><span>第${k}問</span>` + nbq[k].map(l => `<a href="${esc(nb + "&q=" + k + "-" + encodeURIComponent(l.split(/[–・]/)[0]))}">${esc(l)}</a>`).join("") + `</div>`).join("") + `</div>` : "") : ks ? `<div class="kk-pb-txt"><b>国語の解説を、問題に重ねて見る</b><span>論理的文章と小説は、問題冊子の PDF に解説の線や印を重ねられます。ほかの設問は、解説の冊子のそのページを開けます。</span></div>` +
        `<a class="kk-pb-go" href="https://hoshitobu.github.io/hoshitobu-survey/kasane/#q${ks[1]}-1-2">重ねて見る</a>` : "";
      q("#kk-qreview").hidden = !weak.length;
      q("#kk-qreview").innerHTML = weak.length ? `<span class="kk-faint">7割に届かなかった大問の解説：</span>` +
        weak.map(r => { const c = ((E.chapters || {})[r.q] || [])[0]; return `<a href="${esc(c && E.vid ? `https://www.youtube.com/watch?v=${E.vid}` + (c[0] ? `&t=${c[0]}s` : "") : E.videos[r.q])}" target="_blank" rel="noopener">第${r.q}問${c ? `（${hms(c[0])}から）` : ""}</a>`; }).join("") : "";

      // 力の種類
      if (!q("#kk-stagesec").hidden) {
        const st = {};
        E.items.forEach((it, i) => {
          if (!chosen().includes(it[0]) || !it[4]) return;
          const t = st[it[4]] || (st[it[4]] = {pts: 0, got: 0, lost: 0});
          t.pts += it[2];
          if (S.marks[i] === "o") t.got += it[2];
          if (S.marks[i] === "x") { t.got += S.part[i] || 0; t.lost += it[2] - (S.part[i] || 0); }
        });
        const ks = Object.keys(STAGES).filter(k => st[k]);
        const maxLost = Math.max(0, ...ks.map(k => st[k].lost));
        q("#kk-stages").innerHTML = ks.map(k => {
          const t = st[k];
          return bar(k, STAGES[k], [[t.got, "is-got"], [t.lost, "is-lost"]], t.pts,
            `<b>${t.lost ? "−" + t.lost : "0"}</b> / ${t.pts}点`, t.lost && t.lost === maxLost ? "is-top" : "");
        }).join("") + `<div class="kk-legend"><span><i style="background:var(--kk-bar-soft)"></i>取れた点</span><span><i style="background:var(--kk-warn)"></i>落とした点</span><span>右：落とした点 / 配点</span></div>`;
      }

      // 落とした理由
      const now = {}, all = {};
      const add = (o, w, p) => { const k = w || "理由なし"; o[k] = (o[k] || 0) + p; };
      E.items.forEach((it, i) => { if (S.marks[i] === "x" && chosen().includes(it[0])) add(now, S.why[i], it[2] - (S.part[i] || 0)); });
      // これまでの記録は、同じ教科のまとまり（数学・理科・英語R…）だけ数える（選択肢が教科ごとにちがうため）
      const wg = whysOf();
      EXAMS.forEach(ex => { if (whyGroup(ex.sid) !== wg.g) return; (H[ex.id] || []).forEach(r => {
        if (!r.marks || r.at === S.savedAt) return;
        Object.keys(r.marks).forEach(i => { if (r.marks[i] === "x" && ex.items[i]) add(all, (r.why || {})[i], ex.items[i][2] - ((r.part || {})[i] || 0)); });
      }); });
      Object.keys(now).forEach(k => add(all, k === "理由なし" ? "" : k, now[k]));
      const rest = Object.keys(all).filter(k => k !== "理由なし" && !wg.base.includes(k)).sort((a, b) => all[b] - all[a]);
      const wk = [...wg.base, ...rest, "理由なし"].filter(k => now[k] || all[k]);
      const sumAll = Object.values(all).reduce((a, v) => a + v, 0);
      const maxAll = Math.max(0, ...wk.map(k => all[k] || 0));
      q("#kk-whys").innerHTML = wk.length ? wk.map(k => bar(esc(k), now[k] ? `今回 −${now[k]}点` : "今回 なし",
          [[all[k] || 0, "is-why"]], maxAll, `<b>−${all[k] || 0}</b>（${sumAll ? Math.round((all[k] || 0) / sumAll * 100) : 0}%）`)).join("")
        : `<p class="kk-muted">× をつけて理由を選ぶと、ここに出ます。</p>`;

      // 大問ごとに入れる試験：復習すべき大問（このサイトの人の得点率と比べる）
      q("#kk-misstitle").textContent = SEC ? "復習すべき大問" : "落とした所";
      q("#kk-missnote").textContent = SEC
        ? `このサイトの人の得点率より ${window.HoshitobuLink ? window.HoshitobuLink.GAP : 15}ポイント以上低い大問を、差の大きい順に出しています。`
        : `${natQ ? "全国" : "みんな"}の正答率が 70％以上なのに × だった所が、いちばん取り返しやすい所です。`;
      if (!SEC && natQ) { const a = document.createElement("a"); a.href = "shindan.html?s=" + encodeURIComponent(E.subject) + "#toreta"; a.textContent = "ほかの年度の分もまとめて見る（つまずき診断）"; q("#kk-missnote").append(a); }
      if (SEC) {
        const rv = rp && rp.review ? rp.review : [];
        q("#kk-miss").innerHTML = rv.length ? rv.map(r =>
          `<li class="${r.ref >= 60 ? "is-easy" : ""}"><b>第${r.q}問</b><span class="kk-faint">あなた ${r.mine.toFixed(1)}%</span>` +
          `${r.ref >= 60 ? '<span class="kk-tag">みんなが取れている所</span>' : ""}<span class="kk-mrate">${r.refKind || "みんな"} ${r.ref.toFixed(1)}%</span></li>`).join("")
          : `<li class="kk-muted" style="background:none;border:0;padding:0">${!on ? "大問ごとの点数を入れると出ます。" : rp && rp.cell && rp.cell.sections ? "みんなと比べて大きく落とした大問はありません。" : "点数集計で、この回の大問ごとの点数を送った人が3人以上になると出ます。"}</li>`;
      } else {
        // 落とした所（正答率の高い順）
        const miss = [];
        E.items.forEach((it, i) => { if (S.marks[i] === "x" && chosen().includes(it[0])) miss.push([it, S.why[i], rateOf(i)]); });
        miss.sort((a, b) => (b[2] ? b[2].v : -1) - (a[2] ? a[2].v : -1));
        q("#kk-miss").innerHTML = miss.length ? miss.map(([it, w, r]) =>
          `<li class="${r && r.v >= 70 ? "is-easy" : ""}"><b>第${it[0]}問 ${esc(it[1])}</b><span class="kk-faint">${it[2]}点${w ? "・" + esc(w) : ""}</span>` +
          `${r && r.v >= 70 ? '<span class="kk-tag">取り返しやすい</span>' : ""}<span class="kk-mrate">${r ? `${r.src} ${r.v.toFixed(1)}%` : "正答率なし"}</span></li>`).join("")
          : `<li class="kk-muted" style="background:none;border:0;padding:0">× をつけた欄は、まだありません。</li>`;
      }

      // まぐれで取れた所（SEC にはまぐれは無い）
      const lucks = luckItems();
      q("#kk-lucksec").hidden = SEC || !lucks.length;
      q("#kk-lucklist").innerHTML = lucks.map(i => { const it = E.items[i], r = rateOf(i);
        return `<li><b>第${it[0]}問 ${esc(it[1])}</b><span class="kk-faint">${it[2]}点</span><span class="kk-mrate">${r ? `${r.src} ${r.v.toFixed(1)}%` : "正答率なし"}</span></li>`; }).join("");

      drawTarget();
      // 記録ボタンの上の選択肢（スケジューラの学習時間など）
      const so = q("#kk-saveopts");
      const html = host.saveOptions ? host.saveOptions(E, Math.round(totalMs() / 60000)) : "";
      if (so.dataset.html !== html) {
        const prevChecked = so.querySelector("input") ? so.querySelector("input").checked : null;
        so.innerHTML = html; so.dataset.html = html;
        if (prevChecked !== null && so.querySelector("input")) so.querySelector("input").checked = prevChecked;
      }
    }

    // ------------------------------------------------ 記録
    // 記録のあとの知らせ：同じ文でも出し直したことが分かるよう、毎回短く出し直す。注意（先に○×を…）はシェイク（sitemap-nav.js の hsFx）
    function flash(msg, warn) {
      const f = q("#kk-flash"); f.hidden = false; f.classList.toggle("is-warn", !!warn); f.textContent = msg;
      if (window.hsFx) window.hsFx[warn ? "shake" : "pop"](f);
    }
    const needFirst = () => SEC ? "先に大問ごとの点数を入れてください。" : "先に ○× をつけてください。";
    q("#kk-save").addEventListener("click", async () => {
      commit();
      const R = result();
      if (!R.done) { flash(needFirst(), true); return; }
      const marks = {}, why = {};
      const rp = NATR ? null : siteReport(R);
      E.items.forEach((it, i) => { if (chosen().includes(it[0]) && S.marks[i]) { marks[i] = S.marks[i]; if (S.why[i]) why[i] = S.why[i]; } });
      // あとから開いた回（または記録した回）を直すときは、解いた日（at）を変えず、直した時刻を edited に入れる（2026-12-21 利用者の要望）
      const prevAt = S.savedAt && hist().some(r => r.at === S.savedAt) ? S.savedAt : null;
      const nowIso = new Date().toISOString(), at = prevAt || nowIso;
      const luck = {};
      if (!SEC) E.items.forEach((it, i) => { if (chosen().includes(it[0]) && S.marks[i] === "o" && S.luck[i]) luck[i] = 1; });
      // マークした値と詳しい理由のメモ（分析のページが読む。pick={i:["2","8"]}、memo={i:"文"}、部分点があるときだけ part={i:点}）
      const pick = {}, memo = {}, part = {};
      E.items.forEach((it, i) => {
        if (!chosen().includes(it[0])) return;
        const pp = S.pick[i]; if (Array.isArray(pp) && pp.some(Boolean)) pick[i] = pp.map(x => x || "");
        if (S.marks[i] && S.memo[i]) memo[i] = String(S.memo[i]).slice(0, MEMO_MAX);
        if (S.marks[i] === "x" && S.part[i]) part[i] = S.part[i];
      });
      const d = devNow(R, rp);
      const rec = {at, replaces: prevAt, total: R.total,
                   dev: d === null ? null : +d.toFixed(1),
                   top: NATR ? +rankOf(R.total).top.toFixed(2) : null,
                   ms: Math.round(totalMs()), sel: S.sel.slice().sort((a, b) => a - b),
                   per: R.per.map(r => ({q: r.q, got: r.got, max: r.max, name: r.name, ms: Math.round(r.ms), done: r.done, all: r.all})),
                   marks, why, luck, pick, pv: 1, memo, complete: R.done === R.all};
      if (Object.keys(part).length) rec.part = part;
      if (prevAt) rec.edited = nowIso;
      if (R.groups) rec.groups = R.groups;
      const prev = lastRec();
      const btn = q("#kk-save"); btn.disabled = true; btn.textContent = "記録しています…";
      try {
        const extras = host.readSaveOptions ? host.readSaveOptions(root) : {};
        const res = await host.saveRecord(E, rec, extras);
        H[E.id] = normList(res.history);
        S.savedAt = at; save(); if (E.survey) { WBS = null; WB_FRESH = true; loadWB(); } if (NATR) loadPeers();
        const planMsg = planAfterSave(rec);
        flash((prevAt ? `${md(at)} の記録を直しました（${R.total}点）。` : `記録しました（${R.total}点）。`) + (prev ? `前回より ${R.total - prev.total >= 0 ? "+" : ""}${R.total - prev.total}点。` : "") +
          (res.message || "") + planMsg);
        if (planMsg) {   // 次に：予定に入れたら、今日の残りへ（2026-12-03 ナビの組み直し「各ページの終わりの次に」）
          const a = document.createElement("a"); a.href = "yotei.html"; a.textContent = "今日の残りを見る →";
          q("#kk-flash").append(" ", a);
        }
        if (res.ruidai) {   // 点数集計に送れた年は、類題演習の案内を1行（host が文と行き先を持つ）
          const a = document.createElement("a"); a.href = res.ruidai.href; a.textContent = res.ruidai.link;
          const f = q("#kk-flash"); f.append(document.createElement("br"), res.ruidai.before, a, res.ruidai.after || "");
        }
        drawAll();
      } catch (err) {
        flash("記録できませんでした：" + (err && err.message ? err.message : err), true);
      } finally { btn.disabled = false; btn.textContent = "この結果を記録する"; }
    });
    // ---- 予定とのつなぎ（plan-store.js の window.HSPlan があるときだけ動く。2026-12-02 本人「この過去問をいつやるとか、決められたら受験生凄く楽」）
    // 記録したら：この試験の今日までの予定を「できた」にし、× の設問の解き直しを 1・3・7・14日後に入れる。失敗しても記録の保存は止めない
    function planAfterSave(rec) {
      if (!window.HSPlan) return "";
      try {
        const r = window.HSPlan.onRecord(E, rec);
        if (!r.reviews.length) return r.done ? " 予定を「できた」にしました。" : "";
        const P = window.HSPlan, t0 = P.ymd(new Date(rec.at || Date.now()));
        return ` 第${r.reviews.join("・")}問の解き直しを、${r.days.map(k => P.md(P.addDays(t0, k))).join("・")}に入れました。`;
      } catch (e) { return ""; }
    }
    // 試験を開いている画面の「予定に入れる」：日付を選んで、その日に過去問の予定を足す
    function planButton() {
      if (!window.HSPlan || q("#kk-plan")) return;
      const P = window.HSPlan, acts = q(".kk-hero-actions"); if (!acts) return;
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "kk-btn kk-btn-secondary"; btn.id = "kk-plan"; btn.textContent = "予定に入れる";
      acts.insertBefore(btn, q("#kk-pdf-q"));
      const row = document.createElement("div");
      row.id = "kk-planrow"; row.hidden = true;
      row.style.cssText = "display:flex;flex-direction:column;align-items:stretch;gap:6px;margin:0 0 6px;flex:1 1 100%;width:100%";
      row.innerHTML = `<label style="margin:0;display:block"><span class="kk-faint" style="display:block;font-size:14px;margin-bottom:4px" id="kk-planlab"></span>` +
        `<input type="date" class="kk-select" id="kk-plandate" style="width:100%;font-size:16px;font-weight:400"></label>` +
        `<button type="button" class="kk-btn kk-btn-primary" id="kk-planok">この日に入れる</button>` +
        `<a class="kk-btn kk-btn-ghost" href="yotei.html">予定を見る</a>`;
      acts.insertBefore(row, btn.nextSibling);   // 押したボタンのすぐ下に出す
      btn.addEventListener("click", () => {
        row.hidden = !row.hidden; if (row.hidden) return;
        q("#kk-planlab").textContent = `「${P.examTitle(E)}」をいつ解く？`;
        const d = q("#kk-plandate"); d.min = P.today(); if (!d.value || d.value < P.today()) d.value = P.today();
        d.focus();
      });
      q("#kk-planok").addEventListener("click", () => {
        const v = q("#kk-plandate").value;
        if (!P.parse(v)) { if (window.hsFx) window.hsFx.toast("日付を選んでください", true); return; }
        P.add({type: "kakomon", exam: E.id, date: v, title: P.examTitle(E), how: "manual"});
        row.hidden = true;
        if (window.hsFx) window.hsFx.toast(`${P.md(v)}の予定に入れました`);
      });
    }
    // ---- 点数の推移（この科目の、全部の年度・試験・予想問題集の記録を、解いた日の順に）
    let TREND = "dev";
    const trendRows = () => Object.entries(H).flatMap(([id, h]) => {
      const ex = examById(id);
      if (!ex || ex.sid !== E.sid) return [];
      const nat = ex.mean !== null && ex.mean !== undefined && ex.sd > 0 && ex.kind !== "workbook";
      return (h || []).map(r => {
        const max = (r.per || []).reduce((a, p) => a + (p.max || 0), 0) || ex.full;
        return {at: r.at, ex, total: r.total, pct: Math.min(100, 100 * r.total / Math.min(ex.full, max)), dev: r.dev === null || r.dev === undefined ? null : +r.dev,
                est: !nat, ms: r.ms || 0, complete: r.complete};
      });
    }).sort((a, b) => a.at < b.at ? -1 : 1);
    function trendSvg(rows) {
      const pts = rows.map(r => ({...r, v: TREND === "dev" ? r.dev : r.pct})).filter(r => r.v !== null && isFinite(r.v));
      if (pts.length < 1) return `<p class="kk-muted">${TREND === "dev" ? "偏差値の出た記録がまだありません。" : "記録がまだありません。"}</p>`;
      const W = 640, Hh = 220, L = 40, R = 16, T = 14, B = 34;
      const vs = pts.map(p => p.v);
      let lo = TREND === "dev" ? Math.min(35, Math.floor(Math.min(...vs) / 5) * 5) : 0, hi = TREND === "dev" ? Math.max(70, Math.ceil(Math.max(...vs) / 5) * 5) : 100;
      const x = i => L + (pts.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (pts.length - 1));
      const y = v => T + (hi - v) * (Hh - T - B) / (hi - lo);
      const ticks = [];
      for (let v = lo; v <= hi; v += TREND === "dev" ? 5 : 20) ticks.push(v);
      return `<svg class="kk-trendsvg" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="点数の推移">` +
        ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${TREND === "dev" && v === 50 ? "kk-tmid" : "kk-tgrid"}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="kk-tlab">${v}</text>`).join("") +
        `<polyline class="kk-tline" points="${pts.map((p, i) => `${x(i)},${y(p.v)}`).join(" ")}"/>` +
        pts.map((p, i) => `<g><circle cx="${x(i)}" cy="${y(p.v)}" r="5" class="${p.est && TREND === "dev" ? "kk-tdot is-est" : "kk-tdot"}"><title>${esc(md(p.at))} ${esc(disp(p.ex.title))}：${p.total}点・${TREND === "dev" ? "偏差値 " + p.v.toFixed(1) : p.v.toFixed(0) + "%"}</title></circle>` +
          `<text x="${x(i)}" y="${Hh - 12}" text-anchor="middle" class="kk-tlab">${md(p.at)}</text></g>`).join("") + `</svg>`;
    }
    function drawTrend() {
      const rows = trendRows();
      q("#kk-trendnote").textContent = rows.length ? `${subjName(E)}・${rows.length}回` : "";
      q("#kk-trendchart").innerHTML = rows.length ? trendSvg(rows) : `<p class="kk-muted">${esc(subjName(E))}の記録がたまると、ここに推移が出ます。</p>`;
      root.querySelectorAll("[data-trend]").forEach(b => b.classList.toggle("is-on", b.dataset.trend === TREND));
      q("#kk-trendtable").innerHTML = rows.length ? `<thead><tr><th>解いた日</th><th>試験</th><th class="r">点数</th><th class="r">得点率</th><th class="r">偏差値</th><th class="r">時間</th></tr></thead><tbody>` +
        rows.slice().reverse().map(r => `<tr${r.ex.id === E.id ? ' class="is-now"' : ""}><td>${md(r.at)}</td><td>${esc(disp(r.ex.title))}</td><td class="r"><b>${r.total}</b>${r.complete ? "" : '<span class="kk-faint">（途中）</span>'}</td>` +
          `<td class="r">${r.pct.toFixed(0)}%</td><td class="r">${r.dev === null ? "—" : r.dev.toFixed(1) + (r.est ? '<span class="kk-faint">（推定）</span>' : "")}</td><td class="r">${r.ms ? fmt(r.ms) : "—"}</td></tr>`).join("") + "</tbody>" : "";
    }
    root.querySelector(".kk-trendtabs").addEventListener("click", e => {
      const b = e.target.closest("[data-trend]"); if (!b) return;
      TREND = b.dataset.trend; drawTrend();
    });
    function drawHist() {
      const h = hist();
      q("#kk-histempty").hidden = h.length > 0;
      q("#kk-histnote").textContent = h.length ? `${h.length}回` : "";
      q("#kk-hist").innerHTML = h.length ? `<thead><tr><th>回</th><th>日時</th><th class="r">点数</th><th class="r">${NAT() ? "全国偏差値" : "本番換算"}</th><th class="r">上位</th><th class="r">時間</th><th>選んだ大問</th><th></th></tr></thead><tbody>` +
        h.map((r, i) => [r, i]).reverse().map(([r, i]) => {
          const d = new Date(r.at), open = r.at === S.savedAt;
          const when = `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
          return `<tr${open ? ' class="is-open"' : ""}><td class="kk-round">${roundTxt(i)}</td><td>${when}${r.edited ? `<small class="kk-faint">（${md(r.edited)} に直した）</small>` : ""}</td><td class="r"><b>${r.total}</b>${r.complete ? "" : '<span class="kk-faint">（途中）</span>'}</td><td class="r">${r.dev === null || r.dev === undefined ? "—" : (+r.dev).toFixed(1)}</td>` +
            `<td class="r">${r.top === undefined || r.top === null ? "—" : topTxt(+r.top)}</td><td class="r">${fmt(r.ms || 0)}</td>` +
            `<td>${r.sel && r.sel.length ? r.sel.map(n => "第" + n + "問").join("・") : "全問"}</td>` +
            `<td class="r">${open ? '<span class="kk-faint">開いています</span>' : `<button type="button" class="kk-link" data-open="${esc(r.at)}">開く</button>`}　<button type="button" class="kk-link" data-del="${esc(r.at)}">消す</button></td></tr>`;
        }).join("") + "</tbody>" : "";
    }
    // 記録を、自己採点の欄に読みこむ（2026-12-21 利用者の要望「当日正誤だけ付けて、翌日に細かい分析をしたい」）
    function openRec(at) {
      const r = hist().find(x => x.at === at); if (!r) return;
      if (!S.savedAt && Object.keys(S.marks).length && !confirm("いまの回には、まだ記録していない ○× があります。消して、この記録を開きますか？")) return;
      const goals = S.goals;
      S = fresh(); S.goals = goals;
      const sel = Array.isArray(r.sel) ? r.sel.filter(n => E.optional.includes(n)) : [];
      if (!E.optional.length || sel.length === E.pick) S.sel = sel;
      Object.entries(r.marks || {}).forEach(([i, m]) => { if ((m === "o" || m === "x") && E.items[i]) S.marks[i] = m; });
      Object.entries(r.why || {}).forEach(([i, w]) => { if (S.marks[i] === "x" && w) S.why[i] = w; });
      Object.entries(r.luck || {}).forEach(([i, v]) => { if (v && S.marks[i] === "o") S.luck[i] = 1; });
      Object.entries(pkNarabi(E.id, r, Object.assign({}, r.pick))).forEach(([i, p]) => { if (E.items[i] && Array.isArray(p) && p.some(x => typeof x === "string" && x)) S.pick[i] = p.map(x => typeof x === "string" ? x : ""); });
      Object.entries(r.memo || {}).forEach(([i, t]) => { if (E.items[i] && typeof t === "string" && t.trim()) S.memo[i] = t.slice(0, MEMO_MAX); });
      Object.entries(r.part || {}).forEach(([i, v]) => { if (S.marks[i] === "x" && +v > 0) S.part[i] = +v; });
      (r.per || []).forEach(p => {
        if (p.ms > 0) S.acc[p.q] = p.ms;
        if (SEC) { if (p.done) S.wbScore[p.q] = p.got; if (p.max) { S.wbMax[p.q] = p.max; QMAX[p.q] = p.max; } }
      });
      if (Array.isArray(r.groups) && r.groups.length) {
        const gs = fitGroups(r.groups.map(g => g.qs), chosen());
        S.groups = gs;
        r.groups.forEach(g => { if (g.qs && g.qs.length > 1 && g.ms > 0) S.acc[gKey(g.qs)] = g.ms; if (g.qs && g.qs.length > 1 && g.goal > 0) S.gGoals[gKey(g.qs)] = g.goal; });
      } else S.groups = null;
      S.started = (r.ms || 0) > 0; S.savedAt = r.at;
      FIXNOTE = null;
      q("#kk-flash").hidden = true;
      save(); drawAll();
      q("#kk-openbar").scrollIntoView({block: "start", behavior: "smooth"});
    }
    q("#kk-hist").addEventListener("click", async e => {
      const op = e.target.closest("[data-open]");
      if (op) { openRec(op.dataset.open); return; }
      const at = e.target.dataset.del; if (!at) return;
      if (!confirm("この記録を消しますか？")) return;
      try { const res = await host.deleteRecord(E, at); H[E.id] = normList(res.history); if (S.savedAt === at) { S.savedAt = null; save(); } drawAll(); if (NATR) loadPeers(); }
      catch (err) { flash("消せませんでした：" + (err && err.message ? err.message : err), true); }
    });
    // 自己採点の欄の上の帯：開いている回、または ?fix=1 で新しい回にしたときの知らせ
    function drawOpenBar() {
      const bar = q("#kk-openbar"), i = S.savedAt ? roundOf(S.savedAt) : -1;
      bar.hidden = !(i >= 0 || FIXNOTE);
      if (bar.hidden) { bar.innerHTML = ""; return; }
      bar.innerHTML = i >= 0
        ? `<span>${md(S.savedAt)} に記録した${i === 0 ? "1回目" : roundTxt(i)}を開いています。直したら「この結果を記録する」で上書きします。</span><button type="button" class="kk-btn kk-btn-secondary" id="kk-newround">新しい回を始める</button>`
        : `<span>解き直しの新しい回です。前の回（${FIXNOTE}）の ○× は、下の「これまでの記録」の「開く」で見直せます。</span>`;
    }
    q("#kk-openbar").addEventListener("click", e => { if (e.target.closest("#kk-newround")) newRound(); });

    // ------------------------------------------------ 成績表を画像で保存（1200×675、動画・SNS向けの16:9）
    // ------------------------------------------------ 成績表（A4・印刷／PDF保存）：今回の結果、大問ごとの「自分・全国（みんな）・目標」、時間、落とした所、推移
    function reportCardHtml() {
      const R = result(), rp = NATR ? null : siteReport(R), d = new Date(), dv = devNow(R, rp), GI = groupInfo();
      const t = targetInfo(), natQ = hasNatQ();
      const k = NATR ? rankOf(R.total) : null, zi = ichi(R.total);
      const tile = (lab, v, sub, main) => `<div class="t${main ? " main" : ""}"><div class="l">${lab}</div><div class="v">${v}</div><div class="s">${sub || ""}</div></div>`;
      const tiles = [
        tile("点数", `${R.total}<small> / ${E.full}</small>`, NAT() ? `全国平均 ${E.mean}点` : (rp && rp.ok ? `このサイトの平均 ${rp.siteMean.toFixed(1)}点` : ""), true),
        tile(NAT() ? "全国偏差値" : "本番換算の偏差値", dv === null ? "—" : dv.toFixed(1), NAT() ? `平均 ${E.mean}・標準偏差 ${E.sd}` : "このサイトの人の本試の位置から推定"),
        NATR ? tile("全国の順位", "上位 " + topTxt(k.top), `${comma(E.n)}人中 ${comma(k.rank)}位`)
             : zi ? tile(zi.pred ? "全国の順位（予想）" : "全国の順位", "上位 " + zi.text, rp && rp.ok ? siteTxt(rp) : "")
             : tile("このサイトの中", rp && rp.ok ? `${rp.rank}位` : "—", rp && rp.ok ? siteTxt(rp) : "記録が少ないため出せません"),
        tile("時間", fmt(totalMs()), `制限 ${E.minutes}分`),
      ].join("");
      const tgt = t.pick ? Object.fromEntries(t.pick.sections.map(c => [c.q, c])) : {};
      const rows = R.per.map(r => {
        const ref = natQ ? (r.avg === null || r.avg === undefined ? "—" : r.avg.toFixed(1)) : (siteRate(rp, r.q) === null ? "—" : siteRate(rp, r.q).toFixed(1) + "%");
        const c = tgt[r.q] || {};
        const tp = c.rate !== null && c.rate !== undefined && r.max ? (r.max * c.rate / 100).toFixed(1) : "—";
        const bar = r.max ? Math.round(100 * r.got / r.max) : 0, gi = GI[r.q];
        return `<tr><td><b>第${r.q}問</b><div class="f">${esc(r.name)}</div></td><td class="r"><b>${r.done ? r.got : "—"}</b> / ${r.max || "?"}</td>` +
          `<td><div class="bar"><i style="width:${bar}%"></i></div></td><td class="r">${ref}</td><td class="r">${tp}</td>` +
          (gi ? (gi.first ? `<td class="r">${qTime(gi.ms, totalMs() > 0)}<div class="f">${gi.label}で</div></td><td class="r">${gi.goal}分</td>` : `<td class="r f">（上とまとめて）</td><td class="r"></td>`)
            : `<td class="r">${qTime(r.ms, totalMs() > 0)}</td><td class="r">${r.goal}分</td>`) + `<td class="r">${targetMin(c) ? Math.round(targetMin(c).v) + "分" + (targetMin(c).all ? "＊" : "") : "—"}</td></tr>`;
      }).join("");
      const miss = [];
      E.items.forEach((it, i) => { if (S.marks[i] === "x" && chosen().includes(it[0])) miss.push([it, S.why[i], rateOf(i)]); });
      miss.sort((a, b) => (b[2] ? b[2].v : -1) - (a[2] ? a[2].v : -1));
      const missHtml = SEC
        ? ((rp && rp.review || []).map(r => `<li>第${r.q}問　あなた ${r.mine.toFixed(0)}%／${r.refKind || "みんな"} ${r.ref.toFixed(0)}%</li>`).join("") || "<li>とくになし</li>")
        : (miss.slice(0, 8).map(([it, w, rr]) => `<li>第${it[0]}問 ${esc(it[1])}（${it[2]}点）${w ? "・" + esc(w) : ""}${rr ? `<span class="f">　${rr.src} ${rr.v.toFixed(0)}%${rr.v >= 70 ? "・取り返しやすい" : ""}</span>` : ""}</li>`).join("") || "<li>× なし</li>");
      const why = {};
      E.items.forEach((it, i) => { if (S.marks[i] === "x" && chosen().includes(it[0])) { const w = S.why[i] || "理由なし"; why[w] = (why[w] || 0) + it[2] - (S.part[i] || 0); } });
      const luckHtml = luckItems().map(i => `第${E.items[i][0]}問 ${esc(E.items[i][1])}`).join("・");
      const whyHtml = Object.entries(why).sort((a, b) => b[1] - a[1]).map(([w, p]) => `<li>${esc(w)}　−${p}点</li>`).join("");
      const tr = trendRows();
      const keep = TREND; TREND = "dev";
      const chart = tr.length ? trendSvg(tr) : "";
      TREND = keep;
      const trendTable = tr.slice(-8).reverse().map(r => `<tr><td>${md(r.at)}</td><td>${esc(disp(r.ex.title))}</td><td class="r">${r.total}</td><td class="r">${r.pct.toFixed(0)}%</td><td class="r">${r.dev === null ? "—" : r.dev.toFixed(1) + (r.est ? "（推定）" : "")}</td></tr>`).join("");
      const css = `@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:"Inter","Noto Sans JP","Hiragino Sans","Yu Gothic UI",sans-serif;color:#111521;margin:0;font-size:11.5px;line-height:1.6;background:#fff;font-variant-numeric:tabular-nums}
        .wrap{max-width:186mm;margin:0 auto;padding:6mm 0}h1{font-size:10.5px;color:#4e5567;margin:0;font-weight:400;letter-spacing:.08em}h2{font-family:"Inter","Noto Sans JP",sans-serif;font-weight:600;font-size:20px;margin:2px 0}h3{font-size:12.5px;margin:16px 0 6px}
        .meta{color:#4e5567}.tiles{display:grid;grid-template-columns:repeat(4,1fr);margin:12px 0;padding:8px 0;border-top:1px solid #b9c0cc;border-bottom:1px solid #e4e7ed}.t{border-left:1px solid #e4e7ed;padding:2px 10px}.t:first-child{border-left:0;padding-left:0}
        .t .l{font-size:10px;color:#4e5567}.t .v{font-family:"Inter","Noto Sans JP",sans-serif;font-size:20px;font-weight:400}.t.main .v{font-size:26px;font-weight:300}.t .v small{font-family:sans-serif;font-size:11px;font-weight:400;color:#7b8295}.t .s{font-size:10px;color:#4e5567}
        table{width:100%;border-collapse:collapse;border-top:1px solid #b9c0cc;border-bottom:1px solid #b9c0cc}th,td{border-bottom:1px solid #e4e7ed;padding:3px 4px;text-align:left;vertical-align:top}th{font-size:10px;color:#4e5567;font-weight:400}.r{text-align:right}.f{color:#7b8295;font-size:10px}
        .bar{height:5px;background:#e9ecf2;overflow:hidden;margin-top:6px}.bar i{display:block;height:100%;background:#3a4256}
        .two{display:grid;grid-template-columns:1fr 1fr;gap:12px}ul{margin:0;padding-left:16px}li{margin:1px 0}
        svg{width:100%;height:auto}.kk-tgrid{stroke:#e4e7ed}.kk-tmid{stroke:#d1d6df;stroke-dasharray:3 4}.kk-tlab{fill:#7b8295;font-size:11px}.kk-tline{fill:none;stroke:#3a4256;stroke-width:1.5}.kk-tdot{fill:#3a4256;stroke:#fff;stroke-width:2}.kk-tdot.is-est{fill:#fff;stroke:#3a4256;stroke-width:1.5}
        .foot{margin-top:12px;padding-top:6px;border-top:1px solid #e4e7ed;color:#7b8295;font-size:9.5px}.noprint{margin:8px 0 0}@media print{.noprint{display:none}}`;
      return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>成績表 ${esc(disp(E.title))}</title><style>${css}</style></head><body><div class="wrap">
        <div class="noprint"><button onclick="print()">印刷・PDFで保存</button>（印刷の画面で「PDFに保存」を選ぶと、PDFになります）</div>
        <h1>成績表　星飛ぶの勉強部屋　過去問演習</h1><h2>${esc(disp(E.title))}</h2>
        <div class="meta">${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}　${E.optional.length ? "選んだ大問：第" + chosen().join("・") + "問" : "全問必答"}${R.done < R.all ? "　（採点の途中）" : ""}</div>
        <div class="tiles">${tiles}</div>
        <h3>大問ごと</h3>
        <table><thead><tr><th>大問</th><th class="r">点数</th><th style="width:20%"></th><th class="r">${natQ ? "全国平均" : "みんなの得点率"}</th><th class="r">目標点</th><th class="r">時間</th><th class="r">自分の目安</th><th class="r">目標時間</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="f">${t.pick ? `目標点・目標時間：点数集計の${t.pick.band ? "学力帯「" + esc(t.pick.band) + "」" : "全員"}（${t.pick.n}人）の大問ごとの平均。目標時間は8割以上取れた人の平均（＊は全員の平均）。` : "目標点・目標時間：" + esc(t.msg || "")}</div>
        <div class="two"><div><h3>${SEC ? "復習すべき大問" : "落とした所（正答率の高い順）"}</h3><ul>${missHtml}</ul></div>
          <div><h3>落とした理由</h3><ul>${whyHtml || "<li>—</li>"}</ul></div></div>
        ${luckHtml ? `<div class="f" style="margin-top:6px">まぐれで取れた所：${luckHtml}</div>` : ""}
        ${tr.length ? `<h3>点数の推移（${esc(subjName(E))}）</h3>${chart}<table><thead><tr><th>解いた日</th><th>試験</th><th class="r">点数</th><th class="r">得点率</th><th class="r">偏差値</th></tr></thead><tbody>${trendTable}</tbody></table>` : ""}
        <div class="foot">出典：大学入試センター（平均点・標準偏差・成績分布・設問別正答率）。偏差値＝(点数−平均点)÷標準偏差×10＋50。「みんな」「目標」は点数集計（このサイトの利用者）の数字です。${adjOf(E) ? "平均点と分布は得点調整後、大問・設問の平均は調整前の点です。偏差値・順位は目安です。" : ""}</div>
      </div></body></html>`;
    }
    q("#kk-print").addEventListener("click", () => {
      const R = result();
      if (!R.done) { flash(needFirst(), true); return; }
      const w = window.open("", "_blank");
      if (!w) { flash("新しいタブを開けませんでした。このサイトのポップアップを許可してください。", true); return; }
      w.document.open(); w.document.write(reportCardHtml()); w.document.close();
    });
    q("#kk-png").addEventListener("click", () => {
      const R = result();
      if (!R.done) { flash(needFirst(), true); return; }
      const rp = NATR ? null : siteReport(R);
      const W = 1200, Hh = 675, c = document.createElement("canvas");
      c.width = W; c.height = Hh;
      const g = c.getContext("2d");
      const F = '"Inter", "Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", sans-serif';
      const ink = "#111521", sub = "#4e5567", acc = "#5653d6", line = "#e9ecf2", warn = "#bd3f5c", ok = "#3a4256";
      g.fillStyle = "#eef0f4"; g.fillRect(0, 0, W, Hh);
      const rr = (x, y, w, h, r, fill) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fillStyle = fill; g.fill(); };
      rr(28, 28, W - 56, Hh - 56, 8, "#ffffff");
      g.textBaseline = "alphabetic";
      g.fillStyle = acc; g.font = `700 18px ${F}`; g.fillText("成績表", 64, 82);
      g.fillStyle = ink; g.font = `800 ${E.title.length > 30 ? 24 : 30}px ${F}`; g.fillText(disp(E.title).replace(/　/g, " "), 64, 120);
      const d = new Date();
      g.fillStyle = sub; g.font = `18px ${F}`;
      g.fillText(`${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}　時間 ${fmt(totalMs())} / ${E.minutes}分` + (R.done < R.all ? `　（${doneWord()}の途中）` : ""), 64, 152);
      const dv = devNow(R, rp);
      const k = NATR ? rankOf(R.total) : null, zi = ichi(R.total);
      const tiles = NATR
        ? [["点数", `${R.total}`, `/ ${E.full}点`, true], ["全国偏差値", dev(R.total, E.mean, E.sd).toFixed(1), `平均 ${E.mean}点`, false],
           ["全国の順位", "上位 " + topTxt(k.top), `${comma(E.n)}人中 ${comma(k.rank)}位`, false]]
        : [["点数", `${R.total}`, `/ ${E.full}点`, true],
           [NAT() ? "全国偏差値" : "本番換算の偏差値", dv !== null ? dv.toFixed(1) : "—", NAT() ? `平均 ${E.mean}点` : "このサイトの人の本試の位置から推定", false],
           zi ? [zi.pred ? "全国の順位（予想）" : "全国の順位", "上位 " + zi.text, rp && rp.ok ? `このサイトの平均 ${rp.siteMean.toFixed(1)}点` : "", false]
              : ["このサイトの中", rp && rp.ok ? `${rp.rank}位` : "—", rp && rp.ok ? `${rp.of || rp.n}人中・平均 ${rp.siteMean.toFixed(1)}点` : "記録が少ないため出せません", false]];
      tiles.forEach((t, i) => {
        const x = 64 + i * 362, y = 178;
        rr(x, y, 344, 128, 8, t[3] ? ink : "#f4f5f8");
        g.fillStyle = t[3] ? "rgba(255,255,255,.75)" : sub; g.font = `600 18px ${F}`; g.fillText(t[0], x + 22, y + 36);
        g.fillStyle = t[3] ? "#ffffff" : ink; g.font = `300 ${t[1].length > 7 ? 40 : 52}px ${F}`; g.fillText(t[1], x + 22, y + 94);
        g.fillStyle = t[3] ? "rgba(255,255,255,.85)" : sub; g.font = `17px ${F}`; g.fillText(t[2], x + 22, y + 118);
      });
      const bx = 64, by = 352, bw = 690, rh = Math.min(40, 236 / R.per.length);
      g.fillStyle = ink; g.font = `700 20px ${F}`; g.fillText("大問ごと", bx, by);
      R.per.forEach((r, i) => {
        const y = by + 16 + i * rh, w = bw - 180, bh = Math.min(16, rh - 16);
        g.fillStyle = ink; g.font = `${rh < 30 ? 15 : 18}px ${F}`; g.fillText(`第${r.q}問`, bx, y + rh * 0.62);
        rr(bx + 84, y + (rh - bh) / 2, w, bh, bh / 2, line);
        if (r.got && r.max) rr(bx + 84, y + (rh - bh) / 2, Math.max(bh, w * r.got / r.max), bh, bh / 2, ok);
        const ref = refPct(rp, r);
        if (ref !== null) { g.fillStyle = warn; g.fillRect(bx + 84 + w * ref / 100 - 1.5, y + (rh - bh) / 2 - 5, 3, bh + 10); }
        g.fillStyle = ink; g.font = `700 ${rh < 30 ? 15 : 18}px ${F}`; g.fillText(`${r.got} / ${r.max || "?"}`, bx + 100 + w, y + rh * 0.62);
      });
      g.fillStyle = warn; g.fillRect(bx, Hh - 76, 3, 14);
      g.fillStyle = sub; g.font = `15px ${F}`;
      g.fillText(hasNatQ() ? "＝全国平均（選択問題は、その大問を選んだ人の平均）" : "＝このサイトの人の得点率", bx + 10, Hh - 64);
      const rx = 806;
      g.fillStyle = ink; g.font = `700 20px ${F}`; g.fillText(SEC ? "復習すべき大問" : "落とした理由", rx, by);
      const now = {};
      if (SEC) (rp && rp.review ? rp.review : []).forEach(r => { now[`第${r.q}問`] = `${r.mine.toFixed(0)}%／${r.refKind || "みんな"}${r.ref.toFixed(0)}%`; });
      else E.items.forEach((it, i) => { if (S.marks[i] === "x" && chosen().includes(it[0])) { const w = S.why[i] || "理由なし"; now[w] = (now[w] || 0) + it[2] - (S.part[i] || 0); } });
      const ks = Object.keys(now).sort((a, b) => SEC ? 0 : now[b] - now[a]);
      if (!ks.length) { g.fillStyle = sub; g.font = `18px ${F}`; g.fillText(SEC ? "とくになし" : "× なし", rx, by + 42); }
      ks.slice(0, 6).forEach((w, i) => {
        const y = by + 44 + i * 40;
        g.fillStyle = ink; g.font = `18px ${F}`; g.fillText(w.length > 11 ? w.slice(0, 10) + "…" : w, rx, y);   // 自分で書いた長い理由は右の点数と重ならないよう切る
        g.fillStyle = warn; g.font = `800 ${SEC ? 15 : 18}px ${F}`; g.textAlign = "right"; g.fillText(SEC ? now[w] : `−${now[w]}点`, W - 64, y); g.textAlign = "left";
        g.fillStyle = line; g.fillRect(rx, y + 12, W - 64 - rx, 1);
      });
      g.fillStyle = ok; g.font = `700 15px ${F}`; g.textAlign = "right";
      g.fillText("星飛ぶの勉強部屋　過去問演習", W - 64, Hh - 64);
      g.fillStyle = sub; g.font = `13px ${F}`;
      g.fillText(NATR ? "出典：大学入試センター（平均点・標準偏差・成績分布）" : "比べた数字：点数集計（このサイトの利用者）・大学入試センター", W - 64, Hh - 44);
      g.textAlign = "left";
      const a = document.createElement("a");
      a.href = c.toDataURL("image/png");
      a.download = `成績表_${E.id}_${d.getMonth() + 1}${String(d.getDate()).padStart(2, "0")}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    });

    // ------------------------------------------------ はじめに
    function drawAll() { drawMemos(); drawSel(); drawTmode(); drawTimer(); drawOpenBar(); drawAnsBox(); drawOX(); drawMini(); drawReport(); drawHist(); drawTrend(); drawGoalNote(); }
    // 点数集計の数字を、ほかの場所（集計に送ったあとなど）から読み直す
    const refreshWB = () => { if (E && E.survey) { WBS = null; WB_FRESH = true; loadWB(); } };
    const want = (opt.initialExam) || store.get("lastExam") || (EXAMS[0] && EXAMS[0].id);
    const PACKS = BASE_BOOKS.filter(b => "one" in b).map(b => b.id), wantPack = PACKS.includes((WB_ID.exec(want || "") || [])[1]);
    const packReady = !PACKS.length || !window.HoshitobuLink ? Promise.resolve() : window.HoshitobuLink.config().then(c => {
      PACK_OK = c.books.some(b => PACKS.includes(b.id)); syncBooks(); if (E) syncPick();
    }).catch(() => {});
    Promise.all([Promise.resolve(host.loadHistory ? host.loadHistory() : {}).catch(() => ({})), wantPack ? packReady : null]).then(([h]) => {
      const startId = examById(want) ? want : EXAMS[0].id;
      H = normAll(h); loadExam(startId);
      if (/[?&]open=1(&|$)/.test(location.search)) setTimeout(viewOpen, 0);   // 「問題を見ながら聞く」などから来たとき
      // 予定の「解き直す」（?fix=1）から来たときは、前回 × だった所だけを出す（plan-store.js があるときだけ。2026-12-02）
      if (window.HSPlan) {
        planButton();
        if (/[?&]fix=1(&|$)/.test(location.search)) {
          // 前の回をもう記録してあれば、「リセット」と同じく新しい回にする（そうしないと、記録した回の ○× が「前回」にならない）
          // （記録した回は、下の「これまでの記録」の「開く」でいつでも見直せる。2026-12-21 利用者の要望）
          if (S && S.savedAt) {
            const was = hist().find(r => r.at === S.savedAt);
            newRound();
            if (was) { FIXNOTE = `${md(was.at)}・${was.total}点`; drawOpenBar(); }
          }
          const only = q("#kk-onlyprev");
          if (only && !q("#kk-onlyprev-wrap").hidden) { only.checked = true; only.dispatchEvent(new Event("change")); }
        }
      }
    });
    // ------------------------------------------------ 過去問ごとのメモ（2026-12-28 本人「解いた過去問に対してメモ機能も作ろう」）
    // 回とは別に、1つの過去問に1つ。書いたらすぐこの端末に残す：kakomon.<試験id>.memo = {all, q:{大問:文}, at}。記録の行ごとのメモ（S.memo）とは別
    const PMAX = 3000;
    const paperMemo = () => { const m = readJSON(E.id + ".memo", null) || {}; return {all: typeof m.all === "string" ? m.all : "", q: m.q && typeof m.q === "object" ? m.q : {}}; };
    function drawPaperMemo(el) {
      const m = paperMemo();
      const row = (k, t, v, ph) => `<label class="kk-nm"><b>${t}</b><textarea rows="${k === "all" ? 3 : 1}" maxlength="${PMAX}" data-pm="${k}" placeholder="${ph}">${esc(v)}</textarea></label>`;
      el.innerHTML = `<p class="kk-nmst" role="status">この過去問のメモです。何回解いても、ここに残ります。</p>` + row("all", "全体", m.all, "例）時間が足りなかった。次は第3問から解く") +
        E.qs.map(x => row(x[0], `第${x[0]}問 <small>${esc(x[1] || "")}</small>`, typeof m.q[x[0]] === "string" ? m.q[x[0]] : "", "気づいたこと・次に気をつけること")).join("");
      if (el.dataset.pmOn) return; el.dataset.pmOn = "1";
      el.addEventListener("input", e => {
        const t = e.target.closest("textarea[data-pm]"); if (!t) return;
        const n = paperMemo(), v = t.value.slice(0, PMAX);
        if (t.dataset.pm === "all") n.all = v; else if (v.trim()) n.q[t.dataset.pm] = v; else delete n.q[t.dataset.pm];
        store.set(E.id + ".memo", n.all.trim() || Object.keys(n.q).length ? JSON.stringify({all: n.all, q: n.q, at: new Date().toISOString()}) : "");
        el.querySelector(".kk-nmst").textContent = store.get(E.id + ".memo") === null ? "残せませんでした。この端末の空きを確かめてください。" : "残しました。";
      });
    }

    // ------------------------------------------------ 解く画面（kakomon/view.js）。問題・時計・音声・解答欄を1つの画面に並べる（2026-12-28）
    // 部品は、開いたときに初めて読みこむ。時計・音声・記録は、このファイルのものを使う
    let VIEW = null, VIEWMOD = null;
    function viewButtons() {
      const on = !!VPDF && "inert" in HTMLElement.prototype;
      q("#kk-view").hidden = !on; q("#kk-view2").hidden = !on; q("#kk-newview").hidden = !on;
    }
    const viewSrc = f => new URL(f, SELF_SRC || location.href).href;
    async function viewOpen() {
      if (!VPDF || VIEW) return;
      const id = E.id;
      try {
        if (!document.getElementById("kkv-css")) await new Promise((ok, ng) => { const l = document.createElement("link"); l.id = "kkv-css"; l.rel = "stylesheet"; l.href = viewSrc("view.css?v=" + VIEWV); l.onload = ok; l.onerror = () => { l.remove(); ng(new Error("css")); }; document.head.append(l); });
        if (!window.HSJiko) await new Promise((ok, ng) => { const s = document.createElement("script"); s.src = viewSrc("../jikosaiten/jiko-core.js?v=" + VIEWV); s.onload = ok; s.onerror = () => { s.remove(); ng(new Error("js")); }; document.head.append(s); });
        VIEWMOD = VIEWMOD || await import(viewSrc("view.js?v=" + VIEWV));
      } catch (e) { flash("解く画面を読みこめませんでした。電波のよい所で、もう一度押してください。", true); return; }
      if (E.id !== id || VIEW) return;
      if (!VIEWMOD.canView(id)) { flash("この回は、まだ画面に出して解けません。「問題（PDF）」から開いてください。", true); return; }
      VIEW = VIEWMOD.openView(viewBridge());
    }
    function viewBridge() {
      const B = {
        exam: () => E, state: () => S, pdf: VPDF, save, toSave: false,
        running: () => !!S.since, toggle: () => q("#kk-start").click(),
        time: () => { const t = totalMs(), lim = E.minutes * 60000; return {clock: fmt(t), left: q("#kk-clocksub").textContent, label: q("#kk-start").textContent, running: !!S.since, over: t > lim}; },
        curQs: () => S.cur === null || S.cur === "rev" ? [] : /^g/.test(String(S.cur)) ? gQs(S.cur) : [+S.cur],
        goQ(n) {   // 計っている途中で大問を移る
          if (!chosen().includes(n)) return "no";
          const g = S.groups && S.groups.find(x => x.includes(n)), k = g ? gKey(g) : n;
          B.goKey(k); return "ok";
        },
        // 大問ごとのタイマー。止まっているときは、次に動かす大問だけを決める
        goKey(k) { if (String(S.cur) === String(k)) return; if (S.since) switchTo(k); else { S.cur = k; save(); drawTimer(); } },
        parts: t => { PARTS = t || {}; }, partName,
        goPart(n, i) { const s = n + "-" + i; if (S.groups || String(S.cur) !== String(n) || secNow() === s) return; commit(); S.sec = s; save(); drawTimer(); },
        fmt, laps: () => [...timeKeys(), "rev"].flatMap(k => partsOf(k) ? partGoals(k).map((g, i) => ({k: k + "-" + i, label: labelOf(k) + partName(k, i), ms: secSpent(k + "-" + i), goal: g, on: S.cur === k && secNow() === k + "-" + i, qs: [k], part: i})) : ({k, label: labelOf(k), ms: spent(k), goal: k === "rev" ? 0 : goalOfKey(k), on: S.cur === k, qs: k === "rev" ? [] : /^g/.test(String(k)) ? gQs(k) : [k]})),
        setGoal(k, v) {
          const m = /^(\d+)-(\d+)$/.exec(k); if (m) { const g = partGoals(+m[1]).slice(); g[+m[2]] = Math.max(1, Math.min(E.minutes, Math.round(+v) || 1)); k = m[1]; v = g.reduce((a, x) => a + x, 0); S.pgoals = Object.assign({}, S.pgoals, {[k]: g}); }
          const i = q(`#kk-qlist [data-goal="${k}"]`); if (i) { i.value = v; i.dispatchEvent(new Event("change", {bubbles: true})); } },
        goalFrom: w => { if (w === "save") store.set(E.id + ".mygoals.p", JSON.stringify(S.pgoals || {})); else S.pgoals = {}; q(w === "save" ? "#kk-goalsave" : `[data-goalfrom="${w}"]`).click(); }, goalNote: () => q("#kk-goalnote").textContent.trim(),
        setSel(n) { const c = q(`#kk-choices [data-sel="${n}"]`); if (c) c.click(); },
        newRound, hasAudio: () => !!AU,
        // 単位ごとの正答率：全国（センター公表）が無い回は、このサイトの「みんな」の数字
        rates: us => { const m = unitItems(us); return us.map((u, k) => u.rate != null ? {v: u.rate, src: "全国"} : !SEC && m[k] && m[k].length === 1 ? rateOf(m[k][0]) : null); },
        // 復習の時計（解いた時間とは分けて、その回の中に持つ）
        fuku: () => { const f = S.fuku || {ms: 0, since: null}; return {ms: f.ms + (f.since ? Date.now() - f.since : 0), on: !!f.since}; },
        fukuGo(on) { const f = S.fuku = S.fuku || {ms: 0, since: null}; if (!!f.since === on) return; if (on) f.since = Date.now(); else { f.ms += Date.now() - f.since; f.since = null; } save(); },
        // 解く画面から記録する。集計へ送るのは、前に送る設定（学力帯・同意）をすませた人が、欄にチェックを入れたときだけ
        sendable: () => { const c = q("#kk-tosurvey"), b = q("#kk-band"), k = q("#kk-consent"); return c && b && b.value && k && k.checked ? {on: c.checked} : null; },
        async record(send) {
          const c = q("#kk-tosurvey"), t = q("#kk-tosched"), was = [c && c.checked, t && t.checked], b = q("#kk-save"); if (c) c.checked = !!send; if (t) t.checked = false;
          b.click(); while (b.disabled) await new Promise(r => setTimeout(r, 100));
          const c2 = q("#kk-tosurvey"), t2 = q("#kk-tosched"); if (c2) c2.checked = was[0]; if (t2) t2.checked = was[1];
          const f = q("#kk-flash"); return {ok: !!S.savedAt && !f.classList.contains("is-warn"), text: f.firstChild ? f.firstChild.textContent : ""};
        },
        audio: () => { const A = AU; return A ? {on: auOn(), err: !!A.err, held: !!(A.held && S.since), text: q("#kk-au-st").textContent, pos: "音声 " + fmt(A.pos * 1000), move: auOn() && S.started && !A.err && !A.held, button: q("#kk-au-btn").hidden ? "" : q("#kk-au-btn").textContent} : {}; },
        auMove: d => { if (AU) auMove(AU.pos + d); }, auButton: () => q("#kk-au-btn").click(),
        setAudio: on => { const c = q("#kk-au-on"); if (c.checked !== on) c.click(); },
        memo: drawPaperMemo,
        hasAnswers: async () => { for (let i = 0; i < 100 && ANS && ANS.loading; i++) await new Promise(r => setTimeout(r, 100)); if (ANS && ANS.id === E.id && !ANS.data) { delete ANS_CACHE[E.id]; ANS_INDEX = null; startAnswers(E.id); for (let i = 0; i < 100 && ANS.loading; i++) await new Promise(r => setTimeout(r, 100)); } return !!(ANS && ANS.id === E.id && ANS.data); },
        take: takeMarks,
        closed() { VIEW = null; drawPaperMemo(q("#kk-memoall")); drawAll(); if (B.toSave) setTimeout(() => { q("#kk-save").scrollIntoView({block: "center"}); q("#kk-save").focus({preventScroll: true}); }, 150); },
      };
      return B;
    }
    // 正解の表の単位（units）と、○× の欄（items）を1対1に合わせる。順不同の組が欄では1つずつに分かれている回もある
    function unitItems(units) {
      const its = E.items, map = []; let i = 0;
      if (units.length === its.length && units.every((u, k) => u.q === its[k][0] && u.pts === its[k][2])) return units.map((u, k) => [k]);
      for (const u of units) {
        const it = its[i];
        if (it && it[0] === u.q && it[2] === u.pts && !/順不同/.test(it[1])) { map.push([i++]); continue; }
        const n = u.keys.length, part = its.slice(i, i + n);
        if (u.mode === "set" && part.length === n && part.every(x => x[0] === u.q) && part.reduce((a, x) => a + x[2], 0) === u.pts) { map.push(part.map((_, k) => i + k)); i += n; continue; }
        if (it && it[0] === u.q && it[2] === u.pts) { map.push([i++]); continue; }
        map.push(null);
        const later = its.findIndex((x, k) => k >= i && x[0] > u.q); if (later < 0 && i < its.length && its[i][0] === u.q) i++;
      }
      return map;
    }
    // 解く画面で採点した結果を、自己採点の欄に入れる。戻り値＝入れられなかった単位の数
    function takeMarks(info) {
      const on = info.per.filter(p => p.on && p.answered).map(p => p.q); let miss = 0;
      if (E.optional.length) { const o = info.per.filter(p => p.on && E.optional.includes(p.q)).map(p => p.q); if (o.length === E.pick && o.some(n => !S.sel.includes(n))) { S.sel = o; if (S.groups) regroup(fitGroups(S.groups, chosen()) || halves(chosen())); } }
      if (SEC) info.per.forEach(p => { if (on.includes(p.q)) { S.wbScore[p.q] = p.got; S.wbMax[p.q] = QMAX[p.q] = p.max; } });
      else {
        const same = ansUsable(), map = unitItems(info.res.map(r => r.u));
        const mark = (i, full, got) => { S.marks[i] = full ? "o" : "x"; if (full) delete S.why[i]; else delete S.luck[i]; if (!full && got > 0) S.part[i] = got; else delete S.part[i]; S.auto[i] = 1; };
        info.res.forEach((r, k) => {
          if (!on.includes(r.u.q)) return;
          const m = map[k]; if (!m) { miss++; return; }
          if (same) { if (r.vals.some(Boolean)) S.pick[m[0]] = r.vals.slice(); else delete S.pick[m[0]]; }
          if (m.length === 1) { mark(m[0], r.got >= r.u.pts, r.got); return; }
          const need = r.u.ans.slice(); let rest = r.got;   // 順不同の組：合っていた数だけ、前から ○ にする
          m.forEach((i, j) => { const x = need.indexOf(r.vals[j]), ok = x >= 0 && r.vals[j] && rest >= E.items[i][2]; if (ok) { need.splice(x, 1); rest -= E.items[i][2]; } mark(i, !!ok, 0); });
        });
      }
      save(); drawAll();
      return miss;
    }
    ["#kk-view", "#kk-view2", "#kk-view3"].forEach(s => q(s).addEventListener("click", viewOpen));
    // 開いた直後（まだ最初の試験を読み込んでいないとき）に呼ばれても、描き直しは読み込みのあとにまかせる
    return {reload: () => Promise.resolve(host.loadHistory()).then(h => { H = normAll(h); if (E) drawAll(); }), current: () => E && E.id, refreshWB,
      // 「始める」から、その回の問題を見ながら解く画面を開く。開けない回は false（呼んだ側が、下の時計へ送る）
      canView: id => { const p = (window.KAKOMON_PDF || {})[id]; return !!(p && (p.mself || p.mondai && (p.host === "self" || p.host === "dnc"))) && !/kokugo/.test(id) && "inert" in HTMLElement.prototype; },
      start: async id => { if (!E || E.id !== id) loadExam(id); if (!VPDF) return false; await viewOpen(); return !!VIEW; }};
  }

  window.Kakomon = {mount, workbookExam};
})();
