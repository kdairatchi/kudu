import { describe, expect, it, vi } from 'vitest'
import { GoriObservationIngestor } from './gori-observation-ingestor'
import { buildNetworkIntelligenceFromObservations } from './network-intelligence-pipeline'

const event = (id: number, micros: number) => JSON.stringify({ id, epoch: 'epoch', first_seen: micros, last_seen: micros, lifecycle: 'established', transport: 'tcp', family: 'ipv4', local_address: '192.0.2.2', local_port: 4000, remote_address: `198.51.100.${id}`, remote_port: 443, process_confidence: 'unknown', interface_kind: 'unknown', route: { kind: 'unknown', confidence: 'unknown', evidence: [] } })

describe('GoriObservationIngestor', () => {
  it('handles start, stop, restart and forwards normalized observations', () => {
    const onObservation = vi.fn(); const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0', onObservation })
    expect(ingestor.ingest(event(1, 2_000_000)).accepted).toBe(false)
    ingestor.start(); expect(ingestor.ingest(event(1, 2_000_000)).accepted).toBe(true); expect(onObservation).toHaveBeenCalledOnce()
    ingestor.stop(); expect(ingestor.ingest(event(2, 3_000_000)).error).toContain('stopped')
    ingestor.restart(); expect(ingestor.ingest(event(2, 3_000_000)).accepted).toBe(true)
  })

  it('feeds normalized Gori observations into the shared downstream pipeline', () => {
    const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0' }); ingestor.start()
    expect(ingestor.ingest(event(8, 2_000_000)).accepted).toBe(true)
    const records = buildNetworkIntelligenceFromObservations(ingestor.drain())
    expect(records).toHaveLength(1)
    expect(records[0].observation.producer.type).toBe('gori')
    expect(records[0].enrichment.securityReputation).toBe('unknown')
  })

  it('deduplicates replay, orders delayed events, and bounds queue', () => {
    const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0', maxQueue: 2 }); ingestor.start()
    expect(ingestor.ingest(event(1, 3_000_000)).accepted).toBe(true)
    expect(ingestor.ingest(event(1, 3_000_000)).duplicate).toBe(true)
    expect(ingestor.ingest(event(2, 2_000_000)).accepted).toBe(true)
    expect(ingestor.ingest(event(3, 4_000_000)).dropped).toBe(true)
    expect(ingestor.drain().map((item) => item.observationId)).toEqual(['gori:epoch:2', 'gori:epoch:1'])
  })

  it('rejects malformed, oversized and deeply nested messages without throwing', () => {
    const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0', maxMessageBytes: 4096 }); ingestor.start()
    expect(ingestor.ingest('{"id":').error).toContain('malformed')
    expect(ingestor.ingest('x'.repeat(5000)).dropped).toBe(true)
    let nested: unknown = {}; for (let i = 0; i < 40; i += 1) nested = { child: nested }
    expect(ingestor.ingest(JSON.stringify(nested)).dropped).toBe(true)
  })
})
