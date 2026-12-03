import type { Locale } from "../locale";
import en, { type MarketingDictionary } from "./en";
import fr from "./fr";

/** One dictionary per locale. Adding a locale to LOCALES makes this a type error until its dictionary exists. */
const DICTIONARIES: Record<Locale, MarketingDictionary> = { en, fr };

export function getDictionary(locale: Locale): MarketingDictionary {
  return DICTIONARIES[locale];
}
