# Manuel utilisateur — CLBT-QC V1.0

## Connexion et installation
Se connecter avec l'adresse e-mail et le mot de passe. Première utilisation : « Demander un compte » ; l'accès est ouvert après validation par l'administrateur.
Installer l'application : Android/Chrome « Installer », iPhone/Safari « Partager › Sur l'écran d'accueil », ordinateur : icône d'installation de la barre d'adresse. Une connexion Internet est nécessaire ; l'indicateur « Connecté / Hors ligne » figure en haut de l'écran.

## Saisir des contrôles
1. **Saisie des contrôles** : choisir l'automate, vérifier l'identifiant de série (proposé automatiquement) et la date/heure.
2. **Saisie groupée** (recommandée) : un tableau par paramètre et par niveau. Entrée ou ↓ : ligne suivante ; coller directement un bloc copié depuis Excel ; « Importer CSV/XLSX » (en-tête : Paramètre ; Unité ; L1 ; L2 ; …). Virgule ou point décimal acceptés. Le Z prévisualisé est indicatif.
3. « Valider et enregistrer » : le serveur calcule le Z-score et les règles puis confirme l'enregistrement **dans la base** (panneau vert). En cas d'erreur, rien n'est enregistré.
4. Si un résultat existe déjà pour un niveau de la série, l'application demande de confirmer une **répétition** : le résultat initial est conservé.
5. Série **incomplète** = tous les niveaux attendus ne sont pas saisis : elle n'est jamais considérée comme conforme.
6. Série **rejetée** : une non-conformité est ouverte ; ne pas valider les résultats patients de la série avant décision du biologiste (l'application n'est pas reliée au SIL).

3. **Fichier par paramètre** (onglet « Fichier par paramètre ») : pour reprendre un historique ou saisir plusieurs jours d'un même paramètre.
   - Choisir l'automate puis le paramètre ; **Télécharger le modèle Excel** (colonnes Date ; Heure ; Série ; un niveau par colonne ; Commentaire, et une feuille « Mode d'emploi » avec les lots et cibles).
   - Une ligne = une série. Date JJ/MM/AAAA obligatoire ; heure par défaut 08:00 ; série par défaut AAAAMMJJ-1.
   - **Importer le fichier rempli** : contrôle ligne par ligne (date, valeurs, cible approuvée à la date) et prévisualisation du Z. Rien n'est enregistré avant « Enregistrer N série(s) ».
   - Les lignes sont envoyées une à une, dans l'ordre chronologique, au serveur qui applique les règles de Westgard ; une ligne déjà enregistrée est ignorée (pas de répétition implicite). On peut arrêter puis reprendre.
   - **Exporter** (même onglet) : classeur Excel du paramètre sur une période — données détaillées (Z, règles, statuts), tableau au format du modèle, statistiques par niveau.

## Lire les cartes
Cartes de Levey-Jennings : moyenne, ±1, ±2, ±3 ET ; ● vert conforme, ▲ orange avertissement, ✕ rouge rejet, ○ gris contrôle manquant ; lignes bleues = événements (C calibration, M maintenance, L lot de réactif, A action corrective, T nouvelle cible). Survoler ou toucher un point pour le détail ; boutons zoom, navigation, PNG, impression/PDF, plein écran. Mode « Multiniveau » : niveaux superposés en Z-scores, chaque niveau avec sa couleur et son symbole.

## Supervision (QC Monitoring Center)
Grille de 1 à 16 cartes ou personnalisée ; modes multiniveau, individuel, une carte par niveau ; filtres unité, automate, lot, paramètres, niveaux, période (7 à 365 jours ou personnalisée), statut ; tri par gravité ou glisser-déposer ; clic sur le titre pour agrandir ; vues favorites ; plein écran pour l'écran du laboratoire ; actualisation temps réel.

## Alertes, non-conformités, actions
- Alertes : prendre en charge → en cours → résoudre (commentaire obligatoire) → clôturer.
- Non-conformités : documenter causes, vérifications, impact patients, décision du biologiste (obligatoire pour clôturer), actions correctives et vérification d'efficacité ; décision sur la série (investigation, validée après action corrective, rejet confirmé).

## Historique, corrections, rapports
Historique : filtres, export CSV/Excel ; « Corriger » ou « Annuler » exigent une justification (la valeur d'origine reste visible) ; « Révisions » affiche l'historique d'un résultat. Rapports : quotidien à annuel ou personnalisé, par unité, automate, paramètre, niveau, lot ou non-conformité ; impression A4/PDF, Excel, CSV.
