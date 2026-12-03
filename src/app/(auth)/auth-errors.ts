/** Maps Better Auth error codes (English messages) to French UI messages. */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "E-mail ou mot de passe incorrect.",
  INVALID_EMAIL: "Adresse e-mail invalide.",
  INVALID_PASSWORD: "Mot de passe incorrect.",
  USER_NOT_FOUND: "Aucun compte ne correspond à cet e-mail.",
  EMAIL_NOT_VERIFIED: "Votre adresse e-mail n’est pas encore vérifiée.",
  PASSWORD_TOO_SHORT: "Le mot de passe est trop court (10 caractères minimum).",
  PASSWORD_TOO_LONG: "Le mot de passe est trop long.",
  USER_ALREADY_EXISTS: "Un compte existe déjà avec cet e-mail.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Un compte existe déjà avec cet e-mail. Utilisez une autre adresse.",
  FAILED_TO_CREATE_USER: "Impossible de créer le compte.",
  SESSION_EXPIRED: "Votre session a expiré. Reconnectez-vous.",
  INVALID_CODE: "Code invalide.",
  INVALID_BACKUP_CODE: "Code de secours invalide.",
  INVALID_TWO_FACTOR_COOKIE: "Session de vérification expirée. Reconnectez-vous.",
  TOO_MANY_ATTEMPTS: "Trop de tentatives. Réessayez plus tard.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Trop de tentatives. Demandez un nouveau code.",
};

export function authErrorMessage(error: { code?: string; message?: string; status?: number } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code];
  if (error.status === 429) return "Trop de tentatives. Réessayez dans quelques instants.";
  return fallback;
}

/** Better Auth sends errors back as ?error=<code>. */
export function socialErrorMessage(code: string | undefined) {
  if (!code) return null;
  const c = code.toLowerCase();
  if (c.includes("signup") || c.includes("sign_up") || c.includes("unable_to_create_user") || c.includes("forbidden")) return "Aucun compte n’existe pour cette adresse et les inscriptions sont fermées sur ce serveur. Demandez une invitation.";
  if (c.includes("email") && c.includes("not") && c.includes("found")) return "Votre compte Google ou Apple ne partage pas d’adresse e-mail. Autorisez le partage de l’e-mail et réessayez.";
  if (c.includes("access_denied")) return "Connexion annulée.";
  return "La connexion avec Google ou Apple a échoué. Réessayez ou utilisez votre e-mail.";
}
