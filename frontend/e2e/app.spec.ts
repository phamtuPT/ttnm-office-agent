import { expect, type Page, test } from "@playwright/test";
import { createServer } from "node:http";
import * as XLSX from "xlsx";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("office-agent:language") === null)
      localStorage.setItem("office-agent:language", JSON.stringify("vi"));
  });
});

// Luồng chính của người dùng trên ứng dụng thật (backend dùng trợ lý giả: "tạo bảng", "hoàn tác").

test("workspace chỉnh quyền bằng menu trên từng dòng", async ({ page }) => {
  const workspace = { id: "workspace-test", display_name: "Báo cáo", connected: true };
  const session = { id: "workspace-session", title: "Báo cáo", workspace_id: workspace.id, workspace_connected: true,
    workspace_file: null as string | null,
    kind: null, files: [], message_count: 0, updated_at: "2026-11-20T08:00:00Z" };
  const rules = new Map<string, string[]>();
  let pickerOpens = 0;
  let reconnects = 0;
  let removed = false;
  await page.route("**/api/workspaces/capability", (route) => route.fulfill({ json: { enabled: true } }));
  await page.route("**/api/workspaces", (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { workspaces: pickerOpens < 3 || removed ? [] : [workspace] } });
    if (++pickerOpens === 1) return route.fulfill({ status: 204 });
    if (pickerOpens === 2) return route.fulfill({ status: 409, json: { detail: "Không mở được thư mục cục bộ trên ổ NTFS" } });
    return route.fulfill({ json: workspace });
  });
  await page.route(`**/api/workspaces/${workspace.id}/connection`, (route) => {
    reconnects++;
    workspace.connected = true;
    return route.fulfill({ json: workspace });
  });
  await page.route(`**/api/workspaces/${workspace.id}`, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    removed = true;
    return route.fulfill({ status: 204 });
  });
  await page.route("**/api/sessions", (route) => route.request().method() === "POST"
    ? route.fulfill({ json: session }) : route.fulfill({ json: [session] }));
  await page.route(`**/api/sessions/${session.id}`, (route) => route.fulfill({ json: session }));
  await page.route(`**/api/sessions/${session.id}/*`, (route) => route.fulfill({ json: [] }));
  await page.routeWebSocket(`**/ws/sessions/${session.id}`, () => {});
  const entry = (path: string, directory = false) => ({ relative_path: path, directory, kind: directory ? "folder" : "docx",
    permissions: { read: !rules.get(path)?.includes("read"), edit: true, delete: true, create: true }, rule_paths: [] });
  await page.route(`**/api/workspaces/${workspace.id}/entries?*`, (route) => {
    const directory = new URL(route.request().url()).searchParams.get("directory");
    return route.fulfill({ json: { ...workspace, next_cursor: null, entries: directory === "reports"
      ? [entry("reports/budget.docx")] : [entry("reports", true), entry("notes.docx")] } });
  });
  await page.route(`**/api/workspaces/${workspace.id}/file-rules*`, async (route) => {
    if (route.request().method() === "PUT") {
      const body = route.request().postDataJSON();
      rules.set(body.relative_path, body.denied);
      await route.fulfill({ json: { ok: true } });
    } else {
      await route.fulfill({ json: { rules: [...rules].map(([path, denied]) => ({ path, denied })), next_cursor: null } });
    }
  });
  await page.route(`**/api/workspaces/${workspace.id}/file-rules/effective?*`, (route) => {
    const path = new URL(route.request().url()).searchParams.get("path") ?? "";
    return route.fulfill({ json: { denied: rules.get(path) ?? [],
      inherited_denied: path.startsWith("reports/") ? rules.get("reports") ?? [] : [] } });
  });

  await page.goto("/");
  const picker = page.getByRole("dialog", { name: "Nơi làm việc" });
  await expect(picker).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Yêu cầu" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Trang chủ", exact: true })).toHaveCount(0);
  await expect.poll(() => page.locator(".app").evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return x === 0 && y === 0 && width === innerWidth && height === innerHeight;
  })).toBe(true);
  const create = picker.getByRole("button", { name: "Tạo nơi làm việc mới" });
  await create.click();
  await expect(create).toBeEnabled();
  await expect(picker).toBeVisible();
  await create.click();
  await expect(picker.getByRole("alert")).toHaveText("Không mở được thư mục cục bộ trên ổ NTFS");
  await create.click();
  await expect(page).toHaveURL(/\/permissions$/);
  await expect(page.getByRole("heading", { name: "Quyền của agent", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Quyền của agent với notes.docx" }).click();
  await expect(page.getByRole("dialog", { name: "Quyền của agent" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Thêm quyền theo đường dẫn" })).toHaveCount(0);
  const controls = page.getByRole("group", { name: "Quyền của agent" });
  await expect(controls.getByRole("checkbox")).toHaveCount(3);
  await expect(controls.getByRole("checkbox", { name: "Tạo", exact: true })).toHaveCount(0);
  await controls.getByRole("checkbox", { name: "Xem", exact: true }).click();
  await expect(page.getByText("Chặn xem", { exact: true })).toBeVisible();
  expect(rules.get("notes.docx")).toEqual(["read"]);
  await page.keyboard.press("Escape");
  await expect(controls).toBeHidden();
  const folder = page.getByRole("button", { name: "reports", exact: true });
  await expect(folder).toHaveAttribute("aria-expanded", "false");
  await folder.click();
  await expect(page.getByText("budget.docx", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Quyền của agent với reports", exact: true }).click();
  await expect(controls.getByRole("checkbox")).toHaveCount(4);
  const createRight = controls.getByRole("checkbox", { name: "Tạo", exact: true });
  await controls.getByText("Tạo", { exact: true }).click();
  await expect(createRight).not.toBeChecked();
  const readRight = controls.getByRole("checkbox", { name: "Xem", exact: true });
  await readRight.click();
  await expect(readRight).not.toBeChecked();
  expect(rules.get("reports")).toEqual(["create", "read"]);
  await page.getByRole("heading", { name: "Quyền của agent", exact: true }).click();
  await expect(controls).toBeHidden();
  await page.getByRole("button", { name: "Quyền của agent với reports/budget.docx", exact: true }).click();
  await expect(controls.getByRole("checkbox", { name: "Xem", exact: true })).toBeDisabled();
  await expect(controls.getByRole("checkbox", { name: "Xem", exact: true })).not.toBeChecked();
  await expect(controls.getByRole("checkbox", { name: "Sửa", exact: true })).toBeEnabled();
  await folder.click();
  await expect(page.getByText("budget.docx", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Quay lại workspace", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  const details = page.getByText("0 tệp · 0 yêu cầu", { exact: true });
  await page.setViewportSize({ width: 1366, height: 680 });
  await expect(details).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 560 });
  await details.scrollIntoViewIfNeeded();
  await expect(details).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1366, height: 680 });
  await page.getByRole("button", { name: "Mở tệp có sẵn trong workspace" }).click();
  const send = page.getByRole("button", { name: "Gửi", exact: true });
  for (const size of [{ width: 1366, height: 560 }, { width: 390, height: 740 }]) {
    await page.setViewportSize(size);
    if (size.width < 1100) await page.getByRole("button", { name: "Trợ lý", exact: true }).click();
    await send.scrollIntoViewIfNeeded();
    await expect(send).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("link", { name: "Office Agent — workspace cục bộ" }).click();
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  const tab = page.getByRole("navigation", { name: "Nơi làm việc đang mở" }).getByRole("link", { name: "Báo cáo" });
  await expect(tab).toHaveCount(1);
  await page.getByRole("button", { name: "Quyền hạn agent", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Quyền của agent", exact: true })).toBeVisible();
  await tab.click();
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  session.workspace_file = "notes.docx";
  await page.route(`**/api/workspaces/${workspace.id}/preview?path=notes.docx`, (route) =>
    route.fulfill({ json: { kind: "docx", revision: "123456abcdef", outline: { paragraphs: [{ index: 0, text: "Nội dung phiên" }] } } }));
  await page.route(`**/api/workspaces/${workspace.id}/manual-canvas?*`, (route) =>
    route.fulfill({ json: { revision: "123456abcdef", add: true,
      margins: { top: 1, bottom: 1, left: 1, right: 1 },
      items: [{ id: 0, text: "Nội dung phiên", editable: true, style: "Normal" }] } }));
  await page.locator(".session-open").filter({ hasText: "Báo cáo" }).click();
  const preview = page.getByRole("region", { name: "Xem trước tệp" });
  const documentTab = page.getByRole("button", { name: "notes.docx", exact: true });
  await expect(documentTab).toBeVisible();
  await page.getByRole("button", { name: "Đóng tab notes.docx", exact: true }).click();
  const closePrompt = page.getByRole("dialog", { name: "Lưu trước khi đóng?" });
  await expect(closePrompt.getByRole("button", { name: "Không lưu", exact: true })).toBeVisible();
  await closePrompt.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(documentTab).toBeVisible();
  await expect(preview.getByRole("textbox", { name: "Đoạn 1" })).toHaveValue("Nội dung phiên");
  const tools = preview.locator("header");
  const formatting = tools.getByRole("group", { name: "Định dạng tài liệu" });
  await expect(formatting.getByRole("combobox", { name: "Căn đoạn" })).toBeVisible();
  await expect(formatting.getByRole("spinbutton", { name: "Lề trên (inch)" })).toBeHidden();
  const layout = formatting.getByRole("button", { name: "Bố cục" });
  await layout.click();
  await expect(formatting.getByRole("spinbutton", { name: "Lề trên (inch)" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(layout).toBeFocused();
  await expect(tools.getByRole("button", { name: "Duyệt tệp trong workspace" })).toBeVisible();
  await expect(page.getByText("Thư mục gốc", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Duyệt tệp trong workspace" }).click();
  await expect(page.getByText("Thư mục gốc", { exact: true })).toBeVisible();
  for (const name of ["Tải tệp Office", "Làm mới", "Ngắt kết nối"]) {
    await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
  }
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([]), "Sheet 1");
  let revision = "123456abcdef";
  await page.route(`**/api/workspaces/${workspace.id}/preview?path=sheet.xlsx`, (route) =>
    route.fulfill({ json: { kind: "xlsx", revision, outline: { sheets: [{ name: "Sheet 1" }] } } }));
  await page.route(`**/api/workspaces/${workspace.id}/content?path=sheet.xlsx*`, (route) =>
    route.fulfill({ body: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) }));
  await page.route(`**/api/workspaces/${workspace.id}/cells`, (route) => {
    expect(route.request().postDataJSON()).toEqual({
      path: "sheet.xlsx", revision, sheet: "Sheet 1", cells: [{ ref: "A1", value: "42" }],
    });
    XLSX.utils.sheet_add_aoa(book.Sheets["Sheet 1"], [[42]]);
    revision = "234567abcdef";
    return route.fulfill({ json: { ok: true } });
  });
  session.workspace_file = "sheet.xlsx";
  await page.reload();
  const grid = page.getByRole("grid");
  await expect(grid.getByRole("columnheader", { name: "A", exact: true })).toBeVisible();
  const a1 = grid.locator("#xl-A1");
  await a1.click();
  await grid.press("F2");
  const editor = a1.locator("input");
  await expect(editor).toBeVisible({ timeout: 5000 });
  await editor.fill("42");
  await editor.press("Enter");
  await expect(a1).toHaveText("42");
  expect(pickerOpens).toBe(3);
  session.workspace_connected = false;
  await page.reload();
  await expect(page.getByRole("heading", { name: "Quyền của agent", exact: true })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Yêu cầu" })).toHaveCount(0);
  expect(pickerOpens).toBe(3);
  workspace.connected = false;
  await page.goto("/?reconnect-workspace");
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  expect(reconnects).toBeGreaterThan(0);
  expect(pickerOpens).toBe(3);
  await expect(page.getByRole("textbox", { name: "Tìm phiên hoặc tệp" })).toHaveCount(0);
  const choose = picker.getByRole("button", { name: "Chọn nơi làm việc", exact: true });
  const saved = picker.getByRole("button", { name: "Báo cáo", exact: true });
  const plus = page.getByRole("button", { name: "Thêm nơi làm việc" });
  await plus.click();
  await expect(picker.getByRole("heading")).toHaveCSS("text-align", "center");
  await expect(picker.getByRole("button", { name: "Hủy", exact: true })).toHaveCount(0);
  await choose.click();
  await expect(saved).toHaveCount(0);
  await page.mouse.click(5, 5);
  await expect(picker).toBeHidden();
  await expect(plus).toBeFocused();
  await page.getByRole("button", { name: "Đóng nơi làm việc Báo cáo" }).click();
  await expect(picker).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(picker).toBeHidden();
  await plus.click();
  await expect(picker).toBeVisible();
  await page.reload();
  await expect(picker).toBeVisible();
  await choose.click();
  await saved.click();
  await expect(tab).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  expect(pickerOpens).toBe(3);
  await page.getByRole("button", { name: "Đóng nơi làm việc Báo cáo" }).click();
  await choose.click();
  const remove = picker.getByRole("button", { name: "Gỡ nơi làm việc Báo cáo" });
  const confirmation = page.getByRole("dialog", { name: "Gỡ nơi làm việc?" });
  await remove.click();
  await expect(confirmation.getByText("Gỡ “Báo cáo” khỏi danh sách nơi làm việc?")).toBeVisible();
  await confirmation.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(remove).toBeFocused();
  expect(removed).toBe(false);
  await remove.click();
  await confirmation.getByRole("button", { name: "Gỡ khỏi danh sách", exact: true }).click();
  await expect(picker.getByText("Không có nơi làm việc nào để mở.")).toBeVisible();
  await page.reload();
  await choose.click();
  await expect(saved).toHaveCount(0);
});

test("Cài đặt mở giao diện, Skill và phiếu SUS", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Cài đặt", exact: true });
  const provider = page.getByTitle("Đổi mô hình AI", { exact: true });
  await expect(provider).toContainText("Nhà cung cấp");
  await provider.click();
  const models = page.getByRole("dialog", { name: "Cài đặt mô hình AI" });
  await expect(models.getByRole("radio", { name: /Google Gemini/ })).toBeVisible();
  await expect(models.getByRole("button", { name: /^(Skill|MCP)$/ })).toHaveCount(0);
  await models.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(page.getByRole("link", { name: /Phiếu đánh giá trải nghiệm/ })).toHaveCount(0);
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  const quickTheme = page.getByRole("button", { name: "Chuyển giao diện tối", exact: true });
  await quickTheme.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Chuyển giao diện sáng", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await trigger.click();
  await page.getByRole("button", { name: "Giao diện", exact: true }).click();
  const appearance = page.getByRole("dialog", { name: "Giao diện" });
  await appearance.getByRole("button", { name: "Tối", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Escape");
  await trigger.click();
  await page.getByRole("button", { name: "Skill", exact: true }).click();
  const skills = page.getByRole("dialog", { name: "Cài đặt Skill" });
  await expect(skills.getByText("Rà soát văn bản", { exact: true })).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await skills.getByRole("button", { name: "Chọn file", exact: true }).click();
  await (await chooser).setFiles({ name: "SKILL.md", mimeType: "text/markdown", buffer: Buffer.from("---\nname: bien-ban\ndescription: Soạn biên bản\n---\nDùng mẫu A.") });
  await expect(skills.getByRole("button", { name: "Lưu Skill" })).toBeVisible();
  await skills.getByRole("button", { name: "Đóng", exact: true }).click();
  await trigger.click();
  await page.getByRole("link", { name: /Phiếu đánh giá trải nghiệm/ }).click();
  await expect(page.getByRole("heading", { name: "Phiếu đánh giá trải nghiệm" })).toBeVisible();
});

async function newSession(page: Page, kind: "Bảng tính" | "Tài liệu" | "Bản trình chiếu", openChat = true) {
  await page.goto("/");
  await page.getByRole("button", { name: new RegExp(`^${kind} — tạo mới`) }).click();
  await expect(page).toHaveURL(/#\/s\/[0-9a-f]{32}$/);
  if (openChat) await expect(page.getByRole("textbox", { name: "Yêu cầu" })).toBeVisible();
}

test("màn hẹp giữ bản nháp và ảnh khi đổi giữa tài liệu và trợ lý", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await newSession(page, "Bảng tính", false);
  const assistant = page.getByRole("button", { name: "Trợ lý", exact: true });
  const document = page.getByRole("button", { name: "Tài liệu", exact: true });
  await expect(assistant).toBeVisible({ timeout: 3000 });
  await assistant.click();
  const request = page.getByRole("textbox", { name: "Yêu cầu" });
  await request.fill("Bản nháp");
  await page.locator('.composer input[type="file"]').setInputFiles({
    name: "minh-hoa.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1sAAAAASUVORK5CYII=", "base64"),
  });
  await document.click();
  await expect(request).toBeHidden();
  await expect(page.getByRole("grid")).toBeVisible();
  await assistant.click();
  await expect(request).toHaveValue("Bản nháp");
  await expect(page.getByText("minh-hoa.png")).toBeVisible();
  await expect(page.getByRole("button", { name: "Đính kèm ảnh" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Gửi", exact: true })).toBeInViewport();
});

async function ask(page: Page, text: string) {
  const box = page.getByRole("textbox", { name: "Yêu cầu" });
  await box.fill(text);
  await expect(page.getByRole("button", { name: "Gửi", exact: true })).toBeEnabled();
  await box.press("Enter");
}

test("giao việc cho trợ lý: kế hoạch nhiều bước, bảng có công thức, biểu đồ gốc", async ({ page }) => {
  await newSession(page, "Bảng tính");
  await ask(page, "tạo bảng doanh thu 12 tháng");

  await expect(page.getByText(/① Tạo bảng/)).toBeVisible(); // kế hoạch nhiều bước
  await expect(page.getByText(/\(mock\) Đã tạo mock-doanh-thu/)).toBeVisible();
  await expect(page.getByRole("button", { name: /mock-doanh-thu/ }).first()).toBeVisible();

  // Lưới hiện KẾT QUẢ công thức =SUM(B2:B13), công thức gốc nằm trên thanh công thức
  const grid = page.getByRole("grid");
  await expect(grid.getByRole("gridcell", { name: "1980" })).toBeVisible();
  await grid.getByRole("gridcell", { name: "1980" }).click();
  await expect(page.getByLabel("Thanh công thức")).toContainText("=SUM(B2:B13)");

  // Biểu đồ gốc gắn với vùng ô được vẽ lại trong khung xem trước
  await expect(page.getByLabel("Biểu đồ trong sheet")).toContainText("Doanh thu theo tháng");
});

test("sửa ô trực tiếp bằng bàn phím: gõ, Enter lưu, công thức tự tính, Delete xoá", async ({ page }) => {
  await newSession(page, "Bảng tính");
  const grid = page.getByRole("grid");
  await grid.locator("#xl-A1").click();
  await page.keyboard.type("Doanh thu");
  await page.keyboard.press("Enter");
  await expect(grid.locator("#xl-A1")).toHaveText("Doanh thu");
  await expect(page.getByLabel("Ô đang chọn", { exact: true })).toHaveText("A2");

  await page.keyboard.type("=LEN(A1)*2");
  await page.keyboard.press("Enter");
  await expect(grid.locator("#xl-A2")).toHaveText("18");

  // Mỗi lần sửa là một phiên bản; Hoàn tác trên tệp trả lại phiên bản trước
  await expect(page.locator(".file-tab.active")).toContainText("v3");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Delete");
  await expect(grid.locator("#xl-A2")).toHaveText("");
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  await expect(grid.locator("#xl-A2")).toHaveText("18");
});

test("tab phiên trên thanh cửa sổ, phiên gần đây ở trang chủ, xoá phiên có xác nhận", async ({ page }) => {
  await newSession(page, "Tài liệu");
  const tabs = page.getByRole("navigation", { name: "Trang đang mở" });
  await expect(tabs.getByRole("link", { name: /Tài liệu mới/ })).toHaveAttribute("aria-current", "page");

  await page.getByRole("link", { name: "Office Agent — trang chủ" }).click();
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  const card = page.getByRole("button", { name: /Xoá phiên Tài liệu mới/ }).first();
  await expect(card).toBeVisible();
  const before = await page.getByRole("button", { name: /^Xoá phiên/ }).count();
  await card.click();
  await page.getByRole("button", { name: /Xoá vĩnh viễn/ }).click();
  await expect(page.getByRole("button", { name: /^Xoá phiên/ })).toHaveCount(before - 1);
});

test("trợ lý trả lời bằng Markdown, không còn ký hiệu ** thô", async ({ page }) => {
  await newSession(page, "Bản trình chiếu");
  await ask(page, "xin chào");
  const reply = page.getByText(/\(mock\) Bạn vừa nói/);
  await expect(reply).toBeVisible();
  await expect(reply).not.toContainText("**");
});

test("lệnh nhanh Word tạo đề xuất, duyệt từng đoạn và hoàn tác", async ({ page }) => {
  await newSession(page, "Tài liệu");
  await ask(page, "tạo tài liệu demo");
  const paragraph = page.locator("#word-paragraph-0");
  await page.getByRole("button", { name: "Dàn ý", exact: true }).click();
  await expect(paragraph).toContainText("Nhóm chúng tôi");
  await paragraph.focus();
  await paragraph.press("Enter");
  await page.getByRole("button", { name: "Rút gọn", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Yêu cầu" })).toHaveValue(/Đề xuất rút gọn/);
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  await expect(page.getByText("(mock) Đã tạo đề xuất. Bấm Duyệt đề xuất để xem.")).toBeVisible();
  await page.getByRole("button", { name: "Duyệt đề xuất", exact: true }).click();
  await expect(page.getByRole("region", { name: "Đề xuất sửa" })).toContainText("Nhóm đã hoàn thành báo cáo.");
  await page.getByRole("button", { name: "Chấp nhận", exact: true }).click();
  await expect(page.getByText("Không có đề xuất đang chờ duyệt.")).toBeVisible();
  await page.getByRole("button", { name: "Hoàn tác", exact: true }).click();
  await expect(page.getByRole("button", { name: "Từ chối", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Từ chối", exact: true }).click();
  await expect(paragraph).toContainText("Nhóm chúng tôi");

  await ask(page, "đọc tài liệu demo");
  const source = page.getByRole("button", { name: /\.docx · Đoạn 1/ });
  await expect(source).toBeVisible();
  await page.getByRole("button", { name: "Bản in", exact: true }).click();
  await expect(paragraph).toHaveCount(0);
  await source.click();
  await expect(paragraph).toHaveClass(/source-target/);
});

test("nguồn Excel mở đúng ô và còn hoạt động sau khi tải lại", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await newSession(page, "Bảng tính", false);
  const assistant = page.getByRole("button", { name: "Trợ lý", exact: true });
  await assistant.click();
  await ask(page, "tạo bảng doanh thu 12 tháng");
  await page.getByRole("button", { name: "Tài liệu", exact: true }).click();
  const cell = page.locator("#xl-B14");
  await expect(cell).toHaveText("1980");
  await cell.click();
  await page.getByRole("button", { name: "Giải thích công thức", exact: true }).click();
  await page.getByRole("button", { name: "Gửi", exact: true }).click();
  const source = page.getByRole("button", { name: /Doanh thu · B14/ });
  await source.click();
  await expect(cell).toHaveClass(/source-target/);
  await page.reload();
  await assistant.click();
  await source.click();
  await expect(cell).toHaveClass(/source-target/);
});

test("kết nối lại hội thoại và giữ yêu cầu đang soạn", async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (String(url).includes("/ws/sessions/")) {
          window.addEventListener("test-disconnect-chat", () => {
            if (this.readyState === Native.OPEN) this.close();
          }, { once: true });
        }
      }
    };
  });
  await newSession(page, "Bảng tính");
  const box = page.getByRole("textbox", { name: "Yêu cầu" });
  const send = page.getByRole("button", { name: "Gửi", exact: true });
  await box.fill("Thêm chữ A vào đây");
  await expect(send).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event("test-disconnect-chat")));
  await expect(send).toBeDisabled();
  await expect(box).toHaveValue("Thêm chữ A vào đây");
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page.locator(".msg.model").getByText(/Thêm chữ A vào đây/)).toBeVisible();
});

test("lấy danh sách model từ cấu hình chưa lưu rồi chọn model chính và phụ", async ({ page }) => {
  const server = createServer((req, res) => {
    if (req.url !== "/v1/models") { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ data: [{ id: "qwen3:4b" }, { id: "gemma3:1b" }] }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Thiếu cổng Ollama thử nghiệm");
    await page.goto("/");
    await page.getByTitle("Đổi mô hình AI", { exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Cài đặt mô hình AI" });
    await dialog.getByRole("radio", { name: /Ollama/ }).check();
    const mainModel = dialog.getByRole("combobox", { name: "Model chính" });
    const liteModel = dialog.getByRole("combobox", { name: /Model phụ/ });
    await expect(mainModel).toBeDisabled();
    await expect(dialog.getByRole("textbox", { name: /Model chính|Model phụ/ })).toHaveCount(0);
    const ollama = dialog.getByLabel("Địa chỉ Ollama");
    await ollama.fill(`http://127.0.0.1:${addr.port}/sai`);
    await dialog.getByRole("button", { name: "Lấy danh sách model" }).click();
    await expect(dialog.getByRole("alert")).toContainText("HTTP 404");
    await ollama.fill(`http://127.0.0.1:${addr.port}/v1`);
    await dialog.getByRole("button", { name: "Lấy danh sách model" }).click();
    await expect(dialog.getByRole("status")).toContainText("Có 2 model");
    await mainModel.selectOption("qwen3:4b");
    await liteModel.selectOption("gemma3:1b");
    await expect(mainModel).toHaveValue("qwen3:4b");
    await expect(liteModel).toHaveValue("gemma3:1b");
    await dialog.getByRole("button", { name: "Hủy" }).click();
    expect((await (await page.request.get("/api/settings")).json()).provider).toBe("mock");
  } finally {
    server.close();
  }
});

test("lưu nhà cung cấp tùy chỉnh và chat qua Base URL đã lưu", async ({ page }) => {
  let classifications = 0;
  const prompts: string[] = [];
  const server = createServer(async (req, res) => {
    if (req.headers.authorization !== "Bearer test-key") { res.writeHead(401).end(); return; }
    if (req.url === "/v1/models") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "custom-main" }, { id: "custom-lite" }] }));
    } else if (req.method === "POST" && req.url === "/v1/chat/completions") {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (!body.stream) {
        const classify = body.messages[0].content.includes("NO_SKILL");
        if (classify) classifications++;
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: classify ? "ra-soat-van-ban" : "Phiên thử" } }] }));
        return;
      }
      prompts.push(body.messages.find((message: { role: string }) => message.role === "system")?.content ?? "");
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.end('data: {"choices":[{"index":0,"delta":{"content":"Phản hồi tùy chỉnh"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Thiếu cổng thử nghiệm");
    await newSession(page, "Tài liệu");
    const settings = page.getByTitle("Đổi mô hình AI", { exact: true });
    await settings.click();
    const dialog = page.getByRole("dialog", { name: "Cài đặt mô hình AI" });
    await dialog.getByRole("radio", { name: /Tùy chỉnh/ }).check();
    await dialog.getByLabel("Tên nhà cung cấp").fill("AI nội bộ");
    await dialog.getByLabel("Base URL").fill(`http://127.0.0.1:${addr.port}/v1`);
    await dialog.getByLabel(/Khoá API/).fill("test-key");
    await dialog.getByRole("button", { name: "Lấy danh sách model" }).click();
    await dialog.getByLabel("Model chính").selectOption("custom-main");
    await dialog.getByLabel(/Model phụ/).selectOption("custom-lite");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(settings).toContainText("AI nội bộ");
    await page.getByRole("button", { name: "Cài đặt", exact: true }).click();
    await page.getByRole("button", { name: "Cá nhân hóa", exact: true }).click();
    const personalization = page.getByRole("dialog", { name: "Cá nhân hóa" });
    await personalization.getByLabel("Phong cách và giọng điệu").selectOption("professional");
    await personalization.getByLabel("Biểu tượng cảm xúc").selectOption("less");
    await page.keyboard.press("Escape");
    await ask(page, "Rà soát văn bản");
    await expect(page.getByText("Tự chọn Skill: Rà soát văn bản")).toBeVisible();
    await expect(page.locator(".msg.model").getByText("Phản hồi tùy chỉnh")).toBeVisible();
    await page.getByRole("textbox", { name: "Yêu cầu" }).fill("/");
    await page.getByRole("option", { name: /Rà soát văn bản/ }).click();
    await ask(page, "Rà soát bằng Skill tôi đã chọn");
    await expect(page.locator(".msg.model").getByText("Phản hồi tùy chỉnh")).toHaveCount(2);
    expect(classifications).toBe(1);
    expect(prompts).toHaveLength(2);
    for (const prompt of prompts) {
      expect(prompt).toContain("Dùng giọng điệu chuyên nghiệp, lịch sự.");
      expect(prompt).toContain("Hạn chế dùng emoji");
    }
  } finally {
    await page.request.put("/api/settings", { data: { provider: "mock", api_keys: { custom: "" } } });
    server.close();
  }
});
