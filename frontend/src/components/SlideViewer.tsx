import { Plus } from "lucide-react";
import { useState } from "react";
import { useLocale } from "../locale";

export function SlideViewer({ slides, initialIndex = 0, onSlide, onAdd, onSaveNotes, busy, imageUrl, changed, renderCanvas }: {
  slides: { index: number; id?: number; shapes: { text?: string }[]; notes?: string }[];
  initialIndex?: number;
  onSlide: (index: number) => void;
  onAdd?: () => Promise<number>;
  onSaveNotes?: (slideId: number, notes: string) => Promise<void>;
  busy?: boolean;
  imageUrl?: (index: number) => string;
  changed?: number[];
  renderCanvas?: (slide: { index: number; id?: number }, imageUrl?: string) => React.ReactNode;
}) {
  const [active, setActive] = useState(initialIndex);
  const [adding, setAdding] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [noteState, setNoteState] = useState<{ key: string; text: string } | null>(null);
  const [error, setError] = useState("");
  const { t: tr } = useLocale();
  const current = Math.min(active, Math.max(slides.length - 1, 0));
  const slide = slides[current];
  const slideKey = `${slide?.index ?? -1}:${slide?.notes ?? ""}`;
  const noteValue = noteState?.key === slideKey ? noteState.text : (slide?.notes ?? "");
  const navigate = (position: number) => {
    setActive(position);
    setNoteState(null);
    const target = slides[position];
    if (target) onSlide(target.index);
  };
  const add = async () => {
    if (!onAdd || adding || busy) return;
    setAdding(true);
    setError("");
    try {
      const next = await onAdd();
      setActive(next);
      setNoteState(null);
      onSlide(next);
    } catch (e) { setError((e as Error).message); }
    finally { setAdding(false); }
  };
  const commitNotes = async () => {
    if (!onSaveNotes || slide?.id === undefined || savingNotes) return;
    const baseline = slide.notes ?? "";
    if (noteValue === baseline) return;
    setSavingNotes(true);
    setError("");
    try {
      await onSaveNotes(slide.id, noteValue);
      setNoteState(null);
    } catch (e) { setError((e as Error).message); }
    finally { setSavingNotes(false); }
  };

  return <div className="slide-viewer">
    <ol className="slide-rail" aria-label={tr("Danh sách slide")}>
      {slides.map(({ index }, position) => <li key={index} className={changed?.includes(index) ? "changed" : undefined}>
        <button className="btn" aria-current={current === position} onClick={() => navigate(position)}>
          {imageUrl && <img src={imageUrl(index)} alt="" loading="lazy" />}
          {tr("Slide {0}", index + 1)}
        </button>
      </li>)}
      {onAdd && <li>
        <button type="button" className="btn slide-add" disabled={adding || busy}
          title={tr("Thêm slide")} aria-label={tr("Thêm slide")} onClick={() => void add()}><Plus size={18} aria-hidden /></button>
      </li>}
    </ol>
    <div className="slide-stage">
      {error && <p className="canvas-error" role="alert">{error}</p>}
      {slide && <><div className="slide-controls">
        <button className="btn" disabled={current === 0} onClick={() => navigate(current - 1)}>{tr("Slide trước")}</button>
        <span aria-live="polite">{current + 1} / {slides.length}</span>
        <button className="btn" disabled={current === slides.length - 1} onClick={() => navigate(current + 1)}>{tr("Slide tiếp")}</button>
      </div>
      {renderCanvas && slide.id !== undefined ? renderCanvas(slide, imageUrl?.(slide.index)) : <div className="slide-canvas">
        {imageUrl ? <img src={imageUrl(slide.index)} alt={tr("Slide {0}", slide.index + 1)} />
          : slide.shapes.map((shape, i) => <p key={i}>{shape.text}</p>)}
      </div>}
      <section className="slide-notes" aria-label={tr("Ghi chú thuyết trình")}>
        <label className="slide-notes-label" htmlFor="slide-notes-input">{tr("Ghi chú thuyết trình")}</label>
        {onSaveNotes && slide.id !== undefined ? (
          <textarea id="slide-notes-input" rows={3} maxLength={32767} readOnly={savingNotes || busy}
            placeholder={tr("Chưa có ghi chú thuyết trình.")}
            value={noteValue}
            onChange={(e) => setNoteState({ key: slideKey, text: e.target.value })}
            onBlur={() => void commitNotes()} />
        ) : (
          <p className="muted">{slide.notes || tr("Chưa có ghi chú thuyết trình.")}</p>
        )}
      </section></>}
    </div>
  </div>;
}
