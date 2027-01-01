"""Writes a Python script that draws the same three maps outside DataGalaxy."""

from __future__ import annotations


def write_script(r: dict, numbers: list[str], texts: list[str], file: str) -> str:
    scale = "FunctionTransformer(lambda v: v / np.nanstd(v))" if r["same_scale"] else "StandardScaler()"
    return f'''"""Draws one table with PCA, t-SNE and UMAP, and measures how well the classes separate.

Needs: pip install numpy pandas scikit-learn umap-learn matplotlib
Use:   python maps.py {file if file.endswith(".csv") else "data.csv"}
"""

import sys
import warnings

import matplotlib
import numpy as np
import pandas as pd
from sklearn.compose import make_column_transformer
from sklearn.decomposition import PCA
from sklearn.impute import SimpleImputer
from sklearn.manifold import TSNE, trustworthiness
from sklearn.metrics import balanced_accuracy_score, silhouette_score
from sklearn.model_selection import LeaveOneOut, cross_val_predict
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import FunctionTransformer, OneHotEncoder, StandardScaler
from umap import UMAP

matplotlib.use("Agg")
import matplotlib.pyplot as plt

warnings.filterwarnings("ignore")
LABEL, ROWS = {r["target"]!r}, {r["rows"]}
NUMBERS = {numbers!r}
TEXTS = {texts!r}

d = pd.read_csv(sys.argv[1])
d = d[d[LABEL].notna()]
d = d.sample(min(ROWS, len(d)), random_state=0)
y = {"pd.qcut(d[LABEL], 4, duplicates='drop').astype(str)" if "cut into" in " ".join(r["notes"]) else "d[LABEL].astype(str)"}.to_numpy()
space = make_column_transformer(
    (make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), {scale}), NUMBERS),
    (make_pipeline(SimpleImputer(strategy="constant", fill_value="(missing)"), OneHotEncoder(handle_unknown="ignore", sparse_output=False)), TEXTS),
)
x = space.fit_transform(d[NUMBERS + TEXTS].astype({{**dict.fromkeys(NUMBERS, float), **dict.fromkeys(TEXTS, object)}}))
points = PCA(min(50, *x.shape), random_state=0).fit_transform(x)
maps = {{
    "PCA": points[:, :2],
    "t-SNE": TSNE(perplexity=min(30, len(x) / 4), init="pca", random_state=0).fit_transform(points),
    "UMAP": UMAP(n_neighbors=15, min_dist=0.1, random_state=0).fit_transform(points),
}}
fig, axes = plt.subplots(1, 3, figsize=(18, 6))
for ax, (name, xy) in zip(axes, maps.items()):
    said = cross_val_predict(KNeighborsClassifier(15), xy, y, cv=LeaveOneOut() if len(y) < 800 else 20)
    print(f"{{name:6s}} classes {{balanced_accuracy_score(y, said):.3f}}   silhouette {{silhouette_score(xy, y):+.3f}}   trustworthiness {{trustworthiness(points, xy, n_neighbors=15):.3f}}")
    for c in np.unique(y):
        ax.scatter(*xy[y == c].T, s=5, label=c)
    ax.set(title=name, xticks=[], yticks=[])
axes[-1].legend(markerscale=3, loc="center left", bbox_to_anchor=(1, 0.5))
fig.savefig("maps.png", dpi=130, bbox_inches="tight")
print("The picture is in maps.png")
'''
