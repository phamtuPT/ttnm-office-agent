import { translator, useLocale, type Locale } from "../locale";
import { FolderOpen, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "../api";
import { FileKindIcon, KIND_LABEL, KIND_NOUN, Thumb } from "../components/icons";
import { type BarProps, TopBar } from "../components/TopBar";
import { navigate } from "../router";
import type { ChatSession, FileKind } from "../types";

const START: { kind: FileKind; title: string; desc: string }[] = [
  { kind: "xlsx", title: "Bảng tính", desc: "Excel · công thức, biểu đồ, định dạng" },
  { kind: "docx", title: "Tài liệu", desc: "Word · báo cáo, hợp đồng, công văn" },
  { kind: "pptx", title: "Bản trình chiếu", desc: "PowerPoint · slide 16:9, ghi chú" },
];

type Filter = "all" | FileKind;
type Sort = "recent" | "name";

/** Ảnh thu nhỏ nội dung thật của tệp chính trong phiên; lỗi hoặc chưa có tệp thì dùng ảnh minh hoạ. */
function SessionPreview({ session }: { session: ChatSession }) {
  const [failed, setFailed] = useState(false);
  const p = session.preview;
  if (!failed && session.workspace_id && session.workspace_file) {
    return <img src={api.workspaceVisualUrl(session.workspace_id, session.workspace_file, "thumbnail")} alt="" loading="lazy"
      onError={() => setFailed(true)} />;
  }
  if (!p || failed) return <Thumb kind={session.kind} />;
  return <img src={api.thumbnailUrl(p.file_id, p.version)} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

function formatWhen(iso: string, locale: Locale): string {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString())
    return translator(locale)("hôm nay, {0}", d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }));
  return d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

