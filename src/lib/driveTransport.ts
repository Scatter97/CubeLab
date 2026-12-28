import {
  buildGoogleRedirectAuthUrl,
  clearAutoRedirectAttempted,
  clearPendingDriveRedirect,
  consumeDriveRedirectCallback,
  createRedirectStateToken,
  driveRedirectUri,
  savePendingDriveRedirect,
  type CapturedDriveRedirect,
  type DriveRedirectIntent,
} from './driveRedirect'
import { prefersRedirectSignIn } from './driveSignIn'

export interface DriveFile {
  id: string
  name: string
  modifiedTime: string | null
  /**
   * Provider ETag for the file's metadata. Google Drive v3 no longer exposes
   * ETags, so the legacy mutable file's ETag is read through v2. Immutable
   * per-device snapshots do not need one.
   */
  etag?: string | null
  /** Provider-reported file size in bytes, when the listing exposes it. */
  size?: number | null
  /** SHA-256 of the stored bytes as computed by Google, in lowercase hex. */
  sha256Checksum?: string
  /** Provider creation time. Full-backup retention orders by this, not modifiedTime. */
  createdTime?: string | null
  /**
   * App-private metadata written with the snapshot. New writes record the
   * owning `deviceId` here so the management UI can show ownership without
   * downloading every file. Older snapshots fall back to their file name.
   */
  appProperties?: Record<string, string>
}

export interface DriveUploadOptions {
  /**
   * ETag observed before the merge. Google Drive v2 checks it server-side with
   * `If-Match`; a stale value is rejected with HTTP 412. When the provider does
   * not return an ETag the legacy update fails closed instead of overwriting a
   * concurrent write.
   */
  expectedEtag?: string | null
}

/**
 * A conditional write was refused because the mutable backup changed, or
 * because the provider could not supply an ETag to verify it. Callers must
 * re-read and merge instead of retrying the same content blindly.
 */
export class DrivePreconditionError extends Error {
  readonly code = 'drive-precondition-failed'

  constructor(
    message = 'The Google Drive backup changed before this write. CubeLab did not overwrite it.',
  ) {
    super(message)
    this.name = 'DrivePreconditionError'
  }
}

export function isDrivePreconditionError(
  value: unknown,
): value is DrivePreconditionError {
  return (
    value instanceof DrivePreconditionError ||
    (value instanceof Error &&
      (value as Error & { code?: unknown }).code ===
        'drive-precondition-failed')
  )
}

export type DriveSignInReason =
  /** The saved sign-in has run out or was refused. Google must be asked again. */
  | 'expired'
  /** Google could not be asked. A saved sign-in is kept for the next check. */
  | 'unreachable'
  | 'blocked'
  /** The person closed or declined Google's window. */
  | 'closed'
  | 'account'
  /** No longer wanted, for example after a disconnect or a change in another tab. */
  | 'skipped'

/** Callers branch on `reason`. The message is only for display. */
export class DriveSignInError extends Error {
  readonly reason: DriveSignInReason

  constructor(reason: DriveSignInReason, message: string) {
    super(message)
    this.name = 'DriveSignInError'
    this.reason = reason
  }
}

export function driveSignInReason(value: unknown): DriveSignInReason | null {
  return value instanceof DriveSignInError ? value.reason : null
}

/** An automatic request. It has no time limit, because no one may be waiting for it. */
export interface DriveConnectOptions {
  /** Asked immediately before Google's window opens. */
  mayOpen(): boolean
  /** The browser blocked the window. The request stays open: allowing pop-ups can still finish it. */
  onBlocked(): void
}

/** A request is given up only after this long with no data moving. */
export const DRIVE_STALL_MS = 30_000
/** Once the last byte is handed over, the connection may still be draining it. */
export const DRIVE_ANSWER_MS = 60_000

export interface DriveTransferOptions {
  signal?: AbortSignal
  onProgress?: (loaded: number, total: number) => void
}

/** The transfer ended without an answer from Google. The file may or may not be there. */
export class DriveTransferError extends Error {
  readonly reason: 'stalled' | 'cancelled'

  constructor(reason: 'stalled' | 'cancelled') {
    super(reason === 'stalled'
      ? 'Google Drive stopped responding. Check your connection, then retry.'
      : 'The transfer was cancelled.')
    this.name = 'DriveTransferError'
    this.reason = reason
  }
}

export interface DriveRedirectCompletion {
  intent: DriveRedirectIntent
  newConnection: boolean
}

export interface GoogleDriveTransportOptions {
  redirectSignIn?: () => boolean
  navigate?: (url: string) => void
}

export interface DriveTransport {
  configured: boolean
  accountLabel: string | null
  __corruptRemote?(): void
  /** Test-only inspection for the in-memory transport. */
  __peekRemote?(): Array<DriveFile & { content: string }>
  connect(automatic?: DriveConnectOptions): Promise<void>
  usesRedirectSignIn?(): boolean
  startRedirectConnect?(options: {
    intent: DriveRedirectIntent
    newConnection: boolean
    prompt?: string
  }): boolean
  hasPendingRedirectSignIn?(): boolean
  completeRedirectSignIn?(): Promise<DriveRedirectCompletion | null>
  hasRememberedConnection?(): boolean
  reconnect?(): Promise<void>
  disconnect(): void
  /**
   * Permanently blocks this transport for the current document after the user
   * resets local site data. In-flight requests are aborted, locally held
   * authorization is revoked/cleared, and reconnecting requires a reload.
   */
  blockForReset?(): void
  isConnected(): boolean
  findBackup(): Promise<DriveFile | null>
  uploadBackup(
    content: string,
    existingFileId?: string | null,
    options?: DriveUploadOptions,
  ): Promise<DriveFile>
  downloadBackup(fileId: string): Promise<string>
  deleteBackup(fileId: string): Promise<void>
  /**
   * Per-device synchronization snapshots. Legacy transports may omit these;
   * callers fall back to findBackup/uploadBackup.
   *
   * Each call creates a **new immutable snapshot** with a unique name. A
   * writer never overwrites an existing file, so two writers sharing a device
   * ID (for example a copied browser profile) cannot destroy each other's
   * unique solves; every snapshot stays discoverable and is merged by the next
   * synchronization run.
   */
  listBackups?(): Promise<DriveFile[]>
  uploadDeviceBackup?(content: string, deviceId: string): Promise<DriveFile>
  /**
   * Separate Training snapshot family. Legacy transports may omit these;
   * Training cloud features are then unavailable and callers must not fall
   * back to the solve backup methods.
   */
  listTrainingBackups?(): Promise<DriveFile[]>
  uploadTrainingBackup?(content: string, deviceId: string): Promise<DriveFile>
  /**
   * Immutable binary files in appDataFolder. Full backups use these and never
   * update an existing file's bytes. Legacy JSON snapshot methods stay separate.
   */
  listAppData?(): Promise<DriveFile[]>
  uploadImmutableFile?(request: {
    name: string
    bytes: Uint8Array
    mimeType: string
    appProperties: Record<string, string>
  }, options?: DriveTransferOptions): Promise<DriveFile>
  downloadFileBytes?(fileId: string, maxBytes: number, options?: DriveTransferOptions): Promise<Uint8Array>
  updateFileAppProperties?(
    fileId: string,
    appProperties: Record<string, string>,
  ): Promise<DriveFile>
  readFile?(fileId: string): Promise<DriveFile | null>
}

