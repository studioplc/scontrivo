import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));

const { buildProcessedEmail, statusOf, sourceOf } = await import("@/server/notify-email/processed");
const { emailContent } = await import("@/server/mail");
type Doc = Parameters<typeof buildProcessedEmail>[0][number];

const doc = (over: Partial<Doc> = {}): Doc => ({
  id: "d1",
  source: "UPLOAD",
  status: "NEEDS_REVIEW",
  originalFilename: "facture.pdf",
  errorMessage: null,
  emailInfo: null,
  expense: { id: "e1", merchantName: "Portola", transactionDate: new Date("2026-04-12"), total: "144.04", currency: "EUR", validationStatus: "REVIEW_REQUIRED" },
  ...over,
});
const APP = "https://app.impekko.com";

describe("receipts processed e-mail", () => {
  it("one receipt to check: subject, item and link to the expense", () => {
    const e = buildProcessedEmail([doc()], APP);
    expect(e.subject).toBe("Votre justificatif a été traité — à vérifier");
    expect(e.items[0].title).toBe("Portola");
    expect(e.items[0].detail).toContain("144,04");
    expect(e.items[0].detail).toContain("Fichier importé sur le site");
    expect(e.items[0].url).toBe(`${APP}/expenses/e1`);
    expect(e.button.url).toBe(`${APP}/inbox?tab=attention`);
  });

  it("a batch gives one e-mail with counts", () => {
    const ok = doc({ id: "d2", source: "CAMERA", status: "VALIDATED", expense: { ...doc().expense!, id: "e2", validationStatus: "AUTO_VALIDATED" } });
    const e = buildProcessedEmail([doc(), ok, doc({ id: "d3", status: "ERROR", expense: null, errorMessage: "Illisible" })], APP);
    expect(e.subject).toBe("3 justificatifs traités — 2 à vérifier");
    expect(e.paragraphs[0]).toContain("1 validé automatiquement, 2 à vérifier");
    expect(e.items.map((i) => i.status?.label)).toEqual(["À vérifier", "Validé automatiquement", "Échec de l’analyse"]);
    expect(e.items[2].url).toBe(`${APP}/inbox?tab=errors`);
    expect(e.items[2].title).toBe("facture.pdf");
  });

  it("all validated: no call to action to verify", () => {
    const e = buildProcessedEmail([doc({ status: "VALIDATED", expense: { ...doc().expense!, validationStatus: "AUTO_VALIDATED" } })], APP);
    expect(e.subject).toBe("Votre justificatif a été traité et validé");
    expect(e.button.url).toBe(`${APP}/expenses`);
  });

  it("says how a forwarded receipt arrived", () => {
    expect(sourceOf(doc({ source: "EMAIL_FORWARD", emailInfo: "E-mail de Pascal <p@x.fr> — Fwd: Facture" }))).toBe("Transféré par e-mail de Pascal <p@x.fr> — Fwd: Facture");
    expect(sourceOf(doc({ source: "EMAIL_FORWARD" }))).toBe("Transféré par e-mail");
    expect(statusOf(doc({ status: "DUPLICATE_SUSPECTED" })).label).toBe("Doublon possible");
  });

  it("caps the list and escapes HTML in the rendered e-mail", () => {
    const many = Array.from({ length: 30 }, (_, i) => doc({ id: `d${i}`, expense: { ...doc().expense!, merchantName: i === 0 ? "<b>Evil</b>" : `M${i}` } }));
    const e = buildProcessedEmail(many, APP);
    expect(e.items).toHaveLength(25);
    expect(e.more[0]).toContain("5 autres");
    const { html, text } = emailContent({ title: e.title, paragraphs: e.paragraphs, items: e.items, button: e.button });
    expect(html).toContain("&lt;b&gt;Evil&lt;/b&gt;");
    expect(html).not.toContain("<b>Evil</b>");
    expect(text).toContain("• M1 — À vérifier");
  });
});
