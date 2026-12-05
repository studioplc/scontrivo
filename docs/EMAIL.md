# E-mails

## Sortants (Brevo, relais SMTP)
- Compte Brevo partagé avec monsieur4x : domaine **impekko.com authentifié** (code Brevo TXT, DKIM `brevo1/brevo2._domainkey` en CNAME, DMARC `p=none`), expéditeur `Impekko <no-reply@impekko.com>`.
- Serveur : `SMTP_URL=smtp://<login>:<clé SMTP>@smtp-relay.brevo.com:587`, `MAIL_FROM`, `MAIL_REPLY_TO` (`.env`, jamais dans le code ni les journaux).
- Envois : mot de passe oublié (lien 1 h, usage unique, autres sessions fermées), invitations, notes de frais par e-mail.

## Entrants : reçus transférés par e-mail
- Chaque membre a une adresse personnelle `<jeton>@recus.impekko.com` (Paramètres › Reçus par e-mail), régénérable.
- DNS : `recus.impekko.com MX 10 inbound1.sendinblue.com.` et `MX 20 inbound2.sendinblue.com.` — les boîtes OVH de `impekko.com` ne sont pas concernées.
- Brevo poste chaque e-mail sur `POST /api/inbound/brevo?key=<INBOUND_WEBHOOK_SECRET>` ; la route met un job « inbound-email » en file, le worker télécharge les pièces jointes (API Brevo, `BREVO_API_KEY`) et les importe (source `EMAIL_FORWARD`). Sans pièce jointe, le message est enregistré en PDF.
- Garde-fous : adresse inconnue ignorée sans réponse, score de spam ≥ 10 ignoré, 60 documents/heure/membre, logos et signatures ignorés, doublons exacts non réimportés.
- Mise en place du webhook (une fois) : `docker compose run --rm --entrypoint "" web node_modules/.bin/tsx scripts/brevo-inbound-setup.ts`.
