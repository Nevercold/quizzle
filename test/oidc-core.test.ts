import { describe, expect, it } from 'vitest'
import { buildLogoutUrl, parseOidcClaims, safeRedirectPath, storableIdToken } from '../server/oidc/core'

const claims = { sub: 'abc', email: ' Max@Schule.DE ', email_verified: true, name: 'Max Muster', groups: ['lehrer'] }

describe('parseOidcClaims', () => {
  it('maps the claims and normalizes the email', () => {
    expect(parseOidcClaims(claims)).toEqual({
      subject: 'abc', email: 'max@schule.de', emailVerified: true, name: 'Max Muster', picture: null, isAdmin: false,
    })
  })

  it('makes only members of the group "admin" admins', () => {
    expect(parseOidcClaims({ ...claims, groups: ['lehrer', 'admin'] })?.isAdmin).toBe(true)
    for (const groups of [undefined, null, [], 'admin', ['Admin'], ['administrators'], [{ name: 'admin' }]]) {
      expect(parseOidcClaims({ ...claims, groups })?.isAdmin).toBe(false)
    }
  })

  it('treats the email as verified only for a literal true', () => {
    expect(parseOidcClaims({ ...claims, email_verified: undefined })?.emailVerified).toBe(false)
    expect(parseOidcClaims({ ...claims, email_verified: 'false' })?.emailVerified).toBe(false)
  })

  it('falls back to username and email for the name', () => {
    expect(parseOidcClaims({ ...claims, name: '', preferred_username: 'max' })?.name).toBe('max')
    expect(parseOidcClaims({ ...claims, name: undefined })?.name).toBe('max@schule.de')
  })

  it('takes the picture URL, but ignores unusable ones', () => {
    const picture = 'https://id.example/api/users/abc/profile-picture.png'
    expect(parseOidcClaims({ ...claims, picture })?.picture).toBe(picture)
    for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AAAA', '', 42, null, `https://id.example/${'x'.repeat(300)}`]) {
      expect(parseOidcClaims({ ...claims, picture: bad })).toMatchObject({ subject: 'abc', picture: null })
    }
  })

  it('rejects missing sub or email', () => {
    expect(parseOidcClaims({ ...claims, sub: undefined })).toBeNull()
    expect(parseOidcClaims({ ...claims, email: undefined })).toBeNull()
    expect(parseOidcClaims('nope')).toBeNull()
  })
})

describe('logout', () => {
  const opts = { clientId: 'quizzle', returnTo: 'https://quiz.example/login' }

  it('builds the logout URL with the ID token', () => {
    const url = new URL(buildLogoutUrl('https://id.example/api/oidc/end-session', { ...opts, idToken: 'a.b.c' })!)
    expect(url.origin + url.pathname).toBe('https://id.example/api/oidc/end-session')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      id_token_hint: 'a.b.c', client_id: 'quizzle', post_logout_redirect_uri: 'https://quiz.example/login',
    })
  })

  it('works without ID token or provider support', () => {
    expect(buildLogoutUrl('https://id.example/logout', opts)).not.toContain('id_token_hint')
    expect(buildLogoutUrl(undefined, opts)).toBeNull()
  })

  it('does not store ID tokens that would blow up the session cookie', () => {
    expect(storableIdToken('x'.repeat(2000))).toHaveLength(2000)
    expect(storableIdToken('x'.repeat(2001))).toBeUndefined()
  })
})

describe('safeRedirectPath', () => {
  it('keeps local paths including the query', () => {
    expect(safeRedirectPath('/oauth/authorize?client_id=a&state=b')).toBe('/oauth/authorize?client_id=a&state=b')
  })

  it('falls back for external or invalid targets', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'quizzes', undefined, ['/a']]) {
      expect(safeRedirectPath(bad)).toBe('/quizzes')
    }
  })
})
