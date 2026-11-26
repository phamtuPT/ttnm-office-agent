import { FolderOpen, History, Redo2, Save, Undo2 } from "lucide-react";
import { useLocale } from "../locale";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type WorkspacePreview } from "../api";
import type { OfficeFile, FileKind, QuickActionDraft, Selection, Source, WorkspaceEntry } from "../types";
import { FileList } from "./FileList";
import { DocxPrint, XlsxView } from "./PreviewPane";
import { DirectOfficeEditor } from "./DirectOfficeEditor";
import { SlideViewer } from "./SlideViewer";
import { SelectionActions } from "./SelectionActions";
import { ManualEditor, type EditTarget } from "./ManualEditor";
import { WordReview } from "./WordReview";

import { WorkspacePermissionDropdown, WorkspaceTree } from "./WorkspaceTree";

export function WorkspaceFiles({ id, reload, onError, source, onQuick, permissionsOnly, onAvailability, initialFile, onActiveFile,
  selection = null, onSelect, importedFile, deletedFile, closedFile, initialTabs, onOpenFile, onCloseFile,
  draft, onSaveDraft, onDraftVersion, onDraftHistory, onFileSaving, onDraftEdited, onRenameFile }: {
  id: string; reload: number; onError: (m: string) => void; source: Source | null;
  onQuick?: (draft: QuickActionDraft) => void;
  permissionsOnly?: boolean;
  onAvailability?: (connected: boolean) => void;
  initialFile?: string | null;
  onActiveFile?: (path: string | null) => void;
  selection?: Selection | null;
  onSelect?: (selection: Selection | null) => void;
  importedFile?: { path: string; paths?: string[] } | null;
  deletedFile?: { path: string } | null;
  closedFile?: { path: string; next: string | null } | null;
  initialTabs?: string[];
  onOpenFile?: (path: string) => void;
  onCloseFile?: (file: Pick<OfficeFile, "id" | "name">) => void;
  onRenameFile?: (path: string, name: string) => Promise<void>;
  draft?: OfficeFile;
  onSaveDraft?: () => void;
  onDraftVersion?: (direction: "undo" | "redo") => void;
  onDraftHistory?: () => void;
  onFileSaving?: (path: string, busy: boolean, error?: string) => void;
  onDraftEdited?: () => void;
}) {
  const { locale, t: tr } = useLocale();
  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [file, setFile] = useState<{ path: string; source?: Pick<Source, "target" | "revision"> } | null>(
    initialFile ? { path: initialFile } : null,
  );
  const [tabs, setTabs] = useState<string[]>(initialTabs ?? (initialFile ? [initialFile] : []));
  const [loaded, setLoaded] = useState<{ path: string; preview: WorkspacePreview; generation: number } | null>(null);
  const isDraft = !!draft && draft.id === file?.path;
  const preview = loaded && loaded.path === file?.path ? loaded.preview : null;
  const fileName = isDraft ? draft.name : file?.path;
  const selectSlide = useCallback((index: number) => {
    if (fileName) onSelect?.({ file: fileName, slides: [index] });
  }, [fileName, onSelect]);
  const [previewError, setPreviewError] = useState("");
  const [editor, setEditor] = useState<{ path: string; revision: string; target: EditTarget } | null>(null);
  const [savedPath, setSavedPath] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const [formatHost, setFormatHost] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<"edit" | "outline">("edit");
  const sourceParagraph = useRef<HTMLElement>(null);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof api.workspaceHistory>> | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(null);
  const [historyPreview, setHistoryPreview] = useState<{ snapshot: string; preview: WorkspacePreview } | null>(null);
  const [historyPreviewError, setHistoryPreviewError] = useState("");
  const [historyPreviewLoading, setHistoryPreviewLoading] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [quickSelection, setQuickSelection] = useState<Selection | null>(null);
  const update = () => setRefresh((n) => n + 1);
  const openFile = (path: string) => {
    onSelect?.(null);
    setView("edit");
    setHistory(null);
    setShowHistory(false);
    setSelectedSnapshotId(null);
    setHistoryPreview(null);
    setHistoryPreviewError("");
    setShowReview(false);
    setFile({ path });
  };

  useEffect(() => {
    if (importedFile) {
      const paths = importedFile.paths ?? [importedFile.path];
      setTabs((current) => [...new Set([...current, ...paths])]);
      openFile(importedFile.path);
      update();
    }
  }, [importedFile]);

  useEffect(() => {
    if (!deletedFile) return;
    setTabs((current) => current.filter((path) => path !== deletedFile.path));
    if (file?.path === deletedFile.path) {
      onSelect?.(null); setFile(null); setHistory(null); setShowHistory(false);
    }
  }, [deletedFile]);

  useEffect(() => {
    if (!closedFile) return;
    setTabs((current) => current.filter((path) => path !== closedFile.path));
    if (file?.path === closedFile.path) {
      if (closedFile.next) openFile(closedFile.next);
      else browse();
    }
  }, [closedFile]);

  const openPath = file?.path;
  useEffect(() => {
    if (openPath) setTabs((current) => current.includes(openPath) ? current : [...current, openPath]);
  }, [openPath]);

  useEffect(() => {
    let current = true;
    api.workspaceEntries(id, "").then((data) => {
      if (!current) return;
      setName(data.display_name);
      setEntries(data.entries);
      setCursor(data.next_cursor);
      setError("");
      onAvailability?.(true);
    }).catch((e: Error) => { if (current) { setEntries([]); setError(e.message); onAvailability?.(false); } });
    return () => { current = false; };
  }, [id, reload, refresh, onAvailability]);

  useEffect(() => {
    if (source) {
      onSelect?.(null);
      setView("outline");
      setHistory(null);
      setShowHistory(false);
      setFile({ path: source.file_name, source });
    }
  }, [source, onSelect]);

  const mountedReload = useRef(reload);
  useEffect(() => {
    if (reload === mountedReload.current) return;
    mountedReload.current = reload;
    setView("edit");
    setFile((cur) => (cur?.source ? { path: cur.path } : cur));
  }, [reload]);

  useEffect(() => {
    let current = true;
    if (!file) setLoaded(null);
    setPreviewError("");
    setQuickSelection(null);
    onActiveFile?.(null);
    const load = file && (isDraft
      ? Promise.all([api.outline(file.path), draft.kind === "xlsx" ? api.canvas(file.path) : null])
        .then(([outline, canvas]) => ({ kind: draft.kind, revision: canvas?.revision ?? String(draft.current_version),
          outline, manual_styles: canvas?.manual_styles }))
      : api.workspacePreview(id, file.path, file.source));
    if (file && load) load.then((data) => {
      if (current) {
        setLoaded({ path: file.path, preview: data, generation: reload + refresh });
        onActiveFile?.(file.path);
      }
    }).catch((e: Error) => { if (current) { setLoaded(null); setPreviewError(e.message); } });
    return () => { current = false; };
  }, [id, file, reload, refresh, onActiveFile, isDraft, draft?.current_version]);

  useEffect(() => {
    if (!openPath || !preview || isDraft) return;
    let current = true;
    api.workspaceHistory(id, openPath).then((result) => {
      if (current) setHistory(result);
    }).catch(() => { if (current) setHistory(null); });
    return () => { current = false; };
  }, [id, openPath, preview, isDraft]);

  useEffect(() => {
    if (!showHistory || !history) {
      setSelectedSnapshotId(null);
      setHistoryPreview(null);
      setHistoryPreviewError("");
      setHistoryPreviewLoading(false);
      return;
    }
    setSelectedSnapshotId((current) =>
      current && history.versions.some((v) => v.id === current) ? current : (history.versions[0]?.id ?? null),
    );
  }, [showHistory, history]);

  useEffect(() => {
    if (!showHistory || !openPath || !selectedSnapshotId || isDraft) {
      setHistoryPreview(null);
      setHistoryPreviewError("");
      setHistoryPreviewLoading(false);
      return;
    }
    let current = true;
    setHistoryPreviewLoading(true);
    setHistoryPreviewError("");
    api.workspacePreview(id, openPath, undefined, selectedSnapshotId).then((data) => {
      if (current) {
        setHistoryPreview({ snapshot: selectedSnapshotId, preview: data });
        setHistoryPreviewLoading(false);
      }
    }).catch((cause: Error) => {
      if (current) {
        setHistoryPreview(null);
        setHistoryPreviewError(cause.message);
        setHistoryPreviewLoading(false);
      }
    });
    return () => { current = false; };
  }, [id, openPath, showHistory, selectedSnapshotId, isDraft]);

  useEffect(() => {
    const paragraph = sourceParagraph.current;
    if (!paragraph) return;
    paragraph.scrollIntoView({ block: "nearest" });
    paragraph.focus({ preventScroll: true });
  }, [file, preview, view]);

  const action = async (run: () => Promise<void>) => {
    setBusy(true);
    try { await run(); } catch (e) { onError((e as Error).message); } finally { setBusy(false); }
  };
  const browse = () => {
    onSelect?.(null);
    setFile(null);
    setHistory(null);
    setShowHistory(false);
    setSelectedSnapshotId(null);
    setHistoryPreview(null);
    setHistoryPreviewError("");
    setShowReview(false);
    update();
  };
  const saveExisting = () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches(".cell-edit, .canvas-field")) document.activeElement.blur();
    setSaveNotice(file?.path ?? "");
  };
  useEffect(() => {
    if (!file || permissionsOnly || isDraft) return;
    const save = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target instanceof Element && event.target.closest("dialog")) ||
        !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      saveExisting();
    };
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, [file?.path, permissionsOnly, isDraft]);
  const spreadsheet = preview?.kind === "xlsx" && !error;
  const writing = file && onFileSaving ? (busy: boolean, error?: string) => onFileSaving(file.path, busy, error) : undefined;
  const manualAllowed = !permissionsOnly && !file?.source;
  const changed = () => {
    if (isDraft) onDraftEdited?.();
    else if (file) manualSaved(file.path);
  };
  const openEditor = (target: EditTarget) => {
    if (file && preview) setEditor({ path: file.path, revision: preview.revision, target });
  };
  const manualSaved = (path: string) => { setSavedPath(path); update(); };
  const selectedSnapshot = showHistory && history && selectedSnapshotId
    ? history.versions.find((v) => v.id === selectedSnapshotId) ?? null
    : null;
  const activeHistoryPreview = selectedSnapshot && historyPreview?.snapshot === selectedSnapshot.id
    ? historyPreview.preview
    : null;
  const hidingLiveForHistory = Boolean(showHistory && selectedSnapshot);
  const restoreSnapshot = async (snapshotId: string) => {
    if (!file || !history) return;
    await action(async () => {
      await api.restoreWorkspace(id, file.path, snapshotId, history.revision);
      setHistory(null);
      setShowHistory(false);
      setSelectedSnapshotId(null);
      setHistoryPreview(null);
      setFile({ path: file.path });
      update();
    });
  };
  return <section className={`local-workspace${spreadsheet ? " workspace-spreadsheet" : ""}`} aria-label={tr("Tệp trong workspace")}>
    {!error && !permissionsOnly && tabs.length > 0 && <FileList files={tabs.map((path) => ({
      id: path, name: draft?.id === path ? draft.name : path, kind: draft?.id === path ? draft.kind : path.split(".").at(-1)?.toLowerCase() as FileKind,
    }))} selectedId={openPath ?? null} onSelect={(path) => { openFile(path); if (path !== draft?.id) onOpenFile?.(path); }}
      onClose={onCloseFile} onError={onError} onRename={onRenameFile && (async (path, name) => {
        const renamed = path.slice(0, path.lastIndexOf("/") + 1) + name;
        if (draft?.id !== path && renamed === path) return;
        if (file?.source && openPath === path) onOpenFile?.(path);
        await onRenameFile(path, name);
        if (draft?.id === path) return;
        setTabs((current) => [...new Set(current.map((tab) => tab === path ? renamed : tab))]);
        setFile((current) => current?.path === path ? { path: renamed } : current);
        update();
      })} />}
    {(!file || error) && <header className="workspace-local-header">
      <h2>{name || tr("Workspace cục bộ")}</h2>
    </header>}
    {error ? <div role="status">
      <p>{error}</p>
      <button className="btn" disabled={busy} onClick={() => void action(async () => {
        await api.reconnectWorkspace(id);
        update();
      })}>{tr("Kết nối lại")}</button>
    </div> : !file && <>
      <div className="workspace-local-header">
        <span>{tr("Thư mục gốc")}</span>
        {permissionsOnly && <WorkspacePermissionDropdown id={id} path="" directory onSaved={update} onError={onError} />}
      </div>
      <WorkspaceTree id={id} entries={entries} revision={reload + refresh}
        permissions={permissionsOnly ? { onSaved: update, onError } : undefined}
        onFile={permissionsOnly ? undefined : (path) => { openFile(path); if (path !== draft?.id) onOpenFile?.(path); }} />
      {cursor !== null && <button className="btn" disabled={busy} onClick={() => void action(async () => {
        const page = await api.workspaceEntries(id, "", cursor);
        setEntries((old) => [...old, ...page.entries]); setCursor(page.next_cursor);
      })}>{tr("Xem thêm tệp")}</button>}
    </>}
    {file && !error && <section className="workspace-document" aria-label={tr("Xem trước tệp")}>
      <header className="workspace-local-header">
        <h3 className="sr-only">{isDraft ? draft.name : file.path}</h3>
        <button type="button" className="btn icon" onClick={browse} title={tr("Duyệt tệp trong workspace")}
          aria-label={tr("Duyệt tệp trong workspace")}><FolderOpen size={17} aria-hidden /></button>
        <button className="btn icon" title={tr("Lưu")} aria-label={tr("Lưu")} onClick={isDraft ? onSaveDraft : saveExisting}>
          <Save size={16} aria-hidden />
        </button>
        {(["undo", "redo"] as const).map((direction) => <button key={direction} className="btn icon"
          title={tr(direction === "undo" ? "Hoàn tác" : "Làm lại")}
          aria-label={tr(direction === "undo" ? "Hoàn tác" : "Làm lại")}
          disabled={busy || (isDraft
            ? (direction === "undo" ? draft.current_version <= draft.oldest_version : draft.current_version >= draft.latest_version)
            : !history || !(direction === "undo" ? history.can_undo : history.can_redo))}
          onClick={() => void action(async () => {
            if (isDraft) { onDraftVersion?.(direction); return; }
            if (!history) return;
            await api.stepWorkspaceVersion(id, file.path, history.revision, direction);
            setFile({ path: file.path }); update();
          })}>{direction === "undo" ? <Undo2 size={16} aria-hidden /> : <Redo2 size={16} aria-hidden />}</button>)}
        <button className="btn icon" title={tr("Lịch sử")} aria-label={tr("Lịch sử")} disabled={busy || !preview} aria-expanded={showHistory}
          onClick={isDraft ? onDraftHistory : () => setShowHistory((open) => !open)}><History size={16} aria-hidden /></button>
        {!hidingLiveForHistory && preview?.kind === "docx" && <>
          {view === "outline" && <button type="button" className="btn" onClick={() => setView("edit")}>{tr("Bản chỉnh sửa")}</button>}
          <button type="button" className="btn" onClick={() => setShowReview((open) => !open)} aria-expanded={showReview}>{tr("Duyệt đề xuất")}</button>
        </>}
        {!hidingLiveForHistory && view === "edit" && preview && ["docx", "xlsx", "pptx"].includes(preview.kind) &&
          <div className="office-tools-host" data-kind={preview.kind} ref={setFormatHost} />}
        {saveNotice === file.path ? <span className="hint" role="status">{tr("Tệp được lưu tự động.")}</span>
          : savedPath === file.path && <span className="hint" role="status">{tr("Đã lưu tệp")}</span>}

      </header>
      <div className="workspace-content">
      {previewError && <p role="status">{previewError}</p>}
      {!preview && !previewError && <p className="hint" role="status">{tr("Đang tải…")}</p>}
      {history && showHistory && (
        <div className={`workspace-history-view${selectedSnapshot ? " has-preview" : ""}`} aria-label={tr("Lịch sử tệp")}>
          <aside className="workspace-history-list">
            <button type="button" className={`history-version-item${!selectedSnapshot ? " active" : ""}`}
              onClick={() => { setShowHistory(false); setSelectedSnapshotId(null); }}>
              <b>{tr("Bản hiện tại")}</b>
              <small>{tr("Đang mở")}</small>
            </button>
            {!history.versions.length && <p className="hint">{tr("Chưa có bản lưu trước khi sửa.")}</p>}
            {history.versions.map((version) => {
              const selected = selectedSnapshot?.id === version.id;
              return (
                <div key={version.id} className={`history-version-row${selected ? " active" : ""}`}>
                  <button type="button" className="history-version-btn" aria-current={selected ? "true" : undefined}
                    onClick={() => setSelectedSnapshotId(version.id)}>
                    {new Date(version.timestamp * 1000).toLocaleString(locale)}
                  </button>
                  <button type="button" className="btn small" disabled={busy}
                    onClick={() => void restoreSnapshot(version.id)}>{tr("Khôi phục")}</button>
                </div>
              );
            })}
          </aside>
          {selectedSnapshot && (
            <div className="workspace-history-preview">
              {historyPreviewLoading && <p className="hint" role="status">{tr("Đang tải bản lưu…")}</p>}
              {historyPreviewError && <p role="alert">{historyPreviewError}</p>}
              {!historyPreviewLoading && activeHistoryPreview && (
                <>
                  {activeHistoryPreview.kind === "docx" && (
                    <div className="workspace-history-doc">
                      <DocxPrint file={{ id: file.path }} reloadKey={0} workspaceId={id} snapshot={selectedSnapshot.id} />
                    </div>
                  )}
                  {activeHistoryPreview.kind === "xlsx" && (
                    <div className="preview-body">
                      <XlsxView
                        file={{ id: file.path, name: file.path }}
                        reloadKey={0}
                        diff={undefined}
                        selection={null}
                        onSelect={() => {}}
                        workspace={{
                          contentUrl: api.workspaceContentUrl(id, file.path, undefined, selectedSnapshot.id),
                          sheets: activeHistoryPreview.outline?.sheets,
                          styles: activeHistoryPreview.manual_styles,
                          readOnly: true,
                          save: async () => {},
                        }}
                      />
                    </div>
                  )}
                  {activeHistoryPreview.kind === "pptx" && (
                    <WorkspaceSlides
                      key={`history-slides:${file.path}:${selectedSnapshot.id}`}
                      id={id}
                      path={file.path}
                      snapshot={selectedSnapshot.id}
                      preview={activeHistoryPreview}
                      reload={0}
                      editable={false}
                      onSaved={() => {}}
                      onSlide={() => {}}
                    />
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}
      {!hidingLiveForHistory && <>
      {preview?.text !== undefined && <pre>{preview.text}</pre>}
      {preview?.kind === "docx" && showReview && <WordReview key={`review:${file.path}`} fileId={file.path}
        workspaceId={isDraft ? undefined : id} reloadKey={reload + refresh} onEdited={changed}
        onLocate={(index) => {
          setView("outline");
          setFile({ path: file.path, source: { target: { kind: "docx", paragraph: index }, revision: preview.revision } });
        }} onError={onError} onClose={() => setShowReview(false)} />}
      {view === "edit" && preview?.kind === "docx" && <DirectOfficeEditor key={`editor:${file.path}`}
        path={file.path} workspaceId={isDraft ? undefined : id} revision={preview.revision}
        toolbarHost={formatHost} reload={reload + refresh} onSaved={changed} onSaving={writing} />}
      {view === "outline" && preview?.outline?.paragraphs?.map((p) => <p key={p.index}>
        <b>{tr("Đoạn")} {p.index + 1}</b>{" "}
        {file.source?.target.kind === "docx" && file.source.target.paragraph === p.index ? <mark ref={sourceParagraph} tabIndex={-1}>{p.text}</mark> : p.text}
        {manualAllowed && !isDraft && <button className="btn" onClick={() => openEditor({ paragraph: p.index })}>{tr("Sửa đoạn")}</button>}
        {onQuick && <button className="btn" aria-label={tr("Chọn đoạn {0}", p.index + 1)} onClick={() => {
          const selected = { file: file.path, paragraphs: [p.index] };
          onSelect?.(selected);
          setQuickSelection(selected);
        }}>{tr("Chọn đoạn")}</button>}
      </p>)}
      {preview?.kind === "xlsx" && <div className="preview-body">
        <XlsxView key={file.path} file={{ id: file.path, name: isDraft ? draft.name : file.path }} toolbarHost={formatHost}
          onSaving={writing} reloadKey={isDraft ? draft.current_version : loaded?.generation ?? 0}
          diff={undefined} selection={selection?.file === (isDraft ? draft.name : file.path) ? selection : null}
          onSelect={(selected) => onSelect?.(selected)}
          location={file.source?.revision === preview.revision ? file.source.target : null}
          onClearLocation={() => { if (file.source) setFile({ path: file.path }); }}
          onEdited={() => { if (file.source) setFile({ path: file.path }); changed(); }}
          onQuickAction={onQuick && selection?.file === file.path ? (action, text) => {
            onQuick({ action, text, fileId: file.path, reloadKey: reload, selection,
              version: Number.parseInt(preview.revision.slice(0, 12), 16) });
          } : undefined}
          workspace={{
            contentUrl: isDraft ? api.fileContentUrl(file.path) : api.workspaceContentUrl(id, file.path, preview.revision),
            sheets: preview.outline?.sheets,
            styles: preview.manual_styles,
            readOnly: !manualAllowed,
            format: manualAllowed ? (edit) => api.editCanvas(file.path, preview.revision, edit, isDraft ? undefined : id) : undefined,
            save: (sheet, cells) => isDraft ? api.editCells(file.path, sheet, cells) : api.editWorkspaceCells(id, file.path, preview.revision, sheet, cells),
            clipboard: manualAllowed,
          }} />
      </div>}
      {preview?.kind === "pptx" && <WorkspaceSlides key={`slides:${file.path}`} id={isDraft ? undefined : id} path={file.path} preview={preview} reload={reload + refresh} editable={manualAllowed}
        toolbarHost={formatHost} onSaving={writing} onSaved={changed}
        initialIndex={selection?.file === fileName ? selection?.slides?.[0] : undefined}
        onSlide={selectSlide} />}
      {preview && quickSelection && onQuick && <SelectionActions kind="docx"
        onDismiss={() => setQuickSelection(null)} onAction={(action, text) => {
          onQuick({ action, text, fileId: file.path, reloadKey: reload, selection: quickSelection,
            version: Number.parseInt(preview.revision.slice(0, 12), 16) });
          setQuickSelection(null);
        }} />}
      </>}
      </div>
    </section>}
    {editor && <ManualEditor id={id} {...editor} onClose={() => setEditor(null)} onSaved={() => manualSaved(editor.path)} />}
  </section>;
}

function WorkspaceSlides({ id, path, snapshot, preview, initialIndex, onSlide, reload, editable, toolbarHost, onSaving, onSaved }: {
  id?: string; snapshot?: string; reload: number; editable: boolean; onSaving?: (busy: boolean, error?: string) => void;
  toolbarHost?: HTMLDivElement | null;
  onSaved: () => void; path: string; preview: WorkspacePreview; initialIndex?: number; onSlide: (index: number) => void;
}) {
  const [rendered, setRendered] = useState<{ revision: string; pages: number } | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    let active = true;
    (id ? api.workspaceSlides(id, path, snapshot ? "" : preview.revision, snapshot) : api.pages(path)).then(({ available, pages }) => {
      if (active) setRendered(available ? { revision: preview.revision, pages } : null);
    }).catch(() => { if (active) setRendered(null); });
    return () => { active = false; };
  }, [id, path, snapshot, preview.revision]);
  const images = rendered?.revision === preview.revision ? rendered : null;
  const slides = preview.outline?.slides ?? [];
  return <SlideViewer slides={slides} initialIndex={initialIndex} onSlide={onSlide} busy={editing}
    onSaveNotes={editable ? async (slideId, notes) => {
      onSaving?.(true);
      try {
        await api.editCanvas(path, preview.revision, { op: "pptx.update_notes", slide_id: slideId, text: notes }, id);
        onSaved();
      } finally { onSaving?.(false); }
    } : undefined}
    onAdd={editable ? async () => {
      onSaving?.(true);
      try {
        const index = await api.addSlide(path, id ? { id, revision: preview.revision } : undefined);
        onSaved();
        return index;
      } finally { onSaving?.(false); }
    } : undefined}
    renderCanvas={editable ? (slide, imageUrl) => <DirectOfficeEditor key={slide.id} slideId={slide.id}
      path={path} workspaceId={id} revision={preview.revision} reload={reload} imageUrl={imageUrl} toolbarHost={toolbarHost}
      onSaved={onSaved} onSaving={(busy, error) => { setEditing(busy); onSaving?.(busy, error); }} /> : undefined}
    imageUrl={images ? (index) => id ? api.workspaceVisualUrl(id, path, "page", snapshot ? "" : preview.revision, index, snapshot)
      : api.pageUrl(path, index, Number(preview.revision)) : undefined} />;
}
