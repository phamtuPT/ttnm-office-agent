import base64
import os
import subprocess

import pytest
from fastapi.testclient import TestClient
from docx import Document
from openpyxl import load_workbook

from app.workspaces import windows_fs
from app.workspaces import service
from app.config import get_settings
from app.db import ChatSession, User, Workspace
from app.main import app
from app.api import ws
from app.llm.mock import MockProvider
from app.workspaces.executor import WorkspaceExecutor
from .conftest import docx_bytes, png_bytes, xlsx_bytes


pytestmark = pytest.mark.skipif(os.name != "nt", reason="Workspace native dùng Windows")

def test_rename_workspace_tab_keeps_file_identity_and_updates_sessions(tmp_path, monkeypatch):
    root = tmp_path / "rename"
    folder = root / "Team"
    folder.mkdir(parents=True)
    original = folder / "Report.docx"
    original.write_bytes(docx_bytes())
    collision = folder / "Existing.docx"
    collision.write_bytes(b"keep")
    settings = get_settings()
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(settings, "local_workspace_enabled", True)
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "storage")
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        try:
            sid = client.post("/api/sessions", json={"workspace_id": wid, "kind": "docx"}).json()["id"]
            session = f"/api/sessions/{sid}"
            draft = client.get(f"{session}/files").json()[0]
            rename = f"{session}/rename-file"
            response = client.patch(rename, json={"path": draft["id"], "name": "Draft.docx"})
            assert response.status_code == 200, response.text
            assert client.get(f"{session}/files").json()[0]["name"] == "Draft.docx"
            assert client.get(f"/api/files/{draft['id']}/content").status_code == 200

            other = client.post("/api/sessions", json={"workspace_id": wid}).json()["id"]
            old = "Team/Report.docx"
            for url in (session, f"/api/sessions/{other}"):
                assert client.put(f"{url}/workspace-file", json={"path": old}).status_code == 204
            access = service.WorkspaceAccess(wid, owner=True)
            data, revision = access.read(old)
            for name in ("Existing.docx", "../Escape.docx", "Changed.xlsx"):
                assert client.patch(rename, json={"path": old, "name": name}).status_code in (409, 422)
            assert collision.read_bytes() == b"keep"
            response = client.patch(rename, json={"path": old, "name": "Renamed.docx"})
            assert response.status_code == 200, response.text
            new = "Team/Renamed.docx"
            assert response.json()["workspace_file"] == new
            assert client.get(f"/api/sessions/{other}").json()["workspace_file"] == new
            assert not original.exists() and access.read(new) == (data, revision)
            assert client.patch(rename, json={"path": new, "name": "renamed.docx"}).status_code == 200
            assert {path.name for path in folder.iterdir()} == {"renamed.docx", "Existing.docx"}
        finally:
            client.delete(f"/api/workspaces/{wid}/connection")


def test_rename_workspace_display_name_persists_across_reconnect(tmp_path, monkeypatch):
    root = tmp_path / "ws-rename"
    root.mkdir(parents=True)
    settings = get_settings()
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(settings, "local_workspace_enabled", True)
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "storage")
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        try:
            assert client.patch(f"/api/workspaces/{wid}", json={"name": "   "}).status_code == 422
            renamed = client.patch(f"/api/workspaces/{wid}", json={"name": "  Dự án Q4  "})
            assert renamed.status_code == 200, renamed.text
            assert renamed.json() == {"id": wid, "display_name": "Dự án Q4", "connected": True}

            assert client.delete(f"/api/workspaces/{wid}/connection").status_code == 200
            reconnected = client.post(f"/api/workspaces/{wid}/connection")
            assert reconnected.status_code == 200, reconnected.text
            assert reconnected.json() == {"id": wid, "display_name": "Dự án Q4", "connected": True}
        finally:
            client.delete(f"/api/workspaces/{wid}/connection")


def test_workspace_history_snapshot_preview_and_content(tmp_path, monkeypatch):
    root = tmp_path / "hist"
    root.mkdir(parents=True)
    doc = root / "notes.docx"
    seed = Document()
    seed.add_paragraph("Phiên bản đầu tiên")
    seed.save(doc)
    first_bytes = doc.read_bytes()
    settings = get_settings()
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(settings, "local_workspace_enabled", True)
    monkeypatch.setattr(settings, "storage_dir", tmp_path / "storage")
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        try:
            url = f"/api/workspaces/{wid}"
            rev = client.get(f"{url}/preview", params={"path": "notes.docx"}).json()["revision"]
            edit = {"op": "docx.add_paragraph", "text": "Bản chỉnh sửa thứ hai"}
            updated = client.post(f"{url}/manual-edit", json={"path": "notes.docx", "revision": rev, "edit": edit})
            assert updated.status_code == 200, updated.text

            hist = client.get(f"{url}/history", params={"path": "notes.docx"}).json()
            assert len(hist["versions"]) >= 1
            snap_id = hist["versions"][0]["id"]

            snap_content = client.get(f"{url}/content", params={"path": "notes.docx", "snapshot": snap_id})
            assert snap_content.status_code == 200
            assert snap_content.content == first_bytes

            snap_preview = client.get(f"{url}/preview", params={"path": "notes.docx", "snapshot": snap_id})
            assert snap_preview.status_code == 200
            paragraphs = [p["text"] for p in snap_preview.json()["outline"]["paragraphs"]]
            assert "Phiên bản đầu tiên" in paragraphs
            assert "Bản chỉnh sửa thứ hai" not in paragraphs

            missing = client.get(f"{url}/preview", params={"path": "notes.docx", "snapshot": "0" * 64})
            assert missing.status_code == 409
        finally:
            client.delete(f"{url}/connection")


