import { and, desc, eq, isNull } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  const me = await requireTeacher(event)
  const t = tables.apiTokens

  return await useDb()
    .select({ id: t.id, name: t.name, prefix: t.prefix, lastUsedAt: t.lastUsedAt, expiresAt: t.expiresAt, createdAt: t.createdAt })
    .from(t)
    .where(and(eq(t.userId, me.id), isNull(t.revokedAt)))
    .orderBy(desc(t.createdAt))
})
