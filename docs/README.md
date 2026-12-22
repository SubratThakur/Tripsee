# TripSee documentation

[Project overview and demo](../README.md) · [Connected setup](local-setup.md) · [Screen gallery and UX review](mobile-ux.md)

[Set up email verification](email-signup.md) · [Set up Google sign-in](google-sign-in.md)

[Open or publish the web beta](web-beta.md)

## Feature guides

Start with the mobile guide to use a feature, the API guide to integrate it,
or the decision record to understand its design and limits.

| Topic | Mobile | API | Decision record |
| --- | --- | --- | --- |
| Accounts and sync | [Sessions and storage](../apps/mobile/README.md) | [Authentication and sync](../apps/api/README.md) | [Owner sync](decisions/001-owner-sync.md) |
| Offline viewing | [Saved trips](../apps/mobile/README.md#offline-viewing) | [Offline snapshots](../apps/api/README.md#offline-trips) | [Access and expiry](decisions/009-offline-trips.md) |
| Destinations and daily plans | [Plan a trip](../apps/mobile/README.md#planning-a-route) | [Itinerary data](../apps/api/README.md#destinations-and-itinerary) | [Scheduling](decisions/002-itinerary.md) |
| Search and routes | [Use the map](../apps/mobile/README.md#search-and-map-planning) | [Map providers](../apps/api/README.md#maps) | [Route previews](decisions/003-maps.md) |
| Collaboration | [Invite and join](../apps/mobile/README.md#shared-trips) | [Sharing endpoints](../apps/api/README.md#sharing) | [Roles and edit conflicts](decisions/004-sharing.md) |
| Visit progress | [Track visits](../apps/mobile/README.md#tracking) | [Progress data](../apps/api/README.md#tracking) | [Counting visits](decisions/005-tracking.md) |
| Expenses | [Split bills](../apps/mobile/README.md#expenses) | [Expense ledger](../apps/api/README.md#expenses) | [Balances and repayments](decisions/006-expenses.md) |
| Polls | [Vote and decide](../apps/mobile/README.md#polls) | [Poll endpoints](../apps/api/README.md#polls) | [Voting rules](decisions/007-polls.md) |

## Performance and operations

- [Load testing](performance.md) covers commands, results for 100 and 1,000 signed-in users, and production limits.
- [Capacity decisions](decisions/008-capacity.md) explains connection limits, rate limits and database contention.
- [Mobile](mobile-performance.md), [PostgreSQL](database-performance.md) and [sync](sync-performance.md) benchmarks include reproduction steps.
- [Operations](operations.md) covers hosting costs, external services and release checks.

## Original planning documents

These describe the initial proposal. Use the guides above for current behavior.

[Feature specification](../tripsee_feature_spec.md) · [Execution plan](../tripsee_execution_plan_phases.md) · [Architecture and cost proposal](../tripsee_technical_architecture_and_cost.md)
