import { createContext, useContext } from "react";
import { readPreference } from "./preferences";
import english from "./locales/en.json";

export type Locale = "en" | "vi";
export const LocaleContext = createContext<Locale>("vi");

export function loadLocale(): Locale {
  return readPreference("language") === "vi" ? "vi" : "en";
}

export function translator(locale: Locale) {
  return (source: string, ...values: (string | number)[]) => {
    const translated = locale === "en" && Object.hasOwn(english, source) ? (english as Record<string, string>)[source] : source;
    return translated.replace(/\{(\d+)\}/g, (token, index) => String(values[Number(index)] ?? token));
  };
}

export function useLocale() {
  const locale = useContext(LocaleContext);
  return { locale, t: translator(locale) };
}
