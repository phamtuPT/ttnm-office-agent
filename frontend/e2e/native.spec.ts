import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import * as XLSX from "xlsx";

function fixturePath(...parts: string[]) {
  const workspace = process.env.OFFICE_PLAYWRIGHT_WORKSPACE;
  if (!workspace) throw new Error("Missing Native workspace fixture");
  return path.join(workspace, ...parts);
}

async function openWorkspace(page: Page) {
  await page.goto("/");
  const root = page.getByRole("link", { name: "workspace", exact: true });
  const create = page.getByRole("button", { name: "Create a new workspace" });
  await expect(root.or(create).first()).toBeVisible();
  if (await root.isVisible()) await root.click();
  else await create.click();
  const back = page.getByRole("button", { name: "Back to workspace" });
  const tile = page.locator(".start-tile.xlsx");
  await expect(back.or(tile).first()).toBeVisible();
  if (await back.isVisible()) await back.click();
  await expect(tile).toBeVisible();
}

async function saveDraft(page: Page, filename: string, directory?: string) {
  await page.keyboard.press("Control+s");
  const dialog = page.getByRole("dialog", { name: "Save to workspace" });
  if (directory) await dialog.getByRole("button", { name: directory, exact: true }).click();
  await dialog.getByRole("textbox", { name: "Filename" }).fill(filename);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
}

test("WS-01 chọn, hủy và mở lại workspace lồng nhau", async ({ page }) => {
  await page.goto("/");
  const chooser = page.getByRole("dialog", { name: "Workspace", exact: true });
  const create = chooser.getByRole("button", { name: "Create a new workspace" });
  await expect(chooser).toBeVisible();
  await page.mouse.click(12, 90);
  await expect(chooser).toBeHidden();
  await expect(page.getByRole("button", { name: "Choose a workspace", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add workspace" }).click();
  await expect(chooser).toBeVisible();
  const choice = fixturePath("..", "picker.txt");
  try {
    writeFileSync(choice, "cancel");
    const cancelled = page.waitForResponse(r => r.url().endsWith("/api/workspaces") && r.request().method() === "POST");
    await create.click();
    expect((await cancelled).status()).toBe(204);
    await expect(chooser).toBeVisible();

    writeFileSync(choice, "root");
    await create.click();
    await page.getByRole("button", { name: "Back to workspace" }).click();
    await expect(page.locator(".start-tile.xlsx")).toBeVisible();
    await page.getByRole("button", { name: "Add workspace" }).click();

    writeFileSync(choice, "nested");
    await create.click();
    await page.getByRole("button", { name: "Back to workspace" }).click();
    await expect(page.getByRole("link", { name: "Subfolder", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close workspace Subfolder" }).click();
    await page.getByRole("button", { name: "Close workspace workspace" }).click();
    await chooser.getByRole("button", { name: "Choose a workspace" }).click();
    await chooser.getByRole("button", { name: "Subfolder", exact: true }).click();
    await expect(page.locator(".start-tile.xlsx")).toBeVisible();
    expect(readFileSync(fixturePath("ignored.txt"), "utf8")).toBe("fixture outside the supported formats");
  } finally {
    writeFileSync(choice, "root");
  }
});

test("FILE-01 / XLS-02 giữ vùng chọn, lưu bản nháp vào thư mục con và mở lại", async ({ page }) => {
  const file = fixturePath("Subfolder", "Native Excel.xlsx");
  const sent: { selection?: { file?: string; range?: string } }[] = [];
  page.on("websocket", ws => ws.on("framesent", ({ payload }) => {
    if (typeof payload === "string") sent.push(JSON.parse(payload));
  }));
  await openWorkspace(page);
  await page.locator(".start-tile.xlsx").click();
  const first = page.locator("#xl-B1");
  await first.click();
  await page.keyboard.type("25");
  await page.keyboard.press("Enter");
  await expect(first).toHaveText("25");
  const last = page.locator("#xl-D4");
  await last.hover();
  await page.mouse.down();
  await first.hover();
  await page.mouse.up();
  await expect(page.locator(".context-chips .chip")).toHaveText("B1:D4");
  await expect(first).toHaveAttribute("data-selection-edge", /top/);
  await expect(page.locator("#xl-C2")).not.toHaveAttribute("data-selection-edge");
  expect(existsSync(file)).toBeFalsy();
  await saveDraft(page, "Native Excel", "Subfolder");
  await expect(page.locator(".context-chips .chip")).toHaveText("B1:D4");
  const chat = page.locator(".chat");
  await chat.locator("textarea").fill("Tóm tắt dữ liệu trong vùng chọn");
  await chat.getByRole("button", { name: "Send", exact: true }).click();
  await expect(chat.locator(".msg.model")).toContainText("(mock)");
  expect(sent.some(({ selection }) => selection?.file === "Subfolder/Native Excel.xlsx" && selection.range === "B1:D4")).toBeTruthy();
  const book = XLSX.read(readFileSync(file));
  expect(book.Sheets[book.SheetNames[0]].B1.v).toBe(25);
  await page.reload();
  await expect(first).toHaveText("25");
});

test("FILE-01 / DOC-01 lưu và mở lại đoạn văn Unicode đã sửa", async ({ page }) => {
  const file = fixturePath("Native Word.docx");
  await openWorkspace(page);
  await page.locator(".start-tile.docx").click();
  const paragraph = page.locator(".direct-word textarea").first();
  const content = "Tiếng Việt trên workspace\nDòng thứ hai";
  await paragraph.fill(content);
  expect(existsSync(file)).toBeFalsy();
  await saveDraft(page, "Native Word");
  expect(readFileSync(file).subarray(0, 2).toString()).toBe("PK");
  await page.reload();
  await expect(paragraph).toHaveValue(content);
});

test("FILE-01 / PPT-01 thêm slide, lưu và gửi đúng scope slide đang mở", async ({ page }) => {
  const sent: { selection?: { slides?: number[] } }[] = [];
  page.on("websocket", ws => ws.on("framesent", ({ payload }) => {
    if (typeof payload === "string") sent.push(JSON.parse(payload));
  }));
  const file = fixturePath("Native Slides.pptx");
  await openWorkspace(page);
  await page.locator(".start-tile.pptx").click();
  const rail = page.locator(".slide-rail");
  const chat = page.locator(".chat");
  const selected = chat.locator(".context-chips");
  await rail.getByRole("button", { name: "Slide 1", exact: true }).click();
  await expect(selected.getByText(/slide 1/i)).toBeVisible();
  await rail.getByRole("button", { name: "Add slide" }).click();
  await expect(selected.getByText(/slide 2/i)).toBeVisible();
  expect(existsSync(file)).toBeFalsy();
  await saveDraft(page, "Native Slides");
  await expect(selected.getByText(/slide 2/i)).toBeVisible();
  await chat.locator("textarea").fill("Tóm tắt slide đang mở");
  await chat.getByRole("button", { name: "Send", exact: true }).click();
  await expect(chat.locator(".msg.model")).toContainText("(mock)");
  expect(sent.some(message => JSON.stringify(message.selection?.slides) === "[1]")).toBeTruthy();
  expect(readFileSync(file).subarray(0, 2).toString()).toBe("PK");
  await page.reload();
  await expect(rail.getByRole("button", { name: "Slide 2", exact: true })).toBeVisible();
});
