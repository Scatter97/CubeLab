import { describe, expect, it } from 'vitest'
import { MAX_TYPED_TIME_MS, parseTypedTime, TYPED_TIME_ERRORS } from './timeEntry'

const ok = (rawMs: number, penalty: 'none' | '+2' | 'dnf' = 'none') => ({ ok: true, rawMs, penalty })
const bad = (reason: string) => ({ ok: false, reason })

describe('parseTypedTime', () => {
  it.each([
    ['12.34', 12_340],
    [' 12.34 ', 12_340],
    ['12', 120],
    ['12.', 12_000],
    ['.5', 500],
    ['0.01', 10],
    ['12.345', 12_345],
    ['12.3454', 12_345],
    ['12.3455', 12_346],
    ['59.999', 59_999],
    ['90.00', 90_000],
    ['1:23.45', 83_450],
    ['1:5', 65_000],
    ['1:30.00', 90_000],
    ['1:02:03.45', 3_723_450],
  ])('reads %j as written', (text, rawMs) => {
    expect(parseTypedTime(text)).toEqual(ok(rawMs))
  })

  it.each([
    ['5', 50],
    ['34', 340],
    ['234', 2_340],
    ['1234', 12_340],
    ['9999', 99_990],
    ['12345', 83_450],
    ['123456', 754_560],
    ['1234567', 5_025_670],
    ['001234', 12_340],
  ])('reads the digits %j as [h]mmsscc', (text, rawMs) => {
    expect(parseTypedTime(text)).toEqual(ok(rawMs))
  })

  it('treats a trailing plus as a +2 that the typed value already includes', () => {
    expect(parseTypedTime('12.34+')).toEqual(ok(10_340, '+2'))
    expect(parseTypedTime('12.34 +2')).toEqual(ok(10_340, '+2'))
    expect(parseTypedTime('1234+')).toEqual(ok(10_340, '+2'))
    expect(parseTypedTime('1:01.00+')).toEqual(ok(59_000, '+2'))
    expect(parseTypedTime('2.01+')).toEqual(ok(10, '+2'))
    expect(parseTypedTime('2.00+')).toEqual(bad('plus-two'))
    expect(parseTypedTime('150+')).toEqual(bad('plus-two'))
  })

  it('keeps the time of a DNF', () => {
    expect(parseTypedTime('DNF(12.34)')).toEqual(ok(12_340, 'dnf'))
    expect(parseTypedTime('dnf 1234')).toEqual(ok(12_340, 'dnf'))
    expect(parseTypedTime('DNF(1:23.45)')).toEqual(ok(83_450, 'dnf'))
    expect(parseTypedTime('DNF(12.34+)')).toEqual(ok(12_340, 'dnf'))
    expect(parseTypedTime('DNF')).toEqual(bad('format'))
    expect(parseTypedTime('DNF()')).toEqual(bad('format'))
  })

  it.each(['', '   ', '\n'])('reports %j as empty', (text) => {
    expect(parseTypedTime(text)).toEqual(bad('empty'))
  })

  it.each(['abc', '12,34', '1.2.3', '12.3a', '-5', '1:2:3:4', ':30', '1::30', '1:a', '+', '.', '1e3', '12 34'])(
    'rejects %j',
    (text) => {
      expect(parseTypedTime(text)).toEqual(bad('format'))
    },
  )

  it('rejects zero and anything from 24 hours up', () => {
    expect(parseTypedTime('0')).toEqual(bad('zero'))
    expect(parseTypedTime('0.000')).toEqual(bad('zero'))
    expect(parseTypedTime('0:00.0004')).toEqual(bad('zero'))
    expect(parseTypedTime('23:59:59.999')).toEqual(ok(MAX_TYPED_TIME_MS - 1))
    expect(parseTypedTime('24:00:00')).toEqual(bad('too-long'))
    expect(parseTypedTime('24000000')).toEqual(bad('too-long'))
    expect(parseTypedTime('1234567890123')).toEqual(bad('too-long'))
    expect(parseTypedTime('999999:999999:99')).toEqual(bad('too-long'))
    expect(parseTypedTime('99999999999999999999.5')).toEqual(bad('too-long'))
  })

  it('has a message for every failure', () => {
    for (const text of ['', 'abc', '0', '1+', '99:00:00']) {
      const result = parseTypedTime(text)
      expect(result.ok).toBe(false)
      if (!result.ok) expect(TYPED_TIME_ERRORS[result.reason]).toMatch(/\.$/)
    }
  })
})
