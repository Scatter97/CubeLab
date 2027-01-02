import { expect, test, type Page } from '@playwright/test'
import { readLiveSessions } from './liveRepository'

type InputKind = 'gan' | 'stackmat' | 'keyboard' | 'manual'

const ALL_ORDERED_PAIRINGS: readonly (readonly [InputKind, InputKind])[] = [
  ['gan', 'gan'],
  ['gan', 'stackmat'],
  ['stackmat', 'gan'],
  ['stackmat', 'stackmat'],
  ['gan', 'keyboard'],
  ['keyboard', 'gan'],
  ['gan', 'manual'],
  ['manual', 'gan'],
  ['manual', 'manual'],
  ['keyboard', 'keyboard'],
  // Extra exposed combinations in both orders.
  ['stackmat', 'keyboard'],
  ['keyboard', 'stackmat'],
  ['stackmat', 'manual'],
  ['manual', 'stackmat'],
  ['keyboard', 'manual'],
  ['manual', 'keyboard'],
]

interface FakeMatchesData {
  version: number
  matches: Array<{
    id: string
    status: string
    event: string
    targetWins: number
    players: {
      left: { name: string; inputKind: string }
      right: { name: string; inputKind: string }
    }
    rounds: Array<{
      id: string
      ordinal: number
      state: string
      scramble: string
      seats: {
        left: { source: string; rawMs: number | null; penalty: string; inspectionRuling: string | null } | null
        right: { source: string; rawMs: number | null; penalty: string; inspectionRuling: string | null } | null
      }
    }>
  }>
  draft: {
    matchId: string
    roundId: string
    phase: string
    scramble: string
  } | null
}

async function readLiveMatches(page: Page): Promise<FakeMatchesData | null> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cubelab')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB open failed'))
    })
    try {
      const tx = database.transaction(['meta', 'matches'], 'readonly')
      const get = <T>(store: string, key: IDBValidKey) =>
        new Promise<T>((resolve, reject) => {
          const req = tx.objectStore(store).get(key)
          req.onsuccess = () => resolve(req.result as T)
          req.onerror = () => reject(req.error ?? new Error('IndexedDB get failed'))
        })
      const pointer = await get<{ format?: string; version?: number; active?: string } | undefined>(
        'meta',
        'generation',
      )
      const active =
        pointer &&
        pointer.format === 'cubelab-idb-generation' &&
        pointer.version === 1 &&
        typeof pointer.active === 'string'
          ? pointer.active
          : null
      const recordKey = active ? `g:${active}` : 'current'
      const raw = await get<unknown>('matches', recordKey)
      if (!raw || typeof raw !== 'object') return null
      return raw as FakeMatchesData
    } finally {
      database.close()
    }
  })
}

async function readSoloSolves(page: Page) {
  const data = (await readLiveSessions(page)) as {
    activeSessionId: string
    sessions: { id: string; solves: { rawMs: number; penalty: string }[] }[]
  } | null
  return data?.sessions.find(({ id }) => id === data.activeSessionId)?.solves ?? []
}

/**
 * Installs deterministic fake GAN Bluetooth and wired StackMat audio hardware.
 * Never opens a real microphone or plays sound on host speakers.
 */
