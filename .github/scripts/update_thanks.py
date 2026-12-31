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
    print("トップの数は変わっていない：", old)
else:
    path.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
    print("トップの数：", old, "→", out)

import split_stats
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

creq = urllib.request.Request(m.group(1) + ("&" if "?" in m.group(1) else "?") + "action=config", headers={"User-Agent": "hoshitobu-survey-thanks"})
try:
    with urllib.request.urlopen(creq, timeout=120) as r:
        c = json.loads(r.read().decode("utf-8"))
except Exception as ex:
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

sys.dont_write_bytecode = True
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import split_stats
if changed or split_stats.missing():
    split_stats.split()
