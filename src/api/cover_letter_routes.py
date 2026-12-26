"""What the cover letter needs from the server: the paper's title and abstract, and a Word file."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response

from src.api.deps import get_current_user
from src.db.models import User
from src.models.cover_letter_schemas import CoverLetterDocxRequest, CoverLetterFacts, CoverLetterFactsRequest
from src.services.cover_letter import letter_docx
from src.services.rate_window import RateLimitedError, SlidingWindow
from src.services.research.manuscript import extract_manuscript

router = APIRouter(prefix="/cover-letter", tags=["cover-letter"])

_CALLS_PER_USER = SlidingWindow(limit=30, window_sec=60.0)
_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _check_rate(user: User) -> None:
    try:
        _CALLS_PER_USER.check(str(user.id))
    except RateLimitedError as e:
        raise HTTPException(status_code=429, detail="Too many requests. Wait a minute and try again.") from e


# Plain functions, not coroutines: reading LaTeX and writing a .docx hold the thread they run in.
@router.post("/facts", response_model=CoverLetterFacts)
def read_facts(body: CoverLetterFactsRequest, user: User = Depends(get_current_user)):
    """Title and abstract of the text in the editor, saved or not."""
    _check_rate(user)
    manuscript = extract_manuscript(body.latex_content)
    return CoverLetterFacts(title=manuscript.title, abstract=manuscript.abstract)


@router.post("/docx")
def write_docx(body: CoverLetterDocxRequest, user: User = Depends(get_current_user)):
    """The letter as the author sees it, in a Word file."""
    _check_rate(user)
    return Response(
        content=letter_docx(body.text),
        media_type=_DOCX_MIME,
        headers={"Content-Disposition": 'attachment; filename="cover-letter.docx"'},
    )
