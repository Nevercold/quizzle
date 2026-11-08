import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { z } from 'zod'
import type { Question, Quiz } from '../../shared/utils/quiz'
import type { PublicUser } from '../utils/auth'
import { quizSchemaGuide } from './schema-guide'

/** Max. questions an agent may send in a single call (see PLAN.md). */
export const MCP_MAX_QUESTIONS_PER_CALL = 50

const INSTRUCTIONS = `Quizzle is a live quiz tool for classrooms (projector + students' phones).
You act on behalf of one teacher. You can read all quizzes, but only change the teacher's own quizzes.
Everything you create or change is saved as a draft ("Entwurf"): the teacher reviews it in the editor
before it can be played. Read the resource quiz://schema before creating questions.
Write quiz content in the language the teacher uses (usually German).`

const quizIdArg = z.string().describe('Quiz id (from list_quizzes / create_quiz)')
const questionsArg = z.array(questionSchema).min(1).max(MCP_MAX_QUESTIONS_PER_CALL)
  .describe(`Questions (max. ${MCP_MAX_QUESTIONS_PER_CALL} per call). See resource quiz://schema.`)

function ok(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
}

function fail(err: unknown): CallToolResult {
  const text = err instanceof z.ZodError
    ? `Ungültige Daten:\n${z.prettifyError(err)}`
    : (err as { message?: string })?.message || 'Unbekannter Fehler'
  return { isError: true, content: [{ type: 'text', text }] }
}

/** Wraps a handler so thrown errors (403, 404, validation …) become readable tool errors. */
function tool<A>(fn: (args: A) => Promise<unknown>) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      return ok(await fn(args))
    }
    catch (err) {
      return fail(err)
    }
  }
}

