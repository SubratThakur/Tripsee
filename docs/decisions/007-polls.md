# ADR 007 — Group polls and recorded decisions

## Context

Private trip polls use display names and travel in the owner's offline snapshot.
Two members can share a name. Reusing that snapshot would expose private data
and let a stale owner upload replace the group's votes.

## Decision

Keep private polls in the owner sync queue. Store group polls under the trip's
share ID and key each ballot by poll and authenticated user. The client submits
the complete selection using zero-based indexes into immutable options.
Repeating a vote replaces the same ballot. An empty selection withdraws it.
A trip supports 100 shared polls with up to 12 options each.

Use the existing trip transaction lock for authorization, voting, closing
and deletion. Phase 4 uses a shared lock for reads and votes and an exclusive
lock for lifecycle and permission changes. Concurrent voters can each see
their own vote before another transaction commits. Refresh to see the latest
totals. Check deadlines against server time after acquiring the lock.
Owners and admins manage all polls. Travelers manage their own polls. All
three can vote. Followers can read. Losing membership ends access and leaves
previous votes counted. Deleting a user cascades to their ballots. Deleting
a trip clears shared polls and ballots, including on a sync tombstone.

Return the creator's display name, option totals, voter count, leaders and the
caller's choices. A voter can select multiple options, so percentages can sum
to more than 100. Zero votes produces no leader. Closing may record any
option and a note, allowing a manager to resolve ties or explain a different
choice. Expiry stops voting and leaves the decision open for a manager.

## Consequences

Shared polls require connectivity. They refresh independently of itinerary
revisions and stay in memory. Ballots are identifiable in the database and
small groups may infer choices from changes in totals. This is not a secret
ballot. Exclusive trip access simplifies races but can increase wait
times. Monitor lock waits and response sizes before expanding the poll cap.
