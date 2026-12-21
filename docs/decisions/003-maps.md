# ADR 003 — Location search and route previews

Store destination and activity pins inside the existing trip JSONB row. Use
one owner-scoped PostgreSQL query to find pins by literal place name or label.
Edits and tombstones immediately change search results. No global private
place cache, additional place table or PostGIS installation is needed. Review
query plans before adding a separate index for larger personal libraries.

The mobile picker and API share coordinate validation and a small catalog
of approximate city centers. No geocoder receives partial keystrokes. If
configured, Photon receives explicit text searches. Routing receives an
ordered list of coordinates without account IDs or labels. Derived geometry
is ephemeral. It is keyed by coordinates and travel mode so older responses
cannot replace the preview of a different route. The user controls sequence
through destination and itinerary ordering.

Straight-line estimates use a spherical Earth model and assumed speeds in
km/h of 5 walking, 40 by road, 75 by train, 750 by air, 30 by ferry and
20 by boat. These are rough comparisons. Crossing barriers, waiting and
transfers can make real journeys much longer. OSRM can replace the estimates
for road or walking on explicit request. Missing service, invalid geometry,
a missing leg or timeout leaves the estimate available.

Roll out migration 0002 and the API before clients start writing pins. Older
versions use strict schemas and may reject snapshots containing the new fields.
Update all clients accessing the same account. Existing unpinned destinations
and deletion markers require no backfill. Run the HTTP integration tests
using local provider fixtures, then check real provider coverage and MapKit
gestures on a simulator before release.