/** Builds a server bound to one teacher. Stateless: one instance per HTTP request. */
export function createQuizzleMcpServer(user: PublicUser, origin: string) {
  const server = new McpServer(
    { name: 'quizzle', version: '1.0.0' },
    { instructions: INSTRUCTIONS },
  )
  const editorUrl = (id: string) => `${origin}/quizzes/${id}`

  /** Loads an own quiz, applies a change and saves it as draft. */
  async function changeOwnQuiz(quizId: string, change: (quiz: Quiz) => void, reassign?: Set<string>) {
    const row = await requireQuizRow(quizId)
    assertQuizOwner(row, user.id)
    const quiz = await loadQuiz(row)
    change(quiz)
    const parsed = quizSchema.parse({ ...quiz, status: 'draft' })
    const saved = await updateQuiz(row.id, parsed, 'mcp', reassign)
    const result = await loadQuiz(saved)
    return { id: saved.id, status: saved.status, editorUrl: editorUrl(saved.id), questions: result.questions }
  }

  function findQuestionIndex(quiz: Quiz, questionId: string) {
    const index = quiz.questions.findIndex(q => q.id === questionId)
    if (index < 0) throw createError({ statusCode: 404, message: `Frage ${questionId} nicht gefunden` })
    return index
  }

  // --- read ---

  server.registerTool('list_quizzes', {
    title: 'Quizze auflisten',
    description: 'Lists quizzes. scope "mine" (default) = the teacher\'s own, "all" = all teachers. Optional text search.',
    inputSchema: {
      scope: z.enum(['mine', 'all']).default('mine'),
      search: z.string().max(100).optional().describe('Case-insensitive search in title, description and tags'),
    },
    annotations: { readOnlyHint: true },
  }, tool(async ({ scope, search }) => {
    const term = search?.trim().toLowerCase()
    const rows = await listQuizzes(user.id, scope)
    return rows
      .filter(r => !term || r.title.toLowerCase().includes(term) || r.description?.toLowerCase().includes(term) || r.tags.some(t => t.toLowerCase().includes(term)))
      .map(({ authorId: _, ...r }) => r)
  }))

  server.registerTool('get_quiz', {
    title: 'Quiz lesen',
    description: 'Returns a quiz with all questions including question/option ids (needed for update_question etc.).',
    inputSchema: { quizId: quizIdArg },
    annotations: { readOnlyHint: true },
  }, tool(async ({ quizId }) => {
    const row = await requireQuizRow(quizId)
    return { id: row.id, isOwner: row.authorId === user.id, createdVia: row.createdVia, editorUrl: editorUrl(row.id), quiz: await loadQuiz(row) }
  }))

  // --- create / change (always saved as draft) ---

  server.registerTool('create_quiz', {
    title: 'Quiz erstellen',
    description: 'Creates a new quiz as draft for the teacher. Returns its id and the editor URL for review.',
    inputSchema: {
      title: z.string().min(1).max(120),
      description: z.string().max(500).optional(),
      tags: z.array(z.string().min(1).max(30)).max(10).optional().describe('e.g. ["LF8", "SQL"]'),
      questions: questionsArg,
    },
  }, tool(async ({ title, description, tags, questions }) => {
    const quiz = quizSchema.parse({ title, description, tags, questions, status: 'draft' })
    const row = await createQuiz(user.id, quiz, 'mcp')
    return { id: row.id, status: row.status, questionCount: quiz.questions.length, editorUrl: editorUrl(row.id) }
  }))

  server.registerTool('update_quiz', {
    title: 'Quiz-Details ändern',
    description: 'Changes title, description and/or tags of an own quiz. Sets it back to draft.',
    inputSchema: {
      quizId: quizIdArg,
      title: z.string().min(1).max(120).optional(),
      description: z.string().max(500).nullable().optional(),
      tags: z.array(z.string().min(1).max(30)).max(10).optional(),
    },
  }, tool(async ({ quizId, title, description, tags }) => {
    const { questions: _, ...result } = await changeOwnQuiz(quizId, (quiz) => {
      if (title !== undefined) quiz.title = title
      if (description !== undefined) quiz.description = description
      if (tags !== undefined) quiz.tags = tags
    })
    return result
  }))

  server.registerTool('add_questions', {
    title: 'Fragen hinzufügen',
    description: 'Adds questions to an own quiz (at the end, or at a 0-based position). Sets it back to draft.',
    inputSchema: {
      quizId: quizIdArg,
      questions: questionsArg,
      position: z.int().min(0).optional().describe('Insert before this 0-based index; default: append'),
    },
  }, tool(async ({ quizId, questions, position }) => {
    const added = questions.map(stripQuestionIds)
    const result = await changeOwnQuiz(quizId, (quiz) => {
      quiz.questions.splice(position ?? quiz.questions.length, 0, ...added)
    })
    return { ...result, questions: result.questions.map(q => ({ id: q.id, type: q.type, text: q.text })) }
  }))

  server.registerTool('update_question', {
    title: 'Frage ersetzen',
    description: 'Replaces one question of an own quiz completely (the question id stays). Sets the quiz back to draft.',
    inputSchema: {
      quizId: quizIdArg,
      questionId: z.string(),
      question: questionSchema,
    },
  }, tool(async ({ quizId, questionId, question }) => {
    const result = await changeOwnQuiz(quizId, (quiz) => {
      const index = findQuestionIndex(quiz, questionId)
      quiz.questions[index] = { ...question, id: questionId } as Question
    }, new Set([questionId]))
    return { ...result, questions: undefined, question: result.questions.find(q => q.id === questionId) }
  }))

  server.registerTool('delete_question', {
    title: 'Frage löschen',
    description: 'Deletes one question of an own quiz. Sets the quiz back to draft.',
    inputSchema: { quizId: quizIdArg, questionId: z.string() },
    annotations: { destructiveHint: true },
  }, tool(async ({ quizId, questionId }) => {
    const { questions, ...result } = await changeOwnQuiz(quizId, (quiz) => {
      quiz.questions.splice(findQuestionIndex(quiz, questionId), 1)
    })
    return { ...result, questionCount: questions.length }
  }))

  server.registerTool('reorder_questions', {
    title: 'Fragen sortieren',
    description: 'Sets the order of all questions of an own quiz. questionIds must contain every question id exactly once.',
    inputSchema: { quizId: quizIdArg, questionIds: z.array(z.string()).min(1) },
  }, tool(async ({ quizId, questionIds }) => {
    const result = await changeOwnQuiz(quizId, (quiz) => {
      const current = quiz.questions.map(q => q.id)
      const sameSet = questionIds.length === current.length && new Set(questionIds).size === current.length
        && questionIds.every(id => current.includes(id))
      if (!sameSet) throw createError({ statusCode: 400, message: 'questionIds muss jede Frage-ID des Quiz genau einmal enthalten.' })
      quiz.questions.sort((a, b) => questionIds.indexOf(a.id!) - questionIds.indexOf(b.id!))
    })
    return { ...result, questions: result.questions.map(q => ({ id: q.id, text: q.text })) }
  }))

  server.registerTool('duplicate_quiz', {
    title: 'Quiz duplizieren',
    description: 'Copies any quiz (also from other teachers) into a new draft owned by the teacher, e.g. to create a variant.',
    inputSchema: { quizId: quizIdArg, title: z.string().min(1).max(120).optional() },
  }, tool(async ({ quizId, title }) => {
    const source = await loadQuiz(await requireQuizRow(quizId))
    const quiz = { ...source, title: title ?? `Kopie von ${source.title}`.slice(0, 120), status: 'draft' as const }
    const row = await createQuiz(user.id, quiz, 'mcp')
    return { id: row.id, status: row.status, editorUrl: editorUrl(row.id) }
  }))

  server.registerTool('upload_image', {
    title: 'Bild hochladen',
    description: 'Uploads an image (public http(s) URL or base64) and returns an imageId to use in a question. '
      + 'JPG, PNG, WebP, GIF or AVIF, max. 10 MB.',
    inputSchema: {
      url: z.url().optional().describe('Public http(s) image URL'),
      base64: z.string().optional().describe('Image data as base64 (optionally as data: URL)'),
    },
  }, tool(async ({ url, base64 }) => {
    if (!url === !base64) throw createError({ statusCode: 400, message: 'Genau eines von url oder base64 angeben.' })

    let data: Buffer
    if (url) {
      try {
        data = await safeFetchBuffer(url, { maxBytes: MAX_UPLOAD_BYTES, timeoutMs: 10_000, maxRedirects: 3 })
      }
      catch (err) {
        throw createError({ statusCode: 400, message: err instanceof SafeFetchError ? err.message : 'Bild konnte nicht geladen werden.' })
      }
    }
    else {
      data = Buffer.from(base64!.replace(/^data:[^;]+;base64,/, ''), 'base64')
    }

    const image = await storeImage(data, user.id)
    return { imageId: image.id, width: image.width, height: image.height, previewUrl: `${origin}${imageUrl(image.id, 800)}` }
  }))

  server.registerTool('get_session_results', {
    title: 'Ergebnisse gespielter Runden',
    description: 'Anonymous per-question results of games the teacher has played (no student names). '
      + 'Use it to find topics the class struggled with, e.g. to create a follow-up quiz. '
      + 'avgShare = average correctness 0..1, fullyCorrect = share of fully correct answers, '
      + 'counts = picks per answer option id (see get_quiz).',
    inputSchema: {
      quizId: z.string().optional().describe('Only rounds of this quiz'),
      limit: z.int().min(1).max(20).default(5),
    },
    annotations: { readOnlyHint: true },
  }, tool(async ({ quizId, limit }) => {
    const s = tables.gameSessions
    const rows = await useDb().select().from(s)
      .where(and(eq(s.hostId, user.id), isNotNull(s.summary), quizId ? eq(s.quizId, quizId) : undefined))
      .orderBy(desc(s.startedAt))
      .limit(limit)
    return rows.map(r => ({
      sessionId: r.id,
      quizId: r.quizId,
      quizTitle: r.quizTitle,
      startedAt: r.startedAt,
      endedAt: r.endedAt,
      playerCount: r.playerCount,
      questions: r.summary,
    }))
  }))

  // --- resource & prompt ---

  server.registerResource('quiz-schema', 'quiz://schema', {
    title: 'Quiz-Format',
    description: 'How quizzes and the five question types are structured, with examples and the JSON schema.',
    mimeType: 'text/markdown',
  }, async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: quizSchemaGuide() }] }))

  server.registerPrompt('create_quiz_for_topic', {
    title: 'Quiz zu einem Thema erstellen',
    description: 'Guides the agent to create a good classroom quiz on a topic.',
    argsSchema: {
      topic: z.string().describe('Topic, e.g. "SQL JOINs" or "HTTP status codes"'),
      subject: z.string().optional().describe('Class/learning field, e.g. "LF8 Datenbanken"'),
      questionCount: z.string().optional().describe('Number of questions (default 10)'),
      difficulty: z.string().optional().describe('e.g. "Einstieg", "mittel", "Prüfungsniveau"'),
    },
  }, ({ topic, subject, questionCount, difficulty }) => ({
    messages: [{
      role: 'user',
      content: {
        type: 'text',
        text: [
          `Erstelle mit dem Tool create_quiz ein Quiz zum Thema „${topic}“${subject ? ` für ${subject}` : ''}.`,
          `Anzahl Fragen: ${questionCount || '10'}. Schwierigkeit: ${difficulty || 'mittel'}.`,
          '',
          'Lies vorher die Ressource quiz://schema. Beachte:',
          '- Mische die Fragetypen sinnvoll (single, multiple, truefalse, order, estimate).',
          '- Falsche Antworten müssen plausibel sein (typische Denkfehler), nicht offensichtlich falsch.',
          '- Fragen kurz und eindeutig formulieren; am Beamer muss man sie schnell erfassen können.',
          '- Code (z. B. SQL, HTML, JavaScript) gehört in das Feld "code" mit passendem "codeLang", nicht in den Fragetext.',
          '- Zeitlimit passend zur Lesezeit: 20 s für kurze Fragen, 30–60 s bei Code oder Reihenfolge.',
          '- Prüfe jede richtige Antwort sorgfältig. Die Lehrkraft prüft den Entwurf danach im Editor.',
          '- Gib am Ende den Link zum Editor (editorUrl) aus.',
        ].join('\n'),
      },
    }],
  }))

  return server
}
