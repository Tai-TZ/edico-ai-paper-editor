"""Uploaded images have their own table; papers saved by an older version still hold them in their metadata."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import pytest
from sqlalchemy import event

from src.body_limit import MAX_BODY_BYTES
from src.config import get_settings
from src.db import engine as engine_mod
from src.db.engine import get_db, init_db, reset_db_state
from src.db.models import Paper, PaperAsset, User
from src.services import paper_assets
from src.services.paper_assets import AssetsTooLargeError, load_assets
from src.services.paper_service import apply_paper_update, create_paper, delete_paper


@pytest.fixture(autouse=True)
def assets_db(tmp_path, monkeypatch):
    url = f"sqlite:///{tmp_path / 'assets.db'}"
    monkeypatch.setenv("DATABASE_URL", url)
    monkeypatch.setenv("DIRECT_DATABASE_URL", url)
    monkeypatch.setenv("APP_ENV", "test")
    get_settings.cache_clear()
    reset_db_state()
    assert init_db()
    yield
    reset_db_state()
    get_settings.cache_clear()


def _image(name: str, data: str = "AAAA") -> dict:
    return {"name": name, "mimeType": "image/png", "dataUrl": f"data:image/png;base64,{data}"}


FIG, PLOT, LOGO = _image("figures/fig.png", "FIG1"), _image("plot.png", "PLOT"), _image("logo.png", "LOGO")


def _old_paper(assets: list, **metadata) -> uuid.UUID:
    """A paper as an older version of the app stored it."""
    with get_db() as db:
        paper = Paper(title="Old", raw_latex="old text", metadata_={**metadata, "assets": assets})
        db.add(paper)
        db.flush()
        return paper.id


def _new_paper(*assets: dict) -> uuid.UUID:
    with get_db() as db:
        user = User(email=f"{uuid.uuid4()}@uni.edu", full_name="Owner")
        db.add(user)
        db.flush()
        return create_paper(db, user.id, name="New", latex="x", metadata={"mainFile": "a.tex", "assets": [*assets]}).id


def _update(paper_id: uuid.UUID, **changes) -> None:
    with get_db() as db:
        apply_paper_update(db, db.get(Paper, paper_id), **changes)


def _listed(paper_id: uuid.UUID) -> list[dict]:
    with get_db() as db:
        return load_assets(db, db.get(Paper, paper_id))


def _metadata(paper_id: uuid.UUID) -> dict:
    with get_db() as db:
        return db.get(Paper, paper_id).metadata_


def _rows(paper_id: uuid.UUID) -> list[str]:
    with get_db() as db:
        rows = db.query(PaperAsset.name).filter(PaperAsset.paper_id == paper_id).order_by(PaperAsset.position)
        return [name for (name,) in rows]


@contextmanager
def _statements() -> Iterator[list[str]]:
    seen: list[str] = []

    def record(conn, cursor, statement, parameters, context, executemany) -> None:
        seen.append(statement)

    event.listen(engine_mod._get_engine(), "before_cursor_execute", record)
    try:
        yield seen
    finally:
        event.remove(engine_mod._get_engine(), "before_cursor_execute", record)


def test_a_new_paper_stores_its_images_apart_from_the_metadata():
    paper_id = _new_paper(FIG, PLOT)
    assert _metadata(paper_id) == {"mainFile": "a.tex"}
    assert _listed(paper_id) == [FIG, PLOT]


def test_reading_an_old_paper_changes_nothing():
    paper_id = _old_paper([FIG, PLOT])
    assert _listed(paper_id) == [FIG, PLOT]
    assert _rows(paper_id) == [] and _metadata(paper_id) == {"assets": [FIG, PLOT]}


@pytest.mark.parametrize(
    "change",
    [
        {"latex": "new", "metadata": {"files": [{"path": "main.tex", "content": "new"}]}},
        {"metadata": {"chat_threads": [{"id": "t"}]}},
    ],
    ids=["text save", "chat save"],
)
def test_the_next_write_moves_an_old_papers_images_and_keeps_every_one(change):
    paper_id = _old_paper([PLOT, FIG, LOGO], mainFile="main.tex")
    _update(paper_id, **change)
    assert _metadata(paper_id) == {"mainFile": "main.tex", **change["metadata"]}
    assert _listed(paper_id) == [PLOT, FIG, LOGO]


def test_later_saves_neither_read_nor_write_images():
    paper_id = _old_paper([FIG])
    _update(paper_id, metadata={"chat_threads": []})
    with _statements() as seen:
        _update(paper_id, latex="new", metadata={"files": [{"path": "main.tex", "content": "new"}]})
        _update(paper_id, metadata={"chat_threads": [{"id": "t"}]})
    assert seen and not [s for s in seen if "paper_assets" in s]


@pytest.mark.parametrize("make", [_new_paper, lambda *assets: _old_paper([*assets])], ids=["new", "old"])
def test_an_upload_replaces_the_image_of_the_same_name_or_is_added(make):
    paper_id = make(FIG, PLOT)
    again, extra = _image("./Figures\\FIG.png", "FIG2"), _image("extra.png")
    _update(paper_id, assets=[again, extra, {"dataUrl": "data:,x"}, {"name": "no-data.png"}])
    assert _listed(paper_id) == [{**again, "name": "Figures/FIG.png"}, PLOT, extra]
    assert "assets" not in _metadata(paper_id)


def test_images_that_differ_only_in_case_are_both_kept():
    upper, lower = _image("Fig.png", "UP"), _image("fig.png", "LOW")
    paper_id = _old_paper([upper, lower])
    _update(paper_id, metadata={"chat_threads": []})
    assert _listed(paper_id) == [upper, lower]
    _update(paper_id, assets=[_image("fig.png", "NEW")])  # the exact name wins over the first match
    assert _listed(paper_id) == [upper, _image("fig.png", "NEW")]


@pytest.mark.parametrize("make", [_new_paper, lambda *assets: _old_paper([*assets])], ids=["new", "old"])
def test_writing_the_whole_list_renames_and_deletes(make):
    paper_id = make(FIG, PLOT, LOGO)
    renamed = {**PLOT, "name": "figures/plot.png"}
    _update(paper_id, metadata={"assets": [renamed, LOGO]})
    assert _listed(paper_id) == [renamed, LOGO]
    _update(paper_id, metadata={"assets": []})
    assert _listed(paper_id) == [] and _rows(paper_id) == []


def test_metadata_and_uploads_in_one_save():
    paper_id = _new_paper(FIG)
    _update(paper_id, metadata={"assets": [PLOT]}, assets=[LOGO])
    assert _listed(paper_id) == [PLOT, LOGO]


def test_images_an_older_server_adds_after_the_move_are_not_lost():
    """While two versions run side by side, the older one sees no images and starts a new list."""
    paper_id = _new_paper(FIG, PLOT)
    with get_db() as db:
        paper = db.get(Paper, paper_id)
        paper.metadata_ = {**paper.metadata_, "assets": [_image("plot.png", "NEWER"), LOGO]}
    expected = {i["name"]: i for i in (FIG, _image("plot.png", "NEWER"), LOGO)}
    assert {i["name"]: i for i in _listed(paper_id)} == expected
    _update(paper_id, metadata={"chat_threads": []})
    assert "assets" not in _metadata(paper_id)
    assert {i["name"]: i for i in _listed(paper_id)} == expected


def test_what_cannot_be_a_row_stays_where_it_is():
    odd = [{"name": "no-data.png"}, "text", {"dataUrl": "data:,x"}, _image("n" * 513)]
    paper_id = _old_paper([odd[0], FIG, *odd[1:]])
    _update(paper_id, metadata={"chat_threads": []})
    assert _metadata(paper_id) == {"assets": odd, "chat_threads": []}
    assert _listed(paper_id) == [FIG, *odd]


def test_older_field_names_are_read():
    paper_id = _old_paper([{"name": "a.png", "mime_type": "image/png", "data_url": "data:image/png;base64,AA"}])
    _update(paper_id, metadata={"chat_threads": []})
    assert _listed(paper_id) == [_image("a.png", "AA")]


def test_deleting_the_paper_deletes_its_images():
    paper_id = _new_paper(FIG)
    with get_db() as db:
        assert delete_paper(db, db.get(Paper, paper_id).user_id, paper_id)
    assert _rows(paper_id) == []


@pytest.fixture
def room_for_two(monkeypatch):
    """Two images of this size fit in one paper, a third does not."""
    monkeypatch.setattr(paper_assets, "MAX_TOTAL_CHARS", 2 * len(_image("a.png")["dataUrl"]))


@pytest.mark.parametrize("make", [_new_paper, lambda *images: _old_paper([*images])])
def test_a_paper_has_room_for_so_many_images(make, room_for_two):
    paper = make(_image("a.png"))
    _update(paper, assets=[_image("b.png")])
    with pytest.raises(AssetsTooLargeError):
        _update(paper, assets=[_image("c.png")])
    assert [image["name"] for image in _listed(paper)] == ["a.png", "b.png"]
    _update(paper, assets=[_image("b.png", "BBBB")])  # in place of another one
    _update(paper, asset_changes=[("a.png", None)], assets=[_image("c.png")])
    assert [image["name"] for image in _listed(paper)] == ["b.png", "c.png"]


def test_a_new_paper_cannot_start_with_too_many_images(room_for_two):
    with pytest.raises(AssetsTooLargeError):
        _new_paper(_image("a.png"), _image("b.png"), _image("c.png"))


@pytest.mark.parametrize("make", [_new_paper, lambda *images: _old_paper([*images])])
def test_a_paper_that_has_more_already_can_do_all_but_grow(make, monkeypatch):
    images = [_image("a.png"), _image("b.png"), _image("c.png")]
    paper = make(*images)
    monkeypatch.setattr(paper_assets, "MAX_TOTAL_CHARS", len(images[0]["dataUrl"]))
    _update(paper, latex="new text", metadata={"mainFile": "b.tex"})
    _update(paper, asset_changes=[("a.png", "z.png")])
    _update(paper, metadata={"assets": [_image("y.png"), *images[1:]]})  # an older client renames like this
    _update(paper, assets=[_image("c.png", "CCCC")])
    with pytest.raises(AssetsTooLargeError):
        _update(paper, assets=[_image("d.png")])
    with pytest.raises(AssetsTooLargeError):
        _update(paper, metadata={"assets": [*images, _image("d.png")]})
    _update(paper, asset_changes=[("b.png", None)])
    assert [image["name"] for image in _listed(paper)] == ["y.png", "c.png"]


def test_the_client_knows_the_same_limit():
    client = Path(__file__).parents[2] / "frontend/src/lib/paper-images.ts"
    assert f"MAX_IMAGES_MB = {paper_assets.MAX_TOTAL_MB};" in client.read_text(encoding="utf-8")


def test_images_that_fit_in_a_paper_fit_in_one_request_to_compile():
    text_of_a_thesis = 5 * 1024 * 1024
    assert paper_assets.MAX_TOTAL_CHARS + text_of_a_thesis < MAX_BODY_BYTES
