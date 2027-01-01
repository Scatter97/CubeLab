import { describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import { bestSteps, buildPbCards, drawScramble } from './pbCard'
import { solveWindows } from './personalBests'

const NOW = new Date(2026, 11, 28, 12).getTime()

function session(times: readonly number[], patch: Partial<Solve> = {}, event = '333'): Session {
  return {
    id: 's', name: 'Main', event, createdAt: 0, updatedAt: 0,
    solves: times.toReversed().map((rawMs, index): Solve => ({
      id: `s-${index}`, event, rawMs, penalty: 'none', scramble: "R U R' U'", comment: '',
      createdAt: NOW - index * 60_000, ...(index === 0 ? patch : {}),
    })),
  }
}

const cards = (value: Session, windows = solveWindows('s-0')) => buildPbCards([value], 's', windows, DEFAULT_AVERAGE_TRIMMING)

describe('buildPbCards', () => {
  it('describes a single', () => {
    const [card, ...rest] = cards(session([12_000, 13_000, 10_250]))
    expect(rest).toEqual([])
    expect(card).toMatchObject({
      name: '3×3 single',
      time: '10.25',
      improvement: '1.75 seconds faster',
      solves: [{ time: '10.25', excluded: false, scramble: "R U R' U'" }],
      fileName: 'CubeLab 3x3 single 10.25 2026-12-28.png',
    })
    expect(card!.history.map(point => point.ms)).toEqual([12_000, 13_000, 10_250])
    expect(card!.alt).toContain('Personal best 3×3 single: 10.25')
    expect(card!.net?.stickers).toHaveLength(54)
  })

  it('does not call a time with minutes seconds', () => {
    expect(cards(session([200_000, 74_500]))[0]!.improvement).toBe('2:05.50 faster')
  })

  it('lists an average oldest first and marks the solves it leaves out', () => {
    const all = cards(session([20_000, 16_000, 15_000, 14_000, 13_000, 9_500], { penalty: '+2' }))
    expect(all.map(card => card.kind)).toEqual(['single', 'ao5'])
    expect(all[0]!.time).toBe('11.50+')
    expect(all[1]).toMatchObject({ time: '14.00', improvement: '1.00 seconds faster', net: null })
    expect(all[1]!.solves.map(({ time, excluded }) => [time, excluded])).toEqual([
      ['16.00', true], ['15.00', false], ['14.00', false], ['13.00', false], ['11.50+', true],
    ])
  })

  it('shows a DNF inside an average', () => {
    const value = session([16_000, 15_000, 14_000, 13_000, 9_000])
    value.solves[1]!.penalty = 'dnf'
    expect(cards(value)[1]!.solves[3]).toMatchObject({ time: 'DNF', excluded: true })
  })

  it('leaves out what a first result or a missing date cannot say', () => {
    const [card] = cards(session([75_000], { createdAt: Number.NaN }))
    expect(card).toMatchObject({
      time: '1:15.00', improvement: null, date: null, fileName: 'CubeLab 3x3 single 1-15.00.png',
    })
  })

  it('names an N×N by its size and allows an event without a scramble', () => {
    expect(cards(session([75_000], { scramble: '8×8 Rw U' }, 'cubennn'))[0]!.name).toBe('8×8 single')
    expect(cards(session([75_000], { scramble: '' }, 'misc'))[0]).toMatchObject({ net: null, solves: [{ scramble: '' }] })
  })

  it('makes no card for a result that is not a best', () => {
    expect(cards(session([10_000, 11_000]))).toEqual([])
  })
})

describe('bestSteps', () => {
  it('has a step for each new best, without ties, slower results and DNFs', () => {
    const history = [null, 15_000, 16_000, 15_000, 14_000, null, 12_000].map(ms => ({ ms, createdAt: 0 }))
    expect(bestSteps(history)).toEqual([{ index: 1, ms: 15_000 }, { index: 4, ms: 14_000 }, { index: 6, ms: 12_000 }])
  })
})

describe('drawScramble', () => {
  it('draws the puzzles that Draw Scramble has a net for', () => {
    expect(drawScramble('777', 'R 3Rw2')?.stickers).toHaveLength(6 * 49)
    expect(drawScramble('cubennn', '8×8 Rw U')?.stickers).toHaveLength(6 * 64)
    const fto = drawScramble('fto', "R BL' U")!
    expect(fto.stickers).toHaveLength(72)
    expect(new Set(fto.stickers.map(sticker => sticker.color)).size).toBe(8)
  })

  it('stays inside its own size', () => {
    for (const drawing of [drawScramble('333', 'R U')!, drawScramble('fto', 'R U')!]) {
      for (const [x, y] of drawing.stickers.flatMap(sticker => sticker.points)) {
        expect(x).toBeGreaterThanOrEqual(0)
        expect(x).toBeLessThanOrEqual(drawing.width)
        expect(y).toBeGreaterThanOrEqual(0)
        expect(y).toBeLessThanOrEqual(drawing.height)
      }
    }
  })

  it('has none for other puzzles, several cubes or unreadable text', () => {
    expect(drawScramble('pyram', "R U'")).toBeNull()
    expect(drawScramble('333mbf', "1) R U\n2) F D")).toBeNull()
    expect(drawScramble('r234', '1) 2×2 · R U')).toBeNull()
    expect(drawScramble('333', 'my own text')).toBeNull()
  })
})
