import { describe, expect, it } from 'vitest'
import { classifyRouteScope, evaluateRoutePolicy, MEDIA_BOX_ROUTE_POLICIES, type RoutePolicy } from './route-policy'
import type { NetworkObservation } from './network-observation'

const base: NetworkObservation = { schemaVersion: 1, observationId: 'r1', deviceId: 'd1', timestamp: '2026-01-01T00:00:00Z', transport: 'tcp', addressFamily: 'ipv4', local: { address: '192.168.1.2', port: 1 }, remote: { address: '8.8.8.8', port: 443 }, producer: { type: 'fixture' } }
const policy = MEDIA_BOX_ROUTE_POLICIES[0]

describe('route policy', () => {
  it('classifies IPv4, IPv6, LAN, loopback and Docker routes', () => {
    expect(classifyRouteScope('8.8.8.8')).toBe('internet')
    expect(classifyRouteScope('192.168.1.1')).toBe('private_lan')
    expect(classifyRouteScope('10.0.0.1')).toBe('private_lan')
    expect(classifyRouteScope('fd00::1')).toBe('private_lan')
    expect(classifyRouteScope('::1')).toBe('loopback')
    expect(classifyRouteScope('172.17.0.4', { interface: 'docker0', evidence: [] })).toBe('docker_bridge')
  })
  it('satisfies explicit qBittorrent WireGuard policy', () => {
    const result = evaluateRoutePolicy({ ...base, route: { interface: 'wg0', tunnelKind: 'wireguard', confidence: 1, evidence: ['kernel'] } }, 'qBittorrent', policy)
    expect(result?.summary).toBe('ROUTE POLICY SATISFIED')
  })
  it('reports violation and VPN LEAK only for an explicit VPN policy', () => {
    const result = evaluateRoutePolicy({ ...base, route: { interface: 'eth0', evidence: ['kernel'] } }, 'qBittorrent', policy)
    expect(result?.summary).toBe('ROUTE POLICY VIOLATION')
    expect(result?.vpnLeakSummary).toBe('VPN LEAK')
    const noPolicy = evaluateRoutePolicy({ ...base, route: { interface: 'eth0', evidence: [] } }, 'chromium', policy)
    expect(noPolicy).toBeNull()
  })
  it('distinguishes missing route evidence from violation', () => {
    const result = evaluateRoutePolicy(base, 'qBittorrent', policy)
    expect(result?.summary).toBe('INSUFFICIENT ROUTE EVIDENCE')
    expect(result?.result).toBe('unknown')
  })
  it('allows LAN and loopback exceptions with any route', () => {
    const jellyfin = MEDIA_BOX_ROUTE_POLICIES[2]
    expect(evaluateRoutePolicy({ ...base, remote: { address: '192.168.1.5', port: 8096 }, route: { interface: 'eth0', evidence: [] } }, 'jellyfin', jellyfin)?.summary).toBe('ROUTE POLICY SATISFIED')
    expect(evaluateRoutePolicy({ ...base, remote: { address: '127.0.0.1', port: 8096 }, route: { interface: 'lo', evidence: [] } }, 'jellyfin', jellyfin)).toBeNull()
  })
  it('supports Tailscale control expectations and multi-homed interfaces', () => {
    const tailscale = MEDIA_BOX_ROUTE_POLICIES[3]
    expect(evaluateRoutePolicy({ ...base, remote: { address: '100.64.0.1', port: 443 }, route: { interface: 'tailscale0', tunnelKind: 'tailscale', evidence: [] } }, 'tailscaled', tailscale)?.summary).toBe('ROUTE POLICY SATISFIED')
    expect(evaluateRoutePolicy({ ...base, route: { interface: 'eth1', tunnelKind: 'wireguard', evidence: ['second uplink'] } }, 'qBittorrent', policy)?.summary).toBe('ROUTE POLICY VIOLATION')
  })
  it('does not infer a requirement from a merely observed VPN', () => {
    const arbitrary: RoutePolicy = { id: 'none', applicationId: 'chromium', expectations: [] }
    expect(evaluateRoutePolicy({ ...base, route: { interface: 'wg0', tunnelKind: 'wireguard', evidence: [] } }, 'chromium', arbitrary)).toBeNull()
  })
})
