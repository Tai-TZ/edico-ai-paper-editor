from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from src.api.deps import DB_SESSION, get_current_user
from src.api.prefer import MINIMAL_HEADERS, prefers_minimal
from src.db.models import Paper, User
from src.models.schemas import PaperCreate, PaperResponse, PaperSaved, PaperSummary, PaperUpdate
from src.services.collab_room import is_live
from src.services.paper_access import (
    RANK,
    PaperAccess,
    PaperAccessError,
    Role,
    has_collaborators,
    require_paper,
    shared_papers,
)
from src.services.paper_assets import AssetNameTakenError, load_assets
from src.services.paper_service import (
    MainFileRemovedError,
    PaperVersionConflictError,
    apply_paper_update,
    create_paper,
    delete_paper,
    list_papers,
)

router = APIRouter(prefix="/papers", tags=["papers"])

# Metadata a collaborator below editor may still save: their own Dico chat (design D3, §7.3).
CHAT_KEY = "chat_threads"
CHATS_BY_USER_KEY = "chat_threads_by_user"
# Never written through PATCH: the share link has its own owner-only routes, and other people's
# chats are kept per user server-side.
PROTECTED_KEYS = frozenset({"share", CHATS_BY_USER_KEY})
# The letter to the editor (frontend lib/cover-letter.ts): between the authors and the journal.
COVER_LETTER_KEY = "cover_letter"


def _paper_id(paper_id: str) -> uuid.UUID:
    try:
        return uuid.UUID(paper_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="Invalid paper id.") from e


def _require(db: Session, user: User, paper_id: str, minimum: Role, **load: bool) -> PaperAccess:
    try:
        return require_paper(db, user.id, _paper_id(paper_id), minimum, **load)
    except PaperAccessError as e:
        raise HTTPException(status_code=e.status, detail=e.detail) from e


def _to_summary(paper: Paper, role: Role = "owner", owner_name: str = "") -> PaperSummary:
    return PaperSummary(
        id=str(paper.id),
        name=paper.title,
        created_at=paper.created_at,
        updated_at=paper.updated_at,
        role=role,
        owner_name=owner_name,
    )


def visible_metadata(metadata: dict, role: Role, user_id: uuid.UUID) -> dict:
    """The metadata this user sees: their own chat threads, the share token only for the owner, the
    cover letter only for people who write the paper."""
    visible = {k: v for k, v in metadata.items() if k != CHATS_BY_USER_KEY}
    if role != "owner":
        visible.pop("share", None)
        by_user = metadata.get(CHATS_BY_USER_KEY)
        own = by_user.get(str(user_id)) if isinstance(by_user, dict) else None
        visible[CHAT_KEY] = own if isinstance(own, list) else []
    if RANK[role] < RANK["editor"]:
        visible.pop(COVER_LETTER_KEY, None)
    return visible


def _to_response(db: Session, paper: Paper, role: Role, user_id: uuid.UUID) -> PaperResponse:
    return PaperResponse(
        id=str(paper.id),
        name=paper.title,
        latex=paper.raw_latex,
        metadata={**visible_metadata(paper.metadata_ or {}, role, user_id), "assets": load_assets(db, paper)},
        created_at=paper.created_at,
        updated_at=paper.updated_at,
        role=role,
        version=paper.version or 0,
        shared=has_collaborators(db, paper.id),
    )


