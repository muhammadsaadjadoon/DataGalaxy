"""The study: draw the same rows with PCA, t-SNE and UMAP, and measure what each map shows, hides and invents."""

from __future__ import annotations

import os
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_mutual_info_score
from threadpoolctl import threadpool_limits

from . import maps as mp
from . import measure as me
from .choose import CRITERIA, GOALS, judge, rank
from .data import Space, labelled

SIZES = {"quick": 1500, "normal": 3000, "thorough": 6000}
RANKED = 2000  # rows for the measures that compare all pairs
DIMS = [1, 2, 3, 5, 10, 20, 50]


@dataclass
class Kept:
    """Everything that is needed to place new rows on the maps."""

    space: Space
    axes: mp.Axes
    P: np.ndarray
    y: np.ndarray
    classes: list[str]
    xy: dict[str, np.ndarray]
    umap: object
    far: float  # only 1% of the rows are further than this from their fifth neighbour

    def place(self, d: pd.DataFrame) -> dict:
        """Places on all maps, the likely class, and whether the row is unlike everything on the map."""
        from sklearn.neighbors import NearestNeighbors

        P = self.axes.transform(self.space.transform(d))
        k = min(me.K, len(self.P) - 1)
        dist, i = NearestNeighbors(n_neighbors=k).fit(self.P).kneighbors(P)
        v = me.votes(i, self.y, len(self.classes))
        w = 1 / np.maximum(dist[:, :5], 1e-9)
        beside = (self.xy["tsne"][i[:, :5]] * w[:, :, None]).sum(1) / w.sum(1)[:, None]
        return {"xy": {"pca": P[:, :2], "tsne": beside, "umap": mp.place(self.umap, P)}, "guess": me.guess_by(v, self.y), "share": v, "far": dist[:, 4] > self.far, "near": i[:, :5]}


def _r(v: np.ndarray, d: int = 3) -> list:
    return np.round(np.asarray(v, float), d).tolist()


