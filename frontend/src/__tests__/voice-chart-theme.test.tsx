import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as XLSX from "xlsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readRange } from "../components/ChartView";
import { loadTheme } from "../theme";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("VoiceButton", () => {
  it("dùng Web Speech API: chữ đang nghe hiện tạm, chữ đã chốt đưa vào ô soạn, không tự gửi", async () => {
    let instance: any;
    class FakeRecognition {
      lang = ""; interimResults = false; continuous = false;
      onresult: any; onerror: any; onend: any;
      constructor() { instance = this; }
      start() {}
      stop() { this.onend?.(); }
      abort() {}
    }
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
    const { VoiceButton } = await import("../components/VoiceButton");
    const onFinal = vi.fn();
    const onInterim = vi.fn();
    render(<VoiceButton sessionId="s" onFinal={onFinal} onInterim={onInterim} onError={() => {}} />);
    fireEvent.click(screen.getByRole("button"));
    expect(instance.lang).toBe("vi-VN");
    act(() => instance.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "tô đỏ" }], { isFinal: false })] }));
    expect(onInterim).toHaveBeenLastCalledWith("tô đỏ");
    act(() => instance.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "tô đỏ ô âm " }], { isFinal: true })] }));
    expect(onFinal).toHaveBeenCalledWith("tô đỏ ô âm");
    expect(screen.getByRole("button").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button").getAttribute("aria-pressed")).toBe("false");
  });

  it("báo lỗi dễ hiểu khi bị từ chối quyền micro", async () => {
    let instance: any;
    class FakeRecognition {
      onresult: any; onerror: any; onend: any;
      constructor() { instance = this; }
      start() {}
      stop() {}
      abort() {}
    }
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
    const { VoiceButton } = await import("../components/VoiceButton");
    const onError = vi.fn();
    render(<VoiceButton sessionId="s" onFinal={() => {}} onInterim={() => {}} onError={onError} />);
    fireEvent.click(screen.getByRole("button"));
    act(() => instance.onerror({ error: "not-allowed" }));
    expect(onError.mock.calls[0][0]).toMatch(/quyền micro/);
  });

  it("trình duyệt không có Web Speech API và không có micro → báo lỗi, gợi ý gõ", async () => {
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => Promise.reject(new Error("no")) } });
    const { VoiceButton } = await import("../components/VoiceButton");
    const onError = vi.fn();
    render(<VoiceButton sessionId="s" onFinal={() => {}} onInterim={() => {}} onError={onError} />);
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(onError.mock.calls[0][0]).toMatch(/gõ yêu cầu/);
  });

  it("bấm lại để dùng ghi âm khi dịch vụ nhận dạng của trình duyệt lỗi", async () => {
    let instance: { onerror?: (event: { error: string }) => void };
    class FakeRecognition {
      constructor() { instance = this; }
      onerror?: (event: { error: string }) => void;
      start() {}
      abort() {}
    }
    const getUserMedia = vi.fn().mockRejectedValue(new Error("no device"));
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
    vi.stubGlobal("MediaRecorder", class {});
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const { VoiceButton } = await import("../components/VoiceButton");
    const onError = vi.fn();
    render(<VoiceButton sessionId="s" onFinal={() => {}} onInterim={() => {}} onError={onError} />);
    fireEvent.click(screen.getByRole("button"));
    act(() => instance.onerror?.({ error: "network" }));
    expect(onError.mock.lastCall?.[0]).toMatch(/bấm lại/i);
    expect(getUserMedia).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button")));
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
  });
});

describe("readRange (biểu đồ SVG)", () => {
  it("đọc giá trị theo tham chiếu có tên sheet, ô công thức chưa tính → null", () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([["Tháng", "DT"], [1, 10], [2, 20]]);
    ws["B4"] = { t: "z", f: "SUM(B2:B3)" } as any;
    ws["!ref"] = "A1:B4";
    XLSX.utils.book_append_sheet(wb, ws, "Doanh thu");
    expect(readRange(wb, "'Doanh thu'!$B$2:$B$3", "x")).toEqual([10, 20]);
    expect(readRange(wb, "B2:B4", "Doanh thu")).toEqual([10, 20, null]);
    expect(readRange(wb, null, "Doanh thu")).toEqual([]);
  });
});

describe("loadTheme", () => {
  it("không lỗi khi trình duyệt chặn localStorage", () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); } });
    expect(["dark", "light"]).toContain(loadTheme());
  });
});

describe("ChartView và loadLocale", () => {
  it("mặc định tiếng Việt khi chưa lưu tùy chọn ngôn ngữ", async () => {
    localStorage.clear();
    const { loadLocale } = await import("../locale");
    expect(loadLocale()).toBe("vi");
    localStorage.setItem("office-agent:language", JSON.stringify("en"));
    expect(loadLocale()).toBe("en");
  });

  it("hiển thị loại biểu đồ tiếng Việt, chừa lề trái đủ rộng cho số hàng triệu và giữ tooltip đầy đủ", async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ["Mặt hàng", "Thành tiền"],
      ["Nồi chiên không dầu", 490000],
      ["Máy xay sinh tố", 9450000],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, "Hóa đơn");
    const { ChartView } = await import("../components/ChartView");
    const { LocaleContext } = await import("../locale");
    const { container } = render(
      <LocaleContext.Provider value="vi">
        <ChartView
          chart={{
            type: "column",
            title: "So sánh thành tiền",
            anchor: "F5",
            series: [{ name: "B1", values: "B2:B3", categories: "A2:A3" }],
          }}
          wb={wb}
          sheet="Hóa đơn"
        />
      </LocaleContext.Provider>,
    );
    expect(container.querySelector("h4")?.textContent).toContain("cột · F5");
    const tick = [...container.querySelectorAll("svg text")].find((el) => el.textContent?.includes("9.450.000"));
    expect(Number(tick?.getAttribute("x"))).toBeGreaterThanOrEqual(50);
    const titles = [...container.querySelectorAll("svg text title")].map((el) => el.textContent);
    expect(titles).toContain("Nồi chiên không dầu");
  });
});

