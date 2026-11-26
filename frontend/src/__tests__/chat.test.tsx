import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatPanel, describeSelection, isAnchor, toBlocks } from "../components/ChatPanel";
import { api } from "../api";
import type { ChatItem, QuickActionDraft, Source } from "../types";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const base = {
  sessionId: "s1",
  busy: false,
  connected: true,
  selection: null,
  onClearSelection: () => {},
  onCancel: () => {},
  onOpenFile: () => {},
  onError: () => {},
};

describe("toBlocks", () => {
  it("gom các bước tool liên tiếp thành một khối terminal", () => {
    const items: ChatItem[] = [
      { kind: "text", role: "user", text: "Tạo bảng" },
      { kind: "tool", id: "1", name: "excel_create_workbook", args: {}, status: "ok" },
      { kind: "tool", id: "2", name: "excel_add_chart", args: {}, status: "running" },
      { kind: "text", role: "model", text: "Xong" },
    ];
    const blocks = toBlocks(items);
    expect(blocks.map((b) => b.kind)).toEqual(["text", "tools", "text"]);
    expect(blocks[1].kind === "tools" && blocks[1].items.length).toBe(2);
  });
});

describe("isAnchor", () => {
  it("một ô là điểm neo, vùng nhiều ô hoặc đoạn/slide là giới hạn", () => {
    expect(isAnchor({ file: "a.xlsx", sheet: "S", range: "A1" })).toBe(true);
    expect(isAnchor({ file: "a.xlsx", sheet: "S", range: "C3:C3" })).toBe(true);
    expect(isAnchor({ file: "a.xlsx", sheet: "S", range: "B2:D10" })).toBe(false);
    expect(isAnchor({ file: "a.docx", paragraphs: [0] })).toBe(false);
  });

  it("chip Excel chỉ hiện tọa độ và phân biệt thao tác bỏ ô hoặc vùng", () => {
    const { rerender } = render(<ChatPanel {...base} items={[]} onSend={() => {}}
      selection={{ file: "a.xlsx", sheet: "S", range: "A1" }} />);
    expect(screen.getByRole("button", { name: "Bỏ ô đang chọn" }).parentElement?.textContent).toBe("A1");
    rerender(<ChatPanel {...base} items={[]} onSend={() => {}} selection={{ file: "a.xlsx", sheet: "S", range: "B2:D10" }} />);
    expect(screen.getByRole("button", { name: "Bỏ vùng chọn" }).parentElement?.textContent).toBe("B2:D10");
  });
});

describe("describeSelection", () => {
  it("mô tả vùng chọn theo loại tệp (đánh số từ 1 cho người dùng)", () => {
    expect(describeSelection({ file: "a.xlsx", sheet: "S", range: "B2:D10" })).toBe("a.xlsx › S!B2:D10");
    expect(describeSelection({ file: "a.docx", paragraphs: [0, 2] })).toBe("a.docx › đoạn 1, 3");
    expect(describeSelection({ file: "a.pptx", slides: [1] })).toBe("a.pptx › slide 2");
  });
});

