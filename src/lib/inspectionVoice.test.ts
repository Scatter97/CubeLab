// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { withoutSound } from './alerts'
import {
  pickVoice, primeInspectionVoice, speakInspectionCall, VOICE_START_LIMIT_MS, watchVoice,
} from './inspectionVoice'

const playAlertSound = vi.hoisted(() => vi.fn())
vi.mock('./alerts', async (load) => ({ ...await load<typeof import('./alerts')>(), playAlertSound }))

const voice = (lang: string, more: Partial<SpeechSynthesisVoice> = {}) =>
  ({ lang, localService: true, default: false, name: lang, voiceURI: lang, ...more }) as SpeechSynthesisVoice

class Utterance {
  voice: SpeechSynthesisVoice | null = null
  lang = ''
  volume = 1
  onstart: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly text: string) {}
}

function installSpeech(voices: SpeechSynthesisVoice[]) {
  const spoken: Utterance[] = []
  const speech = Object.assign(new EventTarget(), {
    speaking: false, pending: false, voices,
    getVoices: () => speech.voices,
    speak: vi.fn((utterance: Utterance) => { spoken.push(utterance) }),
    cancel: vi.fn(),
  })
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speech })
  return { speech, spoken }
}

beforeEach(() => { vi.useFakeTimers(); playAlertSound.mockClear() })
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(window, 'speechSynthesis')
})

it('picks an English voice that runs on this device', () => {
  expect(pickVoice([])).toBeNull()
  expect(pickVoice([voice('fr-FR'), voice('en-US', { localService: false })])).toBeNull()
  expect(pickVoice([voice('en-GB'), voice('en_US', { default: true })])?.lang).toBe('en_US')
  expect(pickVoice([voice('de-DE', { default: true }), voice('en')])?.lang).toBe('en')
})

it('speaks the call and plays no tone once the voice starts', () => {
  const { spoken, speech } = installSpeech([voice('en-US')])
  const stop = speakInspectionCall(8, 70)
  expect(spoken).toHaveLength(1)
  expect(spoken[0]).toMatchObject({ text: '8 seconds', lang: 'en-US', volume: 0.7 })
  spoken[0]!.onstart?.()
  vi.advanceTimersByTime(VOICE_START_LIMIT_MS * 2)
  expect(playAlertSound).not.toHaveBeenCalled()
  stop()
  expect(speech.cancel).toHaveBeenCalledOnce()
})

it('plays the warning tone instead when there is no voice', () => {
  speakInspectionCall(12, 80)()
  expect(playAlertSound).toHaveBeenCalledExactlyOnceWith('warning', 80)
  playAlertSound.mockClear()
  const { spoken } = installSpeech([])
  speakInspectionCall(12, 80)
  expect(spoken).toHaveLength(0)
  expect(playAlertSound).toHaveBeenCalledOnce()
})

it.each(['error', 'silence'] as const)('plays one tone after an %s from the voice', (failure) => {
  const { spoken } = installSpeech([voice('en-US')])
  speakInspectionCall(8, 70)
  if (failure === 'error') spoken[0]!.onerror?.()
  vi.advanceTimersByTime(VOICE_START_LIMIT_MS * 2)
  spoken[0]!.onerror?.()
  expect(playAlertSound).toHaveBeenCalledOnce()
})

it('stays silent when the solve starts before the voice does', () => {
  installSpeech([voice('en-US')])
  speakInspectionCall(12, 70)()
  vi.advanceTimersByTime(VOICE_START_LIMIT_MS * 2)
  expect(playAlertSound).not.toHaveBeenCalled()
})

it('reports voices that the browser lists late', () => {
  const { speech } = installSpeech([])
  const onChange = vi.fn()
  const stop = watchVoice(onChange)
  expect(onChange).toHaveBeenLastCalledWith(false)
  speech.voices = [voice('en-US')]
  speech.dispatchEvent(new Event('voiceschanged'))
  expect(onChange).toHaveBeenLastCalledWith(true)
  stop()
  speech.dispatchEvent(new Event('voiceschanged'))
  expect(onChange).toHaveBeenCalledTimes(2)
})

it('primes speech with silence and never interrupts a call', () => {
  const { speech, spoken } = installSpeech([voice('en-US')])
  primeInspectionVoice()
  expect(spoken[0]?.volume).toBe(0)
  speech.speaking = true
  primeInspectionVoice()
  expect(spoken).toHaveLength(1)
})

it('removes only the tone from solve feedback', () => {
  expect((['off', 'visual', 'sound', 'sound-visual', 'haptic', 'sound-haptic'] as const).map(withoutSound))
    .toEqual(['off', 'visual', 'off', 'visual', 'haptic', 'haptic'])
})
