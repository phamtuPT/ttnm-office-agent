export type FileKind = "xlsx" | "docx" | "pptx";
export type WorkspaceRight = "read" | "edit" | "delete" | "create";
export interface WorkspaceRule { path: string; denied: WorkspaceRight[]; directory?: boolean }
export interface WorkspacePolicy { denied: WorkspaceRight[]; inherited_denied: WorkspaceRight[] }
export interface LocalWorkspace { id: string; display_name: string; connected: boolean }
export interface WorkspaceEntry {
  id: string | null;
  relative_path: string;
  directory: boolean;
  kind: string;
  permissions: Record<WorkspaceRight, boolean>;
  rule_paths: string[];
}

export interface ChatSession {
  workspace_id?: string | null;
  workspace_connected?: boolean;
  workspace_file?: string | null;
  workspace_draft?: string | null;
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  kind: FileKind | null; // loại của tệp đầu tiên trong phiên
  files: { id: string; name: string; kind: FileKind }[];
  message_count: number;
  preview: { file_id: string; version: number; kind: FileKind } | null; // tệp dùng làm ảnh xem trước
}

export interface OfficeFile {
  id: string;
  name: string;
  kind: FileKind;
  current_version: number;
  oldest_version: number;
  latest_version: number;
}

export interface FileVersion {
  number: number;
  source: string;
  summary: string;
  request: string;
  created_at: string;
  current: boolean;
  diff: FileDiff;
}

/** Vùng người dùng chọn trên khung xem trước — agent chỉ được sửa trong vùng này. */
export interface Selection {
  file: string;
  sheet?: string;
  range?: string;
  paragraphs?: number[];
  slides?: number[];
}

export type QuickActionId = "word_shorten" | "word_fix_spelling" | "word_formalize" | "excel_summarize" | "excel_explain_formula";
export interface QuickAction {
  action: QuickActionId;
  version: number;
}
export interface QuickActionDraft extends QuickAction {
  selection: Selection;
  fileId: string;
  text: string;
  reloadKey: number;
}
export type SourceTarget = { kind: "docx"; paragraph: number } | { kind: "xlsx"; sheet: string; range: string };
export interface Source {
  id: string;
  file_id: string;
  file_name: string;
  version: number;
  revision: string;
  target: SourceTarget;
}
export type PreviewLocation =
  | { source: Source; kind: "docx"; paragraph: number; outline: WordOutline }
  | { source: Source; kind: "xlsx"; sheet: string; range: string; buffer: ArrayBuffer };
export interface WordOutline {
  paragraphs: { index: number; style: string; text: string }[];
}
export interface WordSuggestion {
  id: string;
  paragraph: number;
  before: string;
  after: string;
}
export interface WordComment {
  id: string;
  author: string;
  text: string;
}
export interface WordReviewState {
  revision: string;
  suggestions: WordSuggestion[];
  comments?: WordComment[];
}

export interface FileDiff {
  created?: boolean;
  cells?: { sheet: string; ref: string; kind: "value" | "format"; before: unknown; after: unknown }[];
  values_total?: number;
  formats_total?: number;
  charts?: { sheet: string; before: number; after: number }[];
  sheets_added?: string[];
  sheets_removed?: string[];
  paragraphs?: { op: string; before_index: number; after_index: number; before: string[]; after: string[] }[];
  slides?: { index: number; before: string | null; after: string | null }[];
  styles?: boolean; // Word: đổi kiểu chữ dùng chung / lề trang
  design?: boolean; // PowerPoint: đổi mẫu thiết kế / bảng màu
}

export type Provider = "gemini" | "openai" | "ollama" | "custom" | "mock";

export interface ModelSet {
  agent: string;
  lite: string;
  fallback: string;
  stt: string;
}

export interface AppSettings {
  provider: Provider;
  models: Record<Provider, ModelSet>;
  ollama_base_url: string;
  custom_name: string;
  custom_base_url: string;
  pii_masking: boolean;
  has_key: { gemini: boolean; openai: boolean; custom: boolean };
  render_available?: boolean;
}

export type ChatItem =
  | { kind: "text"; role: "user" | "model"; text: string; streaming?: boolean; sources?: Source[]; turnId?: string | null; canUndo?: boolean }
  | { kind: "tool"; id: string | null; name: string; args: Record<string, unknown>; status: "running" | "ok" | "error"; result?: Record<string, unknown> }
  | { kind: "change"; fileId: string; fileName: string; version: number; summary: string }
  | { kind: "notice"; text: string };

export interface ConfirmRequest {
  id: string;
  tool: string;
  args: Record<string, unknown>;
}

