import { existsSync, statSync } from 'node:fs'
import { arch, platform } from 'node:process'

const socketPath = process.env.BULWRK_GORI_SOCKET || '/run/gori/observations.sock'
const checks = [
  { name: 'Linux platform', ok: platform === 'linux', detail: platform },
  { name: 'ARM64 architecture', ok: arch === 'arm64', detail: arch },
  { name: 'Gori socket exists', ok: existsSync(socketPath), detail: socketPath },
]
if (existsSync(socketPath)) {
  try { checks.push({ name: 'Gori socket is a socket', ok: statSync(socketPath).isSocket(), detail: socketPath }) } catch { checks.push({ name: 'Gori socket is a socket', ok: false, detail: 'unreadable' }) }
}
checks.push({ name: 'Gori version configured', ok: Boolean(process.env.BULWRK_GORI_VERSION), detail: process.env.BULWRK_GORI_VERSION || 'unset (Bulwrk defaults to 1.0.0)' })
for (const check of checks) console.log(`${check.ok ? 'PASS' : 'CHECK'} ${check.name}: ${check.detail}`)
process.exitCode = checks.some((check) => !check.ok && check.name !== 'Gori version configured') ? 1 : 0
