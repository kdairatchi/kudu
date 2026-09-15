import { describe, expect, it } from 'vitest'
import { adaptGoriObservation, adaptGoriObservations } from './gori-observation-adapter'
import { DestinationEnrichmentService } from './destination-enrichment'
import type { NetworkObservation } from '../../shared/network-observation'

const gori = { epoch: 'e', first_seen: 1_000_000, last_seen: 1_000_001, lifecycle: 'observed', transport: 'tcp', family: 'ipv6', local_address: '2001:db8::1', local_port: 1, remote_address: '2001:db8::2', remote_port: 443, process_command_name: '\u001b[31m<script>', interface_name: 'eth0' }
const obs: NetworkObservation = { schemaVersion: 1, observationId: 'x', deviceId: 'd', timestamp: new Date().toISOString(), transport: 'tcp', addressFamily: 'ipv4', local: { address: '192.0.2.1', port: 1 }, remote: { address: '198.51.100.1', port: 443 }, producer: { type: 'test' } }

describe('hostile network intelligence inputs', () => {
  it('rejects malformed IPv6 and bounds duplicate batches', () => {
    expect(adaptGoriObservation({ ...gori, remote_address: 'not-ipv6' }, 'd').observation).toBeNull()
    const result = adaptGoriObservations(Array.from({ length: 5100 }, () => gori), 'd')
    expect(result.observations).toHaveLength(1)
  })
  it('keeps terminal and markup bytes as inert data at the boundary', () => {
    const result = adaptGoriObservation(gori, 'd').observation
    expect(result?.process?.processName).toContain('<script>')
  })
  it('bounds asynchronous enrichment work', async () => {
    const service = new DestinationEnrichmentService(1000, 5000, 1)
    let release!: () => void
    const pending = new Promise<null>((resolve) => { release = () => resolve(null) })
    const provider = { lookup: async () => pending }
    const first = service.enrichAsync(obs, provider)
    const second = await service.enrichAsync({ ...obs, observationId: 'y', remote: { address: '198.51.100.2', port: 443 } }, provider)
    expect(second.securityReputation).toBe('unknown')
    release(); await first
  })
})