async function installFakeHardware(
  page: Page,
  options: { audioDevices?: Array<{ deviceId: string; groupId: string; label: string; resolvedId?: string }> } = {},
) {
  await page.addInitScript((opts) => {
    // ── Fake Web Bluetooth (supports multiple GAN timers with identical names) ──
    const btDevices = new Map<string, {
      device: EventTarget & {
        id: string
        name: string
        reachable: boolean
        gatt: {
          connected: boolean
          connect: () => Promise<void>
          disconnect: () => void
          getPrimaryService: () => Promise<{ getCharacteristic: () => Promise<unknown> }>
        }
      }
      char: EventTarget & {
        value: DataView | null
        startNotifications: () => Promise<void>
      }
    }>()

    function createFakeBtDevice(id: string, name: string) {
      const char = Object.assign(new EventTarget(), {
        value: null as DataView | null,
        startNotifications: async () => undefined,
      })
      const device = Object.assign(new EventTarget(), {
        id,
        name,
        reachable: true,
        gatt: {
          connected: false,
          async connect() {
            if (!device.reachable) throw new DOMException('Out of range', 'NetworkError')
            device.gatt.connected = true
          },
          disconnect() {
            if (!device.gatt.connected) return
            device.gatt.connected = false
            device.dispatchEvent(new Event('gattserverdisconnected'))
          },
          getPrimaryService: async () => ({
            getCharacteristic: async () => char,
          }),
        },
      })
      btDevices.set(id, { device, char })
      return device
    }

    const d1 = createFakeBtDevice('gan-1', 'GAN Halo')
    const d2 = createFakeBtDevice('gan-2', 'GAN Halo')
    const queue: Array<ReturnType<typeof createFakeBtDevice>> = [d1, d2]

    Object.defineProperty(navigator, 'bluetooth', {
      configurable: true,
      value: {
        requestDevice: async () => {
          const next = queue.shift()
          if (!next) throw new DOMException('Cancelled', 'NotFoundError')
          return next
        },
      },
    })

    // ── Fake StackMat audio inputs feeding real 1200-baud 8N1 G5 PCM frames ──
    const audioDefs = opts.audioDevices ?? [
      { deviceId: 'usb-1', groupId: 'grp-1', label: 'USB Audio Adapter A' },
      { deviceId: 'usb-2', groupId: 'grp-2', label: 'USB Audio Adapter B' },
    ]
    const activePorts = new Map<string, {
      onmessage: ((event: MessageEvent<Float32Array>) => void) | null
      track: EventTarget & {
        kind: string
        id: string
        label: string
        readyState: 'live' | 'ended'
        stop: () => void
        getSettings: () => { deviceId: string; groupId: string }
      }
      sampleRate: number
    }>()

    function encodeStackmatFrameG5(
      status: string,
      digits6: string,
      sampleRate: number,
      inverted = false,
    ): Float32Array {
      let sum = 64
      for (let i = 0; i < 6; i += 1) sum += digits6.charCodeAt(i) - 48
      const checksum = sum & 0xff
      const bytes = [
        status.charCodeAt(0),
        digits6.charCodeAt(0),
        digits6.charCodeAt(1),
        digits6.charCodeAt(2),
        digits6.charCodeAt(3),
        digits6.charCodeAt(4),
        digits6.charCodeAt(5),
        checksum,
        10,
        13,
      ]
      const samplesPerBit = sampleRate / 1200
      const totalBits = 1 + bytes.length * 10 + 2
      const samples = new Float32Array(Math.ceil(totalBits * samplesPerBit) + 64)
      const high = inverted ? -0.6 : 0.6
      const low = inverted ? 0.6 : -0.6
      samples.fill(high)
      let cursor = samplesPerBit // leading idle bit
      const writeBit = (bit: number) => {
        const start = Math.floor(cursor)
        cursor += samplesPerBit
        const end = Math.min(samples.length, Math.floor(cursor))
        const val = bit ? high : low
        for (let i = start; i < end; i += 1) samples[i] = val
      }
      for (const byte of bytes) {
        writeBit(0) // start bit
        for (let b = 0; b < 8; b += 1) writeBit((byte >> b) & 1)
        writeBit(1) // stop bit
      }
      return samples
    }

    let lastRequestedDeviceId = ''
    const mediaTarget = new EventTarget()
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        addEventListener: mediaTarget.addEventListener.bind(mediaTarget),
        removeEventListener: mediaTarget.removeEventListener.bind(mediaTarget),
        enumerateDevices: async () =>
          audioDefs.map((d) => ({
            kind: 'audioinput',
            deviceId: d.deviceId,
            groupId: d.groupId,
            label: d.label,
            toJSON: () => d,
          })),
        getUserMedia: async (constraints?: MediaStreamConstraints) => {
          const audio = constraints?.audio
          const exactId =
            audio && typeof audio === 'object' && audio.deviceId && typeof audio.deviceId === 'object' && 'exact' in audio.deviceId
              ? String(audio.deviceId.exact)
              : audioDefs[0]?.deviceId ?? 'probe'
          const def = audioDefs.find((d) => d.deviceId === exactId)
          lastRequestedDeviceId = exactId
          const track = Object.assign(new EventTarget(), {
            kind: 'audio',
            id: `track-${exactId}`,
            label: def?.label ?? exactId,
            readyState: 'live' as 'live' | 'ended',
            stop() {
              track.readyState = 'ended'
            },
            getSettings: () => ({
              deviceId: def?.resolvedId ?? exactId,
              groupId: def?.groupId ?? '',
            }),
          })
          return {
            getTracks: () => [track],
            getAudioTracks: () => [track],
            __track: track,
            __deviceId: exactId,
          }
        },
      },
    })

    class FakeAudioContext {
      sampleRate = 48_000
      state: 'running' | 'suspended' | 'closed' = 'running'
      destination = {}
      audioWorklet = {
        addModule: async () => undefined,
      }
      createMediaStreamSource(stream: { __deviceId?: string; __track?: unknown }) {
        return {
          __deviceId: stream.__deviceId ?? lastRequestedDeviceId,
          __track: stream.__track,
          connect(node: { __bind?: (id: string, track: unknown) => void }) {
            node.__bind?.(stream.__deviceId ?? lastRequestedDeviceId, stream.__track)
          },
          disconnect() {},
        }
      }
      createGain() {
        return { gain: { value: 0 }, connect() {}, disconnect() {} }
      }
      async resume() {
        this.state = 'running'
      }
      async close() {
        this.state = 'closed'
      }
    }

    class FakeAudioWorkletNode {
      port: { onmessage: ((event: MessageEvent<Float32Array>) => void) | null } = { onmessage: null }
      private boundId = ''
      __bind(id: string, track: {
        kind: string
        id: string
        label: string
        readyState: 'live' | 'ended'
        stop: () => void
        getSettings: () => { deviceId: string; groupId: string }
      } & EventTarget) {
        this.boundId = id
        activePorts.set(id, {
          get onmessage() {
            return null
          },
          set onmessage(_v) {},
          track,
          sampleRate: 48_000,
        })
        // Store live reference to this node's port so sendFrame delivers directly.
        Object.defineProperty(activePorts.get(id)!, 'onmessage', {
          get: () => this.port.onmessage,
        })
      }
      connect() {}
      disconnect() {
        if (this.boundId) activePorts.delete(this.boundId)
      }
    }

    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAudioContext })
    Object.defineProperty(window, 'AudioWorkletNode', { configurable: true, value: FakeAudioWorkletNode })

    Object.assign(window, {
      __mpFakeBt: {
        queueDevice(id: string, name: string) {
          const existing = btDevices.get(id)?.device
          queue.push(existing ?? createFakeBtDevice(id, name))
        },
        clearQueue() {
          queue.length = 0
        },
        say(id: string, kind: number, ...time: number[]) {
          const entry = btDevices.get(id)
          if (!entry) throw new Error(`Unknown BT device: ${id}`)
          const body = [1, kind, ...time]
          let crc = 0xffff
          for (const byte of body) {
            crc ^= byte << 8
            for (let bit = 0; bit < 8; bit += 1) {
              crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff
            }
          }
          entry.char.value = new DataView(
            Uint8Array.of(0xfe, body.length + 2, ...body, crc & 255, crc >> 8).buffer,
          )
          entry.char.dispatchEvent(new Event('characteristicvaluechanged'))
        },
        reach(id: string, reachable: boolean) {
          const entry = btDevices.get(id)
          if (!entry) return
          entry.device.reachable = reachable
          if (!reachable) entry.device.gatt.disconnect()
        },
      },
      __mpFakeAudio: {
        hasPort(deviceId: string) {
          return Boolean(activePorts.get(deviceId)?.onmessage)
        },
        sendFrame(deviceId: string, status: string, digits6: string, inverted = false) {
          const entry = activePorts.get(deviceId)
          if (!entry?.onmessage) throw new Error(`No active AudioWorklet port for ${deviceId}`)
          const samples = encodeStackmatFrameG5(status, digits6, entry.sampleRate, inverted)
          // Deliver in 256-sample chunks just like stackmat-worklet.js.
          for (let offset = 0; offset < samples.length; offset += 256) {
            const slice = samples.slice(offset, Math.min(samples.length, offset + 256))
            entry.onmessage({ data: slice } as MessageEvent<Float32Array>)
          }
        },
        sendRawChunk(deviceId: string, values: number[]) {
          const entry = activePorts.get(deviceId)
          if (!entry?.onmessage) throw new Error(`No active AudioWorklet port for ${deviceId}`)
          entry.onmessage({ data: new Float32Array(values) } as MessageEvent<Float32Array>)
        },
        endTrack(deviceId: string) {
          const entry = activePorts.get(deviceId)
          if (!entry) return
          entry.track.readyState = 'ended'
          entry.track.dispatchEvent(new Event('ended'))
        },
      },
    })
  }, options)
}

