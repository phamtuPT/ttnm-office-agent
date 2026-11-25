import { useLocale } from "../locale";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { AppSettings, Provider } from "../types";
import { SkillsSettings } from "./SkillsSettings";

const PROVIDERS: { id: Provider; label: string; note: string }[] = [
  { id: "gemini", label: "Google Gemini", note: "Đám mây, đọc ảnh tốt. Cần khoá API." },
  { id: "openai", label: "OpenAI", note: "Đám mây. Cần khoá API." },
  { id: "ollama", label: "Ollama", note: "Chạy trên máy (hoặc Ollama cloud) — dữ liệu không rời máy." },
  { id: "custom", label: "Tùy chỉnh", note: "Dùng API tương thích với OpenAI." },
];

/** Đổi nhà cung cấp/model ngay khi đang chạy. Khoá API chỉ nhập, không bao giờ hiển thị lại. */
export type SettingsSection = "models" | "skills";

const SECTION_TITLES = { models: "Cài đặt mô hình AI", skills: "Cài đặt Skill" };

export function SettingsDialog(p: { onClose: () => void; onSaved: (s: AppSettings) => void; onError: (m: string) => void; section: SettingsSection }) {
  const { t: tr } = useLocale();
  const { section } = p;
  const [s, setS] = useState<AppSettings | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [catalog, setCatalog] = useState<{ models: string[]; latency_ms: number } | null>(null);
  const [fetchError, setFetchError] = useState("");
  const fetchId = useRef(0);
  const savedCustomUrl = useRef("");

  useEffect(() => {
    api.getSettings().then((settings) => {
      savedCustomUrl.current = settings.custom_base_url;
      setS(settings);
    }).catch((e) => p.onError(e.message));
    return () => { fetchId.current += 1; };
  }, []);

  if (!s) return null;
  const m = s.models[s.provider];
  const setModel = (k: "agent" | "lite", v: string) =>
    setS({ ...s, models: { ...s.models, [s.provider]: { ...m, [k]: v } } });

  const save = async () => {
    setSaving(true);
    try {
      const api_keys = Object.fromEntries(Object.entries(keys).filter(([, v]) => v.trim()));
      const saved = await api.saveSettings({
        provider: s.provider, models: s.models, ollama_base_url: s.ollama_base_url, pii_masking: s.pii_masking,
        custom_name: s.custom_name, custom_base_url: s.custom_base_url,
        ...(Object.keys(api_keys).length ? { api_keys } : {}),
      });
      p.onSaved(saved);
      p.onClose();
    } catch (e) {
      p.onError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const keyProvider = s.provider === "gemini" || s.provider === "openai" || s.provider === "custom" ? s.provider : null;
  const hasSavedKey = keyProvider && s.has_key[keyProvider]
    && (keyProvider !== "custom" || s.custom_base_url.trim().replace(/\/+$/, "") === savedCustomUrl.current);
  const resetCatalog = () => {
    fetchId.current += 1;
    setCatalog(null);
    setFetchError("");
    setFetching(false);
  };
  const fetchModels = async () => {
    if (s.provider === "mock" || fetching) return;
    const id = ++fetchId.current;
    setCatalog(null);
    setFetchError("");
    setFetching(true);
    try {
      const result = await api.fetchModels({
        provider: s.provider,
        ...(keyProvider && keys[keyProvider]?.trim() ? { api_key: keys[keyProvider].trim() } : {}),
        ...(s.provider === "ollama" ? { ollama_base_url: s.ollama_base_url } : {}),
        ...(s.provider === "custom" ? { custom_base_url: s.custom_base_url } : {}),
      });
      if (fetchId.current === id) setCatalog(result);
    } catch (e) {
      if (fetchId.current === id) setFetchError((e as Error).message);
    } finally {
      if (fetchId.current === id) setFetching(false);
    }
  };

  const modelPicker = (k: "agent" | "lite", label: string) => {
    const current = m?.[k] ?? "";
    const models = catalog?.models ?? [];
    return (
      <label>{label}
        <select value={current} disabled={models.length === 0} onChange={(e) => setModel(k, e.target.value)}>
          <option value="" disabled>{models.length ? tr("Chọn model") : tr("Lấy danh sách model để chọn")}</option>
          {current && !models.includes(current) && <option value={current}>{current}</option>}
          {models.map((id) => <option key={id} value={id}>{id}</option>)}
        </select>
      </label>
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="set-title" onClick={p.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 id="set-title">{tr(SECTION_TITLES[section])}</h3>
        {section === "skills" && <SkillsSettings />}
        {section !== "models" && <div className="modal-actions"><button className="btn" onClick={p.onClose}>{tr("Đóng")}</button></div>}
        {section === "models" && <>
        <fieldset className="providers">
          <legend>{tr("Nhà cung cấp")}</legend>
          {PROVIDERS.map((x) => (
            <label key={x.id} className={s.provider === x.id ? "active" : ""}>
              <input type="radio" name="provider" checked={s.provider === x.id}
                onChange={() => { resetCatalog(); setS({ ...s, provider: x.id }); }} />
              <span><b>{tr(x.label)}</b><small>{tr(x.note)}</small></span>
            </label>
          ))}
        </fieldset>

        {s.provider !== "mock" && (
          <div className="form">
            {s.provider === "custom" && <>
              <label>{tr("Tên nhà cung cấp")}
                <input value={s.custom_name} maxLength={80}
                  onChange={(e) => setS({ ...s, custom_name: e.target.value })} />
              </label>
              <label>Base URL
                <input type="url" value={s.custom_base_url} placeholder="https://api.example.com/v1" maxLength={2048}
                  onChange={(e) => { resetCatalog(); setS({ ...s, custom_base_url: e.target.value }); }} />
              </label>
            </>}
            <div className="model-fetch">
              <button className="btn" type="button" onClick={fetchModels} disabled={fetching || saving}>
                {fetching ? tr("Đang lấy danh sách…") : tr("Lấy danh sách model")}
              </button>
              {catalog && <p className="hint" role="status">{tr("API đã phản hồi trong")} {catalog.latency_ms} ms.
                {" "}{catalog.models.length ? tr("Có {0} model để chọn bên dưới.", catalog.models.length) : tr("Danh sách model trống.")}</p>}
              {fetchError && <p className="hint model-fetch-error" role="alert">{fetchError}</p>}
            </div>
            {modelPicker("agent", tr("Model chính"))}
            {modelPicker("lite", tr("Model phụ (đặt tên phiên…)"))}
            {s.provider === "ollama" && (
              <label>{tr("Địa chỉ Ollama")}
                <input value={s.ollama_base_url}
                  onChange={(e) => { resetCatalog(); setS({ ...s, ollama_base_url: e.target.value }); }} />
              </label>
            )}
            {keyProvider && (
              <label>{tr("Khoá API")} {hasSavedKey ? <span className="pill ok">{tr("đã lưu")}</span> : <span className="pill warn">{tr("chưa có")}</span>}
                <input type="password" autoComplete="off" value={keys[keyProvider] ?? ""}
                  onChange={(e) => { resetCatalog(); setKeys({ ...keys, [keyProvider]: e.target.value }); }}
                  placeholder={hasSavedKey ? tr("để trống = giữ khoá đã lưu") : tr("dán khoá API")} />
              </label>
            )}
            {s.provider !== "ollama" && (
              <label className="check">
                <input type="checkbox" checked={s.pii_masking} onChange={(e) => setS({ ...s, pii_masking: e.target.checked })} />
                {tr("Che email, SĐT, CCCD 12 số, mã số thuế, số thẻ, đường dẫn trước khi gửi lên đám mây (chưa che chữ trong ảnh)")}
              </label>
            )}
          </div>
        )}
        {s.render_available === false && (
          <p className="hint">{tr("Máy chủ chưa cài LibreOffice: slide hiển thị dạng dàn ý và trợ lý không tự kiểm tra bố cục bằng hình ảnh.")}</p>
        )}
        <div className="modal-actions">
          <button className="btn" onClick={p.onClose}>{tr("Hủy")}</button>
          <button className="btn solid" onClick={save} disabled={saving}>{saving ? tr("Đang lưu…") : tr("Lưu")}</button>
        </div>
        </>}
      </div>
    </div>
  );
}
