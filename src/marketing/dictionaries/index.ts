import type { Locale } from "../locale";
import en, { type MarketingDictionary } from "./en";
import fr from "./fr";
import es from "./es";
import de from "./de";
import it from "./it";
import pt from "./pt";

/** One dictionary per locale. Adding a locale to LOCALES makes this a type error until its dictionary exists. */
const DICTIONARIES: Record<Locale, MarketingDictionary> = { en, fr, es, de, it, pt };

export function getDictionary(locale: Locale): MarketingDictionary {
  return DICTIONARIES[locale];
}
