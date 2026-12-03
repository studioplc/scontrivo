import { Check, KeyRound, ScanText } from "lucide-react";
import type { MarketingDictionary } from "@/marketing/types";
import { Container, SectionHeading } from "./ui";

/** Home-page section: the platform AI (Mistral, configured by the operator) and how its API key is handled. */
export function AiProviders({ t }: { t: MarketingDictionary }) {
  const a = t.aiProviders;
  const data = a.card;
  return (
    <section aria-labelledby="ai-providers-title" className="py-20 sm:py-28">
      <Container>
        <SectionHeading id="ai-providers-title" eyebrow={a.eyebrow} title={a.title} body={a.subtitle} />
        <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2">
          <article className="flex flex-col rounded-3xl bg-surface p-6 shadow-card ring-1 ring-border">
            <span className="grid size-11 place-items-center rounded-2xl bg-[#fff1e0] text-[#b4530b]"><ScanText className="size-5" aria-hidden /></span>
            <h3 className="mt-5 text-[19px] font-semibold tracking-[-0.02em] text-fg">
              {data.title} <span className="font-normal text-muted">· {data.vendor}</span>
            </h3>
            <p className="mt-2 flex-1 text-[15px] leading-relaxed text-muted">{data.body}</p>
            <div className="mt-5 rounded-xl bg-surface-2 px-3 py-2 text-[12.5px]">
              <span className="text-muted">{a.sentTo}: </span>
              <span className="font-medium text-fg">{data.vendor}</span>
            </div>
            <ul className="mt-4 space-y-2">
              {data.points.map((p) => (
                <li key={p} className="flex gap-2 text-[14px] text-fg">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  {p}
                </li>
              ))}
            </ul>
          </article>
          <article className="flex flex-col rounded-3xl border border-dashed border-border-strong p-6">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-surface-2 text-muted"><KeyRound className="size-5" aria-hidden /></span>
            <h3 className="mt-5 text-[19px] font-semibold tracking-[-0.02em] text-fg">{a.keys.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">{a.keys.body}</p>
          </article>
        </div>
        <p className="mt-6 text-center text-[12.5px] text-muted">{a.disclaimer}</p>
      </Container>
    </section>
  );
}
