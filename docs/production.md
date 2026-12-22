# TripSee production release

The first release targets iPhone. The staging app and its database are for test data. Production uses its own API, PostgreSQL database, email sending domain, OAuth clients, and Expo environment. The production Blueprint is separate from staging and has automatic deployment turned off.

## 1. Open the release accounts and choose a domain

- Enroll using a personal Apple Account with two-factor authentication. Individual enrollment lists your legal name as the seller. To publish under a company name, enroll an eligible legal entity with its D‑U‑N‑S Number. Membership is US$99 per year or the local equivalent. If enrolling in India, use the Apple Developer app. [Apple enrollment](https://developer.apple.com/help/account/membership/program-enrollment/)
- After activation, register the explicit bundle ID `com.tripsee.mobile`. In App Store Connect, accept any pending agreement, then create the TripSee iOS app record with that bundle ID and an internal SKU such as `tripsee-ios`. Link `apps/mobile` to a personal Expo project with `eas init` before configuring signing. [App Store Connect app records](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app/)
- Register one domain with DNS access. Use it to publish `/privacy` and `/support` over HTTPS. The support page should list a monitored contact address. The API can use its Render HTTPS address or `api.<domain>` if you configure that name before building.
- Add `mail.<domain>` to Resend and publish exactly the DNS records it supplies. After the domain is verified, create a production sending key and use a sender such as `TripSee <notifications@mail.<domain>>`. Create or forward the support inbox separately. Test OTP delivery to external inboxes before opening signup. [Resend domain verification](https://resend.com/docs/dashboard/domains/introduction)
- Review the Render total before creating paid resources. The Blueprint sets an always-on API, 0.5 CPU and 1 GB PostgreSQL, and 15 GB of database storage in Oregon. The listed prices total approximately US$30.50 per month before additional usage, workspace charges, or taxes. Choose the region before the first deploy based on where testers and users are. [Render pricing](https://render.com/pricing)

## 2. Deploy the production API

1. In the personal Render workspace, start a separate Blueprint from `SubratThakur/Tripsee` on `main` and set the Blueprint path to `render.production.yaml`. Review the two paid resources before deploying.
2. Enter the Resend API key, a sender on the verified domain, and a **new** stable OTP secret. Generate the OTP secret with `openssl rand -hex 32` and enter it directly in Render. The Blueprint connects the service to its own PostgreSQL database over the private network. Keep the database closed to public IPs.
3. For the first email-only TestFlight build, leave `EXPO_PUBLIC_APPLE_SIGN_IN` and both `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` variables unset in Expo production. If both sign-in providers are enabled later, configure their production credentials using `com.tripsee.mobile`.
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
```

Run `eas submit --platform ios` and select the build ID returned by the production build command. The production profile pins Xcode 26.4, which meets Apple's current [SDK requirement](https://developer.apple.com/support/upcoming-requirements/). After Apple processes the upload, complete the export compliance prompts and add the build to an internal TestFlight group. Test with a small group on physical iPhones.

- Create an email account using a real code. Reset its password, verify the old password and sessions fail, and delete the disposable account. Confirm deletion also revokes any Apple access when Apple sign-in is enabled.
- Verify invitation and share links, revocation, role restrictions, account switching, offline viewing and reconnect, itinerary locks, expenses, polls, and map search. Verify fresh install and update behavior.
- Review the privacy policy and App Store disclosures against the actual implementation. Include account and contact information, trip dates and places, shared content and expenses, attachments, offline copies, providers, retention, and deletion. Review whether the required phone and gender fields are necessary for public signup.
- Before public review, address the user-generated content requirements for shared trips, polls, and comments. Add reporting, blocking, objectionable-content filtering, and a support process that responds to reports. This moderation workflow is still pending.
- Prepare the screenshots, age rating, support and privacy URLs, reviewer instructions, and a disposable reviewer account. Check the [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## 4. Release and monitor

Submit the tested build from App Store Connect after the release checks pass. Use manual release after approval so the release owner can watch the API and email dashboards. For backend rollback, redeploy the previous known-good image and check that its schema remains compatible. Restore a database only after an impact review because restores can lose writes after the restore point. For a native app regression, prepare a new build and pause any eligible phased update. Keep the first release iOS-first. Android can proceed through Play internal testing on its own schedule.

See [Expo's submission guide](https://docs.expo.dev/deploy/submit-to-app-stores/) for the signing, upload and App Review workflow.
