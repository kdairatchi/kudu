# Final Network Intelligence Audit

## Gate result

**BULWRK_NOT_READY_FOR_GORI**

The feature is independent of Gori at the code/dependency level and the pure layers
are individually tested, but the intended observation → enrichment → policy → finding
pipeline is not wired into the running application. The current Network Intelligence
page consumes the legacy `ConnectionOverview` only.

## Baseline

- Branch: `feat/media-network-intelligence`
- Working tree contains the B1–B9 implementation as uncommitted changes.
- `git diff --check`: passed.
- `npm test`: passed — 168 files, 2,783 tests.
- `npm run validate:rules`: passed.
- `npm run build`: passed.
- `npm run lint`: unavailable; package has no script.
- `npm run typecheck`: unavailable; package has no script.
- `npm run integration:test`: unavailable; package has no script.

Build warnings are existing dynamic-import chunking warnings. No feature gate failure
was hidden or reported as a fake pass.

## Architecture trace

The implemented standalone path is:

`Gori wire JSON → GoriObservationAdapter → NetworkObservation →
DestinationEnrichmentService / network-context-correlation → route policy/profile →
NetworkFinding-shaped result`

The running path is instead:

`platform TCP snapshot → Network Guard / ConnectionOverview → preload IPC →
NetworkGuardPage or NetworkIntelligencePage`

The adapter is only at `src/main/services/gori-observation-adapter.ts`; Bulwrk does
not import, install, spawn, or require Gori. Gori absence therefore does not prevent
Bulwrk startup or legacy Network Guard operation.

## Capability matrix

| Capability | Status | Evidence |
|---|---|---|
| Normalized observation contract | TEST-ONLY | `src/shared/network-observation.ts`; no producer ingestion seam. |
| Schema versioning | WORKING | Version 1 parser and round-trip tests. |
| Gori adapter | TEST-ONLY | Adapter and fixture tests; no runtime caller. |
| Producer validation | PARTIAL | Adapter bounds/family checks; no message ingress size/depth boundary. |
| Application attribution | TEST-ONLY | Pure correlation service; not connected to observations/UI. |
| Container attribution | TEST-ONLY | cgroup/container label tests only. |
| Kodi attribution | TEST-ONLY | Optional pure correlator; no event/log ingestion. |
| Media Box profile | TEST-ONLY | Pure expectation evaluator. |
| balanced/family/strict/research presets | WORKING | Preset definitions and tests, standalone. |
| VPN route policy | TEST-ONLY | Pure evaluator; no live policy feed or findings integration. |
| Destination enrichment | TEST-ONLY | Bounded local cache/provider seam; no runtime caller. |
| Threat intelligence | PARTIAL | Existing Network Guard indicators are usable locally; new enrichment does not consume the running feed path. |
| Finding generation | UNWIRED | Existing legacy findings remain; new network findings are not persisted or submitted. |
| Confidence/evidence | WORKING | Present in new pure models and tests. |
| Local retention | PARTIAL | New cache is bounded in memory; no unified observation retention policy. |
| Cloud telemetry filtering | PARTIAL | Existing cloud controls apply to legacy telemetry; new observations have no sync path. |
| LIVE UI | PARTIAL | View exists, but uses legacy overview and displays placeholder/unknown route/intelligence. |
| APPLICATIONS UI | PARTIAL | Grouped legacy applications; no derived attribution/policy summaries. |
| INVESTIGATE UI | PARTIAL | Selection and raw legacy metadata exist; enrichment, related events, Gori flows and confidence are unavailable. |
| Requested filters | UNWIRED | Only one free-text filter exists; device/protocol/route/container/risk/time/proxy filters are absent. |
| Topology view | PARTIAL | Existing Network Guard topology exists; new page has no topology visualization. |

## Security and privacy review

Local only: raw observations, process/executable/cgroup and route metadata, Kodi
invocation metadata, destination cache, repository audit data, and investigation
metadata by default.

Optionally synced: only existing enrolled-device/cloud metadata paths, subject to
their current settings. The new observation pipeline has no cloud upload integration.

Never synced: packet payloads, media titles, documents, passwords, private messages,
process environments, credentials, private keys, and info hashes unless a separate
explicit producer policy permits them (no such path exists here).

Controls verified in tests include malformed Gori JSON rejection, IPv6 family checks,
bounded batch size, duplicate IDs, bounded evidence, bounded enrichment cache and
queue, stale cache labeling, React text escaping, no shell/SQL/IPC expansion, and
unknown/conflict handling. Remaining risks are architectural: no ingress size/depth
limit exists because no runtime ingress exists, and threat-feed authenticity remains
with the existing feed pipeline.

## False-positive invariants

The pure tests preserve these distinctions: an observed `wg0` is not automatically
safe; `eth0` is not automatically a leak; unknown is not malicious; P2P is not
malicious; loopback HTTP is distinct from remote HTTP; Kodi timing correlation is
probable rather than certain; and no route violation exists without an explicit
route policy.

## Representative fixture coverage

Pure tests cover TCP, UDP, IPv6, unknown PID/process, WireGuard, Tailscale, Docker,
qBittorrent, Kodi addon timing/destination correlation, local/unknown destinations,
malicious indicator hits, stale cache state, LAN/loopback, and explicit route
violation/satisfaction. They do not execute as one runtime pipeline, and no persisted
finding is produced from them. This is the principal readiness gap.

## UI review

The page uses Bulwrk CSS variables, React escaping, keyboard-focusable buttons and
an input, plus empty and unknown states. It lacks dedicated loading/error/partial-data
states, the requested structured filter set, large-count summaries, and wired
intelligence/policy/finding details. It also shows placeholder claims such as
“policy status unknown” and “Related events and Gori flows: unavailable,” accurately
signaling missing data but confirming the experience is not complete.

## Blockers

1. Wire a producer-neutral ingestion path into the main/service layer, including the
   Gori adapter as one optional producer and bounded ingress limits.
2. Connect normalized observations to attribution, destination enrichment, explicit
   route policies, and persisted/cloud-filtered findings.
3. Replace legacy-only UI data with the resulting pipeline and implement the required
   investigation fields and filters.
4. Add an integration test that runs representative fixtures through observation,
   enrichment, policy, and finding outputs with Gori absent and present.
