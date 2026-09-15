import type { NetworkObservation, NetworkFinding } from './network-observation'
import type { RoutePolicyResult } from './route-policy'

export interface NetworkIntelligenceRecord { observation: NetworkObservation; application: { id?: string; name: string; type: string; confidence: number; evidence: string[]; conflicts: string[] }; enrichment: { destination: string; securityReputation: string; contentCategory: string; newlySeen: boolean; source: string; timestamp: string; freshness: 'fresh' | 'stale'; confidence: number; evidence: string[] }; policy: RoutePolicyResult | null; findings?: NetworkFinding[] }
