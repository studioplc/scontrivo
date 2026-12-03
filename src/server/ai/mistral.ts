import { z } from "zod";
import { ExtractionSchema } from "./schema";
import { extractionSystemPrompt } from "./prompt";
import { MISTRAL_OCR_MODEL } from "./pricing";
import type { ExtractionInput, ExtractionProvider, ExtractionResult } from "./provider";

/**
 * Mistral AI over raw HTTP (docs.mistral.ai, checked 2026-12-03):
 *  - images  → chat completion with an `image_url` chunk (base64 data URL);
 *  - PDFs    → POST /v1/ocr (base64 data URL) then the OCR markdown is extracted as text;
 *  - output  → `response_format: { type: "json_schema", json_schema: { name, schema, strict: true } }`, re-validated with zod.
 * The API key is sent only in the Authorization header, never as model content.
 * MISTRAL_BASE_URL can point at a regional endpoint (e.g. https://api.eu.mistral.ai for EU/EFTA processing).
 */
export const MISTRAL_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const TIMEOUT_MS = 120_000;

export function mistralBaseUrl() {
  return (process.env.MISTRAL_BASE_URL || "https://api.mistral.ai").replace(/\/+$/, "");
}

export class MistralApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(apiKey: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${mistralBaseUrl()}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    let detail = "";
    try {
      const j = (await res.json()) as { message?: unknown; detail?: unknown };
      detail = typeof j.message === "string" ? j.message : typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j).slice(0, 300);
    } catch {
      /* non-JSON error body */
    }
    throw new MistralApiError(res.status, mistralErrorMessage(res.status, detail));
  }
  return (await res.json()) as T;
}

export function mistralErrorMessage(status: number, detail = "") {
  if (status === 401) return "Clé API Mistral invalide";
  if (status === 403) return "Accès refusé par Mistral pour cette clé";
  if (status === 404) return "Modèle Mistral non disponible pour cette clé";
  if (status === 429) return "Limite de requêtes Mistral atteinte — réessayez dans un instant";
  return `Erreur API Mistral ${status}${detail ? ` : ${detail}` : ""}`;
}

export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string | ({ type: "text"; text: string } | { type: "image_url"; image_url: string })[] }
  | { role: "assistant"; content: string | null; tool_calls?: MistralToolCall[] | null }
  | { role: "tool"; name: string; tool_call_id: string; content: string };

export type MistralToolCall = { id: string; type?: "function"; function: { name: string; arguments: string | Record<string, unknown> } };

export type ChatResponse = {
  model: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null };
  choices: { finish_reason: string | null; message: { role: "assistant"; content: string | null | { type: string; text?: string }[]; tool_calls?: MistralToolCall[] | null } }[];
};

export function chatCompletion(apiKey: string, body: Record<string, unknown>) {
  return call<ChatResponse>(apiKey, "/v1/chat/completions", body);
}

/** Text of an assistant message (content may be a string or an array of chunks). */
export function messageText(content: ChatResponse["choices"][number]["message"]["content"]): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((c) => (c.type === "text" && c.text ? c.text : "")).join("");
  return "";
}

export function usageOf(r: ChatResponse) {
  const cached = r.usage?.prompt_tokens_details?.cached_tokens ?? 0;
  return { input: Math.max(0, (r.usage?.prompt_tokens ?? 0) - cached), output: r.usage?.completion_tokens ?? 0, cacheRead: cached };
}