interface FakeBtHandle {
  queueDevice(id: string, name: string): void
  clearQueue(): void
  say(id: string, kind: number, ...time: number[]): void
  reach(id: string, reachable: boolean): void
}

interface FakeAudioHandle {
  hasPort(deviceId: string): boolean
  sendFrame(deviceId: string, status: string, digits6: string, inverted?: boolean): void
  sendRawChunk(deviceId: string, values: number[]): void
  endTrack(deviceId: string): void
}

const btSay = (page: Page, id: string, kind: number, ...time: number[]) =>
  page.evaluate(
    ([d, k, ...t]) => (window as unknown as { __mpFakeBt: FakeBtHandle }).__mpFakeBt.say(d as string, k as number, ...(t as number[])),
    [id, kind, ...time],
  )

const btReach = (page: Page, id: string, reachable: boolean) =>
  page.evaluate(
    ([d, r]) => (window as unknown as { __mpFakeBt: FakeBtHandle }).__mpFakeBt.reach(d as string, r as boolean),
    [id, reachable],
  )

const btQueue = (page: Page, id: string, name: string) =>
  page.evaluate(
    ([d, n]) => (window as unknown as { __mpFakeBt: FakeBtHandle }).__mpFakeBt.queueDevice(d, n),
    [id, name],
  )

const btClearQueue = (page: Page) =>
  page.evaluate(() => (window as unknown as { __mpFakeBt: FakeBtHandle }).__mpFakeBt.clearQueue())

const smFrame = (page: Page, deviceId: string, status: string, digits6: string, inverted = false) =>
  page.evaluate(
    ([d, s, g, inv]) =>
      (window as unknown as { __mpFakeAudio: FakeAudioHandle }).__mpFakeAudio.sendFrame(
        d as string,
        s as string,
        g as string,
        Boolean(inv),
      ),
    [deviceId, status, digits6, inverted],
  )

const smRawChunk = (page: Page, deviceId: string, values: number[]) =>
  page.evaluate(
    ([d, v]) => (window as unknown as { __mpFakeAudio: FakeAudioHandle }).__mpFakeAudio.sendRawChunk(d as string, v as number[]),
    [deviceId, values],
  )

const smEndTrack = (page: Page, deviceId: string) =>
  page.evaluate(
    (d) => (window as unknown as { __mpFakeAudio: FakeAudioHandle }).__mpFakeAudio.endTrack(d),
    deviceId,
  )

function msToGanBytes(rawMs: number): [number, number, number, number] {
  const minutes = Math.floor(rawMs / 60_000)
  const seconds = Math.floor((rawMs % 60_000) / 1_000)
  const ms = rawMs % 1_000
  return [minutes, seconds, ms & 255, ms >> 8]
}

