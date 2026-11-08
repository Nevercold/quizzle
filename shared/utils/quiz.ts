import { z } from 'zod'

// Single source of truth for quiz content: used by the editor form, the REST API,
// JSON import/export and (phase 3) the MCP server.

export const QUESTION_TYPES = ['single', 'multiple', 'truefalse', 'order', 'estimate'] as const
export type QuestionType = typeof QUESTION_TYPES[number]

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single: 'Single Choice',
  multiple: 'Multiple Choice',
  truefalse: 'Wahr/Falsch',
  order: 'Reihenfolge',
  estimate: 'Schätzfrage',
}

export const CODE_LANGUAGES = ['sql', 'html', 'css', 'javascript', 'typescript', 'json', 'php', 'python', 'bash', 'plaintext'] as const

export const QUIZ_STATUSES = ['draft', 'ready'] as const
export type QuizStatus = typeof QUIZ_STATUSES[number]

export const CREATED_VIA = ['editor', 'import', 'mcp'] as const
export type CreatedVia = typeof CREATED_VIA[number]

/** Max. answer tiles for choice questions: one per answer shape (▲ ◆ ● ■). */
export const MAX_CHOICE_OPTIONS = 4
export const MAX_ORDER_ITEMS = 6
export const MAX_QUESTIONS = 100

const optionalId = z.string().max(64).optional()

const optionSchema = z.object({
  id: optionalId,
  text: z.string().trim().min(1, 'Antworttext fehlt').max(120, 'Maximal 120 Zeichen'),
  isCorrect: z.boolean(),
})

const orderItemSchema = z.object({
  id: optionalId,
  text: z.string().trim().min(1, 'Text fehlt').max(120, 'Maximal 120 Zeichen'),
})

const baseQuestion = {
  id: optionalId,
  text: z.string().trim().min(1, 'Fragetext fehlt').max(500, 'Maximal 500 Zeichen'),
  code: z.string().max(5000, 'Maximal 5000 Zeichen').nullish(),
  codeLang: z.enum(CODE_LANGUAGES).nullish(),
  imageId: z.string().max(64).nullish(),
  timeLimitSec: z.int({ error: 'Ganze Zahl angeben' }).min(5, 'Mindestens 5 Sekunden').max(240, 'Maximal 240 Sekunden'),
  points: z.int({ error: 'Ganze Zahl angeben' }).min(0, 'Nicht negativ').max(2000, 'Maximal 2000 Punkte'),
}

const choiceOptions = z.array(optionSchema)
  .min(2, 'Mindestens 2 Antworten')
  .max(MAX_CHOICE_OPTIONS, `Maximal ${MAX_CHOICE_OPTIONS} Antworten`)

export const singleQuestionSchema = z.object({
  ...baseQuestion,
  type: z.literal('single'),
  options: choiceOptions.refine(o => o.filter(x => x.isCorrect).length === 1, 'Genau eine Antwort muss richtig sein'),
})

export const multipleQuestionSchema = z.object({
  ...baseQuestion,
  type: z.literal('multiple'),
  options: choiceOptions.refine(o => o.some(x => x.isCorrect), 'Mindestens eine Antwort muss richtig sein'),
})

export const trueFalseQuestionSchema = z.object({
  ...baseQuestion,
  type: z.literal('truefalse'),
  correct: z.boolean(),
})

export const orderQuestionSchema = z.object({
  ...baseQuestion,
  type: z.literal('order'),
  /** Items in the correct order. */
  items: z.array(orderItemSchema).min(2, 'Mindestens 2 Elemente').max(MAX_ORDER_ITEMS, `Maximal ${MAX_ORDER_ITEMS} Elemente`),
})

