/**
 * A small repeatable random generator (sfc32, seeded from FNV-1a hashes).
 * It uses 32-bit integer steps only, so every browser produces the same values.
 * It is not secure: it exists so people can agree on scrambles, never to make
 * the ordinary unpredictable ones.
 *
 * Changing anything here changes every seeded scramble. Raise SEED_VERSION in
 * `scrambleSeed.ts` when you do.
 */
export class SeededRandom {
  private a = 0
  private b = 0
  private c = 0
  private d = 0

  constructor(key: string) {
    this.reseed(key)
  }

  reseed(key: string): void {
    const hash = (salt: number) => {
      let value = 0x811c9dc5 ^ salt
      for (let i = 0; i < key.length; i += 1) {
        value = Math.imul(value ^ key.charCodeAt(i), 0x01000193)
      }
      return value | 0
    }
    this.a = hash(0)
    this.b = hash(0x9e3779b9)
    this.c = hash(0x243f6a88)
    this.d = 1
    // Similar keys differ in few bits at first. Mix them apart.
    for (let i = 0; i < 20; i += 1) this.nextUint32()
  }

  nextUint32(): number {
    const result = (((this.a + this.b) | 0) + this.d) | 0
    this.d = (this.d + 1) | 0
    this.a = this.b ^ (this.b >>> 9)
    this.b = (this.c + (this.c << 3)) | 0
    this.c = (this.c << 21) | (this.c >>> 11)
    this.c = (this.c + result) | 0
    return result >>> 0
  }

  /** Replaces `Math.random`. */
  readonly random = (): number => this.nextUint32() / 0x1_0000_0000

  /** Replaces `crypto.getRandomValues`. */
  readonly fill = <T extends ArrayBufferView | null>(array: T): T => {
    if (array) {
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = this.nextUint32() >>> 24
    }
    return array
  }
}
