"""Reading the user's table, and deciding what the colours of the map are."""

from __future__ import annotations

import io
import re
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from ..config import MAX_COLUMNS, MAX_ROWS


class DataError(ValueError):
    """A problem the user can fix. The message is shown as it is."""


def read_table(name: str, raw: bytes) -> pd.DataFrame:
    if not raw.strip():
        raise DataError("The file is empty.")
    ext = Path(name).suffix.lower()
    try:
        if ext in {".parquet", ".pq"}:
            d = pd.read_parquet(io.BytesIO(raw))
        elif ext in {".xlsx", ".xlsm"}:
            d = pd.read_excel(io.BytesIO(raw))
        elif ext in {".csv", ".tsv", ".txt", ""}:
            d = _read_text(raw)
        else:
            raise DataError(f"Files of type {ext} are not supported. Use CSV, Excel (.xlsx) or Parquet.")
    except DataError:
        raise
    except Exception as e:
        raise DataError("This file could not be read as a table. Open it, save it again as CSV with one header row, and retry.") from e
    return tidy(d)


def _read_text(raw: bytes) -> pd.DataFrame:
    if b"\x00" in raw[:4096]:
        raise DataError("This does not look like a CSV file. Export your table as CSV and try again.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = raw.decode("cp1252", errors="replace")
    head = re.sub(r'"[^"]*"', "", text.split("\n", 1)[0])
    return pd.read_csv(io.StringIO(text), sep=max(",;\t|", key=head.count), low_memory=False)


def tidy(d: pd.DataFrame, least: int = 1) -> pd.DataFrame:
    d = d.copy()
    d.columns = [str(c).strip() or f"column_{i + 1}" for i, c in enumerate(d.columns)]
    twice = d.columns[d.columns.duplicated()]
    if len(twice):
        raise DataError(f"Two columns have the same name: {twice[0]}. Rename one of them.")
    d = d.dropna(axis=0, how="all").reset_index(drop=True)
    if d.shape[1] > MAX_COLUMNS:
        raise DataError(f"The file has {d.shape[1]} columns. The limit is {MAX_COLUMNS}.")
    if len(d) > MAX_ROWS:
        raise DataError(f"The file has {len(d):,} rows. The limit is {MAX_ROWS:,}. Keep the newest rows.")
    if len(d) < least:
        raise DataError("The file has no rows.")
    for c in d.columns:
        s = d[c]
        if isinstance(s.dtype, pd.DatetimeTZDtype):
            d[c] = s.dt.tz_convert("UTC").dt.tz_localize(None)
        elif pd.api.types.is_datetime64_any_dtype(s):
            pass
        elif pd.api.types.is_bool_dtype(s):
            d[c] = s.astype(object).map(lambda v: None if pd.isna(v) else str(v))
        elif pd.api.types.is_numeric_dtype(s):
            d[c] = s.astype("float64").replace([np.inf, -np.inf], np.nan)
        else:
            d[c] = s.astype(object).map(lambda v: None if pd.isna(v) else str(v).strip())
    return d


def is_text(s: pd.Series) -> bool:
    return not (pd.api.types.is_numeric_dtype(s) or pd.api.types.is_datetime64_any_dtype(s))


def to_time(s: pd.Series) -> pd.Series:
    if pd.api.types.is_datetime64_any_dtype(s):
        return s
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return pd.to_datetime(s, errors="coerce", format="mixed", utc=True).dt.tz_localize(None)


def looks_like_time(s: pd.Series) -> bool:
    if pd.api.types.is_datetime64_any_dtype(s):
        return True
    if not is_text(s) or s.nunique() < 10:
        return False
    head = s.dropna().head(200).astype(str)
    return bool(head.str.contains(r"\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}").mean() > 0.9 and to_time(head).notna().mean() > 0.95)


def show(v: object) -> str:
    return str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)


CLASSES = 12  # most different outcomes of a class target
WORDS = re.compile(r"target|label|^y$|outcome|result|class|kind|type|species|category|variety|group|digit|subscri|default|churn|fraud|quality|grade", re.I)


