import type { NetworkObservation } from './network-observation'

export type MediaBoxPreset = 'balanced' | 'family' | 'strict' | 'research'
export interface MediaBoxExpectations {
  preset: MediaBoxPreset
  exposeManagementInterfaces: boolean
  requireAuthenticatedHttpsRepositories: boolean
  showNewExternalDestinations: boolean
  showUnexpectedDnsPaths: boolean
  reviewSideloadedApps: boolean
  reviewPlainHttpRepositories: boolean
  reviewUnexpectedListeners: boolean
  requireVpnForConfiguredApps: boolean
  visibility: 'normal' | 'high' | 'maximum'
}

export const MEDIA_BOX_PRESETS: Record<MediaBoxPreset, MediaBoxExpectations> = {
  balanced: { preset: 'balanced', exposeManagementInterfaces: false, requireAuthenticatedHttpsRepositories: true, showNewExternalDestinations: true, showUnexpectedDnsPaths: true, reviewSideloadedApps: true, reviewPlainHttpRepositories: true, reviewUnexpectedListeners: true, requireVpnForConfiguredApps: true, visibility: 'normal' },
  family: { preset: 'family', exposeManagementInterfaces: false, requireAuthenticatedHttpsRepositories: true, showNewExternalDestinations: false, showUnexpectedDnsPaths: true, reviewSideloadedApps: true, reviewPlainHttpRepositories: true, reviewUnexpectedListeners: true, requireVpnForConfiguredApps: true, visibility: 'normal' },
  strict: { preset: 'strict', exposeManagementInterfaces: false, requireAuthenticatedHttpsRepositories: true, showNewExternalDestinations: true, showUnexpectedDnsPaths: true, reviewSideloadedApps: true, reviewPlainHttpRepositories: true, reviewUnexpectedListeners: true, requireVpnForConfiguredApps: true, visibility: 'high' },
  research: { preset: 'research', exposeManagementInterfaces: false, requireAuthenticatedHttpsRepositories: true, showNewExternalDestinations: true, showUnexpectedDnsPaths: true, reviewSideloadedApps: true, reviewPlainHttpRepositories: true, reviewUnexpectedListeners: true, requireVpnForConfiguredApps: true, visibility: 'maximum' },
}

export interface MediaBoxContext {
  observation?: NetworkObservation
  applicationId?: string
  externalExposure?: boolean
  managementInterface?: boolean
  newExternalDestination?: boolean
  unexpectedDnsPath?: boolean
  sideloadedApp?: boolean
  repositoryTransport?: 'http' | 'https'
  repositoryAuthenticated?: boolean
  unexpectedListener?: boolean
  vpnRequired?: boolean
  expectedInterface?: string
}

export interface MediaBoxFinding {
  id: string
  kind: string
  severity: 'info' | 'low' | 'medium' | 'high'
  whatHappened: string
  whyItMatters: string
  evidence: string[]
  confidence: number
  userAction: string
}

function finding(kind: string, severity: MediaBoxFinding['severity'], happened: string, matters: string, evidence: string[], confidence: number, action: string, observation?: NetworkObservation): MediaBoxFinding {
  return { id: `${kind}:${observation?.observationId || 'context'}`, kind, severity, whatHappened: happened, whyItMatters: matters, evidence, confidence, userAction: action }
}

/** Evaluate supplied facts against expectations. It never blocks or changes policy. */
export function evaluateMediaBoxContext(ctx: MediaBoxContext, expectations: MediaBoxExpectations): MediaBoxFinding[] {
  const out: MediaBoxFinding[] = []; const o = ctx.observation
  if (ctx.managementInterface && ctx.externalExposure && !expectations.exposeManagementInterfaces) out.push(finding('management_exposed', 'high', 'A management interface is reachable from an external network.', 'Management surfaces can expose administration or control functions.', ['management interface fact', 'external exposure fact'], 0.95, 'Restrict the interface to LAN or VPN access and review its authentication.', o))
  if (ctx.repositoryTransport === 'http' && expectations.reviewPlainHttpRepositories) out.push(finding('plain_http_repository', 'medium', 'Software repository traffic used plain HTTP.', 'Repository responses can be modified in transit.', ['repository transport=http'], 0.9, 'Use an authenticated HTTPS repository or verify packages independently.', o))
  if (ctx.repositoryTransport === 'https' && ctx.repositoryAuthenticated === false && expectations.requireAuthenticatedHttpsRepositories) out.push(finding('unauthenticated_repository', 'medium', 'An HTTPS repository was not reported as authenticated.', 'Encryption alone does not establish repository identity or package trust.', ['repository transport=https', 'authentication fact=false'], 0.75, 'Configure repository authentication and verify signing keys.', o))
  if (ctx.newExternalDestination && expectations.showNewExternalDestinations) out.push(finding('new_external_destination', 'info', 'A destination was observed for the first time.', 'New infrastructure can be legitimate, but visibility supports review of unexpected changes.', ['new destination fact', 'external exposure fact'], 0.8, 'Check the application, destination purpose, and whether the connection was expected.', o))
  if (ctx.unexpectedDnsPath && expectations.showUnexpectedDnsPaths) out.push(finding('unexpected_dns_path', 'low', 'DNS traffic used a path outside the configured expectation.', 'Unexpected DNS paths can bypass visibility or filtering controls.', ['unexpected DNS path fact'], 0.85, 'Review resolver and VPN settings for the affected device.', o))
  if (ctx.sideloadedApp && expectations.reviewSideloadedApps) out.push(finding('sideloaded_application', 'medium', 'An application was installed outside the expected package channel.', 'Provenance and update behavior are less clear for sideloaded software.', ['sideloaded installation fact'], 0.95, 'Confirm the source, signer, permissions, and update path before allowing it.', o))
  if (ctx.unexpectedListener && expectations.reviewUnexpectedListeners) out.push(finding('unexpected_listener', 'medium', 'A listening service was not in the expected service set.', 'Unneeded listeners increase reachable attack surface.', ['unexpected listener fact'], 0.8, 'Identify the service and restrict or disable it if it is not needed.', o))
  if (ctx.vpnRequired && expectations.requireVpnForConfiguredApps) {
    const iface = o?.route?.interface
    if (!iface || (ctx.expectedInterface && iface !== ctx.expectedInterface)) out.push(finding('vpn_route_unknown_or_mismatched', 'medium', 'A VPN-required application did not provide a matching route observation.', 'The configured tunnel expectation cannot be confirmed for this connection.', [iface ? `observed interface=${iface}` : 'route unavailable', ctx.expectedInterface ? `expected interface=${ctx.expectedInterface}` : 'no specific interface configured'], 0.7, 'Review the route evidence; do not assume the connection was blocked.', o))
  }
  return out
}
