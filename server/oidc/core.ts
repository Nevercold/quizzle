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
  // Optional extra: an unusable picture must not block the login. Short, because it is part of the session cookie
  picture: z.url({ protocol: /^https?$/ }).max(300).optional().catch(undefined),
  // Anything but a list of strings means "no groups", never admin
  groups: z.array(z.string()).catch([]),
})

export interface OidcIdentity {
  subject: string
  email: string
  emailVerified: boolean
  name: string
  picture: string | null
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
    picture: c.picture ?? null,
    isAdmin: c.groups.includes(OIDC_ADMIN_GROUP),
  }
}

// The ID token is kept in the encrypted session cookie for the logout. Browsers reject cookies over 4 KB, so an
// unusually long token (many groups) is dropped; the provider then asks for confirmation when logging out.
const MAX_ID_TOKEN_LENGTH = 2000

export function storableIdToken(token: string | undefined): string | undefined {
  return token && token.length <= MAX_ID_TOKEN_LENGTH ? token : undefined
}

/** RP-initiated logout URL, or null if the provider doesn't support it. */
export function buildLogoutUrl(endpoint: string | undefined, opts: { clientId: string, idToken?: string, returnTo: string }): string | null {
  if (!endpoint) return null
  const url = new URL(endpoint)
  if (opts.idToken) url.searchParams.set('id_token_hint', opts.idToken)
  url.searchParams.set('client_id', opts.clientId)
  url.searchParams.set('post_logout_redirect_uri', opts.returnTo)
  return url.href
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
