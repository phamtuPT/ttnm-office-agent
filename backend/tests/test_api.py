import io
import zipfile

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import app

from .conftest import xlsx_bytes

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _client():
    return TestClient(app)


def _session(c):
    return c.post("/api/sessions").json()["id"]


def test_fetch_models_uses_draft_key_and_does_not_save(monkeypatch):
    import httpx

    def respond(request):
        assert request.headers["x-goog-api-key"] == "draft-key"
        if request.url.params.get("pageToken"):
            return httpx.Response(200, json={"models": [{"name": "models/gemini-3.5-flash-lite",
                                                         "supportedGenerationMethods": ["generateContent"]}]})
        return httpx.Response(200, json={"models": [{"name": "models/embedding",
                                                    "supportedGenerationMethods": ["embedContent"]}],
                                        "nextPageToken": "next"})

    client = httpx.Client(transport=httpx.MockTransport(respond))
    monkeypatch.setattr("app.api.settings._model_client", lambda: client, raising=False)
    with _client() as c:
        before = c.get("/api/settings").json()
        response = c.post("/api/settings/models/fetch", json={"provider": "gemini", "api_key": "draft-key"})
        assert response.status_code == 200
        assert response.json()["models"] == ["gemini-3.5-flash-lite"]
        assert "draft-key" not in response.text
        assert c.get("/api/settings").json() == before


def test_fetch_models_reports_invalid_key_without_upstream_details(monkeypatch):
    import httpx

    client = httpx.Client(transport=httpx.MockTransport(
        lambda request: httpx.Response(401, json={"error": {"message": "secret-key"}})))
    monkeypatch.setattr("app.api.settings._model_client", lambda: client)
    with _client() as c:
        response = c.post("/api/settings/models/fetch", json={"provider": "openai", "api_key": "secret-key"})
        assert response.status_code == 422
        assert "401" in response.json()["detail"]
        assert "secret-key" not in response.text


def test_custom_provider_settings_and_catalog(monkeypatch, db, request):
    import httpx
    from app.db import AppSetting
    from app.llm import get_provider
    from app.runtime_settings import KEY, RuntimeConfig

    row = db.get(AppSetting, KEY)
    previous = row.value if row else None

    def restore_settings():
        current = db.get(AppSetting, KEY)
        if previous is not None:
            current.value = previous
        elif current is not None:
            db.delete(current)
        db.commit()

    request.addfinalizer(restore_settings)

    def respond(request):
        assert request.url.path == "/v1/models"
        assert request.headers.get("Authorization") == (
            "Bearer custom-key" if request.url.host == "provider.example" else None
        )
        return httpx.Response(200, json={"data": [{"id": "custom-model"}]})

    monkeypatch.setattr("app.api.settings._model_client", lambda: httpx.Client(
        transport=httpx.MockTransport(respond)))
    with _client() as c:
        patch = {"provider": "custom", "custom_name": "My Provider",
                 "custom_base_url": "https://provider.example/v1/",
                 "models": {"custom": {"agent": "custom-model", "lite": "small-model"}},
                 "api_keys": {"custom": "custom-key"}}
        draft = {k: patch[k] for k in ("provider", "custom_base_url")}
        assert c.post("/api/settings/models/fetch", json={**draft, "api_key": "custom-key"}).json()["models"] == ["custom-model"]
        response = c.put("/api/settings", json=patch)
        assert response.status_code == 200
        saved = c.get("/api/settings").json()
        assert saved["custom_name"] == "My Provider"
        assert saved["has_key"]["custom"]
        assert "custom-key" not in response.text
        provider = get_provider(RuntimeConfig(**saved, api_keys=patch["api_keys"]))
        assert (provider.base_url, provider.model, provider.lite_model) == (
            "https://provider.example/v1", "custom-model", "small-model")
        assert c.post("/api/settings/models/fetch", json=draft).status_code == 200
        changed = {**draft, "custom_base_url": "https://other.example/v1"}
        assert c.post("/api/settings/models/fetch", json=changed).status_code == 200
        assert c.put("/api/settings", json=changed).json()["has_key"]["custom"] is False
        assert c.put("/api/settings", json={**changed, "custom_base_url": "file:///tmp"}).status_code == 400


