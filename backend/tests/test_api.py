import io
import time

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from datagalaxy.api import _safe_cell, app
from tests.test_engine import table

H = {"X-DataGalaxy": "1"}
PASSWORD = "a-long-test-password"
SETUP = {"target": "group", "leave": ["size"], "size": "quick"}


@pytest.fixture()
def client():
    with TestClient(app, headers=H) as c:
        yield c


def send(c, url, d, name="my table.csv"):
    return c.post(url, files={"file": (name, io.BytesIO(d.to_csv(index=False).encode()))})


def start(c, **change):
    d = send(c, "/api/datasets", table()).json()
    return c.post("/api/studies", json={"dataset_id": d["id"], "name": " My study ", **SETUP, **change})


def finish(c, study_id):
    for _ in range(3000):
        r = c.get(f"/api/studies/{study_id}").json()
        if r["status"] != "running":
            return r
        time.sleep(0.1)
    raise AssertionError("not finished")


@pytest.fixture(scope="module")
def ready():
    with TestClient(app, headers=H) as c:
        c.post("/api/auth/guest")
        r = start(c)
        assert r.status_code == 201, r.text
        i, seen = r.json()["id"], []
        while True:
            v = c.get(f"/api/studies/{i}/live", params={"after": len(seen)}).json()
            seen += v["cells"]
            if v["status"] != "running":
                break
            time.sleep(0.1)
        r = finish(c, i)
        assert r["status"] == "done", r["step"]
        yield c, r, seen


def account(c, email):
    r = c.post("/api/auth/register", json={"name": "Test", "email": email, "password": PASSWORD})
    assert r.status_code == 201, r.text


def test_accounts(client):
    account(client, "A@Example.com")
    assert client.post("/api/auth/register", json={"name": "B", "email": "a@example.com", "password": PASSWORD}).status_code == 409
    client.post("/api/auth/logout")
    assert client.get("/api/me").json()["user"] is None and client.get("/api/overview").status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 200
    assert client.post("/api/me/password", json={"current": PASSWORD, "new": PASSWORD + "2"}).status_code == 204
    assert client.patch("/api/me", json={"name": " Saad "}).json()["user"]["name"] == "Saad"
    assert client.post("/api/me/delete", json={"password": "no"}).status_code == 422
    assert client.post("/api/me/delete", json={"password": PASSWORD + "2"}).status_code == 204


def test_sign_in_is_slowed_down(client):
    codes = [client.post("/api/auth/login", json={"email": "x@example.com", "password": "n"}).status_code for _ in range(10)]
    assert codes[:8] == [401] * 8 and codes[-1] == 429


def test_other_websites_cannot_send_changes(client):
    assert client.post("/api/auth/guest", headers={"X-DataGalaxy": ""}).status_code == 403


def test_bad_setup_is_refused_at_once(client):
    client.post("/api/auth/guest")
    for change in ({"target": "nothing"}, {"size": "huge"}, {"scale": "odd"}, {"leave": [*"abcdefgh", "size"]}):
        r = start(client, **change)
        assert r.status_code == 422 or finish(client, r.json()["id"])["status"] == "failed"
    assert send(client, "/api/datasets", table().head(50)).status_code == 422


def test_the_live_page_and_the_result(ready):
    c, r, seen = ready
    assert r["name"] == "My study" and seen[0]["id"] == "pca" and {"tsne", "umap", "tsne-noise", "umap-again"} <= {q["id"] for q in seen}
    s = r["summary"]
    assert s["rows"] == 540 and set(s["values"]) == {"pca", "tsne", "umap"} and len(s["picture"]["xy"]) == 500
    n = c.get("/api/notices").json()
    assert n[-1]["kind"] == "done" and not n[-1]["seen"]
    c.post("/api/notices/seen")
    assert all(x["seen"] for x in c.get("/api/notices").json())


def test_the_dots_can_be_asked(ready):
    c, r, _ = ready
    u, d, q = f"/api/studies/{r['id']}", table(), r["result"]
    one = c.get(f"{u}/row/7").json()
    assert one["row"] == q["where"][7] and one["values"]["a"] == pytest.approx(d["a"][one["row"] - 1], abs=1e-6) and one["values"]["group"] == q["classes"][q["y"][7]]
    assert c.get(f"{u}/row/9999").status_code == 404 and c.get(f"{u}/pictures").status_code == 404
    first = [i for i, y in enumerate(q["y"]) if q["classes"][y] == "one"]
    e = c.post(f"{u}/explain", json={"points": first}).json()
    assert e["size"] == len(first) == e["counts"][0] and e["columns"][0]["name"] in ("a", "colour: red") and e["columns"][0]["gap"] > 1
    assert c.post(f"{u}/explain", json={"points": []}).status_code == 422 and c.post(f"{u}/explain", json={"points": [99999]}).status_code == 422


