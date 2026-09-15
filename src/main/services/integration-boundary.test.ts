import { describe, expect, it } from 'vitest'
import { adaptGoriObservation, adaptGoriObservations } from './gori-observation-adapter'
import { DestinationEnrichmentService } from './destination-enrichment'
import { correlateNetworkContext } from './network-context-correlation'
import { evaluateRoutePolicy, MEDIA_BOX_ROUTE_POLICIES } from '../../shared/route-policy'
import { parseNetworkObservation, serializeNetworkObservation } from '../../shared/network-observation'

// Captured from Gori::Network::Observation#to_json (Gori source), with no payload fields.
const goriTcp = JSON.parse('{"id":7,"epoch":"e","first_seen":1735689600000000,"last_seen":1735689600100000,"lifecycle":"established","transport":"tcp","family":"ipv4","local_address":"192.0.2.2","local_port":4000,"remote_address":"198.51.100.4","remote_port":443,"transport_state":null,"bytes_sent":null,"bytes_received":null,"inode":null,"process_pid":null,"process_uid":null,"process_executable":null,"process_command_name":null,"cgroup_path":null,"container_id":null,"process_confidence":"unknown","interface_name":null,"interface_index":null,"interface_kind":"unknown","route":{"interface":null,"interface_index":null,"kind":"unknown","confidence":"unknown","evidence":[]},"backend":"unknown","privilege_level":"unknown","coverage":"complete","classification_kind":null,"classification_confidence":"unknown","classification_evidence":[],"proxy_flow_id":null,"correlation_status":"unknown","correlation_evidence":[]}')

const raw = (overrides: Record<string, unknown> = {}) => ({ ...goriTcp, ...overrides, route: { ...goriTcp.route, ...(overrides.route as object || {}) } })

describe('Gori/Bulwrk integration boundary', () => {
  it('maps real serialized Gori output and preserves unknowns', () => {
    const result = adaptGoriObservation(goriTcp, 'device-1', '0.6.0')
    expect(result.observation).toMatchObject({ transport: 'tcp', addressFamily: 'ipv4', remote: { address: '198.51.100.4', port: 443 }, producer: { type: 'gori', version: '0.6.0' } })
    expect(result.observation?.process).toMatchObject({ confidence: 0, evidence: [] })
    expect(result.observation?.route).toMatchObject({ confidence: 0, evidence: [] })
  })

  it.each([
    ['udp', 'ipv4', '203.0.113.1', 51413], ['udp', 'ipv6', '2001:db8::1', 443],
  ])('accepts %s %s observations', (transport, family, remote, port) => {
    const result = adaptGoriObservation(raw({ transport, family, local_address: family === 'ipv6' ? '2001:db8::2' : '192.0.2.2', remote_address: remote, remote_port: port }), 'device')
    expect(result.error).toBeUndefined(); expect(result.observation?.transport).toBe(transport)
  })

  it('keeps classification and proxy correlation producer facts at the boundary', () => {
    const result = adaptGoriObservation(raw({ classification_kind: 'bittorrent_dht', correlation_status: 'probable_proxy_bypass' }), 'device')
    expect(result.observation).toBeTruthy()
    expect(result.observation && 'classification' in result.observation).toBe(false)
  })

  it('runs enrichment and explicit route policy for satisfied and violated routes', () => {
    const service = new DestinationEnrichmentService()
    const good = adaptGoriObservation(raw({ process_command_name: 'qbittorrent', process_pid: 9, interface_name: 'wg0', interface_kind: 'wireguard', route: { interface: 'wg0', kind: 'wireguard', confidence: 'kernel', evidence: ['kernel route'] } }), 'device').observation!
    const bad = adaptGoriObservation(raw({ process_command_name: 'qbittorrent', process_pid: 9, interface_name: 'eth0', interface_kind: 'physical', route: { interface: 'eth0', kind: 'unknown', confidence: 'kernel', evidence: ['kernel route'] } }), 'device').observation!
    const policy = MEDIA_BOX_ROUTE_POLICIES[0]
    expect(service.enrichLocal(good).securityReputation).toBe('unknown')
    expect(evaluateRoutePolicy(good, correlateNetworkContext(good).application.id, policy)?.summary).toBe('ROUTE POLICY SATISFIED')
    expect(evaluateRoutePolicy(bad, correlateNetworkContext(bad).application.id, policy)?.summary).toBe('ROUTE POLICY VIOLATION')
  })

  it('handles localhost, Docker, Tailscale and unknown process without unsafe inference', () => {
    const localhost = adaptGoriObservation(raw({ local_address: '127.0.0.1', remote_address: '127.0.0.1', remote_port: 8096 }), 'device').observation!
    const docker = adaptGoriObservation(raw({ process_command_name: 'jellyfin', container_id: 'jellyfin', cgroup_path: '/docker/jellyfin', local_address: '172.17.0.2' }), 'device').observation!
    const tailscale = adaptGoriObservation(raw({ interface_name: 'tailscale0', interface_kind: 'tailscale', route: { interface: 'tailscale0', kind: 'tailscale', confidence: 'kernel', evidence: ['route'] } }), 'device').observation!
    expect(new DestinationEnrichmentService().enrichLocal(localhost).contentCategory).toBe('loopback')
    expect(correlateNetworkContext(docker).application.id).toBe('jellyfin')
    expect(tailscale.route?.tunnelKind).toBe('tailscale')
    expect(correlateNetworkContext(localhost).application.name).toBe('unknown')
  })

  it('rejects unsupported/truncated input, deduplicates replay, caps bursts, and survives empty producer', () => {
    expect(() => parseNetworkObservation({ ...adaptGoriObservation(goriTcp, 'device').observation!, schemaVersion: 99 })).toThrow('unsupported')
    expect(adaptGoriObservation('{"id":', 'device').observation).toBeNull()
    const burst = adaptGoriObservations(Array.from({ length: 10000 }, () => goriTcp), 'device')
    expect(burst.observations).toHaveLength(1)
    expect(adaptGoriObservations([], 'device')).toEqual({ observations: [], errors: [] })
  })

  it('serializes metadata only and excludes content-like producer extras', () => {
    const observation = adaptGoriObservation(raw({ password: 'secret', cookie: 'secret', http_body: 'x', media_title: 'title', info_hash: 'hash' }), 'device').observation!
    const serialized = serializeNetworkObservation(observation)
    expect(serialized).not.toMatch(/password|cookie|http_body|media_title|info_hash|secret|title|hash/i)
  })
})
