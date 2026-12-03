// AI runs on Mistral only, configured platform-wide by the super administrator (/admin/ai).

// USD per million tokens (input, output). From docs.mistral.ai/inference/pricing (checked 2026-12-03).
export const AI_MODELS = [
  { id: "mistral-large-latest", label: "Mistral Large — précision (recommandé)", input: 0.7, output: 2.1, cacheRead: 0.07 },
  { id: "mistral-small-latest", label: "Mistral Small — rapide, économique", input: 0.15, output: 0.6, cacheRead: 0.15 },
] as const;
export type AiModelId = (typeof AI_MODELS)[number]["id"];

export const DEFAULT_MODEL: AiModelId = "mistral-large-latest";

/** Mistral OCR (used to read PDFs before extraction): USD per page — OCR list price, $4 / 1000 pages. */
export const MISTRAL_OCR_MODEL = "mistral-ocr-latest";
export const MISTRAL_OCR_USD_PER_PAGE = 0.004;

export function isAiModel(id: string): id is AiModelId {
  return AI_MODELS.some((m) => m.id === id);
}

export function estimateCostUsd(model: string, usage: { input: number; output: number; cacheRead?: number; ocrPages?: number }) {
  const m = AI_MODELS.find((x) => x.id === model) ?? AI_MODELS[0];
  return (usage.input * m.input + usage.output * m.output + (usage.cacheRead ?? 0) * m.cacheRead) / 1_000_000 + (usage.ocrPages ?? 0) * MISTRAL_OCR_USD_PER_PAGE;
}
