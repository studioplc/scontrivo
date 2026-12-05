"use client";
import { useId, useMemo, useState } from "react";
import { Bike, Car, Zap } from "lucide-react";
import { MILEAGE, bracketFormula, mileageAllowance, type VehicleKind } from "@/marketing/mileage";
import { cn } from "@/lib/utils";

const ICONS: Record<VehicleKind, React.ElementType> = { car: Car, moto: Bike, moped: Bike };
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Interactive French mileage-allowance calculator (barème kilométrique). Everything runs in the browser. */
export function MileageCalculator() {
  const id = useId();
  const [kind, setKind] = useState<VehicleKind>("car");
  const [bandId, setBandId] = useState("5");
  const [km, setKm] = useState(8000);
  const [electric, setElectric] = useState(false);

  const bands = MILEAGE.vehicles[kind].bands;
  const band = bands.find((b) => b.id === bandId) ?? bands[0];
  const r = useMemo(() => mileageAllowance(band, km, electric), [band, km, electric]);
  const max = kind === "car" ? 40000 : 15000;

  const pick = (k: VehicleKind) => {
    setKind(k);
    setBandId(MILEAGE.vehicles[k].bands[k === "car" ? 2 : 0].id);
    if (k !== "car" && km > 15000) setKm(4000);
  };

  return (
    <div className="grid gap-6 rounded-3xl bg-surface p-5 shadow-pop ring-1 ring-border sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-10">
      <form className="space-y-6" onSubmit={(e) => e.preventDefault()} aria-label="Paramètres du calcul">
        <fieldset>
          <legend className="text-[14px] font-semibold text-fg">Véhicule</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(Object.keys(MILEAGE.vehicles) as VehicleKind[]).map((k) => {
              const Icon = ICONS[k];
              return (
                <label key={k} className={cn("flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl px-2 py-3 text-center text-[13px] font-medium ring-1 transition", kind === k ? "bg-brand-soft text-fg ring-brand" : "text-muted ring-border hover:bg-surface-2")}>
                  <input type="radio" name={`${id}-kind`} className="sr-only" checked={kind === k} onChange={() => pick(k)} />
                  <Icon className={cn("size-5", kind === k ? "text-brand" : "")} aria-hidden />
                  {MILEAGE.vehicles[k].label}
                </label>
              );
            })}
          </div>
        </fieldset>

        {bands.length > 1 && (
          <div>
            <label htmlFor={`${id}-band`} className="text-[14px] font-semibold text-fg">Puissance fiscale</label>
            <p className="text-[12.5px] text-muted">Indiquée en case P.6 de la carte grise.</p>
            <select id={`${id}-band`} value={band.id} onChange={(e) => setBandId(e.target.value)} className="mt-2 h-11 w-full rounded-xl bg-bg px-3 text-[15px] text-fg ring-1 ring-border focus:outline-none focus:ring-2 focus:ring-brand">
              {bands.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
          </div>
        )}

        <div>
          <label htmlFor={`${id}-km`} className="text-[14px] font-semibold text-fg">Kilomètres professionnels sur l’année</label>
          <div className="mt-2 flex items-center gap-3">
            <input id={`${id}-km`} type="number" inputMode="numeric" min={0} max={200000} step={100} value={Number.isFinite(km) ? km : 0} onChange={(e) => setKm(Math.max(0, Math.min(200000, Number(e.target.value) || 0)))} className="tabular h-11 w-36 rounded-xl bg-bg px-3 text-[15px] text-fg ring-1 ring-border focus:outline-none focus:ring-2 focus:ring-brand" />
            <span className="text-[14px] text-muted">km</span>
          </div>
          <input type="range" aria-label="Kilomètres (curseur)" min={0} max={max} step={100} value={Math.min(km, max)} onChange={(e) => setKm(Number(e.target.value))} className="mt-3 w-full accent-[var(--brand)]" />
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl p-3 ring-1 ring-border hover:bg-surface-2">
          <input type="checkbox" checked={electric} onChange={(e) => setElectric(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand)]" />
          <span>
            <span className="flex items-center gap-1.5 text-[14px] font-semibold text-fg"><Zap className="size-4 text-brand" aria-hidden />Véhicule 100 % électrique</span>
            <span className="block text-[12.5px] text-muted">Le montant est majoré de {Math.round(MILEAGE.electricBonus * 100)} %.</span>
          </span>
        </label>
      </form>

      <div className="flex flex-col rounded-2xl bg-ink p-6 text-white sm:p-7" aria-live="polite">
        <p className="text-[13px] font-medium uppercase tracking-[0.14em] text-white/60">Indemnités kilométriques</p>
        <p className="tabular mt-2 text-[clamp(2.5rem,1.8rem+3vw,3.5rem)] font-semibold leading-none tracking-[-0.04em]">{eur(r.amount)}</p>
        <p className="mt-2 text-[14px] text-white/70">pour {km.toLocaleString("fr-FR")} km, soit {km > 0 ? eur(r.amount / km) : eur(0)} par km</p>
        <dl className="mt-6 space-y-2.5 border-t border-white/10 pt-5 text-[14px]">
          <div className="flex justify-between gap-4"><dt className="text-white/60">Formule appliquée</dt><dd className="tabular text-right font-medium">{bracketFormula(r.bracket)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-white/60">Montant du barème</dt><dd className="tabular font-medium">{eur(r.base)}</dd></div>
          {electric && <div className="flex justify-between gap-4"><dt className="text-white/60">Majoration électrique</dt><dd className="tabular font-medium">+ {eur(r.bonus)}</dd></div>}
        </dl>
        <p className="mt-auto pt-6 text-[12.5px] leading-relaxed text-white/55">
          Calcul indicatif selon le {MILEAGE.publishedLabel}. Il couvre la dépréciation, l’entretien, les pneus, le carburant et l’assurance ; les péages et le stationnement se déduisent en plus, sur justificatifs.
        </p>
      </div>
    </div>
  );
}
