"use client";
import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, RotateCcw, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Markdown } from "./markdown";
import { ProposalCard, type ProposalView } from "./proposal-card";
import { clearConversation } from "@/app/(app)/assistant/actions";

export type ChatMessage = { id: string; role: "user" | "assistant"; text: string; proposals?: ProposalView[]; tools?: string[]; error?: boolean };

const EXAMPLES = [
  "Combien ai-je dépensé en logiciels cette année ?",
  "Quels sont mes principaux fournisseurs ce trimestre ?",
  "Quels abonnements est-ce que je paie, et combien coûtent-ils par an ?",
  "Qu’est-ce qui reste à rembourser ?",
  "Compare mes frais de déplacement de cette année avec l’an dernier",
  "Prépare une note de frais pour les dépenses non remboursées du mois dernier",
];

const TOOL_LABEL: Record<string, string> = {
  sum_expenses: "totaux des dépenses",
  top_suppliers: "principaux fournisseurs",
  list_subscriptions: "abonnements",
  list_unreimbursed: "dépenses non remboursées",
  compare_periods: "comparaison de périodes",
  find_expenses: "recherche de dépenses",
  propose_expense_report: "proposition de note de frais",
};

export function AssistantChat({ conversationId: initialId, initialMessages, prefill }: { conversationId: string; initialMessages: ChatMessage[]; prefill?: string }) {
  const [conversationId, setConversationId] = useState(initialId);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [input, setInput] = useState(prefill ?? "");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);
  useEffect(() => { inputRef.current?.focus(); }, []);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setInput("");
    setBusy(true);
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: "user", text: q }]);
    try {
      const res = await fetch("/api/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId, message: q }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessages((m) => [...m, { id: `e${Date.now()}`, role: "assistant", text: data.error ?? "Une erreur s’est produite.", error: true }]);
      } else {
        setMessages((m) => [...m, { id: `a${Date.now()}`, role: "assistant", text: data.text, proposals: data.proposals, tools: data.toolsUsed }]);
      }
    } catch {
      setMessages((m) => [...m, { id: `e${Date.now()}`, role: "assistant", text: "Erreur réseau — veuillez réessayer.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (messages.length) await clearConversation(conversationId);
    setMessages([]);
    setConversationId(crypto.randomUUID());
    const url = new URL(window.location.href);
    url.searchParams.delete("q");
    url.searchParams.delete("c");
    window.history.replaceState(null, "", url);
    toast.success("Nouvelle conversation");
  }

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-[420px] flex-col rounded-xl border bg-card">
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="mx-auto max-w-xl py-8 text-center">
            <Sparkles className="mx-auto size-8 text-brand" />
            <p className="mt-3 font-medium">Interrogez vos dépenses</p>
            <p className="mt-1 text-sm text-muted-foreground">Les réponses sont calculées à partir de vos données par des requêtes déterministes — l’IA se contente de les expliquer.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => send(e)} className="rounded-full border px-3 py-1.5 text-xs hover:bg-muted">{e}</button>)}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div className={m.role === "user" ? "max-w-[85%] whitespace-pre-wrap rounded-2xl bg-primary px-4 py-2 text-sm text-primary-foreground" : `max-w-[92%] rounded-2xl border px-4 py-3 ${m.error ? "border-destructive/50 text-destructive" : "bg-background"}`}>
              {m.role === "user" ? m.text : <Markdown text={m.text} />}
              {m.proposals?.map((p, i) => <ProposalCard key={i} proposal={p} />)}
              {!!m.tools?.length && <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Wrench className="size-3" /> Données issues de : {m.tools.map((t) => TOOL_LABEL[t] ?? t).join(", ")}</p>}
            </div>
          </div>
        ))}
        {busy && <div className="flex justify-start"><div className="animate-pulse rounded-2xl border px-4 py-3 text-sm text-muted-foreground">Analyse de vos données…</div></div>}
        <div ref={endRef} />
      </div>
      <form className="flex items-end gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <Button type="button" variant="ghost" size="icon-sm" onClick={reset} title="Nouvelle conversation" aria-label="Nouvelle conversation"><RotateCcw className="size-4" /></Button>
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
          rows={1}
          maxLength={2000}
          placeholder="Posez une question sur vos dépenses…"
          aria-label="Message"
          className="max-h-40 min-h-10 flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button type="submit" disabled={busy || !input.trim()} aria-label="Envoyer"><Send className="size-4" /></Button>
      </form>
    </div>
  );
}