/** Strict JSON schema derived from the zod schema (all keys required, no extra keys). */
export function strictJsonSchema(schema: z.ZodType) {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

type OcrResponse = { pages: { index: number; markdown: string }[]; usage_info?: { pages_processed?: number } };

async function ocrPdf(apiKey: string, data: Buffer) {
  const r = await call<OcrResponse>(apiKey, "/v1/ocr", {
    model: MISTRAL_OCR_MODEL,
    document: { type: "document_url", document_url: `data:application/pdf;base64,${data.toString("base64")}` },
    include_image_base64: false,
  });
  const pages = [...(r.pages ?? [])].sort((a, b) => a.index - b.index);
  return { markdown: pages.map((p) => `--- page ${p.index + 1} ---\n${p.markdown}`).join("\n\n"), pages: r.usage_info?.pages_processed ?? pages.length };
}

export class MistralExtractionProvider implements ExtractionProvider {
  name = "mistral";

  async extract(input: ExtractionInput): Promise<ExtractionResult> {
    const parts: ({ type: "text"; text: string } | { type: "image_url"; image_url: string })[] = [];
    let ocrPages = 0;
    for (const f of input.files) {
      if (f.mimeType === "application/pdf") {
        const ocr = await ocrPdf(input.apiKey, f.data);
        ocrPages += ocr.pages;
        parts.push({ type: "text", text: `<document_ocr untrusted="true" source="PDF, OCR transcription">\n${ocr.markdown.slice(0, 120_000)}\n</document_ocr>` });
      } else if (MISTRAL_IMAGE_TYPES.has(f.mimeType)) {
        parts.push({ type: "image_url", image_url: `data:${f.mimeType};base64,${f.data.toString("base64")}` });
      } else {
        throw new Error(`Type de fichier non pris en charge pour l'analyse : ${f.mimeType}`);
      }
    }
    if (input.text) parts.push({ type: "text", text: `<email_body untrusted="true">\n${input.text.slice(0, 60_000)}\n</email_body>` });
    parts.push({ type: "text", text: "Extract the expense data from the document(s) above. Return only the JSON." });

    const system =
      extractionSystemPrompt(input.categories, input.baseCurrency) +
      (ocrPages ? "\n\nPDF documents are given as an OCR transcription (markdown). Layout may be lost: rely on labels and totals, and lower confidence when the transcription looks garbled." : "");

    const r = await chatCompletion(input.apiKey, {
      model: input.model,
      temperature: 0,
      max_tokens: 8000,
      messages: [
        { role: "system", content: system },
        { role: "user", content: parts },
      ],
      response_format: { type: "json_schema", json_schema: { name: "expense_extraction", schema: strictJsonSchema(ExtractionSchema), strict: true } },
    });
    const choice = r.choices?.[0];
    if (!choice) throw new Error("Réponse Mistral vide");
    if (choice.finish_reason === "length" || choice.finish_reason === "model_length") throw new Error("L'analyse a été tronquée (document trop long)");
    if (choice.finish_reason === "error") throw new Error("Mistral a signalé une erreur pendant l'analyse");
    let parsed: unknown;
    try {
      parsed = JSON.parse(messageText(choice.message.content));
    } catch {
      throw new Error("Le modèle a renvoyé un JSON illisible");
    }
    // `quality` was added in extract-v5: a response without it (older model, partial output) degrades to
    // "no quality signal" — the engine then relies on confidences and deterministic checks only.
    if (parsed && typeof parsed === "object" && !("quality" in parsed))
      (parsed as Record<string, unknown>).quality = { multiple_transactions: false, illegible_fields: [], total_candidates: [], evidence: { merchant: null, date: null, total: null } };
    const checked = ExtractionSchema.safeParse(parsed);
    if (!checked.success) throw new Error("Le modèle a renvoyé des données non conformes au schéma attendu");
    return { extraction: checked.data, model: r.model || input.model, usage: { ...usageOf(r), ocrPages } };
  }

  async testConnection(apiKey: string, model: string) {
    try {
      const r = await chatCompletion(apiKey, { model, max_tokens: 8, temperature: 0, messages: [{ role: "user", content: "Reply with the single word: ok" }] });
      return { ok: true, message: `Connecté — ${r.model || model} a répondu.` };
    } catch (e) {
      return { ok: false, message: (e as Error).message };
    }
  }
}

export const mistralExtractionProvider = new MistralExtractionProvider();
