import { Monitor, Moon, Sun, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useLocale, type Locale } from "../locale";
import { REPLY_LEVELS, REPLY_TONES, type ReplyPreferences } from "../preferences";
import { ACCENTS, FONTS, PRESETS, paletteFor, type Appearance, type Theme, type ThemeMode } from "../theme";

export type PreferencesSection = "personalization" | "appearance";

const MODES = [
  { value: "system", label: "Hệ thống", Icon: Monitor },
  { value: "light", label: "Sáng", Icon: Sun },
  { value: "dark", label: "Tối", Icon: Moon },
] as const;
const VALUES = { default: "Mặc định", professional: "Chuyên nghiệp", casual: "Thoải mái", direct: "Trực tiếp",
  more: "Nhiều hơn", less: "Ít hơn" };
const REPLY_FIELDS = [
  { key: "tone", label: "Phong cách và giọng điệu", note: "Chọn giọng điệu chung cho câu trả lời." },
  { key: "friendliness", label: "Thân thiện", note: "Điều chỉnh mức độ gần gũi trong câu trả lời." },
  { key: "enthusiasm", label: "Nhiệt tình", note: "Điều chỉnh mức độ hào hứng trong câu trả lời." },
  { key: "emoji", label: "Biểu tượng cảm xúc", note: "Chọn tần suất dùng emoji trong câu trả lời." },
] as const;

function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return <div className="preference-row">
    <div><strong>{label}</strong>{note && <p>{note}</p>}</div>
    <div className="preference-controls">{children}</div>
  </div>;
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange?: (value: string) => void }) {
  return onChange
    ? <label className="preference-color">
        <input type="color" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} />
        <span>{value.toUpperCase()}</span>
      </label>
    : <span className="preference-color"><i style={{ backgroundColor: value }} />{value.toUpperCase()}</span>;
}

export function PreferencesDialog(p: {
  section: PreferencesSection;
  onClose: () => void;
  mode: ThemeMode;
  theme: Theme;
  onMode: (mode: ThemeMode) => void;
  appearance: Appearance;
  onAppearance: (appearance: Appearance) => void;
  onLocale: (locale: Locale) => void;
  reply: ReplyPreferences;
  onReply: (reply: ReplyPreferences) => void;
}) {
  const { locale, t } = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const close = () => { dialog.current?.close(); p.onClose(); };
  const [background, foreground, accent] = paletteFor(p.theme, p.appearance);
  const update = (patch: Partial<Appearance>) => p.onAppearance({ ...p.appearance, ...patch });
  return <dialog className="modal preferences-dialog" ref={dialog} aria-labelledby="preferences-title"
    onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => {
      if (event.target !== event.currentTarget) return;
      const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom) close();
    }}>
    <header className="preferences-header">
      <h3 id="preferences-title">{t(p.section === "appearance" ? "Giao diện" : "Cá nhân hóa")}</h3>
      <button className="btn icon ghost" onClick={close} aria-label={t("Đóng")}><X size={18} aria-hidden /></button>
    </header>
    {p.section === "personalization" ? REPLY_FIELDS.map(({ key, label, note }) =>
      <Row key={key} label={t(label)} note={t(note)}>
        <select className="select" aria-label={t(label)} value={p.reply[key]} onChange={(event) =>
          p.onReply({ ...p.reply, [key]: event.target.value })}>
          {(key === "tone" ? REPLY_TONES : REPLY_LEVELS).map((value) =>
            <option key={value} value={value}>{t(VALUES[value])}</option>)}
        </select>
      </Row>
    ) : <>
      <Row label={t("Ngôn ngữ")} note={t("Chọn ngôn ngữ hiển thị của ứng dụng.")}>
        <select className="select" aria-label={t("Ngôn ngữ")} value={locale} onChange={(event) => p.onLocale(event.target.value as Locale)}>
          <option value="en">English</option><option value="vi">Tiếng Việt</option>
        </select>
      </Row>
      <Row label={t("Chế độ")} note={t("Dùng giao diện sáng, tối hoặc theo cài đặt hệ thống.")}>
        <div className="preference-modes" role="group" aria-label={t("Chế độ")}>
          {MODES.map(({ value, label, Icon }) => <button key={value} className="btn" type="button" aria-pressed={p.mode === value}
            onClick={() => p.onMode(value)}><Icon size={16} aria-hidden />{t(label)}</button>)}
        </div>
      </Row>
      <Row label={t("Bộ giao diện")} note={t("Chọn bảng màu có sẵn, rồi tùy chỉnh màu và phông chữ.")}>
        <select className="select" aria-label={t("Bộ giao diện")} value={p.appearance.preset}
          onChange={(event) => update({ preset: event.target.value as Appearance["preset"], accent: "default", background: undefined, foreground: undefined })}>
          {Object.keys(PRESETS).map((name) => <option key={name} value={name}>{name === "default" ? t("Mặc định") : name}</option>)}
        </select>
      </Row>
      <Row label={t("Màu nhấn")} note={t("Đổi màu nút chính và các điều khiển được chọn.")}>
        <select className="select" aria-label={t("Màu nhấn")} value={p.appearance.accent} onChange={(event) => {
          const choice = event.target.value as Appearance["accent"];
          update({ accent: choice, customAccent: p.appearance.customAccent ?? accent });
        }}>
          <option value="default">{t("Theo bộ giao diện")}</option>
          {Object.entries(ACCENTS).map(([name, [label]]) => <option key={name} value={name}>{t(label)}</option>)}
          <option value="custom">{t("Tùy chỉnh")}</option>
        </select>
        <ColorField label={t("Màu nhấn tùy chỉnh")} value={accent}
          onChange={p.appearance.accent === "custom" ? (customAccent) => update({ customAccent }) : undefined} />
      </Row>
      <Row label={t("Nền")} note={t("Đổi màu nền phía sau nội dung.")}>
        <ColorField label={t("Màu nền")} value={background} onChange={(value) => update({ background: value })} />
      </Row>
      <Row label={t("Tiền cảnh")} note={t("Đổi màu chữ chính.")}>
        <ColorField label={t("Màu tiền cảnh")} value={foreground} onChange={(value) => update({ foreground: value })} />
      </Row>
      <Row label={t("Phông chữ")}>
        <select className="select" aria-label={t("Phông chữ")} value={p.appearance.font}
          onChange={(event) => update({ font: event.target.value as Appearance["font"] })}>
          {Object.entries(FONTS).map(([name, label]) => <option key={name} value={name}>{t(label)}</option>)}
        </select>
      </Row>
    </>}
  </dialog>;
}
