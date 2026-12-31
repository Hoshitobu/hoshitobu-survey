# トップの「現在の参加者数は○人、記録された点数は○件です（○時点）」の数を、10分ごとに新しくする（GitHub Actions の thanks.yml から呼ぶ）。
# 集計サーバー（Apps Script）の stats を1回だけ読み、thanks.json に書く。トップのページは開いたときに thanks.json を読む（集計サーバーは呼ばない）。
# 数が取れなかった日は thanks.json を書きかえない（前の数のまま）。
import datetime as dt
import json
import pathlib
import re
import sys
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
cfg = (ROOT / "app-config.js").read_text(encoding="utf-8")
m = re.search(r'SURVEY_API_URL\s*=\s*"([^"]+)"', cfg)
if not m or not m.group(1).startswith("https://"):
    sys.exit("app-config.js に集計サーバーの URL がない")
url = m.group(1) + ("&" if "?" in m.group(1) else "?") + "action=stats"

# Cloudflare の「点数の箱」に、まだ表へ渡していない点数があれば、先に渡させる（2026-12-29）。箱が無い・読めないときは、そのまま進む
import time
try:
    for _ in range(3):
        with urllib.request.urlopen(urllib.request.Request("https://hoshitobu-question.hoshitobu.workers.dev/p", headers={"User-Agent": "Mozilla/5.0 hoshitobu-survey-thanks"}), timeout=20) as r:
            hako = json.loads(r.read().decode("utf-8"))
        if hako.get("hako") != 1 or not hako.get("machi"):
            break
        print("箱で待っている点数：", hako["machi"], "回分")
        time.sleep(12)
except Exception as ex:
    print("箱を読めなかった：", type(ex).__name__)

req = urllib.request.Request(url, headers={"User-Agent": "hoshitobu-survey-thanks"})
with urllib.request.urlopen(req, timeout=120) as r:
    s = json.loads(r.read().decode("utf-8"))
n = s.get("respondents")
total = (s.get("activity") or {}).get("total")
if not s.get("ok") or not isinstance(n, int) or not isinstance(total, int):
    print("数が取れなかったので、前の数のまま：", {k: s.get(k) for k in ("ok", "error", "respondents")})
    sys.exit(0)

JST = dt.timezone(dt.timedelta(hours=9))
try:
    at = dt.datetime.fromisoformat(str(s.get("generatedAt")).replace("Z", "+00:00")).astimezone(JST)
except ValueError:
    at = dt.datetime.now(JST)
out = {"respondents": n, "records": total, "at": f"{at.year}/{at.month}/{at.day} {at.hour}:{at.minute:02d}"}
path = ROOT / "thanks.json"
old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
if old and old.get("respondents") == n and old.get("records") == total:
    print("トップの数は変わっていない：", old)   # 時点だけが変わる記録を、10分ごとに増やさないため
else:
    path.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
    print("トップの数：", old, "→", out)

# 集計そのもの（stats.json）：集計ページ・点数のマス目・演習アプリが、集計サーバーより先にこれを読む。
# 中身が変わったときだけ書きかえる（generatedAt だけの違いは見ない）
import split_stats   # noqa: E402
spath = ROOT / "stats.json"
s = split_stats.kakusu(s)
changed = False
try:
    sold = json.loads(spath.read_text(encoding="utf-8")) if spath.exists() else None
except ValueError:
    sold = None
strip = lambda d: {k: v for k, v in (d or {}).items() if k != "generatedAt"}
if sold and strip(sold) == strip(s):
    print("集計は変わっていない")
else:
    spath.write_text(json.dumps(s, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("集計を書きかえた：", s.get("generatedAt"), f"{spath.stat().st_size:,} バイト")
    changed = True

# 科目・問題集・学力帯の決まり（config.json）：ほとんど変わらないが、読むのに数秒かかるので同じように書き出す
creq = urllib.request.Request(m.group(1) + ("&" if "?" in m.group(1) else "?") + "action=config", headers={"User-Agent": "hoshitobu-survey-thanks"})
try:
    with urllib.request.urlopen(creq, timeout=120) as r:
        c = json.loads(r.read().decode("utf-8"))
except Exception as ex:   # 読めなかったときは前のまま
    c = None
    print("決まりが読めなかった：", ex)
if c and c.get("ok"):
    cpath = ROOT / "config.json"
    cold = cpath.read_text(encoding="utf-8") if cpath.exists() else None
    cnew = json.dumps(c, ensure_ascii=False, separators=(",", ":")) + "\n"
    if cold != cnew:
        cpath.write_text(cnew, encoding="utf-8")
        print("決まりを書きかえた")
    else:
        print("決まりは変わっていない")

# 科目ごとのページ用に分ける（shuukei/data）。stats.json が変わったときと、分けたファイルが足りないとき
sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import split_stats
if changed or split_stats.missing():
    split_stats.split()
