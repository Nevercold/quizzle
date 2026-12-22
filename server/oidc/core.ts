import { z } from 'zod'

// Pure rules for the teacher login via OpenID Connect (Pocket ID). Not to be confused with server/oauth/,
// where Quizzle itself is the authorization server for MCP clients.

export const OIDC_SCOPES = ['openid', 'profile', 'email', 'groups']
/** Members of this group (claim `groups`) are Quizzle admins. */
export const OIDC_ADMIN_GROUP = 'admin'

const claimsSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().trim().toLowerCase().pipe(z.email().max(200)),
  email_verified: z.unknown(),
  name: z.string().trim().optional(),
  preferred_username: z.string().trim().optional(),
  // Anything but a list of strings means "no groups", never admin
  groups: z.array(z.string()).catch([]),
})

export interface OidcIdentity {
  subject: string
  email: string
  emailVerified: boolean
  name: string
  isAdmin: boolean
}

/** Maps the userinfo claims to a Quizzle identity. Null if `sub` or a valid email is missing. */
export function parseOidcClaims(raw: unknown): OidcIdentity | null {
  const parsed = claimsSchema.safeParse(raw)
  if (!parsed.success) return null
  const c = parsed.data
  return {
    subject: c.sub,
    email: c.email,
    emailVerified: c.email_verified === true,
    name: (c.name || c.preferred_username || c.email).slice(0, 100),
    isAdmin: c.groups.includes(OIDC_ADMIN_GROUP),
  }
}

/** Only paths on this server are allowed as target after the login (no open redirect). */
export function safeRedirectPath(value: unknown, fallback = '/quizzes'): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback
  try {
    // The URL parser also catches `//host`, `/\host` and embedded tabs/newlines
    return new URL(value, 'http://self.invalid').origin === 'http://self.invalid' ? value : fallback
  }
  catch {
    return fallback
  }
}
