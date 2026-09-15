# Media network intelligence hostile security review (B9)

Scope: the B1–B8 additions in `src/shared/network-observation.ts`, the Gori adapter,
correlation/profile/enrichment services, route policies, fixtures, and the Network
Intelligence renderer.

## Findings and controls

The producer boundary treats Gori data as untrusted: records are type-checked,
bounded, family-checked, timestamp-validated, malformed records are rejected, and
batch input is capped at 5,000 with duplicate observation IDs removed. Endpoint and
evidence fields are bounded. Invalid IPv6 and integer/port values cannot reach the
normalized model. Timestamp conversion rejects non-finite and negative microseconds.

Attribution is evidence-based and contradictory candidates become unknown with low
confidence. PID, process name, and container labels are hints supplied by a producer;
they are not authentication. PID reuse and races therefore reduce confidence rather
than proving identity. No port-only application attribution exists.

The renderer uses React text interpolation and escaped `JSON.stringify` output, so
HTML, React markup, terminal escape bytes, malicious DNS names, process names, and
container names are not interpreted as markup. No `dangerouslySetInnerHTML`, shell
execution, SQL construction, or new IPC channel was added. The existing preload/main
boundary remains the only renderer access path.

The enrichment cache is bounded to 5,000 entries and the asynchronous provider queue
to 100 destinations. The hot observation path performs no remote request. Provider
results are advisory cache data with source, timestamp, freshness, confidence and
evidence; stale reputation is labeled stale. Unknown destinations do not create
findings. Threat-feed poisoning remains a feed trust/licensing concern: indicators
are local inputs and must be validated by the existing feed/update pipeline before
use.

No secrets, certificates, packet payloads, command lines, media titles, documents or
credentials enter these models. Certificate strings are not consumed by the feature.
No new dependency was introduced. Existing bounded cloud/device ring buffers and
finding caps remain unchanged; this feature adds no persistent retention store.

## Data boundaries

Stays local by default: raw observations, process/executable/cgroup attribution,
route/interface facts, destination cache, Kodi invocation metadata, repository audit
metadata, and investigation raw metadata. Optional cloud/device telemetry may sync
minimal network-event metadata only when the existing device/cloud enrollment and
sharing settings permit it. Packet payloads, DNS payload contents, passwords, private
messages, media titles, documents, process environments and private keys never sync.

Current bounded defaults are 5,000 cached destinations, 100 pending enrichment
lookups, 5,000 reference-store network events, 500 findings per device, and 100 DNS
resolver log entries. Export uses the existing renderer/device API surfaces and emits
metadata only; there is no new bulk export path.

## Review checklist

No duplicate collector, giant abstraction, placeholder TODO, dead code, arbitrary
dependency, silent security failure, SQL/IPC expansion, or automatic blocking was
introduced in B9. Existing unrelated dynamic-import build warnings remain. The
review does not claim that upstream feed authenticity, OS kernel attribution, or
cloud production retention are solved; those require their respective owners.
