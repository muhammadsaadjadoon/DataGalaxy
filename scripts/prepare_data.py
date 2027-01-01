"""Builds the four samples in backend/samples. Needs the internet once.

cd backend && python ../scripts/prepare_data.py
"""

import gzip
import io
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.datasets import load_digits

OUT = Path(__file__).resolve().parents[1] / "backend" / "samples"
FASHION = "https://raw.githubusercontent.com/zalandoresearch/fashion-mnist/master/data/fashion/"
CLOTHES = ["T-shirt", "Trousers", "Pullover", "Dress", "Coat", "Sandal", "Shirt", "Sneaker", "Bag", "Boot"]


def get(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()


def clothes() -> pd.DataFrame:
    """6,000 pictures of the official test part, 600 of every kind."""
    x = np.frombuffer(gzip.decompress(get(FASHION + "t10k-images-idx3-ubyte.gz")), np.uint8, offset=16).reshape(-1, 784)
    y = np.frombuffer(gzip.decompress(get(FASHION + "t10k-labels-idx1-ubyte.gz")), np.uint8, offset=8)
    g = np.random.default_rng(0)
    keep = np.sort(np.concatenate([g.choice(np.flatnonzero(y == k), 600, replace=False) for k in range(10)]))
    d = pd.DataFrame(x[keep], columns=[f"pixel_{i:03d}" for i in range(784)])
    d.insert(0, "kind", [CLOTHES[k] for k in y[keep]])
    return d


def digits() -> pd.DataFrame:
    x, y = load_digits(return_X_y=True)
    d = pd.DataFrame(x.astype(np.uint8), columns=[f"pixel_{i:02d}" for i in range(64)])
    d.insert(0, "digit", y.astype(str))
    return d


def beans() -> pd.DataFrame:
    z = zipfile.ZipFile(io.BytesIO(get("https://archive.ics.uci.edu/static/public/602/dry+bean+dataset.zip")))
    d = pd.read_excel(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(".xlsx")))))
    names = {"AspectRation": "aspect_ratio", "roundness": "roundness", "Class": "bean"}
    d.columns = [names.get(c, "".join("_" + q.lower() if q.isupper() and i else q.lower() for i, q in enumerate(c))) for c in d.columns]
    d["bean"] = d["bean"].str.title()
    return d.sample(frac=1, random_state=0).reset_index(drop=True)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for name, make in (("clothes", clothes), ("digits", digits), ("beans", beans)):
        d = make()
        d.to_parquet(OUT / f"{name}.parquet", index=False, compression="zstd")
        print(name, d.shape, d.iloc[:, [0, -1]].nunique().to_dict())
    # deposits.parquet is a random sample of 16,000 rows from UCI Bank Marketing, without the length of the call
