"""Measures are checked against known answers and scikit-learn, and the study against data with known groups."""

import subprocess
import sys

import numpy as np
import pandas as pd
import pytest
from sklearn.decomposition import PCA
from sklearn.manifold import trustworthiness
from sklearn.metrics import balanced_accuracy_score

from datagalaxy.config import SAMPLES
from datagalaxy.engine import maps as mp
from datagalaxy.engine import measure as me
from datagalaxy.engine.choose import CRITERIA, GOALS, rank
from datagalaxy.engine.codegen import write_script
from datagalaxy.engine.data import DataError, Space, describe, is_picture, labelled, read_table, tidy
from datagalaxy.engine.study import run


def table(n=600, seed=0):
    """Three groups in eight dimensions, far apart. Column h is only noise, and the colour depends on the group."""
    g = np.random.default_rng(seed)
    y = np.arange(n) % 3
    x = g.normal(size=(n, 8))
    x[:, :3] += 7 * np.eye(3)[y]
    d = pd.DataFrame(x, columns=list("abcdefgh")) * [1, 100, 0.01, 1, 1, 1, 1, 1]
    d["colour"] = np.where(g.random(n) < 0.8, np.array(["red", "blue", "green"])[y], "grey")
    d["group"] = np.array(["one", "two", "three"])[y]
    d["size"] = x[:, 0] * 3 + 10
    return tidy(d.sample(frac=1, random_state=1).reset_index(drop=True))


@pytest.fixture(scope="module")
def done():
    d = table()
    return d, *run(d, {"target": "group", "leave": ["size"], "size": "quick"})


def test_the_components_are_those_of_scikit_learn():
    Z = np.random.default_rng(0).normal(size=(300, 7)) @ np.diag([5, 4, 3, 2, 1, 1, 0])
    Z -= Z.mean(0)
    a, b = mp.pca(Z), PCA().fit(Z)
    assert a.share == pytest.approx(b.explained_variance_ratio_[:6], abs=1e-9) and len(a.parts) == 6
    assert np.abs(a.transform(Z)) == pytest.approx(np.abs(b.transform(Z))[:, :6], abs=1e-8)
    assert a.transform(Z) @ a.parts == pytest.approx(Z, abs=1e-8) and (a.parts[np.arange(6), np.abs(a.parts).argmax(1)] > 0).all()


def test_trust_is_the_measure_of_scikit_learn():
    g = np.random.default_rng(1)
    P = g.normal(size=(250, 6))
    Q = P[:, :2] + 0.2 * g.normal(size=(250, 2))
    for f in me.faithful(me.order(P), me.order(Q)):
        assert f["trust"] == pytest.approx(trustworthiness(P, Q, n_neighbors=f["k"]), abs=1e-9)
        assert f["complete"] == pytest.approx(trustworthiness(Q, P, n_neighbors=f["k"]), abs=1e-9) and f["kept"] > f["chance"]
    same = me.faithful(me.order(P), me.order(P))[0]
    assert same["trust"] == same["kept"] == same["complete"] == 1


def test_neighbours_do_not_include_the_point_itself():
    P = np.repeat(np.random.default_rng(0).normal(size=(20, 3)), 10, axis=0)  # many equal points
    i = me.near(P, 5)
    assert i.shape == (200, 5) and (i != np.arange(200)[:, None]).all()


def test_rare_classes_count_the_same():
    y = np.r_[np.zeros(90, int), np.ones(10, int)]
    assert me.fair(y == 0, y) == 0.5 and me.fair(y == y, y) == 1
    said = np.random.default_rng(0).integers(0, 2, 100)
    assert me.fair(said == y, y) == pytest.approx(balanced_accuracy_score(y, said))
    v = np.array([[0.85, 0.15], [0.95, 0.05]])
    assert me.guess_by(v, y).tolist() == [1, 0]  # 15% is more than the usual 10%
    b = me.boot(y, said == y)
    assert b["low"] < b["value"] < b["high"] and me.boot(y, said == y, said == y)["high"] == 0


def test_distances_and_clumps():
    g = np.random.default_rng(0)
    P = g.normal(size=(300, 2))
    assert me.distances(P, 3 * P + 1)["link"] == pytest.approx(1) and abs(me.distances(P, g.normal(size=(300, 2)))["link"]) < 0.1
    three = P * 0.1 + 5 * np.eye(3)[np.arange(300) % 3][:, :2]
    assert me.clumps(three)["groups"] == 3 and me.clumps(three)["strength"] > 0.9 and me.clumps(P)["strength"] < 0.45
    n = mp.noise_like(np.array([9.0, 1.0]), 5000)
    assert n.std(0) == pytest.approx([3, 1], rel=0.05)


