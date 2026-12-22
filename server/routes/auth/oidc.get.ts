// Explicit import: nuxt-auth-utils types its OAuth handlers against nuxt/server, not against the auto-imported h3
import { defineEventHandler, deleteCookie, getCookie, getQuery, getRequestIP, sendRedirect, setCookie } from 'nuxt/server'
import { OIDC_SCOPES, parseOidcClaims, safeRedirectPath, storableIdToken } from '../../oidc/core'

const REDIRECT_COOKIE = 'quizzle-login-redirect'

// Handles both steps: start (redirect to the provider) and callback. State, PKCE and nonce are checked by
// nuxt-auth-utils. Configured via NUXT_OAUTH_OIDC_*.
const oidcHandler = defineOAuthOidcEventHandler({
  config: { scope: [...OIDC_SCOPES] },
  async onSuccess(event, { user: claims, tokens }) {
    const identity = parseOidcClaims(claims)
    if (!identity) throw new OidcLoginError('claims')
    const user = await upsertOidcUser(identity)

    // `secure` never reaches the client
    await replaceUserSession(event, {
      user: toSessionUser(user), loggedInAt: Date.now(), secure: { idToken: storableIdToken(tokens.id_token) },
    })
    const target = safeRedirectPath(getCookie(event, REDIRECT_COOKIE))
    deleteCookie(event, REDIRECT_COOKIE, { path: '/auth' })
    return sendRedirect(event, target)
  },
})

export default defineEventHandler(async (event) => {
  // This is a page navigation, so every error goes back to the login page instead of showing raw JSON
  const fail = (code: OidcLoginErrorCode) => sendRedirect(event, `/login?error=${code}`)

  // Generous: a whole school shares one IP, and one login takes two requests
  if (!hitRateLimit(`oidc:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`, 300, 15 * 60 * 1000)) return fail('rate')

  const query = getQuery(event)
  if (query.error) return fail(query.error === 'access_denied' ? 'denied' : 'failed')
  if (!query.code) {
    setCookie(event, REDIRECT_COOKIE, safeRedirectPath(query.redirect), {
      httpOnly: true, sameSite: 'lax', secure: !import.meta.dev, maxAge: 10 * 60, path: '/auth',
    })
  }

  try {
    return await oidcHandler(event)
  }
  catch (err) {
    if (err instanceof OidcLoginError) return fail(err.code)
    // Message only: error objects of failed token requests can contain the client secret
    console.error('[oidc] login failed:', err instanceof Error ? err.message : 'unknown error')
    return fail('failed')
  }
})
