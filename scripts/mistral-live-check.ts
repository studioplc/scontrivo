/**
 * Live check of the Mistral provider on a FICTIONAL receipt (image + PDF). Costs a few tenths of a cent.
 *   MISTRAL_API_KEY=… node_modules/.bin/tsx --conditions=react-server scripts/mistral-live-check.ts
 * Prints extracted fields only; never prints the key.
 */
import sharp from "sharp";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { MistralExtractionProvider } from "../src/server/ai/mistral";
import { estimateCostUsd } from "../src/server/ai/pricing";
import { runMistralLoop } from "../src/server/assistant/mistral-loop";

const lines = ["NOODLE LAB (FICTIONAL TEST)", "12 Example Street, Central, Hong Kong", "Tel +852 2000 0000", "Date: 20/11/2026  13:05", "2 x Beef noodles      HK$ 196.00", "1 x Wonton soup       HK$  88.00", "2 x Milk tea          HK$  76.00", "1 x Dumplings         HK$  90.00", "Subtotal              HK$ 450.00", "10% Service charge    HK$  45.00", "TOTAL                 HK$ 495.00", "VISA **** 4242"];
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="${80 + lines.length * 44}"><rect width="100%" height="100%" fill="white"/>${lines.map((l, i) => `<text x="30" y="${60 + i * 44}" font-family="Courier New, monospace" font-size="26" fill="black">${l}</text>`).join("")}</svg>`;

async function main() {
  const apiKey = process.env.MISTRAL_API_KEY;
  if (!apiKey) throw new Error("MISTRAL_API_KEY manquante");
  const p = new MistralExtractionProvider();
  const base = { categories: ["Repas et réceptions", "Transport", "Hébergement", "Logiciels et SaaS"], baseCurrency: "HKD", apiKey };
  const jpg = await sharp(Buffer.from(svg)).jpeg().toBuffer();
  for (const model of process.env.ONLY_ASSISTANT ? [] : ["mistral-large-latest", "mistral-small-latest"]) {
    const t = Date.now();
    const r = await p.extract({ ...base, model, files: [{ mimeType: "image/jpeg", data: jpg }] });
    const x = r.extraction;
    console.log(`IMAGE ${model}: ${Date.now() - t} ms | ${x.merchant.name} | ${x.transaction.date} | ${x.transaction.currency} ${x.transaction.total} | service ${x.transaction.service_charge} | carte ${x.transaction.card_last_four} | ${x.classification.category} | « ${x.classification.description} » | conf ${x.confidence.overall} | review ${x.review_required} | $${estimateCostUsd(model, r.usage).toFixed(5)}`);
    if (x.warnings.length) console.log("  avertissements :", x.warnings.join(" / "));
  }
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([420, 600]);
  const font = await pdf.embedFont(StandardFonts.Courier);
  lines.forEach((l, i) => page.drawText(l, { x: 20, y: 560 - i * 22, size: 11, font }));
  const t = Date.now();
  const r = await p.extract({ ...base, model: "mistral-large-latest", files: [{ mimeType: "application/pdf", data: Buffer.from(await pdf.save()) }] });
  const x = r.extraction;
  console.log(`PDF   mistral-large-latest: ${Date.now() - t} ms | ${x.merchant.name} | ${x.transaction.date} | ${x.transaction.currency} ${x.transaction.total} | pages OCR ${r.usage.ocrPages} | $${estimateCostUsd("mistral-large-latest", r.usage).toFixed(5)}`);
  console.log("Test de connexion :", JSON.stringify(await p.testConnection(apiKey, "mistral-large-latest")));

  // Assistant tool loop with a fake tool (no database): the model must call it and quote its figure.
  const called: unknown[] = [];
  const loop = await runMistralLoop({
    apiKey,
    model: "mistral-large-latest",
    system: "You answer questions about expenses. Every figure must come from a tool result. Answer in French.",
    history: [{ role: "user", content: "Combien ai-je dépensé en restaurants en novembre 2026 ?" }],
    tools: [{ name: "sum_expenses", description: "Total of expenses matching filters, in HKD.", parameters: { type: "object", properties: { category: { type: "string" }, from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" } }, required: ["from", "to"] } }],
    runTool: async (name, input) => {
      called.push({ name, input });
      return { content: JSON.stringify({ base_currency: "HKD", total: "1234.50", count: 7 }), isError: false };
    },
  });
  console.log("Assistant : outils appelés", JSON.stringify(called), "| réponse :", loop.text.replace(/\s+/g, " ").slice(0, 200));
}

main().catch((e) => {
  console.error("ÉCHEC :", (e as Error).message);
  process.exit(1);
});
