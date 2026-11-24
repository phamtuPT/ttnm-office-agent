import { useLocale } from "../locale";
import { useLayoutEffect, useRef, useState } from "react";
import type { QuickActionId } from "../types";

const ACTIONS = {
  docx: [
    ["word_shorten", "Rút gọn", "Đề xuất rút gọn các đoạn Word đã chọn, giữ ý chính."],
    ["word_fix_spelling", "Sửa chính tả", "Đề xuất sửa chính tả trong các đoạn Word đã chọn."],
    ["word_formalize", "Viết trang trọng", "Đề xuất viết lại các đoạn Word đã chọn theo giọng trang trọng."],
  ],
  xlsx: [
    ["excel_summarize", "Tóm tắt dữ liệu", "Tóm tắt dữ liệu trong vùng Excel đã chọn."],
    ["excel_explain_formula", "Giải thích công thức", "Giải thích các công thức trong vùng Excel đã chọn."],
  ],
} satisfies Record<string, [QuickActionId, string, string][]>;

export function SelectionActions({ kind, anchorId, onAction, onDismiss }: {
  kind: "docx" | "xlsx";
  anchorId?: string;
  onAction: (action: QuickActionId, text: string) => void;
  onDismiss: () => void;
}) {
  const { t: tr } = useLocale();
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();

  useLayoutEffect(() => {
    if (!anchorId) return;
    const place = () => {
      const menu = ref.current;
      const anchor = document.getElementById(anchorId);
      const pane = anchor?.closest(".grid-scroll");
      if (!anchor || !menu || !pane) return;
      const box = anchor.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      const left = Math.max(bounds.left + 4, Math.min(box.left, bounds.right - width - 4));
      const top = box.bottom + height + 4 <= bounds.bottom ? box.bottom + 4 : box.top - height - 4;
      setPosition({ left, top: Math.max(bounds.top + 4, Math.min(top, bounds.bottom - height - 4)) });
    };
    place();
    document.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchorId]);

  return <div ref={ref} role="group" aria-label={tr("Lệnh nhanh")}
    className={`selection-actions${anchorId ? " selection-actions-float" : ""}`}
    style={position} onClick={(e) => e.stopPropagation()}
    onKeyDown={(e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        onDismiss();
      }
    }}>
    {ACTIONS[kind].map(([id, label, prompt]) =>
      <button key={id} type="button" className="btn" onClick={() => onAction(id, prompt)}>{tr(label)}</button>)}
  </div>;
}
