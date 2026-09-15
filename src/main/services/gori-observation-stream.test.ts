import { describe, expect, it } from 'vitest'
import { GoriObservationIngestor } from './gori-observation-ingestor'
import { consumeGoriObservationStream } from './gori-observation-stream'

const event = (id: number) => JSON.stringify({ id, epoch: 'stream', first_seen: 2_000_000, last_seen: 2_000_000, lifecycle: 'established', transport: 'udp', family: 'ipv4', local_address: '192.0.2.2', local_port: 4000, remote_address: `198.51.100.${id}`, remote_port: 443, process_confidence: 'unknown', interface_kind: 'unknown', route: { kind: 'unknown', confidence: 'unknown', evidence: [] } })

async function* chunks(values: Array<string | Uint8Array>) { for (const value of values) yield value }

describe('Gori observation stream boundary', () => {
  it('reassembles chunked newline-delimited messages and reports duplicates', async () => {
    const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0' })
    const result = await consumeGoriObservationStream(chunks([event(1).slice(0, 20), event(1).slice(20) + '\n' + event(1) + '\n']), ingestor)
    expect(result).toMatchObject({ accepted: 1, duplicates: 1, rejected: 0 }); expect(ingestor.isRunning()).toBe(false)
  })

  it('continues after malformed lines and records source errors without throwing', async () => {
    const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0' })
    const source = (async function* () { yield '{bad}\n' + event(2) + '\n'; throw new Error('producer closed') })()
    const result = await consumeGoriObservationStream(source, ingestor)
    expect(result).toMatchObject({ accepted: 1, rejected: 1, error: 'producer closed' }); expect(ingestor.isRunning()).toBe(false)
  })
})
