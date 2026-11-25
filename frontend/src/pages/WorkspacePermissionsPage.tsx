import { useLocale } from "../locale";
import { useEffect, useState } from "react";
import { api } from "../api";
import { TopBar, type BarProps } from "../components/TopBar";
import { WorkspaceFiles } from "../components/WorkspaceFiles";
import { navigate } from "../router";
import type { LocalWorkspace } from "../types";

export function WorkspacePermissionsPage({ bar, workspace, missing, onConnected, onError }: {
  bar: BarProps; workspace?: LocalWorkspace; missing: boolean;
  onConnected: (workspace: LocalWorkspace) => void; onError: (message: string) => void;
}) {
  const { t: tr } = useLocale();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const id = workspace?.id;
  const connected = workspace?.connected;

  useEffect(() => {
    if (!id || connected) return;
    let active = true;
    setError("");
    api.reconnectWorkspace(id).then((result) => { if (active) onConnected(result); })
      .catch((cause: Error) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [id, connected, attempt, onConnected]);

  return <div className="app">
    <TopBar bar={bar} activeId={null} workspaceId={id} />
    <div className="surface">
      <main className="workspace-picker">
        <header className="workspace-picker-header">
          <div className="workspace-picker-title">
            <h1 className="title">{workspace ? tr("Quyền của agent") : tr("Workspace cục bộ")}</h1>
            {workspace && connected && <button className="btn solid" disabled={!ready}
              onClick={() => navigate({ page: "workspace-home", id: workspace.id })}>{tr("Quay lại workspace")}</button>}
          </div>
          {workspace && connected && <p className="muted">{tr("Chọn quyền mà trợ lý AI được phép thực hiện trên thư mục và tệp trong workspace này. Thay đổi được lưu tự động.")}</p>}
          {!workspace && <p className="muted">{missing ? tr("Không tìm thấy workspace này.")
            : tr("Bấm dấu + trên thanh tab để mở thư mục trên máy.")}</p>}
          {workspace && !connected && (error ? <>
            <p role="alert">{error}</p>
            <button className="btn" onClick={() => setAttempt((count) => count + 1)}>{tr("Kết nối lại")}</button>
          </> : <p className="hint" role="status">{tr("Đang kết nối workspace…")}</p>)}
        </header>
        {workspace && connected && <WorkspaceFiles id={workspace.id} reload={0} source={null}
          onError={onError} permissionsOnly onAvailability={setReady} />}
      </main>
    </div>
  </div>;
}
