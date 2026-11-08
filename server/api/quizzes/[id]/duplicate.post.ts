// Any teacher may duplicate any quiz; the copy belongs to them.
export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const source = await requireQuizRow(getRouterParam(event, 'id')!)
  const quiz = await loadQuiz(source)

  const title = `Kopie von ${quiz.title}`.slice(0, 120)
  // Images stay shared (same instance), only ids of questions/options are new
  const row = await createQuiz(me.id, { ...quiz, title }, 'editor')
  setResponseStatus(event, 201)
  return { id: row.id }
})
