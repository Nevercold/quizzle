import { z } from 'zod'

const querySchema = z.object({ scope: z.enum(['mine', 'all']).default('mine') })

export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const { scope } = await getValidatedQuery(event, querySchema.parse)
  return await listQuizzes(me.id, scope)
})