def test_bridge_mode_filters_out_managed_workspaces_in_recent_and_reconnect(monkeypatch):
    from app.api import workspaces as workspaces_api
    from app.db import SessionLocal
    from app.workspaces import bridge

    origin = "http://127.0.0.1:5173"
    settings = get_settings()
    monkeypatch.setattr(settings, "local_workspace_enabled", True)
    with SessionLocal() as db:
        managed = Workspace(root_id="managed:999:1", root_path="/data/workspaces/Workspace X",
                            display_name="DockerOnly", ancestors=[], rules={})
        db.add(managed)
        db.commit()
        mid = managed.id
    monkeypatch.setattr(bridge, "enabled", lambda: True)
    monkeypatch.setattr(workspaces_api.service, "local", lambda _req: True)
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        listed = client.get("/api/workspaces")
        assert listed.status_code == 200
        assert all(w["id"] != mid for w in listed.json()["workspaces"])
        reconnect = client.post(f"/api/workspaces/{mid}/connection")
        assert reconnect.status_code == 409


def test_manual_edit_persists_and_rejects_stale_revision(tmp_path, monkeypatch):
    from pptx import Presentation

    root = tmp_path / "manual"
    root.mkdir()
    (root / "report.docx").write_bytes(docx_bytes())
    (root / "sales.xlsx").write_bytes(xlsx_bytes())
    deck = Presentation()
    slide = deck.slides.add_slide(deck.slide_layouts[1])
    deck.save(root / "slides.pptx")
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(get_settings(), "storage_dir", tmp_path / ("versions-" + "x" * 115))
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        url = f"/api/workspaces/{wid}"
        try:
            for path, edit in [
                ("report.docx", {"op": "docx.add_paragraph", "text": "Việt 😀"}),
                ("sales.xlsx", {"op": "xlsx.add_sheet", "name": "New"}),
                ("slides.pptx", {"op": "pptx.update_notes", "slide_id": slide.slide_id, "text": "Notes"}),
            ]:
                rev = client.get(url + "/preview", params={"path": path}).json()["revision"]
                body = {"path": path, "revision": rev, "edit": edit}
                response = client.post(url + "/manual-edit", json=body)
                assert response.status_code == 200, response.text
                assert response.json()["revision"] != rev
                assert client.post(url + "/manual-edit", json=body).status_code == 409
            assert Document(root / "report.docx").paragraphs[-1].text == "Việt 😀"
            book = load_workbook(root / "sales.xlsx")
            assert "New" in book.sheetnames
            book.close()
            assert Presentation(root / "slides.pptx").slides[0].notes_slide.notes_text_frame.text == "Notes"
            def apply(path, edit):
                rev = client.get(url + "/preview", params={"path": path}).json()["revision"]
                result = client.post(url + "/manual-edit", json={"path": path, "revision": rev, "edit": edit})
                assert result.status_code == 200, result.text
                return result.json()

            paragraph = len(Document(root / "report.docx").paragraphs) - 1
            apply("report.docx", {"op": "docx.format_text", "paragraph": paragraph, "start": 5, "end": 6, "bold": True})
            runs = Document(root / "report.docx").paragraphs[-1].runs
            assert [r.text for r in runs] == ["Việt ", "😀"]
            assert runs[-1].bold and not runs[0].bold
            apply("report.docx", {"op": "docx.replace_text", "paragraph": paragraph, "start": 0, "end": 4, "text": "Thai"})
            assert Document(root / "report.docx").paragraphs[-1].text == "Thai 😀"
            apply("report.docx", {"op": "docx.format_paragraph", "paragraph": paragraph, "align": "center",
                                  "font_family": "Times New Roman", "font_size": 14})
            apply("report.docx", {"op": "docx.set_margin", "side": "top", "inches": 0.79})
            formatted = Document(root / "report.docx")
            assert all(run.font.name == "Times New Roman" and run.font.size.pt == 14
                       for run in formatted.paragraphs[-1].runs)
            assert formatted.paragraphs[-1].runs[-1].bold
            assert formatted.paragraphs[-1].alignment.name == "CENTER"
            assert formatted.sections[0].top_margin.inches == pytest.approx(0.79, abs=0.001)
            apply("report.docx", {"op": "docx.format_paragraph", "paragraph": paragraph, "toggle_font": "italic"})
            assert all(run.italic for run in Document(root / "report.docx").paragraphs[-1].runs)
            apply("sales.xlsx", {"op": "xlsx.format_range", "sheet": "New", "range": "A1:B2",
                                 "font_family": "Arial", "font_size": 14, "toggle_font": "bold"})
            apply("sales.xlsx", {"op": "xlsx.format_range", "sheet": "New", "range": "A1", "number_format": "@"})
            apply("sales.xlsx", {"op": "xlsx.format_range", "sheet": "New", "range": "A1",
                                 "cell_value": "0012", "toggle_font": "italic"})
            book = load_workbook(root / "sales.xlsx")
            font = book["New"]["B2"].font
            assert (font.name, font.sz, font.bold) == ("Arial", 14, True)
            assert book["New"]["A1"].value == "0012" and book["New"]["A1"].font.italic
            book.close()
            apply("slides.pptx", {"op": "pptx.update_placeholder", "slide_id": slide.slide_id,
                                  "shape_id": slide.shapes.title.shape_id, "text": "Formatted title",
                                  "font_family": "Georgia", "font_size": 22, "toggle_font": "italic"})
            title = Presentation(root / "slides.pptx").slides[0].shapes.title
            font = title.text_frame.paragraphs[0].runs[0].font
            assert (title.text, font.name, font.size.pt, font.italic) == ("Formatted title", "Georgia", 22, True)
            apply("slides.pptx", {"op": "pptx.format_text", "slide_id": slide.slide_id,
                                  "shape_id": title.shape_id, "toggle_font": "italic"})
            assert Presentation(root / "slides.pptx").slides[0].shapes.title.text_frame.paragraphs[0].runs[0].font.italic is False
            revision = apply("sales.xlsx", {"op": "xlsx.format_range", "sheet": "New", "range": "A1", "number_format": "@"})["revision"]
            assert client.put(url + "/cells", json={"path": "sales.xlsx", "revision": revision, "sheet": "New",
                                                     "cells": [{"ref": "A1", "value": "0013"}]}).status_code == 200
            book = load_workbook(root / "sales.xlsx")
            assert book["New"]["A1"].value == "0013"
            book.close()
            new = apply("slides.pptx", {"op": "pptx.add_slide", "slide_id": slide.slide_id})["slide_id"]
            apply("slides.pptx", {"op": "pptx.move_slide", "slide_id": new, "direction": -1})
            assert [s.slide_id for s in Presentation(root / "slides.pptx").slides] == [new, slide.slide_id]
            apply("slides.pptx", {"op": "pptx.delete_slide", "slide_id": new})
            assert [s.slide_id for s in Presentation(root / "slides.pptx").slides] == [slide.slide_id]
        finally:
            client.delete(url + "/connection")


