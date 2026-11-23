import { useEffect, useRef } from "react";
import { useLocale } from "../locale";

export function CloseFileDialog({ name, draft, waiting, busy, saveError, closeError, onCancel, onSave, onDiscard }: {
  name: string; draft: boolean; waiting: boolean; busy: boolean; saveError?: string; closeError?: string;
  onCancel: () => void; onSave: () => void; onDiscard: () => void;
}) {
  const { t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} className="modal manual-editor" aria-label={t("Lưu trước khi đóng?")}
    onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h3>{t("Lưu trước khi đóng?")}</h3>
    <p style={{ overflowWrap: "anywhere" }}>{t("Bạn có muốn lưu thay đổi trong “{0}” trước khi đóng tab không?", name)}</p>
    {!draft && <p className="hint">{t("Các thay đổi đã tự lưu sẽ được giữ lại.")}</p>}
    {(closeError || saveError) && <p role="alert">{closeError || saveError}</p>}
    <div className="modal-actions">
      <button type="button" className="btn primary" disabled={busy || waiting || !!saveError} onClick={onSave}>{t("Lưu")}</button>
      <button type="button" className="btn" disabled={busy || waiting} onClick={onDiscard}>{t("Không lưu")}</button>
      <button type="button" className="btn" autoFocus disabled={busy} onClick={onCancel}>{t("Hủy")}</button>
    </div>
  </dialog>;
}
