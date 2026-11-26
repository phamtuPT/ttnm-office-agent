import hashlib
import io
import logging
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from docx import Document

from ..auth import current_user
from ..config import get_settings
from ..db import Workspace
from ..preview import render, thumbnail
from ..tools.registry import REGISTRY, ToolCtx, ToolError
from ..tools.word import document_comments, document_equations, resolve_suggestion, reviewable_suggestions
from ..workspaces import bridge, managed_fs, manual, service, windows_fs
from .deps import get_db

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])
PREVIEW_LOCK = Lock()
log = logging.getLogger(__name__)


def require_local(request):
    if not service.local(request):
        raise HTTPException(404, "Workspace chỉ khả dụng khi chạy cục bộ")


def get_workspace(db, workspace_id, user):
    workspace = db.get(Workspace, workspace_id)
    if workspace is None or workspace.user_id != (user.id if user else None):
        raise HTTPException(404, "Không tìm thấy workspace")
    return workspace


def output(workspace):
    return {"id": workspace.id, "display_name": workspace.display_name,
            "connected": workspace.id in service.ROOTS}


@router.get("/capability")
def capability(request: Request):
    return {"enabled": service.local(request)}


@router.get("")
def recent(request: Request, cursor: int = 0, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    query = db.query(Workspace).filter_by(user_id=user.id if user else None, archived=False)
    if bridge.enabled() or os.name == "nt":
        query = query.filter(~Workspace.root_id.startswith(managed_fs.PREFIX))
    elif managed_fs.enabled():
        query = query.filter(Workspace.root_id.startswith(managed_fs.PREFIX))
    rows = query.order_by(Workspace.display_name, Workspace.id).offset(max(0, cursor)).limit(51).all()
    return {"workspaces": [output(r) for r in rows[:50]], "next_cursor": cursor + 50 if len(rows) > 50 else None}


class Connect(BaseModel):
    workspace_id: str | None = None
    name: str | None = Field(None, max_length=120)


class RenameWorkspace(BaseModel):
    name: str = Field(min_length=1, max_length=255)


def verify_root(db, root, owner_id):
    if not isinstance(root, managed_fs.ManagedRoot):
        private_dir = get_settings().storage_dir.resolve()
        if root.path == private_dir or root.path in private_dir.parents or private_dir in root.path.parents:
            raise HTTPException(409, "Chọn thư mục nằm ngoài kho riêng của ứng dụng")
    for other in db.query(Workspace).filter(
        Workspace.root_id != root.id, Workspace.user_id.is_distinct_from(owner_id),
    ):
        if other.root_id in root.ancestors or root.id in other.ancestors:
            raise HTTPException(409, "Thư mục này chồng lấn với workspace của tài khoản khác.")


def attach_root(db, workspace, root):
    verify_root(db, root, workspace.user_id)
    workspace.ancestors = root.ancestors
    workspace.root_path = str(root.path)
    workspace.display_name = workspace.display_name or root.path.name
    workspace.archived = False
    old = service.ROOTS.get(workspace.id)
    if workspace.id:
        service.change_epoch(workspace)
    db.commit()
    if old:
        old.close()
        service.cancel_turns(workspace.id)
    service.ROOTS[workspace.id] = root
    return output(workspace)


@router.post("")
def connect(body: Connect, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    expected = get_workspace(db, body.workspace_id, user) if body.workspace_id else None
    if not service.PICKER.acquire(blocking=False):
        raise HTTPException(409, "Đang mở hộp thoại chọn thư mục")
    try:
        if bridge.enabled():
            descriptor = bridge.request("pick")
            root = bridge.RemoteRoot(descriptor) if descriptor else None
        elif managed_fs.enabled():
            root = managed_fs.create_workspace(body.name)
        else:
            path = windows_fs.pick()
            root = windows_fs.connect(path) if path else None
        if root is None:
            return Response(status_code=204)
    except ConnectionError as error:
        raise HTTPException(503, str(error)) from error
    except (PermissionError, OSError) as error:
        raise HTTPException(409, str(error) or "Không mở được thư mục cục bộ trên ổ NTFS") from error
    except Exception:
        raise HTTPException(409, "Không mở được thư mục cục bộ trên ổ NTFS") from None
    finally:
        service.PICKER.release()
    with service.LOCK:
        try:
            if expected and expected.root_id != root.id:
                raise HTTPException(409, "Hãy chọn lại đúng thư mục của workspace này")
            saved = db.query(Workspace).filter_by(root_id=root.id).one_or_none()
            if saved:
                saved = get_workspace(db, saved.id, user)
            else:
                saved = Workspace(root_id=root.id, display_name=root.path.name,
                                  user_id=user.id if user else None, ancestors=root.ancestors,
                                  rules={"": {"path": "", "file_id": root.id, "denied": ["delete"], "directory": True}})
                db.add(saved)
            return attach_root(db, saved, root)
        finally:
            if not any(candidate is root for candidate in service.ROOTS.values()):
                root.close()


@router.post("/{workspace_id}/connection")
def reconnect(workspace_id: str, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    with service.LOCK:
        workspace = get_workspace(db, workspace_id, user)
        if workspace.archived:
            raise HTTPException(409, "Workspace đã được gỡ khỏi danh sách. Dùng dấu + để chọn lại thư mục.")
        if workspace.id in service.ROOTS:
            return output(workspace)
        try:
            if bridge.enabled():
                if managed_fs.is_managed(workspace.root_id):
                    raise HTTPException(409, "Workspace này chỉ dùng trong chế độ Docker nội bộ. Dùng dấu + để chọn thư mục Windows.")
                op = "connect" if workspace.root_path else "connect_id"
                root = bridge.RemoteRoot(bridge.request(op, [workspace.root_path or workspace.root_id]))
            elif managed_fs.enabled() or managed_fs.is_managed(workspace.root_id):
                root = managed_fs.connect(workspace.root_path)
            else:
                root = (windows_fs.connect(workspace.root_path) if workspace.root_path
                    else windows_fs.connect_by_identity(workspace.root_id))
        except HTTPException:
            raise
        except OSError:
            raise HTTPException(409, "Không truy cập được thư mục đã lưu. Nếu đã di chuyển thư mục, hãy mở vị trí mới bằng dấu +.") from None
        try:
            if root.id != workspace.root_id:
                raise HTTPException(409, "Thư mục ở vị trí đã lưu đã được thay thế. Dùng dấu + để cấp quyền cho thư mục mới.")
            return attach_root(db, workspace, root)
        finally:
            if service.ROOTS.get(workspace.id) is not root:
                root.close()


def detach_root(db, workspace):
    service.change_epoch(workspace)
    db.commit()
    root = service.ROOTS.pop(workspace.id, None)
    service.cancel_turns(workspace.id)
    if root:
        root.close()


@router.delete("/{workspace_id}/connection")
def disconnect(workspace_id: str, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    with service.LOCK:
        workspace = get_workspace(db, workspace_id, user)
        detach_root(db, workspace)
        return output(workspace)


@router.patch("/{workspace_id}")
def rename_workspace(workspace_id: str, body: RenameWorkspace, request: Request,
                     db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Tên workspace không được để trống.")
    with service.LOCK:
        workspace = get_workspace(db, workspace_id, user)
        if workspace.archived:
            raise HTTPException(404, "Không tìm thấy workspace")
        workspace.display_name = name
        db.commit()
        return output(workspace)


@router.delete("/{workspace_id}", status_code=204)
def forget(workspace_id: str, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    with service.LOCK:
        workspace = get_workspace(db, workspace_id, user)
        if not workspace.archived:
            workspace.archived = True
            detach_root(db, workspace)
    return Response(status_code=204)


def failure(error):
    win = getattr(error, "winerror", None)
    if win in (32, 33):
        return HTTPException(409, "Tệp đang được ứng dụng khác mở")
    if isinstance(error, FileNotFoundError):
        return HTTPException(404, "Không tìm thấy tệp hoặc thư mục trong workspace")
    message = str(error) if win is None and error.filename is None else "Không thể truy cập tệp trong workspace"
    return HTTPException(409, message)


@router.get("/{workspace_id}/entries")
def entries(workspace_id: str, request: Request, directory: str = "", cursor: int = 0,
            db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    try:
        return {**output(workspace), **service.WorkspaceAccess(workspace.id, owner=True).entries(
            directory, offset=max(0, cursor))}
    except OSError as error:
        raise failure(error) from None


@router.get("/{workspace_id}/file-rules")
def rules(workspace_id: str, request: Request, cursor: int = 0, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    start = max(0, cursor)
    items = [r for r in workspace.rules.values() if r.get("directory") or service.kind(r["path"]) in service.WORKSPACE_FORMATS]
    return {"rules": [{"path": r["path"], "denied": r["denied"], **({"directory": True} if r.get("directory") else {})}
                      for r in items[start:start + 100]],
            "next_cursor": start + 100 if len(items) > start + 100 else None}


def inspect_rule_target(root, path, directory):
    windows_fs.parts(path, directory=directory)
    if not directory:
        service.require_workspace_format(path)
    try:
        return root.identify(path, directory, missing_ok=not directory)
    except FileNotFoundError:
        if directory:
            raise
        return None, []


@router.get("/{workspace_id}/file-rules/effective")
def effective_rule(workspace_id: str, request: Request, path: str, directory: bool = False,
                   db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    with service.LOCK:
        workspace = get_workspace(db, workspace_id, user)
        root = service.ROOTS.get(workspace.id)
        if root is None:
            raise HTTPException(409, "Workspace chưa kết nối")
        try:
            target_id, ancestors = inspect_rule_target(root, path, directory)
        except OSError as error:
            raise failure(error) from None
        return service.policy(workspace.rules, path, target_id, ancestors, directory)


class Rule(BaseModel):
    relative_path: str = Field(max_length=2048)
    directory: bool = False
    denied: set[Literal["read", "edit", "delete", "create"]]


@router.put("/{workspace_id}/file-rules")
def put_rule(workspace_id: str, body: Rule, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    with service.LOCK:
        workspace = get_workspace(db, workspace_id, user)
        root = service.ROOTS.get(workspace.id)
        if root is None:
            raise HTTPException(409, "Workspace chưa kết nối")
        path = body.relative_path
        try:
            target_id, ancestors = inspect_rule_target(root, path, body.directory)
        except OSError as error:
            raise failure(error) from None
        updated = dict(workspace.rules)
        matched, _ = service.matching_rules(updated, path, target_id, ancestors, body.directory)
        for key, _ in matched:
            updated.pop(key)
        if body.denied:
            if target_id is None and matched:
                target_id = matched[0][1]["file_id"]
            updated[path.upper()] = {"path": path, "file_id": target_id, "denied": sorted(body.denied),
                                     "directory": body.directory}
        if updated != workspace.rules:
            workspace.rules = updated
            service.change_epoch(workspace)
            db.commit()
            service.cancel_turns(workspace.id)
        return {"ok": True}


def _read_workspace_version(workspace_id: str, path: str, *, revision: str | None = None,
                            snapshot: str | None = None, conflict_message: str) -> tuple[bytes, str, bool]:
    access = service.WorkspaceAccess(workspace_id, owner=True)
    if snapshot:
        return access.snapshot(path, snapshot), f"snapshot:{snapshot}", True
    data, current = access.read(path)
    if revision and current != revision:
        raise HTTPException(409, conflict_message)
    return data, current, False


@router.get("/{workspace_id}/content")
def content(workspace_id: str, request: Request, path: str, revision: str | None = None,
            snapshot: str | None = None, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    try:
        data, _, _ = _read_workspace_version(
            workspace.id, path, revision=revision, snapshot=snapshot,
            conflict_message="Tệp đã thay đổi. Hãy tải lại bảng tính.",
        )
    except OSError as error:
        raise failure(error) from None
    return Response(data, media_type="application/octet-stream", headers={"Cache-Control": "no-store"})


@router.get("/{workspace_id}/visual")
def visual(workspace_id: str, request: Request, path: str,
           view: Literal["thumbnail", "slides", "page", "equations"], index: int = 0,
           revision: str | None = None, snapshot: str | None = None,
           db=Depends(get_db), user=Depends(current_user)):
    from .files import _validate_office_zip

    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    kind = service.kind(path)
    if (kind not in service.OFFICE or (view in {"slides", "page"} and kind != "pptx")
            or (view == "equations" and kind != "docx")):
        raise HTTPException(415, "Định dạng này không hỗ trợ chế độ xem")
    try:
        data, current, _ = _read_workspace_version(
            workspace.id, path, revision=revision, snapshot=snapshot,
            conflict_message="Tệp đã thay đổi. Hãy tải lại bản xem trước.",
        )
    except OSError as error:
        raise failure(error) from None
    if view == "slides" and not render.available():
        return {"available": False, "pages": 0}
    cache_key = hashlib.sha256(f"{workspace.id}/{current}".encode()).hexdigest()[:32]
    cache = get_settings().storage_dir / "workspace-previews" / cache_key
    if view == "page":
        page = cache / "slides" / f"page-{index}.png"
        if index < 0 or not (page.parent / ".done").is_file() or not page.is_file():
            raise HTTPException(404, "Không tìm thấy ảnh slide")
        return Response(page.read_bytes(), media_type="image/png", headers={"Cache-Control": "no-store"})
    _validate_office_zip(data)
    try:
        if view == "equations":
            return document_equations(io.BytesIO(data))
        with PREVIEW_LOCK, TemporaryDirectory(prefix="office-workspace-preview-") as directory:
            document = Path(directory) / f"input.{kind}"
            document.write_bytes(data)
            if view == "thumbnail":
                png = thumbnail.build(document, kind, cache / "thumbnail.png")
                return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})
            pages = render.render(document, cache / "slides")
            return {"available": True, "pages": len(pages)}
    except render.RenderError:
        return {"available": False, "pages": 0}
    except Exception as error:
        log.warning("Workspace visual rendering failed", exc_info=True)
        raise HTTPException(422, "Không dựng được bản xem trước") from error


@router.get("/{workspace_id}/preview")
def preview(workspace_id: str, request: Request, path: str, revision: str | None = None,
            snapshot: str | None = None, paragraph: int | None = None, sheet: str | None = None,
            cells: str | None = None, db=Depends(get_db), user=Depends(current_user)):
    from .files import _validate_office_zip

    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    try:
        data, current, is_snapshot = _read_workspace_version(
            workspace.id, path, revision=revision, snapshot=snapshot,
            conflict_message="Tệp nguồn đã thay đổi kể từ khi được trích dẫn",
        )
        kind = service.kind(path)
        if kind not in service.OFFICE:
            raise HTTPException(415, "Định dạng này chỉ hỗ trợ tải về")
        _validate_office_zip(data)
        tool_name = {"docx": "word_inspect", "xlsx": "excel_inspect", "pptx": "pptx_inspect"}[kind]
        args = {"file": path}
        if paragraph is not None and kind == "docx":
            args.update(start=max(0, paragraph - 8), limit=17)
        if sheet is not None and cells is not None and kind == "xlsx":
            tool_name = "excel_read_range"
            args.update(sheet=sheet, range=cells)
        tool = REGISTRY[tool_name]
        result = tool.handler(tool.args_model.model_validate(args), ToolCtx(path=io.BytesIO(data), selection=None))
        styles = {"manual_styles": manual.workbook_styles(data)} if kind == "xlsx" and (not revision or is_snapshot) else {}
        return {"kind": kind, "revision": snapshot or current, "outline": result, **styles}
    except (OSError, UnicodeError) as error:
        raise failure(error) from None
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422, "Không đọc được nội dung tệp") from None


@router.get("/{workspace_id}/history")
def history(workspace_id: str, request: Request, path: str, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    access = service.WorkspaceAccess(workspace.id, owner=True)
    try:
        with service.LOCK:
            vault, chain, cursor, revision = access.version_state(path)
            return {"revision": revision, "versions": access.history(path),
                    "can_undo": cursor > 0 and (vault / chain[cursor - 1]).is_file(),
                    "can_redo": cursor + 1 < len(chain) and (vault / chain[cursor + 1]).is_file()}
    except OSError as error:
        raise failure(error) from None


class Restore(BaseModel):
    path: str
    snapshot: str
    revision: str


class StepVersion(BaseModel):
    path: str
    revision: str
    direction: Literal["undo", "redo"]


@router.post("/{workspace_id}/version-step")
def version_step(workspace_id: str, body: StepVersion, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    try:
        service.WorkspaceAccess(workspace.id, owner=True).step_version(
            body.path, body.revision, -1 if body.direction == "undo" else 1)
    except OSError as error:
        raise failure(error) from None
    return {"ok": True}


@router.post("/{workspace_id}/restore")
def restore(workspace_id: str, body: Restore, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    try:
        service.WorkspaceAccess(workspace.id, owner=True).restore(body.path, body.snapshot, body.revision)
    except OSError as error:
        raise failure(error) from None
    return {"ok": True}


def word_review(workspace_id, path):
    from .files import _validate_office_zip

    if service.kind(path) != "docx":
        raise HTTPException(415, "Chỉ duyệt đề xuất trong tệp Word")
    access = service.WorkspaceAccess(workspace_id, owner=True)
    try:
        data, revision = access.read(path)
        _validate_office_zip(data)
        doc = Document(io.BytesIO(data))
        return access, revision, doc, reviewable_suggestions(doc)
    except OSError as error:
        raise failure(error) from None


@router.get("/{workspace_id}/suggestions")
def suggestions(workspace_id: str, request: Request, path: str, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    _, revision, doc, pairs = word_review(workspace.id, path)
    return {
        "revision": revision,
        "suggestions": [item for item, _, _ in pairs.values()],
        "comments": document_comments(doc),
    }


class Decision(BaseModel):
    path: str
    suggestion_id: str
    revision: str
    decision: Literal["accept", "reject"]


@router.post("/{workspace_id}/suggestions")
def decide(workspace_id: str, body: Decision, request: Request, db=Depends(get_db), user=Depends(current_user)):
    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    access, revision, doc, pairs = word_review(workspace.id, body.path)
    if body.revision != revision or body.suggestion_id not in pairs:
        raise HTTPException(409, "Đề xuất đã thay đổi. Hãy tải lại danh sách.")
    _, deleted, inserted = pairs[body.suggestion_id]
    resolve_suggestion(deleted, inserted, body.decision == "accept")
    buffer = io.BytesIO()
    doc.save(buffer)
    try:
        access.replace(body.path, buffer.getvalue(), revision)
    except OSError as error:
        raise failure(error) from None
    return {"diff": {}}


class WorkspaceCellValue(BaseModel):
    ref: str = Field(max_length=12)
    value: str | None = Field(max_length=32767)


class WorkspaceCellEdit(WorkspaceCellValue):
    path: str
    revision: str
    sheet: str


class WorkspaceCellsEdit(BaseModel):
    path: str
    revision: str
    sheet: str
    cells: list[WorkspaceCellValue] = Field(min_length=1, max_length=500)


@router.put("/{workspace_id}/cells")
def edit_cell(workspace_id: str, body: WorkspaceCellsEdit | WorkspaceCellEdit, request: Request,
              db=Depends(get_db), user=Depends(current_user)):
    from .files import _validate_office_zip
    from ..tools.excel import typed_cell_value

    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    if service.kind(body.path) != "xlsx":
        raise HTTPException(415, "Chỉ sửa ô trong tệp Excel")
    access = service.WorkspaceAccess(workspace.id, owner=True)
    try:
        data, revision = access.read(body.path)
        if revision != body.revision:
            raise HTTPException(409, "Tệp đã thay đổi. Hãy tải lại bảng tính.")
        _validate_office_zip(data)
        manual.ensure_writable_package(data)
        tool = REGISTRY["excel_write_cells"]
        cells = body.cells if isinstance(body, WorkspaceCellsEdit) else [body]
        from openpyxl import load_workbook
        from openpyxl.utils.cell import coordinate_to_tuple
        book = load_workbook(io.BytesIO(data))
        try:
            sheet = book[body.sheet]
            updates = []
            for cell in cells:
                ref = cell.ref.upper()
                row, col = coordinate_to_tuple(ref)
                manual.sheet_cells(sheet, (col, row, col, row))
                value = cell.value if cell.value and sheet[ref].number_format == "@" and not cell.value.startswith("=") else typed_cell_value(cell.value)
                if sheet[ref].value != value:
                    updates.append({"ref": ref, "value": value})
        finally:
            book.close()
        if not updates:
            return {"ok": True}
        args = tool.args_model.model_validate({"file": body.path, "sheet": body.sheet,
                                               "cells": updates})
        with TemporaryDirectory(prefix="office-workspace-") as tmp:
            scratch = Path(tmp) / "working.xlsx"
            scratch.write_bytes(data)
            tool.handler(args, ToolCtx(path=scratch, selection=None))
            access.replace(body.path, scratch.read_bytes(), revision)
    except OSError as error:
        raise failure(error) from None
    except HTTPException:
        raise
    except ToolError as error:
        raise HTTPException(422, str(error)) from None
    except Exception:
        raise HTTPException(422, "Không ghi được giá trị vào ô") from None
    return {"ok": True}

class ManualEditBody(BaseModel):
    path: str
    revision: str
    edit: manual.Edit


def manual_file(workspace_id, request, db, user, path, revision):
    from .files import _validate_office_zip

    require_local(request)
    workspace = get_workspace(db, workspace_id, user)
    if service.kind(path) not in service.OFFICE:
        raise HTTPException(415, "Định dạng này chỉ hỗ trợ xem")
    access = service.WorkspaceAccess(workspace.id, owner=True)
    data, current = access.read(path)
    if revision != current:
        raise HTTPException(409, "Tệp đã thay đổi. Sao chép bản nháp trước khi tải lại.")
    _validate_office_zip(data)
    return access, data


@router.get("/{workspace_id}/manual-target")
def manual_target(workspace_id: str, request: Request, path: str, revision: str,
                  paragraph: int | None = None, slide_id: int | None = None,
                  db=Depends(get_db), user=Depends(current_user)):
    kind = service.kind(path)
    if not ((kind == "docx" and paragraph is not None and paragraph >= 0 and slide_id is None)
            or (kind == "pptx" and slide_id is not None and paragraph is None)):
        raise HTTPException(422, "Vùng chỉnh sửa không hợp lệ")
    try:
        _, data = manual_file(workspace_id, request, db, user, path, revision)
        return manual.target(data, paragraph, slide_id)
    except OSError as error:
        raise failure(error) from None
    except (ValueError, IndexError, StopIteration):
        raise HTTPException(422, "Không tìm thấy vùng chỉnh sửa") from None


@router.post("/{workspace_id}/manual-edit")
def manual_edit(workspace_id: str, body: ManualEditBody, request: Request,
                db=Depends(get_db), user=Depends(current_user)):
    kind = service.kind(body.path)
    if kind != body.edit.op.split(".", 1)[0]:
        raise HTTPException(415, "Thao tác không phù hợp với định dạng tệp")
    edit_file = {"xlsx": manual.edit_excel, "docx": manual.edit_word, "pptx": manual.edit_ppt}[kind]
    try:
        access, data = manual_file(workspace_id, request, db, user, body.path, body.revision)
        manual.ensure_writable_package(data)
        updated, result = edit_file(data, body.edit)
        if updated != data:
            change = access.replace(body.path, updated, body.revision)
            revision = change["revision"]
        else:
            revision = body.revision
        return {"revision": revision, **result}
    except OSError as error:
        raise failure(error) from None
    except ToolError as error:
        raise HTTPException(422, str(error)) from None
    except (ValueError, TypeError, KeyError, IndexError):
        raise HTTPException(422, "Dữ liệu chỉnh sửa không hợp lệ") from None

@router.get("/{workspace_id}/manual-canvas")
def workspace_canvas(workspace_id: str, request: Request, path: str, revision: str,
                     slide_id: int | None = None, db=Depends(get_db), user=Depends(current_user)):
    kind = service.kind(path)
    if kind not in ("docx", "pptx"):
        raise HTTPException(415, "Định dạng không hỗ trợ chỉnh trên trang")
    try:
        _, data = manual_file(workspace_id, request, db, user, path, revision)
        return {**manual.canvas(data, kind, slide_id), "revision": revision}
    except OSError as error:
        raise failure(error) from None
    except (ValueError, IndexError, StopIteration):
        raise HTTPException(422, "Không đọc được trang") from None
