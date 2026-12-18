#!/usr/bin/env bash
# Applies pending supabase/migrations/*.sql files to the live Supabase project. Runs as the last
# step of render.yaml's buildCommand, after the app has built, so a migration lands only when the
# code that needs it is about to go live:
#   - Render builds a commit only once every GitHub check on it has passed (autoDeployTrigger:
#     checksPass), so a merge whose CI fails changes neither the code nor the database.
#   - If this push fails, the build fails, Render keeps serving the previous deploy on the
#     unchanged database, and verify-deploy.yml files a deploy-failed issue.
#   - If it succeeds, Render starts the new build and switches traffic once it's healthy, usually
#     within a minute or two. Only in that gap (or if the new build never becomes healthy) does the
#     old code run against the new schema, which is why migrations should stay backward compatible
#     (add first, drop or rename in a later release). See docs/operations.md's Deployment section.
#
# Render's pre-deploy command would be the usual home for this, but it isn't available on the free
# instance type this service runs on.
#
# Needs SUPABASE_DB_URL in the Render service's environment: the Supabase pooler connection string
# in *session* mode (port 5432), the same value as the GitHub secret of that name. Render's own
# DATABASE_URL is the transaction-mode string, which DDL can't rely on. With it unset the build
# fails on purpose rather than deploying code whose migration was never applied.
#
# The CLI version matches apply-migrations.yml's pin; raise both together.
set -euo pipefail

if [ -z "${SUPABASE_DB_URL:-}" ]; then
  echo "migrate-on-deploy: SUPABASE_DB_URL is not set on this Render service, so pending migrations" >&2
  echo "can't be applied. Add it in the Render dashboard (Environment), then redeploy." >&2
  exit 1
fi

npx --yes supabase@3.2.0 db push --db-url "$SUPABASE_DB_URL" --yes
