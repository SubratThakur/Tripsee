# TripSee mobile UX review

TripSee checks the connection and saved sign-in while the mountain pin
floats above the wordmark. The logo and background match the native splash.
Reduce Motion keeps the pin still. Creating a trip takes only a name and
destination. Dates, budget and extra stops can wait.

## Startup

| Launch | Welcome | Trips | Daily plan |
| --- | --- | --- | --- |
| ![TripSee checking the connection](screens/launch.png) | ![Welcome with a sunset over a mountain lake](screens/welcome.png) | ![Trips and first trip setup](screens/trips.png) | ![Itinerary for the first day](screens/plan.png) |

- **Signed out** — TripSee checks `/health` before showing the welcome choices on first use or sign-in on later visits.
- **Saved sign-in** — TripSee verifies the credential and account ID with `/v1/me` before enabling the full workspace. A 401 clears the saved sign-in. Other connection failures keep it for retry.
- **No local trips** — The first successful sync determines whether to show existing trips or **Plan your first trip**. An invitation takes priority and opens sharing after authentication.
- **No connection** — If the API cannot be reached, the app opens [ongoing trips saved for viewing](../apps/mobile/README.md#offline-viewing). With no eligible copy, it offers **Try again**. Demo mode skips the network checks.

The token lives in [Expo SecureStore](https://docs.expo.dev/versions/v54.0.0/sdk/securestore/).
A separate local marker prevents reusing a leftover keychain entry on a fresh installation.
[Expo Network](https://docs.expo.dev/versions/v54.0.0/sdk/network/) supplies connection
hints. A successful TripSee response confirms that the service is reachable.

| Create a trip | Group polls | Expenses |
| --- | --- | --- |
| ![Trip creation with a fixed save action](screens/create.png) | ![Private and shared poll controls](screens/polls.png) | ![Expenses and budget controls](screens/expenses.png) |

| Alerts | Offline trips | View-only itinerary |
| --- | --- | --- |
| ![Pending trip invitation in Alerts](screens/alerts.png) | ![Ongoing trips saved for the owner and traveler](screens/offline-trips.png) | ![Saved daily plan with filters and no edit buttons](screens/offline-plan.png) |

## Design decisions

| What got in the way | Change |
| --- | --- |
| A light launch flashed into the dark app. The sign-in photo required a network connection. | The launch background matches the app. A mountain pin, wordmark and original lake illustration load locally. A single flight animation leaves the buttons usable from the first frame. |
| Demo buttons implied Google login and SMS verification. | The local preview explicitly says demo, accepts an optional name and requests no credentials. |
| The main action disappeared on scroll. An empty search looked like an empty account. | Trips, New trip and Alerts remain in the bottom bar. Empty accounts offer a first-trip action. Filtered results offer a reset. |
| The trip form hid the save action below optional questions. | The form scrolls independently of Cancel and Create trip. Password visibility, input focus and specific validation errors are explicit. |
| Day planning competed with a map that could have no pins. | The day view prioritizes adding an activity and keeps unscheduled ideas visible. The dedicated map remains available even when the preview is hidden. |
| Group controls mixed permissions and private data. | Shared controls use the same Private and Shared tabs for expenses and polls. Permission guidance, selection state, split feedback and validation clarify what gets shared. |

The palette pairs ink backgrounds with teal actions and bright mint selections.
Gold signals pending work and warnings. Destructive controls use a separate
warm color and explicit labels. Common buttons target 48 points or more.
The theme tests cover text contrast on representative opaque surfaces and
verify the native icon and splash assets. These checks do not cover every
overlay, system display setting or assistive technology.

## Guidance used

- [Apple launch guidance](https://developer.apple.com/design/human-interface-guidelines/launching) informed the matching background and separation of static launch art from interactive onboarding.
- [Android accessibility guidance](https://developer.android.com/guide/topics/ui/accessibility/apps) and [WCAG contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) informed control sizing, accessibility labels and contrast checks.
- [React Native AccessibilityInfo](https://reactnative.dev/docs/0.81/accessibilityinfo) informs the app-wide motion preference. Motion starts disabled while the OS setting is unknown.
- [Expo launch assets](https://docs.expo.dev/develop/user-interface/splash-screen-and-app-icon/) inform the plugin configuration. Validate the native launch screen and launcher icons in a fresh release build.

## Verification

The screenshots are from Expo Go on an iPhone 17 Pro simulator with synthetic
data and a temporary local API. XCTest exercised startup retry, welcome, account registration, first-trip
creation, session restoration, logout across restarts, overview, itinerary and group controls. Native password-save
prompts can interrupt registration. The Maestro flows dismiss that prompt
when present. Their YAML was parsed, but Maestro was unavailable.

For release QA, run the flows on fresh iOS and Android builds. Check a
small phone, large text, VoiceOver and TalkBack focus order, the keyboard,
a cold invitation link and offline launch. With Reduce Motion enabled,
confirm the pin and plane stay still and app-driven transitions avoid movement.
