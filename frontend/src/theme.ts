import { readPreference } from "./preferences";

export type Theme = "dark" | "light";
export type ThemeMode = Theme | "system";

type Palette = readonly [background: string, foreground: string, accent: string];
export const PRESETS = {
  default: { light: ["#f1f2f4", "#111214", "#1d5fe0"], dark: ["#1e2024", "#f2f3f5", "#5b8ff2"] },
  Absolutely: { light: ["#faf4ed", "#29221e", "#a45037"], dark: ["#2d2d2b", "#f9f9f7", "#cc7d5e"] },
  Ayu: { light: ["#f8f5ee", "#323740", "#a55b00"], dark: ["#171b24", "#e6e1cf", "#ffb454"] },
  Catppuccin: { light: ["#eff1f5", "#4c4f69", "#8839ef"], dark: ["#1e1e2e", "#cdd6f4", "#cba6f7"] },
  Dracula: { light: ["#f6f0ff", "#382b50", "#8f347f"], dark: ["#282a36", "#f8f8f2", "#ff79c6"] },
  Everforest: { light: ["#f3efdc", "#354440", "#52692e"], dark: ["#2d353b", "#d3c6aa", "#a7c080"] },
  GitHub: { light: ["#f6f8fa", "#1f2328", "#0969da"], dark: ["#0d1117", "#e6edf3", "#58a6ff"] },
  Gruvbox: { light: ["#fbf1c7", "#3c3836", "#076678"], dark: ["#282828", "#ebdbb2", "#8ec07c"] },
  Linear: { light: ["#f4f4fc", "#232336", "#5045c5"], dark: ["#181923", "#eeeefa", "#9a91ff"] },
  Lobster: { light: ["#fff3f3", "#442a32", "#b42d45"], dark: ["#241b25", "#f8e9ee", "#ff697e"] },
} satisfies Record<string, Record<Theme, Palette>>;

export const ACCENTS = {
  blue: ["Xanh dương", "#2865e8"], green: ["Xanh lá", "#0d9f82"], yellow: ["Vàng", "#ffca3a"],
  pink: ["Hồng", "#ed72ae"], orange: ["Cam", "#ff8368"], purple: ["Tím", "#a163f7"], white: ["Trắng", "#ffffff"],
} as const;
export const FONTS = {
  default: "Inter Tight",
  system: "Hệ thống",
  roboto: "Roboto",
  "open-sans": "Open Sans",
  montserrat: "Montserrat",
  inter: "Inter",
  "noto-sans": "Noto Sans",
  "roboto-condensed": "Roboto Condensed",
  "source-sans-3": "Source Sans 3",
  nunito: "Nunito",
  raleway: "Raleway",
  "work-sans": "Work Sans",
} as const;

export interface Appearance {
  preset: keyof typeof PRESETS;
  accent: keyof typeof ACCENTS | "default" | "custom";
  customAccent?: string;
  background?: string;
  foreground?: string;
  font: keyof typeof FONTS;
}

function hex(value: unknown): string | undefined {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : undefined;
}

export function loadAppearance(): Appearance {
  const saved = readPreference("appearance") as Partial<Appearance> | null;
  const { preset, accent, customAccent, background, foreground, font } = saved ?? {};
  return {
    preset: preset && Object.hasOwn(PRESETS, preset) ? preset : "default",
    accent: accent && (accent === "custom" || Object.hasOwn(ACCENTS, accent)) ? accent : "default",
    customAccent: hex(customAccent), background: hex(background), foreground: hex(foreground),
    font: font && Object.hasOwn(FONTS, font) ? font : "default",
  };
}

export function paletteFor(theme: Theme, appearance: Appearance): Palette {
  const [background, foreground, accent] = PRESETS[appearance.preset][theme];
  const accentChoice = appearance.accent;
  return [appearance.background ?? background, appearance.foreground ?? foreground,
    accentChoice === "custom" ? appearance.customAccent ?? accent : accentChoice === "default" ? accent : ACCENTS[accentChoice][1]];
}

const KEY = "office-agent-theme";

/** Giao diện đã chọn; mặc định sáng. localStorage có thể bị chặn → bỏ qua. */
export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "dark" || saved === "light" || saved === "system") return saved;
  } catch {
    /* trình duyệt chặn lưu trữ */
  }
  return "light";
}

export const SYSTEM_DARK = "(prefers-color-scheme: dark)";
export function resolveTheme(mode: ThemeMode): Theme {
  return mode === "system" ? (window.matchMedia?.(SYSTEM_DARK).matches ? "dark" : "light") : mode;
}

function luminance(color: string) {
  return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const channel = parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
}

export function applyTheme(mode: ThemeMode, appearance: Appearance = loadAppearance()): void {
  const theme = resolveTheme(mode);
  const root = document.documentElement;
  root.dataset.theme = theme;
  const [background, foreground, accent] = paletteFor(theme, appearance);
  const preset = appearance.preset !== "default";
  const customAccent = preset || appearance.accent !== "default";
  root.toggleAttribute("data-custom-accent", customAccent);
  root.toggleAttribute("data-custom-background", preset || !!appearance.background);
  root.toggleAttribute("data-custom-foreground", preset || !!appearance.foreground);
  const overrides = {
    "--appearance-bg": preset || appearance.background ? background : "",
    "--appearance-fg": preset || appearance.foreground ? foreground : "",
    "--appearance-accent": customAccent ? accent : "",
    "--appearance-on-accent": customAccent ? (luminance(accent) > 0.179 ? "#000" : "#fff") : "",
    "--appearance-font": appearance.font === "default" ? "" : appearance.font === "system"
      ? "system-ui, sans-serif" : `"${FONTS[appearance.font]} Variable", var(--font)`,
  };
  for (const [name, value] of Object.entries(overrides)) root.style.setProperty(name, value);
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* bỏ qua */
  }
}
