import { X } from "lucide-react";
import { useLocale } from "../locale";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { FileDiff, WordReviewState } from "../types";

export function WordReview({ fileId, reloadKey, onEdited, onLocate, onError, workspaceId, onClose }: {
  fileId: string; reloadKey: number; onEdited?: (diff: FileDiff) => void;
  workspaceId?: string;
  onLocate: (paragraph: number, revision: string) => void; onError?: (error: string) => void;
  onClose?: () => void;
}) {
  const { t: tr } = useLocale();
  const [review, setReview] = useState<WordReviewState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const load = () => workspaceId ? api.workspaceSuggestions(workspaceId, fileId) : api.suggestions(fileId);

  useEffect(() => {
    let cancelled = false;
    load().then((value) => { if (!cancelled) setReview(value); })
      .catch((e: Error) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [fileId, reloadKey, workspaceId]);

  const decide = async (id: string, decision: "accept" | "reject") => {
    if (!review || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = workspaceId ? await api.resolveWorkspaceSuggestion(workspaceId, fileId, id, review.revision, decision)
        : await api.resolveSuggestion(fileId, id, review.revision, decision);
      setReview(undefined);
      onEdited?.(result.diff);
      setReview(await load());
      heading.current?.focus();
    } catch (e) {
      const message = (e as Error).message;
      if ((e as { status?: number }).status === 409) {
        try { setReview(await load()); } catch { setReview(undefined); }
      }
      setError(message);
      onError?.(message);
    } finally {
      setBusy(false);
    }
  };

  return <section className="word-review" aria-labelledby="word-review-title" aria-busy={busy}>
    <div className="word-review-head">
      <h2 id="word-review-title" ref={heading} tabIndex={-1}>{tr("Đề xuất sửa")}</h2>
      {onClose && (
        <button type="button" className="btn icon ghost" onClick={onClose}
          title={tr("Đóng")} aria-label={tr("Đóng đề xuất sửa")}>
          <X size={16} aria-hidden />
        </button>
      )}
    </div>
    {error && <p role="alert">{error}</p>}
    {!review && !error && <p role="status">{tr("Đang tải đề xuất…")}</p>}
    {review && review.suggestions.length === 0 && <p>{tr("Không có đề xuất đang chờ duyệt.")}</p>}
    {review?.suggestions.map((item) => <article key={item.id}>
      <button type="button" className="btn" onClick={() => onLocate(item.paragraph, review.revision)}>{tr("Đến đoạn")} {item.paragraph + 1}</button>
      <div className="review-comparison">
        <div><b>{tr("Nội dung gốc")}</b><p>{item.before}</p></div>
        <div><b>{tr("Đề xuất")}</b><p>{item.after}</p></div>
      </div>
      <div className="review-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => decide(item.id, "reject")}>{tr("Từ chối")}</button>
        <button type="button" className="btn solid" disabled={busy} onClick={() => decide(item.id, "accept")}>{tr("Chấp nhận")}</button>
      </div>
    </article>)}
    {!!review?.comments?.length && <div className="review-comments">
      <h3>{tr("Nhận xét")}</h3>
      {review.comments.map((comment) => <article key={comment.id}>
        {comment.author && <b>{comment.author}</b>}
        <p>{comment.text}</p>
      </article>)}
    </div>}
  </section>;
}
