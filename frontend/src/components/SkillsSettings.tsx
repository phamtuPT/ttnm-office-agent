import { useLocale } from "../locale";
import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, EXTENSIONS_CHANGED } from "../api";
import type { FileKind, ManagedSkill } from "../types";

const KIND_SHORT: Record<FileKind, string> = { docx: "Word", xlsx: "Excel", pptx: "PPT" };

export function SkillsSettings() {
  const { t: tr } = useLocale();
  const [skills, setSkills] = useState<ManagedSkill[]>([]);
  const [filter, setFilter] = useState("");
  const [content, setContent] = useState("");
  const [filename, setFilename] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.manageSkills().then(setSkills).catch((e) => setError(e.message)); }, []);

  const update = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await action();
      window.dispatchEvent(new Event(EXTENSIONS_CHANGED));
      setSkills(await api.manageSkills());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const titleOf = (s: ManagedSkill) => s.title || (s.name === "ra-soat-van-ban" ? tr("Rà soát văn bản") : s.name);
  const q = filter.trim().toLowerCase();
  const shown = q
    ? skills.filter((s) =>
      s.name.toLowerCase().includes(q)
      || titleOf(s).toLowerCase().includes(q)
      || s.description.toLowerCase().includes(q))
    : skills;

  return <div className="form">
    {error && <p role="alert">{error}</p>}
    <div className="skill-upload">
      <button className="btn" type="button" disabled={busy} onClick={() => picker.current?.click()}>
        <Upload size={16} aria-hidden /> {tr("Chọn file")}
      </button>
      <span className="hint" title={filename} aria-live="polite">{filename || tr("SKILL.md · tối đa 16 KiB")}</span>
      <input ref={picker} type="file" hidden aria-label={tr("Nhập SKILL.md")} accept=".md,text/markdown" disabled={busy} onChange={async (e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (!file) return;
        setContent("");
        setFilename("");
        setError("");
        if (file.size > 16384) { setError(tr("SKILL.md tối đa 16 KiB.")); return; }
        try {
          setContent(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
          setFilename(file.name);
        }
        catch { setError(tr("Không đọc được SKILL.md dưới dạng UTF-8.")); }
      }} />
    </div>
    {content && <>
      <pre className="extension-preview">{content}</pre>
      <button className="btn" disabled={busy} onClick={() => update(async () => {
        await api.importSkill(content);
        setContent("");
        setFilename("");
      })}>{tr("Lưu Skill")}</button>
    </>}
    {skills.length > 3 && (
      <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)}
        placeholder={tr("Tìm skill…")} aria-label={tr("Tìm skill…")} />
    )}
    {shown.map((skill) => <details key={skill.name}>
      <summary>
        <span>{titleOf(skill)}</span>
        {skill.kinds?.map((k) => <span key={k} className={`pill skill-kind-pill ${k}`}>{KIND_SHORT[k]}</span>)}
        <span className="hint">· {skill.enabled ? tr("Đang bật") : tr("Đã tắt")}</span>
      </summary>
      <p>{skill.description}</p>
      <pre className="extension-preview">{skill.content}</pre>
      <button className="btn" disabled={busy} onClick={() => update(() => api.toggleSkill(skill.name, !skill.enabled))}>
        {skill.enabled ? tr("Tắt") : tr("Bật")} Skill
      </button>
      {!skill.builtin && <button className="btn" disabled={busy} onClick={() => {
              if (window.confirm(tr("Xóa skill {0}?", skill.name))) void update(() => api.deleteSkill(skill.name));
      }}>{tr("Xóa Skill")}</button>}
    </details>)}
  </div>;
}
