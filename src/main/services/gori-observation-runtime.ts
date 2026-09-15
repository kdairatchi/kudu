import { hostname } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'
import { GoriObservationIngestor } from './gori-observation-ingestor'
import { GoriObservationConnector, connectGoriUnixSocket } from './gori-observation-connector'
import type { NetworkObservation } from '../../shared/network-observation'
import { NetworkObservationStore } from './network-observation-store'

let connector: GoriObservationConnector | null = null
let ingestor: GoriObservationIngestor | null = null
let store: NetworkObservationStore | null = null

/** Starts only when an explicit local Gori socket is configured. */
export function startConfiguredGoriRuntime(): void {
  const socketPath = process.env.BULWRK_GORI_SOCKET
  if (!socketPath || connector) return
  store = new NetworkObservationStore(join(app.getPath('userData'), 'network-observations.json'))
  ingestor = new GoriObservationIngestor({ deviceId: hostname(), producerVersion: process.env.BULWRK_GORI_VERSION || '1.0.0', onObservation: (observation) => store?.append(observation) })
  connector = new GoriObservationConnector({ ingestor, connect: () => connectGoriUnixSocket(socketPath), maxReconnects: 10, retryDelayMs: 250 })
  void connector.start()
}

export function stopConfiguredGoriRuntime(): void { connector?.stop(); connector = null; ingestor = null; store = null }
export function drainConfiguredGoriObservations(limit = 500): NetworkObservation[] { return ingestor?.drain(limit) || [] }
export function goriRuntimeConfigured(): boolean { return connector !== null }