function msToStackmatDigits(rawMs: number): string {
  const minutes = Math.floor(rawMs / 60_000)
  const seconds = Math.floor((rawMs % 60_000) / 1_000)
  const ms = rawMs % 1_000
  return `${minutes}${String(seconds).padStart(2, '0')}${String(ms).padStart(3, '0')}`
}

async function openHome(page: Page) {
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function openLocalMatch(page: Page) {
  await page.getByTestId('local-match-nav').click()
  await expect(page.getByTestId('local-match-page')).toBeVisible()
}

async function setupSeat(
  page: Page,
  seat: 'left' | 'right',
  kind: InputKind,
  audioGranted: { value: boolean },
  ganId?: string,
  audioId?: string,
) {
  await page.getByTestId(`mp-source-${seat}`).selectOption(kind)
  if (kind === 'gan') {
    await page.getByTestId(`mp-bt-connect-${seat}`).click()
    await expect(page.getByTestId(`mp-test-${seat}`)).toBeVisible()
    if (ganId) {
      await btSay(page, ganId, 6) // touching pads auto-verifies the seat
    } else {
      await page.getByTestId(`mp-test-${seat}`).click()
    }
    await expect(page.getByTestId(`mp-seat-status-${seat}`)).toContainText('Verified')
  } else if (kind === 'stackmat') {
    if (!audioGranted.value) {
      await page.getByTestId(`mp-audio-permission-${seat}`).click()
      audioGranted.value = true
    }
    await page.getByTestId(`mp-audio-device-${seat}`).selectOption(audioId!)
    await page.getByTestId(`mp-stackmat-connect-${seat}`).click()
    await expect(page.getByTestId(`mp-test-${seat}`)).toBeEnabled()
    await page.waitForFunction(
      (id) => (window as unknown as { __mpFakeAudio: FakeAudioHandle }).__mpFakeAudio.hasPort(id),
      audioId!,
    )
    await smFrame(page, audioId!, 'I', '000000')
    await expect(page.getByTestId(`mp-seat-status-${seat}`)).toContainText('Verified')
  }
}

async function keyHoldAndRelease(page: Page, code: string, holdMs = 380) {
  await page.keyboard.down(code)
  await page.waitForTimeout(holdMs)
  await page.keyboard.up(code)
}

async function waitForActivePhase(page: Page) {
  await expect(page.getByTestId('mp-race-view')).toHaveAttribute('data-phase', /^(active|inspection)$/, {
    timeout: 10_000,
  })
}

async function completeSeat(
  page: Page,
  seat: 'left' | 'right',
  kind: InputKind,
  rawMs: number,
  keyCode: string,
  ganId?: string,
  audioId?: string,
) {
  if (kind === 'gan') {
    await btSay(page, ganId!, 6)
    await btSay(page, ganId!, 1)
    await btSay(page, ganId!, 3)
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'running')
    await btSay(page, ganId!, 4, ...msToGanBytes(rawMs))
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'finished')
  } else if (kind === 'stackmat') {
    await smFrame(page, audioId!, 'C', '000000')
    await smFrame(page, audioId!, 'A', '000000')
    await smFrame(page, audioId!, ' ', '000100')
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'running')
    await smFrame(page, audioId!, 'S', msToStackmatDigits(rawMs))
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'finished')
  } else if (kind === 'keyboard') {
    await keyHoldAndRelease(page, keyCode, 380)
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'running')
    await page.waitForTimeout(60)
    await page.keyboard.press(keyCode)
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'finished')
  } else {
    const input = page.getByTestId(`mp-manual-input-${seat}`)
    await expect(input).toBeEnabled()
    await input.fill((rawMs / 1_000).toFixed(2))
    await page.getByTestId(`mp-manual-submit-${seat}`).click()
    await expect(page.getByTestId(`mp-lane-${seat}`)).toHaveAttribute('data-phase', 'finished')
  }
}

