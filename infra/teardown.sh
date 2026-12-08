#!/usr/bin/env bash
# Delete the Spellweaver Cloud Run service and the secrets the deploy script made for it.
#   PROJECT_ID=my-project REGION=europe-west1 ./infra/teardown.sh
set -euo pipefail

if [[ -z "${PROJECT_ID:-}" ]]; then
  echo "ERROR: PROJECT_ID is required, e.g.: PROJECT_ID=my-gcp-project ./infra/teardown.sh" >&2
  exit 1
fi

SERVICE_NAME="${SERVICE_NAME:-spellweaver}"
REGION="${REGION:-europe-west1}"

if gcloud run services describe "$SERVICE_NAME" --project "$PROJECT_ID" --region "$REGION" >/dev/null 2>&1; then
  gcloud run services delete "$SERVICE_NAME" \
    --project "$PROJECT_ID" \
    --region "$REGION" \
    --quiet
  echo "Deleted Cloud Run service $SERVICE_NAME in $REGION."
else
  echo "No Cloud Run service $SERVICE_NAME in $REGION (already deleted)."
fi

# Secrets from DEPLOY_WITH_SERVER_KEY=1 (your key and the class code), if any
for secret in "${SERVICE_NAME}-gemini-key" "${SERVICE_NAME}-class-code"; do
  if gcloud secrets describe "$secret" --project "$PROJECT_ID" >/dev/null 2>&1; then
    gcloud secrets delete "$secret" --project "$PROJECT_ID" --quiet
    echo "Deleted secret $secret."
  fi
done
