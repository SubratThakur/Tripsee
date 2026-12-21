# TripSee Technical Architecture and Cost Plan (Bootstrap Stage)

## Context
Expected early usage is low (<20 users), so architecture should prioritize:
- Near-zero fixed monthly cost
- Fast development speed
- Low operational overhead
- Easy upgrade path when usage grows

---

## Recommended MVP Stack (Best Fit For Cost + Speed)

### Mobile App
- **React Native + Expo (TypeScript)**
- Why: fastest iteration, OTA updates, one codebase for iOS/Android.

### Backend + DB + Auth + Storage
- **Supabase (Free tier initially)**
  - Postgres DB
  - Auth:
    - Google OAuth
    - Phone number OTP
  - Row Level Security (RBAC foundation)
  - Storage (media files)
  - Edge Functions (light server logic if needed)

### API Layer
- Start with **Supabase client + SQL/RPC** for speed.
- Add lightweight server functions only where business logic is sensitive:
  - Expense settlement calculations
  - Public trip publish workflows
  - Notification triggers

### Maps / Places
- Start with a low-cost/free option:
  - OpenStreetMap + Photon/Nominatim for basic search (respect usage limits), or
  - Google Maps with strict quota caps if better UX is required.

### Notifications
- **Expo Push Notifications** for MVP.

### Analytics and Crash Monitoring
- PostHog (free tier) or Firebase Analytics (free).
- Sentry free tier for crash/error tracking.

### CI/CD
- GitHub Actions free minutes (small team).
- Expo EAS free/low-cost usage as needed.

---

## High-Level Architecture

1. Mobile app handles UI, local cache, offline queue.
2. App communicates directly with Supabase (Auth, Postgres, Storage).
3. RLS policies enforce trip membership and roles.
4. Edge/server function handles sensitive computations and fan-out tasks.
5. Push notification service triggered by scheduled jobs/events.

---

## API Call Minimization Strategy (Local-First + Batched Sync)

To avoid calling APIs for every small change, the app should use write-behind sync:

- Every user change is written immediately to local state/database.
- Changes are appended to a local mutation queue (`create`, `update`, `delete` ops).
- Sync triggers:
  - Fixed interval flush (for example every 15-30 seconds).
  - Flush when user moves to another feature/screen.
  - Flush on app background/close and reconnect events.
- Deduplicate/coalesce changes before sending (multiple edits to same item become one payload).
- Send mutations in small ordered batches (for example 20-50 ops per request).
- Mark local items as `pending_sync`, `synced`, or `sync_failed` for UX clarity.

Recommended first config for MVP:
- Flush interval: 20 seconds
- Immediate flush on screen leave
- Immediate flush for high-risk events only (trip publish, member removal, expense delete)

---

## Client-First Development Mode (Before Full API Integration)

Use a hybrid local mode during UX development:

- Keep only a small amount of seed/mock data for initial screen states and demos.
- Persist all user-created and user-edited data directly on device storage for real feel.
- Avoid resetting local data on app restart; user should see their own trips and edits.
- Keep repository interfaces stable so data source can switch from local to remote later.

Recommended local storage pattern:
- Local DB: SQLite (via Expo SQLite/Drizzle) for structured entities.
- Key-value store: AsyncStorage for lightweight app settings/flags.
- Local entities include sync metadata fields:
  - `sync_status` (`local_only`, `pending_sync`, `synced`, `sync_failed`)
  - `last_local_updated_at`
  - `last_synced_at`

UX requirement in this phase:
- Show real saved user data first.
- Use mocks only when user has no local records yet.
- Keep same UI states that production sync will use (`pending`, `failed`, `retry`).

---

## Data Model (MVP-Oriented)

Core tables:
- `users`
- `trips`
- `trip_members` (role: admin/traveler/follower)
- `itinerary_days`
- `itinerary_activities`
- `polls`
- `poll_options`
- `poll_votes`
- `expenses`
- `expense_splits`
- `media_items`
- `trip_events` (activity completion, timeline actions)

Supporting tables:
- `notifications`
- `bookmarks` (for public trips)

Design notes:
- Use UUID primary keys.
- Add `created_at`, `updated_at`, `created_by` consistently.
- Soft-delete where restore may be needed.
- Index by `trip_id`, `user_id`, `day_number`, and public visibility.

