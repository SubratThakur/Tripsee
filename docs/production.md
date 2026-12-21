# TripSee production release

The first release targets iPhone. The staging app and its database are for test data. Production uses its own API, PostgreSQL database, email sending domain, OAuth clients, and Expo environment. The production Blueprint is separate from staging and has automatic deployment turned off.

## 1. Open the release accounts and choose a domain

- Enroll your personal or business account in the Apple Developer Program. Create an App Store Connect app for the TripSee production iOS bundle ID, `com.tripsee.mobile`. Link the mobile directory to a personal Expo project and configure iOS signing.
- Register a domain you control. Plan names such as `api.<domain>` for the API and `mail.<domain>` for Resend. Publish a privacy policy and a support page with a contact address. The API hostname may initially use its Render HTTPS address.
- Complete Resend's DNS verification for the sending domain. Create a production sending key, separate from staging. Test delivery to external inboxes before opening signup.
- Confirm the Render price and capacity before creating paid resources. The prepared Blueprint proposes a Starter API and 0.5 CPU, 1 GB PostgreSQL in Oregon as an initial configuration. Choose the region and capacity based on the production audience and a load test.

## 2. Deploy the production API

1. In the personal Render workspace, start a separate Blueprint from `SubratThakur/Tripsee` on `main` and set the Blueprint path to `render.production.yaml`. Review the two paid resources before deploying.
2. Enter the Resend API key, a sender on the verified domain, and a **new** stable OTP secret. Generate the OTP secret with `openssl rand -hex 32` and enter it directly in Render. The Blueprint connects the service to its own PostgreSQL database over the private network. Keep the database closed to public IPs.
3. If the iOS release uses Google sign-in, configure production Google and Apple credentials before building. Use production bundle ID `com.tripsee.mobile`. If Apple enrollment or Sign in with Apple configuration is pending, the email-only release path leaves the production iOS Google client ID unset. Apple Developer enrollment is still required to distribute the app.
4. Keep production automatic deploys off. Promote a commit that passed CI and staging acceptance. Render runs migrations before switching traffic. Confirm the active commit in Render, check `/health` via HTTPS, and run [the API smoke test](staging.md#verify-the-hosted-api) with a disposable production account after email delivery is verified.
5. Verify the paid database's backup and point-in-time recovery settings. Restore a backup into a separate database and document who can restore it. Set alerts for API availability, latency, 5xx responses, email delivery errors, database storage, and connection waits. Run the 100-user and 1,000-user workloads on staging or equivalent infrastructure with realistic data and TLS before promising either capacity. See the [local capacity report](performance.md).

### Environment variables

| Location | Values |
| --- | --- |
| Render production API | `TRIPSEE_RESEND_API_KEY`, `TRIPSEE_EMAIL_FROM`, `TRIPSEE_OTP_KEY`. The Blueprint sets `DATABASE_URL`, `HOST`, `NODE_ENV` and `TRIPSEE_RUNTIME`. |
| Render, when Google is enabled | `GOOGLE_WEB_CLIENT_ID`, matching the Expo production Web client. |
| Render, when Apple is enabled | `APPLE_CLIENT_ID=com.tripsee.mobile`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`. |
| Expo production | `EXPO_PUBLIC_API_URL` ending in `/v1`, `EXPO_PUBLIC_PRIVACY_URL`, and `EXPO_PUBLIC_SUPPORT_URL`. |
| Expo production, when using Google on iOS | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, and `EXPO_PUBLIC_APPLE_SIGN_IN=1`. |

Store server keys only in Render. Expo public variables are embedded in the app. Publish the privacy and support pages before using their URLs in a store build.

## 3. Verify the TestFlight build

From `apps/mobile`, after personal Expo and Apple signing are configured:

```sh
eas build --profile production --platform ios
eas submit --profile production --platform ios
```

Select the signed build from this release when prompted and use a build image that meets Apple's current [SDK requirement](https://developer.apple.com/support/upcoming-requirements/). The upload becomes available in TestFlight after processing. Test with a small group on physical iPhones.

- Create an email account using a real code. Reset its password, verify the old password and sessions fail, and delete the disposable account. Confirm deletion also revokes any Apple access when Apple sign-in is enabled.
- Verify invitation and share links, revocation, role restrictions, account switching, offline viewing and reconnect, itinerary locks, expenses, polls, and map search. Verify fresh install and update behavior.
- Review the privacy policy and App Store disclosures against the actual implementation. Include account and contact information, trip dates and places, shared content and expenses, attachments, offline copies, providers, retention, and deletion. Review whether the required phone and gender fields are necessary for public signup.
- Before public review, address the user-generated content requirements for shared trips, polls, and comments. Add reporting, blocking, objectionable-content filtering, and a support process that responds to reports. This moderation workflow is still pending.
- Prepare the screenshots, age rating, support and privacy URLs, reviewer instructions, and a disposable reviewer account. Check the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## 4. Release and monitor

Submit the tested build from App Store Connect after the release checks pass. Use manual release after approval so the release owner can watch the API and email dashboards. For backend rollback, redeploy the previous known-good image and check that its schema remains compatible. Restore a database only after an impact review because restores can lose writes after the restore point. For a native app regression, prepare a new build and pause any eligible phased update. Keep the first release iOS-first. Android can proceed through Play internal testing on its own schedule.

See [Expo's submission guide](https://docs.expo.dev/deploy/submit-to-app-stores/) for the signing, upload and App Review workflow.