def test_review_word_suggestions_individually():
    from docx import Document
    from app.tools.word import _suggest

    doc = Document()
    doc.add_paragraph().add_run("Giữ chữ đậm").bold = True
    doc.add_paragraph("Cũ " * 120)
    _suggest(doc, 0, "Giữ chữ đậm")
    _suggest(doc, 1, "Mới")
    buf = io.BytesIO()
    doc.save(buf)
    with _client() as c:
        sid = _session(c)
        fid = c.post(f"/api/sessions/{sid}/files", files={"file": ("a.docx", buf.getvalue())}).json()["id"]
        url = f"/api/files/{fid}/suggestions"
        review = c.get(url).json()
        first, second = review["suggestions"]
        assert len(second["before"]) > 300
        action = f"{url}/{first['id']}/resolve"
        from concurrent.futures import ThreadPoolExecutor

        body = {"revision": review["revision"], "decision": "accept"}
        with ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(executor.map(lambda _: c.post(action, json=body), range(2)))
        assert sorted(r.status_code for r in responses) == [200, 409]
        response = next(r for r in responses if r.status_code == 200)
        assert response.json()["file"]["current_version"] == 2
        assert c.post(action, json={"revision": review["revision"], "decision": "reject"}).status_code == 409
        review = c.get(url).json()
        assert review["suggestions"] == [second]
        assert c.post(f"{url}/{second['id']}/resolve", json={"revision": review["revision"], "decision": "reject"}).status_code == 200
        result = Document(io.BytesIO(c.get(f"/api/files/{fid}/content").content))
        assert result.paragraphs[0].runs[0].bold
        assert result.paragraphs[1].text == "Cũ " * 120
        assert c.post(f"/api/files/{fid}/undo").status_code == 200
        assert c.get(url).json()["suggestions"] == [second]


def test_upload_outline_and_chat_over_ws():
    with _client() as c:
        sid = _session(c)
        f = c.post(f"/api/sessions/{sid}/files", files={"file": ("dt.xlsx", xlsx_bytes(), XLSX)}).json()
        assert f["kind"] == "xlsx" and f["current_version"] == 1
        assert c.get(f"/api/files/{f['id']}/outline").json()["sheets"][0]["name"] == "Doanh thu"

        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            ws.send_json({"type": "chat", "text": "Xin chào"})
            events = []
            while not events or events[-1]["type"] != "turn.end":
                events.append(ws.receive_json())
            types = [e["type"] for e in events]
            assert types[0] == "turn.start" and "tool.start" in types and "message.done" in types
            assert "dt.xlsx" in next(e for e in events if e["type"] == "message.done")["text"]
            assert ws.receive_json()["type"] == "session.title"

        msgs = c.get(f"/api/sessions/{sid}/messages").json()
        assert [m["role"] for m in msgs] == ["user", "model"]
        assert msgs[0]["text"] == "Xin chào"


def test_rejects_bad_uploads():
    with _client() as c:
        sid = _session(c)
        assert c.post(f"/api/sessions/{sid}/files", files={"file": ("a.txt", b"hi", "text/plain")}).status_code == 400
        assert c.post(f"/api/sessions/{sid}/files", files={"file": ("a.xlsx", b"not zip", XLSX)}).status_code == 400

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("[Content_Types].xml", "<x/>")
            z.writestr("xl/vbaProject.bin", b"macro")
        r = c.post(f"/api/sessions/{sid}/files", files={"file": ("m.xlsx", buf.getvalue(), XLSX)})
        assert r.status_code == 400 and "macro" in r.json()["detail"]


