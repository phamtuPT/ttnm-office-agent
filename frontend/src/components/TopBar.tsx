import { useLocale } from "../locale";
import { BookOpen, ClipboardCheck, Cpu, FolderOpen, LogOut, Moon, Palette, Plus, Settings, ShieldCheck, SlidersHorizontal, Sun, UserRound, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { closeTab, useOpenTabs } from "../openTabs";
import { navigate } from "../router";
import type { Theme } from "../theme";
import type { AppSettings, AuthUser, LocalWorkspace } from "../types";
import { FileKindIcon, Logo } from "./icons";
import type { SettingsSection } from "./SettingsDialog";
import type { PreferencesSection } from "./PreferencesDialog";

const PROVIDER_LABEL: Record<string, string> = { gemini: "Gemini", openai: "OpenAI", ollama: "Ollama", custom: "Tùy chỉnh" };

export interface BarProps {
  settings: AppSettings | null;
  onOpenSettings: (section?: SettingsSection | PreferencesSection) => void;
  theme?: Theme;
  onToggleTheme?: () => void;
  manageExtensions?: boolean;
  workspaceEnabled?: boolean;
  workspaces?: LocalWorkspace[];
  onAddWorkspace?: () => void;
  onCloseWorkspace?: (id: string, active: boolean) => void;
  /** Chỉ có khi máy chủ bật đăng nhập. */
  user?: AuthUser | null;
  onLogout?: () => void;
}

/**
 * Thanh cửa sổ: logo, dải tab các phiên đang mở,
 * phần riêng của từng trang, mô hình AI và cài đặt.
 */
export function TopBar({ bar, activeId, right, connected = true, workspaceId }: {
  bar: BarProps; activeId: string | null; right?: ReactNode; connected?: boolean; workspaceId?: string | null;
}) {
  const { t: tr } = useLocale();
  const tabs = useOpenTabs();
  const { settings } = bar;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const settingsId = useId();
  const startLabel = bar.workspaceEnabled ? tr("Thêm nơi làm việc") : tr("Bắt đầu phiên mới");

  useEffect(() => {
    if (!settingsOpen) return;
    const dismissOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !settingsRef.current?.contains(e.target)) setSettingsOpen(false);
    };
    const dismissOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSettingsOpen(false);
        settingsButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [settingsOpen]);

  const close = (id: string) => {
    closeTab(id);
    if (id === activeId) navigate({ page: "home" });
  };
  const openPreferences = (section: PreferencesSection) => {
    setSettingsOpen(false);
    settingsButton.current?.focus();
    bar.onOpenSettings(section);
  };

  return (
    <header className="wbar">
      <a className="logo" href={bar.workspaceEnabled && workspaceId ? `#/w/${workspaceId}` : "#/"}
        aria-label={bar.workspaceEnabled ? tr("Office Agent — workspace cục bộ") : tr("Office Agent — trang chủ")}>
        <Logo />
        <span className="logo-text">office<span className="dotc">.</span>agent</span>
      </a>
      <nav className="wtabs" aria-label={bar.workspaceEnabled ? tr("Nơi làm việc đang mở") : tr("Trang đang mở")}>
        <div className="wtabs-scroll">
        {bar.workspaceEnabled ? bar.workspaces?.map((workspace) => (
          <div key={workspace.id} className={`wtab workspace-tab ${workspace.id === workspaceId ? "on" : ""}`}>
            <a href={`#/w/${workspace.id}`} aria-current={workspace.id === workspaceId ? "page" : undefined}
              title={workspace.display_name}>
              <FolderOpen size={15} aria-hidden /> <span className="t">{workspace.display_name}</span>
            </a>
            <button className="x" aria-label={tr("Đóng nơi làm việc {0}", workspace.display_name)}
              title={tr("Đóng nơi làm việc {0}", workspace.display_name)}
              onClick={() => bar.onCloseWorkspace?.(workspace.id, workspace.id === workspaceId)}>
              <X size={12} aria-hidden />
            </button>
          </div>
        )) : tabs.map((t) => (
          <a key={t.id} className={`wtab ${t.id === activeId ? "on" : ""}`} href={`#/s/${t.id}`}
            aria-current={t.id === activeId ? "page" : undefined} title={t.title}>
            <FileKindIcon kind={t.kind} size={15} />
            <span className="t">{t.title}</span>
            <button className="x" aria-label={tr("Đóng tab {0}", t.title)}
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); close(t.id); }}>
              <X size={12} aria-hidden />
            </button>
          </a>
        ))}
        </div>
        <button className="circle-btn" aria-haspopup={bar.workspaceEnabled ? "dialog" : undefined}
          onClick={bar.workspaceEnabled ? bar.onAddWorkspace : () => navigate({ page: "home" })}
          aria-label={startLabel} title={startLabel}>
          <Plus size={16} aria-hidden />
        </button>
      </nav>
      <span className="spacer" />
      {right}
      <button className="btn" onClick={() => bar.onOpenSettings("models")} title={tr("Đổi mô hình AI")}>
        <Cpu size={16} aria-hidden />
        <span className={`dot ${connected ? "" : "off"}`} aria-hidden />
        <span className="label-wide">{settings?.provider === "custom" && settings.custom_name
          ? settings.custom_name : tr(PROVIDER_LABEL[settings?.provider ?? ""] ?? "Nhà cung cấp")}</span>
        {settings?.pii_masking && <span className="pill ok" title={tr("Đang che thông tin cá nhân trước khi gửi lên đám mây")}>PII</span>}
      </button>
      {bar.user && (
        <span className="user-pill" title={bar.user.email}>
          <UserRound size={15} aria-hidden /> <span className="label-wide">{bar.user.name}</span>
          <button onClick={bar.onLogout} aria-label={tr("Đăng xuất")} title={tr("Đăng xuất")}><LogOut size={15} aria-hidden /></button>
        </span>
      )}
      {bar.onToggleTheme && (
        <button
          type="button"
          className="btn icon ghost"
          onClick={bar.onToggleTheme}
          aria-label={tr(bar.theme === "dark" ? "Chuyển giao diện sáng" : "Chuyển giao diện tối")}
          title={tr(bar.theme === "dark" ? "Chuyển giao diện sáng" : "Chuyển giao diện tối")}
        >
          {bar.theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
        </button>
      )}
      <div className="toolbar-settings" ref={settingsRef}>
        <button type="button" className="btn" title={tr("Cài đặt")} aria-label={tr("Cài đặt")} ref={settingsButton}
          aria-expanded={settingsOpen} aria-controls={settingsId} onClick={() => setSettingsOpen((open) => !open)}>
          <Settings size={16} aria-hidden /> <span className="label-wide">{tr("Cài đặt")}</span>
        </button>
        <div className="toolbar-settings-panel" id={settingsId} hidden={!settingsOpen}>
          <a href="#/sus" onClick={() => setSettingsOpen(false)}>
            <ClipboardCheck size={16} aria-hidden /> {tr("Phiếu đánh giá trải nghiệm (SUS)")}
          </a>
          <button type="button" onClick={() => openPreferences("personalization")}>
            <SlidersHorizontal size={16} aria-hidden /> {tr("Cá nhân hóa")}
          </button>
          <button type="button" onClick={() => openPreferences("appearance")}>
            <Palette size={16} aria-hidden /> {tr("Giao diện")}
          </button>
          <button type="button" onClick={() => { setSettingsOpen(false); bar.onOpenSettings("models"); }}>
            <ShieldCheck size={16} aria-hidden /> {tr("Bảo mật & Mô hình AI")}
          </button>
          {bar.manageExtensions && <>
            <button type="button" onClick={() => { setSettingsOpen(false); bar.onOpenSettings("skills"); }}>
              <BookOpen size={16} aria-hidden /> Skill
            </button>
          </>}
        </div>
      </div>
    </header>
  );
}
