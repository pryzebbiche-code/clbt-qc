# Manuel administrateur — CLBT-QC V1.0

## Rôles
| Rôle | Portée | Droits principaux |
|---|---|---|
| Super administrateur | Global | Tout, y compris utilisateurs, paramètres, unités |
| Chef de service | Global | Consultation, validation des séries, approbation des cibles, clôture des NC, audit, rapports |
| Responsable d'unité | Ses unités | Configuration, saisie, correction, cibles, NC, validation |
| Technicien / résident | Ses unités | Saisie, consultation, prise en charge des alertes, événements techniques |
| Auditeur | Global | Lecture seule, journal d'audit, rapports |
Les autorisations spécifiques (octroi/refus par fonctionnalité, unité ou automate) priment sur le rôle ; un refus l'emporte sur un octroi. Les droits sont vérifiés par PostgreSQL (RLS) : masquer un bouton n'est jamais la seule protection.

## Validation des comptes
Gestion des utilisateurs › onglet « En attente » › Gérer : choisir le rôle, cocher les unités, « Valider et activer ». Désactivation : bloque la connexion (Supabase Auth) et l'accès aux données. Réinitialisation du mot de passe : envoi d'un lien par e-mail.

## Configuration (Administration)
Ordre recommandé : Unités → Fabricants → Automates → Méthodes → Paramètres → (Gestion des lots) Matériaux et lots de contrôle → Niveaux → Valeurs cibles → Objectifs → Règles.
- **Niveau** = paramètre × automate × méthode × lot de contrôle × code (L1, L2…). Nombre de niveaux illimité ; libellé libre (bas, normal, pathologique, positif, proche du seuil…).
- **Nouveau lot** : créer le lot en statut « En évaluation », créer ses niveaux, les passer en parallèle (chevauchement), établir les cibles sur la période d'observation, approuver, puis passer le lot en « Actif » et l'ancien en « Retiré ».
- **Valeurs cibles** : manuelle (fabricant, laboratoire, groupe interlaboratoires) ou « Établir sur une période » avec exclusions justifiées ; toute version est créée en brouillon puis approuvée (permission `targets.approve`) ; une version approuvée est figée.
- **Objectifs analytiques** : TEa et source, valeur de référence et source (biais), CV objectif (alerte d'imprécision).
- **Règles** : par périmètre (laboratoire, méthode, automate, paramètre, paramètre × automate, niveau) ; « Hériter » supprime la surcharge.
- **Contrôles qualitatifs** : niveau de type « qualitatif » avec résultat attendu ; aucune règle statistique n'est appliquée. Les critères instrumentaux de toxicologie (temps de rétention, rapport d'ions, étalon interne…) ne sont pas encore modélisés (V1.1).

## Paramètres généraux
Identité du laboratoire (rapports), seuils des alertes planifiées, bouton d'exécution manuelle des alertes planifiées.

## Traçabilité
Historique › Journal d'audit : toute insertion/modification de configuration, résultat, cible, alerte, NC, droit, avec utilisateur, date, ancienne et nouvelle valeur, justification. Le journal est protégé contre la modification et la suppression (triggers). Les résultats ne sont jamais supprimés : correction ou annulation justifiées.

## Sauvegardes
Voir GUIDE_SUPABASE.md §7. Tester une restauration au moins une fois par an sur un projet de test.
