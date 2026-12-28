import eightSeconds from '../assets/voice/eight-seconds.mp3'
import twelveSeconds from '../assets/voice/twelve-seconds.mp3'
import { playAlertSound, sharedAudioContext } from './alerts'

/** The calls a judge makes, in seconds of inspection used. */
export const INSPECTION_CALLS = [8, 12] as const
export type InspectionCall = (typeof INSPECTION_CALLS)[number]

const RECORDINGS: Record<InspectionCall, string> = { 8: eightSeconds, 12: twelveSeconds }

const decoded = new Map<InspectionCall, AudioBuffer>()
let loading: Promise<void> | null = null

/** Readies both recordings before they are due. A failed load is tried again next time. */
export function loadInspectionCalls(): Promise<void> {
  const context = sharedAudioContext()
  if (!context || decoded.size === INSPECTION_CALLS.length) return Promise.resolve()
  loading ??= Promise.all(INSPECTION_CALLS.map(async (call) => {
    const response = await fetch(RECORDINGS[call])
    if (!response.ok) return
    decoded.set(call, await context.decodeAudioData(await response.arrayBuffer()))
  }))
    .then(() => {}, () => {})
    .finally(() => { loading = null })
  return loading
}

/**
 * Says "eight seconds" or "twelve seconds". The warning tone plays instead when
 * the recording is not ready, so a call is never silent. Returns a function that
 * ends the call, for when the solve starts.
 */
export function playInspectionCall(call: InspectionCall, volume: number): () => void {
  const context = sharedAudioContext()
  const recording = decoded.get(call)
  if (!context || !recording) {
    playAlertSound('warning', volume)
    return () => {}
  }
  if (context.state === 'suspended') void context.resume()
  const source = context.createBufferSource()
  const gain = context.createGain()
  source.buffer = recording
  // The recordings peak at two thirds, so the 150% setting does not clip.
  gain.gain.value = volume / 100
  source.connect(gain)
  gain.connect(context.destination)
  source.start()
  return () => source.stop()
}
