import { AlertTriangle, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api, UNAUTHORIZED_EVENT } from "./api";
import { PreferencesDialog, type PreferencesSection } from "./components/PreferencesDialog";
import { SettingsDialog, type SettingsSection } from "./components/SettingsDialog";
import { TopBar, type BarProps } from "./components/TopBar";
import { WorkspaceChooser } from "./components/WorkspaceChooser";
import { AuthPage } from "./pages/AuthPage";
import { HomePage } from "./pages/HomePage";
import { SusPage, SusResultsPage } from "./pages/SusPage";
import { WorkspacePage } from "./pages/WorkspacePage";
import { WorkspacePermissionsPage } from "./pages/WorkspacePermissionsPage";
import { loadLocale, LocaleContext, translator } from "./locale";
import { loadReplyPreferences, savePreference } from "./preferences";
import { navigate, useRoute } from "./router";
import { applyTheme, loadAppearance, loadTheme, resolveTheme, SYSTEM_DARK } from "./theme";
import type { AppSettings, AuthState, LocalWorkspace } from "./types";

const CLOSED_WORKSPACES_KEY = "office-agent:closed-workspaces";

function loadClosedWorkspaces(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(CLOSED_WORKSPACES_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Khung ứng dụng: định tuyến trang chủ / không gian làm việc, giao diện sáng-tối, cài đặt AI, thông báo lỗi. */
export default function App() {
  const route = useRoute();
  const [workspaceEnabled, setWorkspaceEnabled] = useState<boolean | null>(null);
  const [workspaces, setWorkspaces] = useState<LocalWorkspace[] | null>(null);
  const [closedWorkspaces, setClosedWorkspaces] = useState(loadClosedWorkspaces);
  const [chooserOpen, setChooserOpen] = useState<boolean | null>(null);
  const [lastWorkspaceId, setLastWorkspaceId] = useState<string>();
  const [openingWorkspace, setOpeningWorkspace] = useState(false);
  const [workspaceOpenError, setWorkspaceOpenError] = useState<string | null>(null);
  const [mode, setMode] = useState(loadTheme);
  const [theme, setTheme] = useState(() => resolveTheme(mode));
  const [appearance, setAppearance] = useState(loadAppearance);
  const [locale, setLocale] = useState(loadLocale);
  const tr = translator(locale);
  const [reply, setReply] = useState(loadReplyPreferences);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | PreferencesSection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auth, setAuth] = useState<AuthState | null>(null);

  useEffect(() => {
    try { localStorage.setItem(CLOSED_WORKSPACES_KEY, JSON.stringify(closedWorkspaces)); }
    catch { /* Tabs still work for this page when storage is unavailable. */ }
  }, [closedWorkspaces]);
  useEffect(() => {
    const sync = () => { applyTheme(mode, appearance); setTheme(resolveTheme(mode)); };
    sync();
    if (mode !== "system") return;
    const media = window.matchMedia?.(SYSTEM_DARK);
    media?.addEventListener("change", sync);
    return () => media?.removeEventListener("change", sync);
  }, [mode, appearance]);
  useEffect(() => { savePreference("appearance", appearance); }, [appearance]);
  useEffect(() => {
    document.documentElement.lang = locale;
    savePreference("language", locale);
  }, [locale]);
  useEffect(() => { savePreference("reply", reply); }, [reply]);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 8000); // thông báo tự ẩn, không đọng lại khi chuyển trang
    return () => clearTimeout(t);
  }, [error]);
  useEffect(() => {
    api.me().then(setAuth).catch(() => setAuth({ enabled: false, user: null, can_register: false }));
    // Phiên đăng nhập hết hạn giữa chừng → quay về trang đăng nhập
    const expired = () => setAuth((a) => (a?.enabled ? { ...a, user: null } : a));
    window.addEventListener(UNAUTHORIZED_EVENT, expired);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, expired);
  }, []);
  const signedIn = !!auth && (!auth.enabled || !!auth.user);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    api.getSettings().then(setSettings).catch(() => {});
    setWorkspaces(null);
    api.workspaceCapability().then(async ({ enabled }) => {
      if (!active) return;
      setWorkspaceEnabled(enabled);
      if (!enabled) return;
      const saved: LocalWorkspace[] = [];
      let cursor: number | undefined;
      do {
        const page = await api.workspaces(cursor);
        saved.push(...page.workspaces);
        cursor = page.next_cursor ?? undefined;
      } while (active && cursor !== undefined);
      if (active) setWorkspaces(saved);
    }).catch((cause: Error) => {
      if (active) {
        setWorkspaces((current) => current ?? []);
        setWorkspaceEnabled((current) => current ?? false);
        setError(cause.message);
      }
    });
    return () => { active = false; };
  }, [signedIn, auth?.user?.id]);

  const isWorkspacePage = route.page === "workspace-home" || route.page === "workspace-permissions";
  const explicitWorkspace = isWorkspacePage && !closedWorkspaces.includes(route.id) ? route.id : undefined;
  useEffect(() => {
    if (explicitWorkspace) setLastWorkspaceId(explicitWorkspace);
  }, [explicitWorkspace]);
  const openWorkspaces = (workspaces ?? []).filter((item) => !closedWorkspaces.includes(item.id));
  const defaultWorkspace = openWorkspaces.find((item) => item.id === lastWorkspaceId)
    ?? openWorkspaces.find((item) => item.connected) ?? openWorkspaces[0];
  const activeWorkspace = explicitWorkspace ? openWorkspaces.find((item) => item.id === explicitWorkspace) : defaultWorkspace;
  const chooserRequired = workspaceEnabled === true && workspaces !== null && !openWorkspaces.length;
  const rememberWorkspace = useCallback((workspace: LocalWorkspace) => setWorkspaces((previous) => {
    const items = previous ?? [];
    return items.some((item) => item.id === workspace.id)
      ? items.map((item) => item.id === workspace.id ? workspace : item)
      : [...items, workspace];
  }), []);
  const selectWorkspace = (workspace: LocalWorkspace, setup = false) => {
    setClosedWorkspaces((ids) => ids.filter((id) => id !== workspace.id));
    setWorkspaceOpenError(null);
    setChooserOpen(false);
    navigate({ page: setup ? "workspace-permissions" : "workspace-home", id: workspace.id });
  };
  const closeWorkspace = (id: string, active: boolean) => {
    setClosedWorkspaces((ids) => [...ids, id]);
    if (!active && openWorkspaces.length > 1) return;
    const next = openWorkspaces.find((item) => item.id !== id);
    if (!next) setChooserOpen(null);
    navigate(next ? { page: "workspace-home", id: next.id } : { page: "home" });
  };
  const openWorkspace = async () => {
    setWorkspaceOpenError(null);
    setOpeningWorkspace(true);
    try {
      const opened = await api.connectWorkspace();
      if (!opened) return;
      rememberWorkspace(opened);
      selectWorkspace(opened, true);
    } catch (cause) {
      setWorkspaceOpenError((cause as Error).message);
    } finally {
      setOpeningWorkspace(false);
    }
  };
  const renameWorkspace = async (id: string, name: string) => {
    const updated = await api.renameWorkspace(id, name);
    rememberWorkspace(updated);
  };
  const forgetWorkspace = async (id: string) => {
    await api.forgetWorkspace(id);
    setWorkspaces((items) => items?.filter((item) => item.id !== id) ?? null);
    setClosedWorkspaces((ids) => ids.filter((item) => item !== id));
  };

  const bar: BarProps = {
    settings,
    onOpenSettings: (section = "models") => setSettingsSection(section),
    manageExtensions: !!auth && (!auth.enabled || !!auth.user?.is_admin),
    workspaceEnabled: workspaceEnabled === true,
    workspaces: openWorkspaces,
    onAddWorkspace: () => { setWorkspaceOpenError(null); setChooserOpen(true); },
    onCloseWorkspace: closeWorkspace,
    onRenameWorkspace: renameWorkspace,
    onError: setError,
    user: auth?.user,
    onLogout: async () => {
      await api.logout();
      setAuth((a) => (a ? { ...a, user: null } : a));
    },
  };

  if (!auth) return null;
  if (!signedIn) return <LocaleContext.Provider value={locale}>
    <AuthPage canRegister={auth.can_register} onDone={(u) => setAuth({ ...auth, user: u })} />
  </LocaleContext.Provider>;

  return (
    <LocaleContext.Provider value={locale}>
      {(route.page === "home" || isWorkspacePage || chooserRequired) && (workspaceEnabled === false
        ? <HomePage bar={bar} onError={setError} />
        : workspaces === null
          ? <div className="app"><main className="surface auth-surface">
              <p className="hint" role="status">{tr("Đang tải workspace…")}</p>
            </main></div>
          : chooserRequired
            ? <div className="app"><TopBar bar={bar} activeId={null} /><main className="surface" /></div>
          : activeWorkspace?.connected && !(explicitWorkspace && route.page === "workspace-permissions")
            ? <HomePage key={activeWorkspace.id} bar={bar} onError={setError} workspaceId={activeWorkspace.id} />
            : <WorkspacePermissionsPage key={activeWorkspace?.id ?? explicitWorkspace ?? "empty"} bar={bar} onError={setError}
                workspace={activeWorkspace} missing={!!explicitWorkspace && !activeWorkspace} onConnected={rememberWorkspace} />)}
      {!chooserRequired && route.page === "session" && <WorkspacePage key={route.id} sessionId={route.id} bar={bar} onError={setError} replyPreferences={reply} />}
      {!chooserRequired && route.page === "sus" && <SusPage bar={bar} onError={setError} />}
      {!chooserRequired && route.page === "sus-results" && <SusResultsPage bar={bar} onError={setError} />}

      {error && (
        <div className="toast" role="alert">
          <AlertTriangle size={18} className="toast-icon" aria-hidden />
          <span>{error}</span>
          <button onClick={() => setError(null)}
            aria-label={tr("Đóng thông báo")}><X size={16} aria-hidden /></button>
        </div>
      )}
      {(settingsSection === "models" || settingsSection === "skills") && <SettingsDialog section={settingsSection} onClose={() => setSettingsSection(null)}
        onSaved={setSettings} onError={setError} />}
      {(settingsSection === "appearance" || settingsSection === "personalization") && <PreferencesDialog
        section={settingsSection} onClose={() => setSettingsSection(null)} mode={mode} theme={theme} onMode={setMode}
        appearance={appearance} onAppearance={setAppearance} onLocale={setLocale} reply={reply} onReply={setReply} />}
      {(chooserRequired || chooserOpen) && <WorkspaceChooser
        saved={(workspaces ?? []).filter((item) => closedWorkspaces.includes(item.id))}
        busy={openingWorkspace} error={workspaceOpenError} onCreate={openWorkspace}
        onChoose={selectWorkspace} onForget={forgetWorkspace}
        onClose={chooserRequired ? undefined : () => setChooserOpen(false)} />}
    </LocaleContext.Provider>
  );
}
