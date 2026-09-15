# Media network intelligence audit (B0)

This audit records what the Bulwrk repository actually implements before adding a
producer-neutral network intelligence layer. Roadmap and target-architecture prose
describe several future services; the paths below are the shipped seams.

## Existing architecture and data flow

Bulwrk is one Electron application. The renderer uses a typed `window.kudu` preload
bridge (`src/preload/index.ts`), which invokes allowlisted IPC handlers in
`src/main/ipc/`; the main process owns platform and service I/O. Production windows
use context isolation and disable Node integration (`src/main/index.ts`). Local
state is JSON under Electron `userData`; selected database/optimization paths use
SQLite (`better-sqlite3`). Optional cloud/device API access is a separate Node HTTP
control plane under `src/cloud/device-api/`.

```
OS / Android APIs ─┐
                   ├─ platform adapters → main services → IPC/preload → React UI
filter feeds ──────┘             │
                                 ├─ local stores (JSON/SQLite)
                                 └─ optional signed device API → cloud store/dashboard
```

## Implemented network and security paths

| Concern | Implementation | Current behavior |
| --- | --- | --- |
| Destination matching | `src/main/services/network-guard.ts`, `src/shared/network-guard.ts` | Domain, parent-domain, IP and CIDR matching; deterministic allow/alert/block, category and numeric confidence. |
| Live connections | `src/main/services/network-monitor.ts`, `src/main/platform/{linux,win32,darwin}/network.ts` | Established TCP metadata, PID/process best effort, listening ports, country enrichment, user rules; no payloads. Linux uses `ss`/`ps`; Linux DNS cache is unavailable. |
| Threat polling | `src/main/services/threat-monitor.ts` | Periodic established-connection and DNS-cache checks against local blacklist, capped/deduplicated snapshots. |
| DNS guard | `src/main/services/dns-resolver.ts`, `dns-enforcement.ts`, `dns-blocklist-refresh.ts` | Loopback DoT resolver, filter lists/rules, optional reversible system DNS enforcement. |
| Rules/policy | `src/shared/policy.ts`, `src/main/services/policy-engine.ts`, `network-rules-store.ts` | Global or app-scoped allow/block rules; deterministic precedence. |
| Risk/findings | `src/main/services/risk-engine.ts`, `desktop-inventory.ts`, `src/shared/risk.ts`; cloud `store.ts` | Evidence-bearing deterministic application risk; finding lifecycle, confidence, category, remediation, dedupe and category-weighted score. |
| Device API | `src/main/services/device-command-agent.ts`, `device-api-client.ts`, `src/cloud/device-api/{handlers,store,server}.ts` | Ed25519 enrollment/signatures, inventory/findings, network-event batches, policies/isolation and signed allowlisted commands. |
| Renderer surfaces | `src/renderer/src/pages/NetworkGuardPage.tsx`, `ThreatMonitorPage.tsx`, `CloudPage.tsx` | Connections/topology, DNS, rules, port scan, destination check, threat alerts, parent device/findings/events/policy controls. |
| CLI | `src/main/cli.ts` | Network cleanup, destination checks, GeoIP and security scans; no general connection-observation contract. |

## Existing event models and privacy

`ConnectionRecord` (`src/shared/network-monitor.ts`) contains remote/local ports,
PID, process, verdict, category, confidence and country, but no local address,
transport family, interface, producer or observation identity. `NetworkEvent`
(`src/shared/network-guard.ts`) is a verdict event, not a raw observation.
Threat snapshots retain bounded flagged metadata in memory. The device API keeps a
bounded in-memory network-event ring (5,000) and findings (500 per device); Android
`EventBatcher` keeps 200 events. DNS resolver logs retain 100 recent query metadata
entries. These are metadata-only paths: privacy documentation excludes payloads,
passwords, messages, documents, screenshots and media streams. Cloud sharing is
opt-in through settings and device enrollment; retention/deletion controls are not
yet a unified product seam.

## Risk, finding and policy ownership

Risk scoring is Bulwrk-owned and deterministic (`risk-engine.ts`); confidence and
evidence are first-class. Cloud findings preserve category, confidence, evidence,
review status and remediation, and calculate a device score. Network rules are
explicit user policy and can override automatic indicator verdicts. No existing
model records a separate policy expectation (for example, “qbittorrent must use
wg0”) alongside observed route facts.

## Android TV capabilities

`apps/android-tv/` provides PackageManager inventory, APK/certificate hashes,
sideload and permission posture, WorkManager polling, signed command execution,
DNS-only `VpnService` guard, policy/isolation, and batched `dns_blocked`, finding,
and isolation events. VPN consent is honestly reported as pending. It does not
provide general TCP/UDP socket attribution, interface attribution, QUIC/P2P
classification, or proof that arbitrary app traffic used the VPN.

## Linux capabilities

Linux adapters use `/usr/bin/ss` for established TCP sockets and listening ports,
`/usr/bin/ps` for names, `nmcli` for Wi-Fi profiles, and `resolvectl`/`nscd` for
cache flushing. There is no Linux DNS-cache dump, UDP flow model, route/interface
attribution, container/cgroup attribution, or VPN-path proof. This is observation
coverage, not a reason to duplicate a low-level collector in Bulwrk.

## Gori boundary and ownership

Gori may supply low-level socket/PID/interface/DNS observations, including QUIC,
BitTorrent/DHT and proxy-bypass facts. Bulwrk must ingest neutral observations and
own normalization, destination/app/Kodi/container enrichment, policy expectations,
risk, findings, explanations, visualization and remediation. Bulwrk must continue
to operate with no Gori producer; fixtures, Android events and a future native
collector are equivalent inputs.

## Missing seams and deferred technical debt

Missing seams are a stable observation identity/schema version, explicit producer
capabilities, local/remote endpoint and route facts, attribution confidence/evidence,
and separate enrichment/policy/finding records. Existing `window.kudu` naming,
legacy cloud agent contracts, JSON stores, in-memory reference API, incomplete Linux
coverage, and the planned monorepo/Rust migration are deliberately left unchanged.

## Recommended Phase B1 scope

Add the smallest versioned, producer-independent `NetworkObservation` contract with
strict parsing, JSON round-trip and compatibility tests. Include fixtures for the
required transport, route, attribution, classification and proxy cases. Keep
classification and policy out of the observation fact; do not define a final Gori
API or add a collector, dashboard, enforcement, cloud migration, or storage rewrite.
