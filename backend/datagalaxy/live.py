"""The dots come alive: what a selection has in common, and where new rows belong."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from . import jobs
from .db import Batch, Study
from .engine.data import DataError, show
from .engine.measure import fair

MAX_ROWS = 20_000


def as_bytes(d: pd.DataFrame) -> bytes:
    """Pixels from 0 to 255. Pictures with another range are stretched to it."""
    v = np.nan_to_num(d.to_numpy(float))
    low, high = float(v.min()), float(v.max())
    return ((v - low) / ((high - low) or 1) * 255).round().astype(np.uint8).tobytes()


def explain(a: Study, points: list[int]) -> dict:
    if not points:
        raise DataError("No point was chosen.")
    k, _ = jobs.kept(a.id)
    y, c = k.y, len(k.classes)
    at = np.zeros(len(y), bool)
    at[points] = True
    Z = k.P @ k.axes.parts  # back in the columns of the table, in usual spreads
    here, rest = Z[at].mean(0), Z[~at].mean(0) if (~at).any() else np.zeros(Z.shape[1])
    gap = here - rest
    count = np.bincount(y[at], minlength=c)
    out: dict = {"size": int(at.sum()), "counts": count.tolist(), "usual": np.bincount(y, minlength=c).tolist()}
    if k.space.side:
        out["picture"] = np.round(here + k.space.middle + _base(k), 4).tolist()
        return out
    spread = np.maximum(Z.std(0), 1e-9)
    top = np.argsort(-np.abs(gap / spread))[:7]
    out["columns"] = [{"name": k.space.names[i], "gap": float(gap[i] / spread[i])} for i in top]
    return out


def _base(k: jobs.Kept) -> np.ndarray:
    """The average picture, in the units of the space."""
    return np.array([n[2] / n[3] for n in k.space.numbers])


def place(db: Session, a: Study, d: pd.DataFrame, source: str, name: str) -> tuple[Batch, pd.DataFrame]:
    if not 0 < len(d) <= MAX_ROWS:
        raise DataError(f"Send between 1 and {MAX_ROWS:,} rows at a time.")
    k, _ = jobs.kept(a.id)
    q, target = k.place(d), a.setup["target"]
    out = pd.DataFrame({"likely class": [k.classes[i] for i in q["guess"]], "neighbours of this class": q["share"][np.arange(len(d)), q["guess"]], "unlike all others": np.where(q["far"], "yes", "no")})
    info: dict = {"unlike": int(q["far"].sum()), "counts": {k.classes[i]: int(n) for i, n in enumerate(np.bincount(q["guess"], minlength=len(k.classes))) if n}}
    if target in d and not pd.api.types.is_numeric_dtype(d[target]) or target in d and all(c.replace(".", "", 1).isdigit() for c in k.classes):
        y = d[target].map(lambda v: k.classes.index(show(v)) if show(v) in k.classes else -1).to_numpy(int)
        if (y >= 0).sum() >= 20:
            ok = q["guess"] == y
            info |= {"known": int((y >= 0).sum()), "right": fair(ok[y >= 0], y[y >= 0])}
            out.insert(1, "true class", [k.classes[i] if i >= 0 else None for i in y])
            inside, outside = (y >= 0) & ~q["far"], (y >= 0) & q["far"]
            if outside.sum() >= 5:
                info |= {"right_like": float(ok[inside].mean()), "right_unlike": float(ok[outside].mean())}
    for m, xy in q["xy"].items():
        out[f"{m}_x"], out[f"{m}_y"] = xy[:, 0], xy[:, 1]
    own = d[[c for c in d.columns if c != target][:12]].reset_index(drop=True)
    text = own.map(lambda v: None if v is None or pd.isna(v) else str(v)[:10] if isinstance(v, pd.Timestamp) else show(round(v, 6)) if isinstance(v, float) else str(v)).astype("string")
    file = jobs.new_id()
    pd.concat([out, text.rename(columns={c: f"{c} " for c in text.columns if c in out.columns})], axis=1).to_parquet(jobs.rows_of(file), index=False)
    b = Batch(study_id=a.id, source=source, name=name[:200], file=file, rows=len(d), info=info)
    db.add(b)
    db.commit()
    return b, out


def example(db: Session, a: Study, size: int) -> Batch:
    """Rows of the file that are not on the map. Their true classes are known."""
    _, at = jobs.kept(a.id)
    d = jobs.load(a.dataset_id)
    left = np.setdiff1d(np.flatnonzero(d[a.setup["target"]].notna().to_numpy()), at)
    left = np.random.default_rng(4).permutation(left)
    if not len(left):
        raise DataError("All rows are on the map.")
    start = a.example_at % len(left)
    part = d.loc[left[start : start + size]].reset_index(drop=True)
    a.example_at = 0 if start + size >= len(left) else start + size
    return place(db, a, part, "example", f"{len(part)} rows that are not on the map")[0]
