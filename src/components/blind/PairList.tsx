import { pairsOf, wordFor } from '../../lib/blind/words'
import type { BlindSetup } from '../../types'
import './blind.css'

/**
 * Letters in twos with the word for each, as they are remembered.
 * `words` is `null` to leave the words out. `marks` says which pairs were recalled.
 */
export function PairList({ letters, words, marks }: {
  letters: string
  words: BlindSetup['words'] | null
  marks?: readonly boolean[]
}) {
  return (
    <ol className="blind-pairs">
      {pairsOf(letters).map((pair, index) => {
        const word = words ? wordFor(pair, words) : ''
        const missed = marks?.[index] === false
        return (
          <li key={index} className={missed ? 'is-wrong' : undefined}>
            <b>{pair}</b>
            {word ? <small>{word}</small> : null}
            {missed ? <span className="sr-only">missed</span> : null}
          </li>
        )
      })}
    </ol>
  )
}
