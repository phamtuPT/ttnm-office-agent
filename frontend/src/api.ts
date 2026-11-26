import type { AppSettings, AuthState, AuthUser, ChatSession, FileDiff, FileKind, FileVersion, OfficeFile, SusSummary } from "./types";
import type { Source, SourceTarget, WordOutline, WordReviewState } from "./types";
import type { ManagedSkill, SkillOption } from "./types";
import type { ChartInfo } from "./components/ChartView";
import type { LocalWorkspace, WorkspaceEntry, WorkspacePolicy, WorkspaceRight, WorkspaceRule } from "./types";

export interface WorkspacePreview {
  kind: string;
  revision: string;
  manual_styles?: Record<string, Record<string, ManualCellStyle>>;
  text?: string;
  outline?: {
    paragraphs?: { index: number; text: string }[];
    rows?: (string | number | boolean | null)[][];
    sheets?: { name: string; charts?: ChartInfo[] }[];
    slides?: { index: number; id?: number; shapes: { text: string }[] }[];
  };
}
export type FontFormat = { font_family?: string | null; font_size?: number | null; bold?: boolean | null; italic?: boolean | null };
export type ManualCellStyle = FontFormat & { fill?: string; number_format?: string };

export type ManualEdit = {
  op: "xlsx.add_sheet" | "xlsx.format_range" | "docx.add_paragraph" | "docx.replace_text" | "docx.join_previous" |
    "docx.format_text" | "docx.format_paragraph" | "docx.set_margin" | "pptx.update_placeholder" | "pptx.update_notes" |
    "pptx.add_text" | "pptx.format_text" | "pptx.add_slide" | "pptx.move_slide" | "pptx.delete_slide";
  [key: string]: string | number | boolean | undefined;
};

export type MarginSide = "top" | "bottom" | "left" | "right";
export type WordParagraphFormat = FontFormat & { align?: string };
export type CanvasState = { revision: string; aspect?: number; add?: boolean; margins?: Record<MarginSide, number>; page_width?: number;
  manual_styles?: WorkspacePreview["manual_styles"];
  items: (WordParagraphFormat & { id: number; text: string; editable: boolean; style: string; box?: [number, number, number, number] })[] };

export type ManualTarget = {
  text?: string; editable?: boolean; styles?: string[];
  notes?: string; notes_editable?: boolean; shapes?: { id: number; name: string; text: string }[];
};