describe("SlideViewer và ConfirmDialog", () => {
  it("không tự khóa slide 1 khi mở bài mới và hiển thị Ghi chú thuyết trình", async () => {
    const { SlideViewer } = await import("../components/SlideViewer");
    const onSlide = vi.fn();
    render(
      <SlideViewer
        slides={[
          { index: 0, id: 101, shapes: [{ text: "Mở đầu" }], notes: "Chào hội đồng" },
          { index: 1, id: 102, shapes: [{ text: "Nội dung" }], notes: "Trình bày chính" },
        ]}
        onSlide={onSlide}
      />,
    );
    expect(onSlide).not.toHaveBeenCalled();
    expect(screen.getByText("Chào hội đồng")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Slide tiếp" }));
    expect(onSlide).toHaveBeenCalledWith(1);
    expect(screen.getByText("Trình bày chính")).toBeTruthy();
  });

  it("hiện danh sách tệp sandbox có nhãn rõ ràng trong ConfirmDialog cho run_python", async () => {
    const { ConfirmDialog } = await import("../components/ConfirmDialog");
    render(
      <ConfirmDialog
        req={{ id: "r1", tool: "run_python", args: { code: "print(1)", files: ["a.xlsx", "b.csv"] } }}
        onAnswer={() => {}}
      />,
    );
    expect(screen.getByText(/Tệp cấp bản sao cho sandbox:/)).toBeTruthy();
    expect(screen.getByText("a.xlsx, b.csv")).toBeTruthy();
    expect(screen.queryByText(/"files":/)).toBeNull();
  });

  it("tô sáng cú pháp Python trong ConfirmDialog và nút chuyển giao diện nhanh trên TopBar", async () => {
    const { ConfirmDialog } = await import("../components/ConfirmDialog");
    const { container } = render(
      <ConfirmDialog
        req={{ id: "r2", tool: "run_python", args: { code: "import math\n# tinh\nprint('ok', 42)", files: [] } }}
        onAnswer={() => {}}
      />,
    );
    expect(container.querySelector(".py-kw")?.textContent).toBe("import");
    expect(container.querySelector(".py-comment")?.textContent).toBe("# tinh");
    expect(container.querySelector(".py-builtin")?.textContent).toBe("print");
    expect(container.querySelector(".py-string")?.textContent).toBe("'ok'");
    expect(container.querySelector(".py-number")?.textContent).toBe("42");

    const { TopBar } = await import("../components/TopBar");
    const onToggleTheme = vi.fn();
    render(
      <TopBar
        bar={{
          settings: null,
          onOpenSettings: () => {},
          theme: "light",
          onToggleTheme,
        }}
        activeId={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Chuyển giao diện tối" }));
    expect(onToggleTheme).toHaveBeenCalledOnce();
  });
});

describe("WordReview và WorkspaceFiles", () => {
  it("WordReview có nút đóng và WorkspaceFiles không nhân bản hay kẹt panel khi bấm Đến đoạn", async () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    const { api } = await import("../api");
    const { WordReview } = await import("../components/WordReview");
    const { WorkspaceFiles } = await import("../components/WorkspaceFiles");

    vi.spyOn(api, "workspaceSuggestions").mockResolvedValue({
      revision: "rev1",
      suggestions: [{ id: "9000", paragraph: 0, before: "Đoạn 1 gốc", after: "Đoạn 1 mới" }],
      comments: [],
    });

    const onClose = vi.fn();
    const { unmount } = render(
      <WordReview fileId="doc.docx" reloadKey={0} onLocate={() => {}} onClose={onClose} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Đóng đề xuất sửa" }));
    expect(onClose).toHaveBeenCalledOnce();
    unmount();

    vi.spyOn(api, "workspaceEntries").mockResolvedValue({
      id: "w1",
      display_name: "WS",
      connected: true,
      entries: [],
      next_cursor: null,
    });
    vi.spyOn(api, "workspacePreview").mockResolvedValue({
      kind: "docx",
      revision: "rev1",
      outline: { paragraphs: [{ index: 0, text: "Đoạn 1 gốc" }] },
    });
    vi.spyOn(api, "workspaceHistory").mockResolvedValue({
      revision: "rev1",
      can_undo: false,
      can_redo: false,
      versions: [],
    });
    vi.spyOn(api, "canvas").mockResolvedValue({
      revision: "rev1",
      add: true,
      margins: { top: 1, right: 1, bottom: 1, left: 1 },
      page_width: 8.5,
      items: [{ id: 0, text: "Đoạn 1 gốc", editable: true, style: "Normal" }],
    });

    const { container } = render(
      <WorkspaceFiles
        id="w1"
        reload={0}
        onError={() => {}}
        source={null}
        initialFile="thong-bao-nghi-le.docx"
      />,
    );

    const reviewBtn = await screen.findByRole("button", { name: "Duyệt đề xuất" });
    fireEvent.click(reviewBtn);
    await screen.findByRole("button", { name: "Đến đoạn 1" });
    expect(container.querySelectorAll(".word-review")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Đến đoạn 1" }));
    await screen.findByRole("button", { name: "Bản chỉnh sửa" });
    expect(container.querySelectorAll(".word-review")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Bản chỉnh sửa" }));
    expect(container.querySelectorAll(".word-review")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Đóng đề xuất sửa" }));
    expect(container.querySelectorAll(".word-review")).toHaveLength(0);
  });
});
