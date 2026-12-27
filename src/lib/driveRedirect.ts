/**
 * Pure OAuth 2.0 full-page redirect helpers for browsers where popups fail
 * inside an installed PWA (Firefox for Android).
 *
 * Tokens stay in browser memory and tab-only sessionStorage. The hash fragment
 * returned by Google is stripped from the URL before any UI renders, and every
 * callback must match a single-use random `state` saved before navigation.
 */

export const DRIVE_REDIRECT_STATE_KEY = 'cubelab:drive-oauth-redirect:v1'
export const DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY = 'cubelab:drive-auto-redirect-attempted:v1'
export const DRIVE_REDIRECT_TTL_MS = 15 * 60 * 1000

export type DriveRedirectIntent =
  | 'connect'
  | 'connect-no-offer'
  | 'renew'
  | 'backup'

export interface PendingDriveRedirect {
  state: string
  clientId: string
  accountId: string | null
  intent: DriveRedirectIntent
  newConnection: boolean
  createdAt: number
}

export type CapturedDriveRedirect =
  | {
      kind: 'token'
      accessToken: string
      expiresIn: number | undefined
      clientId: string
      accountId: string | null
      intent: DriveRedirectIntent
      newConnection: boolean
    }
  | {
      kind: 'error'
      error: string
      errorDescription?: string
      clientId: string
      accountId: string | null
      intent: DriveRedirectIntent
    }

export interface ParsedDriveRedirectHash {
  state: string
  accessToken: string | null
  expiresIn: number | undefined
  scope: string | null
  error: string | null
  errorDescription: string | null
}

const VALID_INTENTS = new Set<DriveRedirectIntent>([
  'connect',
  'connect-no-offer',
  'renew',
  'backup',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function driveRedirectUri(origin: string): string {
  return new URL('/', origin).toString()
}

export function createRedirectStateToken(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function buildGoogleRedirectAuthUrl(params: {
  clientId: string
  redirectUri: string
  scope: string
  state: string
  prompt?: string
}): string {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('response_type', 'token')
  url.searchParams.set('scope', params.scope)
  url.searchParams.set('include_granted_scopes', 'true')
  url.searchParams.set('state', params.state)
  if (params.prompt) url.searchParams.set('prompt', params.prompt)
  return url.toString()
}

export function parseDriveRedirectHash(hash: string): ParsedDriveRedirectHash | null {
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash
  if (!trimmed) return null
  const params = new URLSearchParams(trimmed)
  const state = params.get('state')
  const accessToken = params.get('access_token')
  const error = params.get('error')
  if (!state || (!accessToken && !error)) return null
  const rawExpires = params.get('expires_in')
  const parsedExpires = rawExpires !== null && rawExpires.trim() !== '' ? Number(rawExpires) : NaN
  return {
    state,
    accessToken: accessToken || null,
    expiresIn: Number.isFinite(parsedExpires) && parsedExpires > 0 ? parsedExpires : undefined,
    scope: params.get('scope'),
    error: error || null,
    errorDescription: params.get('error_description'),
  }
}

export function scopeIncludes(returnedScope: string | null, requiredScope: string): boolean {
  if (returnedScope === null || returnedScope.trim().length === 0) return true
  return returnedScope.trim().split(/\s+/).includes(requiredScope)
}

function parsePendingRedirect(raw: string | null): PendingDriveRedirect | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value)) return null
    if (typeof value.state !== 'string' || value.state.length < 16) return null
    if (typeof value.clientId !== 'string' || value.clientId.length === 0) return null
    if (value.accountId !== null && typeof value.accountId !== 'string') return null
    if (typeof value.intent !== 'string' || !VALID_INTENTS.has(value.intent as DriveRedirectIntent)) {
      return null
    }
    if (typeof value.newConnection !== 'boolean') return null
    if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt)) return null
    return {
      state: value.state,
      clientId: value.clientId,
      accountId: value.accountId,
      intent: value.intent as DriveRedirectIntent,
      newConnection: value.newConnection,
      createdAt: value.createdAt,
    }
  } catch {
    return null
  }
}

function defaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null
  } catch {
    return null
  }
}

export function savePendingDriveRedirect(
  pending: PendingDriveRedirect,
  storage: Storage | null = defaultSessionStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(DRIVE_REDIRECT_STATE_KEY, JSON.stringify(pending))
    return true
  } catch {
    return false
  }
}

export function clearPendingDriveRedirect(
  storage: Storage | null = defaultSessionStorage(),
): void {
  if (!storage) return
  try {
    storage.removeItem(DRIVE_REDIRECT_STATE_KEY)
  } catch {
    // Unavailable storage.
  }
}

/**
 * Prevents automatic redirect sign-in from looping if the user presses Back,
 * cancels Google's screen, picks the wrong account, or sessionStorage is
 * unavailable. Fails closed (returns true) when storage cannot be read.
 */
export function hasAttemptedAutoRedirect(
  storage: Storage | null = defaultSessionStorage(),
): boolean {
  if (!storage) return true
  try {
    return storage.getItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY) === '1'
  } catch {
    return true
  }
}

export function markAutoRedirectAttempted(
  storage: Storage | null = defaultSessionStorage(),
): boolean {
  if (!storage) return false
  try {
    storage.setItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY, '1')
    return true
  } catch {
    return false
  }
}

export function clearAutoRedirectAttempted(
  storage: Storage | null = defaultSessionStorage(),
): void {
  if (!storage) return
  try {
    storage.removeItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY)
  } catch {
    // Unavailable storage.
  }
}

export function consumeDriveRedirectCallback(options: {
  hash: string
  clientId: string
  requiredScope: string
  now?: number
  storage?: Storage | null
  stripHash: () => void
}): CapturedDriveRedirect | null {
  const storage = options.storage !== undefined ? options.storage : defaultSessionStorage()
  const now = options.now ?? Date.now()
  const parsed = parseDriveRedirectHash(options.hash)
  if (!parsed) {
    // Expire abandoned redirect records so they do not linger across sessions.
    if (storage) {
      try {
        const pending = parsePendingRedirect(storage.getItem(DRIVE_REDIRECT_STATE_KEY))
        if (pending && (now < pending.createdAt || now - pending.createdAt > DRIVE_REDIRECT_TTL_MS)) {
          storage.removeItem(DRIVE_REDIRECT_STATE_KEY)
        }
      } catch {
        // Unavailable storage.
      }
    }
    return null
  }

  // Always strip the OAuth fragment immediately, even if validation fails.
  options.stripHash()

  let rawPending: string | null = null
  if (storage) {
    try {
      rawPending = storage.getItem(DRIVE_REDIRECT_STATE_KEY)
      storage.removeItem(DRIVE_REDIRECT_STATE_KEY)
    } catch {
      rawPending = null
    }
  }

  const pending = parsePendingRedirect(rawPending)
  if (!pending) return null
  if (pending.clientId !== options.clientId) return null
  if (pending.state !== parsed.state) return null
  if (now < pending.createdAt || now - pending.createdAt > DRIVE_REDIRECT_TTL_MS) return null

  if (parsed.error) {
    return {
      kind: 'error',
      error: parsed.error,
      ...(parsed.errorDescription ? { errorDescription: parsed.errorDescription } : {}),
      clientId: pending.clientId,
      accountId: pending.accountId,
      intent: pending.intent,
    }
  }

  if (!parsed.accessToken) return null
  if (!scopeIncludes(parsed.scope, options.requiredScope)) {
    return {
      kind: 'error',
      error: 'access_denied',
      clientId: pending.clientId,
      accountId: pending.accountId,
      intent: pending.intent,
    }
  }

  return {
    kind: 'token',
    accessToken: parsed.accessToken,
    expiresIn: parsed.expiresIn,
    clientId: pending.clientId,
    accountId: pending.accountId,
    intent: pending.intent,
    newConnection: pending.newConnection,
  }
}