def test_pictures(client):
    client.post("/api/auth/guest")
    d = client.post("/api/datasets/sample/digits").json()
    i = client.post("/api/studies", json={"dataset_id": d["id"], "name": "Digits", "target": "digit", "size": "quick"}).json()["id"]
    r = finish(client, i)["result"]
    raw = client.get(f"/api/studies/{i}/pictures").content
    assert r["side"] == 8 and r["same_scale"] and len(raw) == 1500 * 64 and max(raw) == 255
    row = client.get(f"/api/studies/{i}/row/3").json()["values"]
    assert raw[3 * 64 + 20] == round(row["pixel_20"] / 16 * 255) and len(r["pca"]["parts"][0]["picture"]) == 64
    zeros = [k for k, y in enumerate(r["y"]) if r["classes"][y] == "0"]
    e = client.post(f"/api/studies/{i}/explain", json={"points": zeros}).json()
    mean = sum(raw[k * 64 + 27] for k in zeros) / len(zeros), sum(raw[k * 64 + 20] for k in zeros) / len(zeros)
    assert (e["picture"][27] < e["picture"][20]) == (mean[0] < mean[1])


def test_new_rows_are_placed(ready):
    c, r, _ = ready
    u = f"/api/studies/{r['id']}"
    a = c.post(f"{u}/example", json={"rows": 50}).json()
    assert a["rows"] == 50 and a["info"]["right"] > 0.9 and c.post(f"{u}/example", json={"rows": 0}).status_code == 422
    d = table(60, seed=5).drop(columns="group")
    d.loc[:1, "a"] = 99
    b = send(c, f"{u}/place", d).json()
    assert "right" not in b["info"] and sum(b["info"]["counts"].values()) == 60 and b["info"]["unlike"] >= 2
    page = c.get(f"/api/placed/{b['id']}", params={"skip": 50}).json()
    assert len(page["rows_shown"]) == 10 and page["columns"][:3] == ["likely class", "neighbours of this class", "unlike all others"] and len(page["dots"]["xy"]["umap"]) == 60 and page["dots"]["unlike"][0]
    t = pd.read_csv(io.StringIO(c.get(f"/api/placed/{b['id']}/rows.csv").text))
    assert len(t) == 60 and {"pca_x", "tsne_y", "umap_x"} <= set(t.columns)
    assert send(c, f"{u}/place", d.drop(columns="a")).status_code == 422
    assert c.get("/api/studies").json()[0]["used"] >= 110 and c.delete(f"/api/placed/{b['id']}").status_code == 204


def test_program_and_files(ready):
    c, r, _ = ready
    u = f"/api/studies/{r['id']}"
    row = {k: v for k, v in c.get(f"{u}/row/0").json()["values"].items() if k != "group"}
    key = c.post("/api/me/key").json()["key"]
    with TestClient(app) as program:
        url = f"/api/v1/studies/{r['id']}/place"
        assert program.post(url, json={"rows": [row]}).status_code == 401
        found = program.post(url, json={"rows": [row, row]}, headers={"Authorization": f"Bearer {key}"}).json()
        assert len(found["results"]) == 2 and found["results"][0]["likely class"] == r["result"]["classes"][r["result"]["y"][0]]
        c.delete("/api/me/key")
        assert program.post(url, json={"rows": [row]}, headers={"Authorization": f"Bearer {key}"}).status_code == 401
    t = pd.read_csv(io.StringIO(c.get(f"{u}/maps.csv").text))
    assert len(t) == 540 and t["tsne_x"][5] == r["result"]["maps"]["tsne"]["xy"][5][0]
    compile(c.get(f"{u}/maps.py").text, "maps.py", "exec")
    assert c.get(f"{u}/data.csv").status_code == 200


def test_formulas_are_made_harmless():
    assert _safe_cell("=1+1") == "'=1+1" and _safe_cell("-3.5") == "-3.5" and _safe_cell("-x") == "'-x" and _safe_cell(2.0) == 2.0


def test_stop_rename_and_delete(client):
    client.post("/api/auth/guest")
    i = start(client, size="thorough").json()["id"]
    assert client.get(f"/api/studies/{i}/maps.py").status_code == 409 and client.post(f"/api/studies/{i}/rerun").status_code == 409
    client.post(f"/api/studies/{i}/stop")
    r = finish(client, i)
    assert r["status"] == "failed" and "stopped" in r["step"] and client.get("/api/notices").json() == []
    assert client.patch(f"/api/studies/{i}", json={"name": "New"}).json()["name"] == "New"
    account(client, "keep@example.com")
    assert len(client.get("/api/studies").json()) == 1
    assert client.delete(f"/api/studies/{i}").status_code == 204 and client.get("/api/studies").json() == []


def test_people_only_see_their_own_work(ready, client):
    c, r, _ = ready
    u = f"/api/studies/{r['id']}"
    b = c.post(f"{u}/example", json={}).json()["id"]
    client.post("/api/auth/guest")
    for path in ("", "/live", "/row/1", "/pictures", "/maps.py", "/maps.csv", "/data.csv"):
        assert client.get(f"{u}{path}").status_code == 404
    assert client.post(f"{u}/explain", json={"points": [1]}).status_code == 404 and client.post(f"{u}/example", json={}).status_code == 404
    assert client.get(f"/api/placed/{b}").status_code == 404 and client.get(f"/api/placed/{b}/rows.csv").status_code == 404 and client.delete(f"/api/placed/{b}").status_code == 404
    assert client.post(f"{u}/stop").status_code == 404 and client.delete(u).status_code == 404
    assert client.get("/api/placed").json() == [] and client.get("/api/overview").json()["studies"] == [] and client.get("/api/nothing").status_code == 404
