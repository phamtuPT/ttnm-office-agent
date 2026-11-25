import io
import zipfile
from typing import Literal
from pathlib import Path

from docx import Document
from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import get_settings
from ..db import File, Turn, User
from ..preview import render, thumbnail
from ..tools.executor import ToolExecutor
from ..tools.excel import typed_cell_value
from ..tools.registry import REGISTRY, ToolCtx, ToolError
from ..tools.word import document_comments, document_equations, resolve_suggestion, reviewable_suggestions
from ..versioning import store
from ..workspaces import manual, service
from ..auth import current_user
from .deps import get_db, get_file_or_404, get_session_or_404, iso

router = APIRouter(prefix="/api", tags=["files"])

MIME = {
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}
OUTLINE_TOOL = {"xlsx": "excel_inspect", "docx": "word_inspect", "pptx": "pptx_inspect"}
MAX_UNCOMPRESSED = 200 * 1024 * 1024


def file_out(f: File) -> dict:
    numbers = [v.number for v in f.versions] or [1]
    return {"id": f.id, "name": f.name, "kind": f.kind, "current_version": f.current_version,
            "oldest_version": min(numbers), "latest_version": max(numbers)}


def _validate_office_zip(data: bytes) -> None:
    """Tệp Office là zip: chặn tệp hỏng, tệp chứa macro và zip bomb."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = z.namelist()
            if any(n.lower().endswith("vbaproject.bin") for n in names):
                raise HTTPException(400, "Không nhận tệp có macro")
            if sum(i.file_size for i in z.infolist()) > MAX_UNCOMPRESSED:
                raise HTTPException(400, "Tệp giải nén quá lớn")
            if "[Content_Types].xml" not in names:
                raise HTTPException(400, "Tệp không phải định dạng Office hợp lệ")
    except zipfile.BadZipFile:
        raise HTTPException(400, "Tệp bị hỏng hoặc không phải định dạng Office hợp lệ")


@router.post("/sessions/{session_id}/files")
async def upload_file(session_id: str, file: UploadFile, request: Request,
                      db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    session = get_session_or_404(db, session_id, user)
    if session.workspace_id and not service.local(request):
        raise HTTPException(404, "Workspace chỉ khả dụng khi chạy cục bộ")
    limit = get_settings().max_upload_mb
    data = await file.read(limit * 1024 * 1024 + 1)
    if len(data) > limit * 1024 * 1024:
        raise HTTPException(413, f"Tệp vượt quá {limit} MB")
    _validate_office_zip(data)
    if session.workspace_id:
        from .sessions import link_workspace_files
        from .workspaces import failure

        name = Path((file.filename or "").replace("\\", "/")).name
        if service.kind(name) not in MIME:
            raise HTTPException(415, "Chỉ tải lên tệp .docx, .pptx, .xlsx")
        try:
            path = service.WorkspaceAccess(session.workspace_id, owner=True).create_unique(name, data)
        except OSError as error:
            raise failure(error) from None
        link_workspace_files(db, session, [path])
        return {"id": path, "name": path, "kind": service.kind(path),
                "current_version": 1, "oldest_version": 1, "latest_version": 1}
    try:
        f = store.create_file(db, session_id, file.filename or "file", data)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return file_out(f)


@router.get("/sessions/{session_id}/files")
def list_files(session_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    return [file_out(f) for f in get_session_or_404(db, session_id, user).files]


@router.get("/files/{file_id}/content")
def file_content(file_id: str, revision: str | None = None, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    f = get_file_or_404(db, file_id, user)
    if revision is not None:
        return Response(_source_bytes(f, revision), media_type=MIME[f.kind], headers={"Cache-Control": "no-store"})
    return FileResponse(store.working_path(f), media_type=MIME[f.kind], filename=f.name,
                        headers={"Cache-Control": "no-store"})


@router.get("/files/{file_id}/outline")
def file_outline(file_id: str, revision: str | None = None, start: int = 0, limit: int = 10_000,
                 db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Dàn ý (sheet / đoạn văn / slide) để frontend hiển thị và cho người dùng chọn vùng."""
    f = get_file_or_404(db, file_id, user)
    tool = REGISTRY[OUTLINE_TOOL[f.kind]]
    if not 0 <= start or not 1 <= limit <= 10_000:
        raise HTTPException(422, "Khoảng dàn ý không hợp lệ")
    args = tool.args_model(file=f.name, **({"start": start, "limit": limit} if f.kind == "docx" else {}))
    path = io.BytesIO(_source_bytes(f, revision)) if revision is not None and f.kind == "docx" else store.working_path(f)
    return tool.handler(args, ToolCtx(path=path, selection=None))


