"""Turns the measurements into a choice that can be checked: seven criteria from 0 to 1, and what each goal needs."""

from __future__ import annotations

ROUND = 0.33  # the silhouette that k-means finds in one round cloud: no groups at all

CRITERIA = {
    "classes": {"name": "Classes apart", "how": "Right guesses from the 15 nearest points on the map, as a share of the best possible here. Guessing blindly is 0."},
    "neighbours": {"name": "True neighbours", "how": "Share of the 15 nearest points in the data that are still among the 15 nearest on the map."},
    "distances": {"name": "True distances", "how": "Rank correlation between all distances in the data and on the map."},
    "repeat": {"name": "Repeatable", "how": "The map was drawn again with other random numbers and without 10% of the rows. The average of kept distances and kept neighbours."},
    "honest": {"name": "Invents no groups", "how": "A cloud without any groups was drawn. The less it looks like groups, the better."},
    "new": {"name": "Takes new rows", "how": "A property of the method: PCA places new rows exactly, UMAP with an estimate, t-SNE not at all (the app puts them beside their neighbours)."},
    "readable": {"name": "Axes have a meaning", "how": "A property of the method: the axes of PCA are sums of columns. The axes of t-SNE and UMAP mean nothing."},
}
GOALS = {
    "classes": {"name": "See if my classes differ", "weights": {"classes": 5, "neighbours": 3, "repeat": 1, "honest": 1}},
    "groups": {"name": "Find unknown groups", "weights": {"neighbours": 4, "honest": 3, "repeat": 3}},
    "distances": {"name": "See how far groups are apart", "weights": {"distances": 7, "repeat": 3}},
    "new": {"name": "Place new rows later", "weights": {"new": 5, "classes": 3, "neighbours": 2}},
    "explain": {"name": "Explain the picture with columns", "weights": {"readable": 6, "distances": 2, "repeat": 2}},
}


def judge(maps: dict, data: dict, guess: float) -> dict[str, dict[str, float]]:
    """All criteria for PCA, t-SNE and UMAP."""
    top = max(data["classes"]["value"], *(maps[m]["classes"]["value"] for m in ("pca", "tsne", "umap")))
    out = {}
    for m in ("pca", "tsne", "umap"):
        q = maps[m]
        kept = next(f["kept"] for f in reversed(q["faithful"]) if f["k"] <= 15)
        out[m] = {
            "classes": _cut((q["classes"]["value"] - guess) / max(1e-9, top - guess)),
            "neighbours": _cut(kept),
            "distances": _cut(q["distances"]["link"]),
            "repeat": _cut((q["again"]["distances"] + q["again"]["neighbours"]) / 2),
            "honest": _cut(1 - (q["noise"]["strength"] - ROUND) / (1 - ROUND)),
            "new": {"pca": 1.0, "tsne": 0.2, "umap": 0.8}[m],
            "readable": 1.0 if m == "pca" else 0.0,
        }
    return out


def _cut(v: float) -> float:
    return float(min(1.0, max(0.0, v)))


def rank(criteria: dict, weights: dict[str, float]) -> list[tuple[str, float]]:
    """The methods with their weighted average, the best first."""
    total = sum(weights.values()) or 1
    return sorted(((m, sum(w * v[k] for k, w in weights.items()) / total) for m, v in criteria.items()), key=lambda q: -q[1])
