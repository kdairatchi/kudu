import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { NetworkObservationStore } from './network-observation-store'
import { adaptGoriObservation } from './gori-observation-adapter'

const make = (id: number) => adaptGoriObservation({ id, epoch: 'store', first_seen: 2_000_000, last_seen: 2_000_000, lifecycle: 'established', transport: 'tcp', family: 'ipv4', local_address: '192.0.2.2', local_port: 4000, remote_address: `198.51.100.${id}`, remote_port: 443, process_confidence: 'unknown', interface_kind: 'unknown', route: { kind: 'unknown', confidence: 'unknown', evidence: [] } }, 'device').observation!

describe('NetworkObservationStore', () => {
  it('persists bounded normalized metadata and suppresses replay across reload', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bulwrk-observations-')); const path = join(dir, 'observations.json')
    try { const first = new NetworkObservationStore(path, 2); first.append(make(1)); first.append(make(2)); first.append(make(3)); first.append(make(3)); expect(new NetworkObservationStore(path, 2).load().map((x) => x.observationId)).toEqual(['gori:store:2', 'gori:store:3']) } finally { rmSync(dir, { recursive: true, force: true }) }
  })

  it('ignores corrupt and unsupported persisted records', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bulwrk-observations-')); const path = join(dir, 'observations.json')
    try { writeFileSync(path, JSON.stringify([{ schemaVersion: 99 }, { nope: true }])); expect(new NetworkObservationStore(path).load()).toEqual([]) } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
