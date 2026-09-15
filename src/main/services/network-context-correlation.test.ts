import { describe, expect, it } from 'vitest'
import { correlateNetworkContext } from './network-context-correlation'
import type { NetworkObservation } from '../../shared/network-observation'

const base: NetworkObservation = { schemaVersion: 1, observationId: 'o1', deviceId: 'd1', timestamp: '2026-01-01T00:00:00Z', transport: 'tcp', addressFamily: 'ipv4', local: { address: '192.0.2.2', port: 1 }, remote: { address: '198.51.100.2', port: 443 }, producer: { type: 'fixture' } }

describe('network context correlation', () => {
  it('correlates process executable to a known application', () => {
    const result = correlateNetworkContext({ ...base, process: { pid: 12, executable: '/usr/bin/qbittorrent', processName: 'qbittorrent', evidence: ['socket'] } })
    expect(result.application).toMatchObject({ id: 'qBittorrent', name: 'qBittorrent', type: 'torrent' })
    expect(result.application.evidence).toContain('PID 12 -> executable /usr/bin/qbittorrent')
  })

  it('uses cgroup and container labels without port-only guesses', () => {
    const result = correlateNetworkContext({ ...base, process: { container: 'jellyfin', cgroup: '/docker/abc', evidence: ['cgroup'] } })
    expect(result.application.id).toBe('jellyfin')
    expect(correlateNetworkContext(base).application.name).toBe('unknown')
  })

  it('handles contradictory evidence conservatively', () => {
    const result = correlateNetworkContext({ ...base, process: { processName: 'plex', container: 'jellyfin', evidence: ['pid'] } })
    expect(result.application.name).toBe('unknown')
    expect(result.application.conflicts.length).toBeGreaterThan(0)
    expect(result.application.evidence).toContain('application evidence conflicts')
  })

  it('reports route context independently', () => {
    const result = correlateNetworkContext({ ...base, route: { interface: 'tailscale0', tunnelKind: 'tailscale', confidence: 0.9, evidence: ['route lookup'] } })
    expect(result.route).toMatchObject({ interface: 'tailscale0', tunnelKind: 'tailscale', confidence: 0.9 })
  })
})
