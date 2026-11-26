import { useLocale } from "../locale";
import { FolderOpen, FolderPlus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { LocalWorkspace } from "../types";

export function WorkspaceChooser({ saved, busy, error, onCreate, onChoose, onForget, onClose }: {
  saved: LocalWorkspace[];
  busy: boolean;
  error: string | null;
  onCreate: () => void;
  onChoose: (workspace: LocalWorkspace) => void;
  onForget: (id: string) => Promise<void>;
  onClose?: () => void;
}) {
  const { t: tr } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [showSaved, setShowSaved] = useState(false);
  const [pending, setPending] = useState<LocalWorkspace | null>(null);
  const [forgetting, setForgetting] = useState(false);
  const [forgetError, setForgetError] = useState("");
  const chooseButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement | null>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (pending) cancelButton.current?.focus();
    else if (removeButton.current) {
      (removeButton.current.isConnected ? removeButton.current : chooseButton.current)?.focus();
      removeButton.current = null;
    }
  }, [pending]);

  const forget = async () => {
    if (!pending || forgetting) return;
    setForgetting(true);
    setForgetError("");
    try {
      await onForget(pending.id);
      setPending(null);
    } catch (cause) {
      setForgetError((cause as Error).message);
    } finally {
      setForgetting(false);
    }
  };

  const dismiss = () => {
    if (busy || forgetting) return;
    if (pending) {
      setPending(null);
      return;
    }
    if (!onClose) return;
    dialog.current?.close();
    onClose();
  };

  return <dialog ref={dialog} className="modal workspace-chooser" aria-labelledby="workspace-chooser-title"
    onCancel={(event) => {
      event.preventDefault();
      dismiss();
    }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom) dismiss();
    }}>
    <h3 id="workspace-chooser-title">{pending ? tr("Gỡ nơi làm việc?") : tr("Nơi làm việc")}</h3>
    {pending && <>
      <p>{tr("Gỡ “{0}” khỏi danh sách nơi làm việc?", pending.display_name)}</p>
      <p className="muted">{tr("Thư mục, các tệp và phiên đã lưu vẫn còn. Bạn có thể chọn lại thư mục trên máy để mở lại nơi làm việc.")}</p>
      {forgetError && <p className="workspace-chooser-error" role="alert">{forgetError}</p>}
      <div className="modal-actions">
        <button className="btn" ref={cancelButton} disabled={forgetting} onClick={dismiss}>{tr("Hủy")}</button>
        <button className="btn danger" disabled={forgetting} onClick={forget}>
          {tr(forgetting ? "Đang gỡ…" : "Gỡ khỏi danh sách")}
        </button>
      </div>
    </>}
    <div hidden={!!pending}>
    <div className="workspace-choices">
      <button className="btn solid" disabled={busy} onClick={onCreate}>
        <FolderPlus size={16} aria-hidden /> {tr("Tạo nơi làm việc mới")}
      </button>
      <button className="btn" ref={chooseButton} disabled={busy} aria-expanded={showSaved} aria-controls="saved-workspaces"
        onClick={() => setShowSaved((shown) => !shown)}>
        <FolderOpen size={16} aria-hidden /> {tr("Chọn nơi làm việc")}
      </button>
    </div>
    <div id="saved-workspaces" hidden={!showSaved}>
      {saved.length ? <ul className="saved-workspaces">
        {saved.map((workspace) => <li key={workspace.id}>
          <button className="btn ghost saved-workspace-open" disabled={busy} onClick={() => onChoose(workspace)}>
            <FolderOpen size={16} aria-hidden /> {workspace.display_name}
          </button>
          <button className="btn icon ghost saved-workspace-remove" disabled={busy}
            aria-label={tr("Gỡ nơi làm việc {0}", workspace.display_name)}
            title={tr("Gỡ nơi làm việc {0}", workspace.display_name)}
            onClick={(event) => {
              removeButton.current = event.currentTarget;
              setForgetError("");
              setPending(workspace);
            }}>
            <X size={16} aria-hidden />
          </button>
        </li>)}
      </ul> : <p className="muted">{tr("Không có nơi làm việc nào để mở.")}</p>}
    </div>
    {busy && <p className="muted" role="status">{tr("Đang chờ chọn thư mục…")}</p>}
    {error && <p className="workspace-chooser-error" role="alert">{error}</p>}
    </div>
  </dialog>;
}