export const DRIVE_BACKUP_FILE_NAME = 'cubelab-backup.json'
export const DRIVE_BACKUP_FILE_PREFIX = 'cubelab-backup'
export const DRIVE_TRAINING_FILE_PREFIX = 'cubelab-training'
export const DRIVE_BACKUP_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const DRIVE_LIST_PAGE_SIZE = 1000

/** The subset of a Drive file-list HTTP response needed by pagination. */
export interface DrivePageResponse {
  ok: boolean
  status: number
  json(): Promise<unknown>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function drivePageError(status: number): Error {
  if (status === 401) {
    return new Error('Google authorization expired. Connect again and retry.')
  }
  if (status === 403) {
    return new Error('Google Drive permission denied while listing backups.')
  }
  if (status === 429) {
    return new Error(
      'Google Drive rate limit reached while listing backups. Try again later.',
    )
  }
  if (status >= 500) {
    return new Error(
      `Google Drive is temporarily unavailable while listing backups (status ${status}).`,
    )
  }
  return new Error(`Could not read Google Drive app data (status ${status}).`)
}

function parseDriveFileSize(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed >= 0) return parsed
  }
  return null
}

function parseDriveAppProperties(
  value: unknown,
): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

function parseDriveFile(value: unknown): DriveFile {
  if (!isRecord(value)) {
    throw new Error('Google Drive returned an invalid file entry.')
  }
  if (typeof value.id !== 'string' || value.id.length === 0) {
    throw new Error('Google Drive returned a file entry without an ID.')
  }
  if (typeof value.name !== 'string' || value.name.length === 0) {
    throw new Error('Google Drive returned a file entry without a name.')
  }
  if (
    value.modifiedTime !== undefined &&
    value.modifiedTime !== null &&
    typeof value.modifiedTime !== 'string'
  ) {
    throw new Error('Google Drive returned a file entry with an invalid date.')
  }
  if (
    value.createdTime !== undefined &&
    value.createdTime !== null &&
    typeof value.createdTime !== 'string'
  ) {
    throw new Error('Google Drive returned a file entry with an invalid creation date.')
  }
  if (
    value.etag !== undefined &&
    value.etag !== null &&
    typeof value.etag !== 'string'
  ) {
    throw new Error('Google Drive returned a file entry with an invalid ETag.')
  }
  const appProperties = parseDriveAppProperties(value.appProperties)
  return {
    id: value.id,
    name: value.name,
    modifiedTime: (value.modifiedTime as string | null | undefined) ?? null,
    etag: (value.etag as string | null | undefined) ?? null,
    size: parseDriveFileSize(value.size),
    createdTime: (value.createdTime as string | null | undefined) ?? null,
    // Only an accelerator for upload checks, so a strange value is just absent.
    ...(typeof value.sha256Checksum === 'string' && /^[0-9a-f]{64}$/i.test(value.sha256Checksum)
      ? { sha256Checksum: value.sha256Checksum.toLowerCase() } : {}),
    ...(appProperties ? { appProperties } : {}),
  }
}

/** Reads a response body and stops once `maxBytes` is exceeded. */
export async function readBoundedResponseBytes(
  response: Response,
  maxBytes: number,
  onReceived?: (loaded: number) => void,
): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(
      `That Google Drive backup is larger than CubeLab's ${maxBytes} byte download limit. Local data was not changed.`,
    )
  }
  if (!response.body) {
    const buffered = new Uint8Array(await response.arrayBuffer())
    if (buffered.byteLength > maxBytes) {
      throw new Error(
        `That Google Drive backup is larger than CubeLab's ${maxBytes} byte download limit. Local data was not changed.`,
      )
    }
    return buffered
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        throw new Error(
          `That Google Drive backup is larger than CubeLab's ${maxBytes} byte download limit. Local data was not changed.`,
        )
      }
      chunks.push(value)
      onReceived?.(total)
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('download limit')) throw error
    throw new Error('The Google Drive backup download was interrupted. Local data was not changed.')
  }
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

/**
 * Reads every page of the app-data file list before filtering. Returning a
 * partial list would let synchronization silently miss another device snapshot,
 * so any failed page, malformed token, or repeated token is an explicit error.
 */
async function fetchDriveFiles(
  requestPage: (pageToken?: string) => Promise<DrivePageResponse>,
  accept: (name: string) => boolean,
): Promise<DriveFile[]> {
  const files: DriveFile[] = []
  const seenIds = new Set<string>()
  const seenTokens = new Set<string>()
  let pageToken: string | undefined

  for (;;) {
    const response = await requestPage(pageToken)
    if (!response.ok) throw drivePageError(response.status)

    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new Error('Google Drive returned an invalid file list.')
    }
    if (!isRecord(data)) {
      throw new Error('Google Drive returned an invalid file list.')
    }
    if (data.incompleteSearch === true) {
      throw new Error(
        'Google Drive reported an incomplete file list. Synchronization stopped so no backup snapshot is missed.',
      )
    }
    const pageFiles = data.files ?? []
    if (!Array.isArray(pageFiles)) {
      throw new Error('Google Drive returned an invalid file list.')
    }
    for (const candidate of pageFiles) {
      const file = parseDriveFile(candidate)
      // A concurrent change can theoretically surface the same file on two
      // pages. Keep one identity so callers do not download or delete twice.
      if (seenIds.has(file.id)) continue
      seenIds.add(file.id)
      files.push(file)
    }

    const nextToken = data.nextPageToken
    if (nextToken === undefined || nextToken === null) break
    if (typeof nextToken !== 'string' || nextToken.length === 0) {
      throw new Error('Google Drive returned a malformed page token.')
    }
    if (seenTokens.has(nextToken)) {
      throw new Error(
        'Google Drive returned a repeated page token. Synchronization stopped to avoid an incomplete backup list.',
      )
    }
    seenTokens.add(nextToken)
    pageToken = nextToken
  }

  return files
    .filter((file) => accept(file.name))
    .sort(
      (left, right) =>
        (right.modifiedTime ?? '').localeCompare(left.modifiedTime ?? '') ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    )
}

export async function fetchDriveBackupFiles(
  requestPage: (pageToken?: string) => Promise<DrivePageResponse>,
): Promise<DriveFile[]> {
  return fetchDriveFiles(requestPage, isDriveBackupFileName)
}

export async function fetchDriveTrainingFiles(
  requestPage: (pageToken?: string) => Promise<DrivePageResponse>,
): Promise<DriveFile[]> {
  return fetchDriveFiles(requestPage, isDriveTrainingFileName)
}