def run(d: pd.DataFrame, s: dict, tell: Callable[[int, str], None] = lambda p, t: None, seen: Callable[[dict], None] = lambda c: None, stop: Callable[[], bool] = lambda: False) -> tuple[dict, Kept, np.ndarray]:
    tell(1, "Reading the rows")
    tb = labelled(d, s["target"], s.get("leave", []))
    n_all, c = len(tb.y), len(tb.classes)
    most = min(SIZES[s.get("size", "normal")], int(0.9 * n_all))  # at least 10% stay out, to test how new rows are placed
    rows = np.random.default_rng(0).permutation(n_all)[:most]
    few = [k for k in range(c) if (tb.y[rows] == k).sum() < 8]
    if few:  # a rare class must not get lost in the sample
        rows = np.unique(np.concatenate([rows, *(np.flatnonzero(tb.y == k)[:30] for k in few)]))
        rows = np.random.default_rng(1).permutation(rows)
    X, y, n, notes = tb.X.iloc[rows].reset_index(drop=True), tb.y[rows], len(rows), list(tb.notes)
    if n < n_all:
        notes.append(f"The maps show {n:,} of the {n_all:,} rows, chosen at random.")
    space = Space().fit(X, s.get("scale", "auto"))
    Z = space.transform(X)
    axes = mp.pca(Z)
    P = axes.transform(Z)
    if Z.shape[1] > P.shape[1]:
        notes.append(f"t-SNE and UMAP start from the first {P.shape[1]} principal components, which hold {axes.share.sum():.0%} of all differences.")
    noise, part = mp.noise_like(axes.sizes, n), np.random.default_rng(2).permutation(n)[: int(0.9 * n)]

    jobs: dict[str, tuple] = {}
    for m in ("umap", "tsne"):
        jobs[m] = (m, P, None, 0)
    for m in ("tsne", "umap"):
        for v in mp.SETTINGS[m]:
            if v != mp.USUAL[m] and not (m == "tsne" and v >= n / 3.5):
                jobs[f"{m}-{v}"] = (m, P, v, 0)
    for m in ("tsne", "umap", "pca"):
        jobs[f"{m}-again"] = (m, P[part], None, 1)
        jobs[f"{m}-noise"] = (m, noise, None, 0)
        if m != "pca":
            jobs[f"{m}-noise-5"] = (m, noise, 5, 0)
    done: dict[str, tuple] = {"pca": (P[:, :2], None, 0.0)}
    done["pca"] = (P[:, :2], None, mp.draw("pca", Z)[2])
    thin = np.arange(min(n, 700))
    show = lambda key, xy, lab: seen({"id": key, "xy": _r(xy[: len(thin)], 2), "y": lab[: len(thin)].tolist() if lab is not None else None, "seconds": done[key][2]})  # noqa: E731
    show("pca", P[:, :2], y)

    def one(key: str) -> tuple:
        if stop():
            raise InterruptedError
        with threadpool_limits(1):
            return mp.draw(*jobs[key])

    tell(4, "Drawing the maps. The first time, UMAP needs a minute to get ready")
    with ThreadPoolExecutor(max(1, min(4, os.cpu_count() or 1))) as pool:
        todo = {pool.submit(one, k): k for k in jobs}
        try:
            for i, f in enumerate(as_completed(todo), 1):
                k = todo[f]
                done[k] = f.result()
                show(k, done[k][0], None if "noise" in k else y[part] if k.endswith("again") else y)
                tell(4 + round(72 * i / len(jobs)), "Drawing the maps")
        except BaseException:
            for f in todo:
                f.cancel()
            raise
    if stop():
        raise InterruptedError

    tell(78, "Measuring how well the classes separate")
    xy = {k: v[0] for k, v in done.items()}
    sub = np.arange(min(n, RANKED))
    A, off = me.order(P[sub]), np.triu_indices(c, 1)
    mid = me.centres(P, y, c)[off]

    def look(Q: np.ndarray, full: bool) -> tuple[dict, np.ndarray]:
        v = me.votes(me.near(Q), y, c)
        ok = me.guess_by(v, y) == y
        out = {"classes": me.boot(y, ok), "line": me.straight(Q, y), "silhouette": me.silhouette(Q, y)}
        if full:
            out |= {"each": [float(ok[y == k].mean()) for k in range(c)], "mix": _r(np.stack([v[y == k].mean(0) for k in range(c)]), 4)}
        return out, ok

    space_scores, right = look(P, True)
    result_maps, oks = {}, {"data": right}
    names = [k for k in xy if "noise" not in k and "again" not in k]
    for i, k in enumerate(names):
        main = k in mp.METHODS
        q, oks[k] = look(xy[k], main)
        faith = me.faithful(A, me.order(xy[k][sub]))
        m = k.split("-")[0]
        q |= {"id": k, "method": m, "setting": int(k.split("-")[1]) if "-" in k else mp.USUAL.get(m), "xy": _r(xy[k]), "faithful": faith if main else [f for f in faith if f["k"] == me.K], "distances": me.distances(P[sub][:1200], xy[k][sub][:1200]) if main else {"link": me.distances(P[sub][:1200], xy[k][sub][:1200])["link"]},
              "centres": me.rank_link(mid, me.centres(xy[k], y, c)[off]) if c >= 4 else None, "seconds": done[k][2]}  # fmt: skip
        result_maps[k] = q
        tell(78 + round(12 * (i + 1) / len(names)), "Measuring how well the classes separate")

    tell(91, "Looking for groups that are not there")
    for m in mp.METHODS:
        q, again = result_maps[m], xy[f"{m}-again"]
        both = np.arange(min(len(part), 1200))
        old = xy[m][part]
        a, b = me.near(old), me.near(again)
        k = np.array([len(np.intersect1d(u, w)) for u, w in zip(a, b)]).mean() / me.K
        q["again"] = {"distances": me.distances(old[both], again[both])["link"], "neighbours": float(k), "xy": _r(again[:1500]), "y": y[part][:1500].tolist()}
        q["noise"] = {**me.clumps(xy[f"{m}-noise"]), "xy": _r(xy[f"{m}-noise"][:1500]), **({"small": {**me.clumps(xy[f"{m}-noise-5"]), "xy": _r(xy[f"{m}-noise-5"][:1500])}} if m != "pca" else {})}
        clump = me.clumps(xy[m])
        found = KMeans(clump["groups"], n_init=5, random_state=0).fit_predict(xy[m])
        q["islands"] = {**clump, "match": float(adjusted_mutual_info_score(y, found))}
    versus = {f"{a}-{b}": me.boot(y, oks[a], oks[b]) for a, b in (("tsne", "pca"), ("umap", "pca"), ("tsne", "umap"), ("data", "tsne"), ("data", "umap"), ("data", "pca"))}

    tell(95, "Reading the principal components")
    by_dims = []
    for k in [k for k in DIMS if k < P.shape[1]] + [P.shape[1]]:
        ok = me.guess_by(me.votes(me.near(P[:, :k]), y, c), y) == y
        by_dims.append({"dims": k, "classes": me.fair(ok, y), "share": float(axes.share[:k].sum())})
    parts = []
    for k in range(min(6, len(axes.parts))):
        w = axes.parts[k]
        top = np.argsort(-np.abs(w))[:8]
        parts.append({"share": float(axes.share[k]), "top": [{"name": space.names[i], "weight": float(w[i])} for i in top], **({"picture": _r(w, 4)} if space.side else {})})
    fifth = _fifth(P)
    marks = judge(result_maps, space_scores, 1 / c)
    result = {
        "target": s["target"], "classes": tb.classes, "counts": np.bincount(y, minlength=c).tolist(), "rows": n, "all": n_all, "columns": len(space.columns), "dims": Z.shape[1], "side": space.side, "same_scale": space.same, "guess": 1 / c, "k": me.K,
        "y": y.tolist(), "where": (tb.order[rows] + 1).tolist(), "data": space_scores, "maps": result_maps, "versus": versus, "pca": {"share": _r(axes.share, 5), "parts": parts, "by_dims": by_dims, "scores": _r(P[:, :5])}, "criteria": marks, "goals": {g: {**q, "ranking": [{"id": m, "value": v} for m, v in rank(marks, q["weights"])]} for g, q in GOALS.items()}, "rules": CRITERIA, "notes": notes,
    }  # fmt: skip
    keep = Kept(space, axes, P.astype(np.float32), y, tb.classes, {m: xy[m] for m in mp.METHODS}, done["umap"][1], float(np.quantile(fifth, 0.99)))
    return result, keep, tb.order[rows]


def _fifth(P: np.ndarray) -> np.ndarray:
    from sklearn.neighbors import NearestNeighbors

    return NearestNeighbors(n_neighbors=6).fit(P).kneighbors(P)[0][:, 5]
