# Audit technique et scientifique de la V0.2 (CLBT-QC)

Date : 8 décembre 2026 · Périmètre : archive `CLBT-QC-v0.2.zip` (17 fichiers, ≈ 112 lignes minifiées).

## 1. Constats vérifiés (exécution réelle)

| Vérification | Résultat observé |
|---|---|
| `npm install` | OK (37 paquets) |
| `tsc --noEmit` | OK (aucune erreur) |
| `npm test` (4 tests `node:test`) | 4/4 réussis |
| `next build` | **Réussi** (Next 15.5) ; Next a réécrit `tsconfig.json` (isolatedModules, esModuleInterop) |
| Intégration Supabase | Non testable dans la V0.2 (aucun test) |

Le prototype compile donc, contrairement à ce que laissait craindre la liste des limites ; ses faiblesses sont d'architecture, de sécurité et de science.

## 2. Architecture
- Application monopage (`app/page.tsx`, 9 lignes minifiées ≈ 6 000 caractères) : état, accès base, moteur, rendu et export mélangés ; non maintenable.
- Aucun routage, aucune séparation serveur/client, aucune route API : tout s'exécute dans le navigateur.
- **Bascule silencieuse en démonstration** si les variables Supabase manquent (`db ? … : demos`) : contraire à l'exigence n° 23 (risque de saisir des données réelles dans un mode non persistant).
- Pas de Tailwind, shadcn/ui, Lucide ni Recharts (exigés) ; CSS minimal non accessible (pas de mode sombre).

## 3. Base de données et sécurité
- 3 tables (`profiles`, `targets`, `results`) ; cible, lot, automate, méthode stockés en texte libre dans `targets` : aucune normalisation, aucune version de cible (modifier la moyenne réécrirait l'historique).
- `unique(target_id, run)` interdit toute **répétition** d'un contrôle dans une série.
- RLS présente mais 3 rôles seulement, sans périmètre par unité ; aucune politique UPDATE/DELETE (correct), mais aucun mécanisme de correction tracée.
- Pas de journal d'audit, pas de trigger, pas de transaction regroupant résultat, violations et alertes.
- Pas de création automatique de profil à l'inscription (insertion SQL manuelle).

## 4. Moteur statistique (`lib/qc.ts`)
| Point | Constat | Gravité |
|---|---|---|
| Alertes | Recalculées à chaque rendu côté client, jamais persistées | Majeure |
| Historique | `history.filter(... x.date <= p.date ...)` compare des chaînes ISO : correct, mais les points de même date sont ordonnés arbitrairement | Mineure |
| R_4s | Implémentée entre niveaux d'une même série (correct sur le principe) mais via `history.some(...)` qui inclut des points **postérieurs** au candidat | Majeure |
| 2/3_2s | Déclenchée même si le dernier point n'est pas en cause (re-signalement de violations anciennes) | Modérée |
| Règles inter-niveaux (2_2s, 4_1s, 10x) | Non implémentées (séquences limitées à un niveau) | Majeure |
| Répétitions | Non gérées (chaque point compte dans la séquence) | Majeure |
| Statut de série | Absent : une série incomplète apparaît conforme | Majeure |
| Configuration | Règles choisies par cible, sans portée (intra/inter-séries) ni gravité configurable ; 7T non identifiée comme règle complémentaire | Modérée |
| Graphique | Points bornés à ±4 ET (« affichés en bordure ») : un point à 6 ET est déformé | Modérée |
| Statistiques | ET échantillonnal correct ; CV calculé seulement si moyenne > 0 (correct) | — |

## 5. PWA
- Manifeste et service worker présents ; le SW n'intercepte rien (pas de page hors ligne) ; icônes non « maskable » ; pas de bouton d'installation ni d'instructions iOS dans l'interface.

## 6. Décision : refonte ciblée, justifiée
La V0.2 ne contient pas de couche réutilisable en l'état : son modèle de données (cibles en texte libre, unicité bloquant les répétitions) et son exécution client du moteur sont incompatibles avec les exigences ISO 15189 (traçabilité, versionnement, alertes persistantes). **Conservés et repris** : la logique de calcul du Z-score et de l'ET échantillonnal, la liste des 13 règles, les choix d'interface (filtres de supervision, superposition des niveaux en Z-scores, périodes), la politique « aucune donnée en cache » du service worker, la stratégie d'hébergement (GitHub/Vercel/Supabase). **Données existantes** : migration non destructive `20261208000005_migrate_v02_data.sql` (tables V0.2 conservées intactes, données recopiées dans le nouveau modèle, idempotente — testée).