def test_native_scope(tmp_path):
    root = tmp_path / "root"
    root.mkdir()
    outside = tmp_path / "outside.txt"
    outside.write_bytes(b"outside")
    with windows_fs.connect(root) as workspace:
        workspace.create("a.txt", b"first")
        original, revision = workspace.read("a.txt")
        assert original == b"first"
        workspace.replace("a.txt", b"second", revision)
        with pytest.raises(OSError):
            workspace.replace("a.txt", b"stale", revision)
        with pytest.raises(OSError):
            workspace.create("a.txt", b"duplicate")
        with pytest.raises(OSError):
            workspace.read("../outside.txt")
        os.link(outside, root / "alias.txt")
        with pytest.raises(OSError):
            workspace.read("alias.txt")
        workspace.delete("a.txt", workspace.identity("a.txt"))
        assert not (root / "a.txt").exists()
    assert outside.read_bytes() == b"outside"


def test_native_rejects_junction_and_locked_file(tmp_path):
    root = tmp_path / "root"
    root.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "sentinel.txt").write_bytes(b"outside")
    subprocess.run(["cmd.exe", "/c", "mklink", "/J", str(root / "linked"), str(outside)],
                   check=True, capture_output=True)
    with windows_fs.connect(root) as workspace:
        workspace.create("locked.txt", b"original")
        _, revision = workspace.read("locked.txt")
        with windows_fs.opened(root / "locked.txt", windows_fs.READ):
            with pytest.raises(PermissionError):
                workspace.replace("locked.txt", b"update", revision)
        with pytest.raises(OSError):
            workspace.read("linked/sentinel.txt")
        with pytest.raises(OSError):
            workspace.create("linked/new.txt", b"escaped")
    assert (root / "locked.txt").read_bytes() == b"original"
    assert (outside / "sentinel.txt").read_bytes() == b"outside"
    assert not (outside / "new.txt").exists()


def test_failed_write_restores_original(tmp_path, monkeypatch):
    root = tmp_path / "write-error"
    root.mkdir()
    (root / "report.txt").write_bytes(b"original")
    with windows_fs.connect(root) as workspace:
        _, revision = workspace.read("report.txt")
        real_write = windows_fs.write_bytes

        def fail_after_partial_write(handle, data):
            if data == b"updated":
                real_write(handle, b"partial")
                raise OSError("simulated write error")
            real_write(handle, data)

        monkeypatch.setattr(windows_fs, "write_bytes", fail_after_partial_write)
        with pytest.raises(OSError, match="simulated write error"):
            workspace.replace("report.txt", b"updated", revision)
        assert workspace.read("report.txt") == (b"original", revision)


