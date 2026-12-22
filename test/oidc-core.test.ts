import { describe, expect, it } from 'vitest'
import { parseOidcClaims, safeRedirectPath } from '../server/oidc/core'

const claims = { sub: 'abc', email: ' Max@Schule.DE ', email_verified: true, name: 'Max Muster', groups: ['lehrer'] }

describe('parseOidcClaims', () => {
  it('maps the claims and normalizes the email', () => {
    expect(parseOidcClaims(claims)).toEqual({
      subject: 'abc', email: 'max@schule.de', emailVerified: true, name: 'Max Muster', isAdmin: false,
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

  it('rejects missing sub or email', () => {
    expect(parseOidcClaims({ ...claims, sub: undefined })).toBeNull()
    expect(parseOidcClaims({ ...claims, email: undefined })).toBeNull()
    expect(parseOidcClaims('nope')).toBeNull()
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
