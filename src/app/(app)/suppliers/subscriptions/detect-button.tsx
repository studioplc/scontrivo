"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runSubscriptionDetection } from "../actions";

export function DetectButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(async () => {
      const r = await runSubscriptionDetection();
      if (r.ok) { { const n = r.data?.found ?? 0; toast.success(`${n} fournisseur${n > 1 ? "s" : ""} récurrent${n > 1 ? "s" : ""} trouvé${n > 1 ? "s" : ""}`); }; router.refresh(); } else toast.error(r.error);
    })}><ScanSearch />{pending ? "Analyse…" : "Détecter les récurrences"}</Button>
  );
}
