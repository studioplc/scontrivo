"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button variant="secondary" size="sm" onClick={() => start(() => router.refresh())} disabled={pending}><RefreshCw className={pending ? "animate-spin" : ""} />Actualiser</Button>;
}