/** Phát khi máy chủ báo cần đăng nhập (401) → App hiện trang đăng nhập. */
export const UNAUTHORIZED_EVENT = "office-agent-unauthorized";
export const EXTENSIONS_CHANGED = "office-agent-extensions-changed";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (res.status === 401 && !url.startsWith("/api/auth/")) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail = typeof body.detail === "string" ? body.detail : `Lỗi ${res.status}`;
    throw Object.assign(new Error(detail), { status: res.status });
  }
  if (res.status === 204) return null as T;
  return res.json();
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  canvas: (path: string, workspace?: { id: string; revision: string }, slideId?: number) => {
    const params = new URLSearchParams();
    if (slideId !== undefined) params.set("slide_id", String(slideId));
    if (workspace) {
      params.set("path", path);
      params.set("revision", workspace.revision);
    }
    const url = workspace ? `/api/workspaces/${workspace.id}` : `/api/files/${path}`;
    return request<CanvasState>(`${url}/manual-canvas?${params}`);
  },
  editCanvas: (path: string, revision: string, edit: ManualEdit, workspaceId?: string) =>
    workspaceId ? api.manualEdit(workspaceId, path, revision, edit)
      : request<{ revision: string; index?: number }>(`/api/files/${path}/manual-edit`, json("POST", { revision, edit })),
  addSlide: async (path: string, workspace?: { id: string; revision: string }) => {
    const revision = workspace?.revision ?? (await api.canvas(path)).revision;
    const result = await api.editCanvas(path, revision, { op: "pptx.add_slide" }, workspace?.id);
    return result.index!;
  },
  saveWorkspaceDraft: (id: string, path: string, closeAfterSave: boolean) =>
    request<ChatSession>(`/api/sessions/${id}/save-workspace-draft`, json("POST", { path, close_after_save: closeAfterSave })),
  closeWorkspaceFile: (id: string, path: string) =>
    request<ChatSession>(`/api/sessions/${id}/close-workspace-file`, json("POST", { path })),
  renameFile: (id: string, path: string, name: string) =>
    request<ChatSession>(`/api/sessions/${id}/rename-file`, json("PATCH", { path, name })),
  manualTarget: (id: string, path: string, revision: string, target: { paragraph: number } | { slide_id: number }) => {
    const query = new URLSearchParams({ path, revision, ...Object.fromEntries(Object.entries(target).map(([key, value]) => [key, String(value)])) });
    return request<ManualTarget>(`/api/workspaces/${id}/manual-target?${query}`);
  },
  manualEdit: (id: string, path: string, revision: string, edit: ManualEdit) =>
    request<{ revision: string; index?: number; slide_id?: number }>(`/api/workspaces/${id}/manual-edit`, json("POST", { path, revision, edit })),
  workspaceCapability: () => request<{ enabled: boolean }>("/api/workspaces/capability"),
  workspaces: (cursor?: number) => request<{ workspaces: LocalWorkspace[]; next_cursor?: number | null }>(
    cursor === undefined ? "/api/workspaces" : `/api/workspaces?cursor=${cursor}`),
  connectWorkspace: () => request<LocalWorkspace | null>("/api/workspaces", json("POST", {})),
  renameWorkspace: (id: string, name: string) => request<LocalWorkspace>(`/api/workspaces/${id}`, json("PATCH", { name })),
  forgetWorkspace: (id: string) => request<void>(`/api/workspaces/${id}`, { method: "DELETE" }),
  reconnectWorkspace: (id: string) => request<LocalWorkspace>(`/api/workspaces/${id}/connection`, json("POST", {})),
  disconnectWorkspace: (id: string) => request<LocalWorkspace>(`/api/workspaces/${id}/connection`, json("DELETE", {})),
  workspaceEntries: (id: string, directory: string, cursor = 0) =>
    request<LocalWorkspace & { entries: WorkspaceEntry[]; next_cursor: number | null }>(
      `/api/workspaces/${id}/entries?directory=${encodeURIComponent(directory)}&cursor=${cursor}`),
  workspaceRules: (id: string, cursor = 0) => request<{ rules: WorkspaceRule[]; next_cursor: number | null }>(
    `/api/workspaces/${id}/file-rules?cursor=${cursor}`),
  workspacePolicy: (id: string, path: string, directory: boolean) => request<WorkspacePolicy>(
    `/api/workspaces/${id}/file-rules/effective?${new URLSearchParams({ path, directory: String(directory) })}`),
  setWorkspaceRule: (id: string, path: string, denied: WorkspaceRight[], directory: boolean) =>
    request<{ ok: boolean }>(`/api/workspaces/${id}/file-rules`, json("PUT", { relative_path: path, denied, directory })),
  workspaceContentUrl: (id: string, path: string, revision?: string, snapshot?: string) => {
    const query = new URLSearchParams({ path });
    if (revision) query.set("revision", revision);
    if (snapshot) query.set("snapshot", snapshot);
    return `/api/workspaces/${id}/content?${query}`;
  },
  workspaceVisualUrl: (id: string, path: string, view: "thumbnail" | "slides" | "page" | "equations", revision = "", index = 0, snapshot?: string) => {
    const params: Record<string, string> = { path, view, revision, index: String(index) };
    if (snapshot) params.snapshot = snapshot;
    return `/api/workspaces/${id}/visual?${new URLSearchParams(params)}`;
  },
  workspaceSlides: (id: string, path: string, revision: string, snapshot?: string) =>
    request<{ available: boolean; pages: number }>(api.workspaceVisualUrl(id, path, "slides", revision, 0, snapshot)),
  workspaceEquations: (id: string, path: string, revision: string, snapshot?: string) =>
    request<{ latex: string; display: boolean }[]>(api.workspaceVisualUrl(id, path, "equations", revision, 0, snapshot)),
  openWorkspaceFile: (sessionId: string, path: string) =>
    request<void>(`/api/sessions/${sessionId}/workspace-file`, json("PUT", { path })),
  workspacePreview: (id: string, path: string, source?: Pick<Source, "target" | "revision">, snapshot?: string) => {
    const query = new URLSearchParams({ path });
    if (snapshot) query.set("snapshot", snapshot);
    if (source) {
      query.set("revision", source.revision);
      if (source.target.kind === "docx") query.set("paragraph", String(source.target.paragraph));
      else { query.set("sheet", source.target.sheet); query.set("cells", source.target.range); }
    }
    return request<WorkspacePreview>(`/api/workspaces/${id}/preview?${query}`);
  },
  workspaceHistory: (id: string, path: string) => request<{ revision: string; can_undo: boolean; can_redo: boolean;
    versions: { id: string; timestamp: number }[] }>(
    `/api/workspaces/${id}/history?path=${encodeURIComponent(path)}`),
  stepWorkspaceVersion: (id: string, path: string, revision: string, direction: "undo" | "redo") =>
    request<{ ok: true }>(`/api/workspaces/${id}/version-step`, json("POST", { path, revision, direction })),
  restoreWorkspace: (id: string, path: string, snapshot: string, revision: string) =>
    request<{ ok: true }>(`/api/workspaces/${id}/restore`, json("POST", { path, snapshot, revision })),
  workspaceSuggestions: (id: string, path: string) => request<WordReviewState>(
    `/api/workspaces/${id}/suggestions?path=${encodeURIComponent(path)}`),
  resolveWorkspaceSuggestion: (id: string, path: string, suggestion_id: string, revision: string, decision: "accept" | "reject") =>
    request<{ diff: FileDiff }>(`/api/workspaces/${id}/suggestions`, json("POST", { path, suggestion_id, revision, decision })),
  editWorkspaceCells: (id: string, path: string, revision: string, sheet: string, cells: { ref: string; value: string | null }[]) =>
    request<{ ok: true }>(`/api/workspaces/${id}/cells`, json("PUT", { path, revision, sheet, cells })),
  skills: () => request<SkillOption[]>("/api/skills"),
  manageSkills: () => request<ManagedSkill[]>("/api/skills/manage"),
  importSkill: (content: string) => request<ManagedSkill>("/api/skills", json("POST", { content })),
  toggleSkill: (name: string, enabled: boolean) => request<ManagedSkill>(
    "/api/skills/" + encodeURIComponent(name), json("PATCH", { enabled })),
  deleteSkill: (name: string) => request<{ ok: boolean }>("/api/skills/" + encodeURIComponent(name), { method: "DELETE" }),
  me: () => request<AuthState>("/api/auth/me"),
  login: (email: string, password: string) => request<AuthUser>("/api/auth/login", json("POST", { email, password })),
  register: (email: string, name: string, password: string) =>
    request<AuthUser>("/api/auth/register", json("POST", { email, name, password })),
  logout: async () => {
    await fetch("/api/auth/logout", { method: "POST" });
  },
  susQuestions: () => request<{ questions: string[]; scale: string[] }>("/api/sus/questions"),
  submitSus: (answers: number[], participant: string, comment: string) =>
    request<{ id: string; score: number }>("/api/sus", json("POST", { answers, participant, comment })),
  susSummary: () => request<SusSummary>("/api/sus/summary"),
  susExportUrl: "/api/sus/export.csv",
  /** kind: bắt đầu với tệp trống loại đó; bỏ trống = phiên không có tệp (để tải tệp lên). */
  createSession: (kind?: FileKind, workspaceId?: string) =>
    request<ChatSession>("/api/sessions", json("POST", { kind: kind ?? null, workspace_id: workspaceId })),
  listSessions: () => request<ChatSession[]>("/api/sessions"),
  getSession: (sid: string) => request<ChatSession>(`/api/sessions/${sid}`),
  renameSession: (sid: string, title: string) => request<ChatSession>(`/api/sessions/${sid}`, json("PATCH", { title })),
  deleteSession: async (sid: string) => {
    const res = await fetch(`/api/sessions/${sid}`, { method: "DELETE" });
    if (!res.ok) throw new Error(`Không xoá được phiên (lỗi ${res.status})`);
  },
  messages: (sid: string) =>
    request<{
      id: string;
      role: "user" | "model";
      text: string;
      turn_id?: string | null;
      sources?: Source[];
      tools?: { id: string; name: string; args: Record<string, unknown>; ok: boolean; result?: Record<string, unknown> }[];
      can_undo?: boolean;
    }[]>(`/api/sessions/${sid}/messages`),
  undoLastRequest: (sid: string) => request<OfficeFile[]>(`/api/sessions/${sid}/undo-last`, { method: "POST" }),
  listFiles: (sid: string) => request<OfficeFile[]>(`/api/sessions/${sid}/files`),
  uploadFile: (sid: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<OfficeFile>(`/api/sessions/${sid}/files`, { method: "POST", body: form });
  },
  fileContentUrl: (fid: string) => `/api/files/${fid}/content`,
  outline: (fid: string) => request<any>(`/api/files/${fid}/outline`),
  suggestions: (fid: string) => request<WordReviewState>(`/api/files/${fid}/suggestions`),
  resolveSuggestion: (fid: string, id: string, revision: string, decision: "accept" | "reject") =>
    request<{ file: OfficeFile; diff: FileDiff; summary: string }>(
      `/api/files/${fid}/suggestions/${encodeURIComponent(id)}/resolve`, json("POST", { revision, decision })),
  sourceLocation: (source: Source) => request<{ target: SourceTarget; version: number }>(
    `/api/files/${source.file_id}/source-location`, json("POST", { revision: source.revision, target: source.target })),
  sourceOutline: (source: Source, paragraph: number) => request<WordOutline>(
    `/api/files/${source.file_id}/outline?revision=${source.revision}&start=${Math.max(0, paragraph - 20)}&limit=41`),
  sourceWorkbook: async (source: Source) => {
    const response = await fetch(`/api/files/${source.file_id}/content?revision=${source.revision}`);
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail ?? "Không mở được nguồn.");
    return response.arrayBuffer();
  },
  editCells: (fid: string, sheet: string, cells: { ref: string; value: string | null }[]) =>
    request<{ file: OfficeFile; diff: FileDiff; summary: string }>(`/api/files/${fid}/cells`, json("PUT", { sheet, cells })),
  equations: (fid: string) => request<{ latex: string; display: boolean }[]>(`/api/files/${fid}/equations`),
  pages: (fid: string) => request<{ available: boolean; pages: number; version?: number }>(`/api/files/${fid}/pages`),
  pageUrl: (fid: string, i: number, version: number) => `/api/files/${fid}/pages/${i}.png?v=${version}`,
  thumbnailUrl: (fid: string, version: number) => `/api/files/${fid}/thumbnail.png?v=${version}`,
  assetUrl: (sessionId: string, name: string) => `/api/sessions/${sessionId}/assets/${encodeURIComponent(name)}`,
  versions: (fid: string) => request<FileVersion[]>(`/api/files/${fid}/versions`),
  undo: (fid: string) => request<OfficeFile>(`/api/files/${fid}/undo`, { method: "POST" }),
  redo: (fid: string) => request<OfficeFile>(`/api/files/${fid}/redo`, { method: "POST" }),
  restore: (fid: string, n: number) => request<OfficeFile>(`/api/files/${fid}/restore/${n}`, { method: "POST" }),
  transcribe: (sid: string, audio: Blob) => {
    const form = new FormData();
    form.append("audio", audio, "voice.webm");
    return request<{ text: string }>(`/api/sessions/${sid}/transcribe`, { method: "POST", body: form });
  },
  getSettings: () => request<AppSettings>("/api/settings"),
  fetchModels: (body: { provider: Exclude<AppSettings["provider"], "mock">; api_key?: string; ollama_base_url?: string; custom_base_url?: string }) =>
    request<{ models: string[]; latency_ms: number }>("/api/settings/models/fetch", json("POST", body)),
  saveSettings: (patch: Partial<Omit<AppSettings, "has_key">> & { api_keys?: Record<string, string> }) =>
    request<AppSettings>("/api/settings", json("PUT", patch)),
};
