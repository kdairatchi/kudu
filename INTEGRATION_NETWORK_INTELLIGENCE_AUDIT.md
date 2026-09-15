# Bulwrk / Gori integration boundary audit

Date: 2026-09-14  
Scope: read-only boundary verification; no Gori or Bulwrk domain model changes.

## Contract mapping

The source of truth for the producer shape is Gori's `src/gori/network/observation.cr` and its `Observation#to_json`. The Bulwrk target is `src/shared/network-observation.ts`; translation is isolated in `src/main/services/gori-observation-adapter.ts`.

| Gori field | Bulwrk field | Transformation | Null/unknown behavior | Lossy? | Notes |
|---|---|---|---|---|---|
| `id`, `epoch` | `observationId` | `gori:<epoch>:<id>`; endpoint tuple fallback | Missing id uses deterministic endpoint fallback; missing epoch rejects | Yes | Prevents replay ambiguity only when producer identity is present |
| `first_seen`, `last_seen` | `firstSeen`, `lastSeen`, `timestamp` | microseconds → ISO-8601; timestamp prefers `last_seen` | Invalid/missing timestamps reject | No | Bulwrk stores normalized wall-clock strings |
| `transport` | `transport` | enum copy (`tcp`/`udp`) | Other values reject | No | |
| `family` | `addressFamily` | enum copy (`ipv4`/`ipv6`) | Other values reject | No | Address is checked with `node:net.isIP` |
| `local_address`, `local_port` | `local.address`, `local.port` | endpoint object | Missing/invalid rejects | No | Port range is validated |
| `remote_address`, `remote_port` | `remote.address`, `remote.port` | endpoint object | Gori may omit remote; Bulwrk rejects because its observation contract is flow-oriented | Yes | Listener-only records need a separate future contract |
| `process_pid`, `process_uid` | `process.pid`, `process.uid` | integer copy | Null becomes absent | No | PID is an observation, not identity proof |
| `process_executable`, `process_command_name` | `process.executable`, `process.processName` | bounded string copy | Null becomes absent | No | Attribution remains probabilistic |
| `cgroup_path`, `container_id` | `process.cgroup`, `process.container` | bounded string copy | Null becomes absent | No | Container labels are enrichment inputs |
| `process_confidence` | `process.confidence` | qualitative enum → numeric | Unknown → `0` | Yes | Evidence is not fabricated |
| `interface_name`, `interface_index` | `route.interface`, `route.interfaceIndex` | copy, route value preferred | Null becomes absent | No | |
| `interface_kind` / `route.kind` | `route.tunnelKind` | wireguard/tailscale/openvpn/ipsec/tun→other | Unknown kind becomes absent; no VPN is inferred | Yes | Physical and loopback kinds are not tunnel kinds |
| `route.confidence`, `route.evidence` | `route.confidence`, `route.evidence` | qualitative confidence mapping; evidence capped | Unknown → `0`; malformed evidence → `[]` | Yes | |
| `backend` | `producer.capabilities[]` | backend plus `socket-observation` | Missing backend omitted | Yes | Capability is descriptive only |
| producer version (adapter argument) | `producer.version` | explicit adapter input | Missing/empty → `unknown` | No | Gori JSON currently has no schema version field |
| `classification_kind`, `classification_confidence`, `classification_evidence` | — | intentionally not copied | Unknown remains unknown | Yes | Classification is derived enrichment, not normalized fact |
| `proxy_flow_id`, `correlation_status`, `correlation_evidence` | — | intentionally not copied | Unknown remains unknown | Yes | Proxy correlation belongs to Bulwrk enrichment |
| `transport_state`, `bytes_*`, `inode`, `lifecycle`, `privilege_level`, `coverage` | — | intentionally dropped | Not represented | Yes | Not required by current neutral contract; no payloads are accepted |

Bulwrk schema version `1` is validated by `parseNetworkObservation`. The adapter emits version `1` after successful validation. Unsupported Bulwrk versions and malformed producer records return an error result and never throw to the caller. Gori's current wire shape has no version marker; a runtime integration must provide the producer version out of band and reject an unrecognized Gori contract before ingestion.

## Test evidence

`src/main/services/integration-boundary.test.ts` uses a serialized record captured from the real Gori Crystal serializer and verifies TCP, UDP, IPv4, IPv6, unknown PID, WireGuard, Tailscale, Docker, localhost, QUIC/BitTorrent/DHT classification isolation, explicit route satisfaction/violation, unknown destination, duplicate/replayed records, out-of-contract schema, truncated input, empty producer, and a 10,000-record burst. It also asserts content-like extras (`password`, cookies, HTTP body, media title, info hash) do not survive normalized serialization. `gori-observation-ingestor.test.ts` verifies bounded message/depth limits, stopped/restarted producers, replay deduplication, out-of-order draining, queue overflow, and handoff into the shared downstream pipeline.

The existing adapter, enrichment, policy, correlation, security-review, and pipeline tests cover validation, bounded queues/cache, contradiction handling, stale intelligence, and local-only enrichment. The Electron main process now starts the optional configured Unix-socket runtime (`BULWRK_GORI_SOCKET`) and merges drained Gori observations into the Network Intelligence IPC view; without that setting, native Bulwrk observations continue unchanged.

## Failure and independence evidence

- Gori is not a Bulwrk package dependency; adapter tests import only a wire-shape type and pure normalization code.
- Empty input and malformed input are handled as data errors; duplicate IDs are deduplicated and batches are capped at 5,000.
- Unsupported normalized schema versions are rejected cleanly.
- `GoriObservationIngestor`, `consumeGoriObservationStream`, and `GoriObservationConnector` provide bounded ingestion, chunk reassembly, restart handling, reconnect backoff, and clean shutdown. The Unix socket connector is wired behind explicit `BULWRK_GORI_SOCKET` configuration.
- No executable end-to-end test currently starts Gori, stops it, restarts it, or proves a 10,000-event stream remains responsive across process restarts.

## Privacy evidence

The normalized contract has no payload, HTTP body, credential, cookie, media title, torrent name, or info-hash field. The adapter ignores unknown producer keys. Existing privacy documentation and tests keep observation metadata local by default. The device API now allowlists bounded network-event metadata and strips control characters/content-like keys before persistence or sync.

`NetworkObservationStore` adds bounded local JSON retention with atomic replacement, schema validation, corruption tolerance, and replay suppression across reloads. It is local-only; it does not upload observations.

## Verdict basis

The mapping and pure boundary behavior are compatible for flow observations. Full integration readiness remains deployment-dependent because no production Gori endpoint is configured in this repository. The fixture pipeline and socket tests prove the transport, lifecycle, normalization, and downstream behavior without requiring Gori to be installed.

Latest verification: repository-wide `npm test` passed with 174 test files and 2,805 tests; the production build and `git diff --check` also pass. The configured Unix-socket runtime, bounded connector, local retention store, and cloud metadata allowlist are now covered by focused tests. Remaining deployment work is selecting the actual Gori socket path and enabling `BULWRK_GORI_SOCKET`; no Gori installation is required for Bulwrk's native path.