export const estimateConfigSchema = z.object({
  min: z.number({ error: 'Zahl angeben' }),
  max: z.number({ error: 'Zahl angeben' }),
  step: z.number({ error: 'Zahl angeben' }).positive('Schrittweite muss größer als 0 sein'),
  correct: z.number({ error: 'Zahl angeben' }),
  tolerance: z.number({ error: 'Zahl angeben' }).min(0, 'Toleranz darf nicht negativ sein'),
  /** Distance from `correct` at which the score reaches 0 (linear between tolerance and this). */
  zeroDistance: z.number({ error: 'Zahl angeben' }).positive('Muss größer als 0 sein'),
})
  .refine(c => c.zeroDistance > c.tolerance, { message: 'Muss größer als die Toleranz sein', path: ['zeroDistance'] })
  .refine(c => c.min < c.max, { message: 'Minimum muss kleiner als Maximum sein', path: ['max'] })
  .refine(c => c.correct >= c.min && c.correct <= c.max, { message: 'Richtiger Wert muss zwischen Minimum und Maximum liegen', path: ['correct'] })

export const estimateQuestionSchema = z.object({
  ...baseQuestion,
  type: z.literal('estimate'),
  estimate: estimateConfigSchema,
})

export const questionSchema = z.discriminatedUnion('type', [
  singleQuestionSchema,
  multipleQuestionSchema,
  trueFalseQuestionSchema,
  orderQuestionSchema,
  estimateQuestionSchema,
])

export const quizSchema = z.object({
  title: z.string().trim().min(1, 'Titel fehlt').max(120, 'Maximal 120 Zeichen'),
  description: z.string().trim().max(500, 'Maximal 500 Zeichen').nullish(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10, 'Maximal 10 Tags').default([]),
  status: z.enum(QUIZ_STATUSES).default('ready'),
  questions: z.array(questionSchema).max(MAX_QUESTIONS, `Maximal ${MAX_QUESTIONS} Fragen`).default([]),
})

/** Portable export format. Images aren't included (they live on the instance). */
export const QUIZ_EXPORT_FORMAT = 'quizzle'
export const QUIZ_EXPORT_VERSION = 1

export const quizExportSchema = z.object({
  format: z.literal(QUIZ_EXPORT_FORMAT, 'Keine Quizzle-Datei'),
  version: z.literal(QUIZ_EXPORT_VERSION, 'Unbekannte Dateiversion'),
  quiz: quizSchema,
})

export type QuestionInput = z.input<typeof questionSchema>
export type Question = z.output<typeof questionSchema>
export type QuizInput = z.input<typeof quizSchema>
export type Quiz = z.output<typeof quizSchema>
export type QuizExport = z.output<typeof quizExportSchema>

/** Response of GET /api/quizzes/:id */
export interface QuizDetail {
  id: string
  isOwner: boolean
  authorName: string
  createdVia: CreatedVia
  updatedAt: string
  quiz: Quiz
}

/** Default values for a new question of the given type (used by the editor). */
export function newQuestion(type: QuestionType): Question {
  const base = { text: '', code: null, codeLang: null, imageId: null, timeLimitSec: 20, points: 1000 }
  switch (type) {
    case 'single':
    case 'multiple':
      return { ...base, type, options: [
        { text: '', isCorrect: true },
        { text: '', isCorrect: false },
        { text: '', isCorrect: false },
        { text: '', isCorrect: false },
      ] }
    case 'truefalse':
      return { ...base, type, correct: true }
    case 'order':
      return { ...base, type, items: [{ text: '' }, { text: '' }, { text: '' }] }
    case 'estimate':
      return { ...base, type, estimate: { min: 0, max: 100, step: 1, correct: 50, tolerance: 0, zeroDistance: 10 } }
  }
}

/** Removes question/option ids, e.g. when copying questions into another quiz. */
export function stripQuestionIds(q: Question): Question {
  const { id: _, ...rest } = q
  if (rest.type === 'single' || rest.type === 'multiple') return { ...rest, options: rest.options.map(({ id: _o, ...o }) => o) }
  if (rest.type === 'order') return { ...rest, items: rest.items.map(({ id: _i, ...i }) => i) }
  return rest
}

/** Strips instance-specific data (ids, images) for export. */
export function toPortableQuiz(quiz: Quiz): Quiz {
  return { ...quiz, questions: quiz.questions.map(q => ({ ...stripQuestionIds(q), imageId: null })) }
}
