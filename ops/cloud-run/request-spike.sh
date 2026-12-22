#!/usr/bin/env bash
set -euo pipefail

: "${TRIPSEE_CLOUD_PROJECT:?Set the personal Google Cloud project ID}"
: "${TRIPSEE_CLOUD_ACCOUNT:?Set the personal Google Cloud account email}"
: "${TRIPSEE_ALERT_EMAIL:?Set the alert recipient email}"
: "${CLOUDSDK_CONFIG:?Use an isolated personal Google Cloud CLI configuration}"

cloud() {
  "${GCLOUD_BIN:-gcloud}" --project "$TRIPSEE_CLOUD_PROJECT" --account "$TRIPSEE_CLOUD_ACCOUNT" "$@"
}

root=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
policy=$(mktemp)
trap 'rm -f -- "$policy"' EXIT

channel=$(cloud beta monitoring channels list --format=json | jq -r --arg address "$TRIPSEE_ALERT_EMAIL" \
  '[.[] | select(.type == "email" and .labels.email_address == $address) | .name][0] // empty')
if [[ -z "$channel" ]]; then
  channel=$(cloud beta monitoring channels create --type email --display-name "TripSee beta email" \
    --channel-labels "email_address=$TRIPSEE_ALERT_EMAIL" --format='value(name)')
fi
if [[ -z "$channel" ]]; then
  printf 'No email notification channel was returned.\n' >&2
  exit 1
fi

jq --arg channel "$channel" '.notificationChannels = [$channel]' "$root/request-spike.json" > "$policy"
policy_name=$(cloud monitoring policies list --format=json | jq -r \
  '[.[] | select(.displayName == "TripSee API request spike") | .name][0] // empty')
if [[ -n "$policy_name" ]]; then
  cloud monitoring policies update "$policy_name" --policy-from-file "$policy"
else
  cloud monitoring policies create --policy-from-file "$policy"
fi