@pytest.mark.anyio
@pytest.mark.parametrize("anyio_backend", ["asyncio"])
async def test_workspace_tools_apply_four_rights_and_recheck_confirmation(tmp_path, monkeypatch, db, chat):
    from app.db import Workspace

    root = tmp_path / "controlled"
    root.mkdir()
    (root / "report.docx").write_bytes(docx_bytes())
    (root / "locked.docx").write_bytes(docx_bytes())
    (root / "remove.doc").write_bytes(b"delete me")
    with windows_fs.connect(root) as connected:
        workspace = Workspace(root_id=connected.id, display_name="controlled", rules={
            "LOCKED.DOCX": {"path": "locked.docx", "file_id": None, "denied": ["edit", "delete"]},
            "FUTURE.DOCX": {"path": "future.docx", "file_id": None, "denied": ["create"]},
        })
        db.add(workspace)
        db.commit()
        monkeypatch.setitem(service.ROOTS, workspace.id, connected)
        confirmations = []

        async def confirm(name, args):
            confirmations.append(args["file"])
            return len(confirmations) > 1

        executor = WorkspaceExecutor(db, chat.id, confirm, workspace.id, workspace.epoch)
        from app.tools.assets import save_asset

        executor.assets_dir = tmp_path / "session-images"
        picture = save_asset(executor.assets_dir, png_bytes(), "image/png")
        image_edit = await executor.run("image_edit", {"image": picture, "rotate": 90})
        assert image_edit.ok, image_edit.data
        assert not (await executor.run("run_python", {"code": "pass"})).ok
        assert (await executor.run("word_inspect", {"file": "locked.docx"})).ok
        assert not (await executor.run("word_replace_paragraph", {"file": "locked.docx", "index": 1, "text": "new"})).ok
        assert not (await executor.run("workspace_delete_file", {"file": "locked.docx"})).ok
        assert confirmations == []
        paragraphs = [{"text": "new"}]
        assert not (await executor.run("word_create_document", {"file": "future.docx", "paragraphs": paragraphs})).ok
        assert (await executor.run("word_create_document", {"file": "allowed.docx", "paragraphs": paragraphs})).ok
        assert Document(root / "allowed.docx").paragraphs[0].text == "new"
        result = await executor.run("word_replace_paragraph", {"file": "report.docx", "index": 1, "text": "Đã sửa."})
        assert result.ok, result.data
        assert Document(root / "report.docx").paragraphs[1].text == "Đã sửa."
        compared = await executor.run("compare_files", {"file": "report.docx", "other": "locked.docx"})
        assert compared.ok and compared.data["summary"]
        snapshots = (await executor.run("workspace_file_history", {"file": "report.docx"})).data["versions"]
        compared = await executor.run("workspace_compare_versions", {"file": "report.docx", "snapshot": snapshots[0]["id"]})
        assert compared.ok and compared.data["summary"]
        assert (await executor.run("workspace_restore_file", {"file": "report.docx", "snapshot": snapshots[0]["id"]})).ok
        assert Document(root / "report.docx").paragraphs[1].text == "Đoạn một."
        inserted = await executor.run("word_insert_image", {
            "file": "report.docx", "image": image_edit.data["created_image"], "after_index": 1})
        assert inserted.ok and len(Document(root / "report.docx").inline_shapes) == 1
        assert not (await executor.run("workspace_delete_file", {"file": "remove.doc"})).ok
        assert (root / "remove.doc").exists()
        assert (await executor.run("workspace_delete_file", {"file": "remove.doc"})).ok
        assert not (root / "remove.doc").exists()

        import httpx
        import json
        from app.tools import system

        async def approve_sandbox(name, args):
            assert name == "run_python" and args["files"] == ["report.docx"]
            return True

        def sandbox(request):
            submitted = json.loads(request.content)
            assert list(submitted["files"]) == ["report.docx"]
            return httpx.Response(200, json={"exit_code": 0, "stdout": "", "stderr": "", "outputs": {
                "made.xlsx": base64.b64encode(xlsx_bytes()).decode(),
            }})

        executor.confirm = approve_sandbox
        monkeypatch.setattr(get_settings(), "sandbox_url", "http://sandbox.test")
        monkeypatch.setattr(system, "_transport", httpx.MockTransport(sandbox))
        generated = await executor.run("run_python", {"code": "pass", "files": ["report.docx"]})
        assert generated.ok, generated.data
        assert generated.data["files"] == ["made.xlsx"] and (root / "made.xlsx").is_file()

        async def revoke_after_confirmation(name, args):
            workspace.epoch += 1
            db.commit()
            return True

        executor.confirm = revoke_after_confirmation
        assert not (await executor.run("workspace_delete_file", {"file": "allowed.docx"})).ok
        assert (root / "allowed.docx").exists()


