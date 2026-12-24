"""Exports of a paper in formats other than its LaTeX source (a Word review copy)."""

from __future__ import annotations

import asyncio
import json
import re
import uuid
from typing import Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from src.api.deps import get_current_user, get_db_session
from src.db.models import User
from src.services.docx_export import build_docx, images_from_assets
from src.services.paper_access import PaperAccessError, require_paper
from src.services.paper_assets import load_assets
from src.services.rate_window import RateLimitedError, SlidingWindow
from src.services.snapshot_service import paper_text_files

router = APIRouter(tags=["export"])

EXPORT_TIMEOUT_SEC = 60.0
_EXPORTS_PER_USER = SlidingWindow(limit=10, window_sec=60.0)
_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _read_paper(db: Session, user: User, paper_id: str) -> tuple[str, dict[str, str], str, dict[str, bytes]]:
    """Title, text files, main file and images of a paper this user can read."""
    try:
        pid = uuid.UUID(paper_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid paper id.") from e
    try:
        paper = require_paper(db, user.id, pid, "viewer").paper
    except PaperAccessError as e:
        raise HTTPException(status_code=e.status, detail=e.detail) from e
    files, main = paper_text_files(paper)
    contents = {item["path"]: item["content"] for item in files}
    return paper.title or "", contents, main, images_from_assets(load_assets(db, paper))


def _filename(title: str) -> str:
    slug = re.sub(r"[^\w\- ]+", "", title, flags=re.UNICODE).strip().replace(" ", "-")[:80]
    return f"{slug or 'paper'}-review.docx"


@router.get("/papers/{paper_id}/export/docx")
async def export_docx(
    paper_id: str,
    style: Literal["ieee", "apa", "vancouver"] = Query(default="ieee"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db_session),
):
    """The saved paper as a Word review copy (anyone who can read the paper)."""
    title, contents, main, images = await asyncio.to_thread(_read_paper, db, user, paper_id)
    try:
        _EXPORTS_PER_USER.check(str(user.id))
    except RateLimitedError as e:
        raise HTTPException(status_code=429, detail="Too many exports. Wait a minute and try again.") from e

    try:
        result = await asyncio.wait_for(
            asyncio.to_thread(build_docx, contents, main, images=images, style=style, paper_title=title),
            EXPORT_TIMEOUT_SEC,
        )
    except TimeoutError as e:
        raise HTTPException(status_code=504, detail="The paper took too long to convert.") from e

    name = _filename(title or "paper")
    return Response(
        content=result.data,
        media_type=_DOCX_MIME,
        headers={
            "Content-Disposition": f"attachment; filename=\"paper-review.docx\"; filename*=UTF-8''{quote(name)}",
            # What could not be carried over (missing images, unresolved references), for the UI.
            "X-Export-Warnings": quote(json.dumps(result.warnings[:20], ensure_ascii=False))[:4000],
        },
    )


def reset_export_limits() -> None:
    _EXPORTS_PER_USER.reset()
