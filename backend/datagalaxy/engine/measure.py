"""How well a map shows the classes, and how far it can be trusted."""

from __future__ import annotations

import numpy as np
from scipy.spatial.distance import cdist, pdist
from scipy.stats import rankdata
from sklearn.metrics import silhouette_score
from sklearn.neighbors import NearestNeighbors

K = 15
KS = [5, 10, 15, 30, 50, 100]


def near(P: np.ndarray, k: int = K) -> np.ndarray:
    """The k nearest other points of every point."""
    i = NearestNeighbors(n_neighbors=k + 1).fit(P).kneighbors(P, return_distance=False)
    own = i == np.arange(len(P))[:, None]
    own[~own.any(1), -1] = True  # with many equal points, a point can miss itself
    return i[~own].reshape(len(P), k)


def votes(i: np.ndarray, y: np.ndarray, c: int) -> np.ndarray:
    """Share of every class among the neighbours of every point."""
    return np.stack([(y[i] == k).mean(1) for k in range(c)], 1)


def guess_by(v: np.ndarray, y: np.ndarray) -> np.ndarray:
    """The class that is most over-represented among the neighbours. So a rare class has the same chance as a frequent one."""
    return (v / np.bincount(y, minlength=v.shape[1]) * len(y)).argmax(1)


def fair(right: np.ndarray, y: np.ndarray) -> float:
    """Share of right answers, where every class counts the same."""
    return float(np.mean([right[y == k].mean() for k in np.unique(y)]))


def boot(y: np.ndarray, a: np.ndarray, b: np.ndarray | None = None, rounds: int = 400) -> dict:
    """A fair share of right answers, or the difference of two, with a 95% range from redrawn rows."""
    g, rows = np.random.default_rng(0), [np.flatnonzero(y == k) for k in np.unique(y)]
    v = a.astype(float) - (0 if b is None else b.astype(float))
    draws = [np.mean([v[g.choice(r, len(r))].mean() for r in rows]) for _ in range(rounds)]
    return {"value": fair(v, y), "low": float(np.quantile(draws, 0.025)), "high": float(np.quantile(draws, 0.975))}


def straight(P: np.ndarray, y: np.ndarray) -> float:
    """How well straight borders divide the classes, tested on rows that did not draw the borders."""
    from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
    from sklearn.model_selection import StratifiedKFold, cross_val_predict

    c = len(np.unique(y))
    said = cross_val_predict(LinearDiscriminantAnalysis(priors=np.full(c, 1 / c)), P, y, cv=StratifiedKFold(5, shuffle=True, random_state=0))
    return fair(said == y, y)


def silhouette(P: np.ndarray, y: np.ndarray) -> float:
    return float(silhouette_score(P, y))


def order(P: np.ndarray) -> np.ndarray:
    """Rank of every point in the view of every other point. 0 is the point itself."""
    d = cdist(P, P)
    np.fill_diagonal(d, -1)
    r = np.empty(d.shape, np.int32)
    np.put_along_axis(r, d.argsort(1, kind="stable"), np.arange(len(P), dtype=np.int32)[None], 1)
    return r


def faithful(A: np.ndarray, B: np.ndarray, ks: list[int] = KS) -> list[dict]:
    """Ranks in the full space (A) against ranks on the map (B).

    trust: points that are near on the map are near in the data (Venna and Kaski 2001). 1 is perfect.
    complete: points that are near in the data are near on the map. kept: share of the true neighbours that stay neighbours.
    """
    n, out = len(A), []
    for k in [k for k in ks if 2 * n > 3 * k + 1 and k < n // 2]:
        a, b = (A > 0) & (A <= k), (B > 0) & (B <= k)
        size = 2 / (n * k * (2 * n - 3 * k - 1))
        out.append({"k": k, "trust": float(1 - size * (A[b & ~a] - k).sum()), "complete": float(1 - size * (B[a & ~b] - k).sum()), "kept": float((a & b).sum() / (n * k)), "chance": k / (n - 1)})
    return out


def rank_link(a: np.ndarray, b: np.ndarray) -> float:
    """Spearman's rank correlation."""
    return float(np.corrcoef(rankdata(a), rankdata(b))[0, 1])


def distances(P: np.ndarray, Q: np.ndarray, cells: int = 24) -> dict:
    """Do large distances stay large? The picture counts pairs: distance in the data against distance on the map."""
    a, b = pdist(P), pdist(Q)
    top_a, top_b = np.quantile(a, 0.995), np.quantile(b, 0.995)
    h, _, _ = np.histogram2d(np.minimum(a, top_a) / top_a, np.minimum(b, top_b) / top_b, bins=cells, range=[[0, 1], [0, 1]])
    return {"link": rank_link(a, b), "cells": (h / h.max()).round(4).tolist()}


def centres(P: np.ndarray, y: np.ndarray, c: int) -> np.ndarray:
    return cdist(*[np.stack([P[y == k].mean(0) for k in range(c)])] * 2)


def clumps(P: np.ndarray, seed: int = 0) -> dict:
    """How strongly a cloud looks like separate groups: the best silhouette of 2 to 12 groups found by k-means."""
    from sklearn.cluster import KMeans

    P = P[:1500]
    found = [(float(silhouette_score(P, KMeans(k, n_init=3, random_state=seed).fit_predict(P))), k) for k in (2, 3, 4, 5, 6, 8, 10, 12)]
    s, k = max(found)
    return {"strength": s, "groups": k}
