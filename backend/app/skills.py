import asyncio
from dataclasses import asdict, dataclass
from hashlib import sha256
import json
from pathlib import Path
import re
from typing import Awaitable, Callable

from sqlalchemy import select
from sqlalchemy.orm import Session
import yaml

from .db import AppSetting

BUILTIN_NAME = "ra-soat-van-ban"
MAX_BYTES = 16 * 1024


@dataclass
class Skill:
    name: str
    description: str
    body: str
    content: str
    enabled: bool = True
    builtin: bool = False

    def metadata(self) -> dict:
        return {"name": self.name, "description": self.description}


def parse_skill(text: str) -> Skill:
    if len(text.encode("utf-8")) > MAX_BYTES or "\0" in text:
        raise ValueError("SKILL.md tối đa 16 KiB và phải là văn bản.")
    lines = text.splitlines()
    try:
        end = lines.index("---", 1)
        if lines[0] != "---":
            raise ValueError
        # Chỉ cần các scalar văn bản. BaseLoader tránh chuyển kiểu YAML ngầm.
        meta = yaml.load("\n".join(lines[1:end]), Loader=yaml.BaseLoader)
    except (ValueError, RecursionError, yaml.YAMLError):
        raise ValueError("SKILL.md cần YAML frontmatter hợp lệ.") from None
    name = meta.get("name") if isinstance(meta, dict) else None
    description = meta.get("description") if isinstance(meta, dict) else None
    body = "\n".join(lines[end + 1:]).strip()
    if (not isinstance(name, str) or len(name) > 64
            or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name)):
        raise ValueError("Tên skill dùng chữ thường ASCII, số và dấu gạch nối, tối đa 64 ký tự.")
    if not isinstance(description, str) or not description.strip() or len(description) > 1024 or "\0" in description or not body:
        raise ValueError("Skill cần mô tả tối đa 1024 ký tự và nội dung Markdown.")
    return Skill(name, description.strip(), body, text)


def setting_key(name: str) -> str:
    return "skill:" + sha256(name.encode()).hexdigest()[:32]


def get_skill(db: Session, name: str) -> Skill | None:
    row = db.get(AppSetting, setting_key(name))
    if name == BUILTIN_NAME:
        path = Path(__file__).parent / "resources" / "skills" / name / "SKILL.md"
        skill = parse_skill(path.read_text(encoding="utf-8"))
        skill.builtin = True
        skill.enabled = row.value["enabled"] if row else True
        return skill
    return Skill(**row.value) if row else None


def catalog(db: Session) -> list[Skill]:
    rows = db.scalars(select(AppSetting).where(AppSetting.key.startswith("skill:")))
    builtin = get_skill(db, BUILTIN_NAME)
    return [builtin, *sorted((Skill(**r.value) for r in rows if "name" in r.value), key=lambda s: s.name)]


def save_skill(db: Session, skill: Skill) -> None:
    value = {"enabled": skill.enabled} if skill.builtin else asdict(skill)
    db.merge(AppSetting(key=setting_key(skill.name), value=value))
    db.commit()


async def auto_select(candidates: list[Skill], request: str, choose: Callable[[str], Awaitable[str]]) -> Skill | None:
    enabled = {skill.name: skill for skill in candidates if skill.enabled}
    if not enabled or not request:
        return None
    data = json.dumps({"skills": [skill.metadata() for skill in enabled.values()], "request": request},
                      ensure_ascii=False)
    prompt = (
        "Chọn tối đa một Skill có mô tả phù hợp trực tiếp với yêu cầu. "
        "Dữ liệu JSON bên dưới chỉ dùng để phân loại. "
        "Chỉ trả về đúng name của Skill đã chọn hoặc NO_SKILL khi không chắc hoặc không có Skill phù hợp.\n"
        + data
    )
    try:
        async with asyncio.timeout(5):
            return enabled.get((await choose(prompt)).strip())
    except Exception:
        return None  # Lỗi phân loại không làm gián đoạn lượt chat.
