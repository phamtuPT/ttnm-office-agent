import { useLocale } from "../locale";
import { Bot, Upload } from "lucide-react";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { CloseFileDialog } from "../components/CloseFileDialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { FileList } from "../components/FileList";
import { HistoryDialog } from "../components/HistoryDialog";
import { Thumb } from "../components/icons";
import { SaveWorkspaceDialog } from "../components/SaveWorkspaceDialog";
import { PreviewPane } from "../components/PreviewPane";
import { WorkspaceFiles } from "../components/WorkspaceFiles";
import { type BarProps, TopBar } from "../components/TopBar";
import { openTab } from "../openTabs";
import type { ReplyPreferences } from "../preferences";
import { navigate } from "../router";
import type { ChatSession, FileDiff, FileKind, OfficeFile, PreviewLocation, QuickActionDraft, QuickActionId, Selection, Source } from "../types";
import { useChatSocket } from "../useChatSocket";

const ASSISTANT_WIDTH_KEY = "office-agent:assistant-width";
const ASSISTANT_COLLAPSED_KEY = "office-agent:assistant-collapsed";
const DEFAULT_ASSISTANT_WIDTH = 360;
const MIN_ASSISTANT_WIDTH = 280;
const COLLAPSE_THRESHOLD = 210;
const COLLAPSED_ASSISTANT_WIDTH = 120;
const MAX_ASSISTANT_WIDTH = 720;

function clampAssistantWidth(width: number, containerWidth = 0): number {
  const maxWidth = containerWidth > 0
    ? Math.max(MIN_ASSISTANT_WIDTH, Math.min(MAX_ASSISTANT_WIDTH, Math.floor(containerWidth * 0.6), containerWidth - 320))
    : MAX_ASSISTANT_WIDTH;
  return Math.min(maxWidth, Math.max(MIN_ASSISTANT_WIDTH, Math.round(width)));
}

function loadAssistantWidth(): number {
  try {
    const raw = Number(localStorage.getItem(ASSISTANT_WIDTH_KEY));
    if (Number.isFinite(raw) && raw > 0) return clampAssistantWidth(raw);
  } catch { /* trình duyệt chặn lưu trữ */ }
  return DEFAULT_ASSISTANT_WIDTH;
}

