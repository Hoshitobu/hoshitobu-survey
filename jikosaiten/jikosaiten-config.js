/* 共通テストの自己採点（jikosaiten.html）の設定。本人の要望（2026-12-02「本番当日の自己採点」）。
 *
 * 2027 本番は採点しない（2026-12-29 持ち主）。合計点を honban.html で入れる。下の honban の科目・日程・時刻は honban/honban.js が使う。
 * 練習の年度を足すとき：
 *   センターが「正解」を出したら、work/build_answers.py で answers/<試験id>.json を作って公開するだけ。
 *   （例）PYTHONUTF8=1 python build_answers.py 2027-honshi-chem=https://www.dnc.ac.jp/…/化学の正解.pdf
 *   JSON があればページは採点し、まだ無ければ「正解の公表を待っています」と出して入力だけ受け付ける。
 *   このファイルは書きかえなくてよい（科目を足す・日程が変わるときだけ直す）。
 *
 * exams の1行：id（kakomon-data.js と同じ形）・sid（点数集計の科目id）・day（1日目／2日目）・full（満点）・
 *   template（正解が出る前に、入力の並びの見本にする前の年の試験。解答番号の数は画面で足し引きできる）
 */
window.JIKOSAITEN = {
  honban: {
    year: 2027,
    label: "2027 本番",
    days: {1: "1月16日（土）", 2: "1月17日（日）"},
    // 「1日目の夜は点数を見ない」をオンにしているとき、本番の点数をこの時刻まで隠す（2日目の最後の科目が終わる時刻。
    // 2026年は 情報Ⅰ が 17:10〜18:10。2027年の時間割が出たら確かめる）
    // （2027年の情報Ⅰは 17:00〜18:00。センターの「受験上の注意」で確かめた）
    hideUntil: "2027-01-17T18:10:00+09:00",
    openFrom: "2027-01-16T18:20:00+09:00",   // 点数を入れられる時刻（1日目のリスニングが 18:20 に終わる）。honban.html が使う
    exams: [
      {id: "2027-honshi-geo",        sid: "geo",        day: 1, full: 100, template: "2026-honshi-geo"},
      {id: "2027-honshi-jhist",      sid: "jhist",      day: 1, full: 100, template: "2026-honshi-jhist"},
      {id: "2027-honshi-whist",      sid: "whist",      day: 1, full: 100, template: "2026-honshi-whist"},
      {id: "2027-honshi-ethics",     sid: "ethics",     day: 1, full: 100, template: "2026-honshi-ethics"},
      {id: "2027-honshi-polieco",    sid: "polieco",    day: 1, full: 100, template: "2026-honshi-polieco"},
      {id: "2027-honshi-chirekikou", sid: "chirekikou", day: 1, full: 100},
      {id: "2027-honshi-kokugo",     sid: "kokugo",     day: 1, full: 200, template: "2026-honshi-kokugo"},
      {id: "2027-honshi-eng_r",      sid: "eng_r",      day: 1, full: 100, template: "2026-honshi-eng_r"},
      {id: "2027-honshi-eng_l",      sid: "eng_l",      day: 1, full: 100, template: "2026-honshi-eng_l"},
      {id: "2027-honshi-phys_basic", sid: "phys_basic", day: 2, full: 50,  template: "2026-honshi-phys_basic"},
      {id: "2027-honshi-chem_basic", sid: "chem_basic", day: 2, full: 50,  template: "2026-honshi-chem_basic"},
      {id: "2027-honshi-bio_basic",  sid: "bio_basic",  day: 2, full: 50,  template: "2026-honshi-bio_basic"},
      {id: "2027-honshi-earth_basic",sid: "earth_basic",day: 2, full: 50,  template: "2026-honshi-earth_basic"},
      {id: "2027-honshi-phys",       sid: "phys",       day: 2, full: 100, template: "2026-honshi-phys"},
      {id: "2027-honshi-chem",       sid: "chem",       day: 2, full: 100, template: "2026-honshi-chem"},
      {id: "2027-honshi-bio",        sid: "bio",        day: 2, full: 100, template: "2026-honshi-bio"},
      {id: "2027-honshi-earth",      sid: "earth",      day: 2, full: 100, template: "2026-honshi-earth"},
      {id: "2027-IA",                sid: "math1a",     day: 2, full: 100, template: "2026-IA"},
      {id: "2027-IIBC",              sid: "math2bc",    day: 2, full: 100, template: "2026-IIBC"},
      {id: "2027-honshi-info1",      sid: "info1",      day: 2, full: 100, template: "2026-honshi-info1"},
    ],
  },
  // 練習（リハーサル）に出す年度。answers/index.json にある試験のうち、この年度のもの
  rehearsalYears: [2026, 2025],
  // マークシートの印刷に出さない回（用紙の数学の欄は − と 0〜9 だけで、a・b・c をマークする問題があるため）
  marksheetSkip: ["2022-tsuishi-math2bc", "2023-IIB", "2024-tsuishi-math2bc"],
  // 科目の画面の名前（点数集計の科目id → 名前）
  names: {
    math1a: "数学Ⅰ・数学Ａ", math2bc: "数学Ⅱ・数学Ｂ・数学Ｃ", kokugo: "国語", eng_r: "英語（リーディング）", eng_l: "英語（リスニング）",
    phys: "物理", chem: "化学", bio: "生物", earth: "地学", phys_basic: "物理基礎", chem_basic: "化学基礎",
    bio_basic: "生物基礎", earth_basic: "地学基礎", info1: "情報Ⅰ", geo: "地理総合・地理探究",
    jhist: "歴史総合・日本史探究", whist: "歴史総合・世界史探究", ethics: "公共・倫理", polieco: "公共・政治経済",
    chirekikou: "地理総合・歴史総合・公共",
    // 2021〜2024 の旧課程
    chiri_a: "地理A", chiri_b: "地理B", nihonshi_a: "日本史A", nihonshi_b: "日本史B", sekaishi_a: "世界史A", sekaishi_b: "世界史B",
    gensha: "現代社会", rinri: "倫理", seikei: "政治・経済", rinsei: "倫理，政治・経済",
  },
  // 点数集計の科目の名前（集計の欄を探すのに使う。kakomon-data.js の survey.subject と同じ）
  surveyNames: {
    math1a: "数学IA", math2bc: "数学IIBC", kokugo: "国語", eng_r: "英語R", eng_l: "英語L", phys: "物理", chem: "化学",
    bio: "生物", earth: "地学", phys_basic: "物理基礎", chem_basic: "化学基礎", bio_basic: "生物基礎", earth_basic: "地学基礎",
    info1: "情報I", geo: "地理総合・地理探究", jhist: "歴史総合・日本史探究", whist: "歴史総合・世界史探究",
    ethics: "公共・倫理", polieco: "公共・政治経済",
    chiri_a: "地理A", chiri_b: "地理B", nihonshi_a: "日本史A", nihonshi_b: "日本史B", sekaishi_a: "世界史A", sekaishi_b: "世界史B",
    gensha: "現代社会", rinri: "倫理", seikei: "政治・経済", rinsei: "倫理，政治・経済",
  },
};