/** Sanitizes a device ID for use in a Drive file name. */
export function sanitizeDeviceId(deviceId: string): string {
  return (
    deviceId
      .replace(/[^A-Za-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'unknown-device'
  )
}

/**
 * The legacy mutable per-device snapshot name. Readers still discover and
 * merge files with this name, but new writes go to uniquely named immutable
 * snapshots instead of replacing it.
 */
export function deviceBackupFileName(deviceId: string): string {
  return `${DRIVE_BACKUP_FILE_PREFIX}-${sanitizeDeviceId(deviceId)}.json`
}

function snapshotUniqueToken(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

/**
 * A unique, immutable snapshot name for one write from one device. Because the
 * name is never reused, two concurrent writers sharing a device ID both keep
 * their files. No conditional write is needed for an immutable create; the
 * legacy mutable fixed-name file is the only path that uses an ETag/If-Match
 * precondition.
 */
export function deviceSnapshotFileName(deviceId: string): string {
  return `${DRIVE_BACKUP_FILE_PREFIX}-${sanitizeDeviceId(deviceId)}-${snapshotUniqueToken()}.json`
}

/**
 * A Training snapshot uses its own immutable file family. The name never
 * overlaps the solve prefix, so older solve readers ignore it.
 */
export function trainingSnapshotFileName(deviceId: string): string {
  return `${DRIVE_TRAINING_FILE_PREFIX}-${sanitizeDeviceId(deviceId)}-${snapshotUniqueToken()}.json`
}

export function isDriveTrainingFileName(name: string): boolean {
  return new RegExp(
    `^${DRIVE_TRAINING_FILE_PREFIX}-[A-Za-z0-9_-]+-[A-Za-z0-9-]{8,}\\.json$`,
  ).test(name)
}

export function isDriveBackupFileName(name: string): boolean {
  if (name === DRIVE_BACKUP_FILE_NAME) return true
  return new RegExp(`^${DRIVE_BACKUP_FILE_PREFIX}-[A-Za-z0-9_-]+\\.json$`).test(name)
}

/**
 * Google Identity Services reports configuration failures as short error codes.
 * Turn the actionable ones into guidance that names the current origin, because
 * the most common failure is a JavaScript origin missing from the OAuth client.
 */
export function describeGoogleAuthError(
  raw: string,
  origin: string,
  redirectMode = false,
): string {
  const code = raw.toLowerCase()
  if (code.includes('origin_mismatch') || code.includes('origin mismatch')) {
    return `Google rejected this page's origin (${origin}). In the Google Cloud project that owns this OAuth client, add ${origin} to the web client's Authorized JavaScript origins, wait a few minutes, then reload CubeLab and connect again.`
  }
  if (code.includes('access_denied') || code.includes('access denied')) {
    return `Google blocked or declined this sign-in. If the OAuth app is still in Testing, add this Google account under Google Auth Platform → Audience → Test users, or publish the app. Otherwise choose Allow on the consent screen. (Google reported: ${raw})`
  }
  if (code.includes('popup_closed') || code.includes('popup closed')) {
    return 'The Google sign-in window was closed before access was granted. Choose Connect Google Drive and finish the consent screen.'
  }
  if (code.includes('popup_failed_to_open')) {
    return 'The browser blocked the Google sign-in window. Allow pop-ups for CubeLab, then choose Connect Google Drive again.'
  }
  if (code.includes('idpiframe_initialization_failed')) {
    return 'Google Identity Services could not start. Allow third-party cookies and scripts for accounts.google.com, then reload CubeLab and try again.'
  }
  if (
    code.includes('invalid_client') ||
    code.includes('deleted_client') ||
    code.includes('unauthorized_client')
  ) {
    return `This build's Google OAuth client is invalid, deleted, or not allowed for ${origin}. Check VITE_GOOGLE_CLIENT_ID and the OAuth client configuration. (Google reported: ${raw})`
  }
  if (code.includes('redirect_uri_mismatch')) {
    return redirectMode
      ? `Google rejected the redirect configuration for ${origin}. In the Google Cloud project that owns this OAuth client, add ${driveRedirectUri(origin)} to the web client's Authorized redirect URIs, wait a few minutes, then reload CubeLab and connect again.`
      : `Google rejected the redirect configuration for ${origin}. CubeLab uses the Google Identity Services token flow, so authorize the JavaScript origin rather than a redirect URI.`
  }
  if (code.includes('disallowed_useragent')) {
    return 'Google blocks sign-in from embedded browsers. Open CubeLab in a normal browser window and try again.'
  }
  return raw
}

function currentOrigin(): string {
  if (typeof window === 'undefined') return 'this origin'
  return window.location?.origin || 'this origin'
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string
            scope: string
            callback: (response: { access_token?: string; error?: string; expires_in?: number | string }) => void
            error_callback?: (error: { type: string; message?: string }) => void
          }) => { requestAccessToken: (options?: { prompt?: string }) => void }
          revoke: (token: string, callback?: () => void) => void
        }
      }
    }
  }
}

export const DRIVE_SESSION_TOKEN_KEY = "cubelab:drive-session-token:v1"
export const DRIVE_CONNECTION_KEY = "cubelab:drive-connection:v1"

const RESET_BLOCKED_MESSAGE =
  'Google Drive was disconnected for a local site reset. Reload CubeLab to reconnect.'

