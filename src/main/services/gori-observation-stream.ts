import type { NetworkObservation } from '../../shared/network-observation'
import { GoriObservationIngestor } from './gori-observation-ingestor'

export interface GoriObservationStreamResult {
  accepted: number
  rejected: number
  duplicates: number
  dropped: number
  error?: string
}

/** Consume newline-delimited producer messages without owning the producer process. */
export async function consumeGoriObservationStream(
  source: AsyncIterable<string | Uint8Array>,
  ingestor: GoriObservationIngestor,
  onObservation?: (observation: NetworkObservation) => void,
): Promise<GoriObservationStreamResult> {
  const result: GoriObservationStreamResult = { accepted: 0, rejected: 0, duplicates: 0, dropped: 0 }
  let carry = ''
  try {
    ingestor.start()
    for await (const chunk of source) {
      carry += typeof chunk === 'string' ? chunk : new TextDecoder().decode(chunk)
      const lines = carry.split(/\r?\n/)
      carry = lines.pop() || ''
      for (const line of lines) {
        if (!line.trim()) continue
        const item = ingestor.ingest(line)
        if (item.accepted) { result.accepted += 1; if (item.observation) onObservation?.(item.observation) }
        else if (item.duplicate) result.duplicates += 1
        else { result.rejected += 1; if (item.dropped) result.dropped += 1 }
      }
    }
    if (carry.trim()) {
      const item = ingestor.ingest(carry)
      if (item.accepted) { result.accepted += 1; if (item.observation) onObservation?.(item.observation) }
      else if (item.duplicate) result.duplicates += 1
      else { result.rejected += 1; if (item.dropped) result.dropped += 1 }
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message : 'Gori observation stream failed'
  } finally {
    ingestor.stop()
  }
  return result
}
