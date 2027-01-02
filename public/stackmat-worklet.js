/**
 * Silent local AudioWorklet processor for wired StackMat G4/G5 input.
 * Zero imports so Vite serves and Workbox precaches it directly for offline use.
 * Never monitors input audio to outputs and never records audio samples.
 */
const CHUNK_SIZE = 256

class StackmatProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this._buffer = new Float32Array(CHUNK_SIZE)
    this._offset = 0
  }

  process(inputs, outputs) {
    // Keep outputs strictly silent (zero microphone monitoring).
    for (const output of outputs) {
      for (const channel of output) {
        channel.fill(0)
      }
    }
    const input = inputs[0]
    const channel = input && input[0]
    if (!channel || channel.length === 0) return true

    let idx = 0
    while (idx < channel.length) {
      const copy = Math.min(CHUNK_SIZE - this._offset, channel.length - idx)
      this._buffer.set(channel.subarray(idx, idx + copy), this._offset)
      this._offset += copy
      idx += copy
      if (this._offset >= CHUNK_SIZE) {
        const chunk = this._buffer
        this.port.postMessage(chunk, [chunk.buffer])
        this._buffer = new Float32Array(CHUNK_SIZE)
        this._offset = 0
      }
    }
    return true
  }
}

registerProcessor('cubelab-stackmat-processor', StackmatProcessor)
