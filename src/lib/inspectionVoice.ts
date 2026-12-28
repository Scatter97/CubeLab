import { playAlertSound } from './alerts'

/** The calls a judge makes, in seconds of inspection used. */
export const INSPECTION_CALLS = [8, 12] as const
export type InspectionCall = (typeof INSPECTION_CALLS)[number]

/** A voice that has not started by now would land on the wrong second. */
export const VOICE_START_LIMIT_MS = 700

function synthesis(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance === 'function'
    ? window.speechSynthesis
    : null
}

/**
 * An English voice that runs on this device. Online voices are skipped: they
 * send the text to a server and fail without a connection.
 */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const english = voices.filter((voice) => voice.localService && /^en([-_]|$)/i.test(voice.lang))
  return english.find((voice) => voice.default) ?? english[0] ?? null
}

/** Reports whether calls can be spoken, now and whenever the browser's voices change. */
export function watchVoice(onChange: (available: boolean) => void): () => void {
  const speech = synthesis()
  const report = () => onChange(speech !== null && pickVoice(speech.getVoices()) !== null)
  report()
  // Chrome lists its voices only after the first request for them.
  speech?.addEventListener?.('voiceschanged', report)
  return () => speech?.removeEventListener?.('voiceschanged', report)
}

/**
 * Says "8 seconds" or "12 seconds". A tone plays instead when there is no voice
 * or it does not start in time, so a call is never silent. Returns a function
 * that ends the call, for when the solve starts.
 */
export function speakInspectionCall(call: InspectionCall, volume: number): () => void {
  const speech = synthesis()
  const voice = speech && pickVoice(speech.getVoices())
  if (!speech || !voice) {
    playAlertSound('warning', volume)
    return () => {}
  }

  let settled = false
  let limit = 0
  const fallBack = () => {
    if (settled) return
    settled = true
    window.clearTimeout(limit)
    speech.cancel()
    playAlertSound('warning', volume)
  }
  const utterance = new SpeechSynthesisUtterance(`${call} seconds`)
  utterance.voice = voice
  utterance.lang = voice.lang
  utterance.volume = Math.min(1, volume / 100)
  utterance.onstart = () => {
    settled = true
    window.clearTimeout(limit)
  }
  utterance.onerror = fallBack
  limit = window.setTimeout(fallBack, VOICE_START_LIMIT_MS)
  // Chrome can drop a call that directly follows an unnecessary cancel.
  if (speech.speaking || speech.pending) speech.cancel()
  speech.speak(utterance)
  return () => {
    settled = true
    window.clearTimeout(limit)
    utterance.onerror = null
    speech.cancel()
  }
}

/** Mobile browsers only speak after a silent call made during a touch or key press. */
export function primeInspectionVoice(): void {
  const speech = synthesis()
  if (!speech || speech.speaking || speech.pending) return
  const silent = new SpeechSynthesisUtterance(' ')
  silent.volume = 0
  speech.speak(silent)
}
