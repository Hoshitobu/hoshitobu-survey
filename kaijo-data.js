/* 「みんなで解こう 共通テスト」の会場（kaijo.html）の回の表。2026-12-02
 * 正本は 共通テスト過去問解説\_横断\企画_みんなで解く_日程.md（11/25 決定・同日の組み直しのあと）。日程を変えたら、ここも直す。
 * 本人「会場ページを作って、そこで解かせるのはいかがでしょう。Youtube と連携可能だし」
 *
 * 1回＝1日。時計の動画は2本（1日目の科目・2日目の科目）。
 *   id      … 回の id（kaijo.html?r=<id>。集計サーバーの回の id にもなるので、一度決めたら変えない）
 *   date    … 日付（日本の日付）
 *   year・kind … 過去問演習（kakomon-data.js の KAKOMON_EXAMS）の年度と試験。パックの回は kind:"pack"、逃した回は kind:"free"
 *   course  … 時程（下の KAIJO_TIMES の new か old）
 *   videos  … part 1＝1日目の科目、part 2＝2日目の科目
 *     id    … YouTube の動画 id（https://youtu.be/<ここ>）。未定は ""（ページには「準備中」とチャンネルへの入口）
 *     start … プレミア公開の始まりの時刻（告知と同じ）
 *     at    … 最初の試験の「解答を始めてください」が、動画の何秒目か。未定は null（当日はいまの時刻で時計を出す）
 * 動画ができたら id と at を入れる（sitemap-nav.js の MINNAS の url とそろえる）。
 */
window.KAIJO_CHANNEL = "https://www.youtube.com/channel/UCr70QjMPBkxJ1PT0CQhJvQA";

/* 時程（分の単位。sids はその枠で解く科目の、過去問演習の sid）
 * new：新課程（2025・2026、パック）。日程のメモの「1日の時間割」のとおり
 * old：旧課程（2021〜2024）。数学ⅡB 60分・国語 80分・情報Ⅰなし。時計の動画（旧課程の2本）ができたら、時刻をその動画に合わせて確かめる */
window.KAIJO_TIMES = {
  "new": {
    1: [
      {name: "地理歴史・公民（第1解答科目）", from: "08:30", to: "09:30", sids: ["geo", "jhist", "whist", "ethics", "polieco"]},
      {name: "地理歴史・公民（第2解答科目）", from: "09:40", to: "10:40", sids: ["geo", "jhist", "whist", "ethics", "polieco"]},
      {name: "国語", from: "10:55", to: "12:25", sids: ["kokugo"]},
      {name: "英語リーディング", from: "13:05", to: "14:25", sids: ["eng_r"]},
      {name: "英語リスニング", from: "14:35", to: "15:05", sids: ["eng_l"]}
    ],
    2: [
      {name: "理科（第1解答科目）", from: "15:20", to: "16:20", sids: ["phys", "chem", "bio", "earth", "phys_basic", "chem_basic", "bio_basic", "earth_basic"]},
      {name: "理科（第2解答科目）", from: "16:30", to: "17:30", sids: ["phys", "chem", "bio", "earth", "phys_basic", "chem_basic", "bio_basic", "earth_basic"]},
      {name: "数学①（数学Ⅰ・A）", from: "17:45", to: "18:55", sids: ["math1a"]},
      {name: "数学②（数学Ⅱ・B・C）", from: "19:05", to: "20:15", sids: ["math2bc"]},
      {name: "情報Ⅰ", from: "20:25", to: "21:25", sids: ["info1"]}
    ]
  },
  "old": {
    1: [
      {name: "地理歴史・公民（第1解答科目）", from: "08:30", to: "09:30", sids: []},
      {name: "地理歴史・公民（第2解答科目）", from: "09:40", to: "10:40", sids: []},
      {name: "国語", from: "10:55", to: "12:15", sids: ["kokugo"]},
      {name: "英語リーディング", from: "13:05", to: "14:25", sids: ["eng_r"]},
      {name: "英語リスニング", from: "14:35", to: "15:05", sids: ["eng_l"]}
    ],
    2: [
      {name: "理科（第1解答科目）", from: "15:20", to: "16:20", sids: ["phys", "chem", "bio", "earth", "phys_basic", "chem_basic", "bio_basic", "earth_basic"]},
      {name: "理科（第2解答科目）", from: "16:30", to: "17:30", sids: ["phys", "chem", "bio", "earth", "phys_basic", "chem_basic", "bio_basic", "earth_basic"]},
      {name: "数学①（数学Ⅰ・A）", from: "17:45", to: "18:55", sids: ["math1a"]},
      {name: "数学②（数学Ⅱ・B）", from: "19:05", to: "20:05", sids: ["math2bc"]}
    ]
  }
};

