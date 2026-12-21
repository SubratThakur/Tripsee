# Operating the connected MVP

The initial hosting assumption is one VPS for the application, PostgreSQL and
a TLS reverse proxy. For budgeting only, allow USD 15/month for the host,
USD 3 for encrypted off-host backups and USD 1 for a domain, or USD 19/month
before taxes. These are placeholders, not quotes. Traffic, snapshot retention,
media, mail and geocoding can change the total. Local development needs no
paid API account. The Compose file is for local development.

## Capacity and release checks

The [Phase 4 capacity report](performance.md) documents the local 100- and
1,000-user runs, workload assumptions, regression checks and remaining limits.
Use the deployment host and realistic data before committing to capacity.

Before a public beta, verify the iOS flow on a disposable simulator, airplane
mode recovery and account switching, and run Compose against PostgreSQL 18.
The test harness uses an embedded PostgreSQL 19 beta. Exercise backup and
restore, configure TLS and trusted proxy addresses, and verify rate limits
with real clients. Sharing, poll, expense and map endpoints each allow 30 requests per minute per account.
Sync, profile and logout allow 300 requests per minute per route per account.
Login and registration each allow ten requests per minute per socket IP.
The default public limit is 300 requests per minute per IP. A proxy can
aggregate unrelated users. Configure edge limits for unauthenticated traffic.
Plan sign-in recovery, email verification, encrypted local storage and cache
retention. Add resource monitoring and scheduled off-host backups before
production. No deployment or backup job is provisioned here.

## Services and alternatives

- [Photon](https://github.com/komoot/photon#demo-server) is Apache-2.0 and
  self-hostable. Its keyless demo permits only occasional searches and has
  no availability guarantee. Set PHOTON_URL on the server for broader search.
  The old EXPO_PUBLIC_PHOTON_URL client setting is retired. Explicit searches
  can send text to the configured provider. Coordinate entry works locally. Budget separately for hosting a
  regional index. The [public Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/)
  forbids autocomplete and limits aggregate traffic to one request per second.
  TripSee no longer calls that endpoint.
- [OSRM](https://github.com/Project-OSRM/osrm-backend) is BSD-2-Clause and
  can be self-hosted without an API key. Regional data preparation, RAM and
  updates have an operating cost. Use a server for each routing profile you
  support. No public endpoint is enabled. The alternative is the built-in
  straight-line planner. Check [OpenStreetMap attribution and data licensing](https://www.openstreetmap.org/copyright)
  when distributing map data or results.
- react-native-maps uses the native iOS map provider. The wrapper is open
  source. Apple map data is proprietary and cannot be self-hosted. This build
  supplies no paid key. Review provider terms and attribution before release.
  A possible alternative is MapLibre with licensed, self-hosted tiles.
- The original [Unsplash](https://unsplash.com/license) cover URLs use a
  third-party CDN without a search API key. The service is proprietary.
  Verify individual asset rights before distribution. Bundle owned images
  locally to remove CDN dependence and avoid disclosing image requests.
- Identity, the REST service and PostgreSQL run locally using open-source
  libraries and require no external API keys. Media object storage, email
  delivery and external monitoring are deferred.
