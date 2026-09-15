import { describe, expect, it } from 'vitest'
import { parseNetworkObservation, serializeNetworkObservation, type NetworkObservation } from './network-observation'

const base: NetworkObservation = { schemaVersion: 1, observationId: 'obs-1', deviceId: 'dev-1', timestamp: '2026-01-01T00:00:00Z', transport: 'tcp', addressFamily: 'ipv4', local: { address: '192.0.2.2', port: 40000 }, remote: { address: '198.51.100.4', port: 443 }, producer: { type: 'fixture', capabilities: ['socket'] } }

describe('network observation contract', () => {
  it.each([
    ['tcp', base],
    ['udp', { ...base, observationId: 'udp', transport: 'udp' }],
    ['ipv6', { ...base, observationId: 'v6', addressFamily: 'ipv6', local: { address: '2001:db8::2', port: 4 }, remote: { address: '2001:db8::4', port: 443 } }],
    ['unknown process', { ...base, observationId: 'unknown-process', process: { evidence: ['pid unavailable'] } }],
    ['wireguard', { ...base, observationId: 'wg', route: { interface: 'wg0', tunnelKind: 'wireguard', confidence: 1, evidence: ['kernel route'] } }],
    ['tailscale', { ...base, observationId: 'ts', route: { interface: 'tailscale0', tunnelKind: 'tailscale', evidence: ['route lookup'] } }],
    ['docker', { ...base, observationId: 'docker', process: { container: 'media-server', cgroup: '/docker/x', evidence: ['cgroup'] } }],
    ['quic', { ...base, observationId: 'quic', transport: 'udp', remote: { address: '198.51.100.4', port: 443 } }],
    ['bittorrent', { ...base, observationId: 'p2p', remote: { address: '198.51.100.4', port: 51413 } }],
    ['proxy bypass', { ...base, observationId: 'bypass', route: { interface: 'eth0', evidence: ['expected tunnel absent'] } }],
    ['loopback', { ...base, observationId: 'loop', remote: { address: '127.0.0.1', port: 8080 } }],
  ])('round trips %s', (_name, fixture) => {
    expect(parseNetworkObservation(JSON.parse(serializeNetworkObservation(fixture)))).toEqual(fixture)
  })

  it('rejects malformed events', () => {
    for (const value of [null, {}, { ...base, schemaVersion: 2 }, { ...base, transport: 'icmp' }, { ...base, remote: { address: 'x', port: 70000 } }, { ...base, producer: {} }]) expect(() => parseNetworkObservation(value)).toThrow()
  })

  it('accepts older payloads with omitted optional fields and ignores future fields', () => {
    const old = { ...base, firstSeen: undefined, futureField: 'ignored' }
    const parsed = parseNetworkObservation(old)
    expect(parsed.firstSeen).toBeUndefined()
    expect((parsed as Record<string, unknown>).futureField).toBeUndefined()
  })
})
