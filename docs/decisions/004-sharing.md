# ADR 004 · Account membership and shared itineraries

Accepted for connected trips. Applies after migration 0003.

## Identity and access

Trip IDs only have meaning within an owner's account. Each existing and new trip gets
a unique server UUID for sharing. The trip row determines the owner. Membership
uses the share UUID and authenticated user ID. Display names, planning participants,
visibility, and knowledge of a UUID confer no privileges.

| Role | Read plan and members | Edit plan | Manage travelers and followers | Appoint admins and delete trip |
| --- | --- | --- | --- | --- |
| Owner | Yes | Yes | Yes | Yes |
| Admin | Yes | Yes | Yes | No |
| Traveler | Yes | Yes | No | No |
| Follower | Yes | No | No | No |

Members can leave. The owner stays until deletion. Admin removal or demotion
invalidates outstanding invitations they issued. Already accepted memberships
remain independent. Trip deletion revokes invitations and memberships in the
same transaction as the tombstone.

Inbox invitations resolve an existing account by normalized email. Email ownership
is unverified. Link invitations grant the selected role to the first eligible
signed-in account to accept. Both expire after seven days. The API returns a
random 32-byte token once and persists its SHA-256 digest. Redemption locks
the trip and rechecks the invite, recipient, expiry, issuer and membership before
inserting membership and consuming the invite. Native links use the existing
custom scheme. Anyone who intercepts a live unrestricted link could join.
Prefer targeted invitations for elevated access. Verify email addresses and
configure platform-verified HTTPS links before broader distribution.

## Shared data and concurrent writes

Members can see names, dates, destination pins, traveler count, route mode and
activities including titles, times, locations and notes. Activity titles may be
derived from details such as a flight number. The API omits the category details
object, media, budget, expenses, polls, contacts and social data. Only the owner
can edit destinations. Shared saves replace ordered activities, optionally extend
duration and update route mode. The server restores private details by activity
ID for retained activities. Deleting an activity also removes its details.

Shared saves lock the trip, check access and require its current revision.
The transaction increments both revision and the last collaborative edit marker
to the new revision. Owner sync increments revision and retains timestamp ordering.
An owner upsert based on a revision older than the last collaborative save is
rejected even if its clock is ahead. The owner app pulls the current plan and warns
that stale edits were replaced. Owner deletes still follow timestamp ordering.

Shared screens keep drafts in memory and recheck access when opened, when the app
returns to the foreground, and on manual refresh. Completed edits save automatically.
A revision conflict preserves the draft for review until reload or exit.
There is no automatic merge. A disconnected open screen may display the last
response until a new authorization check succeeds or the screen closes.
The server checks every save. An access denial clears the shared draft.
