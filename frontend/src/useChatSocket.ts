import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { ChatItem, ConfirmRequest, FileDiff, QuickAction, Selection, ServerEvent, TurnAdditions } from "./types";

interface Handlers {
  onFileChanged: (fileId: string, diff: FileDiff) => void;
  onWorkspaceChanged?: (event: Extract<ServerEvent, { type: "workspace.changed" }>) => void;
  onTitle: (title: string) => void;
  onError: (message: string) => void;
}

export interface OutgoingImage {
  mime: string;
  data: string; // base64, không có tiền tố data:
}

/** Kết nối WebSocket của một phiên chat và chuyển chuỗi sự kiện thành danh sách hiển thị. */
export function useChatSocket(sessionId: string | null, handlers: Handlers) {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const h = useRef(handlers);
  h.current = handlers;

  useEffect(() => {
    if (!sessionId) return;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    setItems([]);
    setConnected(false);
    setBusy(false);
    setConfirm(null);
    api.messages(sessionId).then((msgs) =>
      !closed && setItems(msgs.map((m) => ({ kind: "text", role: m.role, text: m.text, sources: m.sources }))),
    );

    const proto = location.protocol === "https:" ? "wss" : "ws";
    const connect = () => {
      const ws = new WebSocket(`${proto}://${location.host}/ws/sessions/${sessionId}`);
      wsRef.current = ws;
      const active = () => !closed && wsRef.current === ws;
      ws.onopen = () => {
        if (!active()) return;
        delay = 1000;
        setConnected(true);
      };
      ws.onclose = (event) => {
        if (!active()) return;
        setConnected(false);
        setBusy(false);
        setConfirm(null);
        setItems((xs) => xs.map((x) => x.kind === "text" && x.streaming ? { ...x, streaming: false } : x));
        if (event.code === 4401 || event.code === 4404) {
          h.current.onError("Không mở được kết nối cho phiên này. Hãy tải lại trang.");
          return;
        }
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 5000);
      };
      ws.onmessage = (e) => {
        if (active()) handle(JSON.parse(e.data) as ServerEvent);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(retry);
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
  }, [sessionId]);

  const handle = (ev: ServerEvent) => {
    switch (ev.type) {
      case "turn.start":
        setBusy(true);
        break;
      case "skill.selected":
        setItems((xs) => [...xs, { kind: "notice", text: `Tự chọn Skill: ${ev.name === "ra-soat-van-ban" ? "Rà soát văn bản" : ev.name}` }]);
        break;
      case "turn.end":
        setBusy(false);
        setConfirm(null);
        setItems((xs) => xs.map((x) => (x.kind === "text" && x.streaming ? { ...x, streaming: false } : x)));
        break;
      case "turn.cancelled":
        setConfirm(null);
        setItems((xs) => [...xs, { kind: "notice", text: "Đã dừng theo yêu cầu." }]);
        break;
      case "message.delta":
        setItems((xs) => {
          const last = xs[xs.length - 1];
          if (last?.kind === "text" && last.role === "model" && last.streaming)
            return [...xs.slice(0, -1), { ...last, text: last.text + ev.text }];
          return [...xs, { kind: "text", role: "model", text: ev.text, streaming: true }];
        });
        break;
      case "message.done":
        setItems((xs) => {
          const last = xs[xs.length - 1];
          const done: ChatItem = { kind: "text", role: "model", text: ev.text, sources: ev.sources };
          return last?.kind === "text" && last.streaming ? [...xs.slice(0, -1), done] : [...xs, done];
        });
        break;
      case "tool.start":
        setItems((xs) => [
          ...xs.map((x) => (x.kind === "text" && x.streaming ? { ...x, streaming: false } : x)),
          { kind: "tool", id: ev.id, name: ev.name, args: ev.args, status: "running" },
        ]);
        break;
      case "tool.result":
      case "tool.error":
        setItems((xs) =>
          xs.map((x) =>
            x.kind === "tool" && x.status === "running" && x.id === ev.id && x.name === ev.name
              ? { ...x, status: ev.type === "tool.result" ? "ok" : "error", result: ev.result }
              : x,
          ),
        );
        break;
      case "file.changed":
        setItems((xs) => addChange(xs, { kind: "change", fileId: ev.file_id, fileName: ev.file_name, version: ev.version, summary: ev.summary }));
        h.current.onFileChanged(ev.file_id, ev.diff);
        break;
      case "workspace.changed":
        h.current.onWorkspaceChanged?.(ev);
        break;
      case "confirm.request":
        setConfirm({ id: ev.id, tool: ev.tool, args: ev.args });
        break;
      case "session.title":
        h.current.onTitle(ev.title);
        break;
      case "error":
        h.current.onError(ev.message);
        break;
    }
  };

  const send = useCallback((text: string, images: OutgoingImage[], selection: Selection | null, activeFile: string | null,
                            quickAction?: QuickAction, additions?: TurnAdditions) => {
    const ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: "chat", text, images, selection, active_file: activeFile, quick_action: quickAction, ...additions }));
    setItems((xs) => [
      ...xs,
      { kind: "text", role: "user", text: images.length ? `${text}\n[${images.length} ảnh]` : text },
    ]);
    return true;
  }, []);

  const cancel = useCallback(() => wsRef.current?.send(JSON.stringify({ type: "cancel" })), []);

  const answerConfirm = useCallback((approved: boolean) => {
    setConfirm((c) => {
      if (c) wsRef.current?.send(JSON.stringify({ type: "confirm.response", id: c.id, approved }));
      return null;
    });
  }, []);

  return { items, busy, connected, confirm, send, cancel, answerConfirm };
}

/**
 * Mọi thay đổi trong cùng một yêu cầu được gộp vào một phiên bản tệp (backend) → chỉ giữ một thẻ cho mỗi
 * tệp + phiên bản trong lượt hiện tại, cập nhật tóm tắt mới nhất, thay vì một thẻ cho mỗi lần gọi tool.
 */
export function addChange(items: ChatItem[], change: Extract<ChatItem, { kind: "change" }>): ChatItem[] {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === "text" && it.role === "user") break;
    if (it.kind === "change" && it.fileId === change.fileId && it.version === change.version) {
      return [...items.slice(0, i), ...items.slice(i + 1), change];
    }
  }
  return [...items, change];
}
