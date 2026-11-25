import os
import re
import shutil
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import runtime_settings
from ..db import ChatSession, File, FileVersion, Message, ToolCallLog, Turn, User, Workspace
from ..llm import get_provider
from ..llm.base import LLMError
from ..tools.assets import list_assets
from ..versioning import blank, store
from ..workspaces.service import LOCK, ROOTS, WorkspaceAccess, kind as workspace_kind, local
from ..workspaces.windows_fs import parts
from ..auth import current_user
from .deps import get_db, get_session_or_404, iso
from .files import file_out
from .workspaces import failure, get_workspace, require_local

router = APIRouter(prefix="/api/sessions", tags=["sessions"])

MAX_AUDIO_MB = 10


def _session_out(s: ChatSession, updated_at=None, message_count: int = 0, *, legacy_path=None) -> dict:
    files = [{"id": f.id, "name": f.name, "kind": f.kind} for f in s.files]
    active = s.workspace_file or legacy_path
    paths = list(dict.fromkeys([*(s.workspace_files or []), *([active] if active else [])]))
    files.extend({"id": path, "name": path, "kind": workspace_kind(path)} for path in paths)
    # Tệp làm ảnh xem trước: tệp có phiên bản hiện tại mới nhất (tệp vừa được sửa/tạo)
    primary = max(s.files, key=lambda f: max((v.created_at for v in f.versions if v.number == f.current_version),
                                             default=f.created_at), default=None)
    preview = {"file_id": primary.id, "version": primary.current_version, "kind": primary.kind} if primary else None
    return {"id": s.id, "title": s.title, "created_at": iso(s.created_at),
            "updated_at": iso(updated_at or s.created_at), "kind": workspace_kind(active) if active else primary.kind if primary else None,
            "files": files, "message_count": message_count, "preview": preview, "workspace_id": s.workspace_id,
            "workspace_file": active, "workspace_draft": primary.id if s.workspace_id and primary else None}


class CreateSession(BaseModel):
    workspace_id: str | None = None
    kind: Literal["xlsx", "docx", "pptx"] | None = Field(
        None, description="Bắt đầu với một tệp trống loại này; bỏ trống = phiên không có tệp (để tải tệp lên)")


@router.post("")
def create_session(request: Request, body: CreateSession | None = None, db: Session = Depends(get_db),
                   user: User | None = Depends(current_user)):
    kind = body.kind if body else None
    s = ChatSession(title=blank.DEFAULTS[kind][1] if kind else "Phiên mới", user_id=user.id if user else None)
    if body and body.workspace_id:
        require_local(request)
        workspace = get_workspace(db, body.workspace_id, user)
        s.workspace_id = workspace.id
        access = WorkspaceAccess(workspace.id, owner=True)
        try:
            access.verify()
            if not kind:
                s.title = workspace.display_name
        except OSError as error:
            raise failure(error) from None
    db.add(s)
    db.commit()
    if kind:
        store.create_file(db, s.id, blank.DEFAULTS[kind][0], blank.blank_bytes(kind), source="blank")
        db.refresh(s)
    return _session_out(s)


