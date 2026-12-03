/** French display labels for subscription enums (values stay English in the DB). */
export const FREQUENCY_LABEL: Record<string, string> = { weekly: "hebdomadaire", monthly: "mensuel", quarterly: "trimestriel", yearly: "annuel" };
export const FREQUENCY_UNIT: Record<string, string> = { weekly: "sem.", monthly: "mois", quarterly: "trim.", yearly: "an" };
export const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = { DETECTED: "à confirmer", CONFIRMED: "confirmé", DISMISSED: "ignoré", CANCELLED: "résilié" };
export const freqLabel = (f: string) => FREQUENCY_LABEL[f] ?? f;
