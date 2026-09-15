import { describe, expect, it } from 'vitest'
import { auditKodiRepository, correlateKodiAddon } from './kodi-correlation'
import type { NetworkObservation } from '../../shared/network-observation'

const observation: NetworkObservation = { schemaVersion: 1, observationId: 'k1', deviceId: 'd', timestamp: '2026-01-01T00:00:00.025Z', transport: 'tcp', addressFamily: 'ipv4', local: { address: '192.0.2.2', port: 4 }, remote: { address: '203.0.113.50', port: 443 }, process: { pid: 10, processName: 'kodi.bin', evidence: ['process'] }, producer: { type: 'fixture' } }

describe('Kodi correlation', () => {
  it('attributes an addon only with process, time and destination evidence', () => {
    const result = correlateKodiAddon(observation, [{ addonId: 'plugin.video.example', timestamp: '2026-01-01T00:00:00.000Z', processName: 'kodi.bin', uri: 'plugin://plugin.video.example' }], [{ destination: '203.0.113.50', timestamp: '2026-01-01T00:00:00.028Z', pid: 10 }])
    expect(result).toMatchObject({ addonId: 'plugin.video.example', confidence: 0.94 })
    expect(result.evidence).toContain('destination correlation')
  })
  it('returns unknown for weak or conflicting evidence', () => {
    expect(correlateKodiAddon(observation, [], [])).not.toHaveProperty('addonId')
    const result = correlateKodiAddon(observation, [{ addonId: 'a', timestamp: observation.timestamp }, { addonId: 'b', timestamp: observation.timestamp }], [{ destination: observation.remote.address, timestamp: observation.timestamp }])
    expect(result.conflicts).toEqual(['a', 'b'])
    expect(result.confidence).toBeLessThan(0.5)
  })
  it('distinguishes remote HTTP from loopback HTTP repositories', () => {
    expect(auditKodiRepository({ id: 'a', repositoryUrl: 'http://127.0.0.1:8080/addons', version: '1', dependencies: [] })?.transport).toBe('loopback_http')
    expect(auditKodiRepository({ id: 'a', repositoryUrl: 'http://repo.example/addons', version: '1', dependencies: [] })?.transport).toBe('http')
    expect(auditKodiRepository({ id: 'a', repositoryUrl: 'https://repo.example/addons', source: 'community' })?.review).toBe(true)
  })
})
