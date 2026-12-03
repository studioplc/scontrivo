import { afterEach, describe, expect, it, vi } from "vitest";
import { MistralExtractionProvider, strictJsonSchema } from "@/server/ai/mistral";
import { ExtractionSchema } from "@/server/ai/schema";
import { estimateCostUsd, isAiModel } from "@/server/ai/pricing";

const extraction = {
  is_expense_document: true,
  document_type: "receipt",
  language: "en",
  merchant: { name: "Noodle Lab", legal_name: null, address: null, country: "HK", phone: null, tax_id: null },
  transaction: {
    date: "2026-11-20", time: null, issue_date: null, due_date: null, invoice_number: null, receipt_number: null,
    currency: "HKD", currency_evidence: "HK$", subtotal: "450.00", tax_total: null, service_charge: "45.00", tip: null, discount: null,
    total: "495.00", payment_method: "credit_card", card_last_four: "4242",
  },
  tax_breakdown: [],
  line_items: [],
  classification: { category: "Repas", subcategory: null, description: "Déjeuner" },
  confidence: { overall: 0.95, merchant: 0.95, date: 0.95, currency: 0.9, total: 0.97 },
  review_required: false,
  warnings: [],
};

function chatReply(content: string, finish = "stop") {
  return { model: "mistral-large-2512", usage: { prompt_tokens: 1200, completion_tokens: 300, prompt_tokens_details: { cached_tokens: 200 } }, choices: [{ finish_reason: finish, message: { role: "assistant", content } }] };
}

function mockFetch(...replies: unknown[]) {
  const calls: { url: string; body: Record<string, unknown>; auth: string | null }[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get("authorization") });
    const r = replies.shift();
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const base = { categories: ["Repas", "Transport"], baseCurrency: "HKD", model: "mistral-large-latest", apiKey: "test-key-not-real-0000000000" };

describe("Mistral provider", () => {
  it("derives a strict JSON schema without $schema", () => {
    const s = strictJsonSchema(ExtractionSchema) as { $schema?: string; additionalProperties?: boolean; required?: string[] };
    expect(s.$schema).toBeUndefined();
    expect(s.additionalProperties).toBe(false);
    expect(s.required).toContain("transaction");
  });

  it("sends an image as a base64 data URL with a strict json_schema and parses the result", async () => {
    const calls = mockFetch(chatReply(JSON.stringify(extraction)));
    const r = await new MistralExtractionProvider().extract({ ...base, files: [{ mimeType: "image/jpeg", data: Buffer.from("fake-jpeg") }] });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.mistral.ai/v1/chat/completions");
    expect(calls[0].auth).toBe(`Bearer ${base.apiKey}`);
    const body = calls[0].body as { messages: { role: string; content: unknown }[]; response_format: { type: string; json_schema: { strict: boolean } } };
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    const user = body.messages.find((m) => m.role === "user")!.content as { type: string; image_url?: string }[];
    expect(user.some((c) => c.type === "image_url" && c.image_url?.startsWith("data:image/jpeg;base64,"))).toBe(true);
    // The key is never part of the model content.
    expect(JSON.stringify(body.messages)).not.toContain(base.apiKey);
    expect(r.extraction.transaction.total).toBe("495.00");
    expect(r.usage).toEqual({ input: 1000, output: 300, cacheRead: 200, ocrPages: 0 });
  });

  it("transcribes PDFs with OCR first, then extracts from the text, and counts OCR pages", async () => {
    const calls = mockFetch({ pages: [{ index: 0, markdown: "NOODLE LAB\nTotal HK$ 495.00" }], usage_info: { pages_processed: 1 } }, chatReply(JSON.stringify(extraction)));
    const r = await new MistralExtractionProvider().extract({ ...base, files: [{ mimeType: "application/pdf", data: Buffer.from("%PDF-1.4") }] });
    expect(calls[0].url).toBe("https://api.mistral.ai/v1/ocr");
    expect((calls[0].body.document as { document_url: string }).document_url.startsWith("data:application/pdf;base64,")).toBe(true);
    expect(JSON.stringify(calls[1].body.messages)).toContain("NOODLE LAB");
    expect(r.usage.ocrPages).toBe(1);
    expect(estimateCostUsd("mistral-large-latest", r.usage)).toBeCloseTo((1000 * 0.7 + 300 * 2.1 + 200 * 0.07) / 1e6 + 0.004, 8);
  });

  it("rejects truncated or non-conforming output", async () => {
    mockFetch(chatReply("{", "length"));
    await expect(new MistralExtractionProvider().extract({ ...base, files: [{ mimeType: "image/png", data: Buffer.from("x") }] })).rejects.toThrow(/tronquée/);
    mockFetch(chatReply(JSON.stringify({ ...extraction, transaction: { ...extraction.transaction, total: 495 } })));
    await expect(new MistralExtractionProvider().extract({ ...base, files: [{ mimeType: "image/png", data: Buffer.from("x") }] })).rejects.toThrow(/non conformes/);
  });

  it("maps an HTTP 401 to a clear French message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 })));
    const r = await new MistralExtractionProvider().testConnection("bad-key-000000000000000", "mistral-large-latest");
    expect(r).toEqual({ ok: false, message: "Clé API Mistral invalide" });
  });

  it("only offers Mistral models", () => {
    expect(isAiModel("mistral-small-latest")).toBe(true);
    expect(isAiModel("claude-opus-5-5")).toBe(false);
  });
});