def test_local_workspace_chat_and_rules(tmp_path, monkeypatch, db):
    root = tmp_path / "workspace"
    root.mkdir()
    (root / "public.doc").write_text("available", encoding="utf-8")
    (root / "private.doc").write_text("secret", encoding="utf-8")
    reports = root / "reports"
    reports.mkdir()
    (reports / "report.doc").write_text("nested", encoding="utf-8")
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000),
                    headers={"origin": origin}) as client:
        assert not client.get("/api/workspaces/capability", headers={"origin": "https://other.test"}).json()["enabled"]
        created = client.post("/api/workspaces", json={})
        assert created.status_code == 200, created.text
        wid = created.json()["id"]
        url = f"/api/workspaces/{wid}"
        try:
            result = client.put(url + "/file-rules", json={"relative_path": "private.doc", "denied": ["read", "edit"]})
            assert result.status_code == 200, result.text
            os.rename(root / "private.doc", root / "renamed.doc")
            rules = client.get(url + "/entries").json()["entries"]
            assert not next(e for e in rules if e["relative_path"] == "renamed.doc")["permissions"]["read"]
            assert client.put(url + "/file-rules", json={"relative_path": "reports/future.xlsx",
                                                        "denied": ["create"]}).status_code == 200
            access = service.WorkspaceAccess(wid)
            starter_paths = set()
            for index in range(2):
                starter = client.post("/api/sessions", json={"workspace_id": wid, "kind": "docx"})
                assert starter.status_code == 200, starter.text
                session = starter.json()
                assert session["workspace_file"] is None and session["workspace_draft"]
                assert not (root / session["files"][0]["name"]).exists()
                canvas_url = f"/api/files/{session['workspace_draft']}/manual-canvas"
                canvas = client.get(canvas_url).json()
                assert canvas["items"] == [] and canvas["add"]
                edit = {"revision": canvas["revision"], "edit": {"op": "docx.add_paragraph", "text": f"Draft {index}"}}
                assert client.post(canvas_url.replace("/manual-canvas", "/manual-edit"), json=edit).status_code == 200
                path = "reports/First.docx" if index == 0 else "Tài liệu mới (2).docx"
                save_url = f"/api/sessions/{session['id']}/save-workspace-draft"
                assert client.post(save_url, json={"path": "../escape.docx"}).status_code >= 400
                published = client.post(save_url, json={"path": path})
                assert published.status_code == 200, published.text
                assert published.json()["workspace_draft"] is None
                assert client.post(save_url, json={"path": path}).status_code == 200
                assert (root / path).is_file()
                assert Document(root / path).paragraphs[0].text == f"Draft {index}"
                assert client.get(f"/api/sessions/{session['id']}").json()["workspace_file"] == path
                starter_paths.add(path)
            saved = db.get(ChatSession, session["id"])
            saved.workspace_file = None
            db.commit()
            assert client.get(f"/api/sessions/{session['id']}").json()["workspace_file"] == path
            assert len(starter_paths) == 2
            assert len(list(root.rglob("*.docx"))) == 2
            close_url = f"/api/sessions/{session['id']}/close-workspace-file"
            assert client.post(close_url, json={"path": path}).json()["files"] == []
            assert client.get(f"/api/sessions/{session['id']}").json()["workspace_file"] is None
            assert (root / path).exists()
            for keep in (False, True):
                pending = client.post("/api/sessions", json={"workspace_id": wid, "kind": "docx"}).json()
                endpoint = f"/api/sessions/{pending['id']}"
                if keep:
                    result = client.post(endpoint + "/save-workspace-draft",
                                         json={"path": "reports/Keep.docx", "close_after_save": True})
                    assert (reports / "Keep.docx").exists()
                else:
                    result = client.post(endpoint + "/close-workspace-file", json={"path": pending["workspace_draft"]})
                    assert not (root / pending["files"][0]["name"]).exists()
                assert result.status_code == 200, result.text
                assert result.json()["files"] == []
                assert client.get(endpoint).json()["workspace_draft"] is None
            with pytest.raises(service.WorkspaceError):
                access.create("reports/FUTURE.XLSX", b"denied")
            with pytest.raises(service.WorkspaceError):
                access.read("renamed.doc")
            sid = client.post("/api/sessions", json={"workspace_id": wid}).json()["id"]
            transcript = client.post(f"/api/sessions/{sid}/transcribe",
                                     files={"audio": ("voice.webm", b"sample", "audio/webm")})
            assert transcript.status_code == 200, transcript.text
            assert transcript.json()["text"]
            assert client.post(f"/api/sessions/{sid}/transcribe", headers={"origin": "https://other.test"},
                               files={"audio": ("voice.webm", b"sample", "audio/webm")}).status_code == 404
            with client.websocket_connect(f"ws://127.0.0.1:5173/ws/sessions/{sid}") as socket:
                socket.send_json({"type": "chat", "text": "Liệt kê tệp",
                                  "images": [{"mime": "image/png", "data": base64.b64encode(png_bytes()).decode()}]})
                events = []
                while not events or events[-1]["type"] != "turn.end":
                    event = socket.receive_json()
                    assert event["type"] != "error", event
                    events.append(event)
                result = next(e for e in events if e["type"] == "message.done")
                assert "public.doc" in result["text"]
                assert "renamed.doc" not in result["text"]
            saved = db.get(ChatSession, sid)
            assert next(message.raw for message in saved.messages if message.role == "user")["images"] == 1
            assert client.delete(f"/api/sessions/{sid}").status_code == 204
            assert (root / "renamed.doc").exists()
            assert client.delete(url + "/connection").status_code == 200
            assert client.get(url + "/entries").status_code == 409
            monkeypatch.setattr(windows_fs, "pick", lambda: str(reports))
            child = client.post("/api/workspaces", json={})
            assert child.status_code == 200, child.text
            child_id = child.json()["id"]
            assert child_id != wid
            try:
                assert client.post("/api/workspaces", json={}).json()["id"] == child_id
                assert client.post(url + "/connection").status_code == 200
                child_access = service.WorkspaceAccess(child_id)
                assert child_access.read("report.doc")[0] == b"nested"
                with pytest.raises(OSError):
                    child_access.read("../public.doc")
                with pytest.raises(service.WorkspaceError):
                    access.create("reports/future.xlsx", b"denied")
            finally:
                client.delete(f"/api/workspaces/{child_id}/connection")
                client.delete(url + "/connection")

            def must_not_pick():
                raise AssertionError("Mở workspace đã lưu không được mở hộp thoại")

            monkeypatch.setattr(windows_fs, "pick", must_not_pick)
            reopened = client.post(url + "/connection")
            assert reopened.status_code == 200, reopened.text
            assert reopened.json() == {"id": wid, "display_name": root.name, "connected": True}
            assert len(client.get(url + "/file-rules").json()["rules"]) == 3
            assert client.delete(url + "/connection").status_code == 200
            db.get(Workspace, wid).root_path = None
            db.commit()
            legacy = client.post(url + "/connection")
            assert legacy.status_code == 200, legacy.text
            db.expire_all()
            assert db.get(Workspace, wid).root_path == str(root)
            assert client.delete(url + "/connection").status_code == 200
            os.rename(root, root.with_name("original-workspace"))
            root.mkdir()
            assert client.post(url + "/connection").status_code == 409
            assert client.get(url + "/entries").status_code == 409
        finally:
            client.delete(url + "/connection")


