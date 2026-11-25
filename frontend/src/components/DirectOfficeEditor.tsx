import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { api, type CanvasState, type ManualEdit, type WordParagraphFormat } from "../api";
import { useLocale } from "../locale";
import { splice } from "./ManualEditor";
import { WordFormatBar } from "./WordFormatBar";
import { fontShortcut, fontStyles, OfficeFontControls } from "./OfficeFontControls";

type Caret = { id: number; offset?: number };

function paragraphStyle(format: WordParagraphFormat): CSSProperties {
  return {
    textAlign: format.align as CSSProperties["textAlign"],
    ...fontStyles(format),
  };
}

export function DirectOfficeEditor({ path, revision, workspaceId, reload, slideId, imageUrl, toolbarHost, onSaved, onSaving }: {
  path: string; revision?: string; workspaceId?: string; reload: number; slideId?: number; imageUrl?: string;
  toolbarHost?: HTMLDivElement | null;
  onSaved: () => void; onSaving?: (busy: boolean, error?: string) => void;
}) {
  const { t } = useLocale();
  const [canvas, setCanvas] = useState<CanvasState | null>(null);
  const [draft, setDraft] = useState<{ id: number; text: string } | null>(null);
  const [fieldId, setFieldId] = useState<number | null>(null);
  const focusNext = useRef<Caret | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState("");
  const slide = slideId !== undefined;
  const draftReload = workspaceId ? 0 : reload;
  useEffect(() => {
    let active = true;
    api.canvas(path, workspaceId && revision ? { id: workspaceId, revision } : undefined, slideId)
      .then((next) => { if (active) { setCanvas(next); setError(""); } })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [path, workspaceId, revision, draftReload, slideId]);

  const focusField = ({ id, offset }: Caret) => {
    const input = page.current?.querySelector<HTMLTextAreaElement>(`[data-office-field="${id}"]`);
    input?.focus();
    if (offset !== undefined) input?.setSelectionRange(offset, offset);
  };
  useEffect(() => {
    if (!focusNext.current) return;
    focusField(focusNext.current);
    focusNext.current = null;
  }, [canvas]);

  const save = async (id: number, original: string, changed: string, toggle?: "bold" | "italic") => {
    if (original === changed && !toggle) {
      setDraft((current) => current?.id === id ? null : current);
      return;
    }
    const edit: ManualEdit = slide
      ? id < 0 ? { op: "pptx.add_text", slide_id: slideId, text: changed }
        : { op: "pptx.update_placeholder", slide_id: slideId, shape_id: id, text: changed }
      : id < 0 ? { op: "docx.add_paragraph", text: changed }
        : { op: "docx.replace_text", paragraph: id, ...splice(original, changed) };
    await apply({ ...edit, toggle_font: toggle }, toggle ? "created" : undefined);
  };

  const apply = async (edit: ManualEdit, focus?: Caret | "created") => {
    if (!canvas || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    onSaving?.(true);
    let failure: string | undefined;
    try {
      const result = await api.editCanvas(path, canvas.revision, edit, workspaceId);
      const next = await api.canvas(path, workspaceId ? { id: workspaceId, revision: result.revision } : undefined, slideId);
      setCanvas(next);
      setDraft(null);
      if (edit.op === "pptx.add_text" || edit.op === "docx.add_paragraph" ||
          (edit.op === "docx.format_paragraph" && edit.paragraph === undefined)) {
        const created = next.items.at(-1)?.id ?? null;
        setFieldId(created);
        if (focus === "created" && created !== null) focusNext.current = { id: created };
      }
      if (focus && focus !== "created") focusNext.current = focus;
      onSaved();
    } catch (e) {
      failure = (e as Error).message;
      setError(failure);
    } finally {
      saving.current = false;
      setBusy(false);
      onSaving?.(false, failure);
    }
  };

  if (!canvas) return <p className="hint" role={error ? "alert" : "status"}>{error || t("Đang tải…")}</p>;
  const items = canvas.items;
  const lastParagraph = items.at(-1);
  const selected = fieldId === -1 ? undefined
    : items.find((item) => item.id === fieldId && item.editable) ?? items.find((item) => item.editable);
  const joinPrevious = (id: number, original: string, value: string) => {
    const previous = id < 0 ? lastParagraph : items.find((item) => item.id === id - 1);
    if (!previous?.editable) return;
    const caret = { id: previous.id, offset: previous.text.length };
    if (id < 0 && !value) {
      focusField(caret);
    } else if (id < 0) {
      void apply({ op: "docx.replace_text", paragraph: previous.id, ...splice(previous.text, previous.text + value) }, caret);
    } else {
      void apply({ op: "docx.join_previous", paragraph: id, ...splice(original, value) }, caret);
    }
  };
  const field = (id: number, original: string, label: string, placeholder?: string) =>
    <textarea className="canvas-field" data-office-field={id} aria-label={label} placeholder={placeholder} rows={1}
      maxLength={32767} readOnly={busy || !!(error && draft && draft.id !== id)} value={draft?.id === id ? draft.text : original}
      onFocus={() => setFieldId(id)}
      onChange={(event) => setDraft({ id, text: event.target.value })}
      onBlur={(event) => void save(id, original, event.currentTarget.value)}
      onKeyDown={(event) => {
        const input = event.currentTarget;
        if (!slide && event.key === "Backspace" && !input.readOnly && !event.nativeEvent.isComposing &&
            !event.ctrlKey && !event.metaKey && !event.altKey && input.selectionStart === 0 && input.selectionEnd === 0) {
          event.preventDefault();
          joinPrevious(id, original, input.value);
          return;
        }
        const toggle = fontShortcut(event);
        if (toggle) {
          event.preventDefault();
          if (!event.repeat) void save(id, original, event.currentTarget.value, toggle);
        } else if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }} />;

  return <>
    {error && <p role="alert" className="canvas-error">{error}</p>}
    {busy && <p className="sr-only" role="status">{t("Đang lưu…")}</p>}
    {slide ? <>
      {toolbarHost && createPortal(<div className="word-format-bar">
        <OfficeFontControls format={selected} disabled={busy || !!(draft && error)}
          onEdit={(edit) => void apply(selected
            ? { op: "pptx.format_text", slide_id: slideId, shape_id: selected.id, ...edit }
            : { op: "pptx.add_text", slide_id: slideId, ...edit })} />
      </div>, toolbarHost)}
      <div ref={page} className={`direct-slide${imageUrl ? " has-image" : ""}`} style={{ aspectRatio: canvas.aspect ?? 16 / 9 }}>
      {imageUrl && <img src={imageUrl} alt="" />}
      {items.map((item) => item.box && <div key={item.id} className="direct-shape"
        style={{ ...fontStyles(item), left: `${item.box[0] * 100}%`, top: `${item.box[1] * 100}%`,
          width: `${item.box[2] * 100}%`, height: `${item.box[3] * 100}%` }}>
        {item.editable ? field(item.id, item.text, item.style, item.style) : !imageUrl && <span>{item.text}</span>}
      </div>)}
      {!items.some((item) => item.editable) && <div className="direct-shape new-slide-text">
        {field(-1, "", t("Nhập chữ trên slide"), t("Nhập chữ trên slide"))}
      </div>}
    </div></> : <>
      {toolbarHost && canvas.margins && createPortal(<WordFormatBar paragraph={selected} margins={canvas.margins}
        disabled={busy || !!(draft && error)} paragraphDisabled={!selected?.editable && !canvas.add} marginsDisabled={!canvas.add}
        onEdit={(edit) => void apply(edit)} />, toolbarHost)}
      <div ref={page} className="direct-word-page">
        <div className="direct-word" onClick={(event) => {
          if (event.target !== event.currentTarget || busy) return;
          const id = lastParagraph?.editable ? lastParagraph.id : -1;
          const input = event.currentTarget.querySelector<HTMLTextAreaElement>(`[data-office-field="${id}"]:not(:read-only)`);
          if (!input) return;
          input.focus({ preventScroll: true });
          input.setSelectionRange(input.value.length, input.value.length);
        }} style={canvas.margins && {
          padding: (["top", "right", "bottom", "left"] as const)
            .map((side) => `${canvas.margins![side] * 100 / (canvas.page_width ?? 8.5)}cqw`).join(" "),
        }}>
          {items.map((item) =>
            <div key={item.id} style={paragraphStyle(item)} className={item.style.startsWith("Heading") ? "direct-heading" : undefined}>
              {item.editable ? field(item.id, item.text, t("Đoạn {0}", item.id + 1)) : <p>{item.text}</p>}
            </div>)}
          {canvas.add && !(lastParagraph?.editable && !lastParagraph.text) && field(-1, "", t("Thêm đoạn"))}
        </div>
      </div>
    </>}
  </>;
}
