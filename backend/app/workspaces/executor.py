import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from pydantic import BaseModel, Field, ValidationError
from openpyxl.utils.cell import range_boundaries

from ..db import ChatSession
from ..tools.executor import ToolExecutor, ToolResult
from ..tools.registry import REGISTRY, ToolCtx, ToolError, tool
from ..versioning import diff
from .service import LOCK, OFFICE, WorkspaceAccess, kind, version_number

SAFE_OFFICE = {
    "word_inspect", "word_create_document", "word_replace_paragraph", "word_insert_paragraph",
    "word_insert_table", "word_find_replace", "word_rewrite_paragraphs", "word_add_comment",
    "word_suggest_edit", "word_copy_style", "word_insert_image",
    "excel_inspect", "excel_read_range", "excel_create_workbook", "excel_add_sheet",
    "excel_write_cells", "excel_format_range", "excel_conditional_format", "excel_add_chart",
    "excel_delete_sheet", "excel_sort_range", "excel_set_filter",
    "pptx_inspect", "pptx_create_presentation", "pptx_set_text", "pptx_set_notes",
    "pptx_add_slide", "pptx_delete_slide", "pptx_move_slide", "pptx_add_table",
    "pptx_add_chart", "pptx_add_shape", "pptx_set_theme", "pptx_check_layout", "pptx_add_image",
    "format_keywords", "compare_files", "render_pages", "image_edit", "ocr_image", "undo_last_request", "run_python",
}
WORKSPACE_TOOLS = {"workspace_list_files", "workspace_delete_file",
                   "workspace_file_history", "workspace_restore_file", "workspace_compare_versions"}

SCOPED_WRITES = {
    "excel_write_cells", "excel_format_range", "excel_conditional_format", "excel_sort_range",
    "word_replace_paragraph", "word_rewrite_paragraphs", "word_suggest_edit",
    "pptx_set_text", "pptx_set_notes", "pptx_add_table", "pptx_add_chart", "pptx_add_shape", "pptx_add_image",
}


class ListArgs(BaseModel):
    directory: str = Field("", description="Đường dẫn tương đối của thư mục. Để trống để xem thư mục gốc.")
    cursor: int = Field(0, ge=0)


class FileArgs(BaseModel):
    file: str = Field(min_length=1, max_length=2048, description="Đường dẫn tương đối, dùng dấu / giữa các thư mục.")


class RestoreArgs(FileArgs):
    snapshot: str = Field(description="ID phiên bản do workspace_file_history trả về")


class CompareSnapshotsArgs(RestoreArgs):
    other_snapshot: str | None = Field(None, description="ID bản mới; bỏ trống để so với tệp hiện tại")


def handled_by_workspace(args, ctx):
    raise ToolError("Công cụ chỉ khả dụng trong workspace")


tool("workspace_list_files", "Xem cây tệp được phép đọc trong workspace, mỗi lần một thư mục.", ListArgs)(handled_by_workspace)
tool("workspace_delete_file", "Xóa một tệp gốc trong workspace sau khi người dùng xác nhận.", FileArgs,
     destructive=True)(handled_by_workspace)
tool("workspace_file_history", "Xem các bản lưu trước khi agent sửa tệp.", FileArgs)(handled_by_workspace)
tool("workspace_restore_file", "Khôi phục một bản lưu của tệp đang tồn tại.", RestoreArgs)(handled_by_workspace)
tool("workspace_compare_versions", "So sánh bản lưu với tệp hiện tại hoặc với một bản lưu khác.",
     CompareSnapshotsArgs)(handled_by_workspace)


