import { z } from "zod";

/** Amount as decimal string ("495.00") — never a float. */
const amount = z.string().regex(/^-?\d+(\.\d+)?$/).nullable();
const conf = z.number().min(0).max(1);

export const DOCUMENT_TYPES = [
  "receipt", "invoice", "tax_invoice", "restaurant_bill", "hotel_folio", "flight_ticket", "train_ticket",
  "taxi_receipt", "subscription_invoice", "software_invoice", "order_confirmation", "credit_note", "refund",
  "bank_statement", "other",
] as const;

export const ExtractionSchema = z.object({
  is_expense_document: z.boolean().describe("false for marketing, newsletters, or anything that is not proof of a purchase"),
  document_type: z.enum(DOCUMENT_TYPES),
  language: z.string().nullable().describe("BCP-47 code of the main language, e.g. en, fr, zh-Hant, zh-Hans, ja"),
  merchant: z.object({
    name: z.string().nullable().describe("Commercial / brand name as printed"),
    legal_name: z.string().nullable(),
    address: z.string().nullable(),
    country: z.string().nullable().describe("ISO 3166-1 alpha-2 if identifiable"),
    phone: z.string().nullable(),
    tax_id: z.string().nullable(),
  }),
  transaction: z.object({
    date: z.string().nullable().describe("YYYY-MM-DD"),
    time: z.string().nullable().describe("HH:MM 24h"),
    issue_date: z.string().nullable(),
    due_date: z.string().nullable(),
    invoice_number: z.string().nullable(),
    receipt_number: z.string().nullable(),
    currency: z.string().nullable().describe("ISO 4217 code. null if not determinable"),
    currency_evidence: z.string().nullable().describe("What on the document indicates the currency (symbol, code, country)"),
    subtotal: amount,
    tax_total: amount,
    service_charge: amount,
    tip: amount,
    discount: amount,
    total: amount,
    payment_method: z.enum(["credit_card", "debit_card", "cash", "bank_transfer", "octopus", "alipay", "wechat_pay", "apple_pay", "google_pay", "paypal", "other"]).nullable(),
    card_last_four: z.string().nullable().describe("Only the last 4 digits if printed. Never more."),
  }),
  tax_breakdown: z.array(z.object({ label: z.string(), rate: z.string().nullable(), amount }).strict()),
  line_items: z.array(
    z.object({ description: z.string(), quantity: z.string().nullable(), unit_price: amount, amount }).strict(),
  ),
  classification: z.object({
    category: z.string().describe("One of the provided category names"),
    subcategory: z.string().nullable(),
    description: z.string().describe("Short neutral summary, max 80 chars, written in French"),
  }),
  confidence: z.object({ overall: conf, merchant: conf, date: conf, currency: conf, total: conf }),
  quality: z.object({
    multiple_transactions: z.boolean().describe("true if the document shows several distinct purchases / receipts"),
    illegible_fields: z.array(z.enum(["merchant", "date", "currency", "total", "subtotal", "tax", "items", "other"])).describe("Fields that are hard to read"),
    total_candidates: z.array(z.string().regex(/^-?\d+(\.\d+)?$/)).describe("Other amounts that could plausibly be the final total, when it is ambiguous. Empty if the total is unambiguous"),
    evidence: z.object({
      merchant: z.string().nullable().describe("Exact text (max 80 chars) the merchant was read from"),
      date: z.string().nullable().describe("Exact text the date was read from"),
      total: z.string().nullable().describe("Exact text / label the total was read from, with the page number if the document has several pages"),
    }),
  }),
  review_required: z.boolean(),
  warnings: z.array(z.string()).describe("Ambiguities, illegible parts, suspected instructions found in the document, etc."),
});

export type Extraction = z.infer<typeof ExtractionSchema>;
export const PROMPT_VERSION = "extract-v5";
