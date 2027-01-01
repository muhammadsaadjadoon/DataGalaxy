"""HTTP API and hosting for the web app."""

from __future__ import annotations

import base64
import binascii
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import pandas as pd
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select, update

from . import __version__, jobs, live
from .config import FRONTEND_DIST, MAX_UPLOAD_MB, SAMPLES
from .db import Batch, Dataset, Login, Notice, Study, User
from .engine.codegen import write_script
from .engine.data import DataError, describe, labelled, read_table, tidy
from .security import Db, KeyUser, Me, check_password, cleared, failed, hash_password, new_key, optional_user, same_site, sign_in, sign_out, slow_down

SAMPLE_INFO = {
    "clothes": {"title": "Clothes", "about": "Can you see what people wear?", "text": "Small pictures of clothes, ten kinds.", "rows": 6_000, "dims": 784, "source": "Real, Fashion-MNIST by Zalando Research"},
    "digits": {"title": "Digits", "about": "Ten digits, ten islands?", "text": "Digits written by hand.", "rows": 1_797, "dims": 64, "source": "Real, UCI Machine Learning Repository"},
    "beans": {"title": "Beans", "about": "Seven beans, sixteen sizes", "text": "Dry beans, measured by a camera.", "rows": 13_611, "dims": 16, "source": "Real, UCI Machine Learning Repository"},
    "deposits": {"title": "Deposits", "about": "Islands that mean something else", "text": "Phone calls of a bank. Will the customer open a deposit?", "rows": 16_000, "dims": 19, "source": "Real, UCI Machine Learning Repository"},
}  # fmt: skip
Sample = Literal["clothes", "digits", "beans", "deposits"]


@asynccontextmanager
async def lifespan(_: FastAPI):
    jobs.tidy_up()
    jobs.open_pool()
    yield
    jobs.close_pool()


app = FastAPI(title="DataGalaxy API", version=__version__, lifespan=lifespan, dependencies=[Depends(same_site)])


@app.exception_handler(DataError)
def data_error(_: Request, e: DataError) -> JSONResponse:
    return JSONResponse({"detail": str(e)}, 422)


# Accounts ------------------------------------------------------------------

Name = Annotated[str, Field(min_length=1, max_length=80)]
Password = Annotated[str, Field(min_length=8, max_length=200)]


class Clean(BaseModel):
    @field_validator("name", "role", mode="before", check_fields=False)
    @classmethod
    def trim(cls, v: object) -> object:
        return v.strip() if isinstance(v, str) else v


class Register(Clean):
    name: Name
    email: EmailStr
    password: Password


class SignIn(BaseModel):
    email: Annotated[str, Field(max_length=254)]
    password: Annotated[str, Field(max_length=200)]


class ProfileChange(Clean):
    name: Name | None = None
    role: Annotated[str, Field(max_length=80)] | None = None
    avatar: Annotated[str, Field(max_length=700_000)] | None = None


class PasswordChange(BaseModel):
    current: Annotated[str, Field(max_length=200)]
    new: Password


class Confirm(BaseModel):
    password: Annotated[str, Field(max_length=200)] = ""


def me_view(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "avatar": u.avatar, "guest": u.is_guest, "key": u.key_end, "since": u.created.isoformat() + "Z"}


@app.get("/api/me")
def me(user: Annotated[User | None, Depends(optional_user)]) -> dict:
    return {"user": me_view(user) if user else None}


@app.post("/api/auth/register", status_code=201)
def register(body: Register, response: Response, db: Db, user: Annotated[User | None, Depends(optional_user)]) -> dict:
    """Create an account. A guest keeps their work: the guest becomes the account."""
    email = body.email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    if user and user.is_guest:
        user.name, user.email, user.password, user.is_guest = body.name, email, hash_password(body.password), False
        db.commit()
        return {"user": me_view(user)}
    user = User(name=body.name, email=email, password=hash_password(body.password))
    db.add(user)
    db.commit()
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/login")
def login(body: SignIn, response: Response, db: Db) -> dict:
    email = body.email.strip().lower()
    slow_down(email)
    user = db.scalar(select(User).where(User.email == email))
    if not check_password(body.password, user.password if user else None):
        failed(email)
        raise HTTPException(401, "Email or password is not correct.")
    cleared(email)
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/guest", status_code=201)
def guest(response: Response, db: Db) -> dict:
    user = User(name="Guest", is_guest=True)
    db.add(user)
    db.commit()
    sign_in(db, user, response)
    return {"user": me_view(user)}


