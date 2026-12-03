import type { Role } from "@/generated/prisma/enums";

export const PERMISSIONS = [
  "expense:read:own",
  "expense:read:all",
  "expense:write:own",
  "expense:write:all",
  "expense:delete",
  "report:approve",
  "report:pay",
  "settings:org",
  "settings:ai",
  "users:manage",
  "categories:manage",
  "export",
  "system:health",
  "billing:manage", // Owner / Administrator only (ALL)
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<Role, Set<Permission>> = {
  OWNER: ALL,
  ADMINISTRATOR: ALL,
  FINANCE_MANAGER: new Set<Permission>([
    "expense:read:own", "expense:read:all", "expense:write:own", "expense:write:all", "expense:delete",
    "report:approve", "report:pay", "categories:manage", "export",
  ]),
  ACCOUNTANT: new Set<Permission>(["expense:read:own", "expense:read:all", "expense:write:own", "expense:write:all", "export", "categories:manage"]),
  APPROVER: new Set<Permission>(["expense:read:own", "expense:read:all", "expense:write:own", "report:approve"]),
  EMPLOYEE: new Set<Permission>(["expense:read:own", "expense:write:own", "expense:delete"]),
  READ_ONLY: new Set<Permission>(["expense:read:own", "expense:read:all"]),
};

export function can(role: Role, perm: Permission) {
  return ROLE_PERMISSIONS[role].has(perm);
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Propriétaire",
  ADMINISTRATOR: "Administrateur",
  FINANCE_MANAGER: "Responsable financier",
  ACCOUNTANT: "Comptable",
  APPROVER: "Approbateur",
  EMPLOYEE: "Employé",
  READ_ONLY: "Lecture seule",
};