def test_labels():
    d = table()
    t = labelled(d, "size", ["group"])
    assert len(t.classes) == 4 and np.bincount(t.y).min() > 140 and t.classes[0].startswith("below") and "cut into 4" in t.notes[0]
    assert labelled(d.assign(nr=range(len(d))), "group").X.columns.tolist() == [*"abcdefgh", "colour", "size"]
    assert labelled(d.assign(digit=[str(i % 11) for i in range(len(d))]), "digit").classes == [str(i) for i in range(11)]
    for change, text in (({"target": "colour", "leave": list("abcdefgh")}, "three columns"), ({"target": "nothing"}, "not in this file")):
        with pytest.raises(DataError, match=text):
            labelled(d, **change)
    with pytest.raises(DataError, match="At least 200"):
        labelled(d.head(100), "group")
    with pytest.raises(DataError, match="empty"):
        read_table("a.csv", b"")
    assert describe(d)["suggested"]["target"] == "group"
    for name, label in (("clothes", "kind"), ("digits", "digit"), ("beans", "bean"), ("deposits", "subscribed")):
        assert describe(tidy(pd.read_parquet(SAMPLES / f"{name}.parquet")))["suggested"]["target"] == label


def test_the_space():
    d = table()
    X = d.drop(columns=["group", "size"])
    s = Space().fit(X)
    Z = s.transform(X)
    assert Z.shape == (600, 12) and np.abs(Z.mean(0)).max() < 1e-9 and Z[:, :8].std(0) == pytest.approx(np.ones(8))
    odd = s.transform(pd.DataFrame({**{c: [None, "text"] for c in "abcdefgh"}, "colour": ["never seen", None]}))
    assert np.isfinite(odd).all()
    same = Space().fit(X, "same").transform(X)
    assert same[:, 1].std() > 50 * same[:, 0].std()
    with pytest.raises(DataError, match="“b” is missing"):
        s.transform(X.drop(columns="b"))
    assert is_picture([f"pixel_{i}" for i in range(64)]) == 8 and is_picture([f"pixel_{i}" for i in range(63)]) == 0 and is_picture([f"c{i}" for i in range(64)]) == 0


def test_a_study_finds_the_groups(done):
    _, r, k, at = done
    assert r["rows"] == 540 == len(at) == len(r["y"]) and r["classes"] == ["one", "three", "two"]
    assert {"pca", "tsne", "umap", "tsne-5", "tsne-100", "umap-5", "umap-50"} == set(r["maps"])
    for m in mp.METHODS:
        q = r["maps"][m]
        assert q["classes"]["value"] > 0.97 and q["line"] > 0.95 and len(q["xy"]) == 540 and q["islands"]["match"] > 0.9
        assert q["noise"]["strength"] < 0.55 < q["islands"]["strength"] and q["again"]["distances"] > 0.5
        assert np.asarray(q["mix"]).sum(1) == pytest.approx(np.ones(3), abs=1e-3)
    assert r["maps"]["pca"]["distances"]["link"] > r["maps"]["umap"]["distances"]["link"]
    assert [q["dims"] for q in r["pca"]["by_dims"]] == [1, 2, 3, 5, 10, 11] and r["pca"]["by_dims"][-1]["share"] == pytest.approx(1)
    assert all(0 <= v <= 1 for q in r["criteria"].values() for v in q.values()) and set(r["criteria"]["pca"]) == set(CRITERIA)


def test_the_choice_can_be_recomputed(done):
    r = done[1]
    for g, q in GOALS.items():
        byhand = {m: sum(w * r["criteria"][m][c] for c, w in q["weights"].items()) / 10 for m in mp.METHODS}
        top = r["goals"][g]["ranking"]
        assert [x["value"] for x in top] == sorted(byhand.values(), reverse=True) and byhand[top[0]["id"]] == top[0]["value"] and sum(q["weights"].values()) == 10
    assert rank(r["criteria"], {"readable": 1})[0][0] == "pca" and r["goals"]["explain"]["ranking"][0]["id"] == "pca"


def test_new_rows_land_in_their_group(done):
    d, _, k, _ = done
    new = table(60, seed=9)
    q = k.place(new)
    y = new["group"].map(k.classes.index).to_numpy()
    assert (q["guess"] == y).mean() > 0.95 and q["far"].mean() < 0.15
    for m in mp.METHODS:
        mid = np.stack([k.xy[m][k.y == c].mean(0) for c in range(3)])
        assert (((q["xy"][m][:, None] - mid) ** 2).sum(2).argmin(1) == y).mean() > 0.9
    strange = new.head(3).assign(a=90.0)
    assert k.place(strange)["far"].all()


def test_same_data_same_maps(done):
    d, r, *_ = done
    again = run(d, {"target": "group", "leave": ["size"], "size": "quick"})[0]
    assert again["where"] == r["where"] and np.asarray(again["maps"]["tsne"]["xy"]) == pytest.approx(np.asarray(r["maps"]["tsne"]["xy"]), abs=0.5)


def test_the_script_runs_alone(done, tmp_path):
    pytest.importorskip("matplotlib")
    d, r, k, _ = done
    d.drop(columns="size").to_csv(tmp_path / "my data.csv", index=False)
    (tmp_path / "maps.py").write_text(write_script(r, [n[0] for n in k.space.numbers], [t[0] for t in k.space.texts], "my data.csv"), encoding="utf-8")
    out = subprocess.run([sys.executable, "maps.py", "my data.csv"], cwd=tmp_path, capture_output=True, text=True, encoding="utf-8")
    assert out.returncode == 0, out.stderr
    assert out.stdout.count("classes 1.000") + out.stdout.count("classes 0.99") == 3 and (tmp_path / "maps.png").stat().st_size > 10_000
