"use client";
import { Command } from "cmdk";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import * as D from "@radix-ui/react-dialog";
import { Camera, FileText, Receipt, Search, Sparkles, Store, Upload } from "lucide-react";
import { NAV } from "./nav";
import { formatMoney } from "@/lib/money";
import { formatDate } from "@/lib/utils";

type Hit = { type: "expense" | "supplier" | "report"; id: string; title: string; subtitle: string; amount?: string; currency?: string; date?: string; href: string };

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("open-command", onOpen); };
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) setHits(((await r.json()) as { hits: Hit[] }).hits);
      } catch {}
      setLoading(false);
    }, 160);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);

  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-50 bg-ink/40 backdrop-blur-[2px]" />
        <D.Content className="fixed left-1/2 top-[12vh] z-50 w-[min(640px,94vw)] -translate-x-1/2 overflow-hidden rounded-2xl border border-border bg-surface shadow-pop" aria-describedby={undefined}>
          <D.Title className="sr-only">Rechercher</D.Title>
          <Command shouldFilter={false} loop className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-subtle">
            <div className="flex items-center gap-2 border-b border-border px-4">
              <Search className="size-4 text-muted" />
              <Command.Input value={q} onValueChange={setQ} placeholder="Essayez « Anthropic 2026 », « > 500 HKD », « non remboursé »…" className="h-13 flex-1 bg-transparent py-4 text-[15px] outline-none placeholder:text-subtle" />
              {loading && <span className="size-3 animate-spin rounded-full border-2 border-brand border-t-transparent" />}
            </div>
            <Command.List className="max-h-[60vh] overflow-y-auto p-2">
              <Command.Empty className="py-10 text-center text-sm text-muted">Aucun résultat.</Command.Empty>
              {hits.length > 0 && (
                <Command.Group heading="Résultats">
                  {hits.map((h) => (
                    <Item key={h.type + h.id} onSelect={() => go(h.href)} icon={h.type === "supplier" ? Store : h.type === "report" ? FileText : Receipt}>
                      <span className="min-w-0 flex-1"><span className="block truncate">{h.title}</span><span className="block truncate text-xs text-muted">{h.subtitle}{h.date ? ` · ${formatDate(h.date)}` : ""}</span></span>
                      {h.amount && h.currency && <span className="tabular text-sm">{formatMoney(h.amount, h.currency)}</span>}
                    </Item>
                  ))}
                </Command.Group>
              )}
              {q.trim().length >= 2 && (
                <Command.Group heading="Recherche">
                  <Item onSelect={() => go(`/expenses?q=${encodeURIComponent(q)}`)} icon={Search}>Voir toutes les dépenses correspondant à « {q} »</Item>
                  <Item onSelect={() => go(`/assistant?q=${encodeURIComponent(q)}`)} icon={Sparkles}>Demander à l’assistant IA : « {q} »</Item>
                </Command.Group>
              )}
              <Command.Group heading="Actions">
                <Item onSelect={() => go("/capture")} icon={Camera}>Capturer un justificatif</Item>
                <Item onSelect={() => go("/inbox?upload=1")} icon={Upload}>Importer des documents</Item>
                <Item onSelect={() => go("/reports/new")} icon={FileText}>Nouvelle note de frais</Item>
              </Command.Group>
              <Command.Group heading="Aller à">
                {NAV.map((n) => <Item key={n.href} onSelect={() => go(n.href)} icon={n.icon}>{n.label}</Item>)}
              </Command.Group>
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Item({ children, onSelect, icon: Icon }: { children: React.ReactNode; onSelect: () => void; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Command.Item onSelect={onSelect} className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm data-[selected=true]:bg-surface-2">
      <Icon className="size-4 shrink-0 text-muted" />
      {children}
    </Command.Item>
  );
}
