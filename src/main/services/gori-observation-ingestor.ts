import { adaptGoriObservation, type GoriAdapterResult } from './gori-observation-adapter'
import type { NetworkObservation } from '../../shared/network-observation'

export interface GoriIngestorOptions {
  deviceId: string
  producerVersion: string
  maxMessageBytes?: number
  maxQueue?: number
  onObservation?: (observation: NetworkObservation) => void
}

export interface GoriIngestResult extends GoriAdapterResult {
  accepted: boolean
  duplicate?: boolean
  dropped?: boolean
}

/**
 * Transport-neutral boundary for a Gori stream. A future socket/pipe reader can
 * feed complete serialized JSON messages here; it must not put transport logic
 * or producer lifecycle concerns into the Bulwrk domain model.
 */
export class GoriObservationIngestor {
  private running = false
  private readonly seen = new Set<string>()
  private readonly queue: NetworkObservation[] = []
  private readonly maxMessageBytes: number
  private readonly maxQueue: number

  constructor(private readonly options: GoriIngestorOptions) {
    this.maxMessageBytes = Math.max(4096, Math.min(options.maxMessageBytes ?? 256 * 1024, 2 * 1024 * 1024))
    this.maxQueue = Math.max(1, Math.min(options.maxQueue ?? 5000, 10000))
  }

  start(): void { this.running = true }
  stop(): void { this.running = false }
  restart(): void { this.stop(); this.start() }
  isRunning(): boolean { return this.running }
  queued(): number { return this.queue.length }

  ingest(serialized: string): GoriIngestResult {
    if (!this.running) return { accepted: false, observation: null, error: 'Gori observation producer is stopped' }
    if (typeof serialized !== 'string' || Buffer.byteLength(serialized, 'utf8') > this.maxMessageBytes) return { accepted: false, dropped: true, observation: null, error: 'Gori observation message exceeds size limit' }
    let decoded: unknown
    try { decoded = JSON.parse(serialized) } catch { return { accepted: false, observation: null, error: 'malformed Gori JSON' } }
    if (!safeShape(decoded)) return { accepted: false, dropped: true, observation: null, error: 'Gori observation JSON shape exceeds limits' }
    const adapted = adaptGoriObservation(decoded, this.options.deviceId, this.options.producerVersion)
    if (!adapted.observation) return { accepted: false, observation: null, error: adapted.error || 'invalid Gori observation' }
    const id = adapted.observation.observationId
    if (this.seen.has(id)) return { accepted: false, duplicate: true, observation: adapted.observation }
    this.seen.add(id)
    if (this.queue.length >= this.maxQueue) { this.seen.delete(id); return { accepted: false, dropped: true, observation: null, error: 'Gori observation queue is full' } }
    this.queue.push(adapted.observation)
    this.options.onObservation?.(adapted.observation)
    return { accepted: true, observation: adapted.observation }
  }

  drain(limit = this.maxQueue): NetworkObservation[] {
    const take = Math.max(0, Math.min(limit, this.queue.length))
    return this.queue.splice(0, take).sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
  }
}

function safeShape(value: unknown): boolean {
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }]
  let nodes = 0
  while (stack.length) {
    const current = stack.pop()!; nodes += 1
    if (nodes > 10000 || current.depth > 32) return false
    if (current.value && typeof current.value === 'object') {
      for (const child of Object.values(current.value as Record<string, unknown>)) stack.push({ value: child, depth: current.depth + 1 })
    }
  }
  return true
}
