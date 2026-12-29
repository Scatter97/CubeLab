/** Runs the cross solver off the page, so it can never delay the timer. */
import { solveCross, type CrossRequest, type CrossSolution } from './crossSolver'

export interface CrossJob {
  id: number
  request: CrossRequest
}

export interface CrossAnswer {
  id: number
  solutions: CrossSolution[] | null
}

self.onmessage = ({ data: { id, request } }: MessageEvent<CrossJob>) => {
  const answer: CrossAnswer = { id, solutions: solveCross(request) }
  self.postMessage(answer)
}
