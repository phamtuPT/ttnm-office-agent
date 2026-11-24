import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { defineConfig } from "@playwright/test";

// Test end-to-end: tự chạy backend riêng (trợ lý giả, SQLite + thư mục tạm, không đụng dữ liệu thật) và Vite riêng.
//   npx playwright test                 → dùng Edge/Chrome có sẵn trên máy (không cần tải trình duyệt)
//   E2E_CHANNEL=chromium npx playwright test   → dùng Chromium của Playwright (CI: npx playwright install chromium)
const BACKEND_PORT = 8031;
const FRONTEND_PORT = 5181;
const native = process.env.E2E_NATIVE === "1";
if (native && process.platform !== "win32") throw new Error("Native Playwright tests require Windows and NTFS");
const host = native ? "127.0.0.1" : "localhost";
const fixture = path.join(os.tmpdir(), `office-agent-e2e-${randomUUID()}`);
const workspace = path.join(fixture, "workspace");
if (native) process.env.OFFICE_PLAYWRIGHT_WORKSPACE ??= workspace;
const python = process.env.E2E_PYTHON ?? path.join("..", "backend", ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const channel = process.env.E2E_CHANNEL ?? (process.platform === "win32" ? "msedge" : "chrome");

export default defineConfig({
  testDir: "e2e",
  ...(native ? { testMatch: "native.spec.ts" } : { testIgnore: "native.spec.ts" }),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false, // cùng một backend: chạy lần lượt cho dễ đọc lỗi
  reporter: [["list"]],
  use: {
    baseURL: `http://${host}:${FRONTEND_PORT}`,
    channel: channel === "chromium" ? undefined : channel,
    locale: "vi-VN",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: native
        ? `"${python}" tests/playwright_native.py ${BACKEND_PORT}`
        : `"${python}" -m uvicorn app.main:app --port ${BACKEND_PORT}`,
      cwd: path.join("..", "backend"),
      url: `http://${host}:${BACKEND_PORT}/api/settings`,
      env: {
        LLM_PROVIDER: "mock", AUTH_ENABLED: "false", DATABASE_URL: "", STORAGE_DIR: path.join(fixture, "storage"),
        PII_MASKING: "false", SANDBOX_URL: "", LOCAL_WORKSPACE_ENABLED: String(native),
        LOCAL_WORKSPACE_ORIGIN: `http://127.0.0.1:${FRONTEND_PORT}`, PYTHONPATH: ".",
        OFFICE_PLAYWRIGHT_WORKSPACE: workspace,
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --host ${host} --port ${FRONTEND_PORT} --strictPort`,
      url: `http://${host}:${FRONTEND_PORT}`,
      env: { BACKEND_URL: `http://${host}:${BACKEND_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
