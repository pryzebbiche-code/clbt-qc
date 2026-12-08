# Journal des modifications

## [1.1.0] — 2026-12-08
- Saisie › onglet **Fichier par paramètre** : modèle Excel par paramètre et par automate, import en masse de plusieurs séries (une ligne par date) avec contrôle ligne par ligne, envoi chronologique au moteur serveur, arrêt/reprise ; export Excel du paramètre (données, tableau réimportable, statistiques).
- `lib/qc/param-import.ts` + 10 tests (dates Excel/JJ-MM-AAAA, heures, qualitatif, doublons, aller-retour .xlsx).

## [1.1.1] — 2026-12-08
- Fichier par paramètre simplifié en deux boutons : **Exporter le fichier Excel** (séries en base en gris + 200 lignes à remplir, mode d'emploi, détail, statistiques) et **Importer le fichier Excel** (valeurs déjà en base détectées et ignorées, seules les nouvelles sont enregistrées).

## [1.0.1] — 2026-12-08
- Migration 7 : retrait du droit d'exécution PUBLIC/anon sur les fonctions (faille détectée par le contrôle de sécurité Supabase) ; search_path figé partout.
- Données de démonstration : chargeur compact (41 Ko au lieu de 1,1 Mo), Z-scores au centième, identifiants déterministes.
- Projet Supabase de démonstration créé et chargé.

## [1.0.0] — 2026-12-08
### Refonte (justifiée dans docs/AUDIT_V0.2.md)
- Architecture App Router multipage ; moteur exécuté côté serveur ; enregistrement transactionnel `qc_commit`.
- Schéma Supabase normalisé (36 tables), RLS complète, 5 rôles, permissions par unité/automate/fonction, audit et immutabilité par triggers.
- Migration non destructive et idempotente des données V0.2 (tables V0.2 conservées).
### Ajouts
- Moteur : 13 règles avec portées intra-niveau, intra-série, inter-niveaux inter-séries ; R₄s strictement intra-série ; répétitions ; saisie rétrospective ; statut de série (incomplète ≠ conforme) ; configuration hiérarchique.
- Valeurs cibles versionnées, approuvées, établies sur période avec exclusions justifiées ; lots en évaluation (chevauchement).
- Saisie individuelle et groupée (clavier, copier-coller Excel, import CSV/XLSX, prévisualisation, doublons, unités, décimales).
- Cartes de Levey-Jennings interactives (événements, zoom, PNG, impression/PDF, plein écran) ; QC Monitoring Center (3 modes, grilles 1–16, vues favorites, glisser-déposer, plein écran, temps réel).
- Alertes persistantes et planifiées (Vercel Cron) ; non-conformités ; actions correctives ; décisions de série.
- Tableau de bord, statistiques, performances (biais, ET, Sigma), rapports A4/Excel/CSV, historique, journal d'audit, connexions.
- PWA complète (installation, page hors ligne, icônes maskable), mode sombre, navigation mobile inférieure.
- Données de démonstration (90 jours, 13 règles couvertes) générées par le moteur de production ; environnement démo distinct.
- Tests : 93 unitaires, 57 SQL, 10 d'intégration.
### Supprimé
- Bascule implicite en mode démonstration ; calcul des alertes dans le navigateur ; contrainte d'unicité bloquant les répétitions.

## [0.2.0] — prototype initial (ChatGPT)
