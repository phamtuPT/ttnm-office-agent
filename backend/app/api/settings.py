from time import perf_counter
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import runtime_settings
from ..auth import current_user, require_admin
from ..preview import render
from .deps import get_db

router = APIRouter(prefix="/api/settings", tags=["settings"])


@router.get("")
def get_settings_view(db: Session = Depends(get_db), _user=Depends(current_user)):
    data = runtime_settings.public_view(runtime_settings.load(db))
    data["render_available"] = render.available()
    return data


@router.put("")
def update_settings(patch: runtime_settings.SettingsPatch, db: Session = Depends(get_db),
                    _admin=Depends(require_admin)):  # khoá API, nhà cung cấp: dùng chung cả máy chủ
    """Đổi nhà cung cấp/model/khoá API — có hiệu lực từ yêu cầu chat kế tiếp, không cần khởi động lại.
    Khoá API chỉ ghi, không bao giờ được trả về."""
    try:
        cfg = runtime_settings.save(db, patch)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return runtime_settings.public_view(cfg)


class ModelFetch(BaseModel):
    provider: Literal["gemini", "openai", "ollama", "custom"]
    api_key: str = Field("", max_length=4096)
    ollama_base_url: str | None = Field(None, max_length=2048)
    custom_base_url: str | None = Field(None, max_length=2048)


def _model_client():
    return httpx.Client(timeout=8, follow_redirects=False)


@router.post("/models/fetch")
def fetch_models(body: ModelFetch, db: Session = Depends(get_db), _admin=Depends(require_admin)):
    cfg = runtime_settings.load(db)
    key = body.api_key.strip() or cfg.api_keys.get(body.provider, "")
    headers = {}
    params = {}
    if body.provider == "custom":
        try:
            base = runtime_settings.custom_base_url(
                cfg.custom_base_url if body.custom_base_url is None else body.custom_base_url)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        key = body.api_key.strip() or (key if base == cfg.custom_base_url else "")
        url = base + "/models"
        if key:
            headers = {"Authorization": f"Bearer {key}"}
    elif body.provider == "ollama":
        try:
            base = httpx.URL((body.ollama_base_url if body.ollama_base_url is not None else cfg.ollama_base_url).strip())
        except httpx.InvalidURL as exc:
            raise HTTPException(422, "Địa chỉ Ollama không hợp lệ.") from exc
        if base.scheme not in {"http", "https"} or not base.host or base.userinfo or base.query or base.fragment:
            raise HTTPException(422, "Nhập địa chỉ Ollama HTTP hoặc HTTPS, ví dụ http://localhost:11434/v1.")
        url = str(base).rstrip("/") + "/models"
    elif not key:
        raise HTTPException(422, "Nhập khoá API để lấy danh sách model.")
    elif body.provider == "gemini":
        url = "https://generativelanguage.googleapis.com/v1beta/models"
        headers = {"x-goog-api-key": key}
        params = {"pageSize": 100}
    else:
        url = "https://api.openai.com/v1/models"
        headers = {"Authorization": f"Bearer {key}"}

    started = perf_counter()
    models: set[str] = set()
    seen_tokens = set()
    try:
        with _model_client() as client:
            while True:
                remaining = 10 - (perf_counter() - started)
                if remaining <= 0:
                    raise httpx.TimeoutException("model lookup timed out")
                response = client.get(url, headers=headers, params=params, timeout=remaining)
                status = response.status_code
                if status in {401, 403}:
                    raise HTTPException(422, f"Nhà cung cấp từ chối xác thực hoặc quyền truy cập (HTTP {status}).")
                if status == 429:
                    raise HTTPException(429, "Nhà cung cấp đang giới hạn yêu cầu (HTTP 429). Hãy thử lại sau.")
                if not response.is_success:
                    raise HTTPException(502, f"Không lấy được danh sách model (HTTP {status} từ nhà cung cấp).")
                data = response.json()
                if not isinstance(data, dict):
                    raise ValueError
                field = "models" if body.provider == "gemini" else "data"
                entries = data.get(field, [] if body.provider == "gemini" else None)
                if not isinstance(entries, list):
                    raise ValueError
                for entry in entries:
                    if not isinstance(entry, dict):
                        continue
                    if body.provider == "gemini":
                        if "generateContent" not in (entry.get("supportedGenerationMethods") or []):
                            continue
                        model = entry.get("name")
                    else:
                        model = entry.get("id")
                    if isinstance(model, str) and model:
                        models.add(model.removeprefix("models/") if body.provider == "gemini" else model)
                token = data.get("nextPageToken") if body.provider == "gemini" else None
                if not token:
                    break
                if not isinstance(token, str) or token in seen_tokens:
                    raise ValueError
                seen_tokens.add(token)
                params["pageToken"] = token
    except httpx.TimeoutException as exc:
        raise HTTPException(504, "Nhà cung cấp phản hồi quá lâu. Hãy thử lại.") from exc
    except (httpx.HTTPError, ValueError, TypeError) as exc:
        raise HTTPException(502, "Không kết nối được hoặc nhà cung cấp trả dữ liệu model không hợp lệ.") from exc
    return {"models": sorted(models), "latency_ms": round((perf_counter() - started) * 1000)}
