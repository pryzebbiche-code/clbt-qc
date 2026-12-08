# Guide de déploiement GitHub

1. Créer un dépôt **privé** `clbt-qc` (organisation du laboratoire ou compte personnel).
2. Décompresser l'archive, puis :
   ```bash
   cd clbt-qc
   git init && git add . && git commit -m "CLBT-QC V1.0"
   git branch -M main
   git remote add origin git@github.com:<compte>/clbt-qc.git
   git push -u origin main
   ```
3. Vérifier que `.env.local` n'est **pas** versionné (`.gitignore`). Aucun secret ne doit apparaître dans l'historique ; en cas d'erreur, révoquer immédiatement la clé dans Supabase.
4. Protéger `main` (Settings › Branches) : revue obligatoire, tests requis.
5. Intégration continue conseillée (GitHub Actions) : `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.
6. Versionnement : une branche par évolution, une étiquette par version validée (`git tag v1.0.0`), mise à jour de `CHANGELOG.md` et `PROJECT_STATUS.md`.
