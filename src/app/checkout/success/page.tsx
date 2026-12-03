import { requirePageContext } from "@/server/tenancy";
import { CheckoutStatus } from "@/components/billing/CheckoutStatus";

export const metadata = { title: "Confirmation du paiement" };

/** Never activates anything: it only waits for the webhook-confirmed state (polled from the server). */
export default async function CheckoutSuccess({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  await requirePageContext();
  const { session_id } = await searchParams;
  return <CheckoutStatus sessionId={session_id && /^cs_[A-Za-z0-9_]+$/.test(session_id) ? session_id : null} />;
}
