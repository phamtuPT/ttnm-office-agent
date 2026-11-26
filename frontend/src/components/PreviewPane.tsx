import { useLocale } from "../locale";
import { Download, History, ListTree, Printer, Redo2, Save, Undo2 } from "lucide-react";
import { SquareFunction } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import * as XLSX from "xlsx";
import { renderAsync } from "docx-preview";
import { api, type ManualCellStyle, type ManualEdit } from "../api";
import type { FileDiff, OfficeFile, PreviewLocation, QuickActionId, Selection } from "../types";
import { type ChartInfo, ChartView } from "./ChartView";
import { FileKindIcon } from "./icons";
import { MathText, replaceDocxMath } from "./MathText";
import { createEvaluator, formatValue } from "../formulas";
import { SlideViewer } from "./SlideViewer";
import { SelectionActions } from "./SelectionActions";
import { WordReview } from "./WordReview";
import { fontShortcut, fontStyles, OfficeFontControls } from "./OfficeFontControls";

interface Props {
  file: OfficeFile;
  reloadKey: number;
  diff: FileDiff | undefined;
  selection: Selection | null;
  onSelect: (s: Selection | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onHistory: () => void;
  location?: PreviewLocation | null;
  onClearLocation?: () => void;
  onQuickAction?: (action: QuickActionId, text: string) => void;
  onReviewLocate?: (paragraph: number, revision: string) => void;
  onError?: (message: string) => void;
  /** Người dùng vừa sửa ô trực tiếp trên lưới (đã lưu thành phiên bản mới). */
  onEdited?: (diff: FileDiff) => void;
  onSaving?: (saving: boolean, error?: string) => void;
  onSave?: () => void;
}

export function PreviewPane(p: Props) {
  const { t: tr } = useLocale();
  const { file } = p;
  const [printView, setPrintView] = useState(true);
  const [showReview, setShowReview] = useState(false);
  useEffect(() => {
    if (p.location?.kind === "docx") setPrintView(false);
  }, [p.location]);
  const sel = p.selection?.file === file.name ? p.selection : null;

  return (
    <section className="preview">
      <header className="preview-head">
        <FileKindIcon kind={file.kind} size={24} />
        <b className="name">{file.name}</b>
        <span className="pill mono">v{file.current_version}</span>
        <span className="spacer" />
        <button className={p.onSave ? "btn icon" : "btn"} aria-label={tr("Hoàn tác")} onClick={p.onUndo} disabled={file.current_version <= file.oldest_version} title={tr("Hoàn tác yêu cầu gần nhất trên tệp này")}><Undo2 size={16} aria-hidden /> {!p.onSave && tr("Hoàn tác")}</button>
        <button className={p.onSave ? "btn icon" : "btn"} aria-label={tr("Làm lại")} onClick={p.onRedo} disabled={file.current_version >= file.latest_version} title={tr("Làm lại")}><Redo2 size={16} aria-hidden /> {!p.onSave && tr("Làm lại")}</button>
        <button className={p.onSave ? "btn icon" : "btn"} aria-label={tr("Lịch sử")} onClick={p.onHistory} title={tr("Xem thay đổi theo từng yêu cầu, khôi phục phiên bản cũ")}><History size={16} aria-hidden /> {!p.onSave && tr("Lịch sử")}</button>
        {file.kind === "docx" && (
          <>
            <button className="btn" onClick={() => { p.onClearLocation?.(); setPrintView((v) => !v); }} aria-pressed={printView}>{printView ? <><ListTree size={16} aria-hidden /> {tr("Dàn ý")}</> : <><Printer size={16} aria-hidden /> {tr("Bản in")}</>}</button>
            <button className="btn" onClick={() => setShowReview((open) => !open)} aria-expanded={showReview}>{tr("Duyệt đề xuất")}</button>
          </>
        )}
        {p.onSave ? <button className="btn icon" onClick={p.onSave} title={tr("Lưu")} aria-label={tr("Lưu")}><Save size={16} aria-hidden /></button>
          : <a className="btn primary" href={api.fileContentUrl(file.id)} download={file.name}><Download size={16} aria-hidden /> {tr("Tải về")}</a>}
      </header>
      <p className="hint">
        {file.kind === "xlsx" && tr("Bấm một ô để đặt vị trí bắt đầu, kéo (hoặc Shift + mũi tên) để giới hạn vùng trợ lý được sửa. Gõ hoặc nhấp đúp để sửa ô.")}
        {file.kind === "docx" && !printView && tr("Bấm vào đoạn để chọn (Ctrl+bấm để chọn nhiều).")}
        {file.kind === "pptx" && tr("Duyệt slide và đánh dấu những slide cần gửi cho trợ lý.")}
      </p>
      <div className="preview-body">
        {file.kind === "docx" && showReview && <WordReview key={`review:${file.id}`} fileId={file.id} reloadKey={p.reloadKey}
          onEdited={p.onEdited} onLocate={(index, revision) => p.onReviewLocate?.(index, revision)} onError={p.onError}
          onClose={() => setShowReview(false)} />}
        {file.kind === "xlsx" && <XlsxView {...p} selection={sel} />}
        {file.kind === "docx" && (printView ? <DocxPrint {...p} /> : <OutlineView {...p} selection={sel} />)}
        {file.kind === "pptx" && <SlidesView {...p} selection={sel} />}
      </div>
    </section>
  );
}

// ---------- Excel ----------

const MAX_ROWS = 300;
const MAX_COLS = 40;

type CellValues = { ref: string; value: string | null }[];
type GridProps = Pick<Props, "onSaving" | "reloadKey" | "diff" | "selection" | "onSelect" | "onEdited" | "onClearLocation" | "onQuickAction"> & {
  file: Pick<OfficeFile, "id" | "name">;
  toolbarHost?: HTMLDivElement | null;
  location?: { kind: "xlsx"; sheet: string; range: string; buffer?: ArrayBuffer } | { kind: "docx" } | null;
  workspace?: {
    contentUrl: string;
    sheets?: { name: string; charts?: ChartInfo[] }[];
    save: (sheet: string, cells: CellValues) => Promise<unknown>;
    format?: (edit: ManualEdit) => Promise<unknown>;
    clipboard?: boolean;
    readOnly?: boolean;
    styles?: Record<string, Record<string, ManualCellStyle>>;
  };
};

export function XlsxView({ file, reloadKey, diff, selection, onSelect, onEdited, location, onClearLocation, onQuickAction, workspace, onSaving, toolbarHost }: GridProps) {
  const { t: tr } = useLocale();
  const [wb, setWb] = useState<XLSX.WorkBook | null>(null);
  const [loadedUrl, setLoadedUrl] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [sheet, setSheet] = useState<string>("");
  const [drag, setDrag] = useState<{ a: XLSX.CellAddress; b: XLSX.CellAddress } | null>(null);
  const [charts, setCharts] = useState<Record<string, ChartInfo[]>>({});
  const [active, setActive] = useState<XLSX.CellAddress | null>(null);
  const [anchor, setAnchor] = useState<XLSX.CellAddress | null>(null); // đầu vùng chọn khi giữ Shift
  const [edit, setEdit] = useState<string | null>(null); // nội dung đang gõ vào ô đang chọn
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failedCells, setFailedCells] = useState<CellValues | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  const editDone = useRef(false); // Enter/Esc đã xử lý → bỏ qua blur theo sau
  const formatting = useRef(false);
  const restoreFormatFocus = useRef(false);
  const evaluator = useMemo(() => (wb ? createEvaluator(wb) : null), [wb]);
  const excelLocation = location?.kind === "xlsx" ? location : null;
  const sourceRange = excelLocation?.sheet === sheet && excelLocation ? XLSX.utils.decode_range(excelLocation.range) : null;
  const sourceCell = sourceRange ? XLSX.utils.encode_cell(sourceRange.s) : null;