function loadAssistantCollapsed(): boolean {
  try {
    return localStorage.getItem(ASSISTANT_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

/** Không gian làm việc của một phiên: tài liệu và hội thoại cạnh nhau. */
export function WorkspacePage({ sessionId, bar, onError, replyPreferences }: {
  sessionId: string; bar: BarProps; onError: (m: string) => void; replyPreferences?: ReplyPreferences;
}) {
  const { t: tr } = useLocale();
  const [pane, setPane] = useState<"document" | "assistant">("document");
  const [assistantWidth, setAssistantWidth] = useState(loadAssistantWidth);
  const [assistantCollapsed, setAssistantCollapsed] = useState(loadAssistantCollapsed);
  const [resizing, setResizing] = useState(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const [saveDialog, setSaveDialog] = useState<"save" | "close" | null>(null);
  const [writes, setWrites] = useState<Record<string, { busy: boolean; error?: string }>>({});
  const [closing, setClosing] = useState<Pick<OfficeFile, "id" | "name"> | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);
  const [closeError, setCloseError] = useState("");
  const [closedTabs, setClosedTabs] = useState<string[]>([]);
  const [session, setSession] = useState<ChatSession | null>(null);
  const [files, setFiles] = useState<OfficeFile[]>([]);
  const [fileId, setFileId] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [quickDraft, setQuickDraft] = useState<QuickActionDraft | null>(null);
  const [location, setLocation] = useState<PreviewLocation | null>(null);
  const [workspaceSource, setWorkspaceSource] = useState<Source | null>(null);
  const [workspaceFile, setWorkspaceFile] = useState<string | null>(null);
  const [importedFile, setImportedFile] = useState<{ path: string; paths?: string[] } | null>(null);
  const [deletedFile, setDeletedFile] = useState<{ path: string } | null>(null);
  const [closedFile, setClosedFile] = useState<{ path: string; next: string | null } | null>(null);
  const navigationId = useRef(0);
  const workspaceOpen = useRef(Promise.resolve());
  const clearLocation = () => { navigationId.current += 1; setLocation(null); };
  const openFile = (id: string) => {
    clearLocation();
    setSelection(null);
    setClosedTabs((current) => current.filter((item) => item !== id));
    setFileId(id);
  };
  const [reloadKey, setReloadKey] = useState(0);
  const [undoBusy, setUndoBusy] = useState(false);
  const [diffs, setDiffs] = useState<Record<string, FileDiff>>({});
  const [showHistory, setShowHistory] = useState(false);
  const [dragging, setDragging] = useState(false);

  const refreshFiles = useCallback(async () => {
    const fs = await api.listFiles(sessionId);
    setFiles(fs);
    setFileId((cur) => (cur && fs.some((f) => f.id === cur) ? cur : fs[0]?.id ?? null));
  }, [sessionId]);

  useEffect(() => {
    setPane("document");
    setSaveDialog(null);
    setWrites({});
    setClosing(null);
    setCloseBusy(false);
    setCloseError("");
    setClosedFile(null);
    setClosedTabs([]);
    setSelection(null);
    setQuickDraft(null);
    setWorkspaceSource(null);
    clearLocation();
    setDiffs({});
    setFileId(null);
    api.getSession(sessionId).then((next) => {
      if (next.workspace_id && next.workspace_connected === false) {
        navigate({ page: "workspace-permissions", id: next.workspace_id });
        return;
      }
      setSession(next);
    }).catch(() => {
      onError(tr("Không tìm thấy phiên làm việc này"));
      navigate({ page: "home" });
    });
    refreshFiles().catch(() => {});
  }, [sessionId, refreshFiles]);

  const chat = useChatSocket(sessionId, {
    onWorkspaceChanged: ({ file, change, files }) => {
      if (change === "created") {
        const paths = files ?? [file];
        setImportedFile({ path: file, paths });
      } else if (change === "deleted") setDeletedFile({ path: file });
      setReloadKey((k) => k + 1);
    },
    onFileChanged: (fid, diff) => {
      clearLocation();
      setDiffs((d) => ({ ...d, [fid]: diff }));
      setFileId(fid);
      setReloadKey((k) => k + 1);
      refreshFiles();
    },
    onTitle: (title) => setSession((s) => (s ? { ...s, title } : s)),
    onError,
  });

  const upload = async (list: FileList) => {
    if (session?.workspace_draft) {
      onError(tr("Hãy lưu bản nháp trước khi tải tệp khác."));
      return;
    }
    for (const f of Array.from(list)) {
      try {
        const up = await api.uploadFile(sessionId, f);
        if (session?.workspace_id) setImportedFile({ path: up.name });
        else openFile(up.id);
      } catch (e) {
        onError(`${f.name}: ${(e as Error).message}`);
      }
    }
    refreshFiles();
  };

  const afterVersionChange = (fids: string[]) => {
    clearLocation();
    setDiffs((d) => ({ ...d, ...Object.fromEntries(fids.map((id) => [id, {}])) }));
    setReloadKey((k) => k + 1);
    refreshFiles();
  };

  const versionAction = async (fn: (id: string) => Promise<OfficeFile>) => {
    if (!file) return;
    try {
      await fn(file.id);
      afterVersionChange([file.id]);
    } catch (e) {
      onError((e as Error).message);
    }
  };

  // Phiên đang xem luôn có tab trên thanh cửa sổ; tên/loại tab cập nhật theo phiên
  useEffect(() => {
    if (session) openTab({ id: session.id, title: session.title, kind: session.kind });
  }, [session?.id, session?.title, session?.kind]);

  const visibleFiles = files.filter((item) => !closedTabs.includes(item.id));
  const file = visibleFiles.find((f) => f.id === fileId) ?? visibleFiles[0];
  const draft = session?.workspace_draft;
  const closingWrite = closing ? writes[closing.id] : undefined;
  const reportWrite = (path: string, busy: boolean, error?: string) => {
    setWrites((current) => ({ ...current, [path]: { busy, error } }));
  };
  const requestClose = (tab: Pick<OfficeFile, "id" | "name">) => {
    setCloseError("");
    setClosing(tab);
  };
  const rememberOpenFile = (path: string) => {
    workspaceOpen.current = workspaceOpen.current.then(() => api.openWorkspaceFile(sessionId, path))
      .catch((e: Error) => onError(e.message));
  };
  const renameFile = async (path: string, name: string) => {
    if (writes[path]?.busy || writes[path]?.error || chat.busy) {
      throw new Error(writes[path]?.error || tr("Đang xử lý…"));
    }
    await workspaceOpen.current;
    const next = await api.renameFile(sessionId, path, name);
    setSession(next);
    setFiles((current) => current.map((item) => item.id === path ? { ...item, name } : item));
    if (session?.workspace_id && draft !== path) {
      setSelection(null);
      setWorkspaceSource(null);
    }
  };
  const closeFile = async () => {
    if (!closing || closeBusy || closingWrite?.busy) return;
    const path = closing.id;
    setCloseBusy(true);
    setCloseError("");
    try {
      if (session?.workspace_id) {
        await workspaceOpen.current;
        const next = await api.closeWorkspaceFile(sessionId, path);
        setClosedFile({ path, next: next.workspace_file ?? null });
        setWorkspaceSource((source) => source?.file_name === path ? null : source);
        setSession(next);
        if (path === draft) void refreshFiles();
      } else {
        setClosedTabs((current) => [...current, path]);
        if (file?.id === path) { clearLocation(); setSelection(null); }
      }
      setWrites((current) => { const next = { ...current }; delete next[path]; return next; });
      setClosing(null);
    } catch (e) {
      setCloseError((e as Error).message);
    } finally {
      setCloseBusy(false);
    }
  };
  const openSaveDialog = () => {
    if (document.activeElement instanceof HTMLElement && document.activeElement.matches(".cell-edit, .canvas-field")) document.activeElement.blur();
    setSaveDialog("save");
  };
  useEffect(() => {
    if (!draft || saveDialog || closing) return;
    const save = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        openSaveDialog();
      }
    };
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, [draft, saveDialog, closing]);
  const activeFile = session?.workspace_id && !draft ? workspaceFile : file?.name ?? null;
  const activeFileKind: FileKind | null = activeFile
    ? (activeFile.toLowerCase().endsWith(".docx") ? "docx"
      : activeFile.toLowerCase().endsWith(".xlsx") ? "xlsx"
      : activeFile.toLowerCase().endsWith(".pptx") ? "pptx" : null)
    : file?.kind ?? session?.kind ?? null;
  const undoLastTurn = async () => {
    if (undoBusy || chat.busy) return;
    setUndoBusy(true);
    try {
      await api.undoLastRequest(sessionId);
      chat.markTurnUndone();
      clearLocation();
      setSelection(null);
      setDiffs({});
      setReloadKey((k) => k + 1);
      await refreshFiles();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setUndoBusy(false);
    }
  };
  const activeSelection = selection?.file === activeFile ? selection : null;
  useEffect(() => {
    try {
      localStorage.setItem(ASSISTANT_WIDTH_KEY, String(assistantWidth));
      localStorage.setItem(ASSISTANT_COLLAPSED_KEY, String(assistantCollapsed));
    } catch { /* Bỏ qua nếu trình duyệt chặn lưu trữ */ }
  }, [assistantWidth, assistantCollapsed]);

  useEffect(() => {
    if (!resizing) return;
    const updateWidth = (clientX: number) => {
      const rect = mainRef.current?.getBoundingClientRect();
      if (!rect) return;
      const rawWidth = rect.right - clientX;
      if (rawWidth < COLLAPSE_THRESHOLD) {
        setAssistantCollapsed(true);
        return;
      }
      setAssistantCollapsed(false);
      setAssistantWidth(clampAssistantWidth(rawWidth, rect.width));
    };
    const onMove = (e: PointerEvent) => updateWidth(e.clientX);
    const stop = () => setResizing(false);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
  }, [resizing]);

  const showQuickDraft = (draft: QuickActionDraft) => {
    setAssistantCollapsed(false);
    setPane("assistant");
    setQuickDraft(draft);
  };
  const chooseQuickAction = (action: QuickActionId, text: string) => {
    if (!file || !activeSelection || chat.busy) return;
    showQuickDraft({ action, text, selection: activeSelection, fileId: file.id, version: file.current_version, reloadKey });
  };
  const quickValid = (draft: QuickActionDraft) =>
    reloadKey === draft.reloadKey && (session?.workspace_id ? workspaceFile === draft.fileId &&
      (!draft.selection.range || JSON.stringify(selection) === JSON.stringify(draft.selection)) :
      files.some((f) => f.id === draft.fileId && f.current_version === draft.version)
      && JSON.stringify(selection) === JSON.stringify(draft.selection));
  const openSource = async (source: Source) => {
    if (session?.workspace_id) { setPane("document"); setWorkspaceSource({ ...source }); return; }
    if (!files.some((f) => f.id === source.file_id)) {
      onError(tr("Không tìm thấy tệp nguồn trong phiên này."));
      return;
    }
    const requestId = ++navigationId.current;
    try {
      const { target } = await api.sourceLocation(source);
      const next: PreviewLocation = target.kind === "docx"
        ? { ...target, source, outline: await api.sourceOutline(source, target.paragraph) }
        : { ...target, source, buffer: await api.sourceWorkbook(source) };
      if (requestId !== navigationId.current) return;
      setPane("document");
      setClosedTabs((current) => current.filter((id) => id !== source.file_id));
      setFileId(source.file_id);
      setLocation(next);
    } catch (e) {
      if (requestId === navigationId.current) onError((e as Error).message);
    }
  };
  const hasDraggedFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  if (!session) return <div className="app">
    <TopBar bar={bar} activeId={sessionId} />
    <main className="surface auth-surface"><p className="hint" role="status">{tr("Đang mở phiên…")}</p></main>
  </div>;

  return (
    <div className="app session-app">
      <TopBar
        bar={bar}
        workspaceId={session.workspace_id}
        activeId={sessionId}
        connected={chat.connected}
      />

      <div className="surface">
      <div className="session-panes" role="group" aria-label={tr("Vùng làm việc")}>
        <button className="btn" aria-pressed={pane === "document"} onClick={() => setPane("document")}>{tr("Tài liệu")}</button>
        <button className="btn" aria-pressed={pane === "assistant"} onClick={() => setPane("assistant")}>{tr("Trợ lý")}</button>
      </div>
      <div
        ref={mainRef}
        className="main session-main"
        data-pane={pane}
        data-assistant-collapsed={assistantCollapsed || undefined}
        data-resizing={resizing || undefined}
        style={{ "--assistant-width": `${assistantWidth}px` } as CSSProperties}
      >
        <main
          className={`workspace ${dragging ? "dragging" : ""}`}
          data-drop-label={tr("Thả tệp .xlsx, .docx, .pptx vào đây")}
          onDragOver={(e) => { if (hasDraggedFiles(e)) { e.preventDefault(); setDragging(true); } }}
          onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) void upload(e.dataTransfer.files); }}
        >
          {draft && file?.id !== draft ? <p className="hint" role="status">{tr("Đang tải…")}</p>
          : session.workspace_id ? <WorkspaceFiles key={`${sessionId}:${draft ?? "saved"}`} id={session.workspace_id} reload={reloadKey}
            draft={draft && file?.id === draft ? file : undefined} onSaveDraft={openSaveDialog}
            onFileSaving={reportWrite} onDraftEdited={() => { void refreshFiles(); }}
            onDraftHistory={() => setShowHistory(true)} onDraftVersion={(direction) => void versionAction(direction === "undo" ? api.undo : api.redo)}
            initialFile={draft ?? session.workspace_file} onActiveFile={setWorkspaceFile}
            importedFile={importedFile} deletedFile={deletedFile} closedFile={closedFile}
            onCloseFile={requestClose} onRenameFile={renameFile}
            initialTabs={session.files.map((item) => item.id === draft ? item.id : item.name)}
            onOpenFile={rememberOpenFile}
            selection={selection} onSelect={setSelection}
            onError={onError} source={workspaceSource} onQuick={chat.busy || draft ? undefined : showQuickDraft} /> : <>
          {visibleFiles.length > 0 && <FileList files={visibleFiles} selectedId={file?.id ?? null}
            onSelect={openFile} onClose={requestClose} onUpload={upload} onRename={renameFile} onError={onError} />}
          {file ? (
            <PreviewPane
              key={file.id}
              file={file}
              reloadKey={reloadKey}
              diff={diffs[file.id]}
              selection={selection}
              onSelect={setSelection}
              location={location?.source.file_id === file.id ? location : null}
              onClearLocation={clearLocation}
              onQuickAction={chat.busy || draft ? undefined : chooseQuickAction}
              onSave={draft ? openSaveDialog : undefined}
              onSaving={(busy, error) => reportWrite(file.id, busy, error)}
              onError={onError}
              onReviewLocate={(paragraph, revision) => void openSource({
                id: "", file_id: file.id, file_name: file.name, version: file.current_version, revision,
                target: { kind: "docx", paragraph },
              })}
              onUndo={() => versionAction(api.undo)}
              onRedo={() => versionAction(api.redo)}
              onHistory={() => setShowHistory(true)}
              onEdited={(d) => {
                clearLocation();
                setDiffs((x) => ({ ...x, [file.id]: d }));
                setReloadKey((k) => k + 1);
                refreshFiles();
              }}
            />
          ) : (
            <div className="no-file">
              <Thumb kind={null} />
              <h2>{tr("Phiên này chưa có tệp")}</h2>
              <p className="muted">{tr("Kéo thả tệp .xlsx, .docx, .pptx vào đây, hoặc nhờ trợ lý tạo tệp mới bằng cách mô tả bạn cần gì.")}</p>
              <label className="btn solid">
                <Upload size={16} aria-hidden /> {tr("Tải tệp lên")}
                <input type="file" accept=".xlsx,.docx,.pptx" multiple hidden
                  onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ""; }} />
              </label>
            </div>
          )}
          </>}
        </main>
        <aside className="session-assistant" aria-label={tr("Trợ lý")}>
          <div
            className="assistant-resizer"
            role="separator"
            aria-orientation="vertical"
            aria-label={tr("Kéo để thay đổi chiều rộng khung Trợ lý")}
            aria-valuemin={COLLAPSED_ASSISTANT_WIDTH}
            aria-valuemax={MAX_ASSISTANT_WIDTH}
            aria-valuenow={assistantCollapsed ? COLLAPSED_ASSISTANT_WIDTH : assistantWidth}
            tabIndex={0}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              setResizing(true);
            }}
            onKeyDown={(e) => {
              const containerWidth = mainRef.current?.getBoundingClientRect().width ?? 0;
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                if (assistantCollapsed) {
                  setAssistantCollapsed(false);
                  setAssistantWidth(MIN_ASSISTANT_WIDTH);
                } else {
                  setAssistantWidth((w) => clampAssistantWidth(w + 20, containerWidth));
                }
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                if (!assistantCollapsed && assistantWidth <= MIN_ASSISTANT_WIDTH) {
                  setAssistantCollapsed(true);
                } else if (!assistantCollapsed) {
                  setAssistantWidth((w) => clampAssistantWidth(w - 20, containerWidth));
                }
              }
            }}
          />
          <header className="assistant-head">
            <span className="assistant-icon" aria-hidden="true">
              <Bot size={16} />
            </span>
            <h2>{tr("Trợ lý")}</h2>
          </header>
          <div id="session-chat">
        <ChatPanel
          key={sessionId}
          sessionId={sessionId}
          items={chat.items}
          busy={chat.busy}
          connected={chat.connected}
          activeFileKind={activeFileKind}
          needsSave={!!draft}
          onSaveDraft={openSaveDialog}
          onUndoTurn={undoLastTurn}
          undoBusy={undoBusy}
          selection={activeSelection}
          quickDraft={quickDraft}
          quickValid={quickValid}
          onClearSelection={() => setSelection(null)}
          onSend={(text, images, quick, additions) => chat.send(text, images, quick?.selection ?? activeSelection, quick?.selection.file ?? activeFile,
            quick ? { action: quick.action, version: quick.version } : undefined, { ...additions, reply_preferences: replyPreferences })}
          onCancel={chat.cancel}
          onOpenFile={(id) => { setPane("document"); openFile(id); }}
          onOpenSource={openSource}
        />

          </div>
        </aside>
      </div>

      </div>

      {closing && !saveDialog && <CloseFileDialog name={closing.name} draft={closing.id === draft}
        waiting={!!closingWrite?.busy} busy={closeBusy} saveError={closingWrite?.error} closeError={closeError}
        onCancel={() => setClosing(null)} onDiscard={() => void closeFile()} onSave={() => {
          if (closing.id === draft) setSaveDialog("close");
          else void closeFile();
        }} />}
      {saveDialog && draft && file && <SaveWorkspaceDialog session={session} filename={file.name}
        waiting={!!writes[draft]?.busy} saveError={writes[draft]?.error} closeAfterSave={saveDialog === "close"}
        onClose={() => { setSaveDialog(null); setClosing(null); }} onSave={(saved) => {
          setSaveDialog(null);
          setClosing(null);
          setSelection((current) => saveDialog === "save" && saved.workspace_file && current?.file === file.name
            ? { ...current, file: saved.workspace_file } : null);
          setWorkspaceSource(null);
          setImportedFile(null);
          setSession(saved);
          void refreshFiles();
        }} />}
      {chat.confirm && <ConfirmDialog req={chat.confirm} onAnswer={chat.answerConfirm} />}
      {showHistory && file && (
        <HistoryDialog file={file} onClose={() => setShowHistory(false)} onError={onError}
          onRestored={() => { setShowHistory(false); afterVersionChange([file.id]); }} />
      )}
    </div>
  );
}
