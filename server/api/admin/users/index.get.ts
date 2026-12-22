import { asc } from 'drizzle-orm'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const rows = await useDb().select().from(tables.users).orderBy(asc(tables.users.name))

  // linked: false = old account that hasn't signed in via OpenID yet
  return rows.map(user => ({ ...toPublicUser(user), linked: !!user.oidcSubject }))
})