@router.get("")
def list_sessions(request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Phiên gần đây (mở/sửa gần nhất trước) cho trang chủ."""
    last_msg = dict(db.query(Message.session_id, func.max(Message.created_at)).group_by(Message.session_id).all())
    counts = dict(db.query(Message.session_id, func.count(Message.id))
                  .filter(Message.role == "user").group_by(Message.session_id).all())
    last_ver = dict(db.query(File.session_id, func.max(FileVersion.created_at))
                    .join(FileVersion, FileVersion.file_id == File.id).group_by(File.session_id).all())
    out = []
    q = db.query(ChatSession)
    is_local = local(request)
    for s in (q.filter(ChatSession.user_id == user.id) if user else q).all():
        updated = max([t for t in (s.created_at, last_msg.get(s.id), last_ver.get(s.id)) if t is not None])
        legacy_path = _legacy_workspace_file(s) if is_local and s.workspace_id in ROOTS and not s.workspace_file else None
        out.append(_session_out(s, updated, counts.get(s.id, 0), legacy_path=legacy_path))
    return sorted(out, key=lambda x: x["updated_at"], reverse=True)


def _legacy_workspace_file(session: ChatSession) -> str | None:
    if session.files or session.workspace_files == []:
        return None
    for filename, stem in blank.DEFAULTS.values():
        if not re.fullmatch(rf"{re.escape(stem)}(?: \((?:[2-9]|[1-9][0-9]|100)\))?", session.title):
            continue
        candidate = session.title + Path(filename).suffix
        try:
            with WorkspaceAccess(session.workspace_id, owner=True).open() as (root, _):
                root.identify(candidate)
        except OSError:
            return None
        return candidate
    return None


@router.get("/{session_id}")
def get_session(session_id: str, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    session = get_session_or_404(db, session_id, user)
    connected = session.workspace_id in ROOTS
    legacy_path = _legacy_workspace_file(session) if connected and not session.workspace_file and local(request) else None
    result = _session_out(session, legacy_path=legacy_path)
    if session.workspace_id:
        result["workspace_connected"] = connected
    return result


class OpenWorkspaceFile(BaseModel):
    path: str = Field(min_length=1, max_length=2048)


class SaveWorkspaceDraft(OpenWorkspaceFile):
    close_after_save: bool = False


class RenameFile(OpenWorkspaceFile):
    name: str = Field(min_length=1, max_length=255)


@router.patch("/{session_id}/rename-file")
def rename_file(session_id: str, body: RenameFile, request: Request,
                db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    session = get_session_or_404(db, session_id, user)
    if session.workspace_id:
        require_local(request)
    name = body.name.strip()
    try:
        if parts(name) != [name]:
            raise HTTPException(422, "Tên tệp không được chứa đường dẫn.")
        with LOCK:
            db.refresh(session)
            draft = next((f for f in session.files if f.id == body.path), None)
            if draft is not None:
                store.lock_file(db, draft)
                if not Path(name).stem.strip() or store.kind_of(name) != draft.kind:
                    raise HTTPException(422, "Đuôi tệp phải khớp với định dạng hiện tại.")
                if draft.name != name:
                    before = store.working_path(draft)
                    after = before.with_name(name)
                    if (any(f.id != draft.id and f.name.casefold() == name.casefold() for f in session.files)
                            or (after.exists() and not os.path.samefile(before, after))):
                        raise FileExistsError()
                    draft.name = name
                    db.flush()
                    before.rename(after)
                    try:
                        db.commit()
                    except Exception:
                        after.rename(before)
                        raise
                return _session_out(session)

            path = body.path
            active = session.workspace_file or (_legacy_workspace_file(session) if session.workspace_id else None)
            if not session.workspace_id or path not in [*(session.workspace_files or []), active]:
                raise HTTPException(404, "Không tìm thấy tệp trong phiên này")
            *folders, old_name = parts(path)
            if not Path(name).stem.strip() or workspace_kind(name) != workspace_kind(old_name):
                raise HTTPException(422, "Đuôi tệp phải khớp với định dạng hiện tại.")
            if old_name == name:
                return _session_out(session, legacy_path=active)
            new_path = "/".join([*folders, name])
            with WorkspaceAccess(session.workspace_id, owner=True).open() as (root, _):
                related = db.query(ChatSession).filter_by(workspace_id=session.workspace_id).all()
                for item in related:
                    current = active if item.id == session.id else item.workspace_file
                    if not current and item.workspace_files is None and item.title == Path(old_name).stem:
                        current = _legacy_workspace_file(item)
                    paths = item.workspace_files or []
                    if path.casefold() not in {p.casefold() for p in [*paths, current or ""]}:
                        continue
                    item.workspace_files = list(dict.fromkeys(
                        new_path if p.casefold() == path.casefold() else p for p in [*paths, *([current] if current else [])]
                    ))
                    if current and current.casefold() == path.casefold():
                        item.workspace_file = new_path
                db.flush()
                root.rename_file(path, name)
                try:
                    db.commit()
                except Exception:
                    root.rename_file(new_path, old_name)
                    raise
            return _session_out(session)
    except FileExistsError:
        raise HTTPException(409, "Tệp đã tồn tại. Hãy chọn tên khác.") from None
    except OSError as error:
        raise failure(error) from None


@router.post("/{session_id}/save-workspace-draft")
def save_workspace_draft(session_id: str, body: SaveWorkspaceDraft, request: Request,
                         db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    require_local(request)
    session = get_session_or_404(db, session_id, user)
    if not session.workspace_id:
        raise HTTPException(404, "Không tìm thấy workspace")
    access = WorkspaceAccess(session.workspace_id, owner=True)
    try:
        path = "/".join(parts(body.path))
        with LOCK:
            db.refresh(session)
            draft = next(iter(session.files), None)
            if draft is None:
                if session.workspace_file == path:
                    return _session_out(session)
                raise HTTPException(409, "Phiên không còn bản nháp")
            if workspace_kind(path) != draft.kind:
                raise HTTPException(422, "Đuôi tệp phải khớp với định dạng bản nháp")
            store.lock_file(db, draft)
            access.create(path, store.working_path(draft).read_bytes())
            if not body.close_after_save:
                session.workspace_file = path
                session.workspace_files = list(dict.fromkeys([*(session.workspace_files or []), path]))[-100:]
            elif session.workspace_files is None:
                session.workspace_files = []
            session.title = Path(path).stem
            db.delete(draft)
            db.commit()
            db.refresh(session)
            return _session_out(session)
    except FileExistsError:
        raise HTTPException(409, "Tệp đã tồn tại. Hãy chọn tên khác.") from None
    except OSError as error:
        raise failure(error) from None


@router.post("/{session_id}/close-workspace-file")
def close_workspace_file(session_id: str, body: OpenWorkspaceFile, request: Request,
                         db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    require_local(request)
    session = get_session_or_404(db, session_id, user)
    if not session.workspace_id:
        raise HTTPException(404, "Không tìm thấy workspace")
    with LOCK:
        db.refresh(session)
        active = session.workspace_file or _legacy_workspace_file(session)
        paths = list(dict.fromkeys([*(session.workspace_files or []), *([active] if active else [])]))
        draft = next((file for file in session.files if file.id == body.path), None)
        if draft is not None:
            store.lock_file(db, draft)
            db.delete(draft)
        remaining = [path for path in paths if path != body.path]
        if active == body.path:
            active = remaining[min(paths.index(body.path), len(remaining) - 1)] if remaining else None
        session.workspace_files = remaining
        session.workspace_file = active
        db.commit()
        db.expire(session, ["files"])
        return _session_out(session)


@router.put("/{session_id}/workspace-file", status_code=204)
def open_workspace_file(session_id: str, body: OpenWorkspaceFile, request: Request,
                        db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    require_local(request)
    session = get_session_or_404(db, session_id, user)
    if not session.workspace_id or workspace_kind(body.path) not in blank.DEFAULTS:
        raise HTTPException(415, "Tệp không hỗ trợ xem trước trong workspace")
    try:
        with WorkspaceAccess(session.workspace_id, owner=True).open() as (root, _):
            root.identify(body.path)
            link_workspace_files(db, session, [body.path])
    except OSError as error:
        raise failure(error) from None


def link_workspace_files(db, session, paths):
    with LOCK:
        db.refresh(session)
        existing = [*(session.workspace_files or []), *([session.workspace_file] if session.workspace_file else [])]
        session.workspace_files = list(dict.fromkeys([*existing, *paths]))[-100:]
        session.workspace_file = paths[-1]
        db.commit()


class RenameSession(BaseModel):
    title: str = Field(min_length=1, max_length=200)


@router.patch("/{session_id}")
def rename_session(session_id: str, body: RenameSession, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    s = get_session_or_404(db, session_id, user)
    s.title = body.title.strip() or s.title
    db.commit()
    return _session_out(s)


@router.delete("/{session_id}", status_code=204)
def delete_session(session_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Xoá phiên cùng toàn bộ tệp, phiên bản, ảnh và lịch sử hội thoại. Không hoàn tác được."""
    s = get_session_or_404(db, session_id, user)
    for model in (Message, Turn, ToolCallLog):
        db.query(model).filter_by(session_id=session_id).delete()
    for f in list(s.files):
        db.delete(f)  # kéo theo file_versions (cascade)
    db.delete(s)
    db.commit()
    shutil.rmtree(store.session_dir(session_id), ignore_errors=True)


@router.get("/{session_id}/messages")
def list_messages(session_id: str, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Lịch sử để hiển thị: tin nhắn chữ, nhật ký bước công cụ theo lượt và trạng thái hoàn tác lượt gần nhất."""
    s = get_session_or_404(db, session_id, user)
    if s.workspace_id:
        require_local(request)
    logs = (
        db.query(ToolCallLog)
        .filter_by(session_id=session_id)
        .order_by(ToolCallLog.created_at, ToolCallLog.id)
        .all()
    )
    tools_by_turn: dict[str, list[dict]] = {}
    for row in logs:
        if not row.turn_id:
            continue
        tools_by_turn.setdefault(row.turn_id, []).append({
            "id": row.id,
            "name": row.name,
            "args": row.args or {},
            "ok": bool(row.ok),
            "result": row.result or {},
        })

    can_undo_turn_id: str | None = None
    if s.workspace_id:
        if s.workspace_id in ROOTS:
            can_undo_turn_id = WorkspaceAccess(s.workspace_id, owner=True).can_undo_turn(db, session_id)
    else:
        latest_version = (
            db.query(FileVersion)
            .join(File, FileVersion.file_id == File.id)
            .filter(
                File.session_id == session_id,
                FileVersion.turn_id.isnot(None),
                FileVersion.source != "upload",
                FileVersion.number == File.current_version,
            )
            .order_by(FileVersion.created_at.desc())
            .first()
        )
        if latest_version and any(v.number < latest_version.number for v in latest_version.file.versions):
            can_undo_turn_id = latest_version.turn_id

    visible = [m for m in s.messages if m.role in ("user", "model") and m.text]
    last_model_idx: dict[str, int] = {}
    for idx, m in enumerate(visible):
        if m.role == "model" and m.turn_id:
            last_model_idx[m.turn_id] = idx

    out = []
    for idx, m in enumerate(visible):
        is_last_model = m.role == "model" and bool(m.turn_id) and last_model_idx.get(m.turn_id) == idx
        out.append({
            "id": m.id,
            "role": m.role,
            "text": m.text,
            "turn_id": m.turn_id,
            "created_at": iso(m.created_at),
            "sources": m.sources or [],
            "tools": tools_by_turn.get(m.turn_id, []) if is_last_model and m.turn_id else [],
            "can_undo": bool(is_last_model and m.turn_id and m.turn_id == can_undo_turn_id),
        })
    return out


@router.post("/{session_id}/undo-last")
def undo_last_request(session_id: str, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Hoàn tác mọi thay đổi tệp của yêu cầu gần nhất (một nhấp)."""
    session = get_session_or_404(db, session_id, user)
    if session.workspace_id:
        require_local(request)
        try:
            WorkspaceAccess(session.workspace_id, owner=True).undo_request(db, session_id)
        except OSError as error:
            raise failure(error) from None
        return []
    files = store.undo_turn(db, session_id)
    if not files:
        raise HTTPException(409, "Không có yêu cầu nào đã sửa tệp để hoàn tác")
    return [file_out(f) for f in files]


@router.get("/{session_id}/turns")
def list_turns(session_id: str, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Chỉ số kỹ thuật từng yêu cầu (độ trễ, số bước, token, lỗi) — phục vụ đánh giá mục 8.3."""
    if get_session_or_404(db, session_id, user).workspace_id:
        require_local(request)
    turns = db.query(Turn).filter_by(session_id=session_id).order_by(Turn.created_at)
    return [{c.name: (iso(v) if c.name == "created_at" else v) for c in Turn.__table__.columns
             for v in [getattr(t, c.name)]} for t in turns]


def _session_assets_dir(db: Session, session: ChatSession, request: Request) -> Path:
    base = store.assets_dir(session.id)
    if not session.workspace_id:
        return base
    require_local(request)
    workspace = db.get(Workspace, session.workspace_id)
    if workspace is None:
        raise HTTPException(404, "Workspace không tồn tại")
    return base / f"workspace-{workspace.epoch}"


@router.get("/{session_id}/assets")
def assets(session_id: str, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    s = get_session_or_404(db, session_id, user)
    return list_assets(_session_assets_dir(db, s, request))


@router.get("/{session_id}/assets/{name}")
def asset(session_id: str, name: str, request: Request, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    s = get_session_or_404(db, session_id, user)
    adir = _session_assets_dir(db, s, request)
    if name not in list_assets(adir):
        raise HTTPException(404, "Không có ảnh này")
    return FileResponse(adir / name)


@router.post("/{session_id}/transcribe")
async def transcribe(session_id: str, audio: UploadFile, request: Request,
                     db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Giọng nói → văn bản (dự phòng khi trình duyệt không có Web Speech API).
    Frontend hiển thị văn bản cho người dùng sửa, KHÔNG tự gửi."""
    if get_session_or_404(db, session_id, user).workspace_id:
        require_local(request)
    data = await audio.read()
    if len(data) > MAX_AUDIO_MB * 1024 * 1024:
        raise HTTPException(413, f"Ghi âm vượt quá {MAX_AUDIO_MB} MB")
    mime = (audio.content_type or "audio/webm").split(";")[0]
    try:
        return {"text": await get_provider(runtime_settings.load(db)).transcribe(data, mime)}
    except LLMError as e:
        raise HTTPException(502, str(e))
