import { describe, expect, it, vi } from 'vitest'
import { createServer, createConnection } from 'node:net'
import { GoriObservationConnector, connectGoriUnixSocket } from './gori-observation-connector'
import { GoriObservationIngestor } from './gori-observation-ingestor'

const event = JSON.stringify({ id: 1, epoch: 'connector', first_seen: 2_000_000, last_seen: 2_000_000, lifecycle: 'established', transport: 'tcp', family: 'ipv4', local_address: '192.0.2.2', local_port: 4000, remote_address: '198.51.100.1', remote_port: 443, process_confidence: 'unknown', interface_kind: 'unknown', route: { kind: 'unknown', confidence: 'unknown', evidence: [] } })

describe('Gori observation connector', () => {
  it('rejects unsafe Unix socket paths before opening a connection', async () => {
    await expect(connectGoriUnixSocket('')).rejects.toThrow('invalid')
    await expect(connectGoriUnixSocket('x'.repeat(108))).rejects.toThrow('invalid')
    await expect(connectGoriUnixSocket('bad\u0000path')).rejects.toThrow('invalid')
  })

  it('reconnects after a producer failure and stops cleanly', async () => {
    let attempts = 0; const batches: string[] = []; const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0' })
    const connector = new GoriObservationConnector({ ingestor, retryDelayMs: 0, maxReconnects: 2, connect: async () => {
      attempts += 1
      if (attempts === 1) return (async function* () { yield event + '\n'; throw new Error('restart') })()
      return (async function* () { yield event.replace('"id":1', '"id":2') + '\n' })()
    }, onBatch: (batch) => { if (batch.error) batches.push(batch.error) } })
    await connector.start()
    expect(attempts).toBe(2); expect(batches).toEqual(['restart']); expect(ingestor.queued()).toBe(2); expect(connector.isRunning()).toBe(false)
  })

  it('does not reconnect after an intentional stop', async () => {
    const connect = vi.fn(async () => (async function* () { yield* [] })()); const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0' })
    const connector = new GoriObservationConnector({ ingestor, connect, maxReconnects: 5, retryDelayMs: 0 }); connector.stop(); await connector.start(); connector.stop()
    expect(connect).toHaveBeenCalledTimes(1)
  })

  it('runs a real socket producer through the connector boundary', async () => {
    const server = createServer((socket) => { socket.write(event + '\n'); socket.end() })
    try {
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', () => resolve()) })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EPERM') return
      throw error
    }
    try {
      const ingestor = new GoriObservationIngestor({ deviceId: 'device', producerVersion: '0.6.0' })
      const port = (server.address() as { port: number }).port
      const connector = new GoriObservationConnector({ ingestor, maxReconnects: 0, connect: () => new Promise((resolve, reject) => { const socket = createConnection(port, '127.0.0.1'); socket.once('connect', () => resolve(socket)); socket.once('error', reject) }) })
      await connector.start()
      expect(ingestor.drain()).toHaveLength(1)
      expect(connector.isRunning()).toBe(false)
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
