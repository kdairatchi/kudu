import { parseNetworkObservation, type NetworkObservation, type RouteObservation } from '../../shared/network-observation'
import { isIP } from 'node:net'

/** Minimal wire shape emitted by Gori's Network::Observation#to_json. */
export interface GoriObservationWire {
  id?: number | string | null; epoch: string; first_seen: number; last_seen: number; lifecycle: string
  transport: 'tcp' | 'udp'; family: 'ipv4' | 'ipv6'; local_address: string; local_port: number
  remote_address?: string | null; remote_port?: number | null; process_pid?: number | null; process_uid?: number | null
  process_executable?: string | null; process_command_name?: string | null; cgroup_path?: string | null; container_id?: string | null
  process_confidence?: string; interface_name?: string | null; interface_index?: number | null; interface_kind?: string
  route?: { interface?: string | null; interface_index?: number | null; kind?: string; confidence?: string; evidence?: string[] }
  backend?: string; privilege_level?: string; coverage?: string; producer_version?: string
}

export interface GoriAdapterResult { observation: NetworkObservation | null; error?: string }

const tunnelKinds: Record<string, RouteObservation['tunnelKind']> = { wireguard: 'wireguard', tailscale: 'tailscale', openvpn: 'openvpn', ipsec: 'ipsec', tun: 'other', other: 'other' }
const confidenceValues: Record<string, number> = { unknown: 0, low: 0.35, medium: 0.65, high: 0.9, kernel: 0.95, descriptor: 0.8, inferred: 0.45 }
const text = (v: unknown, max = 512): string | undefined => typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined
const integer = (v: unknown): number | undefined => typeof v === 'number' && Number.isInteger(v) ? v : undefined
const evidence = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 32) : []
const isoMicros = (v: unknown): string | undefined => typeof v === 'number' && Number.isFinite(v) && v >= 0 ? new Date(Math.floor(v / 1000)).toISOString() : undefined

/** Validate and normalize one Gori record. Never throws for producer data. */
export function adaptGoriObservation(input: unknown, deviceId: string, producerVersion = '0.6.0'): GoriAdapterResult {
  try {
    if (!input || typeof input !== 'object' || !deviceId) return { observation: null, error: 'invalid Gori observation or device id' }
    const g = input as Partial<GoriObservationWire>
    if (!text(g.epoch) || (g.transport !== 'tcp' && g.transport !== 'udp') || (g.family !== 'ipv4' && g.family !== 'ipv6') || !text(g.local_address) || integer(g.local_port) === undefined) return { observation: null, error: 'missing or invalid Gori socket facts' }
    if (!text(g.remote_address) || integer(g.remote_port) === undefined) return { observation: null, error: 'remote endpoint is required by Bulwrk observation contract' }
    if (isIP(g.local_address) !== (g.family === 'ipv4' ? 4 : 6) || isIP(g.remote_address) !== (g.family === 'ipv4' ? 4 : 6)) return { observation: null, error: 'address family does not match endpoint' }
    const process = (g.process_pid != null || g.process_uid != null || g.process_executable || g.process_command_name || g.cgroup_path || g.container_id || g.process_confidence)
      ? { pid: integer(g.process_pid), uid: integer(g.process_uid), executable: text(g.process_executable), processName: text(g.process_command_name), cgroup: text(g.cgroup_path), container: text(g.container_id), confidence: confidenceValues[g.process_confidence || 'unknown'], evidence: [] }
      : undefined
    const r = g.route
    const route = (g.interface_name || g.interface_index != null || r || g.interface_kind)
      ? { interface: text(g.interface_name) || text(r?.interface), interfaceIndex: integer(g.interface_index) ?? integer(r?.interface_index), tunnelKind: tunnelKinds[g.interface_kind || r?.kind || ''], confidence: confidenceValues[r?.confidence || 'unknown'], evidence: evidence(r?.evidence) }
      : undefined
    const timestamp = isoMicros(g.last_seen) || isoMicros(g.first_seen)
    if (!timestamp) return { observation: null, error: 'invalid Gori timestamps' }
    const producerId = typeof g.id === 'string' ? g.id : typeof g.id === 'number' && Number.isSafeInteger(g.id) ? String(g.id) : undefined
    const fallbackId = `${g.local_address}:${g.local_port}:${g.remote_address}:${g.remote_port}:${g.first_seen}`
    const raw = { schemaVersion: 1, observationId: `gori:${text(g.epoch)}:${producerId || fallbackId}`, deviceId, timestamp, firstSeen: isoMicros(g.first_seen), lastSeen: isoMicros(g.last_seen), transport: g.transport, addressFamily: g.family, local: { address: text(g.local_address), port: g.local_port }, remote: { address: text(g.remote_address), port: g.remote_port }, process, route, producer: { type: 'gori', version: text(producerVersion) || 'unknown', capabilities: [text(g.backend), 'socket-observation'].filter((x): x is string => !!x) } }
    return { observation: parseNetworkObservation(raw) }
  } catch (error) {
    return { observation: null, error: error instanceof Error ? error.message : 'invalid Gori observation' }
  }
}

export function adaptGoriObservations(inputs: unknown[], deviceId: string, producerVersion = '0.6.0'): { observations: NetworkObservation[]; errors: string[] } {
  const observations: NetworkObservation[] = []; const errors: string[] = []; const ids = new Set<string>()
  for (const input of inputs.slice(0, 5000)) { const result = adaptGoriObservation(input, deviceId, producerVersion); if (result.observation && !ids.has(result.observation.observationId)) { ids.add(result.observation.observationId); observations.push(result.observation) } else if (result.error) errors.push(result.error) }
  return { observations, errors }
}
