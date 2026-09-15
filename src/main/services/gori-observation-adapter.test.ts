import { describe, expect, it } from 'vitest'
import { adaptGoriObservation, adaptGoriObservations } from './gori-observation-adapter'

const fixture = { id: 42, epoch: 'epoch-1', first_seen: 1_735_689_600_000_000, last_seen: 1_735_689_601_000_000, lifecycle: 'established', transport: 'tcp', family: 'ipv4', local_address: '192.0.2.10', local_port: 40000, remote_address: '198.51.100.20', remote_port: 443, process_pid: 1234, process_uid: 1000, process_executable: '/usr/bin/player', process_command_name: 'player', cgroup_path: '/docker/abc', container_id: 'abc', process_confidence: 'descriptor', interface_name: 'wg0', interface_index: 7, interface_kind: 'wireguard', route: { interface: 'wg0', interface_index: 7, kind: 'wireguard', confidence: 'kernel', evidence: ['inet_diag'] }, backend: 'inet_diag', classification_kind: 'probable_quic', correlation_status: 'probable_proxy_bypass' }

describe('GoriObservationAdapter', () => {
  it('maps the real Gori wire shape while retaining only Bulwrk facts', () => {
    const result = adaptGoriObservation(fixture, 'device-1', '0.6.0')
    expect(result.error).toBeUndefined()
    expect(result.observation).toMatchObject({ observationId: 'gori:epoch-1:42', deviceId: 'device-1', transport: 'tcp', addressFamily: 'ipv4', local: fixture.local_address ? { address: '192.0.2.10', port: 40000 } : undefined, remote: { address: '198.51.100.20', port: 443 }, producer: { type: 'gori', version: '0.6.0', capabilities: ['inet_diag', 'socket-observation'] }, route: { interface: 'wg0', tunnelKind: 'wireguard', confidence: 0.95 } })
    expect(result.observation).toBeTruthy()
    expect(result.observation && 'classification' in result.observation).toBe(false)
  })

  it('rejects malformed producer data without throwing', () => {
    expect(adaptGoriObservation(null, 'device').observation).toBeNull()
    expect(adaptGoriObservation({ ...fixture, remote_address: null }, 'device').error).toContain('remote endpoint')
    expect(adaptGoriObservation({ ...fixture, transport: 'icmp' }, 'device').observation).toBeNull()
    expect(adaptGoriObservation({ ...fixture, local_port: 99999 }, 'device').observation).toBeNull()
  })

  it('keeps valid records when a batch contains bad records', () => {
    const result = adaptGoriObservations([fixture, { bad: true }], 'device', '0.6.1')
    expect(result.observations).toHaveLength(1)
    expect(result.observations[0].producer.version).toBe('0.6.1')
    expect(result.errors).toHaveLength(1)
  })

  it('does not silently trust an unsafe JSON integer producer id', () => {
    const result = adaptGoriObservation({ ...fixture, id: 6746426250428318564 }, 'device')
    expect(result.observation?.observationId).toContain('gori:epoch-1:192.0.2.10:40000:198.51.100.20:443:1735689600000000')
  })
})
