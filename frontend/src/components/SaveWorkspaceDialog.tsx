import { useEffect, useRef, useState } from "react";
import { FolderOpen } from "lucide-react";
import { api } from "../api";
import { useLocale } from "../locale";
import type { ChatSession } from "../types";
import { WorkspaceFolderContents } from "./WorkspaceTree";

export function SaveWorkspaceDialog({ session, filename, waiting, saveError, closeAfterSave, onClose, onSave }: {
  session: ChatSession; filename: string; waiting: boolean; closeAfterSave: boolean;
  saveError?: string;
  onClose: () => void; onSave: (value: ChatSession) => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const extension = "." + filename.split(".").at(-1);
  const [name, setName] = useState(filename);
  const [directory, setDirectory] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const workspace = session.workspace_id!;
  useEffect(() => { dialog.current?.showModal(); }, []);
  const selectDirectory = (path: string) => { setDirectory(path); setError(""); };

  return <dialog ref={dialog} className="modal manual-editor save-workspace" aria-label={t("Lưu vào workspace")}
    onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        event.currentTarget.querySelector("form")?.requestSubmit();
      }
    }}
    onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (!name.trim() || busy || waiting || saveError) return;
      const value = name.trim();
      if (/[/\\]/.test(value)) { setError(t("Tên tệp không được chứa đường dẫn.")); return; }
      const leaf = value.toLowerCase().endsWith(extension) ? value : value + extension;
      setBusy(true);
      setError("");
      try {
        onSave(await api.saveWorkspaceDraft(session.id, [directory, leaf].filter(Boolean).join("/"), closeAfterSave));
      } catch (e) { setError((e as Error).message); }
      finally { setBusy(false); }
    }}>
      <h3>{t("Lưu vào workspace")}</h3>
      <fieldset className="save-folder-list" disabled={busy} aria-label={t("Thư mục lưu")}>
        <div className="workspace-tree-row">
          <button type="button" className="btn ghost workspace-tree-name save-folder-root" aria-pressed={!directory}
            onClick={() => selectDirectory("")}><FolderOpen size={17} aria-hidden /><span>{t("Thư mục gốc")}</span></button>
        </div>
        <WorkspaceFolderContents id={workspace} directory="" revision={0}
          selectedDirectory={directory} onDirectorySelect={selectDirectory} />
      </fieldset>
      <p className="hint save-folder-path" aria-live="polite">{t("Thư mục lưu")} · {directory || t("Thư mục gốc")}</p>
      <label>{t("Tên tệp")} <input className="select" autoFocus value={name} maxLength={250}
        disabled={busy} onChange={(event) => setName(event.target.value)} /></label>
      {(error || saveError) && <p role="alert">{error || saveError}</p>}
      <div className="modal-actions">
        <button className="btn" type="button" disabled={busy} onClick={onClose}>{t("Hủy")}</button>
        <button className="btn primary" disabled={busy || waiting || !!saveError || !name.trim()}>{t(busy ? "Đang lưu…" : "Lưu")}</button>
      </div>
    </form>
  </dialog>;
}
