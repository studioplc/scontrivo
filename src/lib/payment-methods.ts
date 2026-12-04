/**
 * Payment methods — shared definitions (client + server) and the pure matching logic.
 * Card numbers: only ever the last 4 digits.
 */

export const PM_TYPES = ["credit_card", "debit_card", "company_card", "cash", "bank_transfer", "mobile_wallet", "prepaid", "check", "other"] as const;
export type PmType = (typeof PM_TYPES)[number];

export const PM_TYPE_LABELS: Record<PmType, string> = {
  credit_card: "Carte de crédit",
  debit_card: "Carte de débit",
  company_card: "Carte société",
  cash: "Espèces",
  bank_transfer: "Virement",
  mobile_wallet: "Paiement mobile (Apple Pay, Alipay, WeChat Pay…)",
  prepaid: "Carte prépayée / transport (Octopus…)",
  check: "Chèque",
  other: "Autre",
};
export const PM_TYPE_SHORT: Record<PmType, string> = { ...PM_TYPE_LABELS, mobile_wallet: "Paiement mobile", prepaid: "Prépayée / transport" };

export const CARD_TYPES: readonly PmType[] = ["credit_card", "debit_card", "company_card"];
export const isCardType = (t: string) => (CARD_TYPES as readonly string[]).includes(t);

export const PM_NETWORKS = ["visa", "mastercard", "amex", "cb", "unionpay", "jcb", "other"] as const;
export const PM_NETWORK_LABELS: Record<(typeof PM_NETWORKS)[number], string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", cb: "CB", unionpay: "UnionPay", jcb: "JCB", other: "Autre" };

export const PM_COLORS = ["#6558F5", "#0EA5E9", "#10B981", "#F59E0B", "#F43F5E", "#8B5CF6", "#14B8A6", "#111827"] as const;

/** Payment type read on the receipt by the AI → payment method types it can correspond to. */
const FROM_RECEIPT: Record<string, PmType[]> = {
  credit_card: ["credit_card", "debit_card", "company_card"], // receipts rarely tell credit from debit reliably
  debit_card: ["debit_card", "credit_card", "company_card"],
  cash: ["cash"],
  bank_transfer: ["bank_transfer"],
  octopus: ["prepaid"],
  alipay: ["mobile_wallet"],
  wechat_pay: ["mobile_wallet"],
  apple_pay: ["mobile_wallet", "credit_card", "debit_card", "company_card"], // a wallet in front of one of the user's cards
  google_pay: ["mobile_wallet", "credit_card", "debit_card", "company_card"],
  paypal: ["mobile_wallet", "other"],
};

/** Human label of the payment type read on the receipt (expense.paymentType). */
export const RECEIPT_PAYMENT_LABELS: Record<string, string> = {
  credit_card: "Carte de crédit", debit_card: "Carte de débit", cash: "Espèces", bank_transfer: "Virement", octopus: "Octopus",
  alipay: "Alipay", wechat_pay: "WeChat Pay", apple_pay: "Apple Pay", google_pay: "Google Pay", paypal: "PayPal", other: "Autre",
};

export type PmCandidate = { id: string; type: string; last4: string | null; ownerId: string | null };
export type PmSource = "card" | "type" | "default" | "manual";
export const PM_SOURCE_LABELS: Record<PmSource, string> = {
  card: "reconnu grâce aux 4 derniers chiffres",
  type: "déduit du type de paiement",
  default: "votre moyen par défaut",
  manual: "choisi manuellement",
};

/**
 * Picks the payment method of a new expense. Never guesses between two equally plausible methods.
 * 1. last 4 digits printed on the receipt = a method's last 4 digits (the owner's personal methods first);
 * 2. payment type on the receipt compatible with exactly one method;
 * 3. the owner's default method, unless the receipt contradicts it.
 */
export function resolvePaymentMethod(
  receipt: { cardLast4: string | null; paymentType: string | null },
  candidates: PmCandidate[],
  opts: { ownerId: string; defaultId?: string | null },
): { id: string; source: Exclude<PmSource, "manual"> } | null {
  const mineFirst = (list: PmCandidate[]) => {
    const mine = list.filter((c) => c.ownerId === opts.ownerId);
    return mine.length ? mine : list;
  };

  if (receipt.cardLast4) {
    const hits = mineFirst(candidates.filter((c) => c.last4 === receipt.cardLast4));
    if (hits.length === 1) return { id: hits[0].id, source: "card" };
  }

  const compatible = receipt.paymentType ? FROM_RECEIPT[receipt.paymentType] ?? null : null;
  if (compatible) {
    // a card whose digits differ from the receipt's is not this card
    const fits = candidates.filter((c) => compatible.includes(c.type as PmType) && !(receipt.cardLast4 && c.last4 && c.last4 !== receipt.cardLast4));
    if (fits.length === 1) return { id: fits[0].id, source: "type" }; // personal card vs company card: no guess
  }

  const def = opts.defaultId ? candidates.find((c) => c.id === opts.defaultId) : undefined;
  if (def) {
    const contradicted =
      (compatible && !compatible.includes(def.type as PmType)) ||
      (!!receipt.cardLast4 && !!def.last4 && def.last4 !== receipt.cardLast4);
    if (!contradicted) return { id: def.id, source: "default" };
  }
  return null;
}
