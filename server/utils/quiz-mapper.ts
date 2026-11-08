import type { AnswerOptionRow, QuestionConfig, QuestionRow } from '../db/schema'
import type { CreatedVia, Question } from '../../shared/utils/quiz'

// Pure conversion between DB rows and the shared quiz schema (no DB access, unit-tested).

type QuestionInsert = Omit<QuestionRow, 'id' | 'createdVia'> & { id?: string, createdVia: CreatedVia }
type OptionInsert = Omit<AnswerOptionRow, 'id' | 'questionId'> & { id?: string }

export function rowsToQuestion(row: QuestionRow, options: AnswerOptionRow[]): Question {
  const base = {
    id: row.id,
    text: row.text,
    code: row.code,
    codeLang: row.codeLang,
    imageId: row.imageId,
    timeLimitSec: row.timeLimitSec,
    points: row.points,
  }
  const sorted = [...options].sort((a, b) => a.position - b.position)

  switch (row.type) {
    case 'single':
    case 'multiple':
      return { ...base, type: row.type, options: sorted.map(o => ({ id: o.id, text: o.text, isCorrect: o.isCorrect })) }
    case 'order':
      return { ...base, type: 'order', items: sorted.map(o => ({ id: o.id, text: o.text })) }
    case 'truefalse':
      return { ...base, type: 'truefalse', correct: (row.config as { correct: boolean }).correct }
    case 'estimate':
      return { ...base, type: 'estimate', estimate: row.config as Extract<Question, { type: 'estimate' }>['estimate'] }
  }
}

export function questionToRows(q: Question, quizId: string, position: number, createdVia: CreatedVia) {
  let config: QuestionConfig = null
  let options: OptionInsert[] = []

  switch (q.type) {
    case 'single':
    case 'multiple':
      options = q.options.map((o, i) => ({ id: o.id, position: i, text: o.text, isCorrect: o.isCorrect }))
      break
    case 'order':
      options = q.items.map((item, i) => ({ id: item.id, position: i, text: item.text, isCorrect: false }))
      break
    case 'truefalse':
      config = { correct: q.correct }
      break
    case 'estimate':
      config = q.estimate
      break
  }

  const question: QuestionInsert = {
    id: q.id,
    quizId,
    position,
    type: q.type,
    text: q.text,
    code: q.code?.trim() ? q.code : null,
    codeLang: q.code?.trim() ? (q.codeLang ?? 'plaintext') : null,
    imageId: q.imageId ?? null,
    timeLimitSec: q.timeLimitSec,
    points: q.points,
    config,
    createdVia,
  }
  return { question, options }
}
