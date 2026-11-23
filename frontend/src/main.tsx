import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Font giao diện tự host, tải theo bộ ký tự của phông đang dùng.
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/roboto";
import "@fontsource-variable/open-sans";
import "@fontsource-variable/montserrat";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans";
import "@fontsource-variable/roboto-condensed";
import "@fontsource-variable/source-sans-3";
import "@fontsource-variable/nunito";
import "@fontsource-variable/raleway";
import "@fontsource-variable/work-sans";
import App from "./App";
import { loadLocale } from "./locale";
import "./styles.css";
import { applyTheme, loadTheme } from "./theme";

applyTheme(loadTheme());
document.documentElement.lang = loadLocale();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
