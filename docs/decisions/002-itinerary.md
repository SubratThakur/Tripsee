# ADR 002 — Destinations and day plans

## Decision

Keep the route and itinerary in the existing owner-scoped PostgreSQL JSONB
snapshot. The app reads and writes an entire trip through the offline queue.
One row update covers a route change and the matching activity assignments.
Separate tables would require joins or multiple writes without a current
cross-trip search or collaboration requirement.

Use ordered destinations with stable IDs scoped to the trip. Two visits to
the same city can have different IDs. The existing destination string contains
the first name for older records and cover selection. Keep a literal legacy name
such as “Paris, France” intact. A missing array resolves to one stop with ID
`primary`. Legacy activities without a destination remain unassigned.

Use day numbers relative to the local start date. Day zero is the unscheduled
list. Empty days require no records. Changing the start date shifts the calendar
without changing day assignments. An activity can be confirmed and still
pending, so booking and completion are separate fields. Keep manual sequence
in the activity array, including when start times differ. Moving between days
appends to the receiving day. Map order follows the same rule.

## Rollout and limits

1. Back up the database. Apply migration 0001 before the new API. It validates
   destination shape, count and primary name while preserving existing snapshots
   and deletion markers. PostgreSQL checks existing rows when adding the constraint.
2. Deploy the API, then update all clients before editing multi-stop plans.
   Older clients strictly validate the original wire shape and may reject a
   pull after a route is upgraded. A legacy upsert cannot erase an existing
   destinations array. The API reports that write as stale.
3. Keep the new reader available if rolling back the UI. A rollback to a strict
   old reader requires converting the snapshots first, which can lose assignments.

The API validates IDs, links, dates and activity bounds. It retains the existing
1 MiB request limit, full owner pulls and whole-trip conflict policy. Editing
one trip simultaneously can overwrite changes. Independent collaborative
edits or per-day queries would warrant revisiting this decision.