def _like_a_label(c: dict, cols: list[dict]) -> float:
    """How much a column looks like the name of a class. Texts do, pixels do not."""
    few = min((v["count"] for v in c["values"]), default=0)
    return 4 * (c["kind"] == "text") + 3 * bool(WORDS.search(c["name"])) - 6 * (c["task"] != "number" and few < 10) - 2 * (c["task"] == "number") - 4 * bool(re.search(r"\d$", c["name"])) + (c is cols[0] or c is cols[-1])


def describe(d: pd.DataFrame) -> dict:
    """What the setup page needs: columns, likely roles, and the first rows."""
    cols = []
    for c in d.columns:
        s = d[c]
        u = int(s.nunique())
        kind = "date" if looks_like_time(s) else "text" if is_text(s) else "number"
        values = []
        if 2 <= u <= CLASSES and kind != "date":
            vc = s.value_counts()
            values = [{"value": show(k), "count": int(v), "share": v / max(1, int(vc.sum()))} for k, v in vc.items()]
        cols.append({"name": c, "kind": kind, "unique": u, "missing": float(s.isna().mean()), "values": values, "task": task_of(s)})
    target = max((c for c in cols if c["task"]), key=lambda c: _like_a_label(c, cols), default={"name": None})["name"]
    preview = [[None if pd.isna(v) else (v.strftime("%Y-%m-%d") if isinstance(v, pd.Timestamp) else show(v)) for v in row] for row in d.head(6).itertuples(index=False)]
    return {"rows": len(d), "columns": cols, "preview": preview, "suggested": {"target": target, "time": next((c["name"] for c in cols if c["kind"] == "date"), None)}}


def task_of(s: pd.Series) -> str | None:
    """What the colours can show: two outcomes, several classes, or a number in four groups."""
    u = s.nunique()
    if u < 2 or looks_like_time(s):
        return None
    if u == 2:
        return "binary"
    if is_text(s):
        return "classes" if u <= CLASSES else None
    return "number" if u > CLASSES else "classes"


def is_counter(s: pd.Series) -> bool:
    """A column that only numbers the rows. It must be seen in the whole table, because a part of it has gaps."""
    return not is_text(s) and pd.api.types.is_numeric_dtype(s) and s.nunique() == len(s) and bool(np.allclose(np.diff(np.sort(s.to_numpy(float))), 1))


@dataclass
class Table:
    """The rows with a label, and the columns that describe them."""

    X: pd.DataFrame
    y: np.ndarray  # number of the class
    classes: list[str]
    order: np.ndarray  # position of every row in the user's file
    notes: list[str] = field(default_factory=list)


def labelled(d: pd.DataFrame, target: str, leave: list[str] = ()) -> Table:
    if target not in d:
        raise DataError("The label column is not in this file.")
    task = task_of(d[target])
    if not task:
        raise DataError(f"“{target}” cannot be a label. Choose a number, or a column with 2 to {CLASSES} different values.")
    notes, known = [], d[target].notna()
    if (~known).any():
        notes.append(f"{int((~known).sum()):,} rows without a value in “{target}” were left out.")
        d = d[known]
    if len(d) < 200:
        raise DataError(f"The table has {len(d)} usable rows. At least 200 are needed.")
    if task == "number":
        v = d[target].to_numpy(float)
        cut = np.unique(np.quantile(v, [0.25, 0.5, 0.75]))
        y = np.searchsorted(cut, v, side="right")
        say = lambda q: f"{q:,.4g}" if abs(q) < 10000 else f"{q:,.0f}"  # noqa: E731
        classes = [f"below {say(cut[0])}", *(f"{say(a)} to {say(b)}" for a, b in zip(cut[:-1], cut[1:])), f"from {say(cut[-1])}"]
        used = np.unique(y)
        y, classes = np.searchsorted(used, y), [classes[i] for i in used]
        notes.append(f"“{target}” is a number. It was cut into {len(classes)} groups of about equal size.")
    else:
        label = d[target].map(show)
        classes = sorted(label.unique(), key=lambda q: (not q.replace(".", "").isdigit(), float(q) if q.replace(".", "", 1).isdigit() else 0, q))
        y = label.map({c: i for i, c in enumerate(classes)}).to_numpy(np.int64)
    small = np.bincount(y)
    if small.min() < 10 or len(small) < 2:
        raise DataError(f"“{classes[int(small.argmin())]}” has only {small.min()} rows in “{target}”. Every class needs at least 10 rows.")
    X = d.drop(columns=[c for c in {target, *leave} if c in d])
    for c in [] if is_picture(list(X.columns)) else X.columns:  # an edge that is always black still belongs to the picture
        s = X[c]
        why = "only one value" if s.nunique() < 2 else "a row number" if is_counter(s) else "a date" if looks_like_time(s) else "almost every row has its own text" if is_text(s) and s.nunique() > max(50, 0.5 * len(s)) else None
        if why:
            X = X.drop(columns=c)
            if why != "only one value":
                notes.append(f"“{c}” is not used: {why}.")
    if X.shape[1] < 3:
        raise DataError("At least three columns besides the label are needed. With two, you can draw them directly.")
    return Table(X.reset_index(drop=True), y, classes, d.index.to_numpy(), notes)


