# stats.json（全科目、約1.3MB）を、科目のページごとの小さいファイルに分ける（2026-12-29 持ち主「科目ごとにページを分割してほしい」）。
#   shuukei/data/<page>.json … その科目の practice と honban の行、generatedAt、minN
#   shuukei/data/index.json  … 入口（results.html）が読む：参加者の数、ページごとの回の数
# 中身が同じファイルは書きかえない（generatedAt だけの違いは見ない）。update_thanks.py の最後で呼ぶ。標準ライブラリだけ。
# 科目とページの対応は、この PAGES が正本（build_shuukei.py がページと pages.js を作るときに読む）。
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "shuukei" / "data"


def P(id, kyoka, name, subs=None, old=(), short=None):
    return {"id": id, "kyoka": kyoka, "name": name, "short": short or name, "subs": subs or [name], "old": list(old)}


PAGES = [
    P("eng_r", "英語", "英語R"), P("eng_l", "英語", "英語L"),
    P("math1a", "数学", "数学IA"), P("math2bc", "数学", "数学IIBC"),
    P("kokugo", "国語", "国語"),
    P("info1", "情報", "情報I"),
    P("phys", "理科", "物理"), P("chem", "理科", "化学"), P("bio", "理科", "生物"), P("earth", "理科", "地学"),
    P("phys_basic", "理科基礎", "物理基礎"), P("chem_basic", "理科基礎", "化学基礎"), P("bio_basic", "理科基礎", "生物基礎"), P("earth_basic", "理科基礎", "地学基礎"),
    P("geo", "社会", "地理総合・地理探究", ["地理総合・地理探究", "地理総合・歴史総合・公共"], ["地理B", "地理A"], "地理"),
    P("jhist", "社会", "歴史総合・日本史探究", None, ["日本史B", "日本史A"], "日本史"),
    P("whist", "社会", "歴史総合・世界史探究", None, ["世界史B", "世界史A"], "世界史"),
    P("polieco", "社会", "公共・政治経済", None, ["政治・経済", "倫理，政治・経済"], "政経"),
    P("ethics", "社会", "公共・倫理", None, ["倫理", "現代社会"], "倫理"),
]
GROUP_KIND = {"共通テスト過去問": "kakomon", "予想問題パック": "pack", "予想問題集": "yosou", "センター試験過去問": "center", "模試": "moshi"}


def kind_of(book, groups):   # shuukei.js の cellOrder と同じ分け方
    if book in groups:
        return GROUP_KIND.get(groups[book], "sonota")
    return "kakomon" if re.match(r"20\d\d(本試|追試|第[12]日程)", book) else "sonota"


