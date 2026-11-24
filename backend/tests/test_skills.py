import asyncio
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from app.main import app
from app import skills


def test_auto_select_uses_metadata_and_accepts_only_enabled_skill():
    sample = skills.parse_skill("---\nname: bien-ban\ndescription: Soạn biên bản\n---\nHướng dẫn riêng.")
    disabled = skills.parse_skill("---\nname: cu\ndescription: Bản cũ\n---\nBản cũ.")
    disabled.enabled = False
    choose = AsyncMock(side_effect=["bien-ban", "cu", "none", "Dùng bien-ban", TimeoutError()])
    for expected in [sample, None, None, None, None]:
        assert asyncio.run(skills.auto_select([sample, disabled], "Soạn biên bản họp", choose)) == expected
    prompt = choose.await_args.args[0]
    assert "Soạn biên bản họp" in prompt and "bien-ban" in prompt
    assert "Bản cũ" not in prompt and "Hướng dẫn riêng" not in prompt


def test_import_replace_disable_and_delete():
    content = "---\nname: bien-ban\ndescription: Soạn biên bản\n---\nDùng mẫu A."
    with TestClient(app) as client:
        url = "/api/skills/bien-ban"
        try:
            assert client.put(url, json={"content": content}).status_code == 200
            assert client.patch(url, json={"enabled": False}).status_code == 200
            assert client.put(url, json={"content": content.replace("mẫu A", "mẫu B")}).status_code == 200
            assert "bien-ban" not in [s["name"] for s in client.get("/api/skills").json()]
            assert client.put(url, json={"content": content + "a" * 16384}).status_code == 422
            assert client.put(url, json={"content": content.rsplit("\n", 1)[0]}).status_code == 422
        finally:
            client.delete(url)
        assert all(s["name"] != "bien-ban" for s in client.get("/api/skills/manage").json())
