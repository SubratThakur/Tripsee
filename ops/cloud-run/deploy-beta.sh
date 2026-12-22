#!/usr/bin/env bash
set -euo pipefail

: "${TRIPSEE_CLOUD_PROJECT:?Set the personal Google Cloud project ID}"
: "${TRIPSEE_CLOUD_ACCOUNT:?Set the personal Google Cloud account email}"
: "${TRIPSEE_CLOUD_REGION:?Set a Cloud Run region close to the Neon database}"
: "${TRIPSEE_GMAIL_USER:?Set the dedicated Gmail sender address}"
: "${CLOUDSDK_CONFIG:?Use an isolated personal Google Cloud CLI configuration}"

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
build_context=$(mktemp -d)
trap 'rm -rf -- "$build_context"' EXIT
region=$TRIPSEE_CLOUD_REGION
project=$TRIPSEE_CLOUD_PROJECT
web_origins=${TRIPSEE_WEB_ORIGIN:-https://gettripsee.github.io,https://subratthakur.github.io}
service_account="tripsee-run@${project}.iam.gserviceaccount.com"
image_root="${region}-docker.pkg.dev/${project}/tripsee-beta/api"
image="${TRIPSEE_API_IMAGE:-$image_root:$(date -u +%Y%m%d%H%M%S)}"

cloud() {
  "${GCLOUD_BIN:-gcloud}" --project "$project" --account "$TRIPSEE_CLOUD_ACCOUNT" "$@"
}

if [[ -z "${TRIPSEE_API_IMAGE:-}" ]]; then
  # Upload only the files consumed by Cloud Build and the API image.
  tar -C "$root" -cf - package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json \
    apps/api/Dockerfile apps/api/package.json apps/api/src apps/api/drizzle \
    apps/mobile/package.json packages/shared/package.json packages/shared/src ops/cloud-run/cloudbuild.yaml |
    tar -C "$build_context" -xf -
  cloud builds submit "$build_context" --config="$build_context/ops/cloud-run/cloudbuild.yaml" \
    --substitutions="_TRIPSEE_IMAGE=$image"
elif [[ "$image" != "$image_root:"* && "$image" != "$image_root@"* ]]; then
  printf 'The prebuilt image must be in the TripSee beta repository.\n' >&2
  exit 1
fi
printf 'TripSee beta image: %s\n' "$image"
if [[ "${1:-}" == "--build-only" ]]; then
  exit 0
fi

# Run schema migrations once before rolling out the service, on Neon's direct endpoint.
cloud run jobs deploy tripsee-beta-migrate --region "$region" --image "$image" \
  --service-account "$service_account" --tasks 1 --max-retries 0 --task-timeout 120s \
  --command node --args=--import,tsx,src/migrate.ts \
  --set-secrets DATABASE_URL=tripsee-neon-direct:latest
cloud run jobs execute tripsee-beta-migrate --region "$region" --wait
if [[ "${1:-}" == "--migrate-only" ]]; then
  exit 0
fi

cloud run deploy tripsee-beta-api --region "$region" --image "$image" \
  --service-account "$service_account" --allow-unauthenticated \
  --min 0 --max 1 --concurrency 20 --cpu 1 --memory 512Mi --timeout 30s --cpu-throttling --no-cpu-boost \
  --command node --args=--import,tsx,src/server.ts \
  --update-env-vars "^|^HOST=0.0.0.0|NODE_ENV=production|TRIPSEE_RUNTIME=production|TRIPSEE_WEB_ORIGIN=$web_origins|TRIPSEE_MAIL_PROVIDER=gmail|TRIPSEE_GMAIL_USER=$TRIPSEE_GMAIL_USER" \
  --set-secrets "DATABASE_URL=tripsee-neon-pooled:latest,TRIPSEE_OTP_KEY=tripsee-otp-key:latest,TRIPSEE_GMAIL_APP_PASSWORD=tripsee-gmail-app-password:latest"

# A prior rollback can pin traffic to an older revision after a successful deploy.
cloud run services update-traffic tripsee-beta-api --region "$region" --to-latest
api=$(cloud run services describe tripsee-beta-api --region "$region" --format='value(status.url)')
node "$root/scripts/smoke-staging.mjs" "$api"
printf 'TripSee beta API: %s/v1\n' "$api"
