# Gori to Bulwrk observation mapping (B2)

The adapter reads Gori `Gori::Network::Observation#to_json` from
`/home/anom/gori/src/gori/network/observation.cr`. It is a producer boundary only.

| Gori field | Bulwrk field | Rule |
| --- | --- | --- |
| `epoch` + `id` | `observationId` | `gori:<epoch>:<id>`; deterministic fallback uses endpoint tuple. |
| caller context | `deviceId` | Required because Gori has no device identity. |
| `first_seen`, `last_seen` (µs) | `firstSeen`, `lastSeen`, `timestamp` | Convert to ISO; timestamp prefers `last_seen`. |
| `transport`, `family` | `transport`, `addressFamily` | Closed enum validation. |
| local/remote address and port | `local`, `remote` | Remote is required by Bulwrk; unconnected UDP is rejected as unsupported. |
| process snake_case fields | `process` camelCase fields | Preserve only bounded values; qualitative confidence maps to numeric confidence. |
| `interface_*`, `route`, `interface_kind` | `route` | WireGuard/Tailscale/OpenVPN/IPsec map directly; other tunnel kinds become `other`. |
| `backend` | `producer.capabilities` | Backend is provenance, not a classification. |
| adapter argument | `producer.version` | Always retained, including unknown. |

Gori `classification_*`, `proxy_flow_id`, `correlation_*`, lifecycle, counters,
inode, privilege and coverage are intentionally not copied into the B1 observation:
they are enrichment or producer metadata that Bulwrk’s current normalized domain
does not model. Classification, proxy correlation, policy and findings remain later
Bulwrk stages. No threat lookup, blocking, risk score, application identity or
finding is performed here.