def test_source_metadata_survives_reload_and_checks_revision(monkeypatch):
    from docx import Document
    from app.llm.mock import MockProvider

    provider = MockProvider([
        {"tool_calls": [
            {"name": "excel_read_range", "args": {"file": "a.xlsx", "sheet": "Doanh thu", "range": "A1:B2"}},
            {"name": "word_inspect", "args": {"file": "b.docx"}},
        ]},
        {"text": "Dữ liệu [S1]; báo cáo [S2] [S99]"},
    ])
    monkeypatch.setattr("app.api.ws.get_provider", lambda cfg: provider)
    with _client() as c:
        sid = _session(c)
        f = c.post(f"/api/sessions/{sid}/files", files={"file": ("a.xlsx", xlsx_bytes(), XLSX)}).json()
        doc = Document()
        doc.add_paragraph("Báo cáo đối chiếu")
        buf = io.BytesIO()
        doc.save(buf)
        word = c.post(f"/api/sessions/{sid}/files", files={"file": ("b.docx", buf.getvalue())}).json()
        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            events = _chat(ws, {"type": "chat", "text": "Đọc nguồn"})
        done = next(e for e in events if e["type"] == "message.done")
        source, word_source = done["sources"]
        assert "S99" not in done["text"]
        assert source["file_id"] == f["id"]
        assert source["target"] == {"kind": "xlsx", "sheet": "Doanh thu", "range": "A1:B2"}
        assert word_source["file_id"] == word["id"]
        assert word_source["target"] == {"kind": "docx", "paragraph": 0}
        assert c.get(f"/api/sessions/{sid}/messages").json()[-1]["sources"] == [source, word_source]
        url = f"/api/files/{f['id']}/source-location"
        body = {"revision": source["revision"], "target": source["target"]}
        assert c.post(url, json=body).status_code == 200
        edited = c.put(f"/api/files/{f['id']}/cells", json={"sheet": "Doanh thu", "cells": [{"ref": "A1", "value": "Đã đổi"}]})
        assert edited.status_code == 200
        assert c.post(url, json=body).status_code == 409
        assert c.get(f"/api/files/{f['id']}/content", params={"revision": source["revision"]}).status_code == 409


def test_quick_excel_only_reads_the_selected_cell(monkeypatch):
    from app.llm.mock import MockProvider

    read = {"name": "excel_read_range", "args": {"file": "a.xlsx", "sheet": "Doanh thu", "range": "A1"}}
    provider = MockProvider([
        {"tool_calls": [
            {**read, "args": {**read["args"], "range": "A1:B2"}},
            {"name": "excel_write_cells", "args": {}},
            read,
        ]},
        {"text": "Ô đã chọn [S1]"},
    ])
    monkeypatch.setattr("app.api.ws.get_provider", lambda cfg: provider)
    with _client() as c:
        sid = _session(c)
        c.post(f"/api/sessions/{sid}/files", files={"file": ("a.xlsx", xlsx_bytes(), XLSX)})
        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            events = _chat(ws, {"type": "chat", "text": "Tóm tắt", "active_file": "a.xlsx",
                                "selection": {"file": "a.xlsx", "sheet": "Doanh thu", "range": "A1"},
                                "quick_action": {"action": "excel_summarize", "version": 1}})
        assert len([e for e in events if e["type"] == "tool.error"]) == 2
        assert not any(e["type"] == "file.changed" for e in events)
        assert next(e for e in events if e["type"] == "message.done")["sources"][0]["target"]["range"] == "A1"


def test_path_traversal_name_is_sanitized():
    with _client() as c:
        sid = _session(c)
        f = c.post(f"/api/sessions/{sid}/files", files={"file": ("../../evil.xlsx", xlsx_bytes(), XLSX)}).json()
        assert f["name"] == "evil.xlsx"


def test_undo_without_changes_conflicts():
    with _client() as c:
        sid = _session(c)
        f = c.post(f"/api/sessions/{sid}/files", files={"file": ("x.xlsx", xlsx_bytes(), XLSX)}).json()
        assert c.post(f"/api/files/{f['id']}/undo").status_code == 409


def test_unknown_session_ws_closes():
    with _client() as c:
        with pytest.raises(WebSocketDisconnect) as e:
            with c.websocket_connect("/ws/sessions/khong-co"):
                pass
        assert e.value.code == 4404


def _chat(ws, payload):
    ws.send_json(payload)
    events = []
    while not events or events[-1]["type"] != "turn.end":
        events.append(ws.receive_json())
    return events


def test_settings_never_return_api_keys():
    with _client() as c:
        r = c.put("/api/settings", json={"provider": "gemini", "api_keys": {"gemini": "AIza-bi-mat-123"},
                                         "models": {"gemini": {"agent": "gemini-3.8-flash"}}})
        assert r.status_code == 200 and "AIza-bi-mat-123" not in r.text and r.json()["has_key"]["gemini"] is True
        g = c.get("/api/settings")
        assert "AIza-bi-mat-123" not in g.text and g.json()["provider"] == "gemini"
        assert c.put("/api/settings", json={"provider": "khong-co"}).status_code == 400
        c.put("/api/settings", json={"provider": "mock", "api_keys": {"gemini": ""}})
        assert c.get("/api/settings").json()["provider"] == "mock"


