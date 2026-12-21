# ADR 001 — First connected MVP

The npm workspace boots Expo 54 via EndToEndFlowApp. A single AsyncStorage state
holds demo identity, seeded trips and a coalescing outbox. Network calls are disabled.
The Fastify service is missing. The older shared Trip omits most fields.
A display name currently stands in for ownership and the pull merge ignores deletions.

Keep the demo when EXPO_PUBLIC_API_URL is absent. With a configured /v1 URL,
gate a separate per-account cache behind email/password authentication.
Never upload demo data. The original memory-only session design was superseded
by [secure storage and online validation at startup](../mobile-ux.md#startup).
Retain the itinerary, expense and poll editors as owner data. Visibility and
member names confer no access. Defer public feeds, real invitations, map providers,
multi-destination editing and file uploads until private persistence is proven.

One strict TypeScript pnpm/Turbo workspace. Mobile owns rendering and pending
edits. Shared owns wire validation. Fastify owns authorization. Drizzle migrates
PostgreSQL users (UUID, unique normalized email, password hash, profile and
preferences JSON), expiring sessions (hashed opaque token, user FK), and trips
(owner FK + client ID, JSON snapshot, last edit time, deletion marker).
Use transactional batches and last-write-wins by client timestamp for the
single-owner MVP. Clock skew and whole-trip conflicts limit concurrent editing.
Full owner snapshots including deleted IDs avoid gaps from client clock cursors.
Protect pending local changes during pulls. Revisit pagination before large libraries.

## v1 contract
POST /auth/register {email,password,fullName} and POST /auth/login {email,password}
return {token,userId,user,preferences}. UserProfile adds authMode "email".
Bearer token required for POST /auth/logout, GET /me and existing
POST /sync/mutations and GET /sync/changes shapes in mobile tripsApi.ts.
User and preferences upserts target "me". Trip upsert data.id equals entityId.
Validation errors reject the batch. No external identity or storage provider.
Test the mobile client against the service and PostgreSQL before release.
