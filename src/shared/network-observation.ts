/** Versioned, producer-independent network facts. Payloads are never represented. */
export const NETWORK_OBSERVATION_SCHEMA_VERSION = 1 as const

export type Transport = 'tcp' | 'udp'
export type AddressFamily = 'ipv4' | 'ipv6'

export interface NetworkEndpoint {
  address: string
  port: number
}

export interface ProcessAttribution {
  pid?: number
  uid?: number
  executable?: string
  processName?: string
  cgroup?: string
  container?: string
  confidence?: number
  evidence: string[]
}

export interface RouteObservation {
  interface?: string
  interfaceIndex?: number
  tunnelKind?: 'wireguard' | 'tailscale' | 'openvpn' | 'ipsec' | 'other'
  confidence?: number
  evidence: string[]
}

export interface ObservationProducer {
  type: string
  version?: string
  capabilities?: string[]
}

/** Facts observed by a producer. Unknown values stay absent. */
export interface NetworkObservation {
  schemaVersion: typeof NETWORK_OBSERVATION_SCHEMA_VERSION
  observationId: string
  deviceId: string
  timestamp: string
  firstSeen?: string
  lastSeen?: string
  transport: Transport
  addressFamily: AddressFamily
  local: NetworkEndpoint
  remote: NetworkEndpoint
  process?: ProcessAttribution
  route?: RouteObservation
  producer: ObservationProducer
}

export interface NetworkEnrichment {
  observationId: string
  classification?: { value: string; confidence: number; evidence: string[] }
  proxy?: { state: 'none' | 'detected' | 'bypass' | 'unknown'; relatedFlowId?: string; confidence?: number; evidence: string[] }
  destination?: { value: string; kind: 'domain' | 'ip' | 'lan' | 'loopback' | 'vpn' | 'cdn' | 'unknown'; confidence: number; evidence: string[] }
}

export interface NetworkPolicyEvaluation {
  observationId: string
  policyId: string
  expectation: { routeInterface?: string; tunnelKind?: RouteObservation['tunnelKind']; required: boolean }
  result: 'satisfied' | 'violated' | 'unknown'
  evidence: string[]
}

export interface NetworkFinding {
  findingId: string
  observationId?: string
  kind: string
  level: 'low' | 'medium' | 'high' | 'critical'
  confidence: number
  evidence: string[]
  explanation: string
}

function isObject(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v) }
function optionalString(v: unknown): string | undefined { return typeof v === 'string' && v.length > 0 ? v : undefined }
function confidence(v: unknown): number | undefined { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : undefined }

export function parseNetworkObservation(input: unknown): NetworkObservation {
  if (!isObject(input)) throw new Error('network observation must be an object')
  if (input.schemaVersion !== NETWORK_OBSERVATION_SCHEMA_VERSION) throw new Error('unsupported network observation schema version')
  const requiredString = (key: string): string => {
    const value = optionalString(input[key]); if (!value) throw new Error(`network observation ${key} is required`); return value
  }
  const endpoint = (key: string): NetworkEndpoint => {
    const raw = input[key]
    if (!isObject(raw) || typeof raw.address !== 'string' || !raw.address || typeof raw.port !== 'number' || !Number.isInteger(raw.port) || raw.port < 0 || raw.port > 65535) throw new Error(`invalid ${key} endpoint`)
    return { address: raw.address, port: raw.port }
  }
  if (input.transport !== 'tcp' && input.transport !== 'udp') throw new Error('invalid transport')
  if (input.addressFamily !== 'ipv4' && input.addressFamily !== 'ipv6') throw new Error('invalid address family')
  const parseEvidence = (raw: unknown): string[] => Array.isArray(raw) && raw.every((x) => typeof x === 'string') ? raw.slice(0, 32) : []
  const parseProcess = (raw: unknown): ProcessAttribution | undefined => {
    if (!isObject(raw)) return undefined
    return { pid: typeof raw.pid === 'number' && Number.isInteger(raw.pid) ? raw.pid : undefined, uid: typeof raw.uid === 'number' && Number.isInteger(raw.uid) ? raw.uid : undefined, executable: optionalString(raw.executable), processName: optionalString(raw.processName), cgroup: optionalString(raw.cgroup), container: optionalString(raw.container), confidence: confidence(raw.confidence), evidence: parseEvidence(raw.evidence) }
  }
  const parseRoute = (raw: unknown): RouteObservation | undefined => {
    if (!isObject(raw)) return undefined
    const tunnels = ['wireguard', 'tailscale', 'openvpn', 'ipsec', 'other'] as const
    return { interface: optionalString(raw.interface), interfaceIndex: typeof raw.interfaceIndex === 'number' && Number.isInteger(raw.interfaceIndex) ? raw.interfaceIndex : undefined, tunnelKind: tunnels.includes(raw.tunnelKind as never) ? raw.tunnelKind as RouteObservation['tunnelKind'] : undefined, confidence: confidence(raw.confidence), evidence: parseEvidence(raw.evidence) }
  }
  const producerRaw = input.producer
  if (!isObject(producerRaw) || !optionalString(producerRaw.type)) throw new Error('producer.type is required')
  return { schemaVersion: NETWORK_OBSERVATION_SCHEMA_VERSION, observationId: requiredString('observationId'), deviceId: requiredString('deviceId'), timestamp: requiredString('timestamp'), firstSeen: optionalString(input.firstSeen), lastSeen: optionalString(input.lastSeen), transport: input.transport, addressFamily: input.addressFamily, local: endpoint('local'), remote: endpoint('remote'), process: parseProcess(input.process), route: parseRoute(input.route), producer: { type: producerRaw.type, version: optionalString(producerRaw.version), capabilities: Array.isArray(producerRaw.capabilities) ? producerRaw.capabilities.filter((x): x is string => typeof x === 'string').slice(0, 64) : undefined } }
}

export function serializeNetworkObservation(observation: NetworkObservation): string {
  return JSON.stringify(parseNetworkObservation(observation))
}
