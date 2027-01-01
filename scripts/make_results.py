"""Runs a study on every sample and saves the numbers of docs/REPORT.md. This takes about four minutes on two cores.

cd backend && python ../scripts/make_results.py
"""

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

import pandas as pd

from datagalaxy.engine.data import tidy
from datagalaxy.engine.study import run

TASKS = {"digits": "digit", "clothes": "kind", "beans": "bean", "deposits": "subscribed"}


def light(r: dict) -> dict:
    """Without the coordinates of the points, which nobody reads in a file."""
    drop = {"xy", "cells", "scores", "y", "where", "picture"}
    clean = lambda v: {k: clean(x) for k, x in v.items() if k not in drop} if isinstance(v, dict) else [clean(x) for x in v] if isinstance(v, list) else v  # noqa: E731
    return clean(r)


if __name__ == "__main__":
    out = {}
    for name, target in TASKS.items():
        start = time.time()
        d = tidy(pd.read_parquet(ROOT / "backend" / "samples" / f"{name}.parquet"))
        r = run(d, {"target": target, "size": "normal"})[0]
        out[name] = light(r)
        print(name, {m: round(r["maps"][m]["classes"]["value"], 3) for m in ("pca", "tsne", "umap")}, round(r["data"]["classes"]["value"], 3), f"{time.time() - start:.0f} s", flush=True)
        if name == "digits":
            (ROOT / "frontend" / "src" / "test").mkdir(parents=True, exist_ok=True)
            (ROOT / "frontend" / "src" / "test" / "study.json").write_text(json.dumps(run(d, {"target": target, "size": "quick"})[0], separators=(",", ":")), encoding="utf-8")
    (ROOT / "docs" / "results.json").write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
