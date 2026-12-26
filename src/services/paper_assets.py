"""The uploaded images of a paper (figures, and other files that are not text it edits).

They have a table of their own, ``paper_assets``. They used to sit in ``papers.metadata`` as base64, where
every save of the text or of a chat read and rewrote all of them. The API still shows them as
``metadata.assets``, so this module is the only place that knows where they are:

- ``merge_metadata`` is the one way to write a paper's metadata. It never leaves an image in there, so a
  paper an older version saved gives up its images the first time anything is written to it;
- ``load_assets`` reads both places, so nothing is missing before that happens, or while an older version
  still runs next to this one.

Both expect the caller to hold the paper's row (``for_update``) when it was already saved: two saves moving
the same images at once would collide.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, defer, load_only

from src.db.models import Paper, PaperAsset

ASSETS_KEY = "assets"
MAX_NAME = 512
# 40 MB of files, which base64 makes a third longer. /compile takes all of a paper's images in one request
# (``MAX_BODY_BYTES``, 64 MB), so a paper with many more could never be compiled.
MAX_TOTAL_MB = 40
MAX_TOTAL_CHARS = MAX_TOTAL_MB * 1024 * 1024 * 4 // 3


def _data(entry: dict) -> Any:
    return entry.get("dataUrl") or entry.get("data_url")


def _is_image(entry: Any) -> bool:
    """Whether a list entry can be a row. What cannot (no name, no data) is left as it is."""
    if not isinstance(entry, dict) or not isinstance(entry.get("name"), str) or not isinstance(_data(entry), str):
        return False
    return 0 < len(entry["name"].strip()) and len(entry["name"]) <= MAX_NAME


def _left_in_metadata(paper: Paper) -> list:
    entries = (paper.metadata_ or {}).get(ASSETS_KEY)
    return entries if isinstance(entries, list) else []


def _clean_name(name: Any) -> str:
    """The same rule as the client's ``normalizeAssetName``."""
    return str(name or "").replace("\\", "/").removeprefix("./").strip()


def load_assets(db: Session, paper: Paper) -> list[dict]:
    """The paper's images as the API shows them: ``[{name, mimeType, dataUrl}]``."""
    rows = db.execute(
        select(PaperAsset.name, PaperAsset.mime_type, PaperAsset.data_url)
        .where(PaperAsset.paper_id == paper.id)
        .order_by(PaperAsset.position)
    )
    left = _left_in_metadata(paper)
    newer = {entry["name"] for entry in left if _is_image(entry)}
    return [
        {"name": name, **({"mimeType": mime_type} if mime_type else {}), "dataUrl": data_url}
        for name, mime_type, data_url in rows
        if name not in newer
    ] + left


class AssetsTooLargeError(Exception):
    """The paper's images would take more than ``MAX_TOTAL_CHARS`` together."""


def _stored_chars(db: Session, paper: Paper) -> int:
    # Postgres knows the bytes of a long value without reading it, but not its characters. Base64 has as
    # many of one as of the other.
    length = func.octet_length if db.get_bind().dialect.name == "postgresql" else func.length
    total = select(func.coalesce(func.sum(length(PaperAsset.data_url)), 0)).where(PaperAsset.paper_id == paper.id)
    return int(db.scalar(total) or 0)


def _refuse_growth(db: Session, paper: Paper, before: int) -> None:
    """A paper that is over the limit already (they had none) can still change, but not grow."""
    if _stored_chars(db, paper) > max(before, MAX_TOTAL_CHARS):
        raise AssetsTooLargeError


def merge_metadata(db: Session, paper: Paper, changes: dict) -> None:
    """Write ``changes`` over the paper's metadata. ``changes["assets"]``, when given, is the whole new
    list of images (how one is renamed or deleted)."""
    if ASSETS_KEY in changes:
        left = sum(len(_data(entry)) for entry in _left_in_metadata(paper) if _is_image(entry))
        before = _stored_chars(db, paper) + left
        _write_metadata(db, paper, changes)
        _refuse_growth(db, paper, before)
    else:
        _write_metadata(db, paper, changes)


def _write_metadata(db: Session, paper: Paper, changes: dict) -> None:
    metadata = {**(paper.metadata_ or {}), **changes}
    entries = metadata.pop(ASSETS_KEY, None)
    if ASSETS_KEY in changes:
        db.execute(delete(PaperAsset).where(PaperAsset.paper_id == paper.id))
    if isinstance(entries, list):
        other = [entry for entry in entries if not _is_image(entry)]
        if other:
            metadata[ASSETS_KEY] = other
        _store(db, paper, [entry for entry in entries if _is_image(entry)])
    paper.metadata_ = metadata


def add_assets(db: Session, paper: Paper, uploads: list[dict]) -> None:
    """Add uploaded images; one with a name the paper already has, in any letter case, replaces it."""
    merge_metadata(db, paper, {})  # an older paper's images first, or the replaced one would stay in there
    before = _stored_chars(db, paper)
    images = [{**upload, "name": _clean_name(upload.get("name"))} for upload in uploads]
    _store(db, paper, [image for image in images if _is_image(image)], any_case=True)
    _refuse_growth(db, paper, before)


class AssetNameTakenError(Exception):
    """An image would get the name of another one."""


def change_assets(db: Session, paper: Paper, changes: Iterable[tuple[str, str | None]]) -> None:
    """Rename (``(name, new name)``) or delete (``(name, None)``) images, in order. An image the paper does
    not have is passed over: someone else may have deleted it."""
    merge_metadata(db, paper, {})  # an older paper's images first, as above
    columns = load_only(PaperAsset.name)
    rows = {
        _clean_name(row.name): row
        for row in db.scalars(select(PaperAsset).options(columns).where(PaperAsset.paper_id == paper.id))
    }
    for name, new_name in changes:
        row = rows.pop(_clean_name(name), None)
        if row is None:
            continue
        if new_name is None:
            db.delete(row)
        else:
            row.name = _clean_name(new_name)
            if not row.name or any(row.name.lower() == other.lower() for other in rows):
                raise AssetNameTakenError
            rows[row.name] = row
        db.flush()  # one at a time: a name may be given up by one image and taken by the next


def _store(db: Session, paper: Paper, images: list[dict], *, any_case: bool = False) -> None:
    if not images:
        return
    rows = list(
        db.scalars(
            select(PaperAsset)
            .options(defer(PaperAsset.data_url))
            .where(PaperAsset.paper_id == paper.id)
            .order_by(PaperAsset.position)
        )
    )
    for image in images:
        name = image["name"]
        row = next((row for row in rows if row.name == name), None)
        if row is None and any_case:
            row = next((row for row in rows if _clean_name(row.name).lower() == name.lower()), None)
        if row is None:
            row = PaperAsset(paper=paper, position=rows[-1].position + 1 if rows else 0)
            db.add(row)
            rows.append(row)
        mime_type = image.get("mimeType") or image.get("mime_type")
        row.name = name
        row.mime_type = mime_type if isinstance(mime_type, str) else None
        row.data_url = _data(image)
    db.flush()
