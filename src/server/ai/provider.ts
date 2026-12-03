import type { Extraction } from "./schema";

export type ExtractionInput = {
  files: { mimeType: string; data: Buffer; name?: string }[]; // images or PDFs
  text?: string; // e-mail body, when the e-mail itself is the receipt
  categories: string[];
  baseCurrency: string;
  model: string;
  apiKey: string;
};

export type ExtractionResult = {
  extraction: Extraction;
  model: string;
  usage: { input: number; output: number; cacheRead: number; ocrPages?: number };
};

/** Swap this interface's implementation to use another LLM (self-hosted, other vendor). */
export interface ExtractionProvider {
  name: string;
  extract(input: ExtractionInput): Promise<ExtractionResult>;
  testConnection(apiKey: string, model: string): Promise<{ ok: boolean; message: string }>;
}
