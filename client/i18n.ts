import {
  defineTranslations,
  useTabState,
  useTranslation,
  type PluginTab,
} from "@getpaseo/plugin/client";
import { useCallback } from "react";
import { z } from "zod";
import { ar } from "./locales/ar";
import { en } from "./locales/en";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { ja } from "./locales/ja";
import { ko } from "./locales/ko";
import { ptBR } from "./locales/ptBR";
import { ru } from "./locales/ru";
import { zhCN } from "./locales/zhCN";

export const SUPPORTED_LANGUAGES = [
  "ar",
  "en",
  "es",
  "fr",
  "ja",
  "ko",
  "pt-BR",
  "ru",
  "zh-CN",
] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const resources = {
  ar,
  en,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  "zh-CN": zhCN,
};
export const messages = defineTranslations({ resources });

export type MessageKey = keyof typeof en;

const languageStateSchema = z.object({
  language: z.enum(["app", ...SUPPORTED_LANGUAGES] as const).default("app"),
});
type LanguageState = z.infer<typeof languageStateSchema>;
export type LanguagePreference = LanguageState["language"];

const DEFAULT_LANGUAGE_STATE: LanguageState = { language: "app" };

export const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
  ar: "العربية",
  en: "English",
  es: "Español",
  fr: "Français",
  ja: "日本語",
  ko: "한국어",
  "pt-BR": "Português brasileiro",
  ru: "Русский",
  "zh-CN": "简体中文",
};

export const LANGUAGE_SHORT_LABELS: Record<SupportedLanguage, string> = {
  ar: "AR",
  en: "EN",
  es: "ES",
  fr: "FR",
  ja: "JA",
  ko: "KO",
  "pt-BR": "PT",
  ru: "RU",
  "zh-CN": "中文",
};

/** Mirrors Paseo's app locale resolution, including `pt-*` and `zh-*` variants. */
export function resolveLanguage(locale: string): SupportedLanguage {
  const normalized = locale.toLowerCase();
  if (normalized === "ar" || normalized.startsWith("ar-")) return "ar";
  if (normalized === "es" || normalized.startsWith("es-")) return "es";
  if (normalized === "fr" || normalized.startsWith("fr-")) return "fr";
  if (normalized === "ja" || normalized.startsWith("ja-")) return "ja";
  if (normalized === "ko" || normalized.startsWith("ko-")) return "ko";
  if (normalized === "pt" || normalized.startsWith("pt-")) return "pt-BR";
  if (normalized === "ru" || normalized.startsWith("ru-")) return "ru";
  if (normalized === "zh" || normalized.startsWith("zh-")) return "zh-CN";
  return "en";
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{\{\s*([^},\s]+)\s*\}\}/g, (match, name) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

export function translate(
  locale: SupportedLanguage,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = resources[locale][key] ?? resources.en[key] ?? key;
  return interpolate(template, params);
}

export function useGitTreeI18n(tab: PluginTab) {
  const { locale: appLocale } = useTranslation(messages);
  const [state, setState] = useTabState(tab, languageStateSchema, DEFAULT_LANGUAGE_STATE);
  const appLanguage = resolveLanguage(appLocale);
  const effectiveLanguage: SupportedLanguage =
    state.language === "app" ? appLanguage : state.language;
  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) =>
      translate(effectiveLanguage, key, params),
    [effectiveLanguage],
  );
  const setLanguage = useCallback(
    (language: LanguagePreference) => setState({ language }),
    [setState],
  );
  return {
    language: state.language,
    appLanguage,
    effectiveLanguage,
    isRtl: effectiveLanguage === "ar",
    setLanguage,
    t,
  };
}
