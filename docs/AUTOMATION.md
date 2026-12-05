# Smart Autopilot — traitement automatique des dépenses

Objectif : « Photographiez, puis oubliez ». Un justificatif fiable est analysé, contrôlé, classé, converti
et validé sans intervention. L'utilisateur n'est sollicité que pour une exception, avec la question
précise à trancher.

## Modes (Paramètres › Traitement & automatisation)

| Mode | Comportement |
|---|---|
| **Autopilot** | Validation automatique dès que les contrôles essentiels passent. Les alertes mineures (montant inhabituel, catégorie manquante…) ne bloquent pas. |
| **Vérification intelligente** (défaut) | Validation automatique si aucun point, même mineur, n'est ouvert et si le score ≥ seuil (95 par défaut). |
| **Vérification manuelle** | L'IA prépare tout, rien n'est validé sans un humain. |

Un changement de mode n'est **jamais rétroactif** : les dépenses déjà validées ne sont pas modifiées.

## Pipeline (asynchrone, côté serveur)

```
Upload → RECEIVED → QUEUED → PREPROCESSING → ANALYZING (Mistral) → EXTRACTED → CHECKING → COMPLETED
                                                                                        ↘ ERROR
```

- `Document.processingStage` suit l'étape technique ; `Expense.validationStatus` porte la décision
  (`AUTO_VALIDATED`, `MANUALLY_VALIDATED`, `REVIEW_REQUIRED`, `CORRECTION_REQUIRED`, `DUPLICATE_DETECTED`).
- L'ancien `status` (`AnalysisStatus`) est conservé pour la compatibilité des écrans existants :
  AUTO_VALIDATED → `VALIDATED` (taux figé, `validatedById` nul), REVIEW_REQUIRED → `NEEDS_REVIEW`
  (`READY` si seul le mode manuel impose la vérification, `DUPLICATE_SUSPECTED` si doublon), CORRECTION_REQUIRED → `NEEDS_REVIEW`.
- Doublon **exact** (même SHA-256) : détecté dès l'import, aucune analyse ni nouvelle dépense
  (`Document.duplicateOfExpenseId`). Rien n'est jamais supprimé automatiquement.
- Erreur technique : jusqu'à 4 tentatives espacées (1 si « Nouvelle tentative automatique » est désactivée),
  puis `ERROR` et notification essentielle.

Code : `src/server/jobs/extract.ts` (étapes), `src/server/automation/pipeline.ts` (`decideExpense`),
`src/server/automation/engine.ts` (moteur pur, testé).

## Score de fiabilité (0–100)

Indicateur **interne et déterministe**, pas une probabilité garantie.

| Critère | Poids |
|---|---|
| Montant total | 20 |
| Devise | 15 |
| Date | 15 |
| Cohérence arithmétique (sous-total, taxes, service, pourboire, lignes) | 15 |
| Fournisseur | 10 |
| Qualité du document | 10 |
| Type de document | 10 |
| Catégorie | 5 |

- Une donnée absente rapporte 0 point ; un critère sans objet (ex. arithmétique sur un ticket sans détail) est retiré du dénominateur.
- Un champ confirmé ou corrigé par un humain (`manualOverrides`) compte comme certain.
- Seuils configurables : validation automatique ≥ 95, correction demandée < 75.

## Contrôles et décision

Ordre de décision (un score élevé ne contourne **jamais** un contrôle bloquant) :

1. Doublon exact → `DUPLICATE_DETECTED`
2. Contrôle bloquant de type correction (total ou date introuvable, photo illisible, plusieurs transactions, pas une dépense) → `CORRECTION_REQUIRED`
3. Autre contrôle bloquant (devise ou fournisseur absent, taux de change indisponible) → `REVIEW_REQUIRED`
4. Score < seuil bas → `CORRECTION_REQUIRED`
5. Mode manuel → `REVIEW_REQUIRED`
6. Point significatif (doublon probable, devise/total/date incertains, date future, avoir, règle de l'organisation, tentative d'injection…) → `REVIEW_REQUIRED`
7. Vérification intelligente : alerte mineure ou score < seuil haut → `REVIEW_REQUIRED`
8. Sinon → `AUTO_VALIDATED`

**Règles de l'organisation** (tous modes) : montant au-dessus d'un seuil (devise de base), catégories
et fournisseurs toujours vérifiés, avoirs/remboursements. Elles priment sur l'IA.

Spécificité Hong Kong : pas de TVA supposée ; une ligne de taxe est une alerte mineure, le « service charge » de 10 % est normal.

## Correction ciblée

Sur la fiche dépense, chaque point ouvert a sa propre carte avec l'action minimale : choisir la devise,
choisir parmi les totaux candidats, confirmer la date, saisir le taux ou le montant débité, « Conserver les deux » /
« Marquer comme doublon » (mise à l'écart réversible, justificatif conservé), « C'est correct » pour une alerte non bloquante.
Après chaque réponse, le moteur est relancé (`resolveIssue`, `src/server/automation/actions.ts`) ; quand plus rien n'est ouvert,
la dépense est validée (`MANUALLY_VALIDATED`). Le panneau « Décision de l'automatisation » détaille le score critère par critère,
le mode, le moteur, le modèle et la version du prompt.

## Apprentissage

Chaque correction d'un champ appris (fournisseur, catégorie, devise, montant, date…) est journalisée dans
`CorrectionLog` (par organisation, jamais partagée entre organisations), avec l'indicateur « corrigée après validation automatique ».
Une correction du nom de fournisseur crée un alias ; les corrections de catégorie alimentent les règles apprises existantes.

## Notifications

Préférence par utilisateur (Paramètres › Notifications) : toutes, anomalies uniquement (défaut), résumé quotidien,
résumé hebdomadaire, essentiel seulement. Les résumés sont envoyés par le worker (tâche horaire `digest`).

## Écran après capture (mobile)

« Enregistré sur cet appareil » (hors ligne) → « Justificatif reçu — vous pouvez fermer l'application » → carte résultat :
« Dépense enregistrée automatiquement — Aucune action requise », point(s) à vérifier, ou erreur.
Suivi via `GET /api/documents/:id/status` (authentifié, sans URL publique).

## Statistiques

Paramètres › Traitement & automatisation › Performance (30 jours) : taux de validation automatique, de vérification,
de correction, précision des validations automatiques (part non corrigée ensuite), doublons, erreurs, temps de traitement
(médiane et moyenne), coût moyen d'analyse.

## Limites connues (à ne pas présenter comme opérationnel)

- **Gmail n'est pas disponible** (intégration retirée). **Google Drive** : copie des justificatifs et d'un CSV annuel dans le Drive de chaque membre, voir [GOOGLE_DRIVE.md](GOOGLE_DRIVE.md).
- Le redressement de perspective et l'amélioration d'image sont faits **côté navigateur** à la capture ; le serveur ne fait qu'optimiser et mesurer le flou.
- Détection de doublons visuels limitée à l'empreinte perceptuelle (dHash) ; pas de modèle de similarité d'image.
- Le score est une heuristique calibrée sur des règles, pas un modèle statistique entraîné ; les seuils sont à ajuster avec les statistiques réelles.
- Les vignettes ne sont générées que pour les images (pas encore pour les PDF).

## Tests

`tests/unit/automation-engine.test.ts` : scénarios ticket HKD avec service, facture PDF EUR, devise manquante ou ambiguë,
totaux candidats, photo illisible, doublon exact et probable, taux indisponible, règles d'organisation, avoir,
document non-dépense, différences entre modes, champs confirmés et acquittements, taxe à Hong Kong.
