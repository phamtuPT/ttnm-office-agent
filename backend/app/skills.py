import asyncio
from dataclasses import asdict, dataclass, field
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
BUILTIN_DIR = Path(__file__).parent / "resources" / "skills"
VALID_KINDS = ("docx", "xlsx", "pptx")
MAX_BYTES = 16 * 1024


def builtin_names() -> list[str]:
    names = {p.parent.name for p in BUILTIN_DIR.glob("*/SKILL.md") if p.parent.is_dir()}
    ordered = [BUILTIN_NAME] if BUILTIN_NAME in names else []
    ordered.extend(sorted(n for n in names if n != BUILTIN_NAME))
    return ordered


@dataclass
class Skill:
    name: str
    description: str
    body: str
    content: str
    enabled: bool = True
    builtin: bool = False
    title: str = ""
    kinds: list[str] = field(default_factory=list)

    def metadata(self) -> dict:
        return {
            "name": self.name,
            "description": self.description,
            "title": self.title,
            "kinds": list(self.kinds),
        }


def _parse_kinds(raw: object) -> list[str]:
    items = raw if isinstance(raw, list) else raw.split(",") if isinstance(raw, str) else []
    out: list[str] = []
    for item in items:
        if isinstance(item, str):
            k = item.strip().lower()
            if k in VALID_KINDS and k not in out:
                out.append(k)
    return out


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
    raw_title = meta.get("title") if isinstance(meta, dict) else None
    title = raw_title.strip()[:80] if isinstance(raw_title, str) and "\0" not in raw_title else ""
    kinds = _parse_kinds(meta.get("kinds") if isinstance(meta, dict) else None)
    body = "\n".join(lines[end + 1:]).strip()
    if (not isinstance(name, str) or len(name) > 64
            or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", name)):
        raise ValueError("Tên skill dùng chữ thường ASCII, số và dấu gạch nối, tối đa 64 ký tự.")
    if not isinstance(description, str) or not description.strip() or len(description) > 1024 or "\0" in description or not body:
        raise ValueError("Skill cần mô tả tối đa 1024 ký tự và nội dung Markdown.")
    return Skill(name, description.strip(), body, text, title=title, kinds=kinds)


def setting_key(name: str) -> str:
    return "skill:" + sha256(name.encode()).hexdigest()[:32]


def _load_builtin(name: str, row: AppSetting | None) -> Skill | None:
    path = BUILTIN_DIR / name / "SKILL.md"
    if not path.is_file():
        return None
    skill = parse_skill(path.read_text(encoding="utf-8"))
    skill.builtin = True
    skill.enabled = bool(row.value.get("enabled", True)) if row and isinstance(row.value, dict) else True
    return skill


def _from_row(value: dict) -> Skill:
    return Skill(
        name=value["name"],
        description=value["description"],
        body=value["body"],
        content=value["content"],
        enabled=bool(value.get("enabled", True)),
        builtin=bool(value.get("builtin", False)),
        title=value.get("title", "") if isinstance(value.get("title"), str) else "",
        kinds=_parse_kinds(value.get("kinds")),
    )


def get_skill(db: Session, name: str) -> Skill | None:
    row = db.get(AppSetting, setting_key(name))
    if name in set(builtin_names()):
        return _load_builtin(name, row)
    return _from_row(row.value) if row and isinstance(row.value, dict) and "name" in row.value else None


def catalog(db: Session) -> list[Skill]:
    rows = list(db.scalars(select(AppSetting).where(AppSetting.key.startswith("skill:"))))
    row_by_key = {r.key: r for r in rows}
    builtins = builtin_names()
    builtin_keys = {setting_key(n) for n in builtins}
    builtin_set = set(builtins)
    items = [s for n in builtins if (s := _load_builtin(n, row_by_key.get(setting_key(n)))) is not None]
    custom = sorted(
        (
            _from_row(r.value)
            for r in rows
            if r.key not in builtin_keys
            and isinstance(r.value, dict)
            and "name" in r.value
            and r.value["name"] not in builtin_set
        ),
        key=lambda s: s.name,
    )
    return [*items, *custom]


def save_skill(db: Session, skill: Skill) -> None:
    value = {"enabled": skill.enabled} if skill.builtin else asdict(skill)
    db.merge(AppSetting(key=setting_key(skill.name), value=value))
    db.commit()


async def auto_select(
    candidates: list[Skill],
    request: str,
    choose: Callable[[str], Awaitable[str]],
    active_kind: str | None = None,
) -> Skill | None:
    enabled = {
        skill.name: skill
        for skill in candidates
        if skill.enabled and (not active_kind or not skill.kinds or active_kind in skill.kinds)
    }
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
