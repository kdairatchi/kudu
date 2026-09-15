import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseNetworkObservation, type NetworkObservation } from '../../shared/network-observation'

export class NetworkObservationStore {
  constructor(private readonly filePath: string, private readonly maxEntries = 5000) {}

  load(): NetworkObservation[] {
    if (!existsSync(this.filePath)) return []
    try {
      const raw: unknown = JSON.parse(readFileSync(this.filePath, 'utf8'))
      if (!Array.isArray(raw)) return []
      const seen = new Set<string>(); const result: NetworkObservation[] = []
      for (const item of raw) {
        try { const observation = parseNetworkObservation(item); if (!seen.has(observation.observationId)) { seen.add(observation.observationId); result.push(observation) } } catch { /* discard invalid persisted records */ }
      }
      return result.slice(-this.maxEntries)
    } catch { return [] }
  }

  append(observation: NetworkObservation): void {
    const records = this.load().filter((item) => item.observationId !== observation.observationId)
    records.push(observation)
    const bounded = records.slice(-this.maxEntries)
    mkdirSync(dirname(this.filePath), { recursive: true })
    const temporary = `${this.filePath}.tmp`
    writeFileSync(temporary, JSON.stringify(bounded), 'utf8')
    renameSync(temporary, this.filePath)
  }

  clear(): void { if (existsSync(this.filePath)) writeFileSync(this.filePath, '[]', 'utf8') }
}
