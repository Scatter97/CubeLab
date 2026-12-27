import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildGoogleRedirectAuthUrl,
  clearAutoRedirectAttempted,
  consumeDriveRedirectCallback,
  createRedirectStateToken,
  DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY,
  DRIVE_REDIRECT_STATE_KEY,
  DRIVE_REDIRECT_TTL_MS,
  driveRedirectUri,
  hasAttemptedAutoRedirect,
  markAutoRedirectAttempted,
  parseDriveRedirectHash,
  savePendingDriveRedirect,
} from './driveRedirect'
import { DRIVE_BACKUP_SCOPE } from './driveTransport'

afterEach(() => {
  sessionStorage.clear()
})

describe('driveRedirect', () => {
  it('builds a canonical redirect URI and OAuth token URL', () => {
    expect(driveRedirectUri('https://cubelab-beryl.vercel.app')).toBe(
      'https://cubelab-beryl.vercel.app/',
    )
    const state = createRedirectStateToken()
    expect(state).toMatch(/^[0-9a-f]{48}$/)

    const renewUrl = new URL(
      buildGoogleRedirectAuthUrl({
        clientId: 'client-1',
        redirectUri: 'https://cubelab-beryl.vercel.app/',
        scope: DRIVE_BACKUP_SCOPE,
        state,
      }),
    )
    expect(renewUrl.origin + renewUrl.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    )
    expect(renewUrl.searchParams.get('response_type')).toBe('token')
    expect(renewUrl.searchParams.get('client_id')).toBe('client-1')
    expect(renewUrl.searchParams.get('redirect_uri')).toBe(
      'https://cubelab-beryl.vercel.app/',
    )
    expect(renewUrl.searchParams.get('scope')).toBe(DRIVE_BACKUP_SCOPE)
    expect(renewUrl.searchParams.get('include_granted_scopes')).toBe('true')
    expect(renewUrl.searchParams.get('state')).toBe(state)
    expect(renewUrl.searchParams.has('prompt')).toBe(false)

    const consentUrl = new URL(
      buildGoogleRedirectAuthUrl({
        clientId: 'client-1',
        redirectUri: 'https://cubelab-beryl.vercel.app/',
        scope: DRIVE_BACKUP_SCOPE,
        state,
        prompt: 'consent',
      }),
    )
    expect(consentUrl.searchParams.get('prompt')).toBe('consent')
  })

  it('ignores non-OAuth hashes without stripping them', () => {
    expect(parseDriveRedirectHash('')).toBeNull()
    expect(parseDriveRedirectHash('#timer-section')).toBeNull()
    const stripHash = vi.fn()
    expect(
      consumeDriveRedirectCallback({
        hash: '#timer-section',
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        stripHash,
      }),
    ).toBeNull()
    expect(stripHash).not.toHaveBeenCalled()
  })

  it('captures a valid token callback, strips the hash, and consumes single-use state', () => {
    const state = 'a'.repeat(48)
    savePendingDriveRedirect({
      state,
      clientId: 'client-1',
      accountId: 'perm-1',
      intent: 'renew',
      newConnection: false,
      createdAt: 1_000,
    })
    const stripHash = vi.fn()
    const result = consumeDriveRedirectCallback({
      hash: `#access_token=tok-123&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(DRIVE_BACKUP_SCOPE)}&state=${state}`,
      clientId: 'client-1',
      requiredScope: DRIVE_BACKUP_SCOPE,
      now: 5_000,
      stripHash,
    })
    expect(stripHash).toHaveBeenCalledOnce()
    expect(sessionStorage.getItem(DRIVE_REDIRECT_STATE_KEY)).toBeNull()
    expect(result).toEqual({
      kind: 'token',
      accessToken: 'tok-123',
      expiresIn: 3599,
      clientId: 'client-1',
      accountId: 'perm-1',
      intent: 'renew',
      newConnection: false,
    })
  })

  it('always strips the hash and discards unsolicited, mismatched, expired, or wrong-client callbacks', () => {
    const state = 'b'.repeat(48)
    const hash = `#access_token=secret&state=${state}`

    // No saved state
    const strip1 = vi.fn()
    expect(
      consumeDriveRedirectCallback({
        hash,
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        now: 5_000,
        stripHash: strip1,
      }),
    ).toBeNull()
    expect(strip1).toHaveBeenCalledOnce()

    // Mismatched state (CSRF)
    savePendingDriveRedirect({
      state: 'c'.repeat(48),
      clientId: 'client-1',
      accountId: null,
      intent: 'connect',
      newConnection: true,
      createdAt: 1_000,
    })
    const strip2 = vi.fn()
    expect(
      consumeDriveRedirectCallback({
        hash,
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        now: 5_000,
        stripHash: strip2,
      }),
    ).toBeNull()
    expect(strip2).toHaveBeenCalledOnce()
    expect(sessionStorage.getItem(DRIVE_REDIRECT_STATE_KEY)).toBeNull()

    // Expired state
    savePendingDriveRedirect({
      state,
      clientId: 'client-1',
      accountId: null,
      intent: 'connect',
      newConnection: true,
      createdAt: 1_000,
    })
    expect(
      consumeDriveRedirectCallback({
        hash,
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        now: 1_000 + DRIVE_REDIRECT_TTL_MS + 1,
        stripHash: vi.fn(),
      }),
    ).toBeNull()

    // Wrong client ID
    savePendingDriveRedirect({
      state,
      clientId: 'other-client',
      accountId: null,
      intent: 'connect',
      newConnection: true,
      createdAt: 1_000,
    })
    expect(
      consumeDriveRedirectCallback({
        hash,
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        now: 5_000,
        stripHash: vi.fn(),
      }),
    ).toBeNull()
  })

  it('rejects a callback whose granted scopes omit drive.appdata and surfaces OAuth errors', () => {
    const state = 'd'.repeat(48)
    savePendingDriveRedirect({
      state,
      clientId: 'client-1',
      accountId: null,
      intent: 'connect',
      newConnection: true,
      createdAt: 1_000,
    })
    expect(
      consumeDriveRedirectCallback({
        hash: `#access_token=tok&scope=openid%20email&state=${state}`,
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        now: 2_000,
        stripHash: vi.fn(),
      }),
    ).toEqual({
      kind: 'error',
      error: 'access_denied',
      clientId: 'client-1',
      accountId: null,
      intent: 'connect',
    })

    savePendingDriveRedirect({
      state,
      clientId: 'client-1',
      accountId: null,
      intent: 'renew',
      newConnection: false,
      createdAt: 1_000,
    })
    expect(
      consumeDriveRedirectCallback({
        hash: `#error=access_denied&error_description=User+cancelled&state=${state}`,
        clientId: 'client-1',
        requiredScope: DRIVE_BACKUP_SCOPE,
        now: 2_000,
        stripHash: vi.fn(),
      }),
    ).toEqual({
      kind: 'error',
      error: 'access_denied',
      errorDescription: 'User cancelled',
      clientId: 'client-1',
      accountId: null,
      intent: 'renew',
    })
  })

  it('tracks the tab-only auto-redirect attempt guard and fails closed when storage is unavailable', () => {
    expect(hasAttemptedAutoRedirect()).toBe(false)
    expect(markAutoRedirectAttempted()).toBe(true)
    expect(sessionStorage.getItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY)).toBe('1')
    expect(hasAttemptedAutoRedirect()).toBe(true)

    clearAutoRedirectAttempted()
    expect(sessionStorage.getItem(DRIVE_AUTO_REDIRECT_ATTEMPTED_KEY)).toBeNull()
    expect(hasAttemptedAutoRedirect()).toBe(false)

    expect(hasAttemptedAutoRedirect(null)).toBe(true)
    expect(markAutoRedirectAttempted(null)).toBe(false)

    const brokenStorage = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
      removeItem: () => { throw new Error('denied') },
    } as unknown as Storage
    expect(hasAttemptedAutoRedirect(brokenStorage)).toBe(true)
    expect(markAutoRedirectAttempted(brokenStorage)).toBe(false)
    expect(() => clearAutoRedirectAttempted(brokenStorage)).not.toThrow()
  })
})
