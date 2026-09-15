# Gori integration

Bulwrk consumes newline-delimited JSON observations from an optional local Gori
Unix socket. Configure the socket before launching Electron:

```sh
export BULWRK_GORI_SOCKET=/run/gori/observations.sock
export BULWRK_GORI_VERSION=0.6.0
```

When configured, the main process connects with a bounded reconnect supervisor,
validates each message, adapts it to the versioned Bulwrk
`NetworkObservation`, persists bounded metadata locally, and sends observations
through enrichment, attribution, route policy, and finding evaluation. The
renderer receives only the resulting typed IPC records.

When the variable is absent, invalid, or the producer is stopped, Bulwrk does
not spawn a process and does not fail startup. Native Bulwrk network
observations remain available. Producer messages are limited in size and JSON
depth; malformed, duplicate, replayed, and unsupported records are discarded
without crashing the app.

The socket transport is intentionally outside the domain contract. A future
TCP, named-pipe, Android, or test producer can use the same connector by
providing an `AsyncIterable` source to `GoriObservationConnector`.
