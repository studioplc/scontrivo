import Link from "next/link";
import { ArrowRight, Server, Fingerprint, LockKeyhole, KeyRound, Share2, Download } from "lucide-react";
import type { MarketingDictionary } from "@/marketing/types";
import { btn, Container, SectionHeading } from "./ui";

const ICONS = [Server, Fingerprint, LockKeyhole, KeyRound, Share2, Download];

export function PrivacySection({ t, securityHref }: { t: MarketingDictionary["privacy"]; securityHref: string }) {
  return (
    <section aria-labelledby="privacy-title" className="bg-surface-2/60 py-20 sm:py-28">
      <Container>
        <SectionHeading id="privacy-title" eyebrow={t.eyebrow} title={t.title} body={t.body} />
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {t.points.map((p, i) => {
            const Icon = ICONS[i] ?? Server;
            return (
              <li key={p.title} className="rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border">
                <span className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand"><Icon className="size-5" aria-hidden /></span>
                <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.01em] text-fg">{p.title}</h3>
                <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{p.body}</p>
              </li>
            );
          })}
        </ul>
        <div className="mt-10 flex justify-center">
          <Link href={securityHref} className={btn.ghostLight}>
            {t.link} <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
      </Container>
    </section>
  );
}