export function createGoogleDriveTransport(
  clientId: string | undefined,
  options: GoogleDriveTransportOptions = {},
): DriveTransport {
  let accessToken: string | null = null
  let tokenExpiresAt = 0
  let accountLabel: string | null = null
  let blockedForReset = false
  const inFlight = new Set<AbortController>()

  const configured = Boolean(clientId)
  const shouldUseRedirect = () =>
    options.redirectSignIn ? options.redirectSignIn() : prefersRedirectSignIn()
  const navigateToAuth = (url: string) => {
    if (options.navigate) options.navigate(url)
    else window.location.assign(url)
  }
  let pendingRedirect: CapturedDriveRedirect | null =
    clientId && typeof window !== 'undefined'
      ? consumeDriveRedirectCallback({
          hash: window.location.hash,
          clientId,
          requiredScope: DRIVE_BACKUP_SCOPE,
          stripHash: () => {
            try {
              window.history.replaceState(
                null,
                '',
                `${window.location.pathname}${window.location.search}`,
              )
            } catch {
              // History replacement unavailable in restricted environments.
            }
          },
        })
      : null
  // Persistent storage contains only the non-secret account binding.
  function rememberedAccount(): string | null {
    try {
      const raw = localStorage.getItem(DRIVE_CONNECTION_KEY)
      const value = raw ? JSON.parse(raw) : null
      return value?.clientId === clientId && typeof value?.accountId === 'string' && value.accountId.length > 0 ? value.accountId : null
    } catch { return null }
  }
  function forgetConnection() {
    try { localStorage.removeItem(DRIVE_CONNECTION_KEY) } catch { /* unavailable storage */ }
  }
  function rememberConnection(accountId: string) {
    try { localStorage.setItem(DRIVE_CONNECTION_KEY, JSON.stringify({ clientId, accountId })) } catch { /* this page can still connect */ }
  }
  function clearSessionToken() {
    try { sessionStorage.removeItem(DRIVE_SESSION_TOKEN_KEY) } catch { /* unavailable storage */ }
  }
  function saveSessionToken(accountId: string, token: string, expiresAt: number) {
    try {
      sessionStorage.setItem(DRIVE_SESSION_TOKEN_KEY, JSON.stringify({ clientId, accountId, accessToken: token, expiresAt }))
    } catch { /* memory-only fallback */ }
  }
  function readSessionToken() {
    try {
      const value = JSON.parse(sessionStorage.getItem(DRIVE_SESSION_TOKEN_KEY) || 'null')
      if (value?.clientId === clientId && value.accountId === rememberedAccount() &&
          typeof value.accountId === 'string' && typeof value.accessToken === 'string' && value.accessToken &&
          Number.isFinite(value.expiresAt) && Date.now() < value.expiresAt - 30000 &&
          value.expiresAt <= Date.now() + 24 * 60 * 60 * 1000) return value as { accountId: string; accessToken: string; expiresAt: number }
    } catch { /* unavailable or malformed storage */ }
    clearSessionToken()
    return null
  }
  let authorizationGeneration = 0
  let tokenRequest: {
    promise: Promise<string>
    account: string | null
    /** A click asks again and applies the normal time limit and errors. */
    click: () => void
    cancel: (error: Error) => void
  } | null = null

  function clearAuthorization(revoke: boolean) {
    authorizationGeneration += 1
    tokenRequest?.cancel(cancelledError())
    tokenRequest = null
    clearSessionToken()
    if (revoke && accessToken && window.google?.accounts?.oauth2) {
      try {
        window.google.accounts.oauth2.revoke(accessToken)
      } catch {
        // A provider-side revoke failure must not keep the local token.
      }
    }
    accessToken = null
    tokenExpiresAt = 0
    accountLabel = null
  }

  function cancelledError(): Error {
    return blockedForReset
      ? new Error(RESET_BLOCKED_MESSAGE)
      : new DriveSignInError('skipped', 'Google Drive connection was cancelled.')
  }

  function assertNotBlocked() {
    if (blockedForReset) throw new Error(RESET_BLOCKED_MESSAGE)
  }

  async function loadGoogleIdentityServices(): Promise<void> {
    if (window.google?.accounts?.oauth2) return
    await new Promise<void>((resolve, reject) => {
      let script: HTMLScriptElement | null = null
      const failed = () => {
        window.clearTimeout(timeout)
        script?.remove()
        reject(new DriveSignInError('unreachable', 'Could not load Google Identity Services.'))
      }
      const timeout = window.setTimeout(failed, 8000)
      const loaded = () => { window.clearTimeout(timeout); resolve() }
      const existing = document.querySelector<HTMLScriptElement>(
        'script[data-cubelab-gis="true"]',
      )
      if (existing) {
        script = existing
        existing.addEventListener('load', loaded, { once: true })
        existing.addEventListener('error', failed, {
          once: true,
        })
        return
      }
      script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
      script.dataset.cubelabGis = 'true'
      script.addEventListener('load', loaded, { once: true })
      script.addEventListener('error', failed, {
        once: true,
      })
      document.head.appendChild(script)
    })
  }

  function isTokenValid(): boolean {
    const valid = Boolean(accessToken && Date.now() < tokenExpiresAt - 30_000)
    if (accessToken && !valid) { accessToken = null; tokenExpiresAt = 0; accountLabel = null; clearSessionToken() }
    return valid
  }

  /**
   * The existing app-data scope permits about.get. Only permissionId is
   * requested, before any backup, list or cleanup call uses the token.
   */
  async function readAccountId(token: string, failure: string): Promise<string> {
    for (let attempt = 0; ; attempt += 1) {
      const controller = new AbortController()
      inFlight.add(controller)
      const timeout = window.setTimeout(() => controller.abort(), 10000)
      let retry: boolean
      try {
        const result = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(permissionId)', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        })
        if (result.status === 401) throw new DriveSignInError('expired', failure)
        if (result.ok) {
          const accountId = (await result.json())?.user?.permissionId
          if (typeof accountId === 'string' && accountId) return accountId
        }
        retry = result.status === 429 || result.status >= 500
      } catch (error) {
        if (error instanceof DriveSignInError) throw error
        retry = !controller.signal.aborted
      } finally {
        window.clearTimeout(timeout)
        inFlight.delete(controller)
      }
      assertNotBlocked()
      if (!retry || attempt > 0) throw new DriveSignInError('unreachable', failure)
      await new Promise(resolve => window.setTimeout(resolve, 1000))
      assertNotBlocked()
    }
  }

  function googleError(type: string | undefined, message: string | undefined): DriveSignInError {
    const raw = (type && type !== 'unknown' ? type : message || type) || 'Google sign-in failed.'
    return new DriveSignInError(
      type === 'popup_failed_to_open' ? 'blocked' : 'closed',
      describeGoogleAuthError(raw, currentOrigin()),
    )
  }

  async function ensureToken(prompt: string, automatic?: DriveConnectOptions): Promise<string> {
    assertNotBlocked()
    if (isTokenValid() && accessToken) return accessToken
    if (!clientId) throw new Error('Google Drive is not configured for this build.')
    if (tokenRequest && tokenRequest.account !== rememberedAccount()) tokenRequest.cancel(cancelledError())
    if (tokenRequest) {
      if (!automatic) tokenRequest.click()
      return tokenRequest.promise
    }
    const request = startTokenRequest(prompt, automatic)
    tokenRequest = request
    try { return await request.promise } finally { if (tokenRequest === request) tokenRequest = null }
  }

  type TokenResponse = { access_token: string; expires_in?: number | string }

  function startTokenRequest(prompt: string, automatic?: DriveConnectOptions) {
    const generation = authorizationGeneration
    const account = rememberedAccount()
    let finished = false
    let clicked = !automatic
    let timeout: number | undefined
    let open: (() => void) | null = null
    let newest = 0
    let resolve!: (value: TokenResponse) => void
    let reject!: (error: Error) => void
    const answer = new Promise<TokenResponse>((accept, refuse) => { resolve = accept; reject = refuse })
    // The request can be cancelled while Google's script is still loading.
    answer.catch(() => {})
    const finish = (result: Error | TokenResponse) => {
      if (finished) return
      finished = true
      window.clearTimeout(timeout)
      if (result instanceof Error) reject(result)
      else resolve(result)
    }

    const ask = async () => {
      await loadGoogleIdentityServices()
      assertNotBlocked()
      const gis = window.google?.accounts?.oauth2
      if (!gis) throw new Error('Google Identity Services is unavailable.')
      open = () => {
        // Each request needs its own client. Google's script discards an answer
        // when one client is asked again while its blocked window is reopened.
        const attempt = ++newest
        if (clicked) {
          window.clearTimeout(timeout)
          timeout = window.setTimeout(() => finish(new Error('Google authorization timed out. Connect again.')), 120000)
        }
        try {
          gis.initTokenClient({
            client_id: clientId!,
            scope: DRIVE_BACKUP_SCOPE,
            callback: (response) => {
              if (blockedForReset || generation !== authorizationGeneration) {
                if (response.access_token) { try { gis.revoke(response.access_token) } catch { /* ignored */ } }
                finish(cancelledError())
              } else if (!response.error && response.access_token) {
                finish({ access_token: response.access_token, expires_in: response.expires_in })
              } else if (attempt === newest) {
                finish(googleError(response.error || 'Google sign-in was cancelled.', undefined))
              }
            },
            error_callback: (error) => {
              if (attempt !== newest) return
              const failure = googleError(error.type, error.message)
              if (failure.reason === 'blocked' && !clicked) {
                if (!finished) automatic?.onBlocked()
              } else finish(failure)
            },
          }).requestAccessToken({ prompt })
        } catch (error) {
          finish(error instanceof Error ? error : new Error('Google authorization failed.'))
        }
      }
      if (finished) return
      if (!clicked && automatic && !automatic.mayOpen()) finish(cancelledError())
      else open()
    }
    void ask().catch((error: unknown) => finish(error instanceof Error ? error : new Error('Google authorization failed.')))

    return {
      account,
      promise: answer.then(response => acceptToken(response, generation, account)),
      click: () => {
        // A second click must not replace a window that is already open for the first.
        if (clicked || finished) return
        clicked = true
        open?.()
      },
      cancel: finish,
    }
  }

  async function acceptToken(response: TokenResponse, generation: number, account: string | null): Promise<string> {
    const seconds = Number(response.expires_in)
    const lifetime = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 55 * 60 * 1000
    const expiresAt = Date.now() + lifetime
    const assertWanted = () => {
      assertNotBlocked()
      if (generation !== authorizationGeneration) throw cancelledError()
      // Another tab may have disconnected or changed the account meanwhile.
      if (account && rememberedAccount() !== account) {
        throw new DriveSignInError('skipped', 'The Google Drive account was changed in another tab. Connect again.')
      }
    }
    assertWanted()
    let accountId: string
    try {
      accountId = await readAccountId(response.access_token, 'Google Drive account could not be verified. Connect again.')
    } catch (error) {
      assertWanted()
      // Keep it for reconnect(), which uses it only after the account matches.
      if (account && driveSignInReason(error) === 'unreachable') saveSessionToken(account, response.access_token, expiresAt)
      throw error
    }
    assertWanted()
    const expected = rememberedAccount()
    if (expected && accountId !== expected) {
      throw new DriveSignInError('account', 'A different Google Drive account was selected. Reconnect to the original account or disconnect first.')
    }
    accessToken = response.access_token
    tokenExpiresAt = expiresAt
    accountLabel = 'Google Drive connected'
    rememberConnection(accountId)
    saveSessionToken(accountId, accessToken, tokenExpiresAt)
    return accessToken
  }

  function authorizedToken(): string {
    assertNotBlocked()
    if (!isTokenValid() || !accessToken) throw new Error("Google authorization expired. Connect again and retry.")
    return accessToken
  }

  function rejectUnauthorized(status: number, token: string) {
    if (status !== 401) return
    // A late answer for an older token must not end a newer sign-in.
    if (accessToken === token) clearAuthorization(false)
    throw new Error('Google authorization expired. Connect again and retry.')
  }

  /**
   * Ends a request that has gone quiet, was cancelled, or is cut off by a site
   * reset. `moved` restarts the wait, so a slow transfer is never given up.
   */
  function watchRequest(cancel?: AbortSignal) {
    const controller = new AbortController()
    let timer: number | undefined
    let stalled = false
    const abort = () => controller.abort()
    inFlight.add(controller)
    cancel?.addEventListener('abort', abort)
    if (cancel?.aborted) abort()
    return {
      signal: controller.signal,
      moved(wait = DRIVE_STALL_MS) {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          stalled = true
          abort()
        }, wait)
      },
      failure(error: unknown): unknown {
        if (blockedForReset) return new Error(RESET_BLOCKED_MESSAGE)
        if (stalled) return new DriveTransferError('stalled')
        if (cancel?.aborted) return new DriveTransferError('cancelled')
        return error
      },
      end() {
        window.clearTimeout(timer)
        cancel?.removeEventListener('abort', abort)
        inFlight.delete(controller)
      },
    }
  }

  async function request<T>(
    url: string,
    init: RequestInit,
    read: (response: Response, moved: () => void) => Promise<T>,
    cancel?: AbortSignal,
  ): Promise<T> {
    const token = authorizedToken()
    const watch = watchRequest(cancel)
    try {
      // fetch cannot report upload progress, so a large body has no time limit.
      if (typeof init.body !== 'string' || init.body.length < 64 * 1024) watch.moved()
      const response = await fetch(url, {
        ...init,
        signal: watch.signal,
        headers: {
          ...(init.headers || {}),
          Authorization: `Bearer ${token}`,
        },
      })
      rejectUnauthorized(response.status, token)
      watch.moved()
      return await read(response, watch.moved)
    } catch (error) {
      throw watch.failure(error)
    } finally {
      watch.end()
    }
  }

  /** Reads the whole answer while the time limit still applies to it. */
  function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
    return request(url, init, async (response) => {
      if (!response.body) return response
      const { status, statusText, headers } = response
      const bytes = await response.arrayBuffer()
      // Google answers a deletion with 204. Chrome gives that answer a body,
      // but a Response with that status refuses even an empty one.
      return new Response(bytes.byteLength > 0 ? bytes : null, { status, statusText, headers })
    })
  }

  /** XMLHttpRequest, because fetch cannot report how much has been sent. */
  async function upload(
    url: string,
    contentType: string,
    body: Blob,
    { signal, onProgress }: DriveTransferOptions = {},
  ): Promise<{ status: number; text: string }> {
    const token = authorizedToken()
    const watch = watchRequest(signal)
    try {
      const answer = await new Promise<{ status: number; text: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest()
        const abort = () => {
          xhr.abort()
          reject(new Error('Google Drive upload failed.'))
        }
        if (watch.signal.aborted) return abort()
        watch.signal.addEventListener('abort', abort)
        xhr.upload.onprogress = (event) => {
          watch.moved(event.loaded >= body.size ? DRIVE_ANSWER_MS : DRIVE_STALL_MS)
          onProgress?.(Math.min(event.loaded, body.size), body.size)
        }
        xhr.upload.onload = () => { watch.moved(DRIVE_ANSWER_MS) }
        xhr.onload = () => { resolve({ status: xhr.status, text: xhr.responseText }) }
        xhr.onerror = () => { reject(new Error('Google Drive could not be reached.')) }
        xhr.open('POST', url)
        xhr.setRequestHeader('Authorization', `Bearer ${token}`)
        xhr.setRequestHeader('Content-Type', contentType)
        watch.moved()
        xhr.send(body)
      })
      rejectUnauthorized(answer.status, token)
      return answer
    } catch (error) {
      throw watch.failure(error)
    } finally {
      watch.end()
    }
  }

  async function listFiles(): Promise<DriveFile[]> {
    return fetchDriveFiles((pageToken) => {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        q: 'trashed=false',
        // `nextPageToken` and `incompleteSearch` are top-level response fields.
        // Omitting them from `fields` makes pagination silently impossible.
        fields:
          'nextPageToken,incompleteSearch,files(id,name,createdTime,modifiedTime,size,sha256Checksum,appProperties)',
        pageSize: String(DRIVE_LIST_PAGE_SIZE),
      })
      if (pageToken) params.set('pageToken', pageToken)
      return apiFetch(
        `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
      )
    }, () => true)
  }

  async function listBackupFiles(): Promise<DriveFile[]> {
    const files = (await listFiles()).filter((file) =>
      isDriveBackupFileName(file.name),
    )
    files.sort(
      (left, right) =>
        (right.modifiedTime ?? '').localeCompare(left.modifiedTime ?? '') ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    )

    // Drive v3 does not expose ETags. The legacy fixed-name file is the only
    // mutable file, so read its v2 ETag once per listing. A failure here must
    // not break reads; the conditional write path re-reads the ETag and fails
    // closed if it still cannot verify the precondition.
    const legacy = files.find((file) => file.name === DRIVE_BACKUP_FILE_NAME)
    if (!legacy) return files
    try {
      const metadata = await readV2FileMetadata(legacy.id)
      const etag =
        metadata && typeof metadata.etag === 'string' ? metadata.etag : null
      return files.map((file) =>
        file.id === legacy.id ? { ...file, etag } : file,
      )
    } catch {
      return files
    }
  }

  async function listTrainingFiles(): Promise<DriveFile[]> {
    // Training files are immutable and never need a solve ETag lookup.
    const files = (await listFiles()).filter((file) =>
      isDriveTrainingFileName(file.name),
    )
    return files.sort(
      (left, right) =>
        (right.modifiedTime ?? '').localeCompare(left.modifiedTime ?? '') ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    )
  }

  async function readV2FileMetadata(
    fileId: string,
  ): Promise<Record<string, unknown> | null> {
    const response = await apiFetch(
      `https://www.googleapis.com/drive/v2/files/${encodeURIComponent(
        fileId,
      )}?fields=etag,id,title,modifiedDate`,
    )
    if (response.status === 404) return null
    if (!response.ok) {
      throw new Error(
        `Could not read Google Drive file metadata (status ${response.status}).`,
      )
    }
    const data: unknown = await response.json()
    if (!isRecord(data)) {
      throw new Error('Google Drive returned invalid file metadata.')
    }
    return data
  }

  function v2DriveFile(
    data: Record<string, unknown>,
    fileId: string,
    fallbackName: string,
    fallbackEtag: string | null,
  ): DriveFile {
    return {
      id: typeof data.id === 'string' && data.id ? data.id : fileId,
      name:
        typeof data.title === 'string' && data.title
          ? data.title
          : typeof data.name === 'string' && data.name
            ? data.name
            : fallbackName,
      modifiedTime:
        typeof data.modifiedDate === 'string'
          ? data.modifiedDate
          : typeof data.modifiedTime === 'string'
            ? data.modifiedTime
            : null,
      etag:
        typeof data.etag === 'string' && data.etag
          ? data.etag
          : fallbackEtag,
    }
  }

  async function writeFile(
    content: string,
    name: string,
    existingFileId?: string | null,
    options: DriveUploadOptions = {},
    deviceId?: string,
    format: 'cubelab-backup' | 'cubelab-training-backup' = 'cubelab-backup',
  ): Promise<DriveFile> {
    if (existingFileId) {
      // Drive v3 dropped ETags; v2 still exposes one and honours If-Match on
      // the media update. Read the metadata ETag, verify the caller's expected
      // value, then send the same ETag so the provider rejects a write that
      // raced us (HTTP 412) instead of overwriting it.
      const metadata = await readV2FileMetadata(existingFileId)
      if (metadata) {
        const currentEtag =
          typeof metadata.etag === 'string' && metadata.etag.length > 0
            ? metadata.etag
            : null
        if (!currentEtag) {
          throw new DrivePreconditionError(
            'Google Drive did not provide an ETag for the mutable backup, so CubeLab refused to overwrite it. Try again later.',
          )
        }
        if (
          options.expectedEtag !== undefined &&
          options.expectedEtag !== null &&
          options.expectedEtag !== currentEtag
        ) {
          throw new DrivePreconditionError(
            'Another CubeLab writer changed the Google Drive backup before this upload. CubeLab did not overwrite it.',
          )
        }
        const response = await apiFetch(
          `https://www.googleapis.com/upload/drive/v2/files/${encodeURIComponent(
            existingFileId,
          )}?uploadType=media`,
          {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              'If-Match': currentEtag,
            },
            body: content,
          },
        )
        if (response.status === 412) {
          throw new DrivePreconditionError(
            'The Google Drive backup changed while CubeLab was uploading. CubeLab did not overwrite the newer version.',
          )
        }
        if (!response.ok) {
          const text = await response.text()
          throw new Error(text || 'Google Drive upload failed.')
        }
        const result: unknown = await response.json()
        if (!isRecord(result)) {
          throw new Error('Google Drive returned an invalid upload result.')
        }
        return v2DriveFile(result, existingFileId, name, currentEtag)
      }
      // A 404 means the mutable file was deleted. Creating a fresh file cannot
      // overwrite anything, so fall through to the normal create path.
    }

    const metadata = {
      name,
      parents: ['appDataFolder'],
      appProperties: {
        app: 'CubeLab',
        format,
        ...(format === 'cubelab-training-backup'
          ? { trainingVersion: '1' }
          : { backupVersion: '1' }),
        ...(deviceId ? { deviceId } : {}),
      },
    }
    const boundary = `cubelab-${crypto.randomUUID()}`
    const body =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      'Content-Type: application/json\r\n\r\n' +
      `${content}\r\n` +
      `--${boundary}--`
    const response = await apiFetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    )
    if (!response.ok) {
      const text = await response.text()
      throw new Error(text || 'Google Drive upload failed.')
    }
    const result = (await response.json()) as DriveFile
    const refreshed = (await listFiles()).find((file) => file.id === result.id)
    return (
      refreshed ?? {
        ...result,
        name: result.name || name,
        etag: null,
        appProperties: metadata.appProperties,
      }
    )
  }

  return {
    configured,
    get accountLabel() {
      return blockedForReset ? null : accountLabel
    },
    async connect(automatic) {
      assertNotBlocked()
      await ensureToken(rememberedAccount() ? '' : 'consent', automatic)
      assertNotBlocked()
      // The account binding uses only Drive permissionId, not email/profile scopes.
      accountLabel = 'Google Drive connected'
    },
    usesRedirectSignIn() {
      return configured && !blockedForReset && shouldUseRedirect()
    },
    startRedirectConnect(request) {
      assertNotBlocked()
      if (!clientId) throw new Error('Google Drive is not configured for this build.')
      const origin = typeof window !== 'undefined' ? window.location?.origin : ''
      if (!origin || origin === 'null') {
        throw new Error('Google sign-in requires a valid web origin.')
      }
      const accountId = rememberedAccount()
      const state = createRedirectStateToken()
      const saved = savePendingDriveRedirect({
        state,
        clientId,
        accountId,
        intent: request.intent,
        newConnection: request.newConnection,
        createdAt: Date.now(),
      })
      if (!saved) {
        throw new Error(
          'Browser session storage is unavailable, so Google sign-in could not start. Check your browser privacy settings and try again.',
        )
      }
      const prompt = request.prompt ?? (accountId ? '' : 'consent')
      navigateToAuth(
        buildGoogleRedirectAuthUrl({
          clientId,
          redirectUri: driveRedirectUri(origin),
          scope: DRIVE_BACKUP_SCOPE,
          state,
          ...(prompt ? { prompt } : {}),
        }),
      )
      return true
    },
    hasPendingRedirectSignIn() {
      return !blockedForReset && pendingRedirect !== null
    },
    async completeRedirectSignIn() {
      assertNotBlocked()
      const captured = pendingRedirect
      if (!captured) return null
      pendingRedirect = null
      if (captured.kind === 'error') {
        const raw =
          captured.error && captured.error !== 'unknown'
            ? captured.error
            : captured.errorDescription || captured.error || 'Google sign-in failed.'
        throw new DriveSignInError(
          'closed',
          describeGoogleAuthError(raw, currentOrigin(), true),
        )
      }
      const generation = authorizationGeneration
      await acceptToken(
        { access_token: captured.accessToken, expires_in: captured.expiresIn },
        generation,
        captured.accountId,
      )
      assertNotBlocked()
      accountLabel = 'Google Drive connected'
      return { intent: captured.intent, newConnection: captured.newConnection }
    },
    hasRememberedConnection() { return !blockedForReset && Boolean(rememberedAccount()) },
    async reconnect() {
      if (!rememberedAccount()) throw new Error("No remembered Google Drive connection.")
      assertNotBlocked()
      const cached = readSessionToken()
      if (!cached) throw new DriveSignInError('expired', 'Google authorization expired. Connect again.')
      const generation = authorizationGeneration
      const failure = 'Google Drive authorization could not be verified. Connect again.'
      let accountId: string
      try {
        accountId = await readAccountId(cached.accessToken, failure)
      } catch (error) {
        // Only Google's refusal ends the sign-in. A reload or a bad connection does not.
        if (generation === authorizationGeneration && driveSignInReason(error) === 'expired') clearSessionToken()
        throw error
      }
      assertNotBlocked()
      if (generation !== authorizationGeneration) throw cancelledError()
      if (accountId !== cached.accountId || rememberedAccount() !== cached.accountId || Date.now() >= cached.expiresAt - 30000) {
        clearSessionToken()
        throw new DriveSignInError('expired', failure)
      }
      accessToken = cached.accessToken
      tokenExpiresAt = cached.expiresAt
      accountLabel = 'Google Drive connected'
    },
    disconnect() {
      pendingRedirect = null
      clearPendingDriveRedirect()
      clearAutoRedirectAttempted()
      forgetConnection()
      clearAuthorization(true)
    },
    blockForReset() {
      if (blockedForReset) return
      blockedForReset = true
      pendingRedirect = null
      clearPendingDriveRedirect()
      clearAutoRedirectAttempted()
      forgetConnection()
      for (const controller of inFlight) controller.abort()
      inFlight.clear()
      clearAuthorization(true)
    },
    isConnected() {
      return !blockedForReset && isTokenValid()
    },
    async findBackup() {
      return (await listBackupFiles())[0] ?? null
    },
    listBackups: listBackupFiles,
    async uploadBackup(content, existingFileId, options) {
      // Manual/legacy callers keep the fixed compatibility name. Existing
      // files are replaced only through the v2 ETag/If-Match check.
      return writeFile(
        content,
        DRIVE_BACKUP_FILE_NAME,
        existingFileId,
        options,
      )
    },
    async uploadDeviceBackup(content, deviceId) {
      // Immutable snapshot: a fresh unique name per write. Never overwrite an
      // existing file, so a concurrent writer sharing this device ID cannot
      // lose its unique data to this upload. The owning device ID is recorded
      // in app-private metadata for the snapshot management UI.
      return writeFile(
        content,
        deviceSnapshotFileName(deviceId),
        null,
        {},
        deviceId,
      )
    },
    listTrainingBackups: listTrainingFiles,
    async uploadTrainingBackup(content, deviceId) {
      // Separate immutable Training family. This never touches solve files.
      return writeFile(
        content,
        trainingSnapshotFileName(deviceId),
        null,
        {},
        deviceId,
        'cubelab-training-backup',
      )
    },
    async downloadBackup(fileId) {
      const response = await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      )
      if (!response.ok) throw new Error('Could not download the Google Drive backup.')
      return response.text()
    },
    async deleteBackup(fileId) {
      const response = await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
        { method: 'DELETE' },
      )
      if (!response.ok && response.status !== 404) {
        throw new Error('Could not delete the Google Drive backup.')
      }
    },
    listAppData: listFiles,
    async uploadImmutableFile(request, options) {
      const metadata = {
        name: request.name,
        parents: ['appDataFolder'],
        appProperties: request.appProperties,
      }
      const boundary = `cubelab-${crypto.randomUUID()}`
      const encoder = new TextEncoder()
      const payload = new ArrayBuffer(request.bytes.byteLength)
      new Uint8Array(payload).set(request.bytes)
      const body = new Blob([
        encoder.encode(
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${request.mimeType}\r\n\r\n`,
        ),
        payload,
        encoder.encode(`\r\n--${boundary}--`),
      ])
      const answer = await upload(
        'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime,modifiedTime,size,sha256Checksum,appProperties',
        `multipart/related; boundary=${boundary}`,
        body,
        options,
      )
      if (answer.status < 200 || answer.status >= 300) {
        throw new Error(answer.text || 'Google Drive upload failed.')
      }
      const created = parseDriveFile(JSON.parse(answer.text))
      return {
        ...created,
        name: created.name || request.name,
        appProperties: created.appProperties ?? request.appProperties,
      }
    },
    downloadFileBytes(fileId, maxBytes, options) {
      return request(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        {},
        async (response, moved) => {
          if (response.status === 404) {
            throw new Error('That Google Drive backup is no longer available. Local data was not changed.')
          }
          if (!response.ok) {
            throw new Error('Could not download the Google Drive backup. Local data was not changed.')
          }
          const total = Number(response.headers.get('content-length')) || 0
          return readBoundedResponseBytes(response, maxBytes, (loaded) => {
            moved()
            options?.onProgress?.(loaded, total)
          })
        },
        options?.signal,
      )
    },
    async updateFileAppProperties(fileId, appProperties) {
      const response = await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,createdTime,modifiedTime,size,sha256Checksum,appProperties`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appProperties }),
        },
      )
      if (!response.ok) {
        const text = await response.text()
        throw new Error(text || 'Google Drive could not finish publishing the backup.')
      }
      const updated = parseDriveFile(await response.json())
      return { ...updated, appProperties: updated.appProperties ?? appProperties }
    },
    async readFile(fileId) {
      const response = await apiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,createdTime,modifiedTime,size,sha256Checksum,appProperties`,
      )
      if (response.status === 404) return null
      if (!response.ok) {
        throw new Error('Could not read the Google Drive backup metadata.')
      }
      return parseDriveFile(await response.json())
    },
  }
}

