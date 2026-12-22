# TripSee connected web beta

The personal Cloud Run service runs the API for [GetTripSee](https://gettripsee.github.io/). The database uses a dedicated Neon Free project.

## Spending controls

The personal beta project has a ₹1,000 monthly Cloud Run spend cap and a ₹1,200 whole-project cost alert. Google pauses Cloud Run at the cap based on estimated gross costs. The project-wide budget sends alerts. Keep Neon on Free. The API allows one instance and keeps zero instances warm. In-flight requests and services outside Cloud Run can still add charges. [Cloud Run spend caps](https://docs.cloud.google.com/run/docs/configuring/billing-settings) · [Neon Free limits](https://neon.com/docs/introduction/plans)

The dedicated Artifact Registry repository keeps at least the two newest versions and clears older versions after three days. Cloud Build source archives expire after two days.

## Personal accounts and delivery

1. Sign in to a personal Google Cloud account, create a TripSee project, and link it to an active billing account. Cloud Run requires billing even when usage fits the free tier. Add a small project budget and a Cloud Run spend cap if available on the account. [Google Cloud Free Tier](https://docs.cloud.google.com/free/docs/free-cloud-features) · [Spend caps](https://docs.cloud.google.com/billing/docs/how-to/budgets-spend-caps)
2. Create a dedicated Neon project on Free and use one database branch. Choose a nearby Cloud Run region. Use the pooled TLS connection string for the API and the direct TLS connection string for migrations. [Neon Free](https://neon.com/docs/introduction/plans) · [Connection pooling](https://neon.com/docs/connect/connection-pooling)
3. For email codes, use the dedicated TripSee Gmail account and a Google app password. Turn on two-step verification in that account before creating an app password. Store it directly in Secret Manager. [Google app passwords](https://support.google.com/accounts/answer/185833)

Enable Cloud Run, Cloud Build, Artifact Registry, Secret Manager and Cloud Monitoring. Create a regional Docker Artifact Registry repository named `tripsee-beta` and a runtime service account named `tripsee-run`. The deployer needs permission to build and publish the image, use the runtime service account, deploy Cloud Run resources, and manage monitoring policies. Give `tripsee-run` Secret Manager access on the following secrets only:

| Secret | Value |
| --- | --- |
| `tripsee-neon-direct` | Direct Postgres URI from Neon with `sslmode=verify-full` |
| `tripsee-neon-pooled` | Pooled Postgres URI from Neon with `sslmode=verify-full` |
| `tripsee-otp-key` | New stable 64-character hexadecimal secret from `openssl rand -hex 32` |
| `tripsee-gmail-app-password` | Gmail's app password, with no spaces |

## Deploy and verify

Set `CLOUDSDK_CONFIG` to the personal SDK profile and set `TRIPSEE_CLOUD_PROJECT`, `TRIPSEE_CLOUD_ACCOUNT`, `TRIPSEE_CLOUD_REGION`, and `TRIPSEE_GMAIL_USER`. If gcloud is outside your PATH, set `GCLOUD_BIN` to its executable path. Run from the repository root:

```sh
bash ops/cloud-run/deploy-beta.sh
```

Use `--build-only` to prepare the image before signup credentials are ready. To deploy that exact image later, set `TRIPSEE_API_IMAGE` to the image reference printed by the build.

The script uploads only the API image inputs. It applies migrations with a one-off job, then deploys one request-billed Cloud Run instance at most, with zero kept warm. The public API handles authentication itself. The CORS allowlist accepts both GitHub Pages origins so existing invitation links can still open the earlier beta. Review Cloud Build, Artifact Registry, logs and network usage separately. Keep only the release images needed for rollback.

On the published beta, create disposable accounts with two email addresses you control. Check that both real email codes arrive. Create a private trip in the first account, wait for sync, sign out and sign in to verify persistence, and open a single-use traveler link in the second account. Confirm the trip appears under Shared with you, can be edited while unlocked, and the consumed link cannot be used again. Delete the disposable accounts after testing.

The browser beta keeps authenticated trip data in memory and saves the session credential in tab-scoped storage for reloads. The API revalidates that credential before restoring the trip list. Safari and the installed Home Screen app require separate sign-ins. Complete sync before closing the page. A signed-out visit still supports opening a fresh invitation link. Native encrypted offline storage is separate.

Once the API is ready, repeat the [web beta export and publish process](web-beta.md) with `EXPO_PUBLIC_API_URL` set to the HTTPS Cloud Run service URL ending in `/v1`. Check the configured URL and successful preflight on the deployed site before inviting testers.

## Request-spike email

Set `TRIPSEE_ALERT_EMAIL` to the TripSee operator's inbox, then run `bash ops/cloud-run/request-spike.sh`. The policy emails the operator if Cloud Run reports **more than 300 requests in a minute**, summed across revisions and response codes. The initial threshold is twice the approximate sync rate of 50 people with the app open. Monitoring data can take a few minutes to arrive. To verify notification delivery, test the email channel and exercise a temporary lower threshold with ordinary health requests, then restore 300.

Google currently lists metric alert charging as starting no sooner than September 1, 2027. Review the policy before then if the beta must stay within free allowances. [Cloud Run metrics](https://docs.cloud.google.com/monitoring/api/metrics_gcp_p_z) · [Observability pricing](https://cloud.google.com/products/observability/pricing)
