import { translator, useLocale, type Locale } from "../locale";
import { BookOpen, Check, ChevronRight, Download, FilePen, ImagePlus, LoaderCircle, Mic, Save, SendHorizontal, Square, Undo2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api, EXTENSIONS_CHANGED } from "../api";
import type { ChatItem, FileKind, QuickActionDraft, Selection, SkillOption, Source, TurnAdditions } from "../types";
import { TOOL_LABELS } from "../types";
import type { OutgoingImage } from "../useChatSocket";
import { Markdown } from "./Markdown";
import { VoiceButton } from "./VoiceButton";

interface Props {
  sessionId: string;
  items: ChatItem[];
  busy: boolean;
  connected: boolean;
  activeFileKind?: FileKind | null;
  needsSave?: boolean;
  onSaveDraft?: () => void;
  onUndoTurn?: () => void;
  undoBusy?: boolean;
  selection: Selection | null;
  onClearSelection: () => void;
  onSend: (text: string, images: OutgoingImage[], quick?: QuickActionDraft, additions?: TurnAdditions) => void | boolean;
  quickDraft?: QuickActionDraft | null;
  quickValid?: (draft: QuickActionDraft) => boolean;
  onOpenSource?: (source: Source) => void;
  onCancel: () => void;
  onOpenFile: (fileId: string) => void;
}

const MAX_IMAGE_MB = 10;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/heic", "image/gif"];

const KIND_LABELS: Record<FileKind, string> = { docx: "Word", xlsx: "Excel", pptx: "PowerPoint" };
const KIND_SHORT: Record<FileKind, string> = { docx: "Word", xlsx: "Excel", pptx: "PPT" };

const STARTERS: Record<FileKind | "default", string[]> = {
  docx: [
    "Tóm tắt nội dung và các điểm chính của tài liệu",
    "Rà soát chính tả, câu chữ và đề xuất sửa (Track Changes)",
    "Biến ghi chú thành báo cáo có cấu trúc chuẩn",
  ],
  xlsx: [
    "Phân tích dữ liệu, thêm công thức tổng hợp và biểu đồ",
    "Kiểm tra, làm sạch dữ liệu trùng lặp và chuẩn hóa bảng",
    "Chạy phân tích thống kê và vẽ biểu đồ bằng Python",
  ],
  pptx: [
    "Kiểm tra bố cục, chỉnh sửa gọn và viết ghi chú thuyết trình",
    "Lập dàn ý bài thuyết trình theo cấu trúc kim tự tháp",
    "Tạo bài giảng kèm kịch bản thuyết trình chi tiết",
  ],
  default: [
    "Tạo báo cáo Word chuyên nghiệp kèm bảng số liệu",
    "Tạo bảng tính Excel có công thức và biểu đồ",
    "Lập dàn ý bài thuyết trình 8 slide kèm ghi chú nói",
  ],
};

/** Một ô Excel đơn lẻ chỉ là vị trí con trỏ (điểm neo), không giới hạn vùng trợ lý được sửa. */
export function isAnchor(s: Selection) {
  if (!s.range) return false;
  const [a, b] = s.range.replaceAll("$", "").toUpperCase().split(":");
  return !b || a === b;
}

export function describeSelection(s: Selection, locale: Locale = "vi") {
  if (s.range) return `${s.file} › ${s.sheet}!${s.range}`;
  if (s.paragraphs) return translator(locale)("{0} › đoạn {1}", s.file, s.paragraphs.map((i) => i + 1).join(", "));
  if (s.slides) return `${s.file} › slide ${s.slides.map((i) => i + 1).join(", ")}`;
  return s.file;
}

function readAsBase64(file: File): Promise<OutgoingImage> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve({ mime: file.type, data: (r.result as string).split(",")[1] });
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

type ToolItem = Extract<ChatItem, { kind: "tool" }>;
type Block = { kind: "tools"; items: ToolItem[] } | ChatItem;

