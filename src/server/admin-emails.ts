/** Platform super administrators, set by the operator: SUPER_ADMIN_EMAILS="a@x.fr,b@y.fr". Never stored in the database. */
export function superAdminEmails() {
  return (process.env.SUPER_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isSuperAdminEmail(email: string | null | undefined) {
  return !!email && superAdminEmails().includes(email.trim().toLowerCase());
}
