import { and, eq, isNull } from 'drizzle-orm'
import type { OidcIdentity } from '../oidc/core'
import type { User } from '../db/schema'

/** Login refused for a known reason; `code` is mapped to a German text on the login page. */
export class OidcLoginError extends Error {
  constructor(public code: OidcLoginErrorCode) {
    super(`OpenID login refused: ${code}`)
  }
}

/**
 * Finds or creates the account for an OpenID identity. Name, email, picture and admin role always follow the provider.
 * Accounts from the time of the password login are taken over once via their email address.
 */
export async function upsertOidcUser(identity: OidcIdentity): Promise<User> {
  const db = useDb()
  const t = tables.users
  const { subject, email, emailVerified, name, picture, isAdmin } = identity

  let existing = await db.select().from(t).where(eq(t.oidcSubject, subject)).get()
  if (!existing) {
    existing = await db.select().from(t).where(and(eq(t.email, email), isNull(t.oidcSubject))).get()
    // Without this check, entering somebody else's address at the provider would hijack their account
    if (existing && !emailVerified) throw new OidcLoginError('unverified')
  }

  if (!existing) {
    return await db.insert(t).values({ oidcSubject: subject, email, name, picture, isAdmin }).returning().get()
  }
  if (!existing.active) throw new OidcLoginError('inactive')
  return (await db.update(t).set({ oidcSubject: subject, email, name, picture, isAdmin }).where(eq(t.id, existing.id)).returning().get())!
}