/** Trang chủ: chọn loại tệp để bắt đầu phiên mới, bên dưới là các phiên làm việc trước đó. */
export function HomePage({ bar, onError, workspaceId }: {
  bar: BarProps; onError: (m: string) => void; workspaceId?: string;
}) {
  const { locale, t: tr } = useLocale();
  const [sessions, setSessions] = useState<ChatSession[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<ChatSession | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);

  const load = () => api.listSessions().then(setSessions).catch((e) => onError(tr("Không kết nối được máy chủ: {0}", e.message)));
  useEffect(() => { load(); }, []);

  const start = async (kind?: FileKind, files?: FileList) => {
    setBusy(true);
    try {
      const s = workspaceId ? await api.createSession(kind, workspaceId) : await api.createSession(kind);
      for (const f of Array.from(files ?? [])) {
        try {
          await api.uploadFile(s.id, f);
        } catch (e) {
          onError(`${f.name}: ${(e as Error).message}`);
        }
      }
      navigate({ page: "session", id: s.id });
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: ChatSession) => {
    setToDelete(null);
    try {
      await api.deleteSession(s.id);
      setSessions((xs) => xs?.filter((x) => x.id !== s.id) ?? null);
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const shown = useMemo(() => {
    const xs = (sessions ?? []).filter((s) =>
      (!workspaceId || s.workspace_id === workspaceId) &&
      (filter === "all" || s.kind === filter || s.files.some((f) => f.kind === filter)));
    return sort === "name" ? [...xs].sort((a, b) => a.title.localeCompare(b.title, locale)) : xs;
  }, [sessions, filter, sort, workspaceId, locale]);
  const recentCount = sessions?.filter((s) => !workspaceId || s.workspace_id === workspaceId).length;

  return (
    <div className="app home">
      <TopBar bar={bar} activeId={null} workspaceId={workspaceId} />

      <div className="surface">
      <main className="home-main">
        <section className="start" aria-labelledby="start-title">
          <div className="home-inner">
            <header className="phead">
              <h1 id="start-title" className="title">{tr("Bắt đầu làm việc mới")}</h1>
              {workspaceId && <button className="btn" onClick={() => navigate({ page: "workspace-permissions", id: workspaceId })}>
                {tr("Quyền hạn agent")}
              </button>}
            </header>
            <div className="start-grid">
              {START.map((t) => (
                <button key={t.kind} className={`start-tile ${t.kind}`} onClick={() => start(t.kind)} disabled={busy}
                  aria-label={tr("{0} — tạo mới ({1})", tr(t.title), tr(t.desc))}>
                  <span className="tile-body">
                    <FileKindIcon kind={t.kind} size={20} />
                    <span><b>{tr(t.title)}</b><small>{tr(t.desc)}</small></span>
                  </span>
                </button>
              ))}
              <button className="start-tile open" onClick={() => workspaceId ? void start() : uploadRef.current?.click()} disabled={busy}
                aria-label={workspaceId ? tr("Mở tệp có sẵn trong workspace") : tr("Mở tệp có sẵn — tải lên .xlsx, .docx, .pptx")}>
                <span className="tile-body">
                  <FolderOpen size={20} className="kind-icon none" aria-hidden />
                  <span><b>{tr("Mở tệp có sẵn")}</b><small>{workspaceId ? tr("Duyệt tệp trong workspace") : tr("Tải lên .xlsx, .docx, .pptx")}</small></span>
                </span>
              </button>
              {!workspaceId && <input ref={uploadRef} type="file" accept=".xlsx,.docx,.pptx" multiple hidden
                onChange={(e) => { if (e.target.files?.length) start(undefined, e.target.files); e.target.value = ""; }} />}
            </div>
          </div>
        </section>

        <section className="recent" aria-labelledby="recent-title">
          <div className="home-inner">
            <div className="recent-head">
              <h2 id="recent-title" className="section-heading">{tr("Phiên làm việc gần đây")}</h2>
              {sessions && <span className="count">{recentCount}</span>}
              <span className="spacer" />
              <div className="segmented" role="group" aria-label={tr("Lọc theo loại tệp")}>
                {(["all", "xlsx", "docx", "pptx"] as Filter[]).map((k) => (
                  <button key={k} className={filter === k ? "active" : ""} onClick={() => setFilter(k)} aria-pressed={filter === k}>
                    {k !== "all" && <FileKindIcon kind={k} size={14} />}{k === "all" ? tr("Tất cả") : KIND_LABEL[k]}
                  </button>
                ))}
              </div>
              <select className="select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={tr("Sắp xếp")}>
                <option value="recent">{tr("Mở gần đây")}</option>
                <option value="name">{tr("Tên A → Z")}</option>
              </select>
            </div>

            {sessions === null && <p className="hint">{tr("Đang tải…")}</p>}
            {sessions && shown.length === 0 && (
              <div className="empty-recent">
                {recentCount === 0 ? tr("Chưa có phiên làm việc nào. Chọn một loại tệp ở trên để bắt đầu.") : tr("Không có phiên nào khớp bộ lọc.")}
              </div>
            )}
            <div className="session-grid">
              {shown.map((s) => (
                <article key={s.id} className="session-card">
                  <button className="session-open" onClick={() => navigate({ page: "session", id: s.id })}>
                    <span className={`session-thumb ${s.kind ?? "none"}`}><SessionPreview session={s} /></span>
                    <span className="session-info">
                      <b title={s.title}>{s.title}</b>
                      <span className="session-meta">
                        <FileKindIcon kind={s.kind} size={15} />
                        {s.kind ? tr(KIND_NOUN[s.kind]) : tr("Chưa có tệp")} · {formatWhen(s.updated_at, locale)}
                      </span>
                      <span className="session-files">
                        {tr("{0} tệp · {1} yêu cầu", s.files.length, s.message_count)}
                      </span>
                    </span>
                  </button>
                  <button className="btn icon ghost session-delete" onClick={() => setToDelete(s)} aria-label={tr("Xoá phiên {0}", s.title)} title={tr("Xoá phiên")}>
                    <Trash2 size={16} aria-hidden />
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
      </div>

      {toDelete && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="del-title">
          <div className="modal">
            <h3 id="del-title">{tr("Xoá phiên “{0}”?", toDelete.title)}</h3>
            <p className="muted">{toDelete.workspace_id
              ? tr("Lịch sử hội thoại của phiên sẽ bị xóa vĩnh viễn. Tệp và bản lưu trong workspace vẫn được giữ.")
              : tr("Toàn bộ {0} tệp, các phiên bản sao lưu và lịch sử hội thoại của phiên này sẽ bị xoá vĩnh viễn. Hãy tải về những tệp cần giữ trước.", toDelete.files.length)}</p>
            <div className="modal-actions">
              <button className="btn" onClick={() => setToDelete(null)} autoFocus>{tr("Huỷ")}</button>
              <button className="btn danger" onClick={() => remove(toDelete)}><Trash2 size={15} aria-hidden /> {tr("Xoá vĩnh viễn")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
