import { AtSign, Camera, Check, CloudUpload, Mail, Share2, TriangleAlert } from "lucide-react";
import type { MarketingDictionary } from "@/marketing/types";
import { cn } from "@/lib/utils";
import { Container, DemoBadge, SectionHeading } from "./ui";
import { brand } from "./brand";

const ICONS = [AtSign, Camera, Share2, CloudUpload];

/** "Your receipts arrive on their own": the ways documents reach Impekko, and the summary e-mail once they are processed. */
export function InboundSection({ t, demoBadge }: { t: MarketingDictionary["inbound"]; demoBadge: string }) {
  return (
    <section id="inbound" aria-labelledby="inbound-title" className="scroll-mt-20 py-20 sm:py-28">
      <Container>
        <SectionHeading id="inbound-title" eyebrow={t.eyebrow} title={t.title} body={t.body} />
        <div className="mt-12 grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-12">
          <ul className="grid gap-4 sm:grid-cols-2">
            {t.channels.map((c, i) => {
              const Icon = ICONS[i] ?? Mail;
              return (
                <li key={c.title} className="rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border">
                  <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><Icon className="size-5" aria-hidden /></span>
                  <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-fg">{brand(c.title)}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{brand(c.body)}</p>
                </li>
              );
            })}
          </ul>

          <figure className="relative">
            <div className="absolute -top-3 right-4 z-10"><DemoBadge>{demoBadge}</DemoBadge></div>
            <div aria-hidden className="rounded-3xl bg-surface p-5 shadow-pop ring-1 ring-border sm:p-6">
              <div className="flex items-center gap-3 border-b border-border pb-4">
                <span className="grid size-9 place-items-center rounded-full bg-brand text-white"><Mail className="size-4" /></span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-fg">{brand(t.mail.from)}</p>
                  <p className="truncate text-[12.5px] text-muted">{t.mail.subject}</p>
                </div>
              </div>
              <p className="mt-4 text-[14px] leading-relaxed text-fg">{t.mail.intro}</p>
              <ul className="mt-3 divide-y divide-border">
                {t.mail.items.map((it, i) => (
                  <li key={it.title} className="flex items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-fg">{it.title}</p>
                      <p className="truncate text-[12.5px] text-muted">{it.detail}</p>
                    </div>
                    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", i === 2 ? "bg-warning-soft text-[#8a5a00] dark:text-warning" : "bg-success-soft text-[#047857] dark:text-success")}>
                      {i === 2 ? <TriangleAlert className="size-3" /> : <Check className="size-3" strokeWidth={3} />}
                      {i === 2 ? t.mail.toCheck : t.mail.validated}
                    </span>
                  </li>
                ))}
              </ul>
              <span className="mt-4 inline-flex rounded-xl bg-brand px-4 py-2.5 text-[14px] font-semibold text-white">{t.mail.button}</span>
            </div>
            <figcaption className="mt-4 text-center text-[13px] text-muted">{t.mail.caption}</figcaption>
          </figure>
        </div>
      </Container>
    </section>
  );
}