describe("ChatPanel", () => {
  it("mở hộp lưu từ khung chat và giữ yêu cầu của bản nháp", () => {
    const onSend = vi.fn();
    const onSaveDraft = vi.fn();
    const { rerender } = render(<ChatPanel {...base} items={[]} onSend={onSend} needsSave onSaveDraft={onSaveDraft} />);
    const box = screen.getByLabelText("Yêu cầu");
    fireEvent.change(box, { target: { value: "Đọc nội dung" } });
    fireEvent.click(screen.getByRole("button", { name: "Lưu tệp" }));
    expect(onSaveDraft).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    rerender(<ChatPanel {...base} items={[]} onSend={onSend} />);
    expect(box).toHaveProperty("value", "Đọc nội dung");
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("Đọc nội dung", []);
  });

  it("chọn Skill qua lệnh slash rồi gửi nội dung riêng", async () => {
    vi.spyOn(api, "skills").mockResolvedValue([
      { name: "ra-soat-van-ban", description: "Rà soát tài liệu" },
      { name: "bien-ban", description: "Tạo biên bản" },
    ]);
    const onSend = vi.fn();
    render(<ChatPanel {...base} items={[]} onSend={onSend} />);
    const box = screen.getByLabelText("Yêu cầu");
    fireEvent.change(box, { target: { value: "/" } });
    await screen.findByRole("option", { name: /bien-ban/ });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(box).toHaveProperty("value", "");
    fireEvent.change(box, { target: { value: "Ghi lại cuộc họp" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("Ghi lại cuộc họp", [], undefined, { skill: "bien-ban" });
  });

  it("giữ bản nháp đang soạn và chặn gửi lệnh nhanh nếu vùng chọn đổi", () => {
    const send = vi.fn();
    const draft: QuickActionDraft = { action: "word_shorten", text: "Rút gọn đoạn đã chọn", fileId: "f",
      selection: { file: "a.docx", paragraphs: [0] }, version: 1, reloadKey: 0 };
    const { rerender } = render(<ChatPanel {...base} items={[]} onSend={send} />);
    const box = screen.getByLabelText("Yêu cầu");
    fireEvent.change(box, { target: { value: "Bản nháp trước" } });
    rerender(<ChatPanel {...base} items={[]} onSend={send} quickDraft={draft} quickValid={() => false} />);
    expect(box).toHaveProperty("value", "Bản nháp trước");
    fireEvent.click(screen.getByRole("button", { name: "Thay bằng lệnh nhanh" }));
    expect(box).toHaveProperty("value", draft.text);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(send).not.toHaveBeenCalled();
    rerender(<ChatPanel {...base} items={[]} onSend={send} quickDraft={draft} quickValid={() => true} />);
    fireEvent.keyDown(box, { key: "Enter" });
    expect(send).toHaveBeenCalledWith(draft.text, [], draft);
  });

  it("mở đúng vị trí của nguồn đã xác thực", () => {
    const source: Source = { id: "S1", file_id: "f", file_name: "Báo cáo.docx", version: 1,
      revision: "abc", target: { kind: "docx", paragraph: 3 } };
    const open = vi.fn();
    render(<ChatPanel {...base} items={[{ kind: "text", role: "model", text: "Kết quả [S1] [S2] và `[S1]`", sources: [source] }]}
      onSend={() => {}} onOpenSource={open} />);
    fireEvent.click(screen.getByRole("button", { name: "Báo cáo.docx · Đoạn 4" }));
    expect(open).toHaveBeenCalledWith(source);
    expect(screen.queryByRole("button", { name: "S2" })).toBeNull();
    expect(screen.getByText("[S1]", { selector: "code" })).toBeTruthy();
  });
  it("không cho gửi khi ô soạn trống; Enter gửi, Shift+Enter không gửi", () => {
    const onSend = vi.fn();
    render(<ChatPanel {...base} items={[]} onSend={onSend} />);
    const send = screen.getByRole("button", { name: /Gửi/ });
    expect(send).toHaveProperty("disabled", true);

    const box = screen.getByLabelText("Yêu cầu");
    fireEvent.change(box, { target: { value: "Tô đỏ giá trị âm" } });
    fireEvent.keyDown(box, { key: "Enter", shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("Tô đỏ giá trị âm", []);
  });

  it("đang xử lý thì hiện nút Dừng thay cho Gửi", () => {
    const onCancel = vi.fn();
    render(<ChatPanel {...base} busy items={[]} onSend={() => {}} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole("button", { name: "Dừng" }));
    expect(onCancel).toHaveBeenCalled();
  });

  it("hiện dòng kế hoạch, nhật ký tool có nhãn tiếng Việt và lỗi tool", () => {
    const items: ChatItem[] = [
      { kind: "text", role: "model", text: "① Đọc bảng → ② Ghi tổng\nĐang làm" },
      { kind: "tool", id: "1", name: "excel_write_cells", args: {}, status: "error", result: { error: "Ô nằm ngoài vùng" } },
    ];
    render(<ChatPanel {...base} items={items} onSend={() => {}} />);
    expect(screen.getByText("① Đọc bảng → ② Ghi tổng")).toBeTruthy();
    expect(screen.getByText("Ghi ô")).toBeTruthy();
    expect(screen.getByText(/Ô nằm ngoài vùng/)).toBeTruthy();
  });

  it("hiển thị Markdown trong trả lời (không còn dấu **), bỏ qua HTML thô", () => {
    const items: ChatItem[] = [{ kind: "text", role: "model", text:
      "Đã tạo **Bảng tính mới.xlsx**:\n\n- Vùng `A1:E12`\n- Dòng **Tổng cộng** dùng `=SUM(E2:E11)`\n\n<img src=x onerror=alert(1)>" }];
    const { container } = render(<ChatPanel {...base} items={items} onSend={() => {}} />);
    expect(container.querySelector(".msg.model strong")?.textContent).toBe("Bảng tính mới.xlsx");
    expect(container.querySelectorAll(".msg.model li").length).toBe(2);
    expect(container.querySelector(".msg.model code")?.textContent).toBe("A1:E12");
    expect(container.querySelector(".msg.model")?.textContent).not.toContain("**");
    expect(container.querySelector(".msg.model img")).toBeNull();
  });

  it("phân biệt trạng thái Đang lập kế hoạch… trước bước công cụ và Đang xử lý… khi công cụ đang chạy", () => {
    const { rerender } = render(
      <ChatPanel {...base} busy items={[{ kind: "text", role: "user", text: "Tạo bảng" }]} onSend={() => {}} />,
    );
    expect(screen.getByRole("status").textContent).toContain("Đang lập kế hoạch…");
    rerender(
      <ChatPanel
        {...base}
        busy
        items={[
          { kind: "text", role: "user", text: "Tạo bảng" },
          { kind: "tool", id: "1", name: "excel_create_workbook", args: {}, status: "running" },
        ]}
        onSend={() => {}}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("Đang xử lý…");
  });

  it("lọc Skill theo loại tệp đang mở qua lệnh slash, hỗ trợ nút Hiện tất cả và ẩn nút Chọn Skill", async () => {
    vi.spyOn(api, "skills").mockResolvedValue([
      { name: "data-analyst", title: "Phân tích dữ liệu", description: "Phân tích Excel", kinds: ["xlsx"] },
      { name: "business-report", title: "Báo cáo kinh doanh", description: "Báo cáo Word", kinds: ["docx"] },
    ]);
    render(<ChatPanel {...base} activeFileKind="xlsx" items={[]} onSend={() => {}} />);
    await vi.waitFor(() => expect(api.skills).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Chọn Skill" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Yêu cầu"), { target: { value: "/" } });
    await screen.findByRole("option", { name: /Phân tích dữ liệu/ });
    expect(screen.queryByRole("option", { name: /Báo cáo kinh doanh/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Hiện tất cả/ }));
    await screen.findByRole("option", { name: /Báo cáo kinh doanh/ });
  });

  it("hiển thị gợi ý nhanh khi trống và nút Hoàn tác lượt này trên câu trả lời có sửa tệp", () => {
    const onUndoTurn = vi.fn();
    const { rerender } = render(<ChatPanel {...base} activeFileKind="xlsx" items={[]} onSend={() => {}} onUndoTurn={onUndoTurn} />);
    const starter = screen.getByRole("button", { name: /Phân tích dữ liệu, thêm công thức/ });
    fireEvent.click(starter);
    expect((screen.getByLabelText("Yêu cầu") as HTMLTextAreaElement).value).toContain("Phân tích dữ liệu");

    rerender(
      <ChatPanel
        {...base}
        items={[{ kind: "text", role: "model", text: "Đã sửa ô B2.", canUndo: true }]}
        onSend={() => {}}
        onUndoTurn={onUndoTurn}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác lượt này" }));
    expect(onUndoTurn).toHaveBeenCalledOnce();
  });

  it("hiển thị ảnh kết quả từ run_python trong chat với link tải và báo lỗi khi exit_code khác 0", () => {
    const items: ChatItem[] = [
      {
        kind: "tool",
        id: "py1",
        name: "run_python",
        args: { code: "plt.savefig('bieu_do.png')" },
        status: "ok",
        result: { exit_code: 0, stdout: "", stderr: "", outputs: [{ file: "bieu_do.png", saved_as_image: "anh-1.png" }] },
      },
      {
        kind: "tool",
        id: "py2",
        name: "run_python",
        args: { code: "df['Doanh thu']" },
        status: "ok",
        result: { exit_code: 1, stdout: "", stderr: "Traceback (most recent call last):\nKeyError: 'Doanh thu'", outputs: [] },
      },
    ];
    const { container } = render(<ChatPanel {...base} items={items} onSend={() => {}} />);

    const img = screen.getByRole("img", { name: "bieu_do.png" });
    expect(img.getAttribute("src")).toBe("/api/sessions/s1/assets/anh-1.png");
    const download = screen.getByRole("link", { name: /Tải ảnh/ });
    expect(download.getAttribute("href")).toBe("/api/sessions/s1/assets/anh-1.png");
    expect(download.getAttribute("download")).toBe("bieu_do.png");
    expect(container.querySelector(".msg.model img")).toBeNull();

    expect(screen.getByLabelText("lỗi")).toBeTruthy();
    expect(screen.getByText(/KeyError: 'Doanh thu'/)).toBeTruthy();
  });

  it("đặt lại trạng thái Hiện tất cả Skill khi đóng menu Chọn Skill", async () => {
    vi.spyOn(api, "skills").mockResolvedValue([
      { name: "data-analyst", title: "Phân tích dữ liệu", description: "Phân tích Excel", kinds: ["xlsx"] },
      { name: "business-report", title: "Báo cáo kinh doanh", description: "Báo cáo Word", kinds: ["docx"] },
    ]);
    render(<ChatPanel {...base} activeFileKind="xlsx" items={[]} onSend={() => {}} />);
    await vi.waitFor(() => expect(api.skills).toHaveBeenCalled());
    const textarea = screen.getByLabelText("Yêu cầu");

    fireEvent.change(textarea, { target: { value: "/" } });
    await screen.findByRole("option", { name: /Phân tích dữ liệu/ });
    expect(screen.queryByRole("option", { name: /Báo cáo kinh doanh/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Hiện tất cả/ }));
    await screen.findByRole("option", { name: /Báo cáo kinh doanh/ });

    fireEvent.keyDown(textarea, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "Chọn Skill" })).toBeNull();

    fireEvent.change(textarea, { target: { value: "" } });
    fireEvent.change(textarea, { target: { value: "/" } });
    await screen.findByRole("option", { name: /Phân tích dữ liệu/ });
    expect(screen.queryByRole("option", { name: /Báo cáo kinh doanh/ })).toBeNull();
  });

});
