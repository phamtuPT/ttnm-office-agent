import { expect, test } from "@playwright/test";

test("appearance, language, and reply preferences persist and reach chat", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("lang", "vi");
  const vietnameseSettings = page.getByRole("button", { name: "Cài đặt", exact: true });
  await vietnameseSettings.click();
  await page.getByRole("button", { name: "Giao diện", exact: true }).click();
  const appearance = page.getByRole("dialog", { name: "Giao diện" });
  await expect(appearance.getByLabel("Ngôn ngữ", { exact: true })).toHaveValue("vi");
  await appearance.getByRole("button", { name: "Hệ thống", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await appearance.getByRole("button", { name: "Tối", exact: true }).click();
  await appearance.getByLabel("Bộ giao diện").selectOption("Dracula");
  await expect(appearance.getByLabel("Màu nền")).toHaveValue("#282a36");
  await appearance.getByLabel("Màu nhấn", { exact: true }).selectOption("white");
  await expect(root).toHaveCSS("--appearance-accent", "#ffffff");
  const fonts = appearance.getByLabel("Phông chữ", { exact: true });
  await expect(fonts.locator("option")).toHaveCount(12);
  await fonts.selectOption("roboto");
  await expect(root).toHaveCSS("font-family", /Roboto Variable/);
  const loaded = await page.evaluate(async () => (await document.fonts.load('400 14px "Roboto Variable"', "Tiếng Việt"))
    .some((face) => face.status === "loaded"));
  expect(loaded).toBe(true);
  await appearance.getByLabel("Màu nhấn", { exact: true }).selectOption("custom");
  await appearance.getByLabel("Màu nhấn tùy chỉnh").fill("#cc7d5e");
  const light = appearance.getByRole("button", { name: "Sáng", exact: true });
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
  await appearance.getByLabel("Ngôn ngữ", { exact: true }).selectOption("en");
  await expect(root).toHaveAttribute("lang", "en");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Start working" })).toBeVisible();
  await page.reload();
  await expect(root).toHaveAttribute("lang", "en");
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(root).toHaveCSS("--appearance-accent", "#cc7d5e");
  await expect(root).toHaveCSS("font-family", /Roboto Variable/);

  const englishSettings = page.getByRole("button", { name: "Settings", exact: true });
  await englishSettings.click();
  await page.getByRole("button", { name: "Personalization", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Personalization" });
  await dialog.getByLabel("Style and tone").selectOption("professional");
  await dialog.getByLabel("Friendliness").selectOption("more");
  await dialog.getByLabel("Enthusiasm").selectOption("less");
  await dialog.getByLabel("Emoji").selectOption("less");
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(root).toHaveAttribute("lang", "en");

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