def test_folder_permissions_are_inherited_and_workspace_filters_formats(tmp_path, monkeypatch):
    root = tmp_path / "office"
    folder = root / "reports"
    nested = folder / "2026"
    nested.mkdir(parents=True)
    formats = {"a.docx", "a.DOC", "a.pptx", "a.PPT", "a.xlsx", "a.XLS"}
    excluded = {"docx", "notes.txt", "secret.docx.exe", "macro.docm"}
    for filename in formats | excluded:
        (nested / filename).write_bytes(b"fixture")
    (root / "public.doc").write_bytes(b"outside the blocked folder")
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000),
                    headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        url = f"/api/workspaces/{wid}"
        access = service.WorkspaceAccess(wid)
        try:
            entries = client.get(url + "/entries", params={"directory": "reports/2026"}).json()["entries"]
            assert {entry["relative_path"].split("/")[-1] for entry in entries} == formats
            for filename in excluded:
                path = f"reports/2026/{filename}"
                with pytest.raises(service.WorkspaceError):
                    access.read(path)
                with pytest.raises(service.WorkspaceError):
                    access.deletion_token(path)
            with pytest.raises(service.WorkspaceError):
                access.create("reports/2026/new.pdf", b"unsupported")

            result = client.put(url + "/file-rules", json={"relative_path": "reports", "directory": True,
                                                          "denied": ["read", "edit", "delete", "create"]})
            assert result.status_code == 200, result.text
            folder.rename(root / "renamed")
            target = "renamed/2026/a.docx"
            rights = client.get(url + "/file-rules/effective", params={"path": target}).json()
            assert set(rights["inherited_denied"]) == set(service.RIGHTS)
            assert rights["denied"] == []
            assert all(not enabled for enabled in rights["permissions"].values())
            with pytest.raises(service.WorkspaceError):
                access.entries("renamed/2026")
            with pytest.raises(service.WorkspaceError):
                access.read(target)
            with pytest.raises(service.WorkspaceError):
                access.replace(target, b"changed", "stale")
            with pytest.raises(service.WorkspaceError):
                access.create("renamed/2026/new.xlsx", b"denied")
            with pytest.raises(service.WorkspaceError):
                access.deletion_token(target)
            assert access.read("public.doc")[0] == b"outside the blocked folder"
            result = client.put(url + "/file-rules", json={"relative_path": "renamed", "directory": True, "denied": []})
            assert result.status_code == 200, result.text
            assert access.read(target)[0] == b"fixture"
        finally:
            client.delete(url + "/connection")


def test_forget_workspace_hides_it_until_folder_is_selected_again(tmp_path, monkeypatch):
    folder = tmp_path / "saved-workspace"
    folder.mkdir()
    original = folder / "keep.doc"
    original.write_text("keep", encoding="utf-8")
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(windows_fs, "pick", lambda: str(folder))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000),
                    headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        url = f"/api/workspaces/{wid}"
        try:
            session = client.post("/api/sessions", json={"workspace_id": wid}).json()
            assert client.put(url + "/file-rules", json={"relative_path": "keep.doc", "denied": ["edit"]}).status_code == 200
            assert client.delete(url, headers={"origin": "https://other.test"}).status_code == 404
            assert client.delete(url).status_code == 204
            assert client.delete(url).status_code == 204
            assert wid not in {item["id"] for item in client.get("/api/workspaces").json()["workspaces"]}
            assert client.post(url + "/connection").status_code == 409
            assert client.get(f"/api/sessions/{session['id']}").json()["workspace_id"] == wid
            assert original.read_text(encoding="utf-8") == "keep"
            restored = client.post("/api/workspaces", json={})
            assert restored.status_code == 200, restored.text
            assert restored.json()["id"] == wid
            assert client.get(url + "/file-rules").json()["rules"] == [
                {"path": "", "denied": ["delete"], "directory": True},
                {"path": "keep.doc", "denied": ["edit"]},
            ]
            assert wid in {item["id"] for item in client.get("/api/workspaces").json()["workspaces"]}
        finally:
            client.delete(url + "/connection")


