import { describe, expect, it } from 'vitest'
import { MEDIA_BOX_PRESETS, evaluateMediaBoxContext } from './media-box-profile'
import type { NetworkObservation } from './network-observation'

const observation: NetworkObservation = { schemaVersion: 1, observationId: 'obs-1', deviceId: 'dev-1', timestamp: '2026-01-01T00:00:00Z', transport: 'tcp', addressFamily: 'ipv4', local: { address: '192.0.2.2', port: 4000 }, remote: { address: '198.51.100.2', port: 443 }, route: { interface: 'eth0', evidence: ['fixture'] }, producer: { type: 'fixture' } }

describe('Media Box profile', () => {
  it('provides customizable presets and keeps research visibility high', () => {
    expect(MEDIA_BOX_PRESETS.research.visibility).toBe('maximum')
    expect(MEDIA_BOX_PRESETS.research.requireAuthenticatedHttpsRepositories).toBe(true)
  })
  it('creates explanatory non-enforcing findings', () => {
    const findings = evaluateMediaBoxContext({ observation, managementInterface: true, externalExposure: true, newExternalDestination: true, sideloadedApp: true }, MEDIA_BOX_PRESETS.balanced)
    expect(findings.map((f) => f.kind)).toEqual(['management_exposed', 'new_external_destination', 'sideloaded_application'])
    expect(findings[0]).toMatchObject({ confidence: 0.95, userAction: expect.any(String), whatHappened: expect.any(String), whyItMatters: expect.any(String), evidence: expect.any(Array) })
  })
  it('does not treat localhost as exposure without an exposure fact', () => {
    expect(evaluateMediaBoxContext({ observation, managementInterface: true }, MEDIA_BOX_PRESETS.strict)).toHaveLength(0)
  })
  it('reports VPN uncertainty instead of blocking', () => {
    const findings = evaluateMediaBoxContext({ observation, vpnRequired: true, expectedInterface: 'wg0' }, MEDIA_BOX_PRESETS.strict)
    expect(findings[0].kind).toBe('vpn_route_unknown_or_mismatched')
    expect(findings[0].userAction).toContain('Review')
  })
})
