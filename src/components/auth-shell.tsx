import { BRAND } from "@/lib/brand";
import { Logo } from "@/components/logo";

export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Logo className="mb-10" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-6 text-sm text-muted">{footer}</div>}
        </div>
      </div>
      <div className="relative hidden overflow-hidden bg-ink lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_70%_30%,rgba(101,88,245,0.55),transparent_70%),radial-gradient(40%_40%_at_20%_80%,rgba(16,185,129,0.25),transparent_70%)]" />
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <div className="mb-10 w-[340px] rotate-[-4deg] rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs text-white/70"><span>Justificatif analysé</span><span>Exemple fictif</span></div>
            <div className="mt-3 text-lg font-medium">Harbour Noodle Bar</div>
            <div className="text-sm text-white/70">Repas et réceptions · Déjeuner d’affaires</div>
            <div className="mt-4 flex items-end justify-between">
              <div className="tabular text-3xl font-semibold">HK$ 495,00</div>
              <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs text-emerald-300">Validé</span>
            </div>
          </div>
          <p className="max-w-md text-3xl font-semibold leading-tight tracking-tight">{BRAND.tagline}</p>
          <p className="mt-3 max-w-md text-white/70">Photographiez un reçu ou importez un PDF. DolceBazar extrait les informations, convertit les devises et classe vos dépenses — vous vérifiez et validez.</p>
        </div>
      </div>
    </div>
  );
}
