import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import zhHant from "../../messages/zh-Hant.json";

export const LOCALES = [
  { id: "en", label: "English" },
  { id: "fr", label: "Français" },
  { id: "zh-Hant", label: "繁體中文 (preview)" },
] as const;
export type Locale = (typeof LOCALES)[number]["id"];

type Dict = typeof en;
type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Paths<T> = T extends object ? { [K in keyof T]: K extends string ? (T[K] extends object ? Join<K, Paths<T[K]>> : K) : never }[keyof T] : never;
export type MessageKey = Paths<Dict>;

const DICTS: Record<Locale, unknown> = { en, fr, "zh-Hant": zhHant };

function lookup(dict: unknown, key: string): string | undefined {
  let cur: unknown = dict;
  for (const part of key.split(".")) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) cur = (cur as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof cur === "string" ? cur : undefined;
}

export function normalizeLocale(l?: string | null): Locale {
  return (LOCALES.find((x) => x.id === l)?.id ?? "fr") as Locale;
}

/** Typed translator with English fallback. Interpolates {name} placeholders. */
export function getT(locale?: string | null) {
  const loc = normalizeLocale(locale);
  return (key: MessageKey, vars?: Record<string, string | number>) => {
    let s = lookup(DICTS[loc], key) ?? lookup(fr, key) ?? lookup(en, key) ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

/** BCP-47 tag for Intl formatting. */
export function intlLocale(locale: Locale) {
  return locale === "fr" ? "fr-FR" : locale === "zh-Hant" ? "zh-Hant-HK" : "en-HK";
}
