export const usd = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", minimumFractionDigits: n > 0 && n < 1 ? 4 : 2, maximumFractionDigits: n > 0 && n < 1 ? 4 : 2 }).format(n);
export const int = (n: number) => new Intl.NumberFormat("fr-FR").format(n);
export const ROLE: Record<string, string> = { OWNER: "Propriétaire", ADMINISTRATOR: "Administrateur", FINANCE_MANAGER: "Responsable financier", ACCOUNTANT: "Comptable", APPROVER: "Valideur", EMPLOYEE: "Collaborateur", READ_ONLY: "Lecture seule" };
export const PURPOSE: Record<string, string> = { extraction: "Analyse des justificatifs", assistant: "Assistant", insights: "Analyses" };
