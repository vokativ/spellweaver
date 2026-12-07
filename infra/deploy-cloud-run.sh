#!/usr/bin/env bash
# Deploy Spellweaver to Google Cloud Run (scale-to-zero).
#
#   PROJECT_ID=my-project REGION=europe-west1 ./infra/deploy-cloud-run.sh
#
# By default the service is deployed WITHOUT a server-side Gemini key: visitors
# play in offline Simulator Mode or paste their own key (BYOK). That is the safe
# default for a public URL — a baked-in key on an unauthenticated service lets
# anyone on the internet spend your quota.
#
# To bake your key in anyway (e.g. a private classroom URL), opt in explicitly:
#   DEPLOY_WITH_SERVER_KEY=1 PROJECT_ID=... ./infra/deploy-cloud-run.sh
# The key is then restricted to cheap text routes (no avatar images / TTS) and
# per-IP rate limits are enforced. Override with SERVER_KEY_ROUTES / RATE_LIMIT_*.
#
# Windows: run from Git Bash or WSL (or use the equivalent `gcloud run deploy`
# command shown at the bottom of this file in PowerShell).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env}"

if [[ -z "${PROJECT_ID:-}" ]]; then
  echo "ERROR: PROJECT_ID is required, e.g.:" >&2
  echo "  PROJECT_ID=my-gcp-project REGION=europe-west1 ./infra/deploy-cloud-run.sh" >&2
  echo "List your projects with: gcloud projects list" >&2
  exit 1
fi

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERROR: gcloud CLI not found. Install it: https://cloud.google.com/sdk/docs/install" >&2
  exit 1
fi

SERVICE_NAME="${SERVICE_NAME:-spellweaver}"
REGION="${REGION:-europe-west1}"
DEPLOY_WITH_SERVER_KEY="${DEPLOY_WITH_SERVER_KEY:-0}"

ENV_VARS="NODE_ENV=production,TRUST_PROXY=1"
ENV_VARS="${ENV_VARS},RATE_LIMIT_PER_MINUTE=${RATE_LIMIT_PER_MINUTE:-60}"
ENV_VARS="${ENV_VARS},AVATAR_RATE_LIMIT_PER_HOUR=${AVATAR_RATE_LIMIT_PER_HOUR:-5}"

if [[ "$DEPLOY_WITH_SERVER_KEY" == "1" ]]; then
  # Load GEMINI_API_KEY from .env if not already provided in the shell environment
  if [[ -z "${GEMINI_API_KEY:-}" && -f "$ENV_FILE" ]]; then
    while IFS='=' read -r raw_key raw_val || [[ -n "$raw_key" ]]; do
      key="${raw_key#"${raw_key%%[![:space:]]*}"}"
      key="${key%"${key##*[![:space:]]}"}"
      [[ "$key" == "GEMINI_API_KEY" ]] || continue
      val="${raw_val%$'\r'}"
      if [[ "$val" == \"*\" && "$val" == *\" ]] || [[ "$val" == \'*\' && "$val" == *\' ]]; then
        val="${val:1:${#val}-2}"
      fi
      [[ -n "$val" ]] && GEMINI_API_KEY="$val"
    done < "$ENV_FILE"
  fi
  if [[ -z "${GEMINI_API_KEY:-}" ]]; then
    echo "ERROR: DEPLOY_WITH_SERVER_KEY=1 but no GEMINI_API_KEY found in the environment or $ENV_FILE" >&2
    exit 1
  fi
  ENV_VARS="${ENV_VARS},GEMINI_API_KEY=${GEMINI_API_KEY}"
  ENV_VARS="${ENV_VARS},SERVER_KEY_ROUTES=${SERVER_KEY_ROUTES:-cast,familiar-eval,zone-coach}"
  echo "WARNING: deploying $SERVICE_NAME with YOUR Gemini key on a public, unauthenticated URL."
  echo "         Anyone with the link can spend your quota (rate-limited per IP; avatar/TTS disabled for the server key)."
  echo "         Set a budget alert: https://console.cloud.google.com/billing/budgets"
else
  echo "Deploying $SERVICE_NAME to $PROJECT_ID ($REGION) in BYOK/Simulator mode (no server key)."
fi

gcloud run deploy "$SERVICE_NAME" \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --source "$ROOT_DIR" \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=2 \
  --concurrency=80 \
  --cpu=1 \
  --memory=512Mi \
  --timeout=30s \
  --cpu-throttling \
  --set-env-vars="$ENV_VARS"

echo ""
echo "Deployed. Tear down any time with: PROJECT_ID=$PROJECT_ID REGION=$REGION SERVICE_NAME=$SERVICE_NAME ./infra/teardown.sh"

# PowerShell equivalent (BYOK mode), run from the repo root:
#   gcloud run deploy spellweaver --project YOUR_PROJECT --region europe-west1 --source . `
#     --allow-unauthenticated --min-instances=0 --max-instances=2 --memory=512Mi --timeout=30s `
#     --cpu-throttling --set-env-vars="NODE_ENV=production,TRUST_PROXY=1,RATE_LIMIT_PER_MINUTE=60"
