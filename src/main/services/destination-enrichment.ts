import { isIP } from 'node:net'
import type { NetworkObservation } from '../../shared/network-observation'
import type { ThreatIndicator } from '../../shared/network-guard'

export type SecurityReputation = 'known_malicious' | 'known_phishing' | 'known_malware_infrastructure' | 'known_trusted_vendor' | 'unknown'
export type ContentCategory = 'p2p_related' | 'software_repository' | 'vpn_infrastructure' | 'cdn' | 'private_address' | 'loopback' | 'unknown'
export interface DestinationEnrichment {
  destination: string
  securityReputation: SecurityReputation
  contentCategory: ContentCategory
  newlySeen: boolean
  source: string
  timestamp: string
  freshness: 'fresh' | 'stale'
  confidence: number
  evidence: string[]
}

export interface EnrichmentProvider { lookup(destination: string): Promise<Partial<DestinationEnrichment> | null> }

function privateAddress(address: string): ContentCategory {
  const ip = address.replace(/^\[|\]$/g, '')
  if (ip === '127.0.0.1' || ip === '::1') return 'loopback'
  if (isIP(ip) === 4 && (/^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip))) return 'private_address'
  if (isIP(ip) === 6 && (/^(fc|fd)/i.test(ip) || /^fe[89ab]/i.test(ip))) return 'private_address'
  return 'unknown'
}

function keyFor(observation: NetworkObservation): string { return observation.remote.address.toLowerCase() }

/** Local cache + bounded asynchronous enrichment queue. */
export class DestinationEnrichmentService {
  private cache = new Map<string, DestinationEnrichment>()
  private pending = new Set<string>()
  constructor(private readonly ttlMs = 24 * 60 * 60 * 1000, private readonly maxEntries = 5000, private readonly maxPending = 100) {}

  /** Hot path: cache/local facts only; never invokes a provider. */
  enrichLocal(observation: NetworkObservation, indicators: ThreatIndicator[] = [], now = Date.now()): DestinationEnrichment {
    const key = keyFor(observation); const cached = this.cache.get(key)
    if (cached) return { ...cached, freshness: now - Date.parse(cached.timestamp) <= this.ttlMs ? 'fresh' : 'stale', newlySeen: false }
    const local = privateAddress(observation.remote.address)
    const indicator = indicators.find((i) => i.value.toLowerCase() === key || (i.type === 'domain' && key.endsWith(`.${i.value.toLowerCase()}`)))
    let reputation: SecurityReputation = 'unknown'; const evidence: string[] = []; let confidence = 0
    if (indicator) {
      reputation = indicator.category === 'phishing' ? 'known_phishing' : indicator.category === 'malware_distribution' || indicator.category === 'c2' || indicator.category === 'botnet' ? 'known_malware_infrastructure' : 'known_malicious'
      confidence = indicator.confidence ?? 0.8; evidence.push(`local indicator category=${indicator.category}`, ...(indicator.source ? [`source=${indicator.source}`] : []))
    }
    const result: DestinationEnrichment = { destination: observation.remote.address, securityReputation: reputation, contentCategory: local, newlySeen: true, source: indicator?.source || (local === 'unknown' ? 'local-observation' : 'local-address'), timestamp: new Date(now).toISOString(), freshness: 'fresh', confidence, evidence }
    this.put(key, result); return result
  }

  /** Schedule one bounded provider lookup; caller controls when remote I/O occurs. */
  async enrichAsync(observation: NetworkObservation, provider: EnrichmentProvider, now = Date.now()): Promise<DestinationEnrichment> {
    const local = this.enrichLocal(observation, [], now); const key = keyFor(observation)
    if (this.pending.has(key)) return local
    if (this.pending.size >= this.maxPending) return local
    this.pending.add(key)
    try {
      const remote = await provider.lookup(observation.remote.address)
      if (remote) this.put(key, { ...local, ...remote, destination: observation.remote.address, timestamp: new Date(now).toISOString(), freshness: 'fresh', newlySeen: false, evidence: [...new Set([...local.evidence, ...(remote.evidence || [])])] })
      return this.cache.get(key) || local
    } catch { return local } finally { this.pending.delete(key) }
  }

  get(destination: string, now = Date.now()): DestinationEnrichment | null {
    const item = this.cache.get(destination.toLowerCase()); if (!item) return null
    return { ...item, freshness: now - Date.parse(item.timestamp) <= this.ttlMs ? 'fresh' : 'stale' }
  }

  private put(key: string, value: DestinationEnrichment): void {
    this.cache.set(key, value)
    if (this.cache.size > this.maxEntries) this.cache.delete(this.cache.keys().next().value as string)
  }
}

export function riskContextFromDestination(enrichment: DestinationEnrichment): { securityReputation: SecurityReputation; contentCategory: ContentCategory; confidence: number; evidence: string[] } {
  return { securityReputation: enrichment.securityReputation, contentCategory: enrichment.contentCategory, confidence: enrichment.confidence, evidence: enrichment.evidence }
}
