import { GoriObservationIngestor } from './gori-observation-ingestor'
import { consumeGoriObservationStream, type GoriObservationStreamResult } from './gori-observation-stream'
import { createConnection, type Socket } from 'node:net'

export interface GoriObservationConnectorOptions {
  ingestor: GoriObservationIngestor
  connect: () => Promise<AsyncIterable<string | Uint8Array>>
  maxReconnects?: number
  retryDelayMs?: number
  onBatch?: (result: GoriObservationStreamResult) => void
}

/** Optional Unix-domain transport for deployments that expose Gori locally. */
export function connectGoriUnixSocket(socketPath: string): Promise<AsyncIterable<Uint8Array>> {
  if (typeof socketPath !== 'string' || socketPath.length === 0 || socketPath.length > 107 || socketPath.includes('\u0000')) return Promise.reject(new Error('invalid Gori socket path'))
  return new Promise((resolve, reject) => {
    const socket: Socket = createConnection(socketPath)
    const fail = (error: Error) => { socket.destroy(); reject(error) }
    socket.once('connect', () => resolve(socket))
    socket.once('error', fail)
  })
}

/** Lifecycle supervisor with an injected transport; never spawns or shells out. */
export class GoriObservationConnector {
  private stopped = true
  private runningTask: Promise<void> | null = null

  constructor(private readonly options: GoriObservationConnectorOptions) {}

  start(): Promise<void> {
    if (!this.stopped && this.runningTask) return this.runningTask
    this.stopped = false
    this.runningTask = this.run()
    return this.runningTask
  }

  stop(): void { this.stopped = true; this.options.ingestor.stop() }
  isRunning(): boolean { return !this.stopped }

  private async run(): Promise<void> {
    const maxReconnects = Math.max(0, Math.min(this.options.maxReconnects ?? 3, 10)); const delay = Math.max(0, Math.min(this.options.retryDelayMs ?? 100, 5000))
    let reconnects = 0
    while (!this.stopped) {
      try {
        const source = await this.options.connect()
        const result = await consumeGoriObservationStream(source, this.options.ingestor)
        this.options.onBatch?.(result)
        if (this.stopped || !result.error) break
      } catch (error) {
        this.options.onBatch?.({ accepted: 0, rejected: 0, duplicates: 0, dropped: 0, error: error instanceof Error ? error.message : 'Gori connection failed' })
      }
      if (this.stopped || reconnects >= maxReconnects) break
      reconnects += 1
      await new Promise((resolve) => setTimeout(resolve, delay * reconnects))
    }
    this.stopped = true
  }
}
