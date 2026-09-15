import { createConnection } from 'node:net'
import { readFileSync } from 'node:fs'

const socketPath = process.env.BULWRK_GORI_SOCKET || '/run/gori/observations.sock'
const fixturePath = process.argv[2] || 'spec/fixtures/network_observation.jsonl'
const payload = readFileSync(fixturePath, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => `${line}\n`).join('')

await new Promise((resolve, reject) => {
  const socket = createConnection(socketPath)
  socket.once('connect', () => { socket.end(payload); console.log(`Sent ${payload.split('\n').filter(Boolean).length} fixture observation(s) to ${socketPath}`) })
  socket.once('close', resolve)
  socket.once('error', reject)
})
