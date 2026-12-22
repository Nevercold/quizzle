// Minimal OpenID provider for local development and smoke tests. NEVER use it in production: it signs in
// everybody without asking (and only listens on localhost).
//
//   node scripts/mock-oidc.mjs
//   → NUXT_OAUTH_OIDC_OPENID_CONFIG=http://localhost:3999/.well-known/openid-configuration
//     NUXT_OAUTH_OIDC_CLIENT_ID and _SECRET: any value
//
// Env: PORT (3999), EMAIL, SUB (defaults to EMAIL), NAME, PICTURE, OIDC_GROUPS (comma-separated, default "admin"), UNVERIFIED=1

import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'

const PORT = Number(process.env.PORT ?? 3999)
const EMAIL = process.env.EMAIL ?? 'admin@test.de'
const issuer = `http://localhost:${PORT}`
const { groups, ...profile } = {
  sub: process.env.SUB ?? EMAIL,
  email: EMAIL,
  email_verified: !process.env.UNVERIFIED,
  name: process.env.NAME ?? 'Test Admin',
  picture: process.env.PICTURE ?? `${issuer}/picture.svg`,
  groups: (process.env.OIDC_GROUPS ?? 'admin').split(',').filter(Boolean),
}

const codes = new Map()
const scopes = new Map()
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url')

createServer(async (req, res) => {
  const url = new URL(req.url, issuer)
  const json = (body, status = 200) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  switch (url.pathname) {
    case '/.well-known/openid-configuration':
      return json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        userinfo_endpoint: `${issuer}/userinfo`,
        end_session_endpoint: `${issuer}/end-session`,
      })
    case '/picture.svg':
      res.writeHead(200, { 'content-type': 'image/svg+xml' })
      return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#f59e0b" d="M0 0h10v10H0z"/><circle cx="5" cy="4" r="2" fill="#fff"/><circle cx="5" cy="10" r="3.5" fill="#fff"/></svg>')
    case '/end-session': {
      const q = url.searchParams
      if (!q.get('id_token_hint')) return json({ message: 'Pocket ID would ask for confirmation here' })
      res.writeHead(302, { location: q.get('post_logout_redirect_uri') })
      return res.end()
    }
    case '/authorize': {
      const q = url.searchParams
      const code = randomUUID()
      codes.set(code, { challenge: q.get('code_challenge'), nonce: q.get('nonce'), clientId: q.get('client_id'), scope: q.get('scope') })
      const target = new URL(q.get('redirect_uri'))
      target.searchParams.set('code', code)
      target.searchParams.set('state', q.get('state'))
      res.writeHead(302, { location: target.href })
      return res.end()
    }
    case '/token': {
      let body = ''
      for await (const chunk of req) body += chunk
      const form = new URLSearchParams(body)
      const grant = codes.get(form.get('code'))
      codes.delete(form.get('code'))
      const challenge = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url')
      if (!grant || grant.challenge !== challenge) return json({ error: 'invalid_grant' }, 400)
      const accessToken = randomUUID()
      scopes.set(accessToken, grant.scope.split(' '))
      const now = Math.floor(Date.now() / 1000)
      const idToken = `${b64({ alg: 'none' })}.${b64({ iss: issuer, aud: grant.clientId, ...profile, groups, nonce: grant.nonce, iat: now, exp: now + 300 })}.`
      return json({ access_token: accessToken, token_type: 'Bearer', id_token: idToken, expires_in: 300 })
    }
    case '/userinfo': {
      const scope = scopes.get(req.headers.authorization?.split(' ')[1])
      if (!scope) return json({ error: 'invalid_token' }, 401)
      // Like a real provider: the groups claim is only there if its scope was requested
      return json(scope.includes('groups') ? { ...profile, groups } : profile)
    }
    default:
      return json({ error: 'not_found' }, 404)
  }
}).listen(PORT, 'localhost', () => console.log(`mock OpenID provider on ${issuer}, signs in as ${EMAIL} [${groups}]`))
