import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "../locale";

export function SlideViewer({ slides, initialIndex = 0, onSlide, onAdd, busy, imageUrl, changed, renderCanvas }: {
  slides: { index: number; id?: number; shapes: { text?: string }[] }[];
  initialIndex?: number;
  onSlide: (index: number) => void;
  onAdd?: () => Promise<number>;
  busy?: boolean;
  imageUrl?: (index: number) => string;
  changed?: number[];
  renderCanvas?: (slide: { index: number; id?: number }, imageUrl?: string) => React.ReactNode;
}) {
  const [active, setActive] = useState(initialIndex);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const { t: tr } = useLocale();
  const current = Math.min(active, slides.length - 1);
  const slide = slides[current];
  const slideIndex = slide?.index;
  useEffect(() => {
    if (slideIndex !== undefined) onSlide(slideIndex);
  }, [slideIndex, onSlide]);
  const navigate = (position: number) => {
    setActive(position);
    if (position === current && slideIndex !== undefined) onSlide(slideIndex);
  };
  const add = async () => {
    if (!onAdd || adding || busy) return;
    setAdding(true);
    setError("");
    try { setActive(await onAdd()); }
    catch (e) { setError((e as Error).message); }
    finally { setAdding(false); }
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
      </div>}</>}
    </div>
  </div>;
}
