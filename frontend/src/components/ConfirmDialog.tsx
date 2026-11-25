import { useLocale } from "../locale";
import type { ConfirmRequest } from "../types";
import { TOOL_LABELS } from "../types";
import { PythonCode } from "./PythonCode";

/** Hỏi trước thao tác phá huỷ (xoá sheet/slide) hoặc chạy mã phân tích (người dùng đọc được mã trước khi chạy). */
export function ConfirmDialog({ req, onAnswer }: { req: ConfirmRequest; onAnswer: (ok: boolean) => void }) {
  const { t: tr } = useLocale();
  const isCode = req.tool === "run_python";
  const deletesFile = req.tool === "workspace_delete_file";
  const { code, files, ...rest } = req.args as { code?: string; files?: string[] };
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className={`modal ${isCode ? "wide" : ""}`}>
        <h3 id="confirm-title">{deletesFile ? tr("Xóa tệp gốc?") : isCode ? tr("Chạy mã phân tích dữ liệu?") : tr("Xác nhận thao tác")}</h3>
        {isCode ? (
          <p className="muted">
            {tr("Mã dưới đây chạy trong sandbox cách ly, không có mạng, chỉ đọc bản sao các tệp được liệt kê. Kết quả (hình, bảng) sẽ được đưa vào phiên để bạn xem trước khi dùng.")}
          </p>
        ) : deletesFile ? (
          <p className="muted">{tr("{0} sẽ bị xóa khỏi thư mục trên máy. Thao tác này không thể hoàn tác trong ứng dụng.", String(req.args.file))}</p>
        ) : (
          <p className="muted">
            {tr("Trợ lý muốn thực hiện {0}. Bạn vẫn có thể hoàn tác sau đó.", tr(TOOL_LABELS[req.tool] ?? req.tool))}
          </p>
        )}
        {isCode && <PythonCode code={code ?? ""} />}
        {isCode && Array.isArray(files) && files.length > 0 && (
          <p className="confirm-files"><b>{tr("Tệp cấp bản sao cho sandbox:")}</b> <code>{files.join(", ")}</code></p>
        )}
        {!deletesFile && (!isCode || Object.keys(rest).length > 0) && <pre>{JSON.stringify(isCode ? rest : req.args, null, 2)}</pre>}
        <div className="modal-actions">
          <button className="btn" onClick={() => onAnswer(false)} autoFocus={deletesFile}>{tr("Từ chối")}</button>
          <button className={`btn ${isCode ? "primary" : "danger"}`} onClick={() => onAnswer(true)} autoFocus={!deletesFile}>
            {deletesFile ? tr("Xóa tệp") : isCode ? tr("Chạy") : tr("Đồng ý")}
          </button>
        </div>
      </div>
    </div>
  );
}