def is_picture(columns: list[str]) -> int:
    """The side of a square picture when the columns are its pixels, otherwise 0."""
    side = round(len(columns) ** 0.5)
    return side if side >= 6 and side * side == len(columns) and all(re.search(r"pix|px|^p?_?\d+$|^\d+x\d+$", str(c), re.I) for c in columns) else 0


class Space:
    """Turns the table into points of a high-dimensional space: gaps filled, numbers scaled, texts as yes/no columns."""

    def fit(self, X: pd.DataFrame, scale: str = "auto") -> Space:
        self.numbers, self.texts, self.columns = [], [], list(X.columns)
        nums = [c for c in X if not is_text(X[c])]
        self.side = is_picture(self.columns) if len(nums) == X.shape[1] else 0
        same = scale == "same" or (scale == "auto" and self.side > 0)  # the pixels of a picture already share one scale
        if same and nums:
            one = float(np.nanstd(X[nums].to_numpy(float))) or 1.0
        for c in nums:
            v = X[c].to_numpy(float)
            self.numbers.append((c, float(np.nanmedian(v)), float(np.nanmean(v)), one if same else float(np.nanstd(v)) or 1.0))
        for c in X.columns:
            if is_text(X[c]):
                count = X[c].value_counts()
                self.texts.append((c, {v: i for i, v in enumerate(count[count >= max(5, 0.005 * len(X))].index[:30])}))
        self.texts = [t for t in self.texts if t[1]]
        self.same = same
        self.names = [n[0] for n in self.numbers] + [f"{c}: {v}" for c, lv in self.texts for v in lv]
        self.middle = None
        self.middle = self.transform(X).mean(0)
        return self

    def transform(self, X: pd.DataFrame) -> np.ndarray:
        gone = [c for c in [*(n[0] for n in self.numbers), *(t[0] for t in self.texts)] if c not in X]
        if gone:
            raise DataError(f"The column “{gone[0]}” is missing. The file needs the same columns as the map.")
        parts = []
        if self.numbers:
            v = np.column_stack([pd.to_numeric(X[c], errors="coerce").to_numpy(float) for c, *_ in self.numbers])
            mid, mean, size = (np.array([n[k] for n in self.numbers]) for k in (1, 2, 3))
            parts.append((np.where(np.isfinite(v), v, mid) - mean) / size)
        for c, lv in self.texts:
            out = np.zeros((len(X), len(lv)))
            code = X[c].map(lambda v, q=lv: -1 if v is None or v != v else q.get(show(v), -1)).to_numpy(int)
            out[np.flatnonzero(code >= 0), code[code >= 0]] = 1
            parts.append(out)
        Z = np.hstack(parts)
        return Z if self.middle is None else Z - self.middle
