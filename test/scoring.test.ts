import { describe, expect, it } from 'vitest'
import { answerShare, scoreAnswer, timeFactor } from '../shared/utils/scoring'
import type { Question } from '../shared/utils/quiz'

const base = { text: 'Frage', timeLimitSec: 20, points: 1000 }

const single: Question = { ...base, type: 'single', options: [
  { id: 'a', text: 'A', isCorrect: true }, { id: 'b', text: 'B', isCorrect: false }, { id: 'c', text: 'C', isCorrect: false },
] }
const multiple: Question = { ...base, type: 'multiple', options: [
  { id: 'a', text: 'A', isCorrect: true }, { id: 'b', text: 'B', isCorrect: true }, { id: 'c', text: 'C', isCorrect: false }, { id: 'd', text: 'D', isCorrect: false },
] }
const truefalse: Question = { ...base, type: 'truefalse', correct: false }
const order: Question = { ...base, type: 'order', items: [{ id: '1', text: 'A' }, { id: '2', text: 'B' }, { id: '3', text: 'C' }, { id: '4', text: 'D' }] }
const estimate: Question = { ...base, type: 'estimate', estimate: { min: 0, max: 100, step: 1, correct: 42, tolerance: 2, zeroDistance: 12 } }

describe('answerShare', () => {
  it('single choice', () => {
    expect(answerShare(single, { type: 'single', id: 'a' })).toBe(1)
    expect(answerShare(single, { type: 'single', id: 'b' })).toBe(0)
    expect(answerShare(single, { type: 'single', id: 'unknown' })).toBe(0)
  })

  it('multiple choice: (correct − wrong) / #correct, never below 0', () => {
    expect(answerShare(multiple, { type: 'multiple', ids: ['a', 'b'] })).toBe(1)
    expect(answerShare(multiple, { type: 'multiple', ids: ['a'] })).toBe(0.5)
    expect(answerShare(multiple, { type: 'multiple', ids: ['a', 'b', 'c'] })).toBe(0.5)
    expect(answerShare(multiple, { type: 'multiple', ids: ['a', 'c'] })).toBe(0)
    expect(answerShare(multiple, { type: 'multiple', ids: ['c', 'd'] })).toBe(0)
    // Ticking everything must not pay off
    expect(answerShare(multiple, { type: 'multiple', ids: ['a', 'b', 'c', 'd'] })).toBe(0)
    // Duplicates don't count twice
    expect(answerShare(multiple, { type: 'multiple', ids: ['a', 'a'] })).toBe(0.5)
  })

  it('true/false', () => {
    expect(answerShare(truefalse, { type: 'truefalse', value: false })).toBe(1)
    expect(answerShare(truefalse, { type: 'truefalse', value: true })).toBe(0)
  })

  it('ordering: share of items at the correct position', () => {
    expect(answerShare(order, { type: 'order', ids: ['1', '2', '3', '4'] })).toBe(1)
    expect(answerShare(order, { type: 'order', ids: ['2', '1', '3', '4'] })).toBe(0.5)
    expect(answerShare(order, { type: 'order', ids: ['4', '3', '2', '1'] })).toBe(0)
    // Not a permutation of the items
    expect(answerShare(order, { type: 'order', ids: ['1', '1', '3', '4'] })).toBe(0)
    expect(answerShare(order, { type: 'order', ids: ['1', '2', '3'] })).toBe(0)
  })

  it('estimate: full within tolerance, linear down to 0 at zeroDistance', () => {
    expect(answerShare(estimate, { type: 'estimate', value: 42 })).toBe(1)
    expect(answerShare(estimate, { type: 'estimate', value: 44 })).toBe(1)
    expect(answerShare(estimate, { type: 'estimate', value: 40 })).toBe(1)
    expect(answerShare(estimate, { type: 'estimate', value: 49 })).toBeCloseTo(0.5)
    expect(answerShare(estimate, { type: 'estimate', value: 35 })).toBeCloseTo(0.5)
    expect(answerShare(estimate, { type: 'estimate', value: 54 })).toBe(0)
    expect(answerShare(estimate, { type: 'estimate', value: 99 })).toBe(0)
  })

  it('answers of the wrong type score 0', () => {
    expect(answerShare(single, { type: 'truefalse', value: true })).toBe(0)
  })
})

describe('timeFactor & scoreAnswer', () => {
  it('falls linearly from 1.0 to 0.5 over the time limit', () => {
    expect(timeFactor(0, 20_000)).toBe(1)
    expect(timeFactor(10_000, 20_000)).toBe(0.75)
    expect(timeFactor(20_000, 20_000)).toBe(0.5)
    expect(timeFactor(30_000, 20_000)).toBe(0.5)
    expect(timeFactor(-5, 20_000)).toBe(1)
  })

  it('combines base points, share and time', () => {
    expect(scoreAnswer(single, { type: 'single', id: 'a' }, 0)).toEqual({ share: 1, points: 1000 })
    expect(scoreAnswer(single, { type: 'single', id: 'a' }, 10_000)).toEqual({ share: 1, points: 750 })
    expect(scoreAnswer(multiple, { type: 'multiple', ids: ['a'] }, 0)).toEqual({ share: 0.5, points: 500 })
    expect(scoreAnswer({ ...single, points: 0 }, { type: 'single', id: 'a' }, 0).points).toBe(0)
  })
})
