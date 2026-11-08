import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const id = () => text().primaryKey().$defaultFn(() => crypto.randomUUID())
const createdAt = () => integer({ mode: 'timestamp' }).notNull().$defaultFn(() => new Date())

export const users = sqliteTable('user', {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  // null until the invite link has been redeemed
  passwordHash: text(),
  isAdmin: integer({ mode: 'boolean' }).notNull().default(false),
  active: integer({ mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
})

export const invites = sqliteTable('invite', {
  // SHA-256 of the token; the plain token only exists in the link
  tokenHash: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: integer({ mode: 'timestamp' }).notNull(),
  usedAt: integer({ mode: 'timestamp' }),
  createdAt: createdAt(),
})

export type User = typeof users.$inferSelect
