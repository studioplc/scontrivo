import { mistralExtractionProvider } from "./mistral";
import type { ExtractionProvider } from "./provider";

/** Extraction implementation (Mistral, configured platform-wide in /admin/ai). */
export function getExtractionProvider(): ExtractionProvider {
  return mistralExtractionProvider;
}