@app.post("/api/auth/logout", status_code=204)
def logout(request: Request, response: Response, db: Db) -> None:
    sign_out(db, request, response)


@app.patch("/api/me")
def change_profile(body: ProfileChange, user: Me, db: Db) -> dict:
    if body.name is not None:
        user.name = body.name
    if body.role is not None:
        user.role = body.role
    if body.avatar is not None:
        user.avatar = _picture(body.avatar) if body.avatar else None
    db.commit()
    return {"user": me_view(user)}


def _picture(url: str) -> str:
    m = re.fullmatch(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", url)
    try:
        raw = base64.b64decode(m[2], validate=True) if m else b""
    except binascii.Error:
        raw = b""
    start = {b"\x89PNG": "png", b"\xff\xd8\xff": "jpeg", b"RIFF": "webp"}
    if not m or not any(raw.startswith(k) and v == m[1] for k, v in start.items()):
        raise HTTPException(422, "Choose a PNG, JPG or WebP picture.")
    return url


@app.post("/api/me/password", status_code=204)
def change_password(body: PasswordChange, user: Me, db: Db, request: Request, response: Response) -> None:
    """Change the password and sign out every other device."""
    key = f"password:{user.id}"
    slow_down(key)
    if not check_password(body.current, user.password):
        failed(key)
        raise HTTPException(422, "The current password is not correct.")
    user.password = hash_password(body.new)
    db.query(Login).filter(Login.user_id == user.id).delete()
    db.commit()
    sign_in(db, user, response)


@app.post("/api/me/delete", status_code=204)
def delete_account(body: Confirm, user: Me, db: Db, response: Response) -> None:
    key = f"password:{user.id}"
    slow_down(key)
    if not user.is_guest and not check_password(body.password, user.password):
        failed(key)
        raise HTTPException(422, "The password is not correct.")
    for d in db.scalars(select(Dataset.id).where(Dataset.user_id == user.id)):
        jobs.drop_dataset(d)
    for p in db.scalars(select(Study.id).where(Study.user_id == user.id)):
        jobs.drop_model(p)
    db.delete(user)
    db.commit()
    response.delete_cookie("datagalaxy_session", path="/")


@app.post("/api/me/key")
def make_key(user: Me, db: Db) -> dict:
    """The key is shown once. Only its hash is stored, and an older key stops working."""
    key, user.key_hash = new_key()
    user.key_end = key[-4:]
    db.commit()
    return {"key": key, "user": me_view(user)}


@app.delete("/api/me/key")
def drop_key(user: Me, db: Db) -> dict:
    user.key_hash = user.key_end = None
    db.commit()
    return {"user": me_view(user)}


# Data ----------------------------------------------------------------------


def _upload(file: UploadFile) -> tuple[str, bytes]:
    raw = file.file.read(MAX_UPLOAD_MB * 1024 * 1024 + 1)
    if len(raw) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(413, f"The file is larger than {MAX_UPLOAD_MB} MB. Keep the newest rows.")
    return Path(file.filename or "data.csv").name[:200], raw


def _store(db: Db, user: User, name: str, d: pd.DataFrame) -> dict:
    if len(d) < 200:
        raise DataError(f"The file has {len(d)} rows. At least 200 are needed.")
    info = describe(d)
    row = Dataset(id=jobs.new_id(), user_id=user.id, name=name, rows=len(d), info=info)
    d.to_parquet(jobs.file_of(row.id), index=False)
    db.add(row)
    db.commit()
    return {"id": row.id, "name": row.name, **info}


@app.get("/api/samples")
def samples() -> list[dict]:
    return [{"id": k, **v} for k, v in SAMPLE_INFO.items()]


@app.post("/api/datasets/sample/{name}", status_code=201)
def use_sample(name: Sample, user: Me, db: Db) -> dict:
    return _store(db, user, f"{name}.parquet", tidy(pd.read_parquet(SAMPLES / f"{name}.parquet")))


@app.post("/api/datasets", status_code=201)
def upload(file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    name, raw = _upload(file)
    return _store(db, user, name, read_table(name, raw))


# Studies ---------------------------------------------------------------------


class NewStudy(Clean):
    dataset_id: str
    name: Annotated[str, Field(min_length=1, max_length=120)]
    target: str
    leave: Annotated[list[str], Field(max_length=3000)] = []
    size: Literal["quick", "normal", "thorough"] = "normal"
    scale: Literal["auto", "each", "same"] = "auto"


class Rename(Clean):
    name: Annotated[str, Field(min_length=1, max_length=120)]


def _own(db: Db, user: User, study_id: str) -> Study:
    a = db.get(Study, study_id)
    if not a or a.user_id != user.id:
        raise HTTPException(404, "This study does not exist.")
    return a


def _done(db: Db, user: User, study_id: str) -> Study:
    a = _own(db, user, study_id)
    if a.status != "done":
        raise HTTPException(409, "This study is not finished.")
    return a


def _card(a: Study, file: str, used: int) -> dict:
    return {
        "id": a.id, "name": a.name, "file": file, "status": a.status, "progress": a.progress, "step": a.step, "summary": a.summary, "target": a.setup["target"], "used": used, "created": a.created.isoformat() + "Z",
    }  # fmt: skip


def _one(db: Db, a: Study) -> dict:
    used = db.scalar(select(func.coalesce(func.sum(Batch.rows), 0)).where(Batch.study_id == a.id))
    return _card(a, db.get(Dataset, a.dataset_id).name, used)


@app.post("/api/studies", status_code=201)
def new_study(body: NewStudy, user: Me, db: Db) -> dict:
    d = db.get(Dataset, body.dataset_id)
    if not d or d.user_id != user.id:
        raise HTTPException(404, "Upload the file again. It is no longer here.")
    setup = body.model_dump(exclude={"dataset_id", "name"})
    labelled(jobs.load(d.id), body.target, body.leave)  # problems are reported at once, before the long run starts
    a = Study(id=jobs.new_id(), user_id=user.id, dataset_id=d.id, name=body.name, setup=setup)
    db.add(a)
    db.commit()
    jobs.start(a.id)
    return _one(db, a)


def _all(db: Db, user: User) -> list[dict]:
    used = dict(db.execute(select(Batch.study_id, func.sum(Batch.rows)).group_by(Batch.study_id)).all())
    found = db.execute(select(Study, Dataset.name).join(Dataset, Dataset.id == Study.dataset_id).where(Study.user_id == user.id).order_by(Study.created.desc())).all()
    return [_card(a, f, int(used.get(a.id, 0))) for a, f in found]


@app.get("/api/studies")
def studies(user: Me, db: Db) -> list[dict]:
    return _all(db, user)


@app.get("/api/studies/{study_id}")
def study(study_id: str, user: Me, db: Db) -> dict:
    a = _own(db, user, study_id)
    return {**_one(db, a), "setup": a.setup, "result": a.result if a.status == "done" else None}


@app.get("/api/studies/{study_id}/live")
def live_study(study_id: str, user: Me, db: Db, after: int = 0) -> dict:
    """Maps that were drawn since the last look."""
    a = _own(db, user, study_id)
    found = jobs.LIVE.get(study_id, [])[max(0, after) :]
    return {"status": a.status, "progress": a.progress, "step": a.step, "cells": found}


@app.patch("/api/studies/{study_id}")
def rename_study(study_id: str, body: Rename, user: Me, db: Db) -> dict:
    a = _own(db, user, study_id)
    a.name = body.name
    db.commit()
    return _one(db, a)


@app.post("/api/studies/{study_id}/stop", status_code=204)
def stop_study(study_id: str, user: Me, db: Db) -> None:
    if _own(db, user, study_id).status == "running":
        jobs.stop(study_id)


@app.post("/api/studies/{study_id}/rerun")
def rerun(study_id: str, user: Me, db: Db) -> dict:
    a = _own(db, user, study_id)
    if a.status == "running":
        raise HTTPException(409, "This study is already running.")
    a.status, a.progress, a.step = "running", 0, "Waiting to start"
    db.commit()
    jobs.start(a.id)
    return _one(db, a)


@app.delete("/api/studies/{study_id}", status_code=204)
def delete_study(study_id: str, user: Me, db: Db) -> None:
    a = _own(db, user, study_id)
    if a.status == "running":
        jobs.stop(study_id)
    dataset_id = a.dataset_id
    jobs.drop_model(study_id)
    db.delete(a)
    db.flush()
    if not db.scalar(select(func.count()).select_from(Study).where(Study.dataset_id == dataset_id)):
        db.delete(db.get(Dataset, dataset_id))
        jobs.drop_dataset(dataset_id)
    db.commit()


def _file(text: str, name: str, kind: str) -> PlainTextResponse:
    safe = re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("_") or "file"
    return PlainTextResponse(text, media_type=kind, headers={"Content-Disposition": f'attachment; filename="{safe}"'})


@app.get("/api/studies/{study_id}/maps.py")
def script(study_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _done(db, user, study_id)
    k = jobs.kept(a.id)[0].space
    return _file(write_script(a.result, [n[0] for n in k.numbers], [x[0] for x in k.texts], db.get(Dataset, a.dataset_id).name), "maps.py", "text/x-python; charset=utf-8")


@app.get("/api/studies/{study_id}/data.csv")
def data_csv(study_id: str, user: Me, db: Db) -> PlainTextResponse:
    a = _own(db, user, study_id)
    return _file(jobs.load(a.dataset_id).to_csv(index=False), f"{a.name}.csv", "text/csv; charset=utf-8")


@app.get("/api/studies/{study_id}/maps.csv")
def maps_csv(study_id: str, user: Me, db: Db) -> PlainTextResponse:
    """The place of every row on the three maps. Row 1 is the first row below the header."""
    a = _done(db, user, study_id)
    r = a.result
    out = {"row": r["where"], r["target"]: [r["classes"][i] for i in r["y"]]} | {f"{m}_{x}": [q[i] for q in r["maps"][m]["xy"]] for m in ("pca", "tsne", "umap") for i, x in enumerate("xy")}
    return _file(pd.DataFrame(out).map(_safe_cell).to_csv(index=False), f"{a.name}_maps.csv", "text/csv; charset=utf-8")


# The points behind the dots --------------------------------------------------


@app.get("/api/studies/{study_id}/row/{point}")
def row(study_id: str, point: int, user: Me, db: Db) -> dict:
    """All values of one dot."""
    a = _done(db, user, study_id)
    at = jobs.kept(a.id)[1]
    if not 0 <= point < len(at):
        raise HTTPException(404, "This point does not exist.")
    v = jobs.load(a.dataset_id).loc[at[point]]
    return {"row": int(at[point]) + 1, "values": {c: None if pd.isna(x) else str(x)[:10] if isinstance(x, pd.Timestamp) else x for c, x in v.items()}}


@app.get("/api/studies/{study_id}/pictures")
def pictures(study_id: str, user: Me, db: Db) -> Response:
    """One byte for each pixel of every drawn row, when the rows are pictures."""
    a = _done(db, user, study_id)
    k, at = jobs.kept(a.id)
    if not k.space.side:
        raise HTTPException(404, "These rows are not pictures.")
    return Response(live.as_bytes(jobs.load(a.dataset_id).loc[at, k.space.columns]), media_type="application/octet-stream")


class Points(BaseModel):
    points: Annotated[list[int], Field(min_length=1, max_length=20_000)]


@app.post("/api/studies/{study_id}/explain")
def explain(study_id: str, body: Points, user: Me, db: Db) -> dict:
    """What the chosen dots have in common, and what makes them different from all others."""
    a = _done(db, user, study_id)
    return live.explain(a, sorted({p for p in body.points if 0 <= p < a.result["rows"]}))


# New rows ------------------------------------------------------------------


def _batch(b: Batch, study: str) -> dict:
    return {"id": b.id, "study_id": b.study_id, "study": study, "source": b.source, "name": b.name, "rows": b.rows, "info": b.info, "created": b.created.isoformat() + "Z"}


def _own_batch(db: Db, user: User, batch_id: int) -> tuple[Batch, Study]:
    b = db.get(Batch, batch_id)
    if not b:
        raise HTTPException(404, "These rows do not exist.")
    return b, _own(db, user, b.study_id)


@app.get("/api/placed")
def placed(user: Me, db: Db, study: str | None = None, take: int = 50) -> list[dict]:
    q = select(Batch, Study.name).join(Study, Study.id == Batch.study_id).where(Study.user_id == user.id)
    if study:
        q = q.where(Batch.study_id == study)
    return [_batch(b, n) for b, n in db.execute(q.order_by(Batch.id.desc()).limit(min(max(1, take), 200)))]


@app.get("/api/placed/{batch_id}")
def placed_one(batch_id: int, user: Me, db: Db, skip: int = 0, take: int = 20) -> dict:
    """The rows as a table, and the dots of the first 2,000."""
    b, a = _own_batch(db, user, batch_id)
    d = pd.read_parquet(jobs.rows_of(b.file))
    xy = {m: d[[f"{m}_x", f"{m}_y"]].head(2000).round(3).to_numpy().tolist() for m in ("pca", "tsne", "umap")}
    dots = {"xy": xy, "guess": [a.result["classes"].index(c) for c in d["likely class"].head(2000)], "unlike": (d["unlike all others"] == "yes").head(2000).tolist()}
    d = d.drop(columns=[c for c in d.columns if re.fullmatch("(pca|tsne|umap)_[xy]", c)]).iloc[max(0, skip) :][: min(max(1, take), 200)]
    return {**_batch(b, a.name), "columns": list(d.columns), "rows_shown": [[None if pd.isna(v) else v for v in r] for r in d.astype(object).itertuples(index=False, name=None)], "dots": dots}


@app.get("/api/placed/{batch_id}/rows.csv")
def placed_csv(batch_id: int, user: Me, db: Db) -> PlainTextResponse:
    b, a = _own_batch(db, user, batch_id)
    return _file(pd.read_parquet(jobs.rows_of(b.file)).map(_safe_cell).to_csv(index=False), f"{a.name}_{b.id}.csv", "text/csv; charset=utf-8")


def _safe_cell(v: object) -> object:
    """Text that starts like a formula would be run by Excel. Negative numbers stay as they are."""
    return "'" + v if isinstance(v, str) and v[:1] in "=+-@" and not re.fullmatch(r"[-+]?[0-9.]+(e[-+]?[0-9]+)?", v, re.I) else v


@app.delete("/api/placed/{batch_id}", status_code=204)
def delete_placed(batch_id: int, user: Me, db: Db) -> None:
    b, _ = _own_batch(db, user, batch_id)
    jobs.rows_of(b.file).unlink(missing_ok=True)
    db.delete(b)
    db.commit()


@app.post("/api/studies/{study_id}/place", status_code=201)
def place_file(study_id: str, file: Annotated[UploadFile, File()], user: Me, db: Db) -> dict:
    a = _done(db, user, study_id)
    name, raw = _upload(file)
    return _batch(live.place(db, a, read_table(name, raw), "file", name)[0], a.name)


class Example(BaseModel):
    rows: Annotated[int, Field(ge=1, le=500)] = 100


@app.post("/api/studies/{study_id}/example", status_code=201)
def place_example(study_id: str, body: Example, user: Me, db: Db) -> dict:
    a = _done(db, user, study_id)
    return _batch(live.example(db, a, body.rows), a.name)


class Rows(BaseModel):
    rows: Annotated[list[dict[str, str | float | bool | None]], Field(min_length=1, max_length=2000)]


@app.post("/api/v1/studies/{study_id}/place")
def place_api(study_id: str, body: Rows, user: KeyUser, db: Db) -> dict:
    """For other programs: send rows, get their places and the likely class back."""
    a = _done(db, user, study_id)
    b, out = live.place(db, a, tidy(pd.DataFrame(body.rows)), "api", "From the API")
    return {"placed": b.id, "results": out.to_dict("records")}


# Dashboard and notices -----------------------------------------------------


@app.get("/api/overview")
def overview(user: Me, db: Db) -> dict:
    return {"studies": _all(db, user), "placed": placed(user, db, take=5)}


@app.get("/api/notices")
def notices(user: Me, db: Db) -> list[dict]:
    q = select(Notice, Study.name).outerjoin(Study, Study.id == Notice.study_id).where(Notice.user_id == user.id).order_by(Notice.id.desc()).limit(30)
    return [{"id": n.id, "study_id": n.study_id, "study": name, "kind": n.kind, "text": n.text, "seen": n.seen, "created": n.created.isoformat() + "Z"} for n, name in db.execute(q)]


@app.post("/api/notices/seen", status_code=204)
def seen(user: Me, db: Db) -> None:
    db.execute(update(Notice).where(Notice.user_id == user.id).values(seen=True))
    db.commit()


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": __version__}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"], include_in_schema=False)
def no_such_api(path: str) -> None:
    raise HTTPException(404, "Not found")


if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def web_app(path: str) -> FileResponse:
        """Unknown paths open the app, so page links work."""
        f = (FRONTEND_DIST / path).resolve()
        inside = f.is_file() and FRONTEND_DIST.resolve() in f.parents
        return FileResponse(f if inside else FRONTEND_DIST / "index.html")
