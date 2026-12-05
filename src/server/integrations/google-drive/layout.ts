/** Folder and file names in the user's Drive (pure, unit-tested). */

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export type DriveScope = "mine" | "org";
export type DriveConfig = { scope?: DriveScope; rootFolderId?: string; folders?: Record<string, string> };

export function readConfig(raw: unknown): DriveConfig {
  const c = (raw && typeof raw === "object" ? raw : {}) as DriveConfig;
  return { scope: c.scope === "org" ? "org" : "mine", rootFolderId: c.rootFolderId, folders: c.folders ?? {} };
}

/** <root>/2026/12 - décembre/ — keyed "2026" and "2026/12" in the folder cache. */
export function receiptFolderPath(date: Date): { key: string; name: string }[] {
  const y = String(date.getUTCFullYear());
  const m = date.getUTCMonth();
  return [
    { key: y, name: y },
    { key: `${y}/${String(m + 1).padStart(2, "0")}`, name: `${String(m + 1).padStart(2, "0")} - ${MONTHS[m]}` },
  ];
}

export const dataFileName = (year: number) => `Dépenses ${year}.csv`;
export const dataVariant = (year: number) => `data:${year}`;

/** Extra receipts of one expense get a suffix so names never collide. */
export const extraSuffix = (isPrimary: boolean, documentId: string) => (isPrimary ? "" : `_${documentId.replace(/-/g, "").slice(-4)}`);

export function yearsOf(dates: Date[]): number[] {
  return [...new Set(dates.map((d) => d.getUTCFullYear()))].sort();
}
