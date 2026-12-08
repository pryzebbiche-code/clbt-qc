#!/usr/bin/env bash
# Teste les migrations sur un PostgreSQL local (≥ 15) : installation neuve + reprise d'une base V0.2.
# Usage : bash supabase/tests/run_local.sh   (nécessite un accès superutilisateur « postgres » local)
set -euo pipefail
cd "$(dirname "$0")/.."
if command -v sudo >/dev/null; then SU="sudo -u postgres"; else SU="runuser -u postgres --"; fi
psu() { $SU psql -q -v ON_ERROR_STOP=1 "$@"; }
OWNER="psql -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U app_owner"
export PGPASSWORD=owner
for db in clbt_fresh clbt_v02 clbt_int clbt_demo; do psu -c "drop database if exists $db"; done
for r in anon authenticated service_role app_owner; do psu -c "drop role if exists $r" >/dev/null 2>&1 || true; done
psu -f tests/00_supabase_roles.sql
for db in clbt_fresh clbt_v02; do
  psu -c "create database $db owner app_owner"
  psu -d $db -f tests/00_supabase_stub.sql
done
echo "== Base V0.2 existante"
$OWNER -d clbt_v02 -f tests/01_v02_schema_reference.sql
$OWNER -d clbt_v02 -f tests/02_v02_legacy_data.sql
for f in migrations/*.sql; do $OWNER -d clbt_v02 -f "$f"; done
$OWNER -d clbt_v02 -t -c "select 'targets V0.2 conservées : ' || count(*) from targets union all select 'résultats V0.2 conservés : ' || count(*) from results union all select 'résultats repris : ' || count(*) from qc_results union all select 'profil admin V0.2 → ' || role_code || '/' || status from profiles"
echo "== Ré-exécution des migrations (idempotence)"
for f in migrations/*.sql; do $OWNER -d clbt_v02 -f "$f"; done
$OWNER -d clbt_v02 -t -c "select 'après ré-exécution, résultats repris : ' || count(*) from qc_results"
echo "== Installation neuve + tests fonctionnels"
for f in migrations/*.sql; do $OWNER -d clbt_fresh -f "$f"; done
$OWNER -d clbt_fresh -f tests/10_functional.sql 2>&1 | sed 's/^psql:[^:]*:[0-9]*: //'
echo "== Base d'intégration (tests TypeScript ↔ PostgreSQL)"
psu -c "drop database if exists clbt_int" && psu -c "create database clbt_int owner app_owner" && psu -d clbt_int -f tests/00_supabase_stub.sql
for f in migrations/*.sql; do $OWNER -d clbt_int -f "$f"; done
$OWNER -d clbt_int -f ../tests/integration/seed.sql
echo "INTEGRATION_DATABASE_URL=postgres://app_owner:owner@127.0.0.1/clbt_int"
