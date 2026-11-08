import { describe, expect, it } from 'vitest'
import { questionToRows, rowsToQuestion } from '../server/utils/quiz-mapper'
import type { AnswerOptionRow, QuestionRow } from '../server/db/schema'
import type { Question } from '../shared/utils/quiz'

const base = { id: 'q1', text: 'Frage?', code: null, codeLang: null, imageId: null, timeLimitSec: 20, points: 1000 }

/** Simulates a DB round trip: question -> rows -> question. */
function roundTrip(q: Question): Question {
  const { question, options } = questionToRows(q, 'quiz1', 0, 'editor')
  const row = { ...question, id: question.id ?? 'q1' } as QuestionRow
  const optionRows = options.map((o, i) => ({ ...o, id: o.id ?? `o${i}`, questionId: row.id }) as AnswerOptionRow)
  return rowsToQuestion(row, optionRows.reverse()) // reversed: position must restore the order
}

describe('quiz mapper', () => {
  it('round-trips every question type', () => {
    const questions: Question[] = [
      { ...base, type: 'single', options: [{ id: 'a', text: 'A', isCorrect: false }, { id: 'b', text: 'B', isCorrect: true }] },
      { ...base, type: 'multiple', options: [{ id: 'a', text: 'A', isCorrect: true }, { id: 'b', text: 'B', isCorrect: true }] },
      { ...base, type: 'truefalse', correct: false },
      { ...base, type: 'order', items: [{ id: 'a', text: 'SELECT' }, { id: 'b', text: 'FROM' }, { id: 'c', text: 'WHERE' }] },
      { ...base, type: 'estimate', estimate: { min: 0, max: 1000, step: 10, correct: 420, tolerance: 20, zeroDistance: 100 } },
    ]
    for (const q of questions) expect(roundTrip(q), q.type).toEqual(q)
  })

  it('stores the ordering solution as option positions', () => {
    const { options } = questionToRows({ ...base, type: 'order', items: [{ text: 'X' }, { text: 'Y' }] }, 'quiz1', 3, 'mcp')
    expect(options.map(o => [o.text, o.position])).toEqual([['X', 0], ['Y', 1]])
  })

  it('drops empty code blocks and defaults the language', () => {
    const empty = questionToRows({ ...base, type: 'truefalse', correct: true, code: '   ', codeLang: 'sql' }, 'quiz1', 0, 'editor')
    expect(empty.question).toMatchObject({ code: null, codeLang: null })
    const noLang = questionToRows({ ...base, type: 'truefalse', correct: true, code: 'SELECT 1' }, 'quiz1', 0, 'editor')
    expect(noLang.question).toMatchObject({ code: 'SELECT 1', codeLang: 'plaintext' })
  })
})
