import { createRequire } from 'node:module'

// libsql loads its native binary via a dynamic require that Nitro's file tracing
// can't follow. Resolve the package for the build platform and include it explicitly.
function libsqlNativeBinary() {
  const suffix = process.platform === 'linux' ? '-gnu' : process.platform === 'win32' ? '-msvc' : ''
  const pkg = `@libsql/${process.platform}-${process.arch}${suffix}`
  let req = createRequire(import.meta.url)
  for (const dep of ['@libsql/client', 'libsql']) req = createRequire(req.resolve(dep))
  try {
    return [req.resolve(`${pkg}/package.json`), req.resolve(pkg)]
  }
  catch {
    console.warn(`[build] native libsql package ${pkg} not found`)
    return []
  }
}

export default defineNuxtConfig({
  modules: ['@nuxt/ui', '@nuxt/eslint', 'nuxt-auth-utils'],
  devtools: { enabled: true },

  app: {
    head: {
      htmlAttrs: { lang: 'de' },
      title: 'Quizzle',
      meta: [{ name: 'theme-color', content: '#7c3aed' }],
      // Generated from public/favicon.svg via scripts/generate-icons.mjs
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32.png' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
      ],
    },
  },
  css: ['~/assets/css/main.css'],

  runtimeConfig: {
    // Override via NUXT_DATABASE_URL, NUXT_ADMIN_EMAIL, ...
    databaseUrl: 'file:./data/quiz.db',
    uploadDir: './data/uploads',
    adminEmail: '',
    adminPassword: '',
    adminName: 'Admin',
    session: {
      maxAge: 60 * 60 * 24 * 14,
      cookie: { sameSite: 'lax' },
    },
  },

  routeRules: {
    // Consent page must not be framed (clickjacking)
    '/oauth/**': { headers: { 'x-frame-options': 'DENY', 'content-security-policy': 'frame-ancestors \'none\'' } },
  },
  compatibilityDate: '2026-11-01',

  nitro: {
    externals: { traceInclude: libsqlNativeBinary() },
    experimental: { websocket: true },
  },

  eslint: {
    config: { stylistic: true },
  },

  // Bundle icons locally: no requests to external icon APIs (school Wi-Fi, privacy)
  icon: {
    serverBundle: 'local',
    clientBundle: { scan: true },
  },
})