/** Gom các bước tool liên tiếp thành một khối terminal. */
export function toBlocks(items: ChatItem[]): Block[] {
  const out: Block[] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.kind === "tool" && last?.kind === "tools") last.items.push(it);
    else if (it.kind === "tool") out.push({ kind: "tools", items: [it] });
    else out.push(it);
  }
  return out;
}

export function ChatPanel(p: Props) {
  const lastItem = p.items[p.items.length - 1];
  const { locale, t: tr } = useLocale();
  const [text, setText] = useState("");
  const [skills, setSkills] = useState<SkillOption[]>([]);
  const [skill, setSkill] = useState("");
  const [skillIndex, setSkillIndex] = useState(0);
  const [skillMenuDismissed, setSkillMenuDismissed] = useState(false);
  const [skillPickerOpen, setSkillPickerOpen] = useState(false);
  const [showAllSkills, setShowAllSkills] = useState(false);
  const [quick, setQuick] = useState<QuickActionDraft | null>(null);
  const [pending, setPending] = useState<QuickActionDraft | null>(null);
  const [interim, setInterim] = useState("");
  const [composerError, setComposerError] = useState("");
  const [images, setImages] = useState<{ name: string; url: string; img: OutgoingImage }[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  const skillMenuId = useId();
  const activeSkillRef = useRef<HTMLDivElement>(null);
  const attachmentRef = useRef<HTMLInputElement>(null);
  const lastDraft = useRef<QuickActionDraft | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      api.skills().then((items) => {
        if (active) { setSkills(items); setSkill((id) => items.some((item) => item.name === id) ? id : ""); }
      }).catch(() => {});
    };
    load();
    window.addEventListener(EXTENSIONS_CHANGED, load);
    return () => { active = false; window.removeEventListener(EXTENSIONS_CHANGED, load); };
  }, []);

  useEffect(() => {
    if (!p.busy) { setElapsed(0); return; }
    setElapsed(0);
    const timer = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [p.busy]);

  useEffect(() => {
    if (!skillPickerOpen) return;
    const dismissOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !composerRef.current?.contains(e.target)) setSkillPickerOpen(false);
    };
    const dismissEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSkillPickerOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [skillPickerOpen]);

  const useDraft = (draft: QuickActionDraft) => {
    setText(draft.text);
    setQuick(draft);
    setPending(null);
    inputRef.current?.focus();
  };

  useEffect(() => {
    const draft = p.quickDraft;
    if (!draft || lastDraft.current === draft) return;
    lastDraft.current = draft;
    if (text.trim()) setPending(draft);
    else useDraft(draft);
  }, [p.quickDraft, text]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [p.items]);

  const addImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setComposerError("");
    for (const f of Array.from(files ?? [])) {
      if (!IMAGE_TYPES.includes(f.type)) {
        setComposerError(tr("{0}: chỉ nhận ảnh PNG, JPEG, WEBP, HEIC, GIF", f.name));
        continue;
      }
      if (f.size > MAX_IMAGE_MB * 1024 * 1024) {
        setComposerError(tr("{0}: ảnh vượt quá {1} MB", f.name, MAX_IMAGE_MB));
        continue;
      }
      try {
        const img = await readAsBase64(f);
        setImages((xs) => [...xs, { name: f.name, url: URL.createObjectURL(f), img }]);
      } catch {
        setComposerError(tr("Không đọc được ảnh {0}. Hãy chọn lại.", f.name));
      }
    }
  };

  const staleQuick = !!quick && p.quickValid?.(quick) === false;
  const skillTitle = (name: string) => {
    if (name === "ra-soat-van-ban") return tr("Rà soát văn bản");
    return skills.find((s) => s.name === name)?.title || name;
  };
  const optionTitle = (item: SkillOption) =>
    item.title || (item.name === "ra-soat-van-ban" ? tr("Rà soát văn bản") : item.name);

  const query = /^\s*\/([^\s/]*)$/.exec(text)?.[1]?.toLowerCase();
  const slashOpen = query !== undefined && !skillMenuDismissed;
  const showSkills = (slashOpen || skillPickerOpen) && !quick && !pending;

  useEffect(() => {
    if (!showSkills) setShowAllSkills(false);
  }, [showSkills]);

  const filteredByKind = p.activeFileKind && !showAllSkills
    ? skills.filter((item) => !item.kinds?.length || item.kinds.includes(p.activeFileKind!))
    : skills;
  const hasKindFilter = Boolean(p.activeFileKind && skills.some((item) => item.kinds?.length));
  const filterTerm = query ?? "";
  const matches = showSkills
    ? filteredByKind.filter((item) =>
      !filterTerm
      || item.name.toLowerCase().includes(filterTerm)
      || optionTitle(item).toLowerCase().includes(filterTerm)
      || item.description.toLowerCase().includes(filterTerm))
    : [];
  const activeIndex = matches.length ? Math.min(skillIndex, matches.length - 1) : -1;

  const chooseSkill = (name: string) => {
    setSkill(name);
    if (query !== undefined) setText("");
    setSkillIndex(0);
    setSkillPickerOpen(false);
    inputRef.current?.focus();
  };

  useEffect(() => {
    activeSkillRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  const canSend = p.connected && !p.needsSave && !p.busy && !pending && !staleQuick && !slashOpen
    && (text.trim().length > 0 || images.length > 0);
  const submit = () => {
    if (!canSend) return;
    setSkillPickerOpen(false);
    const attachments = images.map((x) => x.img);
    const sent = quick ? p.onSend(text.trim(), attachments, quick) : skill
      ? p.onSend(text.trim(), attachments, undefined, { skill })
      : p.onSend(text.trim(), attachments);
    if (sent === false) return;
    setQuick(null);
    setSkill("");
    setText("");
    setImages([]);
    setComposerError("");
  };

  const starters = STARTERS[p.activeFileKind ?? "default"];

  return (
    <section className="chat" aria-label={tr("Hội thoại")}>
      <div className="chat-log" aria-live="polite">
        {p.items.length === 0 && (
          <div className="chat-empty">
            <h2>{tr("Bạn cần làm gì với tệp?")}</h2>
            <p>{tr("Gõ, nói hoặc dán ảnh. Trợ lý nêu kế hoạch, làm trực tiếp trên tệp đang mở và báo lại chỗ đã sửa. Muốn sửa đúng một vùng thì chọn vùng đó trên khung xem trước trước khi gửi.")}</p>
            <div className="starter-prompts" aria-label={tr("Gợi ý nhanh")}>
              {starters.map((prompt) => (
                <button key={prompt} type="button" className="btn small starter-chip"
                  onClick={() => { setText(tr(prompt)); inputRef.current?.focus(); }}>
                  {tr(prompt)}
                </button>
              ))}
            </div>
          </div>
        )}
        {toBlocks(p.items).map((b, i) =>
          b.kind === "tools"
            ? <ToolLog key={i} items={b.items} sessionId={p.sessionId} />
            : <ChatRow key={i} item={b} busy={p.busy} undoBusy={p.undoBusy}
                onUndoTurn={p.onUndoTurn} onOpenFile={p.onOpenFile} onOpenSource={p.onOpenSource} />,
        )}
        {p.busy && !p.items.some((x) => x.kind === "text" && x.streaming) && (
          <div className="notice status-line" role="status">
            <LoaderCircle size={14} className="spin" aria-hidden />
            <span>
              {(!lastItem || (lastItem.kind === "text" && lastItem.role === "user"))
                ? tr("Đang lập kế hoạch…") : tr("Đang xử lý…")}
              {elapsed >= 3 && <span className="status-elapsed">{` · ${elapsed}s`}</span>}
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      <div className="context-chips">
        {!quick && skill && <span className="chip">
          <b>{skillTitle(skill)}</b>
          <button type="button" onClick={() => { setSkill(""); inputRef.current?.focus(); }}
            aria-label={tr("Bỏ Skill {0}", skillTitle(skill))}><X size={14} aria-hidden /></button>
        </span>}
        {p.selection && (isAnchor(p.selection) ? (
          <span className="chip muted" title={tr("Một ô chỉ là vị trí bắt đầu, trợ lý vẫn được ghi ra các ô khác. Kéo chọn nhiều ô để giới hạn vùng sửa.")}>
            <b>{p.selection.range}</b>
            <button onClick={p.onClearSelection} aria-label={tr("Bỏ ô đang chọn")}><X size={14} aria-hidden /></button>
          </span>
        ) : (
          <span className="chip" title={tr("Trợ lý chỉ được sửa trong vùng này")}>
            {!p.selection.range && tr("Chỉ sửa trong:")}
            <b>{p.selection.range ?? describeSelection(p.selection, locale)}</b>
            <button onClick={p.onClearSelection} aria-label={tr("Bỏ vùng chọn")}><X size={14} aria-hidden /></button>
          </span>
        ))}
        {images.map((x, i) => (
          <span className="chip img" key={i}>
            <img src={x.url} alt="" />
            {x.name}
            <button onClick={() => setImages((xs) => xs.filter((_, j) => j !== i))} aria-label={tr("Bỏ ảnh {0}", x.name)}><X size={14} aria-hidden /></button>
          </span>
        ))}
      </div>

      <div className="composer" ref={composerRef}>
        {showSkills && <div className="skill-suggestions">
          {hasKindFilter && (
            <div className="skill-suggestions-head">
              <span>
                {showAllSkills
                  ? tr("Tất cả Skill ({0})", skills.length)
                  : tr("Phù hợp với {0}", KIND_LABELS[p.activeFileKind!])}
              </span>
              <button type="button" className="link" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { setShowAllSkills((v) => !v); setSkillIndex(0); }}>
                {showAllSkills ? tr("Chỉ hiện phù hợp") : tr("Hiện tất cả ({0})", skills.length)}
              </button>
            </div>
          )}
          <div id={skillMenuId} role="listbox" aria-label={tr("Chọn Skill")}>
            {matches.map((item, index) => <div key={item.name} id={`${skillMenuId}-${index}`} role="option"
              aria-selected={index === activeIndex} ref={index === activeIndex ? activeSkillRef : undefined}
              className="skill-suggestion" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseSkill(item.name)}>
              <div className="skill-suggestion-top">
                <b>{optionTitle(item)}</b>
                {item.title && item.title !== item.name && <code className="skill-slug">{item.name}</code>}
                {item.kinds?.map((k) => <span key={k} className={`pill skill-kind-pill ${k}`}>{KIND_SHORT[k]}</span>)}
              </div>
              {item.description && <span className="hint">{item.description}</span>}
            </div>)}
          </div>
          {!matches.length && <p role="status" className="hint">{tr("Không có Skill phù hợp.")}</p>}
        </div>}
        {p.needsSave && <div className="hint" role="status">{tr("Lưu tệp trước khi gửi. Nội dung và ảnh đính kèm được giữ lại.")}</div>}
        {!p.connected && <div className="hint" role="status">{tr("Đang kết nối tới máy chủ. Bản nháp vẫn được giữ.")}</div>}
        {pending && <div className="draft-choice" role="status">
          <span>{tr("Bạn đang có yêu cầu chưa gửi.")}</span>
          <button type="button" className="btn" onClick={() => useDraft(pending)}>{tr("Thay bằng lệnh nhanh")}</button>
          <button type="button" className="btn" onClick={() => { setPending(null); inputRef.current?.focus(); }}>{tr("Giữ bản nháp")}</button>
        </div>}
        {quick && <div className="draft-choice">
          <span role="status">{staleQuick ? tr("Tệp hoặc vùng chọn đã đổi. Hãy chọn lại lệnh nhanh.") : describeSelection(quick.selection, locale)}</span>
          <button type="button" className="btn" onClick={() => { setQuick(null); inputRef.current?.focus(); }}>{tr("Bỏ lệnh nhanh")}</button>
        </div>}
        <textarea
          ref={inputRef}
          value={text}
          placeholder={p.connected
            ? tr(quick || skill || !skills.length ? "Nhập hoặc nói yêu cầu…" : "Nhập hoặc nói yêu cầu… · / để chọn Skill")
            : tr("Đang kết nối tới máy chủ…")}
          aria-autocomplete="list"
          aria-controls={showSkills ? skillMenuId : undefined}
          aria-activedescendant={activeIndex >= 0 ? `${skillMenuId}-${activeIndex}` : undefined}
          onFocus={() => setSkillMenuDismissed(false)}
          onBlur={() => setSkillMenuDismissed(true)}
          onChange={(e) => {
            setText(e.target.value);
            setSkillMenuDismissed(false);
            setSkillIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (showSkills && e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setSkillMenuDismissed(true);
              setSkillPickerOpen(false);
            } else if (showSkills && matches.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
              e.preventDefault();
              const baseIdx = activeIndex < 0 ? 0 : activeIndex;
              setSkillIndex((baseIdx + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (slashOpen && activeIndex >= 0 && matches[activeIndex]) chooseSkill(matches[activeIndex].name);
              else submit();
            }
          }}
          onPaste={(e) => { addImages(e.clipboardData.files); }}
          rows={2}
          aria-label={tr("Yêu cầu")}
        />
        {interim && <div className="interim" aria-live="polite"><Mic size={14} aria-hidden /> {interim}</div>}
        {composerError && <div className="hint composer-error" role="alert">{composerError}</div>}
        <div className="composer-actions">
          <button type="button" className="btn icon ghost" title={tr("Đính kèm ảnh (hoặc dán ảnh vào ô soạn)")}
            aria-label={tr("Đính kèm ảnh")} onClick={() => attachmentRef.current?.click()}>
            <ImagePlus size={18} aria-hidden />
          </button>
          <input ref={attachmentRef} type="file" accept={IMAGE_TYPES.join(",")} multiple hidden
            onChange={(e) => { addImages(e.target.files); e.target.value = ""; }} />
          <VoiceButton
            sessionId={p.sessionId}
            onFinal={(t) => { setText((x) => (x ? x.trimEnd() + " " : "") + t); inputRef.current?.focus(); }}
            onInterim={setInterim}
            onStart={() => setComposerError("")}
            onError={setComposerError}
          />
          {skills.length > 0 && (
            <button type="button" className="btn icon ghost" title={tr("Chọn Skill")}
              aria-label={tr("Chọn Skill")} aria-expanded={showSkills}
              onClick={() => { setSkillPickerOpen((o) => !o); setSkillIndex(0); }}>
              <BookOpen size={17} aria-hidden />
            </button>
          )}
          <span className="hint">{tr("Enter gửi · Shift+Enter xuống dòng")}</span>
          <span className="spacer" />
          {p.busy ? (
            <button className="btn danger" onClick={p.onCancel}><Square size={14} aria-hidden /> {tr("Dừng")}</button>
          ) : p.needsSave && p.onSaveDraft ? (
            <button type="button" className="btn solid" onClick={p.onSaveDraft}><Save size={16} aria-hidden /> {tr("Lưu tệp")}</button>
          ) : (
            <button className="btn solid" onClick={submit} disabled={!canSend}><SendHorizontal size={16} aria-hidden /> {tr("Gửi")}</button>
          )}
        </div>
      </div>
    </section>
  );
}

function collectToolImages(items: ToolItem[]): { asset: string; label: string }[] {
  const seen = new Set<string>();
  const out: { asset: string; label: string }[] = [];
  const push = (asset: unknown, label?: unknown) => {
    if (typeof asset !== "string" || !asset || seen.has(asset)) return;
    seen.add(asset);
    out.push({ asset, label: typeof label === "string" && label ? label : asset });
  };
  for (const t of items) {
    if (Array.isArray(t.result?.outputs)) {
      for (const item of t.result.outputs) {
        if (item && typeof item === "object") {
          const rec = item as Record<string, unknown>;
          push(rec.saved_as_image, rec.file);
        }
      }
    }
    push(t.result?.created_image);
  }
  return out;
}

function ToolLog({ items, sessionId }: { items: ToolItem[]; sessionId: string }) {
  const { t: tr } = useLocale();
  const [open, setOpen] = useState<number | null>(null);
  const images = collectToolImages(items);
  return (
    <div className="tool-block">
      <div className="term" role="log" aria-label={tr("Các bước trợ lý đã làm")}>
        <div className="term-head"><i /><i /><i /> <span>{tr("công cụ ·")} {items.length} {tr("bước")}</span></div>
        {items.map((t, i) => {
          const exitCode = t.name === "run_python" && typeof t.result?.exit_code === "number" ? t.result.exit_code : 0;
          const failed = t.status === "error" || (t.status === "ok" && exitCode !== 0);
          const effectiveStatus = failed ? "error" : t.status;
          const stderrLine = typeof t.result?.stderr === "string"
            ? t.result.stderr.trim().split(/\r?\n/).filter(Boolean).at(-1)
            : undefined;
          const errorDetail = t.status === "error" && t.result?.error
            ? String(t.result.error)
            : failed
              ? (stderrLine ? stderrLine.slice(0, 120) : tr("mã thoát {0}", exitCode))
              : null;
          const mark = {
            running: <LoaderCircle size={14} className="run spin" aria-label={tr("đang chạy")} />,
            ok: <Check size={14} className="ok" aria-label={tr("xong")} />,
            error: <X size={14} className="err" aria-label={tr("lỗi")} />,
          }[effectiveStatus];
          return (
            <div key={i}>
              <button className="term-line" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                <ChevronRight size={14} className="prompt" aria-hidden /> {t.name} {mark}{" "}
                <span className="lbl">{tr(TOOL_LABELS[t.name] ?? "")}</span>
                {errorDetail ? <span className="err"> — {errorDetail}</span> : null}
              </button>
              {open === i && <pre>{JSON.stringify({ args: t.args, result: t.result }, null, 2)}</pre>}
            </div>
          );
        })}
      </div>
      {images.length > 0 && (
        <div className="tool-gallery" aria-label={tr("Ảnh kết quả")}>
          {images.map((img) => {
            const url = api.assetUrl(sessionId, img.asset);
            return (
              <figure key={img.asset} className="tool-image-card">
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <img src={url} alt={img.label} loading="lazy" />
                </a>
                <figcaption>
                  <span>{img.label}</span>
                  <a className="btn small ghost" href={url} download={img.label}>
                    <Download size={14} aria-hidden /> {tr("Tải ảnh")}
                  </a>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ChatRow({ item, busy, undoBusy, onUndoTurn, onOpenFile, onOpenSource }: {
  item: ChatItem; busy: boolean; undoBusy?: boolean; onUndoTurn?: () => void;
  onOpenFile: (id: string) => void; onOpenSource?: (source: Source) => void;
}) {
  const { t: tr } = useLocale();
  switch (item.kind) {
    case "text": {
      if (item.role === "user") return <div className="msg user">{item.text}</div>;
      // Dòng kế hoạch ① … → ② … hiển thị tách riêng
      const [first, ...rest] = item.text.split("\n");
      const isPlan = /^\s*①/.test(first);
      return (
        <div className={`msg model md ${item.streaming ? "cursor" : ""}`}>
          {isPlan && <div className="plan"><Markdown text={first} inline sources={item.sources} onOpenSource={onOpenSource} /></div>}
          <Markdown text={isPlan ? rest.join("\n") : item.text} sources={item.sources} onOpenSource={onOpenSource} />
          {item.canUndo && onUndoTurn && !busy && !item.streaming && (
            <div className="msg-actions">
              <button type="button" className="btn small ghost" onClick={onUndoTurn} disabled={undoBusy}
                title={tr("Hoàn tác mọi thay đổi tệp của lượt này")}>
                <Undo2 size={14} aria-hidden /> {undoBusy ? tr("Đang hoàn tác…") : tr("Hoàn tác lượt này")}
              </button>
            </div>
          )}
        </div>
      );
    }
    case "change":
      return (
        <button className="change" onClick={() => onOpenFile(item.fileId)} title={tr("Mở tệp để xem thay đổi")}>
          <FilePen size={16} aria-hidden /><span><b>{item.fileName}</b> · v{item.version} — {item.summary}</span>
        </button>
      );
    case "notice":
      return <div className="notice">{item.text}</div>;
    default:
      return null;
  }
}
