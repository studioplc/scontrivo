import type { Locale } from "@/marketing/locale";
import type { MarketingDictionary } from "@/marketing/types";
import { ReceiptDemo } from "./receipt-demo";
import { Container, SectionHeading } from "./ui";

export function DemoSection({ t, locale, signupHref = "/signup" }: { t: MarketingDictionary; locale: Locale; signupHref?: string }) {
  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-20 pt-28 sm:pt-36">
      <Container>
        <SectionHeading id="demo-title" eyebrow={t.demo.eyebrow} title={t.demo.title} body={t.demo.subtitle} />
        <div className="mt-10">
          <ReceiptDemo t={t.demo} common={t.common} locale={locale} signupHref={signupHref} />
        </div>
      </Container>
    </section>
  );
}