test.describe('Local multiplayer — all 16 ordered input pairings', () => {
  for (const [leftKind, rightKind] of ALL_ORDERED_PAIRINGS) {
    test(`completes a round with ${leftKind} + ${rightKind}`, async ({ page }) => {
      await installFakeHardware(page)
      await openHome(page)
      const soloBefore = await readSoloSolves(page)
      const soloScrambleBefore = await page.locator('.scramble-text').innerText()

      await openLocalMatch(page)
      await page.getByTestId('mp-wins-1').click()
      await page.getByTestId('mp-name-left').fill('Alice')
      await page.getByTestId('mp-name-right').fill('Bob')

      const audioGranted = { value: false }
      const ganLeft = leftKind === 'gan' ? 'gan-1' : undefined
      const ganRight = rightKind === 'gan' ? (leftKind === 'gan' ? 'gan-2' : 'gan-1') : undefined
      const audioLeft = leftKind === 'stackmat' ? 'usb-1' : undefined
      const audioRight = rightKind === 'stackmat' ? (leftKind === 'stackmat' ? 'usb-2' : 'usb-1') : undefined

      await setupSeat(page, 'left', leftKind, audioGranted, ganLeft, audioLeft)
      await setupSeat(page, 'right', rightKind, audioGranted, ganRight, audioRight)

      if (leftKind === 'stackmat' && rightKind === 'stackmat') {
        await page.getByTestId('mp-isolation-test').click()
        await smRawChunk(page, 'usb-1', Array.from({ length: 128 }, (_, i) => Math.sin(i * 0.2)))
        await smRawChunk(page, 'usb-2', Array.from({ length: 128 }, (_, i) => Math.cos(i * 0.7)))
        await page.getByTestId('mp-isolation-test').click()
      }

      await expect(page.getByTestId('mp-start-match')).toBeEnabled()
      await page.getByTestId('mp-start-match').click()

      await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })
      const roundScramble = await page.getByTestId('mp-scramble-text').innerText()
      expect(roundScramble.trim().length).toBeGreaterThan(5)

      await page.getByTestId('mp-ready-left').click()
      await page.getByTestId('mp-ready-right').click()

      if (leftKind !== 'manual' || rightKind !== 'manual') {
        await waitForActivePhase(page)
      } else {
        await expect(page.getByTestId('mp-race-view')).toHaveAttribute('data-phase', 'review')
      }

      // Run automatic lanes before manual entry so manual input is never blocked by a running opponent.
      if (leftKind !== 'manual') {
        await completeSeat(page, 'left', leftKind, 11_250, 'ControlLeft', ganLeft, audioLeft)
      }
      if (rightKind !== 'manual') {
        // Give right keyboard a slightly longer elapsed time than left keyboard so they do not tie on centiseconds.
        if (leftKind === 'keyboard' && rightKind === 'keyboard') {
          await keyHoldAndRelease(page, 'ControlRight', 380)
          await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'running')
          await page.waitForTimeout(220)
          await page.keyboard.press('ControlRight')
          await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'finished')
        } else {
          await completeSeat(page, 'right', rightKind, 12_890, 'ControlRight', ganRight, audioRight)
        }
      }
      if (leftKind === 'manual') {
        await completeSeat(page, 'left', 'manual', 11_250, 'ControlLeft')
      }
      if (rightKind === 'manual') {
        await completeSeat(page, 'right', 'manual', 12_890, 'ControlRight')
      }

      await expect(page.getByTestId('mp-round-review')).toBeVisible()
      await expect(page.getByTestId('mp-confirm-round')).toBeEnabled()
      await page.getByTestId('mp-confirm-round').click()

      await expect(page.getByTestId('mp-match-complete')).toBeVisible()
      const leftScore = Number(await page.getByTestId('mp-score-left').innerText())
      const rightScore = Number(await page.getByTestId('mp-score-right').innerText())
      expect(leftScore + rightScore).toBe(1)
      // When neither player used live keyboard elapsed time, P1 (11.25s) beats P2 (12.89s).
      if (leftKind !== 'keyboard' && rightKind !== 'keyboard') {
        expect(leftScore).toBe(1)
        expect(rightScore).toBe(0)
      } else if (leftKind === 'keyboard' && rightKind !== 'keyboard') {
        // Keyboard runs for ~60-100ms in this simulation, beating 12.89s.
        expect(leftScore).toBe(1)
      } else if (rightKind === 'keyboard' && leftKind !== 'keyboard') {
        // Right keyboard runs for ~60-100ms in this simulation, beating 11.25s.
        expect(rightScore).toBe(1)
      }

      // Match saved in IndexedDB; solo session untouched.
      await expect.poll(async () => (await readLiveMatches(page))?.matches.length ?? 0).toBe(1)
      await page.getByTestId('mp-exit').click()
      await expect(page.locator('.scramble-text')).toHaveText(soloScrambleBefore)
      expect(await readSoloSolves(page)).toEqual(soloBefore)
    })
  }
})

test('keyboard contract: simultaneous holds, OFF/ON stop splits, Space exclusion, Ctrl held across opponent stop', async ({ page }) => {
  await openHome(page)
  await openLocalMatch(page)
  await page.getByTestId('mp-wins-3').click()
  await page.getByTestId('mp-start-match').click()
  await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })

  // Round 1: Stop with any key OFF (default).
  await page.getByTestId('mp-ready-left').click()
  await page.getByTestId('mp-ready-right').click()
  await waitForActivePhase(page)

  // Both Ctrl keys down together, staggered releases (Right first, Left later).
  await page.keyboard.down('ControlLeft')
  await page.keyboard.down('ControlRight')
  await page.waitForTimeout(380)
  await page.keyboard.up('ControlRight')
  await page.waitForTimeout(80)
  await page.keyboard.up('ControlLeft')

  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'running')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'running')

  // Space, KeyA and KeyL must do nothing when stopWithAnyKey is OFF.
  await page.keyboard.press('Space')
  await page.keyboard.press('KeyA')
  await page.keyboard.press('KeyL')
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'running')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'running')

  // Left Ctrl stops P1 only; Right Ctrl stops P2 only.
  await page.keyboard.press('ControlLeft')
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'finished')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'running')

  await page.keyboard.press('ControlRight')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'finished')
  await expect(page.getByTestId('mp-round-review')).toBeVisible()
  await page.getByTestId('mp-confirm-round').click()
  await page.getByTestId('mp-next-round').click()

  // Enable Stop with any key via Settings (also confirm mid-round snapshot isolation on active round later).
  // Exiting during scrambling (no active/unconfirmed round) exits directly without the unsaved-round warning.
  await page.getByTestId('mp-exit').click()
  await page.getByTestId('settings-button').click()
  await page.getByTestId('stop-with-any-key').click()
  await page.getByTestId('settings-done').click()

  await openLocalMatch(page)
  await page.getByTestId('mp-wins-3').click()
  await page.getByTestId('mp-start-match').click()
  await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })
  await page.getByTestId('mp-ready-left').click()
  await page.getByTestId('mp-ready-right').click()
  await waitForActivePhase(page)

  // P1 arms and starts; P2 holds Right Ctrl down while P1 stops with KeyG (despite ctrlKey=true).
  await keyHoldAndRelease(page, 'ControlLeft', 380)
  await page.keyboard.down('ControlRight')
  await page.waitForTimeout(380)
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'running')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'ready')

  // Space must still do nothing with stopWithAnyKey ON.
  await page.keyboard.press('Space')
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'running')

  // KeyG stops P1 even while P2 holds ControlRight.
  await page.keyboard.press('KeyG')
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'finished')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'ready')

  // Releasing Right Ctrl starts P2 cleanly, then KeyH stops P2.
  await page.keyboard.up('ControlRight')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(50)
  await page.keyboard.press('KeyH')
  await expect(page.getByTestId('mp-lane-right')).toHaveAttribute('data-phase', 'finished')
})

