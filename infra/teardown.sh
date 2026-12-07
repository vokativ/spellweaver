#!/usr/bin/env bash
# Delete the Spellweaver Cloud Run service.
#   PROJECT_ID=my-project REGION=europe-west1 ./infra/teardown.sh
set -euo pipefail

if [[ -z "${PROJECT_ID:-}" ]]; then
  echo "ERROR: PROJECT_ID is required, e.g.: PROJECT_ID=my-gcp-project ./infra/teardown.sh" >&2
  exit 1
fi

SERVICE_NAME="${SERVICE_NAME:-spellweaver}"
REGION="${REGION:-europe-west1}"

gcloud run services delete "$SERVICE_NAME" \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --quiet

echo "Deleted Cloud Run service $SERVICE_NAME in $REGION."
