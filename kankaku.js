/* 「この感覚、おかしくない？」のページ（kankaku.html?y=2026&s=math1a。冊子の QR から開く）。
 * 冊子の「この年の取り方」と、解いた人の感覚のずれを送ってもらう。
 * サーバーは誤りの連絡（report.js・Code.gs の reportPost_）と同じ。送るのは {action: "report", dev, year, sid, where, text, hp} だけ。
 * text は「【感覚のずれ】」で始まる決まった順の行（後で集計するため）。空の項目は行ごと省く。
 *   【感覚のずれ】 / 何がずれているか：A、B / 自分の目標：8割 / かかった分：75分 / ひとこと：…（最後。改行を含んでよい。集計は最初の「ひとこと：」から後ろを全部）
 * ひとこと（はまった話も）は、書いたまま送る。ただしサーバーは、行末の空白を取り、続く空行を1つにまとめる（Code.gs の reportNorm_）。
 * 上限（where 60字・text 5〜800字・リンク2つ）は Code.gs の REPORT とそろえる。 */
(function () {
  "use strict";
  var TEXT_MAX = 800, YEARS = [2026, 2025, 2024, 2023, 2022, 2021];
  var HEAD = "【感覚のずれ】", NOTE = "ひとこと：";
  // [id, 表示名, 最初の年度, 最後の年度]。id は Code.gs の REPORT.subjects と同じ
  var SUBJECTS = [
    ["kokugo", "国語"], ["math1a", "数学ⅠA"],
    ["math2bc", "数学ⅡB", 2021, 2024], ["math2bc", "数学ⅡBC", 2025, 2026],
    ["eng_r", "英語リーディング"], ["eng_l", "英語リスニング"],
    ["phys", "物理"], ["chem", "化学"], ["bio", "生物"], ["earth", "地学"],
    ["phys_basic", "物理基礎"], ["chem_basic", "化学基礎"], ["bio_basic", "生物基礎"], ["earth_basic", "地学基礎"],
    ["info1", "情報関係基礎", 2021, 2024], ["info1", "情報Ⅰ", 2025, 2026],
    ["chiri_b", "地理B", 2021, 2024], ["geo", "地理総合・地理探究", 2025, 2026],
    ["seikei", "政治・経済", 2021, 2024], ["polieco", "公共・政治経済", 2025, 2026]
  ];

  var $ = function (id) { return document.getElementById(id); };
  var form = $("knForm"), yearSel = $("knYear"), subSel = $("knSubject"), where = $("knWhere"), min = $("knMin"),
      text = $("knText"), hp = $("knHp"), btn = $("knBtn"), msg = $("knMsg"), count = $("knCount");
  var gaps = Array.prototype.slice.call($("knGaps").querySelectorAll("button"));
  var goals = Array.prototype.slice.call($("knGoals").querySelectorAll("button"));
  var busy = false;

  function len(s) { return Array.from(s).length; }
  function pressed(b) { return b.getAttribute("aria-pressed") === "true"; }
  function press(b, on) { b.setAttribute("aria-pressed", String(on)); }
  function chosen(list) { return list.filter(pressed).map(function (b) { return b.textContent; }); }
  function subjectsOf(y) { return SUBJECTS.filter(function (s) { return !s[2] || (y >= s[2] && y <= s[3]); }); }
  function labelOf(sid, y) {
    var hit = subjectsOf(y).filter(function (s) { return s[0] === sid; })[0];
    return hit ? hit[1] : "";
  }

  // ---------- 科目と年度 ----------
  function option(v, t) { var o = document.createElement("option"); o.value = v; o.textContent = t; return o; }
  function fillSubjects(keep) {
    var y = Number(yearSel.value) || YEARS[0];   // 年度がまだのときは、いちばん新しい年度の科目を見せる
    subSel.textContent = "";
    subSel.appendChild(option("", "科目を選ぶ"));
    subjectsOf(y).forEach(function (s) { subSel.appendChild(option(s[0], s[1])); });
    subSel.value = keep && labelOf(keep, y) ? keep : "";
  }
  function initSubject() {
    var q = new URLSearchParams(location.search), y = q.get("y"), s = q.get("s") || "";
    yearSel.appendChild(option("", "年度を選ぶ"));
    YEARS.forEach(function (v) { yearSel.appendChild(option(String(v), v + "年")); });
    // URL の値は、一覧にあるものだけを使う（画面に出す文はここで持っている名前から作る）
    var year = YEARS.filter(function (v) { return String(v) === y; })[0] || 0;
    yearSel.value = year ? String(year) : "";
    fillSubjects(s);
    if (year && subSel.value) {
      $("knNowText").textContent = year + "年 " + labelOf(subSel.value, year);
      $("knNow").hidden = false;
      $("knSel").hidden = true;
    }
  }
  $("knChange").addEventListener("click", function () {
    $("knNow").hidden = true; $("knSel").hidden = false; yearSel.focus();
  });
  yearSel.addEventListener("change", function () { fillSubjects(subSel.value); });

  // ---------- 送る文 ----------
  function compose(v) {
    var lines = [HEAD];
    if (v.gaps.length) lines.push("何がずれているか：" + v.gaps.join("、"));
    if (v.goal) lines.push("自分の目標：" + v.goal);
    if (v.min) lines.push("かかった分：" + v.min + "分");
    if (v.note) lines.push(NOTE + v.note);
    return lines.join("\n");
  }
  function minutes() { return min.value.normalize("NFKC").trim().replace(/分$/, ""); }
  function noteText() { return text.value.trim() ? text.value : ""; }   // 空白だけなら無し。それ以外は書いたまま
  // ひとことの上限：800字から、いま選んでいるほかの行を引いた残り全部
  function noteMax() {
    var m = minutes();
    return TEXT_MAX - len(compose({gaps: chosen(gaps), goal: chosen(goals)[0] || "", min: /^\d{1,3}$/.test(m) ? m : "", note: ""})) - len("\n" + NOTE);
  }
  function recount() {
    var rest = noteMax() - len(noteText());
    count.textContent = rest >= 0 ? "あと " + rest + "字" : -rest + "字多いです";
    count.classList.toggle("over", rest < 0);
  }
  // 書いた分だけ、欄を下に伸ばす
  function grow() {
    if (!text.offsetParent) return;
    var y = window.scrollY;
    text.style.height = "auto";
    text.style.height = text.scrollHeight + text.offsetHeight - text.clientHeight + "px";
    window.scrollTo({top: y, behavior: "instant"});
  }
  function onlyOther() { var g = chosen(gaps); return g.length === 1 && g[0] === "その他"; }
  function syncTag() { $("knTextTag").textContent = onlyOther() ? "必須" : "任意"; }

  gaps.forEach(function (b) {
    b.addEventListener("click", function () { press(b, !pressed(b)); syncTag(); recount(); say(""); });
  });
  goals.forEach(function (b) {   // 1つだけ。もう一度押すと外れる
    b.addEventListener("click", function () {
      var on = !pressed(b);
      goals.forEach(function (x) { press(x, false); });
      press(b, on);
      recount();
    });
  });
  text.addEventListener("input", function () { recount(); grow(); });
  min.addEventListener("input", recount);
  window.addEventListener("resize", grow);   // 端末を横にしたとき
  [where, min].forEach(function (e) {   // 入力の途中の Enter で送ってしまわないように
    e.addEventListener("keydown", function (ev) { if (ev.key === "Enter") ev.preventDefault(); });
  });

  // ---------- 送る ----------
  // 端末ごとのランダムな文字列（report.js・social.js と同じ置き場）。サーバーは連打の守りに使う
  var memDev = null;
  function dev() {
    var d = null;
    try { d = localStorage.getItem("hoshitobu-social:dev"); } catch (e) { /* 保存できない機種 */ }
    if (d && /^[A-Za-z0-9_-]{16,64}$/.test(d)) return d;
    if (!memDev) {
      var a = new Uint8Array(18), chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
      window.crypto.getRandomValues(a);
      memDev = Array.prototype.map.call(a, function (x) { return chars[x % 64]; }).join("");
    }
    try { localStorage.setItem("hoshitobu-social:dev", memDev); } catch (e) { /* 同上 */ }
    return memDev;
  }
  // 知らせは、押した人の目に入る所に出す（スマホは下の帯に隠れるので、画面の中ほどへ送る）。
  // 入れ忘れ・入れ間違いは、その欄のすぐ下。送れなかったときは「送る」のすぐ上
  function say(t, field) {
    if (field) field.closest("fieldset").appendChild(msg);
    else form.insertBefore(msg, form.querySelector(".kn-send"));
    msg.textContent = t;
    if (!t) return;
    if (field) field.focus({preventScroll: true});
    msg.scrollIntoView({block: "center"});
  }
  function failed(reason) {
    say(reason.replace(/。$/, "") + "。書いた内容は残っています。");
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (busy) return;
    var year = Number(yearSel.value), sid = subSel.value;
    var w = where.value.trim(), note = noteText(), m = minutes();
    if (!year) return say("年度を選んでください。", yearSel);
    if (!sid) return say("科目を選んでください。", subSel);
    if (!chosen(gaps).length) return say("「どこがずれていますか」を1つ以上押してください。", gaps[0]);
    if (m && !/^[1-9]\d{0,2}$/.test(m)) return say("かかった時間は、分を数字で入れてください。", min);
    if (onlyOther() && !note) return say("「その他」を選んだときは、ひとことを書いてください。", text);
    if (len(note) > noteMax()) return say("ひとことは、あと" + (len(note) - noteMax()) + "字けずってください。", text);
    if (((note + " " + w).match(/https?:\/\//gi) || []).length > 2) return say("リンクは2つまでにしてください。", text);
    var api = window.SURVEY_API_URL;
    if (!api) return failed("いまは送れません。時間をおいてもう一度開いてください");

    var body = {action: "report", dev: dev(), year: year, sid: sid, where: w,
      text: compose({gaps: chosen(gaps), goal: chosen(goals)[0] || "", min: m, note: note})};
    if (hp.value) body.hp = hp.value;
    busy = true; btn.disabled = true; btn.textContent = "送っています…"; say("");
    fetch(api, {method: "POST", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)})
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (res && res.ok) {
          form.hidden = true; $("knDone").hidden = false;
          window.scrollTo(0, 0);
          $("knDoneText").focus({preventScroll: true});
        } else failed((res && res.error) || "送れませんでした。時間をおいてもう一度送ってください");
      })
      .catch(function () { failed("送れませんでした。電波を確かめて、もう一度送ってください"); })
      .then(function () { busy = false; btn.disabled = false; btn.textContent = "送る"; });
  });

  $("knAgain").addEventListener("click", function () {   // 年度と科目は残す
    gaps.concat(goals).forEach(function (b) { press(b, false); });
    where.value = min.value = text.value = "";
    say(""); syncTag(); recount();
    $("knDone").hidden = true; form.hidden = false; grow();
    window.scrollTo(0, 0);
    gaps[0].focus({preventScroll: true});
  });

  initSubject();
  recount();
  form.hidden = false;
  grow();   // 「戻る」で文が残っていたとき
})();
