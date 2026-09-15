import { describe, expect, it } from 'vitest'
import { buildNetworkIntelligence } from './network-intelligence-pipeline'

describe('network intelligence pipeline', () => {
  it('runs a live observation through normalization, enrichment, attribution and policy', () => {
    const records = buildNetworkIntelligence([{ remoteAddress: '203.0.113.8', remotePort: 443, localPort: 4000, pid: 42 }], new Map([[42, 'qbittorrent']]), [{ value: '203.0.113.8', type: 'ip', category: 'c2', source: 'fixture' }], 'device', 1770000000000)
    expect(records).toHaveLength(1)
    expect(records[0].observation.schemaVersion).toBe(1)
    expect(records[0].application.id).toBe('qBittorrent')
    expect(records[0].enrichment.securityReputation).toBe('known_malware_infrastructure')
    expect(records[0].policy?.summary).toBe('INSUFFICIENT ROUTE EVIDENCE')
  })
})
