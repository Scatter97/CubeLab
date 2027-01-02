import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { matchCsvFileName, matchesCsv } from './csv'
import { parseMatchesData } from './storage'

const FIXTURES = join(process.cwd(), 'tests/fixtures/storage')

describe('multiplayer CSV export', () => {
  it('exports raw and scored times, penalties, corrections and guards spreadsheet formulas', () => {
    const parsed = parseMatchesData(
      JSON.parse(readFileSync(join(FIXTURES, 'matches-v1.json'), 'utf8')),
    )
    if (!parsed.ok) throw new Error('fixture invalid')
    const match = parsed.data.matches[0]!
    const dangerous = {
      ...match,
      players: {
        left: { ...match.players.left, name: '=HYPERLINK("http://bad"), "Alex"' },
        right: { ...match.players.right, name: '+SUM(A1:A2)' },
      },
    }
    const output = matchesCsv([dangerous])
    expect(output.startsWith('\uFEFF')).toBe(true)
    // Formula injection guarded with leading apostrophe and RFC-4180 quoted.
    expect(output).toContain('"\'=HYPERLINK(""http://bad""), ""Alex"""')
    expect(output).toContain("'+SUM(A1:A2)")
    // Raw (3 decimals) and scored (2 decimals) both present.
    expect(output).toContain('10.438')
    expect(output).toContain('10.43')
    expect(output).toContain('9.820')
    expect(output).toContain('11.82')
    expect(output).toContain('+2')
    expect(output).toContain('DNF')
    expect(output).toContain('Yes')
    expect(matchCsvFileName('Alex vs Jordan', new Date(2027, 0, 1))).toBe(
      'CubeLab Alex vs Jordan 2027-01-01.csv',
    )
  })
})