def test_switching_provider_takes_effect_without_restart():
    with _client() as c:
        sid = _session(c)
        c.put("/api/settings", json={"provider": "openai", "api_keys": {"openai": ""}})
        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            ws.send_json({"type": "chat", "text": "xin chào"})
            err = ws.receive_json()
            assert err["type"] == "error" and "openai" in err["message"].lower()
            c.put("/api/settings", json={"provider": "mock"})
            assert "message.done" in [e["type"] for e in _chat(ws, {"type": "chat", "text": "xin chào"})]


def test_image_is_saved_as_asset_and_context_mentions_it():
    import base64
    from .conftest import png_bytes
    with _client() as c:
        sid = _session(c)
        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            _chat(ws, {"type": "chat", "text": "Chuyển ảnh thành bảng",
                       "images": [{"mime": "image/png", "data": base64.b64encode(png_bytes()).decode()}]})
        assert c.get(f"/api/sessions/{sid}/assets").json() == ["anh-1.jpg"]
        assert c.get(f"/api/sessions/{sid}/assets/anh-1.jpg").status_code == 200
        assert c.get(f"/api/sessions/{sid}/assets/..%2Fapp.db").status_code == 404


def test_turn_metrics_and_undo_last():
    with _client() as c:
        sid = _session(c)
        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            _chat(ws, {"type": "chat", "text": "chào"})
        turns = c.get(f"/api/sessions/{sid}/turns").json()
        assert turns[0]["status"] == "done" and turns[0]["steps"] == 2 and turns[0]["duration_ms"] is not None
        assert c.post(f"/api/sessions/{sid}/undo-last").status_code == 409


def test_pages_endpoint_without_libreoffice(monkeypatch):
    from app.preview import render
    from .conftest import pptx_bytes
    monkeypatch.setattr(render, "available", lambda: False)
    with _client() as c:
        sid = _session(c)
        f = c.post(f"/api/sessions/{sid}/files", files={"file": ("s.pptx", pptx_bytes(), "application/octet-stream")}).json()
        assert c.get(f"/api/files/{f['id']}/pages").json() == {"available": False, "pages": 0}


def test_home_flow_create_by_kind_list_rename_delete():
    with _client() as c:
        s = c.post("/api/sessions", json={"kind": "xlsx"}).json()
        assert s["title"] == "Bảng tính mới" and s["kind"] == "xlsx" and s["files"][0]["name"] == "Bảng tính mới.xlsx"
        assert c.get(f"/api/files/{s['files'][0]['id']}/outline").json()["sheets"][0]["name"] == "Trang tính 1"
        for kind in ("docx", "pptx"):
            assert c.post("/api/sessions", json={"kind": kind}).json()["kind"] == kind
        empty = c.post("/api/sessions").json()
        assert empty["kind"] is None and empty["files"] == []

        listed = c.get("/api/sessions").json()
        assert {"id", "title", "updated_at", "kind", "files", "message_count"} <= set(listed[0])
        assert s["id"] in [x["id"] for x in listed]

        assert c.patch(f"/api/sessions/{s['id']}", json={"title": "Doanh thu Q3"}).json()["title"] == "Doanh thu Q3"
        assert c.delete(f"/api/sessions/{s['id']}").status_code == 204
        assert c.get(f"/api/sessions/{s['id']}").status_code == 404
        assert s["id"] not in [x["id"] for x in c.get("/api/sessions").json()]


def test_session_thumbnails_for_each_kind(monkeypatch):
    from app.preview import render
    from .conftest import docx_bytes, pptx_bytes
    monkeypatch.setattr(render, "available", lambda: False)
    with _client() as c:
        sid = _session(c)
        for name, data in [("t.xlsx", xlsx_bytes()), ("t.docx", docx_bytes()), ("t.pptx", pptx_bytes())]:
            f = c.post(f"/api/sessions/{sid}/files", files={"file": (name, data, "application/octet-stream")}).json()
            r = c.get(f"/api/files/{f['id']}/thumbnail.png")
            assert r.status_code == 200 and r.content[:4] == b"\x89PNG", name
            assert c.get(f"/api/files/{f['id']}/thumbnail.png").content == r.content  # lấy từ cache
        s = c.get(f"/api/sessions/{sid}").json()
        assert s["preview"]["kind"] == "pptx"  # tệp mới nhất làm ảnh xem trước
        assert c.post("/api/sessions").json()["preview"] is None


