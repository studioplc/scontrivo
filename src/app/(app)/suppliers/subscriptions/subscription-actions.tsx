"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Ban, X, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { setSubscriptionStatus } from "../actions";

export function SubscriptionActions({ id, status, className }: { id: string; status: string; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const set = (s: "CONFIRMED" | "DISMISSED" | "CANCELLED" | "DETECTED") => start(async () => {
    const r = await setSubscriptionStatus(id, s);
    if (r.ok) router.refresh(); else toast.error(r.error);
  });
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {status === "DETECTED" && <><Button size="sm" variant="secondary" disabled={pending} onClick={() => set("CONFIRMED")}><Check />Confirmer</Button><Button size="sm" variant="ghost" disabled={pending} onClick={() => set("DISMISSED")}><X />Pas un abonnement</Button></>}
      {status === "CONFIRMED" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => set("CANCELLED")}><Ban />Marquer comme résilié</Button>}
      {(status === "DISMISSED" || status === "CANCELLED") && <Button size="sm" variant="ghost" disabled={pending} onClick={() => set("DETECTED")}><RotateCcw />Restaurer</Button>}
    </div>
  );
}
