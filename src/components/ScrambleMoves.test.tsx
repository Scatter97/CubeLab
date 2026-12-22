import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ScrambleMoves } from './ScrambleMoves'

afterEach(cleanup)

it('keeps each Megaminx move whole without changing the text', () => {
  const text = "R++ D-- R-- D++ U'\nR-- D--"
  const { container } = render(<ScrambleMoves text={text} />)
  expect(container.textContent).toBe(text)
  expect([...container.querySelectorAll('.scramble-move')].map(move => move.textContent))
    .toEqual(['R++', 'D--', 'R--', 'D++', 'R--', 'D--'])
})

it('leaves other notations as plain text', () => {
  const { container } = render(<ScrambleMoves text="(1, -3) / UR2- DL4+ 3Rw' R2" />)
  expect(container.textContent).toBe("(1, -3) / UR2- DL4+ 3Rw' R2")
  expect(container.querySelector('span')).toBeNull()
})