def test_edit_cells_directly():
    import openpyxl

    from .conftest import xlsx_bytes
    with _client() as c:
        sid = _session(c)
        f = c.post(f"/api/sessions/{sid}/files", files={"file": ("so.xlsx", xlsx_bytes(), "application/octet-stream")}).json()
        r = c.put(f"/api/files/{f['id']}/cells", json={"sheet": "Doanh thu", "cells": [
            {"ref": "c1", "value": "Ghi chú"}, {"ref": "B2", "value": "3,5"}, {"ref": "B5", "value": "=SUM(B2:B4)"},
            {"ref": "A4", "value": ""}]})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["file"]["current_version"] == 2 and body["diff"]["cells"]
        ws = openpyxl.load_workbook(io.BytesIO(c.get(f"/api/files/{f['id']}/content").content))["Doanh thu"]
        assert (ws["C1"].value, ws["B2"].value, ws["B5"].value, ws["A4"].value) == ("Ghi chú", 3.5, "=SUM(B2:B4)", None)
        bad = c.put(f"/api/files/{f['id']}/cells", json={"sheet": "Doanh thu", "cells": [{"ref": "B6", "value": "=SUMM(B2)"}]})
        assert bad.status_code == 422 and "Công thức" in bad.json()["detail"]
        assert c.post(f"/api/files/{f['id']}/undo").json()["current_version"] == 1  # sửa tay cũng hoàn tác được
def test_word_join_previous_preserves_runs_and_respects_table_boundaries():
    from io import BytesIO

    import pytest
    from docx import Document

    from app.tools.registry import ToolError
    from app.workspaces.manual import Edit, edit_word

    document = Document()
    document.add_paragraph("Above").runs[0].bold = True
    document.add_paragraph("Below").runs[0].italic = True
    document.add_table(rows=1, cols=1)
    document.add_paragraph("After table")
    source = BytesIO()
    document.save(source)
    data = source.getvalue()

    updated, _ = edit_word(data, Edit(op="docx.join_previous", paragraph=1, start=0, end=5, text="Updated"))
    merged = Document(BytesIO(updated))
    assert [p.text for p in merged.paragraphs] == ["AboveUpdated", "After table"]
    assert merged.paragraphs[0].runs[0].bold
    assert merged.paragraphs[0].runs[1].italic
    with pytest.raises(ToolError):
        edit_word(data, Edit(op="docx.join_previous", paragraph=2))


def test_messages_persist_tool_logs_and_can_undo(monkeypatch):
    from app.llm.mock import MockProvider
    from .conftest import xlsx_bytes

    provider = MockProvider([
        {"tool_calls": [{"name": "excel_write_cells", "args": {
            "file": "so.xlsx", "sheet": "Doanh thu", "cells": [{"ref": "B2", "value": 999}],
        }}]},
        {"text": "Đã cập nhật ô B2."},
    ])
    monkeypatch.setattr("app.api.ws.get_provider", lambda _cfg: provider)
    with _client() as c:
        c.put("/api/settings", json={"provider": "mock"})
        sid = _session(c)
        c.post(f"/api/sessions/{sid}/files", files={"file": ("so.xlsx", xlsx_bytes(), "application/octet-stream")})
        with c.websocket_connect(f"/ws/sessions/{sid}") as ws:
            ws.send_json({"type": "chat", "text": "Sửa B2 thành 999"})
            while True:
                if ws.receive_json()["type"] == "turn.end":
                    break
        msgs = c.get(f"/api/sessions/{sid}/messages").json()
        model_msgs = [m for m in msgs if m["role"] == "model"]
        assert len(model_msgs) == 1
        assert model_msgs[0]["can_undo"] is True
        assert [t["name"] for t in model_msgs[0]["tools"]] == ["excel_write_cells"]
        assert model_msgs[0]["tools"][0]["ok"] is True

        assert c.post(f"/api/sessions/{sid}/undo-last").status_code == 200
        msgs_after = c.get(f"/api/sessions/{sid}/messages").json()
        model_after = [m for m in msgs_after if m["role"] == "model"]
        assert model_after[0]["can_undo"] is False
        assert [t["name"] for t in model_after[0]["tools"]] == ["excel_write_cells"]
