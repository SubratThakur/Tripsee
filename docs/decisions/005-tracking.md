# ADR 005 · Activity and destination progress

Accepted for itinerary tracking. A visit belongs to the trip. Owners, admins and
travelers can update it. All members, including followers, see the same progress.

## Counting visits

Reuse the existing activity status. Planned means pending, completed means
visited, and skipped remains separate. Confirmation describes the booking and
can change independently. A day greater than zero puts the activity in the
scheduled total. Skipped activities stay in that total. Day zero holds ideas
outside the counts. Moving an activity preserves its status.

Track each destination manually in the optional visitedDestinationIds array.
A traveler may reach a city before any activities begin, or visit a place with
no scheduled activities. Stable IDs distinguish return visits to the same city.
A legacy single destination uses primary. Rename and reorder retain visits,
removal drops that ID, and a duplicate trip starts with pending stops.

The shared TypeScript functions calculate counts from the current snapshot
and round 100 × visits / total to a whole percent. Empty totals produce zero.
This keeps mobile drafts, offline plans and server responses consistent without
a second set of counters to maintain. Calendar dates still determine the trip's
Upcoming, Live or Completed label.

## Storage and rollout

Apply 0004_tracking before updating the API. PostgreSQL checks activity statuses
and the visit list shape. Zod checks unique IDs and destination references.
Existing snapshots and deletion markers need no backfill. Owners use the same
offline outbox. Once the visit field exists, an owner upsert omitting it is
stale to protect against an older client clearing visits. A shared save that
omits the field keeps the existing visits. Send an empty array to clear them.
Shared saves retain revision checks and the existing reload workflow.

Progress is manual. TripSee collects no background location or visit history.
