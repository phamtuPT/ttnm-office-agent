"""Vòng lặp agent (ReAct tự cài đặt): model → tool → model → ... cho đến khi model trả lời bằng chữ.

Sự kiện gửi ra qua `emit` (đặc tả: docs/API.md):
  message.delta, tool.start, tool.result, tool.error, file.changed, message.done
"""
import re
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable

from ..llm.base import LLMProvider

_UNTRUSTED_READ_TOOLS = {
    "word_inspect",
    "excel_inspect",
    "excel_read_range",
    "pptx_inspect",
    "ocr_image",
    "compare_files",
    "compare_versions",
    "workspace_compare_versions",
}
from ..privacy.pii import Anonymizer
from ..tools.executor import ToolExecutor, ToolResult
from ..tools.registry import declarations

Emit = Callable[[dict], Awaitable[None]]


class StepLimitError(Exception):
    pass


@dataclass
class TurnStats:
    started: float = field(default_factory=time.monotonic)
    first_token_ms: int | None = None  # phản hồi đầu tiên của model: chữ hoặc lời gọi tool (cả hai hiện ngay)
    steps: int = 0
    tool_calls: int = 0
    tool_errors: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    sources: list[dict] = field(default_factory=list)


async def run_turn(*, provider: LLMProvider, executor: ToolExecutor, history: list[dict], user_raw: dict,
                   system: str, emit: Emit, max_steps: int, out: list[tuple[str, str, dict]],
                   pii: Anonymizer | None = None, stats: TurnStats | None = None) -> None:
    """Chạy một lượt chat. Các mục lịch sử mới được nối vào `out` dạng (role, text hiển thị, raw).

    `out` luôn ở trạng thái hợp lệ để lưu: lời gọi tool của model chỉ được nối vào cùng với kết quả,
    nên nếu lượt bị huỷ giữa chừng thì lịch sử không có function_call nào thiếu function_response.
    Với ẩn danh PII: raw gửi cho LLM là bản đã che, text hiển thị và tham số tool là bản thật.
    """
    stats = stats or TurnStats()
    hist = history + [user_raw]
    allowed = executor.allowed_tools
    tools = [tool for tool in declarations() if (allowed is None and not tool["name"].startswith("workspace_"))
             or (allowed is not None and tool["name"] in allowed)]
    sources: dict[tuple, dict] = {}
    marker = re.compile(r"\[(S\d+)\]")
    system += ("\nKhi câu hỏi cần dữ liệu trong tệp Word hoặc Excel, đọc đoạn/vùng liên quan bằng word_inspect "
               "hoặc excel_read_range. Trích mã nguồn dạng [S1] sau ý tương ứng và chỉ dùng mã do công cụ trả trong lượt này.")
    workspace_mode = getattr(executor, "workspace_mode", False)
    if workspace_mode:
        system += ("\nWorkspace cục bộ: dùng workspace_list_files để tìm tệp, truyền đường dẫn tương đối, "
                   "dùng công cụ Office hoặc văn bản phù hợp. Chỉ dùng nguồn mà ứng dụng cấp quyền.")
    if allowed and (not workspace_mode or executor.quick_version is not None):
        system += ("\nLệnh nhanh Word: chỉ tạo Track Changes bằng word_suggest_edit trong vùng chọn."
                   if "word_suggest_edit" in allowed else
                   "\nLệnh nhanh Excel: chỉ đọc ô hoặc vùng đã chọn bằng excel_read_range, kể cả khi chỉ chọn một ô.")
    show = pii.unmask_text if pii else (lambda s: s)

    def mark_first() -> None:
        if stats.first_token_ms is None:
            stats.first_token_ms = int((time.monotonic() - stats.started) * 1000)

    async def on_text(t: str) -> None:
        if workspace_mode:
            executor.access.verify()
        mark_first()
        await emit({"type": "message.delta", "text": show(t)})

    for _ in range(max_steps):
        if workspace_mode:
            executor.access.verify()
        stats.steps += 1
        turn = await provider.stream_turn(hist, system, tools, on_text)
        if turn.tool_calls:
            mark_first()  # lượt chỉ có lời gọi tool, không có chữ
        stats.input_tokens += turn.usage.get("input_tokens", 0)
        stats.output_tokens += turn.usage.get("output_tokens", 0)

        if not turn.tool_calls:
            text, raw = turn.text, turn.raw
            if not text.strip():
                text = f"(Model không trả lời, lý do: {turn.finish_reason or 'không rõ'})"
                raw = provider.model_text_message(text)
            known = {s["id"]: s for s in sources.values()}
            used = dict.fromkeys(code for code in marker.findall(text) if code in known)
            stats.sources = [known[code] for code in used]
            display = marker.sub(lambda m: m[0] if m[1] in known else "", show(text))
            out.append(("model", display, raw))
            await emit({"type": "message.done", "text": display, "sources": stats.sources})
            return

        results = []
        for call in turn.tool_calls:
            args = pii.unmask(call.args) if pii else call.args
            await emit({"type": "tool.start", "id": call.id, "name": call.name, "args": args})
            stats.tool_calls += 1
            r = (ToolResult(False, {"error": call.error}) if call.error
                 else await executor.run(call.name, args))
            if workspace_mode:
                executor.access.verify()
            stats.tool_errors += 0 if r.ok else 1
            shown = r.for_model()
            shown.pop("workspace_revision", None)
            await emit({"type": "tool.result" if r.ok else "tool.error", "id": call.id, "name": call.name,
                        "result": shown})
            if workspace_mode:
                if r.ok and "workspace_change" in r.data:
                    await emit({"type": "workspace.changed", "file": r.data["file"], "change": r.data["workspace_change"],
                                "files": r.data.get("files", [r.data["file"]])})
            for c in r.changes:
                await emit({"type": "file.changed", "file_id": c.file_id, "file_name": c.file_name,
                            "version": c.version, "summary": c.summary, "diff": c.diff})
            codes = []
            for source in r.sources:
                target = source["target"]
                key = (source["file_id"], source["revision"], *target.values())
                known = sources.get(key)
                if known is None:
                    known = {**source, "id": f"S{len(sources) + 1}"}
                    sources[key] = known
                codes.append({"id": known["id"], **target})
            model_result = {**shown, "sources": codes} if codes else dict(shown)
            if r.ok and call.name in _UNTRUSTED_READ_TOOLS:
                model_result["_untrusted_document_data"] = True
            results.append((call, pii.mask(model_result) if pii else model_result, r.images))

        tool_raw = provider.tool_results_message(results)
        out += [("model", show(turn.text), turn.raw), ("tool", "", tool_raw)]
        hist += [turn.raw, tool_raw]

    raise StepLimitError(f"Đã vượt quá {max_steps} bước xử lý trong một lượt")
