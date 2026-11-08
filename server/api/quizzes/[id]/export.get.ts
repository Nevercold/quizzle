import type { QuizExport } from '../../../../shared/utils/quiz'

export default defineEventHandler(async (event) => {
  await requireTeacher(event)
  const row = await requireQuizRow(getRouterParam(event, 'id')!)

  const data: QuizExport = {
    format: QUIZ_EXPORT_FORMAT,
    version: QUIZ_EXPORT_VERSION,
    quiz: toPortableQuiz(await loadQuiz(row)),
  }

  const fileName = `${row.title.replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim().replace(/\s+/g, '-') || 'quiz'}.quizzle.json`
  setResponseHeaders(event, {
    'content-type': 'application/json; charset=utf-8',
    'content-disposition': `attachment; filename="quiz.quizzle.json"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
  })
  return JSON.stringify(data, null, 2)
})
