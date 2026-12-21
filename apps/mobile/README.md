# TripSee mobile

Start with the [local demo](../../README.md#try-the-demo) or follow the
[connected setup guide](../../docs/local-setup.md) for the API, database
and device-specific Expo commands.

The local demo opens an illustrated welcome screen. Choose **Explore demo
trips** with an optional display name. Demo mode uses no external sign-in.

In connected mode, choose **Create account** or **Sign in** on first launch.
Enter your full name, email, phone number, gender selection and a password of 12–128 characters. Tap **Send verification code** and enter the six digits from [your email](../../docs/email-signup.md). Choose **Prefer not to say** to keep gender unspecified. See [Google setup](../../docs/google-sign-in.md) for native Google sign-in. After you choose,
the app remembers that you saw the welcome screen on this installation.
TripSee checks the connection and restores a valid session on launch.
An invitation opens the sharing screen after authentication. With no trips
yet, choose **Plan your first trip**. If the service is unreachable, open your
[saved trips](#offline-viewing) or reconnect. Demo mode works without the service.
Rebuild native clients to include Expo Network, SecureStore, Crypto and FileSystem.
See the [UX review](../../docs/mobile-ux.md) for design and verification notes.

Tap **New trip** to create a private trip. Open its overview to edit, duplicate or delete it.
Duplicating copies the plan and resets activity status. Dates, expenses, media, polls
and participants stay with the original trip. Adding a traveler records a name for
planning and cost splits. It does not invite a collaborator.

TripSee saves the session token in SecureStore and verifies it online before
enabling editing on restart. Expired sessions return you to sign-in.
Owner edits made while connected queue locally and retry on navigation,
refresh or a 20-second timer. The device retains a separate unencrypted AsyncStorage cache per API URL and
account, including pending edits, after logout. Sign in again to resume syncing.
The demo cache stays separate. Photo files stay on device.

## Offline viewing

Open TripSee online during the trip so it can save an offline copy. The app automatically saves ongoing trips
you own or have joined as an **admin** or **traveler**. Followers, pending
invitees and names added only for planning do not qualify.

When offline, TripSee opens the most recently started ongoing trip you own
or administer. Use **Trips** to browse other saved trips. If you’re only a
traveler, TripSee opens the saved trips list. Open a saved trip to check the daily plan, visit status, pin
coordinates, people, poll results and expenses. The banner shows when the
copy was saved. You can browse days and filter activities. Changes, votes
and payments are unavailable. Map tiles and remote media are not downloaded.

Both dates count, using the phone’s local calendar. The encrypted copy is
available through the end of the trip or until the session expires, whichever
comes first. Logging out clears offline access. The phone can reclaim cache
space. Tap **Reconnect** to
verify your account and resume editing. Changes in membership made while
disconnected take effect when the device learns of them.

## Test a connected account

Run `pnpm --filter @tripsee/mobile test` for sync tests. For Maestro, install a
connected standalone iOS test build on a disposable simulator. From this folder,
supply its application ID and an already verified test account with no trips.
Verify test accounts manually before each scenario. Use Taylor for the owner
and Alex for the second traveler in sharing tests. The flow clears app
state, signs in and creates a trip. It checks that a restart restores
the account, logout survives a restart, and a fresh login restores the trip. The account remains in the test database.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" .maestro/owner.yaml
```

## Planning a route

Choose **Add destination** when creating a trip. Use the arrows to change
travel order. **Overview → Manage trip** lets you rename, reorder and remove
stops, change the duration or duplicate the plan. Removing a stop keeps linked activities and their pins on the itinerary. Shortening a trip requires moving or deleting activities
and media that would fall outside the new dates. A duplicate starts without
dates, with planned activities and tentative bookings.

In **Itinerary**, use **Add activity** inside a day. At the bottom,
**Add a new day** extends the trip. In your own trip, drag a day by its handle
to reorder it. A screen reader can adjust the day’s position on the same
handle. **Delete day** in the **…** menu moves its activities and media to
**Unscheduled** and shortens the trip.

Open an activity’s **…** menu to edit it, move it to another day, or delete it. Use the location field to attach a map pin.
**Move up** and **Move down** exchange the adjacent activities’ scheduled
start and end times. The editor keeps **Cancel** and **Save activity** visible
while the form scrolls. Changing the start date updates the calendar labels.

A duration overrides the difference between the two clock times. An earlier
end time means the next day. Times use the device calendar and have no
per-stop time zone conversion. For travel across time zones enter minutes
explicitly. Manual travel minutes stay with the activity after reordering.
Without an override, estimates use the distance between adjacent pins on
the same day and assume walking at 5 km/h, road at 40 km/h or rail at
75 km/h. These estimates exclude traffic, transfers and route detours.
Day totals sum the available durations and travel times.

Run the second Maestro scenario on a disposable connected simulator with a
fresh account. It clears app data and exercises a two-stop trip, confirmation,
rescheduling and editing.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" .maestro/itinerary.yaml
```

## Search and map planning

- Use **Search or drop a pin** in the destination editor, or the location field
  on an activity. Start typing a place name or enter decimal coordinates, such as
  `48.8584, 2.2945`. Suggestions match partial names and common typos. Select a result, tap the map or drag a marker. Confirm
  with **Use this location**. Renaming a destination clears its previous pin.
- Open the **Map** tab. Switch between destinations, all scheduled
  activities and individual days. Tap a stop in the list to focus it.
  Use the magnifying glass to select a place, or hold the map to drop a pin.
  Choose a day from the result and tap **Add activity to Day N** to review
  the activity before saving.
- The preview skips unpinned stops, retains repeat visits and excludes
  unscheduled ideas. A dotted path shows direct distance between pins.
  **Show route** uses the configured routing server when available and
  draws the path for up to 30 pins.
- The local demo includes built-in cities and coordinate entry. Offline viewers
  can read saved coordinates. Saved-place lookup needs the API and native base tiles may
  need network access. Broader search and routed paths require [provider setup](../api/README.md#maps).

The Maestro flow clears simulator app data and needs a fresh account and a
connected build. From apps/mobile run the following command.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" .maestro/places.yaml
```

## Shared trips

In connected mode open a synced trip and choose **Group → Sharing**.
Select a role and enter an existing account email for an in-app invitation,
or choose **Share link** for the native share sheet. Emails are unverified and
TripSee sends no mail. Confirm who owns the account before granting access.
Review members and revoke pending invitations on the same screen.

Open **Alerts → Shared trips & invites** to accept, decline or paste
a link. A standalone app registered for `tripsee://join/<token>` opens the
confirmation screen after sign-in. Use paste in Expo Go. Links are single-use
and expire in seven days. Remove an existing member to end their access.

Use **Plan** and **Map** to edit as a traveler or admin. Tap **Save plan**
before exiting. Shared edits require a connection and drafts live in memory.
If the plan changes, review your draft, reload and reapply your changes.
**People** shows access and lets you leave. Followers have read-only access.

Run the two-account flow on a disposable connected build with fresh credentials.
It clears app state and checks that the owner sees a traveler's new activity.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" \
  -e MEMBER_EMAIL="$MEMBER_EMAIL" -e MEMBER_PASSWORD="$MEMBER_PASSWORD" .maestro/sharing.yaml
```

## Tracking

Open **Itinerary**. Choose **Mark visited**, **Skip** or **Mark pending**
from a scheduled activity’s **…** menu. Use the filters to see a subset of the plan. Choose
**All** to reorder activities or access unscheduled ideas. Expand
**Destinations** to mark individual visits, even for stops without pins.
The map list also lets editors update pinned stops. The trip overview shows
both progress bars. Skipped activities count toward the scheduled total.

Editing requires a connection. In a shared trip, use **Save plan** to publish
changes to everyone. Followers can filter the plan and see progress.

Run the visit and undo flow on a disposable connected iOS build with a fresh account.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" .maestro/tracking.yaml
```

## Expenses

Open **Group → Expenses** on an owned trip.

- **Private** uses the names under Travelers and the trip currency and a private budget. Adding an account to a trip leaves these records private.
- **Shared** uses the signed-in owner, admins and travelers. Invite people
  under **Group → Sharing**. Once they join, they can open **Expenses** from
  the shared plan. Followers cannot open the ledger. Shared changes save
  online independently of **Save plan**. New eligible members see prior entries.

Choose INR, USD or EUR when creating each trip. Older trips use INR.
New shared ledgers start with the trip currency. Use **Budget** to set a spending
target or change a currency before recording expenses. A saved shared ledger
keeps its own currency when private settings change. Choose **+ Expense**, enter a title and amount,
pick a category and payer, then select who shares the expense. Deselect anyone
excluded. Use **Custom** for exact shares. Add notes and tap **Save expense**.

Balances show how much each person paid, their share, and what they owe or
should receive. Use **Record payment** only after a suggested repayment has
happened outside TripSee. Delete the repayment to undo it. TripSee does
not transfer funds or convert currencies.

The private expense Maestro flow tests creation, invalid and valid custom splits
and deletion. The sharing flow also tests a traveler's shared expense and the
owner's outstanding balance. Use fresh accounts on a disposable build.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" .maestro/expenses.yaml
```

## Polls

Open **Group → Polls** on your trip. **Private** keeps your polls in the
owner’s trip snapshot. In connected mode, sync once and choose **Shared**
to ask the group. Joined members open **Polls** from their shared trip.
Shared changes save immediately online. The board refreshes every 20 seconds,
when returning to the app or when you tap **Refresh polls**.

Choose **+ Poll**, enter a question and pick Single choice, Multiple choice
or Yes or no. Add 2–12 distinct options for a custom question. An optional
deadline uses your device's local time and displays in each member's time
zone. Tap an option to vote and tap again to withdraw it. Percentages use
the number of voters. The board shows ties and your own selections.

Owners, admins and travelers can create polls and vote. Followers can see
results. Owners and admins can close or delete any poll. Travelers can do
this for polls they created. When voting ends, close the poll to record an
optional decision and note. A deadline alone never picks a winner.

On a disposable connected build with a fresh account, run the private flow
with the command below. The two-account sharing flow above also covers
creating a shared poll as a traveler and voting again as the owner.

```sh
maestro test -e APP_ID="$APP_ID" -e EMAIL="$EMAIL" -e PASSWORD="$PASSWORD" .maestro/polls.yaml
```