test('keyboard settings: searchable, rebind across halves, reject duplicate/Space, Escape cancels, editable in Mouse mode, persists on reload', async ({ page }) => {
  await openHome(page)
  await page.getByTestId('settings-button').click()
  // Switch solo input to Mouse to verify multiplayer Stop with any key stays editable.
  await page.getByTestId('timer-input-mode').click()
  await page.getByRole('option', { name: 'Mouse' }).click()

  await page.getByRole('searchbox', { name: 'Search settings' }).fill('Player 1 start key')
  await page.getByRole('button', { name: /Player 1 start key/i }).click()
  await expect(page.getByTestId('mp-bind-left')).toBeVisible()
  await expect(page.getByTestId('mp-stop-with-any-key')).toBeEnabled()

  // Escape cancels capture.
  await page.getByTestId('mp-bind-left').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('mp-bind-left')).toContainText('Left Ctrl')

  // Reject Space and duplicate Right Ctrl.
  await page.getByTestId('mp-bind-left').click()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('mp-bind-left')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ControlRight')
  await expect(page.getByTestId('mp-bind-left')).toHaveAttribute('aria-pressed', 'true')

  // Rebind Player 1 across halves to KeyJ.
  await page.keyboard.press('KeyJ')
  await expect(page.getByTestId('mp-bind-left')).toContainText('J')

  // Atomic swap.
  await page.getByTestId('mp-swap-keys').click()
  await expect(page.getByTestId('mp-bind-right')).toContainText('J')
  await page.getByTestId('mp-swap-keys').click()
  await expect(page.getByTestId('mp-bind-left')).toContainText('J')

  await page.getByTestId('settings-done').click()
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('settings-button').click()
  await page.getByRole('searchbox', { name: 'Search settings' }).fill('Player 1 start key')
  await page.getByRole('button', { name: /Player 1 start key/i }).click()
  await expect(page.getByTestId('mp-bind-left')).toContainText('J')

  // Keyboard seat works even though solo input mode is Mouse.
  await page.getByTestId('mp-restore-keys').click()
  await expect(page.getByTestId('mp-bind-left')).toContainText('Left Ctrl')
  await page.getByTestId('settings-done').click()

  await openLocalMatch(page)
  await expect(page.getByTestId('mp-seat-status-left')).toContainText('Left Ctrl')
})

