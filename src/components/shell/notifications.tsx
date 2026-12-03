"use client";
import * as Popover from "@radix-ui/react-popover";
import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { relativeTime } from "@/lib/utils";

type N = { id: string; title: string; body: string | null; href: string | null; readAt: string | null; createdAt: string; type: string };

export function NotificationsButton() {
  const [items, setItems] = useState<N[]>([]);
  const [unread, setUnread] = useState(0);
  const load = useCallback(async () => {
    const r = await fetch("/api/notifications").catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as { items: N[]; unread: number };
    setItems(j.items);
    setUnread(j.unread);
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);
  const markAll = async () => {
    await fetch("/api/notifications", { method: "POST" });
    load();
  };
  return (
    <Popover.Root onOpenChange={(o) => o && load()}>
      <Popover.Trigger className="relative grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg" aria-label={`Notifications${unread ? ` (${unread} non lue${unread > 1 ? "s" : ""})` : ""}`}>
        <Bell className="size-[18px]" />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-danger ring-2 ring-bg" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 w-[min(380px,94vw)] rounded-2xl border border-border bg-surface shadow-pop">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="text-sm font-semibold">Notifications</span>
            {unread > 0 && <button onClick={markAll} className="flex items-center gap-1 text-xs text-brand"><CheckCheck className="size-3.5" />Tout marquer comme lu</button>}
          </div>
          <div className="max-h-[420px] overflow-y-auto p-1.5">
            {items.length === 0 && <p className="px-4 py-10 text-center text-sm text-muted">Vous êtes à jour.</p>}
            {items.map((n) => (
              <Link key={n.id} href={n.href ?? "#"} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{n.title}</span>
                  {n.body && <span className="line-clamp-2 block text-xs text-muted">{n.body}</span>}
                  <span className="text-[11px] text-subtle">{relativeTime(n.createdAt)}</span>
                </span>
              </Link>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