---

## Security and Access Control

### MVP Requirements
- Auth required for all private resources.
- Support Google OAuth and phone OTP login paths.
- RLS checks membership for trip data access.
- Role checks for mutation endpoints (Admin-only actions, etc.).
- Signed URLs for private media access.

### Minimal Security Checklist
- Separate dev and prod projects.
- Environment secrets never bundled in app.
- Rate-limit sensitive functions (invites, publish).
- OTP controls: resend cooldown, attempt limits, temporary lockout on repeated failures.
- Audit log for critical actions (role change, member removal, trip delete).

---

## Offline Strategy (Practical MVP)

Phase 1:
- Cache read models locally (trip, itinerary, expenses summary).
- Queue mutations while offline and while online (batched mode).

Phase 2:
- Sync on reconnect or periodic timer, ordered by local timestamp.
- Conflict resolution: last-write-wins for most entities.
- Preserve immutable activity logs for traceability.

Reason: robust enough for low scale without building full CRDT complexity.

---

## Cost Estimation (Bootstrap: <20 users)

## Scenario A: Lean MVP (Recommended)
- Supabase free tier: $0
- Phone OTP cost: $0 if under provider free allowance; monitor monthly SMS usage from day 1
- Expo notifications: $0
- Analytics/crash free tier: $0
- GitHub Actions (small usage): $0
- Domain name (optional): ~$1-2/month equivalent if annualized
- **Estimated monthly total:** **$0-$10**

## Scenario B: Slightly Premium APIs
- Add paid map/place API over free limits: ~$5-$20
- Phone OTP beyond free allowance: ~$2-$15 (depends on country and volume)
- Optional monitoring upgrade: ~$0-$26
- **Estimated monthly total:** **$10-$40**

## Scenario C: Managed custom backend too early (Not recommended initially)
- App server + DB + storage + monitoring from day one
- **Estimated monthly total:** **$30-$150+**

Conclusion: Scenario A is best for your stage.

---

## Scale-Up Triggers and Upgrade Path

Move beyond free/minimal setup when:
- >200 monthly active users
- Media storage growth exceeds free quota consistently
- Need advanced background jobs, search, or analytics
- Need stricter SLAs and audit/compliance

Upgrade sequence:
1. Move Supabase to paid tier.
2. Add dedicated backend service (NestJS/FastAPI) only for complex domains.
3. Add queue worker (e.g., BullMQ/Cloud Tasks) for notifications/media processing.
4. Add CDN/image optimization pipeline.

---

## Alternatives Considered

## Option 1: Firebase (Firestore + Auth + Storage)
- Pros: generous free tier, fast mobile integration.
- Cons: relational queries and settlement-heavy logic less natural than Postgres.
- Verdict: viable, but Supabase/Postgres better fit for itinerary + expense data model.

## Option 2: Appwrite
- Pros: open source, self-host flexibility.
- Cons: more ops overhead and ecosystem maturity tradeoffs.
- Verdict: good alternative if self-host control is priority.

## Option 3: Custom Node backend + managed Postgres + object storage
- Pros: full flexibility.
- Cons: slower MVP, higher monthly cost, more maintenance.
- Verdict: defer until product-market signals are stronger.

---

## Suggested Environment Setup
- `dev` project: fast experiments, seed data.
- `staging` project: pre-release QA.
- `prod` project: beta users.

If budget is extremely tight, start with dev+prod only and add staging later.

---

## Implementation Priorities for Engineering

1. Auth + RBAC + trip membership model.
2. Itinerary CRUD + ordering + day grouping.
3. Expenses with deterministic settlement logic.
4. Offline caching and sync queue.
5. Media upload flow with quotas/compression.
6. Public/private publication and read access.

---

## Technical Risks and Controls
- **RLS mistakes exposing trip data:** write policy tests early.
- **Media cost blow-up:** enforce upload size limits and compression.
- **Offline data conflicts:** start with simple deterministic merge rules.
- **Third-party API overages:** hard quota limits and fallback UI.
- **Delayed sync causing stale shared state:** force flush on feature switch and critical actions.

---

## Final Recommendation
For your first 20 users, use **React Native + Expo + Supabase** with strict MVP scope and serverless-first design. This gives the fastest launch path with near-zero recurring cost, while preserving a clean migration path when TripSee grows.

