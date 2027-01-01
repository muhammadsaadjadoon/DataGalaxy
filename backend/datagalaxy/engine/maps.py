"""The three ways to draw many dimensions on two: PCA, t-SNE and UMAP."""

from __future__ import annotations

import threading
import time
import warnings
from dataclasses import dataclass
from inspect import signature

import numpy as np

METHODS = {"pca": "PCA", "tsne": "t-SNE", "umap": "UMAP"}
USUAL = {"tsne": 30, "umap": 15}
SETTINGS = {"tsne": [5, 30, 100], "umap": [5, 15, 50]}  # perplexity, neighbours
ONE_AT_A_TIME = threading.Lock()  # the compiled parts of UMAP must not run twice at once


@dataclass
class Axes:
    """Principal components: the directions in which the points differ most."""

    parts: np.ndarray  # one direction per row
    share: np.ndarray  # share of all differences along each direction
    sizes: np.ndarray  # variances

    def transform(self, Z: np.ndarray) -> np.ndarray:
        return Z @ self.parts.T


def pca(Z: np.ndarray, most: int = 50) -> Axes:
    """From the singular values of the centred table. Each direction points to where its largest weight is positive."""
    _, s, v = np.linalg.svd(Z, full_matrices=False)
    k = min(most, int((s > s[0] * 1e-9).sum()))
    sign = np.sign(v[np.arange(k), np.abs(v[:k]).argmax(1)])
    return Axes(v[:k] * sign[:, None], (s**2 / (s**2).sum())[:k], s[:k] ** 2 / len(Z))


def tsne(P: np.ndarray, perplexity: float, seed: int = 0) -> tuple[np.ndarray, None]:
    from sklearn.manifold import TSNE

    return TSNE(perplexity=min(perplexity, (len(P) - 1) / 3.1), init="pca", random_state=seed, n_jobs=1).fit_transform(P.astype(np.float32)).astype(float), None


def umap(P: np.ndarray, neighbours: int, seed: int = 0) -> tuple[np.ndarray, object]:
    with ONE_AT_A_TIME, warnings.catch_warnings():
        warnings.simplefilter("ignore")
        from umap import UMAP

        extra = {"compatibility_layout": True} if "compatibility_layout" in signature(UMAP).parameters else {}  # the layout of version 0.5
        m = UMAP(n_neighbors=min(neighbours, len(P) - 1), min_dist=0.1, random_state=seed, n_jobs=1, **extra).fit(P.astype(np.float32))
        return m.embedding_.astype(float), m


def place(m: object, P: np.ndarray) -> np.ndarray:
    """New rows on an existing UMAP map."""
    with ONE_AT_A_TIME, warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return m.transform(P.astype(np.float32)).astype(float)


def draw(method: str, P: np.ndarray, setting: float | None = None, seed: int = 0) -> tuple[np.ndarray, object, float]:
    """Coordinates, the model if it can place new rows, and the seconds."""
    start = time.perf_counter()
    if method == "pca":
        a = pca(P - P.mean(0), 2)
        xy, model = a.transform(P - P.mean(0)), None
    else:
        xy, model = (tsne if method == "tsne" else umap)(P, setting or USUAL[method], seed)
    return xy, model, time.perf_counter() - start


def noise_like(sizes: np.ndarray, n: int, seed: int = 5) -> np.ndarray:
    """Points without any groups: one round cloud with the same spread along every direction as the real data."""
    return np.random.default_rng(seed).normal(size=(n, len(sizes))) * np.sqrt(sizes)
