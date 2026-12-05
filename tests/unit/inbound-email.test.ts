import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));

const { tokenFromAddress, newInboundToken } = await import("@/server/inbound/address");
const { toInboundJob, receiptAttachments } = await import("@/server/inbound/brevo");
const { htmlToText, emailToPdf } = await import("@/server/inbound/email-pdf");

const D = "recus.impekko.com";

describe("personal receipt address", () => {
  it("draws unguessable tokens without look-alike characters", () => {
    const t = newInboundToken();
    expect(t).toMatch(/^[a-hj-km-np-z2-9]{12}$/);
    expect(new Set(Array.from({ length: 200 }, newInboundToken)).size).toBe(200);
  });
  it("reads the token only from our domain, ignoring case, display name and +tags", () => {
    expect(tokenFromAddress("abcd2345wxyz@recus.impekko.com", D)).toBe("abcd2345wxyz");
    expect(tokenFromAddress("Moi <ABCD2345WXYZ+uber@Recus.Impekko.com>", D)).toBe("abcd2345wxyz");
    expect(tokenFromAddress("abcd2345wxyz@impekko.com", D)).toBeNull();
    expect(tokenFromAddress("abcd2345wxyz@recus.impekko.com.evil.io", D)).toBeNull();
    expect(tokenFromAddress("a@recus.impekko.com", D)).toBeNull();
    expect(tokenFromAddress("abcd2345wxyz@recus.impekko.com", null)).toBeNull();
  });
});

describe("Brevo payload → job", () => {
  const item = {
    Uuid: ["u-1"],
    MessageId: "<m1@mail.example>",
    From: { Name: "Pascal", Address: "p@example.com" },
    To: [{ Name: null, Address: "abcd2345wxyz@recus.impekko.com" }],
    Recipients: ["abcd2345wxyz@recus.impekko.com"],
    Subject: "Fwd: Votre facture",
    RawTextBody: "Merci pour votre commande. Total 42,00 €",
    Attachments: [
      { Name: "facture.pdf", ContentType: "application/pdf", ContentLength: 120_000, DownloadToken: "tok1" },
      { Name: "logo.png", ContentType: "image/png", ContentLength: 3_000, ContentID: "logo", DownloadToken: "tok2" },
      { Name: "ticket.jpg", ContentType: "image/jpeg", ContentLength: 450_000, DownloadToken: "tok3" },
      { Name: "conditions.docx", ContentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ContentLength: 50_000, DownloadToken: "tok4" },
      { Name: "scan.PDF", ContentType: "application/octet-stream", ContentLength: 90_000, DownloadToken: "tok5" },
    ],
    SpamScore: 1.2,
  };
  it("keeps our recipients once, the sender, subject and download tokens", () => {
    const j = toInboundJob(item, D)!;
    expect(j.tokens).toEqual(["abcd2345wxyz"]);
    expect(j.id).toBe("<m1@mail.example>");
    expect(j.from).toBe("Pascal <p@example.com>");
    expect(j.spamScore).toBe(1.2);
    expect(j.attachments).toHaveLength(5);
  });
  it("imports PDFs and photos, skips logos and office files", () => {
    const names = receiptAttachments(toInboundJob(item, D)!.attachments).map((a) => a.name);
    expect(names).toEqual(["facture.pdf", "ticket.jpg", "scan.PDF"]);
  });
  it("drops e-mails that are not for one of our addresses", () => {
    expect(toInboundJob({ ...item, To: [{ Address: "x@other.com" }], Recipients: [] }, D)).toBeNull();
  });
  it("falls back to the HTML body as text", () => {
    const j = toInboundJob({ ...item, RawTextBody: null, RawHtmlBody: "<html><style>p{}</style><p>Total&nbsp;: 12&euro;</p><p>Merci</p></html>" }, D)!;
    expect(j.text).toBe("Total : 12€\nMerci");
  });
});

describe("e-mail without attachment → PDF", () => {
  it("strips markup and renders a valid PDF, even with characters outside WinAnsi", async () => {
    expect(htmlToText("<div>A</div><div>B &amp; C</div>")).toBe("A\nB & C");
    const pdf = await emailToPdf({ subject: "Reçu — 香港", from: "Shop <s@x.io>", date: "Fri, 5 Dec 2026", text: "Ligne 1\n" + "x".repeat(500) + "\nTotal 9,99 €" });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