class WorkspaceExecutor(ToolExecutor):
    def __init__(self, db, session_id, confirm, workspace_id, epoch, *, turn_id=None, selection=None,
                 quick_version=None, assets_dir=None):
        super().__init__(db, session_id, confirm, selection=selection, turn_id=turn_id)
        self.access = WorkspaceAccess(workspace_id, epoch)
        self.allowed_tools = SAFE_OFFICE | WORKSPACE_TOOLS
        self.workspace_mode = True
        self.quick_version = quick_version
        self.assets_dir = assets_dir
        if quick_version is not None:
            self.selection = selection
            self.allowed_tools = {"word_inspect", "word_suggest_edit"} if selection.paragraphs else {
                "excel_inspect", "excel_read_range"}

    async def _run(self, name, raw_args):
        if name not in self.allowed_tools:
            return ToolResult(False, {"error": "Công cụ không khả dụng trong workspace"})
        tool_def = REGISTRY[name]
        try:
            args = tool_def.args_model.model_validate(raw_args)
            if name == "workspace_list_files":
                return ToolResult(True, self.access.entries(args.directory, offset=args.cursor))
            if name in {"image_edit", "ocr_image"}:
                self.access.verify()
                result = await self._call(tool_def, args, ToolCtx(None, None, assets_dir=self.assets_dir))
                self.access.verify()
                return ToolResult(True, result)
            if name == "undo_last_request":
                if self.selection:
                    raise ToolError("Hãy bỏ vùng chọn trước khi hoàn tác yêu cầu")
                if not await self.confirm(name, {}):
                    return ToolResult(False, {"error": "Người dùng đã từ chối hoàn tác"})
                files = self.access.undo_request(self.db, self.session_id, exclude_turn=self.turn_id)
                return ToolResult(True, {"undone": files, "workspace_change": "edited", "file": files[0]})
            if name == "run_python":
                return await self._analysis(tool_def, args)
            path = args.file
            if self.selection and (tool_def.writes or tool_def.creates or name in {"workspace_restore_file", "workspace_delete_file"}):
                if name not in SCOPED_WRITES or self.selection.file.upper() != path.upper():
                    raise ToolError("Thao tác này vượt phạm vi vùng chọn của người dùng")
            if name == "workspace_file_history":
                return ToolResult(True, {"versions": self.access.history(path)})
            if name == "workspace_restore_file":
                _, revision = self.access.read(path)
                change = self.access.restore(path, args.snapshot, revision)
                return ToolResult(True, {"workspace_change": "edited", "file": path, "workspace_revision": change})
            if name == "workspace_delete_file":
                token = self.access.deletion_token(path)
                if not await self.confirm(name, {"file": path}):
                    return ToolResult(False, {"error": "Người dùng đã từ chối xóa tệp gốc"})
                with LOCK:
                    self.access.delete(path, token)
                    self._unlink(path)
                return ToolResult(True, {"workspace_change": "deleted", "file": path})
            if name in {"compare_files", "workspace_compare_versions"}:
                return await self._compare(name, args)
            if kind(path) not in OFFICE or (tool_def.kind and kind(path) != tool_def.kind):
                raise ToolError("Định dạng tệp không dùng được với công cụ này")
            if tool_def.destructive and not await self.confirm(name, raw_args):
                return ToolResult(False, {"error": "Người dùng đã từ chối thao tác"})
            return await self._office(tool_def, args, path)
        except ValidationError:
            return ToolResult(False, {"error": "Tham số công cụ không hợp lệ"})
        except (OSError, ToolError) as error:
            message = str(error) if not getattr(error, "winerror", None) and not getattr(error, "filename", None) else (
                "Không thao tác được với tệp. Hãy kiểm tra tên, quyền truy cập hoặc đóng tệp đang mở.")
            return ToolResult(False, {"error": message})
        except Exception:
            return ToolResult(False, {"error": "Không xử lý được tệp bằng công cụ này"})

    async def _office(self, tool_def, args, path):
        from ..api.files import _validate_office_zip

        with TemporaryDirectory(prefix="office-workspace-") as temp:
            folder = Path(temp)
            local = folder / f"active.{kind(path)}"
            revision = None
            if not tool_def.creates:
                data, revision = self.access.read(path)
                _validate_office_zip(data)
                local.write_bytes(data)
            if self.quick_version is not None:
                sel = self.selection
                if sel.file != path or version_number(revision) != self.quick_version:
                    raise ToolError("Tệp hoặc vùng chọn đã đổi. Hãy chọn lại.")
                if tool_def.name == "excel_read_range":
                    c1, r1, c2, r2 = range_boundaries(args.range)
                    sc1, sr1, sc2, sr2 = range_boundaries(sel.range)
                    if not (args.sheet == sel.sheet and 1 <= sc1 <= c1 <= c2 <= sc2 <= 16384
                            and 1 <= sr1 <= r1 <= r2 <= sr2 <= 1048576):
                        raise ToolError("Chỉ đọc được dữ liệu trong vùng Excel đã chọn")

            def source(relative, expected_kind):
                if kind(relative) != expected_kind:
                    raise ToolError(f"Tệp nguồn phải có định dạng .{expected_kind}")
                data, _ = self.access.read(relative)
                _validate_office_zip(data)
                copy = folder / f"{uuid4().hex}.{expected_kind}"
                copy.write_bytes(data)
                return copy

            selected = self.selection if self.selection and self.selection.file.upper() == path.upper() else None
            ctx = ToolCtx(path=local, selection=selected, session_id=self.session_id, workspace_source=source,
                          assets_dir=self.assets_dir, files=[{"id": "workspace-" + revision, "name": path,
                                                            "version": version_number(revision)}] if revision else [])
            result = await self._call(tool_def, args, ctx)
            self.access.verify()
            if self.quick_version is not None and tool_def.name == "word_inspect":
                result = {"paragraphs": [p for p in result["paragraphs"] if p["index"] in selected.paragraphs]}
            if self.quick_version is not None and tool_def.name == "excel_inspect":
                result = {"sheets": [{"name": selected.sheet}]}
            if tool_def.creates:
                with LOCK:
                    self.access.create(path, local.read_bytes())
                    self._link([path])
            elif tool_def.writes:
                result["workspace_revision"] = self.access.replace(path, local.read_bytes(), revision)
            if tool_def.creates or tool_def.writes:
                result = {**result, "workspace_change": "created" if tool_def.creates else "edited", "file": path}
            sources = []
            if tool_def.name == "word_inspect":
                targets = [{"kind": "docx", "paragraph": item["index"]} for item in result["paragraphs"]]
            elif tool_def.name == "excel_read_range":
                targets = [{"kind": "xlsx", "sheet": result["sheet"], "range": result["range"]}]
            else:
                targets = []
            for target in targets:
                sources.append({"file_id": path, "file_name": path, "version": version_number(revision), "revision": revision,
                                "target": target})
            images = result.pop("_images", [])
            return ToolResult(True, result, sources=sources, images=images)

    async def _compare(self, name, args):
        from ..api.files import _validate_office_zip
        from ..tools.system import _trim

        file_kind = kind(args.file)
        if file_kind not in OFFICE or (name == "compare_files" and kind(args.other) != file_kind):
            raise ToolError("Chỉ so sánh được hai tệp Office cùng loại")
        if name == "compare_files":
            before, _ = self.access.read(args.file)
            after, _ = self.access.read(args.other)
        else:
            before = self.access.snapshot(args.file, args.snapshot)
            after = self.access.snapshot(args.file, args.other_snapshot) if args.other_snapshot else self.access.read(args.file)[0]

        def compare():
            _validate_office_zip(before)
            _validate_office_zip(after)
            with TemporaryDirectory(prefix="office-workspace-compare-") as folder:
                left, right = (Path(folder) / f"{label}.{file_kind}" for label in ("old", "new"))
                left.write_bytes(before)
                right.write_bytes(after)
                changes = diff.compute(file_kind, left, right)
                return {"summary": diff.summarize(changes), "diff": _trim(changes)}

        result = await asyncio.to_thread(compare)
        self.access.verify()
        return ToolResult(True, result)

    async def _analysis(self, tool_def, args):
        from fastapi import HTTPException
        from ..api.files import _validate_office_zip
        from ..versioning import store

        if self.selection:
            raise ToolError("Hãy bỏ vùng chọn trước khi chạy phân tích Python")
        if tool_def.available and not tool_def.available():
            raise ToolError("Chưa bật sandbox chạy Python")
        self.access.verify()
        if not await self.confirm(tool_def.name, args.model_dump()):
            return ToolResult(False, {"error": "Người dùng đã từ chối chạy mã"})

        def output(name, data):
            if store.safe_filename(name) != name:
                raise ToolError("Tên tệp đầu ra không hợp lệ")
            try:
                _validate_office_zip(data)
                return self.access.create_unique(name, data)
            except HTTPException as error:
                raise ToolError(str(error.detail)) from None

        result = await self._call(tool_def, args, ToolCtx(
            None, None, assets_dir=self.assets_dir, workspace_input=lambda path: self.access.read(path)[0],
            workspace_output=output))
        self.access.verify()
        images = result.pop("_images", [])
        result.pop("_changes", None)
        created = [item["saved_as"] for item in result["outputs"] if "saved_as" in item]
        if created:
            self._link(created)
            result.update({"workspace_change": "created", "file": created[-1], "files": created})
        return ToolResult(True, result, images=images)

    def _link(self, paths):
        from ..api.sessions import link_workspace_files

        session = self.db.get(ChatSession, self.session_id)
        if session and session.workspace_id == self.access.id:
            link_workspace_files(self.db, session, paths)

    def _unlink(self, path):
        sessions = self.db.query(ChatSession).filter_by(workspace_id=self.access.id).populate_existing().all()
        for session in sessions:
            session.workspace_files = [name for name in session.workspace_files or [] if name.upper() != path.upper()]
            if session.workspace_file and session.workspace_file.upper() == path.upper():
                session.workspace_file = session.workspace_files[-1] if session.workspace_files else None
        self.db.commit()
