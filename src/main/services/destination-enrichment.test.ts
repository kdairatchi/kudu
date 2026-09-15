import { describe, expect, it, vi } from 'vitest'
import { DestinationEnrichmentService } from './destination-enrichment'
import type { NetworkObservation } from '../../shared/network-observation'

const obs = (address: string): NetworkObservation => ({ schemaVersion: 1, observationId: address, deviceId: 'd', timestamp: '2026-01-01T00:00:00Z', transport: 'tcp', addressFamily: address.includes(':') ? 'ipv6' : 'ipv4', local: { address: '192.168.1.2', port: 4 }, remote: { address, port: 443 }, producer: { type: 'fixture' } })

describe('destination enrichment', () => {
  it('returns first-class unknown without creating a finding', () => {
    const result = new DestinationEnrichmentService().enrichLocal(obs('203.0.113.4'), [], 1000)
    expect(result.securityReputation).toBe('unknown')
    expect(result.contentCategory).toBe('unknown')
    expect(result.newlySeen).toBe(true)
  })
  it('keeps reputation separate from content category', () => {
    const result = new DestinationEnrichmentService().enrichLocal(obs('tracker.example'), [{ value: 'tracker.example', type: 'domain', category: 'phishing', source: 'fixture' }], 1000)
    expect(result.securityReputation).toBe('known_phishing')
    expect(result.contentCategory).toBe('unknown')
  })
  it('classifies local, loopback and private addresses without network calls', () => {
    const service = new DestinationEnrichmentService()
    expect(service.enrichLocal(obs('127.0.0.1'), [], 1000).contentCategory).toBe('loopback')
    expect(service.enrichLocal(obs('fd00::1'), [], 1000).contentCategory).toBe('private_address')
  })
  it('caches aggressively and refreshes asynchronously through an explicit provider', async () => {
    const service = new DestinationEnrichmentService(100)
    const provider = { lookup: vi.fn(async () => ({ securityReputation: 'known_trusted_vendor' as const, source: 'provider', confidence: 0.9, evidence: ['signed vendor'] })) }
    const first = service.enrichLocal(obs('198.51.100.8'), [], 1000)
    const refreshed = await service.enrichAsync(obs('198.51.100.8'), provider, 1100)
    expect(refreshed.securityReputation).toBe('known_trusted_vendor')
    expect(provider.lookup).toHaveBeenCalledTimes(1)
    expect(service.enrichLocal(obs('198.51.100.8'), [], 2000).freshness).toBe('stale')
    expect(first.source).toBe('local-observation')
  })
  it('does not treat torrent-related content as malicious reputation', () => {
    const service = new DestinationEnrichmentService()
    const result = service.enrichAsync(obs('p2p.example'), { lookup: async () => ({ contentCategory: 'p2p_related', source: 'fixture', confidence: 0.8 }) }, 1000)
    return expect(result).resolves.toMatchObject({ securityReputation: 'unknown', contentCategory: 'p2p_related' })
  })
})
