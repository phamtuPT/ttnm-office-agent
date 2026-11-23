import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ManualEdit, MarginSide, WordParagraphFormat } from "../api";
import { useLocale } from "../locale";
import { OfficeFontControls } from "./OfficeFontControls";

const ALIGNMENTS = [
  { value: "left", label: "Căn trái" },
  { value: "center", label: "Căn giữa" },
  { value: "right", label: "Căn phải" },
  { value: "justify", label: "Căn đều" },
];
const MARGINS = [
  { side: "top", label: "Lề trên" }, { side: "bottom", label: "Lề dưới" },
  { side: "left", label: "Lề trái" }, { side: "right", label: "Lề phải" },
] as const;

export function WordFormatBar({ paragraph, margins, disabled, paragraphDisabled, marginsDisabled, onEdit }: {
  paragraph?: WordParagraphFormat & { id: number };
  margins: Record<MarginSide, number>;
  disabled: boolean; paragraphDisabled: boolean; marginsDisabled: boolean;
  onEdit: (edit: ManualEdit) => void;
}) {
  const { t } = useLocale();
  const [layoutOpen, setLayoutOpen] = useState(false);
  const layout = useRef<HTMLDivElement>(null);
  const layoutButton = useRef<HTMLButtonElement>(null);
  const layoutId = useId();
  const alignment = paragraph?.align ?? "left";
  const format = (properties: Omit<ManualEdit, "op">) =>
    onEdit({ op: "docx.format_paragraph", paragraph: paragraph?.id, ...properties });

  useEffect(() => {
    if (!layoutOpen) return;
    const dismiss = (event: MouseEvent) => {
      if (event.target instanceof Node && !layout.current?.contains(event.target)) setLayoutOpen(false);
    };
    document.addEventListener("click", dismiss);
    return () => document.removeEventListener("click", dismiss);
  }, [layoutOpen]);

  return <div className="word-format-bar" role="group" aria-label={t("Định dạng tài liệu")}>
    <OfficeFontControls format={paragraph} disabled={disabled || paragraphDisabled} onEdit={format} />
    <select aria-label={t("Căn đoạn")} title={t("Căn đoạn")} value={alignment}
      disabled={disabled || paragraphDisabled} onChange={(event) => format({ align: event.target.value })}>
      {!ALIGNMENTS.some(({ value }) => value === alignment) && <option value={alignment} disabled>{t("Căn đoạn")}</option>}
      {ALIGNMENTS.map(({ value, label }) => <option key={value} value={value}>{t(label)}</option>)}
    </select>
    <div className="word-layout" ref={layout} onKeyDown={(event) => {
      if (event.key !== "Escape" || !layoutOpen) return;
      event.stopPropagation();
      layoutButton.current?.focus();
      setLayoutOpen(false);
    }}>
      <button type="button" className="word-layout-toggle" ref={layoutButton} disabled={!layoutOpen && (disabled || marginsDisabled)}
        aria-expanded={layoutOpen} aria-controls={layoutId} onClick={() => setLayoutOpen((open) => !open)}>
        {t("Bố cục")} <ChevronDown size={13} aria-hidden />
      </button>
      <div id={layoutId} hidden={!layoutOpen} className="word-layout-panel">
        <fieldset className="word-margins" aria-label={t("Lề trang (inch)")} disabled={disabled || marginsDisabled}>
          {MARGINS.map(({ side, label }) => <label key={side}>
            {t(label)}
            <span>
              <input key={margins[side]} type="number" min="0" max="22" step="0.01"
                aria-label={t("{0} (inch)", t(label))} defaultValue={margins[side]}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
                onBlur={(event) => {
                  const input = event.currentTarget;
                  const inches = input.valueAsNumber;
                  if (!input.validity.valid || !Number.isFinite(inches)) input.value = String(margins[side]);
                  else if (inches !== margins[side]) onEdit({ op: "docx.set_margin", side, inches });
                }} />
              <span aria-hidden>in</span>
            </span>
          </label>)}
        </fieldset>
      </div>
    </div>
  </div>;
}
