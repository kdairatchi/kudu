import { isIP } from 'node:net'
import type { NetworkObservation, NetworkPolicyEvaluation } from './network-observation'

export type RouteScope = 'internet' | 'private_lan' | 'loopback' | 'docker_bridge' | 'tunnel_control'
export interface RouteExpectation { scope: RouteScope; interface?: string | 'any'; tunnelKind?: 'wireguard' | 'tailscale' | 'openvpn' | 'ipsec' | 'other' }
export interface RoutePolicy { id: string; applicationId: string; expectations: RouteExpectation[]; enabled?: boolean }
export interface RoutePolicyResult extends NetworkPolicyEvaluation { summary: 'ROUTE POLICY SATISFIED' | 'ROUTE POLICY VIOLATION' | 'INSUFFICIENT ROUTE EVIDENCE'; vpnLeakSummary?: 'VPN LEAK' }

export const MEDIA_BOX_ROUTE_POLICIES: RoutePolicy[] = [
  { id: 'qbittorrent-internet-wg0', applicationId: 'qBittorrent', expectations: [{ scope: 'internet', interface: 'wg0', tunnelKind: 'wireguard' }] },
  { id: 'elementum-internet-wg0', applicationId: 'elementum', expectations: [{ scope: 'internet', interface: 'wg0', tunnelKind: 'wireguard' }] },
  { id: 'jellyfin-lan-any', applicationId: 'jellyfin', expectations: [{ scope: 'private_lan', interface: 'any' }, { scope: 'internet', interface: 'any' }] },
  { id: 'tailscaled-control', applicationId: 'tailscaled', expectations: [{ scope: 'tunnel_control', interface: 'any', tunnelKind: 'tailscale' }] },
]

function ipv4In(ip: string, prefix: number, bits: number): boolean {
  const parts = ip.split('.').map(Number); if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return false
  const value = (((parts[0] << 24) >>> 0) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
  const network = prefix === 0 ? 0 : ((0xffffffff << (32 - prefix)) >>> 0)
  return ((value & network) >>> 0) === ((bits & network) >>> 0)
}

function addressScope(address: string): RouteScope {
  const clean = address.replace(/^\[|\]$/g, '').toLowerCase()
  if (isIP(clean) === 4) {
    if (ipv4In(clean, 8, 0x0a000000) || ipv4In(clean, 12, 0xac100000) || ipv4In(clean, 16, 0xc0a80000)) return 'private_lan'
    if (ipv4In(clean, 16, 0xac110000) || ipv4In(clean, 16, 0xc0a80000)) return 'private_lan'
    if (ipv4In(clean, 16, 0xc0a80000) || ipv4In(clean, 12, 0xac100000)) return 'private_lan'
    if (ipv4In(clean, 8, 0x7f000000) || ipv4In(clean, 16, 0xa9fe0000)) return clean.startsWith('127.') ? 'loopback' : 'private_lan'
    if (ipv4In(clean, 12, 0xac100000) || ipv4In(clean, 16, 0xc0a80000) || ipv4In(clean, 16, 0xa9fe0000) || ipv4In(clean, 16, 0xac100000)) return 'private_lan'
    return 'internet'
  }
  if (isIP(clean) === 6) {
    if (clean === '::1') return 'loopback'
    if (clean.startsWith('fc') || clean.startsWith('fd') || clean.startsWith('fe8') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) return 'private_lan'
    return 'internet'
  }
  return 'internet'
}

export function classifyRouteScope(address: string, route?: NetworkObservation['route']): RouteScope {
  if (route?.interface?.startsWith('docker')) return 'docker_bridge'
  return addressScope(address)
}

export function evaluateRoutePolicy(observation: NetworkObservation, applicationId: string | undefined, policy: RoutePolicy): RoutePolicyResult | null {
  if (!policy.enabled && policy.enabled !== undefined) return null
  if (!applicationId || applicationId !== policy.applicationId) return null
  const scope = applicationId === 'tailscaled' && observation.route?.tunnelKind === 'tailscale'
    ? 'tunnel_control'
    : classifyRouteScope(observation.remote.address, observation.route)
  const expected = policy.expectations.find((e) => e.scope === scope || (scope === 'docker_bridge' && e.scope === 'private_lan'))
  if (!expected) return null
  const route = observation.route
  const evidence = [`destination scope=${scope}`, `policy requires ${expected.interface || 'any'}${expected.tunnelKind ? ` (${expected.tunnelKind})` : ''}`]
  if (!route?.interface) return { observationId: observation.observationId, policyId: policy.id, expectation: { routeInterface: expected.interface === 'any' ? undefined : expected.interface, tunnelKind: expected.tunnelKind, required: true }, result: 'unknown', evidence: [...evidence, 'route interface unavailable'], summary: 'INSUFFICIENT ROUTE EVIDENCE' }
  evidence.push(`observed interface=${route.interface}`)
  if (expected.tunnelKind) evidence.push(`observed tunnel=${route.tunnelKind || 'unknown'}`)
  const interfaceOk = expected.interface === 'any' || route.interface === expected.interface
  const tunnelOk = !expected.tunnelKind || route.tunnelKind === expected.tunnelKind
  if (interfaceOk && tunnelOk) return { observationId: observation.observationId, policyId: policy.id, expectation: { routeInterface: expected.interface === 'any' ? undefined : expected.interface, tunnelKind: expected.tunnelKind, required: true }, result: 'satisfied', evidence, summary: 'ROUTE POLICY SATISFIED' }
  return { observationId: observation.observationId, policyId: policy.id, expectation: { routeInterface: expected.interface === 'any' ? undefined : expected.interface, tunnelKind: expected.tunnelKind, required: true }, result: 'violated', evidence, summary: 'ROUTE POLICY VIOLATION', vpnLeakSummary: expected.tunnelKind ? 'VPN LEAK' : undefined }
}
