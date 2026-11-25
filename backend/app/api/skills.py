from dataclasses import asdict

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import skills
from ..auth import current_user, require_admin
from ..db import AppSetting
from .deps import get_db

router = APIRouter(prefix="/api/skills", tags=["skills"])


class ImportSkill(BaseModel):
    content: str = Field(max_length=skills.MAX_BYTES)


class ToggleSkill(BaseModel):
    enabled: bool


@router.get("")
def list_skills(db: Session = Depends(get_db), _user=Depends(current_user)):
    return [s.metadata() for s in skills.catalog(db) if s.enabled]


@router.get("/manage")
def manage_skills(db: Session = Depends(get_db), _admin=Depends(require_admin)):
    return [asdict(s) for s in skills.catalog(db)]


def store_import(body: ImportSkill, db: Session, name: str | None = None):
    try:
        skill = skills.parse_skill(body.content)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    if name is not None and skill.name != name:
        raise HTTPException(422, "Tên trong SKILL.md phải khớp tên skill.")
    name = skill.name
    if name in skills.builtin_names():
        raise HTTPException(409, "Skill mẫu chỉ có thể bật hoặc tắt.")
    existing = skills.get_skill(db, name)
    skill.enabled = existing.enabled if existing else True
    skills.save_skill(db, skill)
    return asdict(skill)


@router.post("")
def import_skill(body: ImportSkill, db: Session = Depends(get_db), _admin=Depends(require_admin)):
    return store_import(body, db)


@router.put("/{name}")
def replace_skill(name: str, body: ImportSkill, db: Session = Depends(get_db), _admin=Depends(require_admin)):
    return store_import(body, db, name)


@router.patch("/{name}")
def toggle_skill(name: str, body: ToggleSkill, db: Session = Depends(get_db), _admin=Depends(require_admin)):
    skill = skills.get_skill(db, name)
    if skill is None:
        raise HTTPException(404, "Không tìm thấy skill.")
    skill.enabled = body.enabled
    skills.save_skill(db, skill)
    return asdict(skill)


@router.delete("/{name}")
def delete_skill(name: str, db: Session = Depends(get_db), _admin=Depends(require_admin)):
    if name in skills.builtin_names():
        raise HTTPException(409, "Skill mẫu chỉ có thể bật hoặc tắt.")
    row = db.get(AppSetting, skills.setting_key(name))
    if row is None:
        raise HTTPException(404, "Không tìm thấy skill.")
    db.delete(row)
    db.commit()
    return {"ok": True}