def _source_bytes(f: File, revision: str) -> bytes:
    data = store.working_path(f).read_bytes()
    if store.revision(data) != revision:
        raise HTTPException(409, "Nguồn thuộc phiên bản cũ. Hãy hỏi lại để cập nhật.")
    return data


class WordLocation(BaseModel):
    kind: Literal["docx"]
    paragraph: int = Field(ge=0)


class ExcelLocation(BaseModel):
    kind: Literal["xlsx"]
    sheet: str
    range: str


class SourceLocation(BaseModel):
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    target: WordLocation | ExcelLocation = Field(discriminator="kind")


@router.post("/files/{file_id}/source-location")
def source_location(file_id: str, body: SourceLocation, db: Session = Depends(get_db),
                    user: User | None = Depends(current_user)):
    f = get_file_or_404(db, file_id, user)
    target = body.target
    data = _source_bytes(f, body.revision)
    valid = False
    if f.kind == target.kind and isinstance(target, WordLocation):
        valid = target.paragraph < len(Document(io.BytesIO(data)).paragraphs)
    if f.kind == target.kind and isinstance(target, ExcelLocation):
        book = load_workbook(io.BytesIO(data), read_only=True)
        try:
            c1, r1, c2, r2 = range_boundaries(target.range)
            valid = target.sheet in book.sheetnames and 1 <= c1 <= c2 <= 16384 and 1 <= r1 <= r2 <= 1048576
        except (TypeError, ValueError):
            pass
        finally:
            book.close()
    if not valid:
        raise HTTPException(422, "Vị trí nguồn không hợp lệ")
    return {"target": target, "version": f.current_version}


