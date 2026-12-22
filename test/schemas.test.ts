import { describe, expect, it } from 'vitest'
import { createApiTokenSchema, updateUserSchema } from '../shared/utils/schemas'

describe('schemas', () => {
  it('does not accept role changes for users (the role comes from the OpenID groups)', () => {
    expect(updateUserSchema.parse({ active: true, isAdmin: true })).toEqual({ active: true })
  })

  it('only allows the offered token lifetimes', () => {
    expect(createApiTokenSchema.safeParse({ name: 'Claude', expiresInDays: 90 }).success).toBe(true)
    expect(createApiTokenSchema.safeParse({ name: 'Claude', expiresInDays: 9999 }).success).toBe(false)
  })
})
