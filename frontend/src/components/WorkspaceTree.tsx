import { ChevronDown, ChevronRight, File, Folder, FolderOpen } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "../api";
import { useLocale } from "../locale";
import type { WorkspaceEntry, WorkspacePolicy, WorkspaceRight } from "../types";

const RIGHTS = { read: "Xem", edit: "Sửa", delete: "Xóa", create: "Tạo" } as const;

interface TreeProps {
  id: string;
  revision: number;
  permissions?: { onSaved: () => void; onError: (message: string) => void };
  onFile?: (path: string) => void;
  selectedDirectory?: string;
  onDirectorySelect?: (path: string) => void;
}

export function WorkspaceTree({ entries, ...props }: TreeProps & { entries: WorkspaceEntry[] }) {
  return <ul className="workspace-tree">
    {entries.map((entry) => <WorkspaceTreeEntry key={entry.relative_path} entry={entry} {...props} />)}
  </ul>;
}

function WorkspaceTreeEntry({ entry, ...props }: TreeProps & { entry: WorkspaceEntry }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const path = entry.relative_path;
  const name = path.split("/").at(-1);
  const FolderIcon = open ? FolderOpen : Folder;
  const Chevron = open ? ChevronDown : ChevronRight;
  const previewable = ["docx", "pptx", "xlsx"].includes(entry.kind);
  const { permissions, onFile, onDirectorySelect, selectedDirectory } = props;
  return <li>
    <div className="workspace-tree-row">
      {entry.directory
        ? <button type="button" className="btn ghost workspace-tree-name" aria-expanded={open}
            aria-pressed={onDirectorySelect ? selectedDirectory === path : undefined}
            onClick={() => { onDirectorySelect?.(path); setOpen(!open); }}>
            <Chevron size={14} aria-hidden /><FolderIcon size={17} aria-hidden /><span>{name}</span>
          </button>
        : !onFile || !previewable
          ? <span className="workspace-tree-file"><File size={15} aria-hidden />{name}</span>
          : <button type="button" className="btn ghost workspace-tree-name workspace-tree-file" onClick={() => onFile(path)}>
              <File size={15} aria-hidden /><span>{name}</span>
            </button>}
      {permissions && <><span className="hint workspace-tree-denied">{(Object.keys(RIGHTS) as WorkspaceRight[])
        .filter((right) => (entry.directory || right !== "create") && !entry.permissions[right])
        .map((right) => t("Chặn {0}", t(RIGHTS[right]).toLowerCase())).join(" · ")}</span>
      <WorkspacePermissionDropdown id={props.id} path={path} directory={entry.directory}
        onSaved={permissions.onSaved} onError={permissions.onError} /></>}
    </div>
    {entry.directory && open && <WorkspaceFolderContents directory={path} {...props} />}
  </li>;
}

export function WorkspaceFolderContents({ directory, ...props }: TreeProps & { directory: string }) {
  const { t } = useLocale();
  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [cursor, setCursor] = useState<number | null>(0);
  const [request, setRequest] = useState({ offset: 0, revision: props.revision });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const id = props.id;
  const revision = props.revision;
  const offset = request.revision === revision ? request.offset : 0;
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    api.workspaceEntries(id, directory, offset).then((page) => {
      if (!active) return;
      setEntries((current) => offset === 0 ? page.entries : [...current, ...page.entries]);
      setCursor(page.next_cursor);
    }).catch((cause: Error) => { if (active) setError(cause.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [id, directory, offset, revision]);

  return <div className={directory ? "workspace-branch" : undefined}>
    <WorkspaceTree entries={entries} {...props} />
    {busy ? <p className="hint" role="status">{t("Đang tải…")}</p>
      : error ? <p className="hint" role="alert">{error}</p>
      : !entries.length ? <p className="hint">{t("Không có tệp Office hoặc thư mục con.")}</p>
      : cursor !== null && <button type="button" className="btn small" onClick={() => setRequest({ offset: cursor, revision })}>{t("Xem thêm tệp")}</button>}
  </div>;
}

export function WorkspacePermissionDropdown({ id, path, directory, onSaved, onError }: {
  id: string; path: string; directory: boolean; onSaved: () => void; onError: (message: string) => void;
}) {
  const { t } = useLocale();
  const controls = useId();
  const dropdown = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [policy, setPolicy] = useState<WorkspacePolicy | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const savedTimer = useRef<number | null>(null);

  useEffect(() => () => {
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
  }, []);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!dropdown.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setPolicy(null);
    setError("");
    api.workspacePolicy(id, path, directory).then((result) => {
      if (active) setPolicy(result);
    }).catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [id, path, directory, open]);

  const change = async (right: WorkspaceRight, allowed: boolean) => {
    if (!policy || saving) return;
    const denied = allowed ? policy.denied.filter((value) => value !== right) : [...policy.denied, right];
    setSaving(true);
    setSavedNotice(false);
    if (savedTimer.current !== null) {
      window.clearTimeout(savedTimer.current);
      savedTimer.current = null;
    }
    try {
      await api.setWorkspaceRule(id, path, denied, directory);
      setPolicy({ ...policy, denied });
      setSavedNotice(true);
      savedTimer.current = window.setTimeout(() => setSavedNotice(false), 2000);
      onSaved();
    } catch (cause) {
      onError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return <div ref={dropdown} className="workspace-permission" onBlur={(e) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
  }} onKeyDown={(e) => {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button type="button" ref={trigger} className="btn" aria-expanded={open} aria-controls={open ? controls : undefined}
      aria-label={path ? t("Quyền của agent với {0}", path) : t("Quyền của thư mục gốc")}
      onClick={(e) => { e.currentTarget.focus(); setOpen(!open); }}>
      {t("Quyền")} <ChevronDown size={14} aria-hidden />
    </button>
    {open && <div id={controls} className="workspace-permission-options" role="group" aria-label={t("Quyền của agent")}
      aria-busy={saving}>
      {(Object.keys(RIGHTS) as WorkspaceRight[]).filter((right) => directory || right !== "create").map((right) => {
        const inherited = policy?.inherited_denied.includes(right);
        return <label key={right}>
          <input type="checkbox" checked={!!policy && !inherited && !policy.denied.includes(right)}
            disabled={!policy || inherited} aria-disabled={saving || undefined}
            onChange={(e) => void change(right, e.target.checked)} />
          {t(RIGHTS[right])}
        </label>;
      })}
      {!!policy?.inherited_denied.some((right) => directory || right !== "create") &&
        <p className="hint">{t("Quyền bị thư mục cha chặn không thể bật ở đây.")}</p>}
      {error && <p role="alert">{error}</p>}
      {savedNotice && !error && <p className="hint" role="status">{t("Đã lưu")}</p>}
      {!policy && !error && <p className="hint" role="status">{t("Đang tải…")}</p>}
    </div>}
  </div>;
}
