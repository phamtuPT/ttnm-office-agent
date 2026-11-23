import { expect, test } from "@playwright/test";

test("appearance, language, and reply preferences persist and reach chat", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("lang", "en");
  const englishSettings = page.getByRole("button", { name: "Settings", exact: true });
  await englishSettings.click();
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  const appearance = page.getByRole("dialog", { name: "Appearance" });
  await expect(appearance.getByLabel("Language")).toHaveValue("en");
  await appearance.getByRole("button", { name: "System", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await appearance.getByRole("button", { name: "Dark", exact: true }).click();
  await appearance.getByLabel("Theme preset").selectOption("Dracula");
  await expect(appearance.getByLabel("Background color")).toHaveValue("#282a36");
  await appearance.getByLabel("Accent color", { exact: true }).selectOption("white");
  await expect(root).toHaveCSS("--appearance-accent", "#ffffff");
  const fonts = appearance.getByLabel("Font", { exact: true });
  await expect(fonts.locator("option")).toHaveCount(12);
  await fonts.selectOption("roboto");
  await expect(root).toHaveCSS("font-family", /Roboto Variable/);
  const loaded = await page.evaluate(async () => (await document.fonts.load('400 14px "Roboto Variable"', "Tiếng Việt"))
    .some((face) => face.status === "loaded"));
  expect(loaded).toBe(true);
  await appearance.getByLabel("Accent color", { exact: true }).selectOption("custom");
  await appearance.getByLabel("Custom accent color").fill("#cc7d5e");
  const light = appearance.getByRole("button", { name: "Light", exact: true });
  const expectedHover = await light.evaluate((button) => {
    const sample = document.createElement("span");
    sample.style.backgroundColor = "var(--hover-fill)";
    button.append(sample);
    const color = getComputedStyle(sample).backgroundColor;
    sample.remove();
    return color;
  });
  await light.hover();
  await expect(light).toHaveCSS("background-color", expectedHover);
  await appearance.getByLabel("Language").selectOption("vi");
  await expect(root).toHaveAttribute("lang", "vi");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Bắt đầu làm việc mới" })).toBeVisible();
  await page.reload();
  await expect(root).toHaveAttribute("lang", "vi");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveCSS("--appearance-accent", "#cc7d5e");
  await expect(root).toHaveCSS("font-family", /Roboto Variable/);

  const vietnameseSettings = page.getByRole("button", { name: "Cài đặt", exact: true });
  await vietnameseSettings.click();
  await page.getByRole("button", { name: "Cá nhân hóa", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Cá nhân hóa" });
  await dialog.getByLabel("Phong cách và giọng điệu").selectOption("professional");
  await dialog.getByLabel("Thân thiện").selectOption("more");
  await dialog.getByLabel("Nhiệt tình").selectOption("less");
  await dialog.getByLabel("Biểu tượng cảm xúc").selectOption("less");
  await page.keyboard.press("Escape");
  await page.reload();
  await vietnameseSettings.click();
  await page.getByRole("button", { name: "Giao diện", exact: true }).click();
  await page.getByLabel("Ngôn ngữ", { exact: true }).selectOption("en");
  await page.keyboard.press("Escape");

  let outgoing: unknown;
  await page.routeWebSocket("**/ws/sessions/**", (socket) => {
    socket.onMessage((data) => {
      const message = JSON.parse(String(data));
      if (message.type === "chat") outgoing = message;
    });
  });
  await page.getByRole("button", { name: /^Create Document/ }).click();
  await page.getByRole("textbox", { name: "Request" }).fill("Show the summary");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect.poll(() => outgoing).toMatchObject({
    text: "Show the summary",
    reply_preferences: { tone: "professional", friendliness: "more", enthusiasm: "less", emoji: "less" },
  });
});
