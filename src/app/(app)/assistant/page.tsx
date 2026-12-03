import Link from "next/link";
import { KeyRound } from "lucide-react";
import { requirePageContext } from "@/server/tenancy";
import { db } from "@/server/db";
import { resolveAiAccess } from "@/server/ai/usage";
import { isSuperAdminEmail } from "@/server/admin-emails";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { AssistantChat, type ChatMessage } from "@/components/assistant/chat";
import type { ProposalView } from "@/components/assistant/proposal-card";

export const metadata = { title: "Assistant" };

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string; c?: string }> }) {
  const ctx = await requirePageContext();
  const sp = await searchParams;
  const ai = await resolveAiAccess();

  if (!ai.apiKey || !ai.enabled) {
    return (
      <div className="space-y-6">
        <PageHeader title="Assistant IA" description="Posez vos questions sur vos dépenses en langage courant." />
        <EmptyState
          icon={KeyRound}
          title={!ai.enabled ? "Les fonctionnalités d’IA sont désactivées" : "L’assistant n’est pas encore disponible"}
          description="Le service d’IA n’est pas configuré sur cette plateforme pour le moment. Les réponses de l’assistant sont toujours calculées à partir de vos propres données."
          action={isSuperAdminEmail(ctx.user.email) ? <Button asChild><Link href="/admin/ai">Configurer l’IA</Link></Button> : undefined}
        />
      </div>
    );
  }

  // Resume the latest conversation (or the one in ?c=) unless a new question is being prefilled.
  const uuid = /^[0-9a-f-]{36}$/i;
  let conversationId = sp.c && uuid.test(sp.c) ? sp.c : undefined;
  if (!conversationId && !sp.q) {
    const last = await db.assistantMessage.findFirst({ where: { userId: ctx.userId, organizationId: ctx.orgId }, orderBy: { createdAt: "desc" }, select: { conversationId: true } });
    conversationId = last?.conversationId;
  }
  const rows = conversationId ? await db.assistantMessage.findMany({ where: { conversationId, userId: ctx.userId, organizationId: ctx.orgId }, orderBy: { createdAt: "asc" }, take: 100 }) : [];
  const initial: ChatMessage[] = rows.map((r) => {
    const c = (r.content ?? {}) as { text?: string; proposals?: ProposalView[]; tools?: string[] };
    return { id: r.id, role: r.role === "user" ? "user" : "assistant", text: c.text ?? "", proposals: c.proposals, tools: c.tools };
  });

  return (
    <div className="space-y-4">
      <PageHeader title="Assistant IA" description="Les chiffres proviennent de requêtes déterministes sur vos données. Les actions proposées nécessitent toujours votre confirmation." />
      <AssistantChat conversationId={conversationId ?? crypto.randomUUID()} initialMessages={initial} prefill={sp.q?.slice(0, 2000)} />
    </div>
  );
}
