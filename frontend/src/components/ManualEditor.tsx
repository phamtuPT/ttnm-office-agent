import { useEffect, useRef, useState } from "react";
import { api, type ManualEdit, type ManualTarget } from "../api";
import { useLocale } from "../locale";

export type EditTarget = { paragraph: number } | { slide_id: number } | { add: true };

export function splice(before: string, after: string) {
  const original = Array.from(before), updated = Array.from(after);
  let start = 0, oldEnd = original.length, newEnd = updated.length;
  while (start < oldEnd && start < newEnd && original[start] === updated[start]) start++;
  while (oldEnd > start && newEnd > start && original[oldEnd - 1] === updated[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  return { start, end: oldEnd, text: updated.slice(start, newEnd).join("") };
}

export function ManualEditor({ id, path, revision, target, onClose, onSaved }: {
  id: string; path: string; revision: string; target: EditTarget; onClose: () => void; onSaved: () => void;
}) {
  const { t: tr } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [data, setData] = useState<ManualTarget | null>("add" in target ? {} : null);
  const [text, setText] = useState("");
  const [field, setField] = useState("notes");
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shape = data?.shapes?.find((item) => String(item.id) === field);
  const base = "slide_id" in target ? shape?.text ?? data?.notes ?? "" : data?.text ?? "";
  const dirty = text !== base;
  const editable = "add" in target || ("paragraph" in target ? data?.editable : shape || data?.notes_editable);

  useEffect(() => {
    dialog.current?.showModal();
    if ("add" in target) return;
    let current = true;
    api.manualTarget(id, path, revision, target).then((result) => {
      if (!current) return;
      setData(result);
      setText(result.text ?? result.notes ?? "");
    }).catch((e: Error) => { if (current) setError(e.message); });
    return () => { current = false; };
  }, [id, path, revision, target]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const close = () => {
    if (!busy && (!dirty || window.confirm(tr("Bỏ bản nháp chưa lưu?")))) onClose();
  };
  const submit = async (edit: ManualEdit) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api.manualEdit(id, path, revision, edit);
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!editable || !dirty) return;
    if ("add" in target) void submit({ op: "docx.add_paragraph", text });
    else if ("paragraph" in target) void submit({ op: "docx.replace_text", ...target, ...splice(base, text) });
    else void submit(shape ? { op: "pptx.update_placeholder", ...target, shape_id: shape.id, text } :
      { op: "pptx.update_notes", ...target, text });
  };
  const title = "add" in target ? "Thêm đoạn" : "paragraph" in target ? "Sửa đoạn" : "Sửa nội dung slide";

  return <dialog ref={dialog} className="modal manual-editor" aria-label={tr(title)}
    onCancel={(event) => { event.preventDefault(); close(); }}
    onKeyDown={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        save();
      }
    }}>
    <h3>{tr(title)}</h3>
    {!data && !error && <p role="status">{tr("Đang tải…")}</p>}
    {data && <>
      {"slide_id" in target && <label>{tr("Nội dung")}
        <select className="select" value={field} disabled={busy} onChange={(event) => {
          if (dirty && !window.confirm(tr("Bỏ bản nháp chưa lưu?"))) return;
          const value = event.target.value;
          setField(value);
          setText(data.shapes?.find((item) => String(item.id) === value)?.text ?? data.notes ?? "");
        }}>
          <option value="notes">{tr("Ghi chú thuyết trình")}</option>
          {data.shapes?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {!editable && <p role="status">{tr("Mục này chỉ hỗ trợ xem.")}</p>}
      <textarea ref={area} aria-label={tr("Nội dung chỉnh sửa")} rows={7} maxLength={32767}
        value={text} readOnly={!editable || busy} onChange={(event) => setText(event.target.value)}
        onSelect={(event) => {
          const input = event.currentTarget;
          setRange({ start: Array.from(input.value.slice(0, input.selectionStart)).length,
            end: Array.from(input.value.slice(0, input.selectionEnd)).length });
        }} />
      {"paragraph" in target && editable && <div className="manual-toolbar" role="group" aria-label={tr("Định dạng")}>
        {(["bold", "italic", "underline"] as const).map((name, index) =>
          <select className="select" key={name} value="" disabled={busy || dirty || range.start === range.end}
            aria-label={tr(["In đậm", "In nghiêng", "Gạch chân"][index])}
            onChange={(event) => void submit({ op: "docx.format_text", paragraph: target.paragraph, ...range, [name]: event.target.value === "on" })}>
            <option value="" disabled>{tr(["In đậm", "In nghiêng", "Gạch chân"][index])}</option>
            <option value="on">{tr("Áp dụng")}</option><option value="off">{tr("Bỏ định dạng")}</option>
          </select>)}
        <select className="select" aria-label={tr("Căn lề")} value="" disabled={busy || dirty}
          onChange={(event) => void submit({ op: "docx.format_paragraph", paragraph: target.paragraph, align: event.target.value })}>
          <option value="" disabled>{tr("Căn lề")}</option>
          {["left", "center", "right", "justify"].map((value, index) =>
            <option key={value} value={value}>{tr(["Trái", "Giữa", "Phải", "Đều hai bên"][index])}</option>)}
        </select>
        <select className="select" aria-label={tr("Kiểu đoạn")} value="" disabled={busy || dirty}
          onChange={(event) => void submit({ op: "docx.format_paragraph", paragraph: target.paragraph, style: event.target.value })}>
          <option value="" disabled>{tr("Kiểu đoạn")}</option>
          {data.styles?.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </div>}
    </>}
    {error && <p role="alert">{error}</p>}
    <div className="modal-actions">
      <button className="btn" disabled={busy} onClick={close}>{tr("Đóng")}</button>
      <button className="btn primary" disabled={busy || !editable || !dirty} onClick={save}>{tr(busy ? "Đang lưu…" : "Lưu")}</button>
    </div>
  </dialog>;
}
