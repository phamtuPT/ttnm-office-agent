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


def test_builtin_office_catalog_and_kind_filter():
    with TestClient(app) as client:
        items = client.get("/api/skills").json()
        names = {s["name"] for s in items}
        expected = {
            "ra-soat-van-ban", "business-report", "meeting-minutes", "contract-drafter",
            "sop-writer", "weekly-report", "data-analyst", "data-cleaning",
            "kpi-dashboard", "budget-planner", "expense-report", "slide-planner",
            "executive-deck", "course-slides",
        }
        assert expected <= names
        by_name = {s["name"]: s for s in items}
        assert by_name["data-analyst"]["kinds"] == ["xlsx"]
        assert by_name["slide-planner"]["kinds"] == ["pptx"]
        assert by_name["business-report"]["title"] == "Báo cáo kinh doanh"
        assert client.delete("/api/skills/data-analyst").status_code == 409

    loaded = [skills.parse_skill(
        (skills.BUILTIN_DIR / n / "SKILL.md").read_text(encoding="utf-8")
    ) for n in ("business-report", "data-analyst", "slide-planner")]
    choose = AsyncMock(return_value="data-analyst")
    picked = asyncio.run(skills.auto_select(loaded, "Phân tích bảng này", choose, active_kind="xlsx"))
    assert picked is not None and picked.name == "data-analyst"
    classifier_prompt = choose.await_args.args[0]
    assert "data-analyst" in classifier_prompt
    assert "business-report" not in classifier_prompt
    assert "slide-planner" not in classifier_prompt

    all_loaded = [skills.parse_skill((skills.BUILTIN_DIR / n / "SKILL.md").read_text(encoding="utf-8")) for n in skills.builtin_names()]
    assert len(all_loaded) == 14
    draft_first_bodies = {s.name: s.body for s in all_loaded}
    for name in ("slide-planner", "meeting-minutes", "contract-drafter", "budget-planner", "executive-deck"):
        assert "[Cần điền" in draft_first_bodies[name] or "[Chưa rõ]" in draft_first_bodies[name]
