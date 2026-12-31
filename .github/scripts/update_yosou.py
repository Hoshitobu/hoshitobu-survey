# 予想平均点（「本番なら」）を受け取り、確かめてから honban-yosou.json に書く（yosou.yml から呼ぶ）。
# 数は Apps Script の yosou.gs が計算する。形がおかしいとき・急に数が減ったときは、書きかえずに止める（ページは前の数のまま）。
import base64
import io
import gzip
import json
import math
import os
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
raw = os.environ.get("YOSOU_DATA", "")
with gzip.GzipFile(fileobj=io.BytesIO(base64.b64decode(raw, validate=True))) as f:
    text = f.read(400_001)
if len(text) > 400_000:
    sys.exit("大きすぎる")
d = json.loads(text.decode("utf-8"))
cfg = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
subj = {s["name"]: s["max"] for s in cfg["subjects"]}
books = {b["name"] for b in cfg["books"]}
if set(d) != {"date", "cells"} or not re.fullmatch(r"\d{4}/\d{1,2}/\d{1,2} \d{1,2}:\d{2}", str(d["date"])):
    sys.exit("形が違う")
cells, skip = {}, 0
for k, v in d["cells"].items():
    p = k.split("|")
    if len(p) != 3 or p[0] not in subj or p[1] not in books or not re.fullmatch(r"\d{0,2}", p[2]):
        skip += 1   # 集計に無い科目・問題集は、出さない
        continue
    if not isinstance(v, list) or len(v) not in (1, 2) or not all(type(x) in (int, float) and math.isfinite(x) and 0 <= x <= 200 for x in v) or v[0] > subj[p[0]] * (1 if p[0] != "英語R" else 2):
        sys.exit(f"おかしな値：{k} {v}")
    cells[k] = v
path = ROOT / "honban-yosou.json"
old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"cells": {}}
if len(cells) < max(100, len(old["cells"]) * .8):
    sys.exit(f"数が急に減った：{len(old['cells'])} → {len(cells)}")
if old["cells"] == cells:
    print("予想は変わっていない", len(cells))
else:
    n = sum(old["cells"].get(k) != v for k, v in cells.items())
    path.write_text(json.dumps({"date": d["date"], "cells": cells}, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("予想を書きかえた：", len(cells), "個、変わったのは", n, "個、外したのは", skip, "個")