@pytest.mark.parametrize("select_child", [True, False])
def test_rejects_nested_roots_across_owners(tmp_path, monkeypatch, db, select_child):
    parent = tmp_path / "parent"
    child = parent / "child"
    child.mkdir(parents=True)
    saved, selected = (parent, child) if select_child else (child, parent)
    owner = User(email=f"{tmp_path.name}@example.test", password_hash="unused")
    db.add(owner)
    db.flush()
    with windows_fs.connect(saved) as root:
        db.add(Workspace(root_id=root.id, display_name=saved.name, user_id=owner.id, ancestors=root.ancestors))
        db.commit()

    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(windows_fs, "pick", lambda: str(selected))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000),
                    headers={"origin": origin}) as client:
        result = client.post("/api/workspaces", json={})
        assert result.status_code == 409, result.text
        assert "tài khoản khác" in result.json()["detail"]


def test_workspace_source_and_quick_action(tmp_path, monkeypatch):
    root = tmp_path / "citations"
    root.mkdir()
    (root / "report.docx").write_bytes(docx_bytes())
    (root / "sales.xlsx").write_bytes(xlsx_bytes())
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))
    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000),
                    headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        url = f"/api/workspaces/{wid}"
        try:
            sid = client.post("/api/sessions", json={"workspace_id": wid}).json()["id"]
            provider = MockProvider([
                {"tool_calls": [{"name": "word_inspect", "args": {"file": "report.docx"}}]},
                {"text": "Đoạn hai [S3]"},
                {"tool_calls": [{"name": "word_suggest_edit", "args": {
                    "file": "report.docx", "items": [{"index": 1, "text": "Viết ngắn."}],
                }}]},
                {"text": "Đã đề xuất"},
            ])
            monkeypatch.setattr(ws, "get_provider", lambda cfg: provider)
            with client.websocket_connect(f"ws://127.0.0.1:5173/ws/sessions/{sid}") as socket:
                def send(body):
                    socket.send_json({"type": "chat", "text": "Đọc báo cáo", **body})
                    events = []
                    while not events or events[-1]["type"] != "turn.end":
                        events.append(socket.receive_json())
                        assert events[-1]["type"] != "error", events[-1]
                    return events

                message = next(e for e in send({}) if e["type"] == "message.done")
                source = message["sources"][0]
                assert source["target"]["paragraph"] == 2
                preview = client.get(url + "/preview", params={"path": "report.docx", "paragraph": 2,
                                                               "revision": source["revision"]})
                assert preview.status_code == 200, preview.text
                assert preview.json()["outline"]["paragraphs"][2]["text"] == "Đoạn hai."
                result = send({
                    "quick_action": {"action": "word_shorten", "version": source["version"]},
                    "active_file": "report.docx",
                    "selection": {"file": "report.docx", "paragraphs": [1]},
                })
                assert any(e["type"] == "workspace.changed" for e in result), result
            review = client.get(url + "/suggestions", params={"path": "report.docx"}).json()
            assert len(review["suggestions"]) == 1
            changed = client.post(url + "/suggestions", json={
                "path": "report.docx", "revision": review["revision"],
                "suggestion_id": review["suggestions"][0]["id"], "decision": "accept",
            })
            assert changed.status_code == 200, changed.text
            assert Document(root / "report.docx").paragraphs[1].text == "Viết ngắn."
            workbook = client.get(url + "/preview", params={"path": "sales.xlsx"}).json()
            edited = client.put(url + "/cells", json={"path": "sales.xlsx", "revision": workbook["revision"],
                "sheet": "Doanh thu", "ref": "A1", "value": "Doanh số"})
            assert edited.status_code == 200, edited.text
            assert load_workbook(root / "sales.xlsx")["Doanh thu"]["A1"].value == "Doanh số"
            assert client.get(url + "/content", params={"path": "sales.xlsx", "revision": workbook["revision"]}).status_code == 409
            current = client.get(url + "/preview", params={"path": "sales.xlsx"}).json()["revision"]
            edited = client.put(url + "/cells", json={"path": "sales.xlsx", "revision": current,
                "sheet": "Doanh thu", "cells": [{"ref": "A1", "value": None}, {"ref": "B2", "value": "=1+2"}]})
            assert edited.status_code == 200, edited.text
            sheet = load_workbook(root / "sales.xlsx")["Doanh thu"]
            assert sheet["A1"].value is None and sheet["B2"].value == "=1+2"

            history = client.get(url + "/history", params={"path": "sales.xlsx"}).json()
            assert history["can_undo"] and not history["can_redo"]
            moved = client.post(url + "/version-step", json={
                "path": "sales.xlsx", "revision": history["revision"], "direction": "undo"})
            assert moved.status_code == 200, moved.text
            assert load_workbook(root / "sales.xlsx")["Doanh thu"]["A1"].value == "Doanh số"
            history = client.get(url + "/history", params={"path": "sales.xlsx"}).json()
            assert history["can_redo"]
            moved = client.post(url + "/version-step", json={
                "path": "sales.xlsx", "revision": history["revision"], "direction": "redo"})
            assert moved.status_code == 200, moved.text
            assert load_workbook(root / "sales.xlsx")["Doanh thu"]["B2"].value == "=1+2"

            uploaded = client.post(f"/api/sessions/{sid}/files", files={
                "file": ("sales.xlsx", xlsx_bytes(), "application/octet-stream")})
            assert uploaded.status_code == 200, uploaded.text
            uploaded_path = uploaded.json()["name"]
            assert uploaded_path != "sales.xlsx" and (root / uploaded_path).is_file()
            assert client.put(f"/api/sessions/{sid}/workspace-file", json={"path": "sales.xlsx"}).status_code == 204
            session = client.get(f"/api/sessions/{sid}").json()
            assert session["kind"] == "xlsx" and session["workspace_file"] == "sales.xlsx"
            assert {item["name"] for item in session["files"]} == {"sales.xlsx", uploaded_path}
            image = client.get(url + "/visual", params={"path": "sales.xlsx", "view": "thumbnail"})
            assert image.status_code == 200 and image.content.startswith(b"\x89PNG\r\n\x1a\n")

            provider = MockProvider([
                {"tool_calls": [{"name": "excel_write_cells", "args": {
                    "file": "sales.xlsx", "sheet": "Doanh thu", "cells": [{"ref": "B3", "value": 900}],
                }}]},
                {"text": "Ngoài phạm vi."},
                {"tool_calls": [{"name": "excel_write_cells", "args": {
                    "file": "sales.xlsx", "sheet": "Doanh thu", "cells": [{"ref": "A2", "value": 42}],
                }}]},
                {"tool_calls": [{"name": "excel_write_cells", "args": {
                    "file": uploaded_path, "sheet": "Doanh thu", "cells": [{"ref": "A2", "value": 24}],
                }}]},
                {"text": "Đã sửa hai tệp."},
            ])
            with client.websocket_connect(f"ws://127.0.0.1:5173/ws/sessions/{sid}") as socket:
                outside = send({"selection": {"file": "sales.xlsx", "sheet": "Doanh thu", "range": "A1:A2"}})
                assert any(e["type"] == "tool.error" for e in outside)
                assert load_workbook(root / "sales.xlsx")["Doanh thu"]["B3"].value == 150
                result = send({})
                assert sum(e["type"] == "workspace.changed" for e in result) == 2
            assert load_workbook(root / "sales.xlsx")["Doanh thu"]["A2"].value == 42
            assert load_workbook(root / uploaded_path)["Doanh thu"]["A2"].value == 24
            undone = client.post(f"/api/sessions/{sid}/undo-last")
            assert undone.status_code == 200, undone.text
            assert load_workbook(root / "sales.xlsx")["Doanh thu"]["A2"].value == 1
            assert load_workbook(root / uploaded_path)["Doanh thu"]["A2"].value == 1
        finally:
            client.delete(url + "/connection")


