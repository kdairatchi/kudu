import type { NetworkObservation } from '../../shared/network-observation'

export interface KodiInvocation { addonId: string; timestamp: string; processName?: string; uri?: string }
export interface KodiHttpFlow { destination: string; timestamp: string; processName?: string; pid?: number }
export interface KodiAddonMetadata { id: string; source?: string; version?: string; dependencies?: string[]; repositoryUrl?: string }
export interface KodiAttribution { addonId?: string; confidence: number; evidence: string[]; conflicts: string[] }

export interface KodiRepositoryAudit { url: string; transport: 'https' | 'http' | 'loopback_http' | 'unknown'; identity: 'known' | 'unknown'; addonSource: string; dependencyHealth: 'declared' | 'missing' | 'unknown'; versionProvenance: 'declared' | 'missing' | 'unknown'; review: boolean; evidence: string[] }

const kodiProcess = (name?: string): boolean => !!name && /(^|[/\\])kodi(?:\.bin|\.exe)?$/i.test(name)
const destination = (address: string): string => address.toLowerCase().replace(/^\[|\]$/g, '')
const withinMs = (a: string, b: string): number => Math.abs(Date.parse(a) - Date.parse(b))

/** Probabilistically correlate one socket observation with an invocation and optional Gori flow. */
export function correlateKodiAddon(observation: NetworkObservation, invocations: KodiInvocation[], flows: KodiHttpFlow[] = [], windowMs = 5000): KodiAttribution {
  const processName = observation.process?.processName || observation.process?.executable
  if (!kodiProcess(processName)) return { confidence: 0, evidence: ['observation is not attributed to a Kodi process'], conflicts: [] }
  const candidates = invocations.filter((i) => kodiProcess(i.processName || processName) && withinMs(observation.timestamp, i.timestamp) <= windowMs)
  const matches = candidates.filter((i) => {
    const flow = flows.find((f) => destination(f.destination) === destination(observation.remote.address) && withinMs(observation.timestamp, f.timestamp) <= windowMs)
    return !!flow
  })
  const ids = [...new Set(matches.map((m) => m.addonId))]
  if (ids.length > 1) return { confidence: 0.1, evidence: ['same Kodi process', 'invocation and destination evidence conflict'], conflicts: ids }
  if (ids.length === 0) return { confidence: 0, evidence: ['no matching Kodi invocation and destination evidence'], conflicts: [] }
  const addon = ids[0]; const invocation = matches.find((m) => m.addonId === addon)!; const flow = flows.find((f) => destination(f.destination) === destination(observation.remote.address) && withinMs(observation.timestamp, f.timestamp) <= windowMs)
  const evidence = ['same Kodi process', `invocation timestamp proximity=${withinMs(observation.timestamp, invocation.timestamp)}ms`, 'destination correlation']
  if (flow?.pid !== undefined && observation.process?.pid !== undefined && flow.pid === observation.process.pid) evidence.push('matching process PID in HTTP flow')
  const confidence = flow?.pid !== undefined && flow.pid === observation.process?.pid ? 0.94 : 0.82
  return { addonId: addon, confidence, evidence, conflicts: [] }
}

/** Audit addon repository metadata; no network request is made. */
export function auditKodiRepository(addon: KodiAddonMetadata): KodiRepositoryAudit | null {
  if (!addon.repositoryUrl) return null
  let parsed: URL
  try { parsed = new URL(addon.repositoryUrl) } catch { return { url: addon.repositoryUrl, transport: 'unknown', identity: 'unknown', addonSource: addon.source || 'unknown', dependencyHealth: addon.dependencies ? 'declared' : 'unknown', versionProvenance: addon.version ? 'declared' : 'missing', review: true, evidence: ['repository URL is malformed'] } }
  const loopback = parsed.hostname === '127.0.0.1' || parsed.hostname === '::1' || parsed.hostname === 'localhost'
  const transport = parsed.protocol === 'https:' ? 'https' : parsed.protocol === 'http:' && loopback ? 'loopback_http' : parsed.protocol === 'http:' ? 'http' : 'unknown'
  const evidence = [`repository transport=${transport}`]
  if (addon.source) evidence.push(`addon source=${addon.source}`)
  if (addon.version) evidence.push('version declared')
  return { url: addon.repositoryUrl, transport, identity: parsed.protocol === 'https:' ? 'known' : 'unknown', addonSource: addon.source || 'unknown', dependencyHealth: addon.dependencies ? 'declared' : 'unknown', versionProvenance: addon.version ? 'declared' : 'missing', review: transport === 'http' || transport === 'unknown' || !addon.version || !addon.dependencies, evidence }
}