def load(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def save(path, data):   # generatedAt を除いて同じなら書きかえない
    strip = lambda d: {k: v for k, v in (d or {}).items() if k != "generatedAt"}
    old = load(path)
    if old is not None and strip(old) == strip(data):
        return False
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    return True


MIN_N = 3   # これより少ない人数の平均・順位は、公開するデータに入れない。2人だと、平均×2から自分の点を引けば相手の点がわかる（2026-12-29）


def kakusu(s):
    """集計サーバーの設定が古くても、サイトに置く前に、少ない人数の欄を空にする"""
    if not s or (s.get("minN") or 0) >= MIN_N:
        return s

    def naka(x):
        if isinstance(x, list):
            return [naka(y) for y in x]
        if isinstance(x, dict):
            if isinstance(x.get("n"), int) and x["n"] < MIN_N:
                return {k: (v if k in ("band", "q", "grade") else None) for k, v in x.items()}
            return {k: naka(v) for k, v in x.items()}
        return x
    for k in ("practice", "honban"):
        for r in s.get(k) or []:
            few = r.get("n") is None or r["n"] < MIN_N
            for c in list(r):
                if few and c in ("n", "mean", "median", "ranking", "items", "sections", "bandSections", "grades"):
                    r[c] = None
                elif isinstance(r[c], list) and c != "ranking":
                    r[c] = naka(r[c])
    s["minN"] = MIN_N
    return s


# 予想問題集の選び方（books.html）に出す、本ごとの記録の数。3人以上が解いた回だけを足す（2026-12-29 持ち主「予想問題集の方も、販促のために」）
HON = {"sundai": "駿台 実戦問題集（青本）", "kawai": "河合 共通テスト総合問題集（黒本）", "zkai": "Z会 実戦模試（緑本）"}
HAKO = {"sundai": "2027 青パック（駿台 市販）", "kawai": "2027 桃パック（河合 市販）", "zkai": "2027 緑パック（Z会 市販）"}


def hon(practice):
    page = {s: p["id"] for p in PAGES for s in p["subs"]}

    def kazu(name):
        o = {}
        for r in practice:
            if r["book"] == name and r["subject"] in page and (r.get("n") or 0) >= MIN_N:
                o[page[r["subject"]]] = o.get(page[r["subject"]], 0) + r["n"]
        return {"n": sum(o.values()), "s": o}
    return {"books": {k: {"name": v, **kazu(v)} for k, v in HON.items()}, "packs": {k: {"name": v, **kazu(v)} for k, v in HAKO.items()}}


def missing():
    return any(not (OUT / f"{n}.json").exists() for n in ["index", "books", "ten"] + [p["id"] for p in PAGES])


def split():
    stats = kakusu(load(ROOT / "stats.json"))
    if not stats or not stats.get("ok"):
        print("stats.json が読めないので、分けない")
        return
    cfg = load(ROOT / "config.json") or {}
    groups = {b["name"]: ("予想問題集" if b["id"] in ("plearnsc", "psundaiv") else b.get("group")) for b in cfg.get("books", [])}
    known = {s for p in PAGES for s in p["subs"] + p["old"]}
    unknown = {r["subject"] for r in stats["practice"] + stats["honban"]} - known
    if unknown:
        print("どのページにも入らない科目（PAGES に足す）：", sorted(unknown))
    OUT.mkdir(parents=True, exist_ok=True)
    pages, digest, wrote = {}, hashlib.sha1(), 0
    for p in PAGES:
        mine = set(p["subs"] + p["old"])
        d = {"ok": True, "generatedAt": stats.get("generatedAt"), "minN": stats.get("minN"),
             "practice": [r for r in stats["practice"] if r["subject"] in mine],
             "honban": []}   # 本番は人数だけ。stats.json から honban.html が読む（2026-12-29）
        wrote += save(OUT / f"{p['id']}.json", d)
        digest.update(json.dumps([d["minN"], d["practice"], d["honban"]], ensure_ascii=False, sort_keys=True).encode())
        kinds = {}
        for r in d["practice"]:
            if r["subject"] in p["subs"]:
                k = kind_of(r["book"], groups)
                kinds[k] = kinds.get(k, 0) + 1
        honban = sum(1 for r in d["honban"] if r["subject"] in p["subs"])
        if honban:
            kinds["honban"] = honban
        rows = d["practice"] + d["honban"]
        pages[p["id"]] = {"rows": len(rows), "scores": sum(r.get("n") or 0 for r in rows), "kinds": kinds,
                          "old": sum(1 for r in rows if r["subject"] in p["old"])}
    wrote += save(OUT / "books.json", {"ok": True, "generatedAt": stats.get("generatedAt"), **hon(stats["practice"])})
    # 分析・成績の推移のページ（site-ichi.js）が、サイト内の順位と偏差値を出すのに読む：回ごとの [点, 人数, 点, 人数, …]。3人以上の回だけ（2026-12-29）
    cells = {}
    for r in stats["practice"]:
        if (r.get("n") or 0) >= MIN_N and r.get("ranking"):
            c = {}
            for x in r["ranking"]:
                c[x["score"]] = c.get(x["score"], 0) + 1
            cells[f"{r['subject']}|{r['book']}|{'' if r['round'] is None else r['round']}"] = [v for s in sorted(c) for v in (s, c[s])]
    wrote += save(OUT / "ten.json", {"ok": True, "generatedAt": stats.get("generatedAt"), "minN": stats.get("minN"), "cells": cells})
    # nin：回ごとの、点数を送った人の数（3人以上の回だけ）。合計の表のマスに「24人」と出す（2026-12-29 本人）
    nin = {}
    for r in stats["practice"]:
        if (r.get("n") or 0) >= MIN_N:
            nin.setdefault(r["subject"], {})[f"{r['book']}|{'' if r['round'] is None else r['round']}"] = r["n"]
    # rev：どこかのページの中身が変われば index も書きかわり、generatedAt が新しくなる
    wrote += save(OUT / "index.json", {"ok": True, "generatedAt": stats.get("generatedAt"), "minN": stats.get("minN"),
                                       "respondents": stats.get("respondents"), "activity": stats.get("activity"),
                                       "rev": digest.hexdigest()[:12], "pages": pages, "nin": nin,
                                       # few：解いた人が5人未満の回。予想が当たるかを確かめたのは5人以上の回だけなので、合計の表では薄い色の「参考」にする（2026-12-29）
                                       "few": sorted(f"{r['subject']}|{r['book']}|{'' if r['round'] is None else r['round']}" for r in stats["practice"] if (r.get("n") or 0) < 5)})
    print(f"科目ごとのファイル：{wrote}個を書きかえた")


if __name__ == "__main__":
    split()
