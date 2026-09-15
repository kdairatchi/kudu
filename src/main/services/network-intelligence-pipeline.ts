import { hostname } from 'node:os'
import { isIP } from 'node:net'
import type { ActiveConnection } from '../platform/types'
import type { ThreatIndicator } from '../../shared/network-guard'
import type { NetworkObservation } from '../../shared/network-observation'
import type { NetworkIntelligenceRecord } from '../../shared/network-intelligence'
import { adaptGoriObservation } from './gori-observation-adapter'
import { correlateNetworkContext } from './network-context-correlation'
import { DestinationEnrichmentService } from './destination-enrichment'
import { evaluateRoutePolicy, MEDIA_BOX_ROUTE_POLICIES, type RoutePolicyResult } from '../../shared/route-policy'

export function buildNetworkIntelligence(connections: ActiveConnection[], processNames: Map<number, string>, indicators: ThreatIndicator[] = [], deviceId = hostname(), now = Date.now()): NetworkIntelligenceRecord[] {
  const rawObservations: NetworkObservation[] = []
  for (const c of connections.slice(0, 500)) {
    const family = isIP(c.remoteAddress) === 6 ? 'ipv6' : 'ipv4'
    const raw = { epoch: 'desktop-live', first_seen: now * 1000, last_seen: now * 1000, lifecycle: 'observed', transport: 'tcp', family, local_address: family === 'ipv6' ? '::' : '0.0.0.0', local_port: c.localPort, remote_address: c.remoteAddress, remote_port: c.remotePort, process_pid: c.pid, process_command_name: c.pid == null ? undefined : processNames.get(c.pid), backend: 'bulwrk-platform' }
    const adapted = adaptGoriObservation(raw, deviceId, 'native')
    if (adapted.observation) rawObservations.push(adapted.observation)
  }
  return buildNetworkIntelligenceFromObservations(rawObservations, indicators, now)
}

/** Downstream pipeline for any producer, including Gori's adapter boundary. */
export function buildNetworkIntelligenceFromObservations(observations: NetworkObservation[], indicators: ThreatIndicator[] = [], now = Date.now()): NetworkIntelligenceRecord[] {
  const enrichment = new DestinationEnrichmentService(); const records: NetworkIntelligenceRecord[] = []
  for (const observation of observations.slice(0, 5000)) {
    const context = correlateNetworkContext(observation); const destination = enrichment.enrichLocal(observation, indicators, now)
    const routePolicy = MEDIA_BOX_ROUTE_POLICIES.find((p) => p.applicationId === context.application.id)
    records.push({ observation, application: context.application, enrichment: destination, policy: routePolicy ? evaluateRoutePolicy(observation, context.application.id, routePolicy) : null })
  }
  return records
}
