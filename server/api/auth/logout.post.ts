import { buildLogoutUrl } from '../../oidc/core'

/** Ends the Quizzle session and returns where the browser goes next: the provider's logout or the login page. */
export default defineEventHandler(async (event) => {
  const session = await getUserSession(event)
  await clearUserSession(event)

  const { clientId, openidConfig, redirectURL } = useRuntimeConfig(event).oauth.oidc
  if (!session.user || !clientId || typeof openidConfig !== 'string') return { redirect: '/login' }

  try {
    const discovery = await $fetch<{ end_session_endpoint?: string }>(openidConfig, { timeout: 3000, retry: 0 })
    const origin = redirectURL ? new URL(redirectURL).origin : oauthIssuer(event)
    const redirect = buildLogoutUrl(discovery.end_session_endpoint, {
      clientId, idToken: session.secure?.idToken, returnTo: `${origin}/login`,
    })
    return { redirect: redirect ?? '/login' }
  }
  catch (err) {
    // The Quizzle session is gone either way, so an unreachable provider must not block the logout
    console.error('[oidc] provider logout skipped:', err instanceof Error ? err.message : 'unknown error')
    return { redirect: '/login' }
  }
})
