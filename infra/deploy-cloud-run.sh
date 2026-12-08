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
# To use your key for a class, opt in:
#   DEPLOY_WITH_SERVER_KEY=1 PROJECT_ID=... ./infra/deploy-cloud-run.sh
# The script then, with no extra steps:
#   - stores the key in Secret Manager (never in plain service settings or this command line),
#   - makes a class code (kept across redeploys) and prints the class link to share,
#   - only spends the key for players who opened that link (others play offline or with their
#     own key), never for avatar images, and rate-limits each player.
# New class code (e.g. the link leaked): CLASS_CODE=newcode DEPLOY_WITH_SERVER_KEY=1 ...
# Override routes or limits with SERVER_KEY_ROUTES / RATE_LIMIT_*.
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
  ENV_VARS="${ENV_VARS},SERVER_KEY_ROUTES=${SERVER_KEY_ROUTES:-cast,familiar-eval,zone-coach,stuck-coach,tts}"

  KEY_SECRET="${SERVICE_NAME}-gemini-key"
  CODE_SECRET="${SERVICE_NAME}-class-code"
  echo "Storing your key and class code in Secret Manager ($PROJECT_ID)..."
  gcloud services enable secretmanager.googleapis.com --project "$PROJECT_ID" --quiet

  # put_secret NAME VALUE: create the secret, or add a version only when the value changed.
  # The value goes through stdin, so it never shows up in a command line or a log.
  put_secret() {
    local name="$1" value="$2"
    if gcloud secrets describe "$name" --project "$PROJECT_ID" >/dev/null 2>&1; then
      local current
      current="$(gcloud secrets versions access latest --secret "$name" --project "$PROJECT_ID" 2>/dev/null || true)"
      if [[ "$current" != "$value" ]]; then
        printf '%s' "$value" | gcloud secrets versions add "$name" --project "$PROJECT_ID" --data-file=- >/dev/null
      fi
    else
      printf '%s' "$value" | gcloud secrets create "$name" --project "$PROJECT_ID" \
        --replication-policy=automatic --data-file=- >/dev/null
    fi
  }

  # Keep the same class code across redeploys so the shared link keeps working
  if [[ -z "${CLASS_CODE:-}" ]]; then
    CLASS_CODE="$(gcloud secrets versions access latest --secret "$CODE_SECRET" --project "$PROJECT_ID" 2>/dev/null || true)"
  fi
  # "off" or a short word would leave the key guessable on the internet: use a random code
  if [[ -n "${CLASS_CODE:-}" ]] && (cd "$ROOT_DIR" && CODE="$CLASS_CODE" node -e 'import("./server/classCode.js").then((m) => process.exit(m.isWeakClassCode(process.env.CODE) ? 0 : 1))'); then
    echo "CLASS_CODE is \"off\" or shorter than 8 characters: too easy to guess online. Using a random code." >&2
    CLASS_CODE=""
  fi
  if [[ -z "${CLASS_CODE:-}" ]]; then
    CLASS_CODE="$(cd "$ROOT_DIR" && node -e 'import("./server/classCode.js").then((m) => console.log(m.generateClassCode()))')"
  fi

  put_secret "$KEY_SECRET" "$GEMINI_API_KEY"
  put_secret "$CODE_SECRET" "$CLASS_CODE"
  unset GEMINI_API_KEY

  # Cloud Run runs as the project's default compute service account: let it read the two secrets
  PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
  RUN_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
  # A service first deployed with the key as a plain variable can't switch it to a secret in one step
  gcloud run services update "$SERVICE_NAME" --project "$PROJECT_ID" --region "$REGION" \
    --remove-env-vars=GEMINI_API_KEY,CLASS_CODE --quiet >/dev/null 2>&1 || true
  for secret in "$KEY_SECRET" "$CODE_SECRET"; do
    gcloud secrets add-iam-policy-binding "$secret" --project "$PROJECT_ID" \
      --member "serviceAccount:$RUN_SA" --role roles/secretmanager.secretAccessor --quiet >/dev/null
  done
  SECRETS_FLAG=(--set-secrets="GEMINI_API_KEY=${KEY_SECRET}:latest,CLASS_CODE=${CODE_SECRET}:latest")

  echo "Deploying $SERVICE_NAME with your Gemini key, for players who open the class link."
  echo "  Tip: set a budget alert: https://console.cloud.google.com/billing/budgets"
else
  SECRETS_FLAG=(--clear-secrets)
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
  --set-env-vars="$ENV_VARS" \
  "${SECRETS_FLAG[@]}"

URL="$(gcloud run services describe "$SERVICE_NAME" --project "$PROJECT_ID" --region "$REGION" --format='value(status.url)')"
echo ""
if [[ "$DEPLOY_WITH_SERVER_KEY" == "1" ]]; then
  echo "Share this class link with your students (it lets them use your key):"
  echo "  ${URL}/?class=${CLASS_CODE}"
  echo "Without the code the game still works, offline (Simulator Mode)."
else
  echo "Game link: ${URL}"
fi
echo ""
echo "Deployed. Tear down any time with: PROJECT_ID=$PROJECT_ID REGION=$REGION SERVICE_NAME=$SERVICE_NAME ./infra/teardown.sh"

# PowerShell equivalent (BYOK mode), run from the repo root:
#   gcloud run deploy spellweaver --project YOUR_PROJECT --region europe-west1 --source . `
#     --allow-unauthenticated --min-instances=0 --max-instances=2 --memory=512Mi --timeout=30s `
#     --cpu-throttling --set-env-vars="NODE_ENV=production,TRUST_PROXY=1,RATE_LIMIT_PER_MINUTE=60"