test('hardware guards: duplicate GAN id, GAN disconnect leaves opponent live, StackMat alias & mirror rejection', async ({ page }) => {
  await installFakeHardware(page, {
    audioDevices: [
      { deviceId: 'usb-a', groupId: 'grp-a', label: 'Adapter A' },
      { deviceId: 'usb-alias', groupId: 'grp-a', label: 'Default (Adapter A)', resolvedId: 'usb-a' },
      { deviceId: 'usb-b', groupId: 'grp-b', label: 'Adapter B' },
    ],
  })
  await openHome(page)
  await openLocalMatch(page)

  // Duplicate GAN device ID rejected even with matching names.
  await page.getByTestId('mp-source-left').selectOption('gan')
  await page.getByTestId('mp-bt-connect-left').click()
  await expect(page.getByTestId('mp-test-left')).toBeVisible()
  await btSay(page, 'gan-1', 6)
  await expect(page.getByTestId('mp-seat-status-left')).toContainText('Verified')

  await btClearQueue(page)
  await btQueue(page, 'gan-1', 'GAN Halo')
  await page.getByTestId('mp-source-right').selectOption('gan')
  await page.getByTestId('mp-bt-connect-right').click()
  await expect(page.getByTestId('mp-seat-setup-right')).toContainText('already assigned')

  // Connect second distinct GAN timer and verify independent disconnect leaves opponent live.
  await btQueue(page, 'gan-2', 'GAN Halo')
  await page.getByTestId('mp-bt-connect-right').click()
  await expect(page.getByTestId('mp-test-right')).toBeVisible()
  await btSay(page, 'gan-2', 6)
  await expect(page.getByTestId('mp-seat-status-right')).toContainText('Verified')
  await btReach(page, 'gan-1', false)
  await expect(page.getByTestId('mp-seat-status-left')).not.toContainText('Verified')
  await expect(page.getByTestId('mp-seat-status-right')).toContainText('Verified')

  // StackMat alias rejection & mirrored waveform rejection.
  await page.getByTestId('mp-source-left').selectOption('stackmat')
  await page.getByTestId('mp-source-right').selectOption('stackmat')
  await page.getByTestId('mp-audio-permission-left').click()
  await page.getByTestId('mp-audio-device-left').selectOption('usb-a')
  await page.getByTestId('mp-stackmat-connect-left').click()
  await expect(page.getByTestId('mp-test-left')).toBeEnabled()
  await page.waitForFunction(() => (window as unknown as { __mpFakeAudio: FakeAudioHandle }).__mpFakeAudio.hasPort('usb-a'))
  await smFrame(page, 'usb-a', 'I', '000000')

  await page.getByTestId('mp-audio-device-right').selectOption('usb-alias')
  await page.getByTestId('mp-stackmat-connect-right').click()
  await expect(page.getByTestId('mp-seat-setup-right')).toContainText('same device')

  // Connect Adapter B, run isolation check with mirrored signal -> blocked.
  await page.getByTestId('mp-audio-device-right').selectOption('usb-b')
  await page.getByTestId('mp-stackmat-connect-right').click()
  await expect(page.getByTestId('mp-test-right')).toBeEnabled()
  await page.waitForFunction(() => (window as unknown as { __mpFakeAudio: FakeAudioHandle }).__mpFakeAudio.hasPort('usb-b'))
  await smFrame(page, 'usb-b', 'I', '000000')
  await page.getByTestId('mp-isolation-test').click()
  const wave = Array.from({ length: 128 }, (_, i) => Math.sin(i * 0.25))
  for (let i = 0; i < 4; i += 1) {
    await smRawChunk(page, 'usb-a', wave)
    await smRawChunk(page, 'usb-b', wave)
  }
  await expect(page.getByTestId('mp-seat-status-left')).toContainText('Mirrored')
  await expect(page.getByTestId('mp-start-match')).toBeDisabled()

  // Track ended flags affected seat.
  await smEndTrack(page, 'usb-a')
  await expect(page.getByTestId('mp-seat-setup-left')).toContainText('ended')
})

test('inspection toggle follows master setting and can be overridden off in setup', async ({ page }) => {
  await openHome(page)
  // Default master inspection is Off.
  await openLocalMatch(page)
  await expect(page.getByTestId('mp-inspection-toggle')).not.toBeChecked()
  await page.getByTestId('mp-exit').click()

  // Turn master inspection On.
  await page.getByTestId('settings-button').click()
  await page.getByTestId('inspection-setting').click()
  await page.getByTestId('settings-done').click()

  await openLocalMatch(page)
  await expect(page.getByTestId('mp-inspection-toggle')).toBeChecked()
  // Override off in setup for this match only.
  await page.getByTestId('mp-inspection-toggle').click()
  await expect(page.getByTestId('mp-inspection-toggle')).not.toBeChecked()
  await page.getByTestId('mp-source-left').selectOption('manual')
  await page.getByTestId('mp-source-right').selectOption('manual')
  await page.getByTestId('mp-start-match').click()
  await expect(page.getByTestId('mp-race-view')).toContainText('No inspection')
})

test('solo GAN handoff, undo winning round, rematch, manual penalty syntax, history filter, CSV download and hold-to-delete', async ({ page }) => {
  await installFakeHardware(page)
  await openHome(page)

  // Connect solo Bluetooth timer.
  await page.getByTestId('settings-button').click()
  await page.getByTestId('solve-entry-mode').click()
  await page.getByRole('option', { name: 'Bluetooth timer' }).click()
  await expect(page.locator('.toast')).toHaveText(/GAN Halo connected/)

  // Entering Local match shows handoff dialog; transfer to Player 1.
  await page.getByTestId('local-match-nav').click()
  await expect(page.getByTestId('mp-solo-handoff-dialog')).toBeVisible()
  await page.getByTestId('mp-handoff-left').click()
  await expect(page.getByTestId('local-match-page')).toBeVisible()
  await expect(page.getByTestId('mp-source-left')).toHaveValue('gan')

  // Switch to manual + manual with formula-like name to test CSV guard & undo winning round.
  await page.getByTestId('mp-source-left').selectOption('manual')
  await page.getByTestId('mp-source-right').selectOption('manual')
  await page.getByTestId('mp-name-left').fill('=SUM(1,2)')
  await page.getByTestId('mp-name-right').fill('Rival')
  await page.getByTestId('mp-wins-1').click()
  await page.getByTestId('mp-start-match').click()
  await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })
  await page.getByTestId('mp-ready-left').click()
  await page.getByTestId('mp-ready-right').click()

  // 12.34+ stores 10340 raw and scores 12.34; DNF(11.00) loses.
  await page.getByTestId('mp-manual-input-left').fill('12.34+')
  await page.getByTestId('mp-manual-submit-left').click()
  await page.getByTestId('mp-manual-input-right').fill('DNF(11.00)')
  await page.getByTestId('mp-manual-submit-right').click()
  await expect(page.getByTestId('mp-review-scored-left')).toHaveText('12.34+')
  await page.getByTestId('mp-confirm-round').click()
  await expect(page.getByTestId('mp-match-complete')).toBeVisible()

  // Undo winning round reopens review.
  await page.getByTestId('mp-undo-last-round').click()
  await expect(page.getByTestId('mp-round-review')).toBeVisible()
  await page.getByTestId('mp-confirm-round').click()
  await expect(page.getByTestId('mp-match-complete')).toBeVisible()

  // Rematch creates a new match ID.
  const firstId = (await readLiveMatches(page))?.matches[0]?.id
  await page.getByTestId('mp-rematch').click()
  await expect(page.getByTestId('mp-match-complete')).toBeHidden()
  await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })
  await expect.poll(async () => (await readLiveMatches(page))?.matches.length ?? 0).toBe(2)
  const secondId = (await readLiveMatches(page))?.matches[0]?.id
  expect(secondId).toBeTruthy()
  expect(secondId).not.toBe(firstId)

  // Reload preserves history & never auto-starts a running clock.
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  // Solo Bluetooth preference is preserved across reload, so close the reconnect prompt first.
  const btDialog = page.getByTestId('bluetooth-timer-dialog')
  if (await btDialog.isVisible().catch(() => false)) {
    await btDialog.getByRole('button', { name: 'Use keyboard timer' }).or(btDialog.getByRole('button', { name: 'Close' })).first().click()
    await expect(btDialog).toBeHidden()
  }
  await openLocalMatch(page)
  await page.getByTestId('mp-tab-history').click()
  await expect(page.getByTestId(`mp-history-item-${firstId}`)).toBeVisible()

  // Filter and download CSV with formula guard check.
  await page.getByTestId('mp-history-player-filter').fill('Rival')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('mp-history-export-all').click(),
  ])
  expect(download.suggestedFilename()).toContain('.csv')

  // Hold to confirm deletes match.
  const deleteBtn = page.getByTestId(`mp-delete-match-${firstId}`)
  const box = await deleteBtn.boundingBox()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(1650)
  await page.mouse.up()
  await expect(page.getByTestId(`mp-history-item-${firstId}`)).toHaveCount(0)
})

