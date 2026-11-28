"""Cài đặt đổi được lúc đang chạy: nhà cung cấp LLM, model, khoá API, ẩn danh PII.

Giá trị mặc định lấy từ .env; người dùng sửa qua /api/settings, lưu trong bảng app_settings.
Khoá API chỉ GHI được — API không bao giờ trả khoá về giao diện (chỉ báo có/không).
"""
import httpx
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .config import get_settings
from .db import AppSetting

PROVIDERS = ("gemini", "openai", "ollama", "custom", "mock")
KEY = "runtime"
SETTINGS_FIELDS = ("provider", "ollama_base_url", "custom_name", "custom_base_url", "pii_masking")


def custom_base_url(value: str) -> str:
    raw = value.strip()
    if not raw or any(ch.isspace() for ch in raw):
        raise ValueError("Nhập Base URL HTTP hoặc HTTPS hợp lệ, ví dụ https://api.example.com/v1.")
    try:
        url = httpx.URL(raw)
        if url.scheme in {"http", "https"} and url.host and not (url.userinfo or url.query or url.fragment):
            return str(url).rstrip("/")
    except httpx.InvalidURL:
        pass
    raise ValueError("Nhập Base URL HTTP hoặc HTTPS hợp lệ, ví dụ https://api.example.com/v1.")


class ModelSet(BaseModel):
    agent: str = ""
    lite: str = ""
    fallback: str = ""
    stt: str = ""


class RuntimeConfig(BaseModel):
    provider: str
    models: dict[str, ModelSet]
    ollama_base_url: str
    pii_masking: bool
    api_keys: dict[str, str]
    custom_name: str = ""
    custom_base_url: str = ""


def defaults() -> RuntimeConfig:
    s = get_settings()
    return RuntimeConfig(
        provider=s.llm_provider,
        models={
            "gemini": ModelSet(agent=s.agent_model, lite=s.lite_model, fallback=s.fallback_model, stt=s.stt_model),
            "openai": ModelSet(agent=s.openai_model),
            "ollama": ModelSet(agent=s.ollama_model),
            "custom": ModelSet(),
            "mock": ModelSet(agent="mock"),
        },
        ollama_base_url=s.ollama_base_url,
        pii_masking=s.pii_masking,
        api_keys={"gemini": s.gemini_api_key, "openai": s.openai_api_key},
    )


def load(db: Session) -> RuntimeConfig:
    cfg = defaults()
    row = db.get(AppSetting, KEY)
    if row:
        stored = row.value
        data = cfg.model_dump()
        for k in SETTINGS_FIELDS:
            if k in stored:
                data[k] = stored[k]
        for p, m in stored.get("models", {}).items():
            data["models"].setdefault(p, {}).update({k: v for k, v in m.items() if v})
        data["api_keys"].update({k: v for k, v in stored.get("api_keys", {}).items() if v})
        cfg = RuntimeConfig.model_validate(data)
    return cfg


class SettingsPatch(BaseModel):
    provider: str | None = None
    models: dict[str, ModelSet] | None = None
    ollama_base_url: str | None = None
    custom_name: str | None = Field(None, max_length=80)
    custom_base_url: str | None = Field(None, max_length=2048)
    pii_masking: bool | None = None
    api_keys: dict[str, str] | None = None  # "" = xoá khoá đã lưu (quay về .env)


def save(db: Session, patch: SettingsPatch) -> RuntimeConfig:
    if patch.provider is not None and patch.provider not in PROVIDERS:
        raise ValueError(f"Nhà cung cấp không hợp lệ, chọn một trong {PROVIDERS}")
    row = db.get(AppSetting, KEY) or AppSetting(key=KEY, value={})
    v = dict(row.value)
    previous_url = v.get("custom_base_url", "")
    for k in SETTINGS_FIELDS:
        if getattr(patch, k) is not None:
            v[k] = getattr(patch, k)
    if patch.custom_name is not None:
        v["custom_name"] = patch.custom_name.strip()
    if patch.custom_base_url:
        v["custom_base_url"] = custom_base_url(patch.custom_base_url)
    if patch.models:
        models = dict(v.get("models", {}))
        for p, m in patch.models.items():
            models[p] = {**models.get(p, {}), **m.model_dump()}
        v["models"] = models
    if v.get("provider") == "custom":
        if not v.get("custom_name") or not v.get("custom_base_url"):
            raise ValueError("Nhập tên nhà cung cấp và Base URL.")
        if not v.get("models", {}).get("custom", {}).get("agent", "").strip():
            raise ValueError("Chọn model chính cho nhà cung cấp tùy chỉnh.")
    if patch.api_keys or v.get("custom_base_url", "") != previous_url:
        keys = dict(v.get("api_keys", {}))
        if v.get("custom_base_url", "") != previous_url:
            keys.pop("custom", None)
        for p, key in (patch.api_keys or {}).items():
            if key:
                keys[p] = key.strip()
            else:
                keys.pop(p, None)
        v["api_keys"] = keys
    row.value = v
    db.add(row)
    db.commit()
    return load(db)


def public_view(cfg: RuntimeConfig) -> dict:
    data = cfg.model_dump(exclude={"api_keys"})
    data["has_key"] = {p: bool(cfg.api_keys.get(p)) for p in ("gemini", "openai", "custom")}
    return data
