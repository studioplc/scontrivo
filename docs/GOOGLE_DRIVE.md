# Copie dans Google Drive

Chaque membre peut connecter **son** Google Drive (Paramètres › Google Drive). Une seule autorisation Google, puis tout est automatique.

## Ce qui est copié

```
Impekko/
  2026/
    Dépenses 2026.csv                       ← toutes les colonnes d'export, mis à jour en place
    12 - décembre/
      2026-12-03_UBER_HKD-185.00_EXP-001245.jpg   ← original, jamais modifié
```

- Portée : les dépenses du membre ; un membre ayant l'autorisation d'export peut choisir « toute l'organisation ».
- Un reçu est copié dès que son analyse est terminée (statut hors RECEIVED / PROCESSING / ERROR), les dépenses de démo sont exclues.
- **Rien n'est jamais supprimé ni déplacé dans Drive** : une dépense supprimée dans l'application reste dans Drive ; le CSV annuel est réécrit (Drive garde les révisions).
- Si l'utilisateur supprime ou met à la corbeille le dossier racine, il est recréé et tout est recopié.
- Déconnexion : le jeton est révoqué chez Google et effacé ; les fichiers déjà copiés restent.

## Fonctionnement

- OAuth 2.0 « web server » sans SDK (`src/server/integrations/google-drive/oauth.ts`), scope **`drive.file`** + `openid email` :
  l'application ne voit que les fichiers qu'elle a créés. Scope non sensible : **pas de vérification de sécurité Google**.
- Jetons chiffrés AES-256-GCM (`ENCRYPTION_KEY`) dans `IntegrationCredential`, jamais renvoyés au navigateur.
- État CSRF : cookie httpOnly de 10 minutes lié à l'organisation active.
- Worker : file `drive-sync` (concurrence 1, un job par intégration), déclenchée après chaque analyse réussie (+30 s),
  à la connexion, par « Synchroniser », et par un balayage toutes les 15 minutes (reprises, CSV des dépenses modifiées).
  Lots de 40, 400 fichiers par exécution au plus.
- Erreurs : autorisation retirée → statut « À vérifier » + bouton « Reconnecter » ; Drive plein → message, reprise automatique.

## Configuration (Google Cloud Console, même client OAuth que « Continuer avec Google »)

1. **API et services › Bibliothèque** : activer **Google Drive API** dans le projet.
2. **Identifiants › client OAuth Web** : ajouter l'URI de redirection autorisée
   `https://<APP_URL>/api/integrations/google-drive/callback` (ex. `https://depenses.studioplc.fr/api/integrations/google-drive/callback`).
3. **Écran de consentement › Accès aux données** : ajouter le scope `.../auth/drive.file` (non sensible).

Variables : `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `APP_URL`. Sans elles, le bouton est affiché mais désactivé.
