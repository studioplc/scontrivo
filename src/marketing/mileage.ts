/**
 * French "barème kilométrique" (frais réels, impôt sur le revenu). Pure data + computation, shared by the public
 * calculator (client) and its page (server). Update every year when the new arrêté is published.
 * Brackets: amount = distance × rate + fixed (euros), by vehicle and fiscal horsepower.
 */
export type Bracket = { upTo: number | null; rate: number; fixed: number };
export type VehicleKind = "car" | "moto" | "moped";
export type PowerBand = { id: string; label: string; brackets: Bracket[] };

export const MILEAGE = {
  /** Income year the scale applies to, and where it comes from. */
  incomeYear: 2025,
  publishedLabel: "barème 2026 (revenus 2025)",
  sources: [
    { label: "service-public.gouv.fr", url: "https://www.service-public.gouv.fr/particuliers/actualites/A14686" },
    { label: "Bpifrance Création", url: "https://bpifrance-creation.fr/boiteaoutils/bareme-kilometrique" },
  ],
  checkedOn: "2026-12-05",
  electricBonus: 0.2,
  vehicles: {
    car: {
      label: "Voiture",
      bands: [
        { id: "3", label: "3 CV et moins", brackets: [{ upTo: 5000, rate: 0.529, fixed: 0 }, { upTo: 20000, rate: 0.316, fixed: 1065 }, { upTo: null, rate: 0.37, fixed: 0 }] },
        { id: "4", label: "4 CV", brackets: [{ upTo: 5000, rate: 0.606, fixed: 0 }, { upTo: 20000, rate: 0.34, fixed: 1330 }, { upTo: null, rate: 0.407, fixed: 0 }] },
        { id: "5", label: "5 CV", brackets: [{ upTo: 5000, rate: 0.636, fixed: 0 }, { upTo: 20000, rate: 0.357, fixed: 1395 }, { upTo: null, rate: 0.427, fixed: 0 }] },
        { id: "6", label: "6 CV", brackets: [{ upTo: 5000, rate: 0.665, fixed: 0 }, { upTo: 20000, rate: 0.374, fixed: 1457 }, { upTo: null, rate: 0.447, fixed: 0 }] },
        { id: "7", label: "7 CV et plus", brackets: [{ upTo: 5000, rate: 0.697, fixed: 0 }, { upTo: 20000, rate: 0.394, fixed: 1515 }, { upTo: null, rate: 0.47, fixed: 0 }] },
      ],
    },
    moto: {
      label: "Moto (plus de 50 cm³)",
      bands: [
        { id: "1-2", label: "1 ou 2 CV", brackets: [{ upTo: 3000, rate: 0.395, fixed: 0 }, { upTo: 6000, rate: 0.099, fixed: 891 }, { upTo: null, rate: 0.248, fixed: 0 }] },
        { id: "3-5", label: "3 à 5 CV", brackets: [{ upTo: 3000, rate: 0.468, fixed: 0 }, { upTo: 6000, rate: 0.082, fixed: 1158 }, { upTo: null, rate: 0.275, fixed: 0 }] },
        { id: "5+", label: "Plus de 5 CV", brackets: [{ upTo: 3000, rate: 0.606, fixed: 0 }, { upTo: 6000, rate: 0.079, fixed: 1583 }, { upTo: null, rate: 0.343, fixed: 0 }] },
      ],
    },
    moped: {
      label: "Cyclomoteur (50 cm³ ou moins)",
      bands: [{ id: "all", label: "Toutes puissances", brackets: [{ upTo: 3000, rate: 0.315, fixed: 0 }, { upTo: 6000, rate: 0.079, fixed: 711 }, { upTo: null, rate: 0.198, fixed: 0 }] }],
    },
  } satisfies Record<VehicleKind, { label: string; bands: PowerBand[] }>,
};

export type MileageResult = { amount: number; bracket: Bracket; base: number; bonus: number };

/** Annual allowance for `km` kilometres with the given band (euros, rounded to the cent). */
export function mileageAllowance(band: PowerBand, km: number, electric: boolean): MileageResult {
  const d = Math.max(0, Math.round(km));
  const bracket = band.brackets.find((b) => b.upTo == null || d <= b.upTo) ?? band.brackets[band.brackets.length - 1];
  const base = Math.round((d * bracket.rate + bracket.fixed) * 100) / 100;
  const bonus = electric ? Math.round(base * MILEAGE.electricBonus * 100) / 100 : 0;
  return { amount: Math.round((base + bonus) * 100) / 100, bracket, base, bonus };
}

/** "d × 0,636" or "(d × 0,357) + 1 395" in French notation. */
export function bracketFormula(b: Bracket) {
  const n = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
  return b.fixed ? `(d × ${n(b.rate)}) + ${n(b.fixed)} €` : `d × ${n(b.rate)}`;
}
