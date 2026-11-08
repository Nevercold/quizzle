import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { CODE_LANGUAGES, CREATED_VIA, QUESTION_TYPES, QUIZ_STATUSES } from '../../shared/utils/quiz'
import type { z } from 'zod'
import type { estimateConfigSchema } from '../../shared/utils/quiz'

type EstimateConfig = z.output<typeof estimateConfigSchema>

const id = () => text().primaryKey().$defaultFn(() => crypto.randomUUID())
const createdAt = () => integer({ mode: 'timestamp' }).notNull().$defaultFn(() => new Date())

export const users = sqliteTable('user', {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  // null until the invite link has been redeemed
  passwordHash: text(),
  isAdmin: integer({ mode: 'boolean' }).notNull().default(false),
  active: integer({ mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
})

export const invites = sqliteTable('invite', {
  // SHA-256 of the token; the plain token only exists in the link
  tokenHash: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer({ mode: 'timestamp' }).notNull(),
  usedAt: integer({ mode: 'timestamp' }),
  createdAt: createdAt(),
})

/**
 * API tokens for the MCP server. Only SHA-256 hashes are stored.
 * `manual`: created in the settings. `oauth`: issued by the OAuth flow; then `expiresAt` is the
 * short access-token lifetime and the refresh token (rotated on use) keeps the connection alive.
 */
export const apiTokens = sqliteTable('api_token', {
  id: id(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  // First characters of the token, shown in the UI to tell tokens apart
  prefix: text().notNull(),
  tokenHash: text().notNull().unique(),
  lastUsedAt: integer({ mode: 'timestamp' }),
  expiresAt: integer({ mode: 'timestamp' }).notNull(),
  revokedAt: integer({ mode: 'timestamp' }),
  createdAt: createdAt(),
  source: text({ enum: ['manual', 'oauth'] }).notNull().default('manual'),
  oauthClientId: text(),
  refreshTokenHash: text().unique(),
  refreshExpiresAt: integer({ mode: 'timestamp' }),
}, t => [index('api_token_user_idx').on(t.userId)])

/** OAuth clients registered via Dynamic Client Registration (CIMD clients are not stored). */
export const oauthClients = sqliteTable('oauth_client', {
  id: text().primaryKey(),
  name: text().notNull(),
  redirectUris: text({ mode: 'json' }).$type<string[]>().notNull(),
  createdAt: createdAt(),
})

/** Short-lived, single-use authorization codes (PKCE-bound). */
export const oauthCodes = sqliteTable('oauth_code', {
  codeHash: text().primaryKey(),
  clientId: text().notNull(),
  clientName: text().notNull(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  redirectUri: text().notNull(),
  codeChallenge: text().notNull(),
  scope: text().notNull(),
  expiresAt: integer({ mode: 'timestamp' }).notNull(),
})

export const images = sqliteTable('image', {
  // Content hash of the processed image; also the file name prefix in the upload dir
  id: text().primaryKey(),
  width: integer().notNull(),
  height: integer().notNull(),
  uploadedBy: text().notNull().references(() => users.id),
  createdAt: createdAt(),
})

export const quizzes = sqliteTable('quiz', {
  id: id(),
  authorId: text().notNull().references(() => users.id),
  title: text().notNull(),
  description: text(),
  tags: text({ mode: 'json' }).$type<string[]>().notNull().default([]),
  status: text({ enum: QUIZ_STATUSES }).notNull().default('ready'),
  createdVia: text({ enum: CREATED_VIA }).notNull().default('editor'),
  createdAt: createdAt(),
  updatedAt: integer({ mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
}, t => [index('quiz_author_idx').on(t.authorId)])

/** Type-specific settings that don't fit into answer options. */
export type QuestionConfig
  = | { correct: boolean } // truefalse
    | EstimateConfig // estimate
    | null

export const questions = sqliteTable('question', {
  id: id(),
  quizId: text().notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  position: integer().notNull(),
  type: text({ enum: QUESTION_TYPES }).notNull(),
  text: text().notNull(),
  code: text(),
  codeLang: text({ enum: CODE_LANGUAGES }),
  imageId: text().references(() => images.id, { onDelete: 'set null' }),
  timeLimitSec: integer().notNull(),
  points: integer().notNull(),
  config: text({ mode: 'json' }).$type<QuestionConfig>(),
  createdVia: text({ enum: CREATED_VIA }).notNull().default('editor'),
}, t => [index('question_quiz_idx').on(t.quizId, t.position)])

/** Choice answers (single/multiple) and ordering items (position = correct order). */
export const answerOptions = sqliteTable('answer_option', {
  id: id(),
  questionId: text().notNull().references(() => questions.id, { onDelete: 'cascade' }),
  position: integer().notNull(),
  text: text().notNull(),
  isCorrect: integer({ mode: 'boolean' }).notNull().default(false),
}, t => [index('answer_option_question_idx').on(t.questionId, t.position)])

/** Per-question statistics of a finished game (anonymous, no nicknames). */
export interface GameSummaryQuestion {
  index: number
  questionId: string | undefined
  type: (typeof QUESTION_TYPES)[number]
  text: string
  skipped: boolean
  answered: number
  avgShare: number
  fullyCorrect: number
  counts?: Record<string, number>
}

/** A played round. The live state lives in memory; this row keeps the anonymous result. */
export const gameSessions = sqliteTable('game_session', {
  id: id(),
  quizId: text().notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  hostId: text().notNull().references(() => users.id),
  pin: text().notNull(),
  quizTitle: text().notNull(),
  startedAt: createdAt(),
  endedAt: integer({ mode: 'timestamp' }),
  playerCount: integer().notNull().default(0),
  summary: text({ mode: 'json' }).$type<GameSummaryQuestion[]>(),
}, t => [index('game_session_quiz_idx').on(t.quizId)])

export type User = typeof users.$inferSelect
export type QuizRow = typeof quizzes.$inferSelect
export type QuestionRow = typeof questions.$inferSelect
export type AnswerOptionRow = typeof answerOptions.$inferSelect
