import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as XLSX from "xlsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readRange } from "../components/ChartView";
import { loadTheme } from "../theme";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("VoiceButton", () => {
  afterEach(() => {
    vi.resetModules();
  });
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

  it("tô sáng cú pháp Python trong ConfirmDialog và ẩn nút chuyển Sáng/Tối ngoài TopBar", async () => {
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
    const onOpenSettings = vi.fn();
    render(
      <TopBar
        bar={{
          settings: null,
          onOpenSettings,
        }}
        activeId={null}
      />,
    );
    expect(screen.queryByRole("button", { name: /Chuyển giao diện/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cài đặt" }));
    fireEvent.click(screen.getByRole("button", { name: "Giao diện" }));
    expect(onOpenSettings).toHaveBeenCalledWith("appearance");
  });

  it("click 2 lần vào tab workspace để đổi tên bằng Enter hoặc hủy bằng Escape", async () => {
    const { TopBar } = await import("../components/TopBar");
    const onRenameWorkspace = vi.fn().mockResolvedValue(undefined);
    render(
      <TopBar
        bar={{
          settings: null,
          onOpenSettings: () => {},
          workspaceEnabled: true,
          workspaces: [{ id: "w1", display_name: "Workspace 1", connected: true }],
          onRenameWorkspace,
        }}
        activeId={null}
        workspaceId="w1"
      />,
    );

    const tabLink = screen.getByRole("link", { name: "Workspace 1" });
    fireEvent.doubleClick(tabLink);
    const escInput = screen.getByRole("textbox", { name: "Đổi tên nơi làm việc" }) as HTMLInputElement;
    fireEvent.change(escInput, { target: { value: "Bị hủy" } });
    fireEvent.keyDown(escInput, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Đổi tên nơi làm việc" })).toBeNull();
    expect(onRenameWorkspace).not.toHaveBeenCalled();

    fireEvent.doubleClick(screen.getByRole("link", { name: "Workspace 1" }));
    const input = screen.getByRole("textbox", { name: "Đổi tên nơi làm việc" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "  Dự án Q4  " } });
    await act(async () => {
      fireEvent.submit(input.closest("form")!);
    });
    expect(onRenameWorkspace).toHaveBeenCalledWith("w1", "Dự án Q4");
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

  it("WorkspacePage hiển thị icon Robot tĩnh và cho phép kéo cạnh trái co giãn khung Trợ lý có giới hạn", async () => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    localStorage.removeItem("office-agent:assistant-width");
    localStorage.removeItem("office-agent:assistant-collapsed");
    vi.stubGlobal("WebSocket", class { close() {} send() {} });
    const { api } = await import("../api");
    vi.spyOn(api, "getSession").mockResolvedValue({
      id: "s1",
      title: "Phiên thử nghiệm",
      created_at: "2026-11-26T00:00:00Z",
      updated_at: "2026-11-26T00:00:00Z",
      kind: null,
      files: [],
      message_count: 0,
      messages: [],
    } as any);
    vi.spyOn(api, "listFiles").mockResolvedValue([]);
    vi.spyOn(api, "messages").mockResolvedValue([]);
    vi.spyOn(api, "skills").mockResolvedValue([]);

    const { WorkspacePage } = await import("../pages/WorkspacePage");
    const { container } = render(
      <WorkspacePage
        sessionId="s1"
        bar={{ settings: null, onOpenSettings: () => {} }}
        onError={() => {}}
      />,
    );

    const main = await screen.findByLabelText("Trợ lý");
    expect(main).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Ẩn trợ lý|Mở trợ lý|Đổi tên phiên/ })).toBeNull();
    const botIcon = container.querySelector(".assistant-head .assistant-icon svg.lucide-bot");
    expect(botIcon).toBeTruthy();
    expect(botIcon?.closest("button")).toBeNull();

    const sessionMain = container.querySelector(".session-main") as HTMLElement;
    vi.spyOn(sessionMain, "getBoundingClientRect").mockReturnValue({
      left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800, x: 0, y: 0, toJSON: () => {},
    });

    const separator = screen.getByRole("separator", { name: "Kéo để thay đổi chiều rộng khung Trợ lý" });
    fireEvent.pointerDown(separator, { button: 0, clientX: 840 });
    fireEvent(window, new MouseEvent("pointermove", { clientX: 700 }) as any);
    expect(sessionMain.style.getPropertyValue("--assistant-width")).toBe("500px");

    fireEvent(window, new MouseEvent("pointermove", { clientX: 100 }) as any);
    expect(sessionMain.style.getPropertyValue("--assistant-width")).toBe("720px");

    fireEvent(window, new MouseEvent("pointermove", { clientX: 980 }) as any);
    expect(sessionMain.style.getPropertyValue("--assistant-width")).toBe("280px");
    expect(sessionMain.getAttribute("data-assistant-collapsed")).toBeNull();

    fireEvent(window, new MouseEvent("pointermove", { clientX: 1150 }) as any);
    expect(sessionMain.getAttribute("data-assistant-collapsed")).toBe("true");

    fireEvent(window, new MouseEvent("pointermove", { clientX: 900 }) as any);
    expect(sessionMain.getAttribute("data-assistant-collapsed")).toBeNull();
    expect(sessionMain.style.getPropertyValue("--assistant-width")).toBe("300px");

    fireEvent(window, new MouseEvent("pointerup"));
    expect(sessionMain.getAttribute("data-resizing")).toBeNull();
  }, 15000);

  it("SettingsDialog ẩn mô tả thừa của nhà cung cấp và hiển thị đầy đủ tùy chỉnh model", async () => {
    const { api } = await import("../api");
    const empty = { agent: "", lite: "", fallback: "", stt: "" };
    vi.spyOn(api, "getSettings").mockResolvedValue({
      provider: "ollama",
      models: {
        mock: { ...empty, agent: "mock" },
        gemini: empty,
        openai: empty,
        ollama: empty,
        custom: empty,
      },
      ollama_base_url: "http://localhost:11434/v1",
      custom_name: "",
      custom_base_url: "",
      pii_masking: true,
      has_key: { gemini: false, openai: false, custom: false },
      render_available: true,
    });

    const { SettingsDialog } = await import("../components/SettingsDialog");
    render(
      <SettingsDialog section="models" onClose={() => {}} onSaved={() => {}} onError={() => {}} />,
    );

    await screen.findByText("Google Gemini");
    expect(screen.getByText("OpenAI")).toBeTruthy();
    expect(screen.getByText("Ollama")).toBeTruthy();
    expect(screen.getByText("Tùy chỉnh")).toBeTruthy();
    expect(screen.queryByText(/Đám mây|dữ liệu không rời máy|tương thích với OpenAI/)).toBeNull();
    expect(screen.getByLabelText("Model chính")).toBeTruthy();
    expect(screen.getByLabelText("Model phụ (đặt tên phiên…)")).toBeTruthy();
  });

  it("WorkspaceFiles Lịch sử hiển thị trạng thái tài liệu tại mốc thời gian được chọn", async () => {
    const { api } = await import("../api");
    const { WorkspaceFiles } = await import("../components/WorkspaceFiles");
    const fetchMock = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    vi.spyOn(api, "workspaceEntries").mockResolvedValue({
      id: "w1",
      display_name: "WS",
      connected: true,
      entries: [],
      next_cursor: null,
    });
    const previewSpy = vi.spyOn(api, "workspacePreview").mockImplementation(async (_id, _path, _src, snapshot) => ({
      kind: "docx",
      revision: snapshot ?? "rev-cur",
      outline: {
        paragraphs: [
          {
            index: 0,
            text: snapshot === "snap-1" ? "Nội dung mốc 1" : snapshot === "snap-2" ? "Nội dung mốc 2" : "Nội dung hiện tại",
          },
        ],
      },
    }));
    vi.spyOn(api, "workspaceHistory").mockResolvedValue({
      revision: "rev-cur",
      can_undo: true,
      can_redo: false,
      versions: [
        { id: "snap-1", timestamp: 1700000100 },
        { id: "snap-2", timestamp: 1700000000 },
      ],
    });
    vi.spyOn(api, "canvas").mockResolvedValue({
      revision: "rev-cur",
      add: true,
      margins: { top: 1, right: 1, bottom: 1, left: 1 },
      page_width: 8.5,
      items: [{ id: 0, text: "Nội dung hiện tại", editable: true, style: "Normal" }],
    });

    const { container } = render(
      <WorkspaceFiles
        id="w1"
        reload={0}
        onError={() => {}}
        source={null}
        initialFile="bao-cao.docx"
      />,
    );

    const histBtn = await screen.findByRole("button", { name: "Lịch sử" });
    await vi.waitFor(() => expect(histBtn.hasAttribute("disabled")).toBe(false));
    fireEvent.click(histBtn);

    await vi.waitFor(() => expect(previewSpy).toHaveBeenCalledWith("w1", "bao-cao.docx", undefined, "snap-1"));
    await vi.waitFor(() => expect(container.querySelector(".workspace-history-doc .docx-print")).toBeTruthy());
    expect(container.querySelector(".workspace-history-banner")).toBeNull();
    expect(screen.queryByRole("button", { name: /Đóng lịch sử|Khôi phục bản này/ })).toBeNull();

    const versionButtons = screen.getAllByRole("button").filter((b) => b.classList.contains("history-version-btn"));
    expect(versionButtons).toHaveLength(2);
    fireEvent.click(versionButtons[1]);
    await vi.waitFor(() => expect(previewSpy).toHaveBeenCalledWith("w1", "bao-cao.docx", undefined, "snap-2"));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("snapshot=snap-2")));
  });

  it("WorkspaceChooser bắt buộc chọn workspace khi không truyền onClose và đóng được khi đã có workspace", async () => {
    HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function () { this.removeAttribute("open"); };
    const { WorkspaceChooser } = await import("../components/WorkspaceChooser");

    const { rerender } = render(
      <WorkspaceChooser
        saved={[]}
        busy={false}
        error={null}
        onCreate={() => {}}
        onChoose={() => {}}
        onForget={async () => {}}
      />,
    );
    const dialog = screen.getByRole("dialog");
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(dialog.hasAttribute("open")).toBe(true);

    const onClose = vi.fn();
    rerender(
      <WorkspaceChooser
        saved={[]}
        busy={false}
        error={null}
        onCreate={() => {}}
        onChoose={() => {}}
        onForget={async () => {}}
        onClose={onClose}
      />,
    );
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});
