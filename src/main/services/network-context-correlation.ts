import type { NetworkObservation, RouteObservation } from '../../shared/network-observation'

export interface LocalApplicationDescriptor {
  id: string
  name: string
  type: 'media' | 'torrent' | 'browser' | 'vpn' | 'service' | 'unknown'
  executableNames?: string[]
  processNames?: string[]
  packageNames?: string[]
  containerLabels?: string[]
}

export interface ApplicationAttribution {
  id?: string
  name: string
  type: LocalApplicationDescriptor['type']
  confidence: number
  evidence: string[]
  conflicts: string[]
}

export interface NetworkContextCorrelation {
  observationId: string
  application: ApplicationAttribution
  route?: { interface?: string; tunnelKind?: RouteObservation['tunnelKind']; confidence: number; evidence: string[] }
}

export const BUILTIN_APPLICATIONS: LocalApplicationDescriptor[] = [
  { id: 'qBittorrent', name: 'qBittorrent', type: 'torrent', executableNames: ['qbittorrent'], containerLabels: ['qbittorrent'] },
  { id: 'radarr', name: 'Radarr', type: 'media', executableNames: ['radarr'], packageNames: ['com.radarr'], containerLabels: ['radarr'] },
  { id: 'sonarr', name: 'Sonarr', type: 'media', executableNames: ['sonarr'], packageNames: ['com.sonarr'], containerLabels: ['sonarr'] },
  { id: 'bazarr', name: 'Bazarr', type: 'media', executableNames: ['bazarr'], containerLabels: ['bazarr'] },
  { id: 'seerr', name: 'Seerr', type: 'media', executableNames: ['seerr'], containerLabels: ['seerr'] },
  { id: 'jellyfin', name: 'Jellyfin', type: 'media', executableNames: ['jellyfin'], packageNames: ['org.jellyfin.mobile'], containerLabels: ['jellyfin'] },
  { id: 'plex', name: 'Plex', type: 'media', executableNames: ['plex', 'plexmediaserver'], packageNames: ['com.plexapp.android'], containerLabels: ['plex'] },
  { id: 'kodi', name: 'Kodi', type: 'media', executableNames: ['kodi'], packageNames: ['org.xbmc.kodi'] },
  { id: 'chromium', name: 'Chromium', type: 'browser', executableNames: ['chromium', 'chromium-browser', 'chrome', 'google-chrome'], packageNames: ['com.android.chrome'] },
  { id: 'wireguard', name: 'WireGuard', type: 'vpn' },
  { id: 'tailscale', name: 'Tailscale', type: 'vpn' },
]

const norm = (s: string): string => s.trim().toLowerCase().replace(/\\/g, '/').split('/').pop()!.replace(/\.exe$/, '')
const matches = (value: string | undefined, candidates: string[] | undefined): boolean => !!value && !!candidates?.some((c) => norm(value) === norm(c) || value.toLowerCase() === c.toLowerCase())

export function correlateNetworkContext(observation: NetworkObservation, inventory: LocalApplicationDescriptor[] = []): NetworkContextCorrelation {
  const apps = [...BUILTIN_APPLICATIONS, ...inventory]
  const process = observation.process
  const candidates = apps.filter((app) => matches(process?.executable, app.executableNames) || matches(process?.processName, app.processNames || app.executableNames) || matches(process?.processName, app.packageNames) || matches(process?.container, app.containerLabels) || matches(process?.cgroup, app.containerLabels))
  const ids = [...new Set(candidates.map((c) => c.id))]
  const evidence: string[] = []
  if (process?.pid !== undefined && process.executable) evidence.push(`PID ${process.pid} -> executable ${process.executable}`)
  if (process?.executable && candidates.some((c) => matches(process.executable, c.executableNames))) evidence.push(`executable -> installed application`)
  if (process?.cgroup && process?.container) evidence.push(`cgroup ${process.cgroup} -> Docker container ${process.container}`)
  if (process?.container && candidates.some((c) => matches(process.container, c.containerLabels))) evidence.push(`container label -> application`)
  const conflicts = ids.length > 1 ? ids.map((id) => `conflicting candidate ${id}`) : []
  const application: ApplicationAttribution = conflicts.length > 0
    ? { name: 'unknown', type: 'unknown', confidence: 0.1, evidence: [...evidence, 'application evidence conflicts'], conflicts }
    : ids.length === 1
      ? { id: candidates[0].id, name: candidates[0].name, type: candidates[0].type, confidence: evidence.length > 1 ? 0.95 : 0.7, evidence, conflicts: [] }
      : { name: 'unknown', type: 'unknown', confidence: 0, evidence: process ? ['no matching local application evidence'] : ['process attribution unavailable'], conflicts: [] }
  const route = observation.route
  return { observationId: observation.observationId, application, route: route ? { interface: route.interface, tunnelKind: route.tunnelKind, confidence: route.confidence ?? 0, evidence: route.evidence } : undefined }
}