@router.get("/files/{file_id}/equations")
def file_equations(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Công thức toán trong tài liệu Word (LaTeX, theo thứ tự) — bản in dùng để vẽ lại công thức bằng KaTeX."""
    f = get_file_or_404(db, file_id, user)
    return document_equations(store.working_path(f)) if f.kind == "docx" else []


def _word_review(f: File):
    if f.kind != "docx":
        raise HTTPException(400, "Chỉ duyệt đề xuất trong tệp Word")
    data = store.working_path(f).read_bytes()
    doc = Document(io.BytesIO(data))
    return store.revision(data), doc, reviewable_suggestions(doc)


@router.get("/files/{file_id}/suggestions")
def list_suggestions(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    revision, doc, pairs = _word_review(get_file_or_404(db, file_id, user))
    return {
        "revision": revision,
        "suggestions": [item for item, _, _ in pairs.values()],
        "comments": document_comments(doc),
    }


class ReviewDecision(BaseModel):
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    decision: Literal["accept", "reject"]


@router.post("/files/{file_id}/suggestions/{suggestion_id}/resolve")
def decide_suggestion(file_id: str, suggestion_id: str, body: ReviewDecision,
                      db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    f = get_file_or_404(db, file_id, user)
    revision, doc, pairs = _word_review(f)
    if revision != body.revision or suggestion_id not in pairs:
        raise HTTPException(409, "Đề xuất đã thay đổi. Hãy tải lại danh sách.")
    _, deleted, inserted = pairs[suggestion_id]
    resolve_suggestion(deleted, inserted, body.decision == "accept")
    tmp = store.scratch_path(f.session_id, f.kind)
    try:
        doc.save(tmp)
        _, diff, summary = store.apply_change(db, f, tmp, f"word_review_{body.decision}", None, revision)
    except store.RevisionConflict as exc:
        raise HTTPException(409, str(exc)) from exc
    finally:
        tmp.unlink(missing_ok=True)
    return {"file": file_out(f), "diff": diff, "summary": summary}


@router.get("/files/{file_id}/thumbnail.png")
def file_thumbnail(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Ảnh thu nhỏ trang/slide/bảng đầu tiên của phiên bản hiện tại (URL kèm ?v=<phiên bản> để trình duyệt cache)."""
    f = get_file_or_404(db, file_id, user)
    cache = store.session_dir(f.session_id) / "thumbs" / f"{f.id}-v{f.current_version}.png"
    try:
        png = thumbnail.build(store.current_snapshot(f), f.kind, cache)
    except Exception as e:  # tệp hỏng/lạ: giao diện tự dùng ảnh minh hoạ thay thế
        raise HTTPException(422, f"Không tạo được ảnh xem trước: {type(e).__name__}")
    return Response(png, media_type="image/png", headers={"Cache-Control": "private, max-age=86400"})


def _render_dir(f: File):
    return store.session_dir(f.session_id) / "renders" / f.id / f"v{f.current_version}"


@router.get("/files/{file_id}/pages")
def file_pages(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Ảnh từng trang/slide (LibreOffice). available=false nếu máy chưa cài LibreOffice → giao diện dùng dàn ý."""
    f = get_file_or_404(db, file_id, user)
    if f.kind == "xlsx" or not render.available():
        return {"available": False, "pages": 0}
    try:
        pages = render.render(store.working_path(f), _render_dir(f))
    except render.RenderError as e:
        raise HTTPException(500, str(e))
    return {"available": True, "pages": len(pages), "version": f.current_version}


@router.get("/files/{file_id}/pages/{index}.png")
def file_page_png(file_id: str, index: int, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    f = get_file_or_404(db, file_id, user)
    p = _render_dir(f) / f"page-{index}.png"
    if not p.exists():
        raise HTTPException(404, "Chưa render trang này — gọi /pages trước")
    return FileResponse(p, media_type="image/png")


@router.get("/files/{file_id}/versions")
def list_versions(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Lịch sử phiên bản, mỗi phiên bản ứng với một yêu cầu (kèm câu yêu cầu để người dùng nhận ra)."""
    f = get_file_or_404(db, file_id, user)
    requests = {t.id: t.request for t in db.query(Turn).filter(Turn.id.in_([v.turn_id for v in f.versions if v.turn_id]))}
    return [{"number": v.number, "source": v.source, "summary": v.summary, "diff": v.diff,
             "request": requests.get(v.turn_id, ""), "created_at": iso(v.created_at),
             "current": v.number == f.current_version}
            for v in reversed(f.versions)]


@router.post("/files/{file_id}/undo")
def undo(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    f = get_file_or_404(db, file_id, user)
    try:
        store.undo(db, f)
    except ValueError as e:
        raise HTTPException(409, str(e))
    return file_out(f)


@router.post("/files/{file_id}/redo")
def redo(file_id: str, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    f = get_file_or_404(db, file_id, user)
    try:
        store.redo(db, f)
    except ValueError as e:
        raise HTTPException(409, str(e))
    return file_out(f)


@router.post("/files/{file_id}/restore/{number}")
def restore(file_id: str, number: int, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Khôi phục nội dung phiên bản cũ thành phiên bản MỚI → lần khôi phục cũng hoàn tác được."""
    f = get_file_or_404(db, file_id, user)
    try:
        store.restore(db, f, number)
    except ValueError as e:
        raise HTTPException(404, str(e))
    return file_out(f)


class CellEdit(BaseModel):
    ref: str = Field(max_length=12)
    value: str | float | bool | None = None


class EditCells(BaseModel):
    sheet: str
    cells: list[CellEdit] = Field(min_length=1, max_length=500)


@router.put("/files/{file_id}/cells")
async def edit_cells(file_id: str, body: EditCells, db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    """Người dùng sửa ô trực tiếp trên lưới: ghi qua cùng tool với trợ lý (ghi nguyên tử, kiểm tra công thức,
    sao lưu) — mỗi lần sửa là một phiên bản riêng, hoàn tác được."""
    f = get_file_or_404(db, file_id, user)
    if f.kind != "xlsx":
        raise HTTPException(400, "Chỉ sửa ô được với tệp Excel")

    async def no_confirm(_name, _args):
        return False

    result = await ToolExecutor(db, f.session_id, no_confirm).run(
        "excel_write_cells", {"file": f.name, "sheet": body.sheet,
                              "cells": [{"ref": c.ref.upper(), "value": typed_cell_value(c.value)} for c in body.cells]})
    if not result.ok:
        raise HTTPException(422, result.data.get("error", "Không ghi được"))
    db.refresh(f)
    change = result.changes[0] if result.changes else None
    return {"file": file_out(f), "diff": change.diff if change else {}, "summary": change.summary if change else ""}

@router.get("/files/{file_id}/manual-canvas")
def file_canvas(file_id: str, request: Request, slide_id: int | None = None,
                db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    file = get_file_or_404(db, file_id, user)
    session = get_session_or_404(db, file.session_id, user)
    if session.workspace_id and not service.local(request):
        raise HTTPException(404, "Workspace chỉ khả dụng khi chạy cục bộ")
    if file.kind not in ("xlsx", "docx", "pptx"):
        raise HTTPException(415, "Định dạng không hỗ trợ chỉnh trên trang")
    data = store.working_path(file).read_bytes()
    _validate_office_zip(data)
    try:
        if file.kind == "xlsx":
            return {"items": [], "manual_styles": manual.workbook_styles(data), "revision": store.revision(data)}
        if file.kind == "pptx" and slide_id is None:
            return {"items": [], "revision": store.revision(data)}
        return {**manual.canvas(data, file.kind, slide_id), "revision": store.revision(data)}
    except (ValueError, IndexError, StopIteration):
        raise HTTPException(422, "Không đọc được trang") from None


class FileCanvasEdit(BaseModel):
    revision: str
    edit: manual.Edit


@router.post("/files/{file_id}/manual-edit")
def edit_file_canvas(file_id: str, body: FileCanvasEdit, request: Request,
                     db: Session = Depends(get_db), user: User | None = Depends(current_user)):
    file = get_file_or_404(db, file_id, user)
    session = get_session_or_404(db, file.session_id, user)
    if session.workspace_id and not service.local(request):
        raise HTTPException(404, "Workspace chỉ khả dụng khi chạy cục bộ")
    if body.edit.op.split(".", 1)[0] != file.kind:
        raise HTTPException(415, "Thao tác không phù hợp với định dạng tệp")
    try:
        store.lock_file(db, file)
        data = store.working_path(file).read_bytes()
        if store.revision(data) != body.revision:
            raise store.RevisionConflict()
        _validate_office_zip(data)
        manual.ensure_writable_package(data)
        edit = {"xlsx": manual.edit_excel, "docx": manual.edit_word, "pptx": manual.edit_ppt}[file.kind]
        updated, result = edit(data, body.edit)
        if updated != data:
            scratch = store.scratch_path(file.session_id, file.kind)
            try:
                scratch.write_bytes(updated)
                store.apply_change(db, file, scratch, "manual", None, expected_revision=body.revision)
            finally:
                scratch.unlink(missing_ok=True)
        return {"revision": store.revision(updated), **result}
    except store.RevisionConflict:
        raise HTTPException(409, "Tệp đã thay đổi. Bản nháp nhập vẫn được giữ.") from None
    except ToolError as error:
        raise HTTPException(422, str(error)) from None
    except (ValueError, IndexError, KeyError, TypeError):
        raise HTTPException(422, "Dữ liệu chỉnh sửa không hợp lệ") from None