// パックの回で点数を入れられる科目（新課程。満点は本番と同じ）
window.KAIJO_PACK_SUBJECTS = [
  {sid: "geo", name: "地理総合・地理探究", full: 100}, {sid: "jhist", name: "歴史総合・日本史探究", full: 100},
  {sid: "whist", name: "歴史総合・世界史探究", full: 100}, {sid: "ethics", name: "公共・倫理", full: 100},
  {sid: "polieco", name: "公共・政治・経済", full: 100},
  {sid: "kokugo", name: "国語", full: 200}, {sid: "eng_r", name: "英語リーディング", full: 100}, {sid: "eng_l", name: "英語リスニング", full: 100},
  {sid: "phys", name: "物理", full: 100}, {sid: "chem", name: "化学", full: 100}, {sid: "bio", name: "生物", full: 100}, {sid: "earth", name: "地学", full: 100},
  {sid: "phys_basic", name: "物理基礎", full: 50}, {sid: "chem_basic", name: "化学基礎", full: 50},
  {sid: "bio_basic", name: "生物基礎", full: 50}, {sid: "earth_basic", name: "地学基礎", full: 50},
  {sid: "math1a", name: "数学Ⅰ・数学Ａ", full: 100}, {sid: "math2bc", name: "数学Ⅱ・数学Ｂ・数学Ｃ", full: 100},
  {sid: "info1", name: "情報Ⅰ", full: 100}
];

window.KAIJO_ROUNDS = [
  {id: "2026-honshi", date: "2026-11-29", title: "2026 本試", year: 2026, kind: "本試験", course: "new",
   videos: [{part: 1, id: "Gcr4PpO0fs4", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2025-honshi", date: "2026-12-06", title: "2025 本試", year: 2025, kind: "本試験", course: "new",
   videos: [{part: 1, id: "ect3Te1fJLs", start: "08:15", at: 900}, {part: 2, id: "sRSm5y5TmkI", start: "15:10", at: 600}]},
  {id: "2024-honshi", date: "2026-12-13", title: "2024 本試", year: 2024, kind: "本試験", course: "old",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2023-honshi", date: "2026-12-22", title: "2023 本試", year: 2023, kind: "本試験", course: "old",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2022-honshi", date: "2026-12-24", title: "2022 本試", year: 2022, kind: "本試験", course: "old",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2024-tsuishi", date: "2026-12-29", title: "2024 追試", year: 2024, kind: "追試験", course: "old",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2025-tsuishi", date: "2026-12-31", title: "2025 追試", year: 2025, kind: "追試験", course: "new",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2026-tsuishi", date: "2027-01-02", title: "2026 追試", year: 2026, kind: "追試験", course: "new",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "2021-honshi", date: "2027-01-04", title: "2021 本試（第1日程）", year: 2021, kind: "本試験", course: "old",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "pack-momo", date: "2027-01-06", title: "桃パック", kind: "pack", course: "new",
   note: "パックは自分で買ったものを使います。問題はこのサイトにはありません。",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "nogashi", date: "2027-01-08", title: "逃した回の問題", kind: "free", course: "new",
   note: "これまでの回で解けなかった年度を、時計に合わせて解きます。点数は、その年度の回の会場で送れます。",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]},
  {id: "pack-ao", date: "2027-01-09", title: "青パック（本番1週間前の通し）", kind: "pack", course: "new",
   note: "パックは自分で買ったものを使います。問題はこのサイトにはありません。",
   videos: [{part: 1, id: "", start: "08:15", at: null}, {part: 2, id: "", start: "15:10", at: null}]}
];
