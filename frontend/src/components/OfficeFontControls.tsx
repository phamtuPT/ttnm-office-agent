import type { CSSProperties, KeyboardEvent } from "react";
import type { FontFormat } from "../api";
import { useLocale } from "../locale";

const FONTS = ["Arial", "Aptos", "Calibri", "Cambria", "Georgia", "Tahoma", "Times New Roman", "Verdana"];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];

export function fontShortcut(event: KeyboardEvent): "bold" | "italic" | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return;
  if (event.key.toLowerCase() === "b") return "bold";
  if (event.key.toLowerCase() === "i") return "italic";
}

export function fontStyles(font: FontFormat): CSSProperties {
  return {
    fontFamily: font.font_family ? `${JSON.stringify(font.font_family)}, sans-serif` : undefined,
    fontSize: font.font_size ? `${font.font_size}pt` : undefined,
    fontWeight: font.bold == null ? undefined : font.bold ? 700 : 400,
    fontStyle: font.italic == null ? undefined : font.italic ? "italic" : "normal",
  };
}

export function OfficeFontControls({ format, disabled, onEdit }: {
  format?: FontFormat;
  disabled: boolean;
  onEdit: (value: { font_family: string } | { font_size: number }) => void;
}) {
  const { t } = useLocale();
  const font = format?.font_family;
  const size = format?.font_size;
  return <fieldset aria-label={t("Phông chữ và cỡ chữ")} disabled={disabled}>
    <select aria-label={t("Phông chữ")} title={t("Phông chữ")} value={font ?? ""}
      onChange={(event) => onEdit({ font_family: event.target.value })}>
      <option value="" disabled>{t("Phông mặc định")}</option>
      {font && !FONTS.includes(font) && <option>{font}</option>}
      {FONTS.map((name) => <option key={name}>{name}</option>)}
    </select>
    <select aria-label={t("Cỡ chữ")} title={t("Cỡ chữ")} value={size ?? ""}
      onChange={(event) => onEdit({ font_size: Number(event.target.value) })}>
      <option value="" disabled>pt</option>
      {size && !SIZES.includes(size) && <option>{size}</option>}
      {SIZES.map((value) => <option key={value}>{value}</option>)}
    </select>
  </fieldset>;
}
