import { z } from 'zod'

// Shared validation for client forms and server endpoints

// Name, email and admin role come from the OpenID provider and can't be changed here
export const updateUserSchema = z.object({
  active: z.boolean(),
})

/** Reasons for a failed login, passed as `/login?error=<code>`. */
export type OidcLoginErrorCode = 'claims' | 'denied' | 'failed' | 'inactive' | 'rate' | 'unverified'

export const createApiTokenSchema = z.object({
  name: z.string().trim().min(1, 'Name fehlt').max(60, 'Maximal 60 Zeichen'),
  expiresInDays: z.literal([30, 90, 365], 'Ungültige Gültigkeitsdauer'),
})

/** Selectable token lifetimes in days. */
export const API_TOKEN_LIFETIMES = [...createApiTokenSchema.shape.expiresInDays.values]

export type CreateApiTokenInput = z.infer<typeof createApiTokenSchema>
