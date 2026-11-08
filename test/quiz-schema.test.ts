import { describe, expect, it } from 'vitest'
import { newQuestion, questionSchema, QUESTION_TYPES, quizExportSchema, quizSchema, toPortableQuiz } from '../shared/utils/quiz'
import type { Question } from '../shared/utils/quiz'

const base = { text: 'Frage?', timeLimitSec: 20, points: 1000 }

describe('questionSchema', () => {
  it('accepts a valid question of every type', () => {
    const valid: Question[] = [
      { ...base, type: 'single', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: false }] },
      { ...base, type: 'multiple', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: true }] },
      { ...base, type: 'truefalse', correct: false },
      { ...base, type: 'order', items: [{ text: 'SELECT' }, { text: 'FROM' }, { text: 'WHERE' }] },
      { ...base, type: 'estimate', estimate: { min: 0, max: 100, step: 1, correct: 42, tolerance: 5, zeroDistance: 20 } },
    ]
    for (const q of valid) expect(questionSchema.safeParse(q).success, q.type).toBe(true)
  })

  it('requires exactly one correct answer for single choice', () => {
    const q = { ...base, type: 'single', options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: true }] }
    expect(questionSchema.safeParse(q).success).toBe(false)
  })

  it('requires at least one correct answer for multiple choice', () => {
    const q = { ...base, type: 'multiple', options: [{ text: 'A', isCorrect: false }, { text: 'B', isCorrect: false }] }
    expect(questionSchema.safeParse(q).success).toBe(false)
  })

  it('limits choice questions to 4 options', () => {
    const options = Array.from({ length: 5 }, (_, i) => ({ text: `${i}`, isCorrect: i === 0 }))
    expect(questionSchema.safeParse({ ...base, type: 'single', options }).success).toBe(false)
  })

  it('rejects estimate configs with the correct value out of range or min >= max', () => {
    const q = (estimate: object) => ({ ...base, type: 'estimate', estimate })
    expect(questionSchema.safeParse(q({ min: 0, max: 10, step: 1, correct: 11, tolerance: 0, zeroDistance: 2 })).success).toBe(false)
    expect(questionSchema.safeParse(q({ min: 10, max: 10, step: 1, correct: 10, tolerance: 0, zeroDistance: 2 })).success).toBe(false)
    expect(questionSchema.safeParse(q({ min: 0, max: 10, step: 0, correct: 5, tolerance: 0, zeroDistance: 2 })).success).toBe(false)
    // zeroDistance must be larger than the tolerance
    expect(questionSchema.safeParse(q({ min: 0, max: 10, step: 1, correct: 5, tolerance: 2, zeroDistance: 2 })).success).toBe(false)
    expect(questionSchema.safeParse(q({ min: 0, max: 10, step: 1, correct: 5, tolerance: 0 })).success).toBe(false)
  })

  it('rejects empty question text and unknown types', () => {
    expect(questionSchema.safeParse({ ...base, text: '  ', type: 'truefalse', correct: true }).success).toBe(false)
    expect(questionSchema.safeParse({ ...base, type: 'freetext' }).success).toBe(false)
  })
})

describe('error messages', () => {
  it('uses German default messages (zod locale)', () => {
    const result = questionSchema.safeParse({ type: 'single' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toMatch(/^Ungültige Eingabe/)
  })
})

describe('newQuestion', () => {
  it('creates defaults that only miss texts', () => {
    for (const type of QUESTION_TYPES) {
      const q = newQuestion(type)
      expect(q.type).toBe(type)
      // Fill in texts, the rest of the defaults must already be valid
      const filled = JSON.parse(JSON.stringify(q).replaceAll('"text":""', '"text":"x"'))
      expect(questionSchema.safeParse(filled).success, type).toBe(true)
    }
  })
})

describe('quizSchema & export', () => {
  it('applies defaults', () => {
    const quiz = quizSchema.parse({ title: 'Test' })
    expect(quiz).toMatchObject({ tags: [], status: 'ready', questions: [] })
  })

  it('strips ids and images for export, and the result is importable', () => {
    const quiz = quizSchema.parse({
      title: 'SQL',
      questions: [{ ...base, id: 'q1', imageId: 'abc', type: 'single', options: [{ id: 'o1', text: 'A', isCorrect: true }, { id: 'o2', text: 'B', isCorrect: false }] }],
    })
    const portable = toPortableQuiz(quiz)
    const q = portable.questions[0]!
    expect(q.id).toBeUndefined()
    expect(q.imageId).toBeNull()
    expect(q.type === 'single' && q.options.every(o => o.id === undefined)).toBe(true)
    expect(quizExportSchema.safeParse({ format: 'quizzle', version: 1, quiz: portable }).success).toBe(true)
  })

  it('rejects files that are not quizzle exports', () => {
    expect(quizExportSchema.safeParse({ format: 'kahoot', version: 1, quiz: { title: 'x' } }).success).toBe(false)
    expect(quizExportSchema.safeParse({ format: 'quizzle', version: 2, quiz: { title: 'x' } }).success).toBe(false)
  })
})