@router.get("", response_model=list[PaperSummary])
def list_user_papers(
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    owned = [_to_summary(paper) for paper in list_papers(db, user.id)]
    shared = []
    for paper, role in shared_papers(db, user.id):
        owner = db.get(User, paper.user_id) if paper.user_id else None
        shared.append(_to_summary(paper, role, owner.full_name if owner else ""))
    return owned + shared


@router.post("", response_model=PaperResponse, status_code=201)
def create_user_paper(
    body: PaperCreate,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    metadata = {key: value for key, value in (body.metadata or {}).items() if key not in PROTECTED_KEYS}
    paper = create_paper(db, user.id, name=body.name, latex=body.latex, metadata=metadata)
    return _to_response(db, paper, "owner", user.id)


@router.get("/{paper_id}", response_model=PaperResponse)
def get_user_paper(
    paper_id: str,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    access = _require(db, user, paper_id, "viewer")
    return _to_response(db, access.paper, access.role, user.id)


@router.patch("/{paper_id}", response_model=PaperResponse | PaperSaved)
def update_user_paper(
    paper_id: str,
    body: PaperUpdate,
    response: Response,
    minimal: bool = Depends(prefers_minimal),
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    access = _require(db, user, paper_id, "viewer", for_update=True)
    role = access.role
    metadata = {k: v for k, v in (body.metadata or {}).items() if k not in PROTECTED_KEYS}
    chat = metadata.pop(CHAT_KEY, None) if CHAT_KEY in metadata else None
    has_chat = body.metadata is not None and CHAT_KEY in (body.metadata or {})

    if body.name is not None and role != "owner":
        raise HTTPException(status_code=403, detail="Only the owner can rename the paper.")
    writes_text = body.latex is not None or bool(metadata.get("files")) or bool(body.removed_files)
    writes_content = writes_text or bool(metadata) or bool(body.assets) or bool(body.asset_changes)
    if writes_content and RANK[role] < RANK["editor"]:
        raise HTTPException(status_code=403, detail="Your role on this paper does not allow editing.")
    if has_chat and RANK[role] < RANK["commenter"]:
        raise HTTPException(status_code=403, detail="Your role on this paper does not allow chatting.")

    if has_chat:
        if role == "owner":
            metadata[CHAT_KEY] = chat
        else:  # a collaborator's own threads, never mixed with anyone else's
            by_user = dict((access.paper.metadata_ or {}).get(CHATS_BY_USER_KEY) or {})
            by_user[str(user.id)] = chat if isinstance(chat, list) else []
            metadata[CHATS_BY_USER_KEY] = by_user

    if writes_text and is_live(access.paper.id):
        # The text is being edited live: the room writes it back. A REST save would overwrite it.
        raise HTTPException(
            status_code=409, detail={"code": "paper_live", "current_version": access.paper.version or 0}
        )
    try:
        paper = apply_paper_update(
            db,
            access.paper,
            name=body.name,
            latex=body.latex,
            metadata=metadata if (metadata or body.metadata is not None) else None,
            assets=[asset.model_dump(by_alias=True) for asset in body.assets] or None,
            removed_files=body.removed_files,
            asset_changes=[(change.name, change.new_name) for change in body.asset_changes],
            expected_version=body.expected_version,
        )
    except PaperVersionConflictError as e:
        raise HTTPException(
            status_code=409,
            detail={"code": "paper_version_conflict", "current_version": e.current},
        ) from e
    except MainFileRemovedError as e:
        raise HTTPException(status_code=422, detail={"code": "main_file_removed"}) from e
    except AssetNameTakenError as e:
        raise HTTPException(status_code=409, detail={"code": "asset_name_taken"}) from e
    if not minimal:
        return _to_response(db, paper, role, user.id)
    response.headers.update(MINIMAL_HEADERS)
    return PaperSaved(
        id=str(paper.id),
        version=paper.version or 0,
        shared=has_collaborators(db, paper.id),
        updated_at=paper.updated_at,
    )


@router.delete("/{paper_id}", status_code=204)
def delete_user_paper(
    paper_id: str,
    user: User = Depends(get_current_user),
    db: Session = DB_SESSION,
):
    access = _require(db, user, paper_id, "viewer", light=True)
    if access.role != "owner":
        raise HTTPException(status_code=403, detail="Only the owner can delete the paper.")
    if not delete_paper(db, user.id, access.paper.id):
        raise HTTPException(status_code=404, detail="Paper not found.")