export function createMemoryDriveTransport(
  accountLabel = 'Google Drive (mock)',
): DriveTransport {
  let connected = false
  let blockedForReset = false
  const currentAccountLabel: string | null = accountLabel
  const assertActive = () => {
    if (blockedForReset) throw new Error(RESET_BLOCKED_MESSAGE)
    if (!connected) throw new Error('Connect Google Drive first.')
  }
  interface MemoryFile {
    id: string
    name: string
    createdTime: string
    modifiedTime: string
    content: string
    bytes?: Uint8Array
    etag: string
    size: number
    sha256Checksum?: string
    appProperties: Record<string, string>
  }
  const files = new Map<string, MemoryFile>()
  let nextFileNumber = 1
  let nextEtagNumber = 1
  let lastModifiedMs = 0

  const byteLength = (content: string): number => {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(content).length
    }
    return content.length
  }

  // Two rapid writes in the same millisecond must still look different to the
  // optimistic write check. Real Drive also advances the modification time.
  const nextModifiedTime = () => {
    lastModifiedMs = Math.max(Date.now(), lastModifiedMs + 1)
    return new Date(lastModifiedMs).toISOString()
  }
  const nextEtag = () => {
    const etag = `"cubelab-etag-${nextEtagNumber}"`
    nextEtagNumber += 1
    return etag
  }

  const publicFile = (file: MemoryFile): DriveFile => ({
    id: file.id,
    name: file.name,
    createdTime: file.createdTime,
    modifiedTime: file.modifiedTime,
    etag: file.etag,
    size: file.size,
    ...(file.sha256Checksum ? { sha256Checksum: file.sha256Checksum } : {}),
    appProperties: { ...file.appProperties },
  })

  const sortedFiles = () =>
    [...files.values()].sort(
      (left, right) =>
        right.modifiedTime.localeCompare(left.modifiedTime) ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id),
    )

  function writeFile(
    content: string,
    name: string,
    existingFileId?: string | null,
    options: DriveUploadOptions = {},
    deviceId?: string,
    format: 'cubelab-backup' | 'cubelab-training-backup' = 'cubelab-backup',
  ): DriveFile {
    const modifiedTime = nextModifiedTime()
    const appProperties = {
      app: 'CubeLab',
      format,
      ...(format === 'cubelab-training-backup'
        ? { trainingVersion: '1' }
        : { backupVersion: '1' }),
      ...(deviceId ? { deviceId } : {}),
    }
    if (existingFileId) {
      const existing = files.get(existingFileId)
      if (existing) {
        if (
          options.expectedEtag !== undefined &&
          options.expectedEtag !== null &&
          options.expectedEtag !== existing.etag
        ) {
          throw new DrivePreconditionError(
            'Another CubeLab writer changed the Google Drive backup before this upload. CubeLab did not overwrite it.',
          )
        }
        const next = {
          ...existing,
          name,
          modifiedTime,
          content,
          bytes: undefined,
          etag: nextEtag(),
          size: byteLength(content),
          appProperties: { ...existing.appProperties, ...appProperties },
        }
        files.set(existingFileId, next)
        return publicFile(next)
      }
    }
    const byName = [...files.values()].find((file) => file.name === name)
    if (byName) {
      const next = {
        ...byName,
        modifiedTime,
        content,
        bytes: undefined,
        etag: nextEtag(),
        size: byteLength(content),
        appProperties: { ...byName.appProperties, ...appProperties },
      }
      files.set(byName.id, next)
      return publicFile(next)
    }
    const id = `drive-file-${nextFileNumber}`
    nextFileNumber += 1
    const next: MemoryFile = {
      id,
      name,
      createdTime: modifiedTime,
      modifiedTime,
      content,
      etag: nextEtag(),
      size: byteLength(content),
      appProperties,
    }
    files.set(id, next)
    return publicFile(next)
  }

  return {
    configured: true,
    get accountLabel() {
      return connected && !blockedForReset ? currentAccountLabel : null
    },
    async connect() {
      if (blockedForReset) throw new Error(RESET_BLOCKED_MESSAGE)
      connected = true
    },
    disconnect() {
      connected = false
    },
    blockForReset() {
      blockedForReset = true
      connected = false
    },
    isConnected() {
      return connected && !blockedForReset
    },
    async findBackup() {
      assertActive()
      const newest = sortedFiles().find((file) =>
        isDriveBackupFileName(file.name),
      )
      return newest ? publicFile(newest) : null
    },
    async listBackups() {
      assertActive()
      return sortedFiles()
        .filter((file) => isDriveBackupFileName(file.name))
        .map(publicFile)
    },
    async uploadBackup(content, existingFileId, options) {
      assertActive()
      const existing = [...files.values()].find(
        (file) => file.name === DRIVE_BACKUP_FILE_NAME,
      )
      return writeFile(
        content,
        DRIVE_BACKUP_FILE_NAME,
        existingFileId ?? existing?.id,
        options,
      )
    },
    async uploadDeviceBackup(content, deviceId) {
      assertActive()
      // Immutable snapshot with a unique name: each upload adds a file instead
      // of replacing the device's previous snapshot, so a stale or concurrent
      // writer can never overwrite another writer's unique data.
      return writeFile(
        content,
        deviceSnapshotFileName(deviceId),
        null,
        {},
        deviceId,
      )
    },
    async listTrainingBackups() {
      assertActive()
      return sortedFiles()
        .filter((file) => isDriveTrainingFileName(file.name))
        .map(publicFile)
    },
    async uploadTrainingBackup(content, deviceId) {
      assertActive()
      return writeFile(
        content,
        trainingSnapshotFileName(deviceId),
        null,
        {},
        deviceId,
        'cubelab-training-backup',
      )
    },
    async downloadBackup(fileId) {
      assertActive()
      const file = files.get(fileId)
      if (!file) throw new Error('No Google Drive backup was found.')
      return file.content
    },
    async deleteBackup(fileId) {
      assertActive()
      files.delete(fileId)
    },
    async listAppData() {
      assertActive()
      return sortedFiles().map(publicFile)
    },
    async uploadImmutableFile(request, options) {
      assertActive()
      if (options?.signal?.aborted) throw new DriveTransferError('cancelled')
      if ([...files.values()].some((file) => file.name === request.name)) {
        throw new Error(
          'A Google Drive backup with that name already exists. CubeLab did not overwrite it.',
        )
      }
      const bytes = new Uint8Array(request.bytes)
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
      const modifiedTime = nextModifiedTime()
      const id = `drive-file-${nextFileNumber}`
      nextFileNumber += 1
      const next: MemoryFile = {
        id,
        name: request.name,
        createdTime: modifiedTime,
        modifiedTime,
        content: '',
        bytes,
        etag: nextEtag(),
        size: bytes.byteLength,
        sha256Checksum: [...digest].map(byte => byte.toString(16).padStart(2, '0')).join(''),
        appProperties: { ...request.appProperties },
      }
      files.set(id, next)
      options?.onProgress?.(bytes.byteLength, bytes.byteLength)
      return publicFile(next)
    },
    async downloadFileBytes(fileId, maxBytes, options) {
      assertActive()
      if (options?.signal?.aborted) throw new DriveTransferError('cancelled')
      const file = files.get(fileId)
      if (!file) {
        throw new Error('That Google Drive backup is no longer available. Local data was not changed.')
      }
      const bytes = file.bytes ?? new TextEncoder().encode(file.content)
      if (bytes.byteLength > maxBytes) {
        throw new Error(
          `That Google Drive backup is larger than CubeLab's ${maxBytes} byte download limit. Local data was not changed.`,
        )
      }
      options?.onProgress?.(bytes.byteLength, bytes.byteLength)
      return new Uint8Array(bytes)
    },
    async updateFileAppProperties(fileId, appProperties) {
      assertActive()
      const file = files.get(fileId)
      if (!file) throw new Error('That Google Drive backup is no longer available.')
      const next = {
        ...file,
        modifiedTime: nextModifiedTime(),
        appProperties: { ...appProperties },
      }
      files.set(fileId, next)
      return publicFile(next)
    },
    async readFile(fileId) {
      assertActive()
      const file = files.get(fileId)
      return file ? publicFile(file) : null
    },
    __corruptRemote() {
      for (const [id, file] of files) {
        const content = '{not valid json'
        files.set(id, {
          ...file,
          content,
          sha256Checksum: undefined,
          ...(file.bytes ? { bytes: new TextEncoder().encode(content) } : {}),
        })
      }
    },
    __peekRemote() {
      return sortedFiles().map((file) => ({
        ...publicFile(file),
        content: file.content,
      }))
    },
  }
}

export function createDriveTransport(): DriveTransport | null {
  if (import.meta.env.VITE_DRIVE_MOCK === 'true') {
    // Browser tests of the real sign-in serve a stand-in for Google's script.
    const testClient = typeof window === 'undefined' ? undefined
      : (window as { __cubeLabTestGoogleClient?: string }).__cubeLabTestGoogleClient
    if (testClient) return createGoogleDriveTransport(testClient)
    const transport = createMemoryDriveTransport()
    if (typeof window !== 'undefined') {
      ;(window as { __cubeLabMockDrive?: DriveTransport }).__cubeLabMockDrive = transport
    }
    return transport
  }
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) return null
  return createGoogleDriveTransport(clientId)
}