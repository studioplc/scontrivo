"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { acceptInvitation } from "@/server/settings/actions";

export function AcceptInvite({ token }: { token: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button size="lg" className="w-full" disabled={pending} onClick={() => start(async () => {
      const r = await acceptInvitation(token);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success("Bienvenue à bord !");
      router.replace("/dashboard");
    })}>{pending && <Loader2 className="animate-spin" />}Accepter l’invitation</Button>
  );
}