def test_workspace_session_assets_resolve_epoch_and_require_local(tmp_path, monkeypatch):
    from app.db import SessionLocal
    from app.tools.assets import save_asset
    from app.versioning import store

    root = tmp_path / "assets-ws"
    root.mkdir()
    (root / "sales.xlsx").write_bytes(xlsx_bytes())
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(get_settings(), "storage_dir", tmp_path / "storage")
    monkeypatch.setattr(windows_fs, "pick", lambda: str(root))

    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        wid = client.post("/api/workspaces", json={}).json()["id"]
        try:
            with SessionLocal() as db:
                epoch = db.get(Workspace, wid).epoch
            assert epoch >= 1
            sid = client.post("/api/sessions", json={"workspace_id": wid}).json()["id"]
            asset_name = save_asset(store.assets_dir(sid) / f"workspace-{epoch}", png_bytes(), "image/png")

            listed = client.get(f"/api/sessions/{sid}/assets")
            assert listed.status_code == 200, listed.text
            assert listed.json() == [asset_name]

            fetched = client.get(f"/api/sessions/{sid}/assets/{asset_name}")
            assert fetched.status_code == 200, fetched.text
            assert fetched.content.startswith(b"\x89PNG\r\n\x1a\n")

            with TestClient(app, base_url=origin, client=("127.0.0.1", 50000)) as non_local:
                assert non_local.get(f"/api/sessions/{sid}/assets").status_code == 404
                assert non_local.get(f"/api/sessions/{sid}/assets/{asset_name}").status_code == 404
        finally:
            client.delete(f"/api/workspaces/{wid}/connection")


def test_picker_rejects_non_default_desktop_and_releases_lock(monkeypatch):
    origin = "http://127.0.0.1:5173"
    monkeypatch.setattr(get_settings(), "local_workspace_enabled", True)
    monkeypatch.setattr(windows_fs, "_desktop_name", lambda: "exebox-hidden")

    with pytest.raises(PermissionError, match="exebox-hidden"):
        windows_fs.pick()

    with TestClient(app, base_url=origin, client=("127.0.0.1", 50000), headers={"origin": origin}) as client:
        for _ in range(2):
            resp = client.post("/api/workspaces", json={})
            assert resp.status_code == 409
            assert "exebox-hidden" in resp.json()["detail"]
            assert not service.PICKER.locked()