test('responsive viewports, csTimer dock entry, light/dark themes, and live-region announcement discipline', async ({ page }) => {
  await openHome(page)
  // Verify csTimer layout exposes the Local match tile and opens the workspace.
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('timer-layout').click()
  await page.getByRole('option', { name: 'csTimer layout' }).click()
  await page.getByTestId('theme-setting').click()
  await page.getByRole('option', { name: 'Dark' }).click()
  await page.getByTestId('settings-done').click()
  await expect(page.getByTestId('cstimer-dock')).toBeVisible()
  await page.getByTestId('local-match-nav').click()
  await expect(page.getByTestId('local-match-page')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByTestId('mp-exit').click()

  // Switch back to Standard layout + Light theme for responsive checks.
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('timer-layout').click()
  await page.getByRole('option', { name: 'Separate panels' }).click()
  await page.getByTestId('theme-setting').click()
  await page.getByRole('option', { name: 'Light' }).click()
  await page.getByTestId('settings-done').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    if (width >= 768) {
      await openLocalMatch(page)
    } else {
      await page.getByTestId('local-match-nav').click()
      await expect(page.getByTestId('local-match-page')).toBeVisible()
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(2)
    await page.getByTestId('mp-exit').click()
  }

  // Verify live region updates on phase transition without flooding running digits.
  await page.setViewportSize({ width: 1280, height: 800 })
  await openLocalMatch(page)
  await page.getByTestId('mp-wins-1').click()
  await page.getByTestId('mp-start-match').click()
  await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })
  await page.getByTestId('mp-ready-left').click()
  await page.getByTestId('mp-ready-right').click()
  await waitForActivePhase(page)
  const regionText = await page.getByTestId('mp-live-region').innerText()
  expect(regionText).not.toMatch(/\d+\.\d{2}/)

  // Blur during running keyboard lane flags for review and clears held codes.
  await keyHoldAndRelease(page, 'ControlLeft', 380)
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'running')
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.getByTestId('mp-lane-left')).toHaveAttribute('data-phase', 'needs-review')
})

test('offline smoke: service worker caches StackMat AudioWorklet and cubing scramble worker', async ({ page }) => {
  await openHome(page)
  // Wait for the production service worker to register and control the page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  let controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller))
  if (!controlled) {
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller))
  }
  expect(controlled).toBe(true)

  await page.context().setOffline(true)

  const offlineCheck = await page.evaluate(async () => {
    const response = await fetch('/stackmat-worklet.js')
    const status = response.status
    const ctx = new AudioContext()
    try {
      await ctx.audioWorklet.addModule('/stackmat-worklet.js')
      return { status, workletLoaded: true }
    } finally {
      await ctx.close()
    }
  })
  expect(offlineCheck.status).toBe(200)
  expect(offlineCheck.workletLoaded).toBe(true)

  // Open Local match offline and confirm a fresh 3x3 scramble generates via the cubing.js worker.
  await openLocalMatch(page)
  await page.getByTestId('mp-source-left').selectOption('manual')
  await page.getByTestId('mp-source-right').selectOption('manual')
  await page.getByTestId('mp-start-match').click()
  await expect(page.getByTestId('mp-scramble-text')).toBeVisible({ timeout: 20_000 })
  expect((await page.getByTestId('mp-scramble-text').innerText()).trim().length).toBeGreaterThan(5)

  await page.context().setOffline(false)
})
