import { useLocale } from "../locale";
import { LoaderCircle, Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";

/**
 * Nhập yêu cầu bằng giọng nói. Bản chép lời đưa vào ô soạn để người dùng xem/sửa — KHÔNG tự gửi.
 * - Ưu tiên Web Speech API của trình duyệt (Chrome/Edge, tiếng Việt, hiện chữ ngay khi đang nói).
 * - Nếu dịch vụ của trình duyệt lỗi, lần bấm tiếp theo thử ghi âm qua nhà cung cấp AI.
 */

type State = "idle" | "requesting" | "listening" | "transcribing";

interface Props {
  sessionId: string;
  onFinal: (text: string) => void; // đoạn đã chốt → nối vào ô soạn
  onInterim: (text: string) => void; // đoạn đang nghe → hiển thị tạm
  onStart?: () => void;
  onError: (msg: string) => void;
}

const SpeechRecognitionImpl: any =
  typeof window !== "undefined" ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined;

const SPEECH_ERRORS: Record<string, string> = {
  "not-allowed": "Trình duyệt chưa được cấp quyền micro. Hãy bấm biểu tượng ổ khoá trên thanh địa chỉ để cho phép, hoặc gõ yêu cầu.",
  "service-not-allowed": "Trình duyệt chặn dịch vụ nhận dạng giọng nói. Hãy gõ yêu cầu.",
  "no-speech": "Không nghe thấy tiếng nói. Hãy nói gần micro hơn rồi thử lại.",
  "audio-capture": "Không tìm thấy micro trên máy.",
  network: "Mất kết nối tới dịch vụ nhận dạng giọng nói.",
};

export function VoiceButton(p: Props) {
  const { locale, t: tr } = useLocale();
  const [state, setState] = useState<State>("idle");
  const recog = useRef<any>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const useRecording = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const recognition = recog.current;
      recog.current = null;
      recognition?.abort();
      const capture = recorder.current;
      recorder.current = null;
      capture?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const speechError = (error: string) => {
    if (["network", "service-not-allowed", "language-not-supported"].includes(error) &&
      typeof navigator.mediaDevices?.getUserMedia === "function" && typeof MediaRecorder !== "undefined") {
      useRecording.current = true;
      p.onError(tr("Nhận dạng giọng nói của trình duyệt gặp lỗi. Bấm lại vào micro để thử ghi âm qua nhà cung cấp AI."));
    } else if (error !== "aborted") {
      p.onError(SPEECH_ERRORS[error] ? tr(SPEECH_ERRORS[error]) : tr("Lỗi nhận dạng giọng nói: {0}", error));
    }
  };

  const startSpeechApi = () => {
    const r = new SpeechRecognitionImpl();
    r.lang = locale === "vi" ? "vi-VN" : "en-US";
    r.interimResults = true;
    r.continuous = true;
    r.onresult = (e: any) => {
      if (recog.current !== r) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) p.onFinal(res[0].transcript.trim());
        else interim += res[0].transcript;
      }
      p.onInterim(interim);
    };
    r.onerror = (e: any) => {
      if (recog.current !== r) return;
      r.onend();
      speechError(e.error);
    };
    r.onend = () => {
      if (recog.current !== r) return;
      recog.current = null;
      p.onInterim("");
      setState("idle");
    };
    recog.current = r;
    setState("listening");
    try {
      r.start();
    } catch (error) {
      r.onend();
      speechError(error instanceof DOMException && error.name === "NotAllowedError" ? "not-allowed" : "service-not-allowed");
    }
  };

  const startRecorder = async () => {
    setState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      if (!mounted.current) return;
      p.onError(tr("Không truy cập được micro. Hãy cấp quyền micro cho trang, hoặc gõ yêu cầu."));
      setState("idle");
      return;
    }
    const release = () => stream.getTracks().forEach((track) => track.stop());
    if (!mounted.current) { release(); return; }
    const chunks: Blob[] = [];
    let r: MediaRecorder;
    try {
      r = new MediaRecorder(stream);
    } catch {
      release();
      setState("idle");
      p.onError(tr("Không thể bắt đầu ghi âm trên trình duyệt này."));
      return;
    }
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = async () => {
      release();
      if (recorder.current !== r) return;
      setState("transcribing");
      try {
        const { text } = await api.transcribe(p.sessionId, new Blob(chunks, { type: r.mimeType }));
        if (recorder.current !== r) return;
        if (text) p.onFinal(text);
        else p.onError(tr("Không nhận dạng được nội dung. Hãy thử lại hoặc gõ yêu cầu."));
      } catch (e) {
        if (recorder.current === r) p.onError(tr("Không nhận dạng được giọng nói: {0}", (e as Error).message));
      } finally {
        if (recorder.current === r) {
          recorder.current = null;
          setState("idle");
        }
      }
    };
    recorder.current = r;
    try {
      r.start();
      setState("listening");
    } catch {
      recorder.current = null;
      release();
      setState("idle");
      p.onError(tr("Không thể bắt đầu ghi âm trên trình duyệt này."));
    }
  };

  const toggle = () => {
    if (state === "listening") {
      recog.current?.stop();
      if (recorder.current?.state === "recording") recorder.current.stop();
      return;
    }
    if (state !== "idle") return;
    p.onStart?.();
    if (SpeechRecognitionImpl && !useRecording.current) startSpeechApi();
    else void startRecorder();
  };

  const icon = state === "idle" ? <Mic size={18} aria-hidden />
    : state === "listening" ? <Square size={16} aria-hidden /> : <LoaderCircle size={18} className="spin" aria-hidden />;
  const title = { idle: tr("Nói yêu cầu (bấm lần nữa để dừng)"), requesting: tr("Đang mở micro…"),
    listening: tr("Đang nghe — bấm để dừng"), transcribing: tr("Đang nhận dạng…") }[state];
  return (
    <button
      className={`btn icon ${state === "listening" ? "danger pulse" : "ghost"}`}
      title={title}
      aria-label={title}
      aria-pressed={state === "listening"}
      disabled={state === "requesting" || state === "transcribing"}
      onClick={toggle}
    >
      {icon}
    </button>
  );
}
