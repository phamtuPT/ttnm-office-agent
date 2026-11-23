import { useLocale } from "../locale";
import { Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import type { OfficeFile } from "../types";
import { FileKindIcon } from "./icons";

interface Props {
  files: (Pick<OfficeFile, "id" | "name" | "kind"> & Partial<Pick<OfficeFile, "current_version">>)[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onUpload?: (files: FileList) => void;
  onClose?: (file: Pick<OfficeFile, "id" | "name">) => void;
  onRename?: (id: string, name: string) => Promise<void>;
  onError?: (message: string) => void;
}

/** Dải tab các tệp trong phiên (tệp tải lên và tệp trợ lý tạo ra). */
export function FileList({ files, selectedId, onSelect, onUpload, onClose, onRename, onError }: Props) {
  const { t: tr } = useLocale();
  const upload = useRef<HTMLInputElement>(null);
  const [rename, setRename] = useState<{ id: string; stem: string; extension: string } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const editName = (file: Props["files"][number]) => {
    if (!onRename || renaming) return;
    const leaf = file.name.split("/").at(-1)!;
    const dot = leaf.lastIndexOf(".") > 0 ? leaf.lastIndexOf(".") : leaf.length;
    setRename({ id: file.id, stem: leaf.slice(0, dot), extension: leaf.slice(dot) });
  };
  const saveName = async () => {
    if (!rename || !onRename || renaming || !rename.stem.trim()) return;
    const stem = rename.stem.trim();
    if (/[/\\]/.test(stem)) {
      onError?.(tr("Tên tệp không được chứa đường dẫn."));
      return;
    }
    setRenaming(true);
    try {
      await onRename(rename.id, stem + rename.extension);
      setRename(null);
    } catch (e) {
      onError?.((e as Error).message);
    } finally {
      setRenaming(false);
    }
  };
  return (
    <nav className="file-tabs" aria-label={tr("Tệp trong phiên")}>
      <div className="file-tab-list">
      {files.map((f) => (
        <div key={f.id} className={`file-tab ${f.id === selectedId ? "active" : ""}`}>
          {rename?.id === f.id ? <form className="file-tab-rename" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
            <input aria-label={tr("Đổi tên tệp")} value={rename.stem}
              maxLength={255 - rename.extension.length} readOnly={renaming}
              ref={(input) => { if (input && document.activeElement !== input) { input.focus(); input.select(); } }}
              onChange={(e) => setRename({ ...rename, stem: e.target.value })}
              onBlur={() => { if (!renaming) setRename(null); }}
              onKeyDown={(e) => {
                if (e.key === "Escape" && !renaming) setRename(null);
              }} />
            <span aria-hidden>{rename.extension}</span>
          </form> : <button type="button" className="file-tab-select"
            onClick={(e) => { if (e.detail < 2) onSelect(f.id); }}
            onDoubleClick={() => editName(f)} onKeyDown={(e) => {
              if (e.key === "F2" && onRename) { e.preventDefault(); editName(f); }
            }}
            aria-current={f.id === selectedId} title={f.current_version ? tr("{0} — phiên bản {1}", f.name, f.current_version) : f.name}>
            <FileKindIcon kind={f.kind} size={16} />
            <span className="name">{f.name}</span>
            {f.current_version && <span className="ver">v{f.current_version}</span>}
          </button>}
          {onClose && <button type="button" className="file-tab-close" disabled={renaming} onClick={() => onClose(f)}
            aria-label={tr("Đóng tab {0}", f.name)} title={tr("Đóng tab {0}", f.name)}><X size={14} aria-hidden /></button>}
        </div>
      ))}
      </div>
      {onUpload && <>
        <button className="btn primary upload" onClick={() => upload.current?.click()} title={tr("Tải lên .xlsx, .docx, .pptx (hoặc kéo thả vào đây)")}>
          <Upload size={15} aria-hidden /> {tr("Tải tệp Office")}
        </button>
        <input ref={upload} type="file" accept=".xlsx,.docx,.pptx" multiple hidden
          onChange={(e) => { if (e.target.files) onUpload(e.target.files); e.target.value = ""; }} />
      </>}
    </nav>
  );
}
