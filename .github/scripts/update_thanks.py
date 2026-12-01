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
    print("数は変わっていないので、書きかえない：", old)   # 時点だけが変わる記録を、10分ごとに増やさないため
    sys.exit(0)
path.write_text(json.dumps(out, ensure_ascii=False) + "\n", encoding="utf-8")
print("前：", old, "→ 今：", out)