export interface TurnAdditions { skill?: string; reply_preferences?: import("./preferences").ReplyPreferences }
export interface SkillOption { name: string; description: string; title?: string; kinds?: FileKind[] }
export interface ManagedSkill extends SkillOption { content: string; enabled: boolean; builtin: boolean }

/** Sự kiện server → client. Đặc tả: docs/API.md */
export type ServerEvent =
  | { type: "turn.start"; turn_id: string; provider: string; model: string }
  | { type: "skill.selected"; name: string }
  | { type: "turn.end" | "turn.cancelled"; turn_id?: string }
  | { type: "message.delta"; text: string }
  | { type: "message.done"; text: string; sources?: Source[] }
  | { type: "tool.start"; id: string | null; name: string; args: Record<string, unknown> }
  | { type: "tool.result" | "tool.error"; id: string | null; name: string; result: Record<string, unknown> }
  | { type: "file.changed"; file_id: string; file_name: string; version: number; summary: string; diff: FileDiff }
  | { type: "workspace.changed"; file: string; change?: "created" | "edited" | "deleted"; files?: string[] }
  | ({ type: "confirm.request" } & ConfirmRequest)
  | { type: "session.title"; title: string }
  | { type: "error"; message: string };

export const TOOL_LABELS: Record<string, string> = {
  list_files: "Xem danh sách tệp",
  workspace_list_files: "Xem danh sách tệp",
  workspace_file_history: "Lịch sử tệp",
  workspace_compare_versions: "So sánh phiên bản",
  workspace_restore_file: "Khôi phục",
  workspace_delete_file: "Xóa tệp",
  render_pages: "Tự kiểm tra bố cục bằng hình ảnh",
  undo_last_request: "Hoàn tác yêu cầu trước",
  excel_inspect: "Đọc cấu trúc bảng tính",
  excel_read_range: "Đọc vùng ô",
  excel_create_workbook: "Tạo bảng tính mới",
  excel_write_cells: "Ghi ô",
  excel_format_range: "Định dạng ô",
  excel_conditional_format: "Tô màu có điều kiện",
  excel_add_chart: "Thêm biểu đồ",
  excel_delete_sheet: "Xoá sheet",
  excel_sort_range: "Sắp xếp",
  excel_set_filter: "Bộ lọc",
  word_inspect: "Đọc dàn ý tài liệu",
  word_create_document: "Tạo tài liệu Word",
  word_replace_paragraph: "Sửa đoạn văn",
  word_insert_paragraph: "Chèn đoạn văn",
  word_insert_image: "Chèn ảnh vào Word",
  pptx_inspect: "Đọc dàn ý slide",
  pptx_create_presentation: "Tạo bài trình chiếu",
  pptx_set_text: "Sửa chữ trên slide",
  pptx_set_notes: "Ghi chú thuyết trình",
  pptx_add_image: "Chèn ảnh vào slide",
  pptx_add_slide: "Thêm slide",
  pptx_delete_slide: "Xoá slide",
  pptx_move_slide: "Đổi thứ tự slide",
  pptx_add_table: "Chèn bảng vào slide",
  pptx_add_chart: "Chèn biểu đồ vào slide",
  excel_add_sheet: "Thêm sheet",
  pptx_add_shape: "Vẽ hình khối",
  pptx_set_theme: "Đổi bảng màu bài trình chiếu",
  pptx_check_layout: "Tự kiểm tra bố cục slide",
  word_insert_table: "Chèn bảng Word",
  word_find_replace: "Tìm và thay",
  word_rewrite_paragraphs: "Viết lại các đoạn",
  word_copy_style: "Sao chép phong cách tài liệu",
  word_add_comment: "Ghi nhận xét",
  word_suggest_edit: "Đề xuất sửa (Track Changes)",
  format_keywords: "Nhấn mạnh từ khoá",
  compare_versions: "So sánh phiên bản",
  compare_files: "So sánh hai tệp",
  image_edit: "Xử lý ảnh",
  ocr_image: "OCR cục bộ",
  run_python: "Chạy phân tích (sandbox)",
};

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  is_admin: boolean;
}

/** enabled=false: chạy một người trên máy, không cần đăng nhập. */
export interface AuthState {
  enabled: boolean;
  user: AuthUser | null;
  can_register: boolean;
}

export interface SusSummary {
  n: number;
  mean: number | null;
  sd: number | null;
  min: number | null;
  max: number | null;
  target: number;
  meets_target: boolean;
  per_question: (number | null)[];
  responses: { participant: string; score: number; comment: string; created_at: string }[];
}
