import { describe, expect, it } from 'vitest'
import {
  encodeStackmatPacket,
  parseStackmatFrameBytes,
  stackmatChecksum,
  StackmatStreamDecoder,
} from './protocol'

function concat(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Float32Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

describe('StackMat G4/G5 protocol decoder', () => {
  it.each([44_100, 48_000])('decodes reset, ready, running, stopped and suppresses duplicate finals at %i Hz', (sampleRate) => {
    const decoder = new StackmatStreamDecoder(sampleRate)
    const stream = concat([
      encodeStackmatPacket('I', 0, sampleRate),
      encodeStackmatPacket('C', 0, sampleRate),
      encodeStackmatPacket(' ', 250, sampleRate),
      encodeStackmatPacket('S', 12_345, sampleRate),
      encodeStackmatPacket('S', 12_345, sampleRate),
      encodeStackmatPacket('S', 12_345, sampleRate),
    ])

    // Split across arbitrary odd-sized chunks to prove partial frame recovery.
    const events = []
    let at = 0
    for (let offset = 0; offset < stream.length; offset += 137) {
      events.push(...decoder.push(stream.subarray(offset, offset + 137), at))
      at += 3
    }

    expect(events.map((e) => e.type)).toEqual(['reset', 'ready', 'start', 'stop'])
    const stop = events.find((e) => e.type === 'stop')
    expect(stop && stop.type === 'stop' ? stop.rawMs : -1).toBe(12_345)
    expect(decoder.getQuality().polarity).toBe('normal')
    expect(decoder.getQuality().generation).toBe('g5')
  })

  it('auto-detects inverted polarity and G4 9-byte frames', () => {
    const sampleRate = 48_000
    const decoder = new StackmatStreamDecoder(sampleRate)
    const stream = concat([
      encodeStackmatPacket('I', 0, sampleRate, { generation: 'g4', inverted: true }),
      encodeStackmatPacket(' ', 100, sampleRate, { generation: 'g4', inverted: true }),
      encodeStackmatPacket('S', 8_420, sampleRate, { generation: 'g4', inverted: true }),
    ])
    const events = decoder.push(stream, 100)
    expect(events.map((e) => e.type)).toEqual(['reset', 'start', 'stop'])
    const stop = events.find((e) => e.type === 'stop')
    expect(stop && stop.type === 'stop' ? stop.rawMs : -1).toBe(8_420)
    expect(decoder.getQuality().polarity).toBe('inverted')
    expect(decoder.getQuality().generation).toBe('g4')
  })

  it('rejects a stray stop packet without a prior running transition', () => {
    const decoder = new StackmatStreamDecoder(48_000)
    const events = decoder.push(encodeStackmatPacket('S', 9_999, 48_000), 10)
    expect(events).toEqual([])
  })

  it('rejects corrupt checksums and invalid status codes', () => {
    const digits = '012345'
    const valid = [
      'S'.charCodeAt(0),
      ...digits.split('').map((c) => c.charCodeAt(0)),
      stackmatChecksum(digits),
      10,
      13,
    ]
    expect(parseStackmatFrameBytes(valid, 'normal')).not.toBeNull()
    const badChecksum = [...valid]
    badChecksum[7] = (badChecksum[7]! + 1) & 0xff
    expect(parseStackmatFrameBytes(badChecksum, 'normal')).toBeNull()
    const badStatus = [...valid]
    badStatus[0] = 'X'.charCodeAt(0)
    expect(parseStackmatFrameBytes(badStatus, 'normal')).toBeNull()
  })

  it('emits signal-lost on silence timeout rather than fabricating a reset', () => {
    const decoder = new StackmatStreamDecoder(48_000)
    const first = decoder.push(encodeStackmatPacket('I', 0, 48_000), 100)
    expect(first[0]?.type).toBe('reset')
    const silence = new Float32Array(256)
    const lost = decoder.push(silence, 2_000)
    expect(lost).toEqual([{ type: 'signal-lost', at: 2_000 }])
  })
})