  const contentUrl = workspace?.contentUrl ?? api.fileContentUrl(file.id);
  const workspaceSheets = workspace?.sheets;
  const isWorkspace = !!workspace;
  useEffect(() => {
    if (isWorkspace) return;
    api.outline(file.id)
      .then((o) => setCharts(Object.fromEntries(o.sheets.map((s: any) => [s.name, s.charts ?? []]))))
      .catch(() => setCharts({}));
  }, [file.id, reloadKey, isWorkspace]);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    const buffer = excelLocation?.buffer ? Promise.resolve(excelLocation.buffer) :
      fetch(contentUrl).then((r) => {
        if (r.ok === false) throw new Error(String(r.status));
        return r.arrayBuffer();
      });
    buffer.then((buf) => {
        if (cancelled) return;
        const book = XLSX.read(buf, { cellFormula: true, sheetStubs: true, cellNF: true });
        setWb(book);
        setLoadedUrl(contentUrl);
        setSheet((s) => excelLocation?.sheet ?? (book.SheetNames.includes(s) ? s : book.SheetNames[0]));
      }).catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, [contentUrl, reloadKey, excelLocation]);

  useEffect(() => {
    if (!sourceCell || !wb) return;
    const cell = document.getElementById(`xl-${sourceCell}`);
    cell?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    cell?.focus({ preventScroll: true });
  }, [excelLocation, sourceCell, wb]);

  useEffect(() => {
    if (!restoreFormatFocus.current || loadedUrl !== contentUrl || !gridRef.current) return;
    restoreFormatFocus.current = false;
    if (document.activeElement === document.body) {
      (gridRef.current.querySelector<HTMLInputElement>(".cell-edit") ?? gridRef.current).focus();
    }
  }, [wb, loadedUrl, contentUrl]);

  if (loadError) return <p className="hint" role="alert">{tr("Không mở được bảng tính. Hãy tải lại.")}</p>;
  if (!wb || !evaluator || loadedUrl !== contentUrl) return <p className="hint">{tr("Đang tải…")}</p>;
  const sheetCharts = isWorkspace ? workspaceSheets?.find((item) => item.name === sheet)?.charts : charts[sheet];
  const ws = wb.Sheets[sheet];
  const range = XLSX.utils.decode_range(ws?.["!ref"] ?? "A1");
  // Luôn hiện tối thiểu một lưới 30×8 để bảng tính trống vẫn trông như bảng tính
  const rowStart = sourceRange && sourceRange.e.r >= MAX_ROWS ? Math.max(0, sourceRange.s.r - 3) : 0;
  const colStart = sourceRange && sourceRange.e.c >= MAX_COLS ? Math.max(0, sourceRange.s.c - 2) : 0;
  const rows = Math.min(Math.max(range.e.r, sourceRange?.e.r ?? 0, rowStart + 29), rowStart + MAX_ROWS - 1, 1048575);
  const cols = Math.min(Math.max(range.e.c, sourceRange?.e.c ?? 0, colStart + 7), colStart + MAX_COLS - 1, 16383);
  const changed = new Set((diff?.cells ?? []).filter((c) => c.sheet === sheet).map((c) => c.ref));

  const selRange = drag
    ? { s: { r: Math.min(drag.a.r, drag.b.r), c: Math.min(drag.a.c, drag.b.c) }, e: { r: Math.max(drag.a.r, drag.b.r), c: Math.max(drag.a.c, drag.b.c) } }
    : selection?.sheet === sheet && selection.range ? XLSX.utils.decode_range(selection.range) : null;
  const inSel = (r: number, c: number) => !!selRange && r >= selRange.s.r && r <= selRange.e.r && c >= selRange.s.c && c <= selRange.e.c;
  const settledRange = !drag && selRange && (selRange.s.r !== selRange.e.r || selRange.s.c !== selRange.e.c) ? selRange : null;

  const finish = () => {
    if (!drag || !selRange) return;
    onSelect({ file: file.name, sheet, range: XLSX.utils.encode_range(selRange) });
    setAnchor(drag.a);
    setDrag(null);
  };

  /** Nội dung hiển thị của ô: ô công thức hiện KẾT QUẢ (như Excel); công thức nằm ở thanh công thức. */
  const show = (r: number, c: number): { text: string; cls: string } => {
    const cell = ws?.[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
    if (!cell) return { text: "", cls: "" };
    if (cell.f) {
      const res = evaluator.cell(sheet, r, c, cell.f);
      if (res.unsupported) return { text: `=${cell.f}`, cls: "formula" }; // hàm chưa tính được → hiện công thức
      if (res.error) return { text: res.error, cls: "error" };
      return { text: formatValue(res.value, cell.z), cls: typeof res.value === "number" ? "num" : "" };
    }
    if (cell.t === "z") return { text: "", cls: "" };
    return { text: cell.w ?? (cell.v !== undefined ? String(cell.v) : ""), cls: cell.t === "n" ? "num" : "" };
  };

  /** Nội dung gốc của ô (công thức "=..." hoặc giá trị) — hiện ở thanh công thức và khi bắt đầu sửa. */
  const source = (addr: XLSX.CellAddress | null) => {
    const cell = addr ? (ws?.[XLSX.utils.encode_cell(addr)] as XLSX.CellObject | undefined) : undefined;
    if (cell?.f) return `=${cell.f.replace(/_xlfn\./gi, "")}`;
    return cell && cell.t !== "z" ? String(cell.v ?? "") : "";
  };
  const activeAddr = active ? XLSX.utils.encode_cell(active) : "";
  const selectedRange = selRange ?? (active ? { s: active, e: active } : null);
  const styleMap = workspace?.styles?.[sheet];
  const activeContent = source(active);
  const cellId = (addr: string) => `xl-${addr}`;

  const move = (r: number, c: number, extend = false) => {
    const next = { r: Math.max(rowStart, Math.min(r, rows)), c: Math.max(colStart, Math.min(c, cols)) };
    const start = extend ? (anchor ?? active ?? next) : next;
    setActive(next);
    if (!extend) setAnchor(next);
    const rng = { s: { r: Math.min(start.r, next.r), c: Math.min(start.c, next.c) }, e: { r: Math.max(start.r, next.r), c: Math.max(start.c, next.c) } };
    onSelect({ file: file.name, sheet, range: XLSX.utils.encode_range(rng) });
    requestAnimationFrame(() => document.getElementById(cellId(XLSX.utils.encode_cell(next)))?.scrollIntoView({ block: "nearest", inline: "nearest" }));
  };

  const write = async (operation: () => Promise<FileDiff>, cells?: CellValues, restoreGrid = true) => {
    if (saving) return;
    onSaving?.(true);
    let failure: string | undefined;
    setSaving(true);
    setEditError(null);
    setFailedCells(null);
    setSaved(false);
    try {
      const diff = await operation();
      onEdited?.(diff);
      setSaved(true);
    } catch (e) {
      failure = (e as Error).message;
      setEditError(failure);
      if (workspace?.clipboard && cells) setFailedCells(cells);
    } finally {
      onSaving?.(false, failure);
      setSaving(false);
      if (restoreGrid) gridRef.current?.focus();
    }
  };

  const save = (cells: CellValues) => write(async () => {
    if (!workspace) return (await api.editCells(file.id, sheet, cells)).diff;
    await workspace.save(sheet, cells);
    return {};
  }, cells);

  const formatCells = async (properties: Omit<ManualEdit, "op">, keyboard = false) => {
    const submit = workspace?.format;
    if (!submit || !selectedRange || saving || formatting.current) return;
    const editingCell = keyboard && edit !== null;
    formatting.current = true;
    try {
      await write(async () => {
        await submit({ op: "xlsx.format_range", sheet,
          range: editingCell ? activeAddr : XLSX.utils.encode_range(selectedRange),
          cell_value: editingCell ? edit : undefined, ...properties });
        if (editingCell) {
          editDone.current = true;
          setEdit(null);
        }
        restoreFormatFocus.current = keyboard;
        return {};
      }, undefined, editingCell);
    } finally {
      formatting.current = false;
    }
  };

  const useFontShortcut = (event: React.KeyboardEvent) => {
    const toggle = fontShortcut(event);
    if (!toggle || !workspace?.format) return false;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) void formatCells({ toggle_font: toggle }, true);
    return true;
  };

  const startEdit = (value: string) => {
    if (workspace?.readOnly) return;
    editDone.current = false;
    setEdit(value);
  };

  /** Kết thúc sửa: lưu nếu khác nội dung cũ rồi đi tiếp (Enter xuống, Tab sang phải) như Excel. */
  const commit = (value: string, step?: [number, number]) => {
    if (!active) return;
    editDone.current = true;
    setEdit(null);
    if (value !== activeContent) save([{ ref: activeAddr, value }]);
    else gridRef.current?.focus();
    if (step) move(active.r + step[0], active.c + step[1]);
  };

  const clearSelection = () => {
    if (workspace?.readOnly) return;
    const rng = selRange ?? (active ? { s: active, e: active } : null);
    if (!rng) return;
    if (workspace?.clipboard && (rng.e.r - rng.s.r + 1) * (rng.e.c - rng.s.c + 1) > 500) {
      setEditError(tr("Mỗi thao tác chỉ hỗ trợ tối đa 500 ô."));
      return;
    }
    const cells: { ref: string; value: null }[] = [];
    for (let r = rng.s.r; r <= rng.e.r; r++) {
      for (let c = rng.s.c; c <= rng.e.c; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        const cell = ws?.[ref] as XLSX.CellObject | undefined;
        // Ô công thức openpyxl ghi chưa có giá trị đệm → SheetJS đọc là kiểu "z" nhưng vẫn có f
        if (cell && (cell.t !== "z" || cell.f)) cells.push({ ref, value: null });
      }
    }
    if (cells.length) save(cells.slice(0, 500));
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    if (useFontShortcut(e)) return;
    if (edit !== null || e.nativeEvent.isComposing) return;
    if (!active) {
      if (e.key.startsWith("Arrow")) { e.preventDefault(); move(0, 0); }
      return;
    }
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (e.key in arrows) {
      e.preventDefault();
      const [dr, dc] = arrows[e.key];
      // Shift: mở rộng vùng chọn từ ô neo, ô "đầu" là ô đang di chuyển
      move(active.r + dr, active.c + dc, e.shiftKey);
    } else if (e.key === "Enter") {
      e.preventDefault();
      move(active.r + (e.shiftKey ? -1 : 1), active.c);
    } else if (e.key === "F2") {
      e.preventDefault();
      startEdit(activeContent);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      clearSelection();
    } else if (e.key === "Escape") {
      onSelect(null);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      flushSync(() => startEdit(e.key)); // gõ thẳng như Excel: ký tự đầu thay nội dung ô (cả chữ có dấu từ Unikey)
    } else if (e.key === "Process") {
      // Bộ gõ kiểu IME (Telex của Windows): chưa biết ký tự → mở ô nhập ngay, không chặn phím để IME soạn chữ vào đó
      flushSync(() => startEdit(""));
    }
  };

  const onEditKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (useFontShortcut(e) || e.nativeEvent.isComposing || formatting.current) return;
    if (e.key === "Enter") {
      e.preventDefault();
      commit(e.currentTarget.value, [e.shiftKey ? -1 : 1, 0]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      commit(e.currentTarget.value, [0, e.shiftKey ? -1 : 1]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      editDone.current = true;
      setEdit(null);
      gridRef.current?.focus();
    }
  };

  const pasteText = (raw: string) => {
    if (!active || !raw) return;
    const data = raw.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n").map((row) => row.split("\t"));
    const width = data.reduce((max, row) => Math.max(max, row.length), 0);
    if (data.length * width > 500 || active.r + data.length - 1 > rowStart + MAX_ROWS - 1 ||
      active.c + width - 1 > colStart + MAX_COLS - 1 || active.r + data.length > 1048576 || active.c + width > 16384) {
      setEditError(tr("Vùng dán vượt khung bảng hoặc giới hạn 500 ô."));
      return;
    }
    void save(data.flatMap((row, r) => Array.from({ length: width }, (_, c) => ({
      ref: XLSX.utils.encode_cell({ r: active.r + r, c: active.c + c }), value: row[c] ?? "",
    }))));
  };
  const copyText = () => {
    if (!selectedRange) return "";
    const { s, e } = selectedRange;
    return Array.from({ length: e.r - s.r + 1 }, (_, r) =>
      Array.from({ length: e.c - s.c + 1 }, (_, c) => show(s.r + r, s.c + c).text.replace(/[\t\r\n]/g, " ")).join("\t")
    ).join("\n");
  };
  return (
    <div className="sheet-wrap" onMouseUp={finish} onMouseLeave={finish}>
      {toolbarHost && workspace?.format && createPortal(<div className="word-format-bar">
        <OfficeFontControls format={styleMap?.[activeAddr]} disabled={!selectedRange || saving || edit !== null}
          onEdit={(properties) => void formatCells(properties)} />
      </div>, toolbarHost)}
      <div className="tabs">
        {wb.SheetNames.map((n) => (
          <button key={n} className={n === sheet ? "active" : ""} onClick={() => { onClearLocation?.(); setSheet(n); setActive(null); setEdit(null); onSelect(null); }}>{n}</button>
        ))}
      </div>
      <div className="formula-bar" aria-label={tr("Thanh công thức")}>
        <span className="name-box" aria-label={tr("Ô đang chọn")}>{activeAddr}</span>
        <SquareFunction size={16} className="fx" aria-hidden />
        <span className="formula-text" title={edit ?? activeContent}>{edit ?? activeContent}</span>
        {saving && <span className="formula-status">{tr("Đang lưu…")}</span>}
        {workspace?.clipboard && saved && !saving && <span className="formula-status" role="status">{tr("Đã lưu tệp")}</span>}
        {editError && <span className="formula-status error" role="alert">{editError}</span>}
        {failedCells && <button className="btn" onClick={() => void navigator.clipboard.writeText(failedCells.map((cell) =>
          cell.value ?? "").join("\n")).catch((e) => setEditError(e.message))}>{tr("Sao chép nội dung chưa lưu")}</button>}
      </div>
      <div className="grid-scroll">
        <table
          ref={gridRef}
          className="grid"
          role="grid"
          aria-label={tr("Trang tính {0}. Phím mũi tên để di chuyển, gõ để sửa ô, Enter để lưu", sheet)}
          aria-multiselectable="true"
          aria-activedescendant={active ? cellId(activeAddr) : undefined}
          tabIndex={0}
          onKeyDown={onGridKey}
          onCopy={(event) => {
            if (!workspace?.clipboard || !selectedRange || edit !== null) return;
            event.preventDefault();
            event.clipboardData.setData("text/plain", copyText());
          }}
          onPaste={(event) => {
            if (!workspace?.clipboard || !active || edit !== null) return;
            event.preventDefault();
            pasteText(event.clipboardData.getData("text/plain"));
          }}
        >
          <thead>
            <tr>
              <th />
              {Array.from({ length: cols - colStart + 1 }, (_, offset) => colStart + offset).map((c) => <th key={c} scope="col">{XLSX.utils.encode_col(c)}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows - rowStart + 1 }, (_, offset) => rowStart + offset).map((r) => (
              <tr key={r}>
                <th scope="row">{r + 1}</th>
                {Array.from({ length: cols - colStart + 1 }, (_, offset) => colStart + offset).map((c) => {
                  const addr = XLSX.utils.encode_cell({ r, c });
                  const { text, cls } = show(r, c);
                  const isActive = active?.r === r && active?.c === c;
                  const isSource = sourceRange && r >= sourceRange.s.r && r <= sourceRange.e.r && c >= sourceRange.s.c && c <= sourceRange.e.c;
                  const style = styleMap?.[addr];
                  const selected = inSel(r, c);
                  const edges = selected && settledRange ? [
                    r === settledRange.s.r && "top", r === settledRange.e.r && "bottom",
                    c === settledRange.s.c && "left", c === settledRange.e.c && "right",
                  ].filter(Boolean).join(" ") || undefined : undefined;
                  return (
                    <td
                      key={c}
                      id={cellId(addr)}
                      role="gridcell"
                      aria-selected={selected || isActive}
                      data-selection-edge={edges}
                      style={style ? { ...fontStyles(style),
                        backgroundColor: !selected && !isSource ? style.fill : undefined } : undefined}
                      tabIndex={addr === sourceCell ? -1 : undefined}
                      className={`${selected ? "sel" : ""} ${changed.has(addr) ? "changed" : ""} ${cls} ${isActive ? "active" : ""} ${isActive && edit !== null ? "editing" : ""} ${isSource ? "source-target" : ""}`}
                      onMouseDown={(e) => {
                        if (edit !== null && isActive) return; // bấm trong ô đang sửa: để con trỏ chữ hoạt động
                        e.preventDefault();
                        if (edit !== null) commit(edit);
                        setActive({ r, c });
                        setAnchor({ r, c });
                        setDrag({ a: { r, c }, b: { r, c } });
                        gridRef.current?.focus();
                      }}
                      onMouseEnter={() => drag && setDrag({ ...drag, b: { r, c } })}
                      onDoubleClick={() => startEdit(source({ r, c }))}
                    >
                      {isActive && edit !== null ? (
                        <input
                          className="cell-edit"
                          autoFocus
                          aria-label={tr("Sửa ô {0}", addr)}
                          value={edit}
                          readOnly={saving}
                          onChange={(e) => setEdit(e.target.value)}
                          onKeyDown={onEditKey}
                          onBlur={(e) => { if (!editDone.current && !formatting.current) commit(e.currentTarget.value); }}
                        />
                      ) : text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {onQuickAction && selection?.range && selection.sheet === sheet && !drag && edit === null && !saving &&
          <SelectionActions kind="xlsx" anchorId={cellId(XLSX.utils.encode_cell(XLSX.utils.decode_range(selection.range).s))}
            onAction={onQuickAction} onDismiss={() => { onSelect(null); gridRef.current?.focus(); }} />}
      </div>
      {!excelLocation && range.e.r >= MAX_ROWS && <p className="hint">{tr("Chỉ hiển thị")} {MAX_ROWS} {tr("dòng đầu.")}</p>}
      {!!sheetCharts?.length && (
        <div className="charts" aria-label={tr("Biểu đồ trong sheet")}>
          {sheetCharts.map((ch, i) => <ChartView key={i} chart={ch} wb={wb} sheet={sheet} evaluate={evaluator.cell} />)}
        </div>
      )}
    </div>
  );
}

// ---------- Word (bản in) ----------

export function DocxPrint({ file, reloadKey, workspaceId, revision, snapshot }: {
  file: Pick<OfficeFile, "id">; reloadKey: number; workspaceId?: string; revision?: string; snapshot?: string;
}) {
  const { t: tr } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setError(false);
    const url = workspaceId
      ? api.workspaceContentUrl(workspaceId, file.id, snapshot ? undefined : revision, snapshot)
      : api.fileContentUrl(file.id);
    fetch(url).then((r) => { if (r.ok === false) throw new Error(String(r.status)); return r.blob(); })
      .then(async (blob) => {
        const sheet = document.createElement("div");
        await renderAsync(blob, sheet, undefined, { inWrapper: true });
        if (!active) return;
        ref.current?.replaceChildren(...sheet.childNodes);
        const eqs = await (workspaceId && (revision || snapshot)
          ? api.workspaceEquations(workspaceId, file.id, snapshot ? "" : revision ?? "", snapshot)
          : api.equations(file.id)).catch(() => []);
        if (active && ref.current && eqs.length) replaceDocxMath(ref.current, eqs);
      })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [file.id, reloadKey, workspaceId, revision, snapshot]);
  return <>{error && <p role="alert">{tr("Không dựng được bản in.")}</p>}<div ref={ref} className="docx-print" /></>;
}

// ---------- PowerPoint: ảnh slide (LibreOffice) hoặc dàn ý ----------

function SlidesView(p: Props) {
  const { t: tr } = useLocale();
  const { file, reloadKey, diff, selection, onSelect } = p;
  const selectSlide = useCallback((index: number) => onSelect({ file: file.name, slides: [index] }), [file.name, onSelect]);
  const [pages, setPages] = useState<{ available: boolean; pages: number; version?: number } | null>(null);
  const [slides, setSlides] = useState<{ index: number; shapes: { text?: string }[] }[] | null>(null);
  useEffect(() => {
    let current = true;
    api.pages(file.id).then(async (result) => {
      if (current) setPages(result);
      if (!result.available) {
        const outline = await api.outline(file.id);
        if (current) setSlides(outline.slides ?? []);
      }
    }).catch(() => {
      if (current) { setPages({ available: false, pages: 0 }); setSlides([]); }
    });
    return () => { current = false; };
  }, [file.id, reloadKey]);
  if (!pages || (!pages.available && !slides)) return <p className="hint">{tr("Đang dựng ảnh slide…")}</p>;

  return <SlideViewer
    slides={pages.available ? Array.from({ length: pages.pages }, (_, index) => ({ index, shapes: [] })) : slides ?? []}
    imageUrl={pages.available ? (index) => api.pageUrl(file.id, index, pages.version ?? 0) : undefined}
    initialIndex={selection?.slides?.[0]}
    changed={diff?.slides?.map((item) => item.index)}
    onSlide={selectSlide}
    onAdd={async () => {
      const index = await api.addSlide(file.id);
      p.onEdited?.({});
      return index;
    }}
  />;
}

// ---------- Word / PowerPoint (dàn ý, chọn đoạn/slide) ----------

function OutlineView({ file, reloadKey, diff, selection, onSelect, location, onQuickAction }: Props) {
  const { t: tr } = useLocale();
  const [outline, setOutline] = useState<any>(null);
  const wordLocation = location?.kind === "docx" ? location : null;
  const currentOutline = wordLocation?.outline ?? outline;
  useEffect(() => {
    let cancelled = false;
    api.outline(file.id).then((data) => { if (!cancelled) setOutline(data); });
    return () => { cancelled = true; };
  }, [file.id, reloadKey]);
  useEffect(() => {
    if (!wordLocation) return;
    const row = document.getElementById(`word-paragraph-${wordLocation.paragraph}`);
    row?.scrollIntoView?.({ block: "nearest" });
    row?.focus({ preventScroll: true });
  }, [wordLocation]);
  if (!currentOutline) return <p className="hint">{tr("Đang tải…")}</p>;

  const key = file.kind === "docx" ? "paragraphs" : "slides";
  const chosen: number[] = selection?.[key] ?? [];
  const changed = new Set<number>(
    file.kind === "docx"
      ? (diff?.paragraphs ?? []).flatMap((d) => d.after.map((_, i) => d.after_index + i))
      : (diff?.slides ?? []).map((d) => d.index),
  );

  const toggle = (i: number, multi: boolean) => {
    const next = multi ? (chosen.includes(i) ? chosen.filter((x) => x !== i) : [...chosen, i].sort((a, b) => a - b))
      : chosen.length === 1 && chosen[0] === i ? [] : [i];
    onSelect(next.length ? { file: file.name, [key]: next } : null);
  };

  const items: { index: number; label: string; body: string }[] =
    file.kind === "docx"
      ? currentOutline.paragraphs.map((p: any) => ({ index: p.index, label: p.style, body: p.text || tr("(đoạn trống)") }))
      : currentOutline.slides.map((s: any) => ({
          index: s.index,
          label: `Slide ${s.index + 1} · ${s.layout}`,
          body: s.shapes.map((sh: any) => sh.text).filter(Boolean).join("\n") || tr("(không có chữ)"),
        }));

  return (
    <ol className={`outline ${file.kind}`}>
      {items.map((it) => (
        <li
          key={it.index}
          id={file.kind === "docx" ? `word-paragraph-${it.index}` : undefined}
          tabIndex={file.kind === "docx" ? 0 : undefined}
          className={`${chosen.includes(it.index) ? "sel" : ""} ${changed.has(it.index) ? "changed" : ""} ${wordLocation?.paragraph === it.index ? "source-target" : ""}`}
          onClick={(e) => toggle(it.index, e.ctrlKey || e.metaKey)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              toggle(it.index, e.ctrlKey || e.metaKey);
            }
          }}
        >
          <small>{it.label}</small>
          <div><MathText text={it.body} /></div>
          {file.kind === "docx" && onQuickAction && chosen.at(-1) === it.index &&
            <SelectionActions kind="docx" onAction={onQuickAction} onDismiss={() => {
              onSelect(null);
              document.getElementById(`word-paragraph-${it.index}`)?.focus();
            }} />}
        </li>
      ))}
    </ol>
  );
}
