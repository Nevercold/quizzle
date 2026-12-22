---
name: verify
description: Fully verify Quizzle with lint, typecheck, tests, production build and an API smoke test against a running server. Use before commits/PRs and after larger changes.
---

# Verify

## 1. Static checks

```bash
pnpm lint && pnpm typecheck && pnpm test
```

## 2. Start a mock OpenID provider and a dev server (both in the background)

```bash
node scripts/mock-oidc.mjs   # signs in admin@test.de with group admin; other users: see script header

NUXT_APP_SECRET=dev-secret-at-least-32-characters-long-xx \
NUXT_OAUTH_OIDC_OPENID_CONFIG=http://localhost:3999/.well-known/openid-configuration \
NUXT_OAUTH_OIDC_CLIENT_ID=test NUXT_OAUTH_OIDC_CLIENT_SECRET=test \
NUXT_DATABASE_URL=file:./data/verify.db \
pnpm dev --port 3123
```

A separate DB file (`data/verify.db`) keeps local data untouched. Delete it afterwards.

## 3. Smoke test (curl)

```bash
B=http://localhost:3123
curl -s --retry 30 --retry-connrefused --retry-delay 2 $B/api/health
curl -sL -o /dev/null -c data/a.jar -b data/a.jar $B/auth/oidc   # login: follows the redirects of the mock
curl -s -b data/a.jar $B/api/admin/users
```

Expect: teacher routes without a session → 401, teacher on admin routes → 403, invalid input → 400.
Add the endpoints of the feature you're working on. Delete cookie jars and `data/verify.db` afterwards.

## 4. Production build

Run this when changing the build, dependencies or anything native (libsql, sharp):

```bash
pnpm build
PORT=3125 NUXT_APP_SECRET=... NUXT_OAUTH_OIDC_OPENID_CONFIG=... NUXT_OAUTH_OIDC_CLIENT_ID=... NUXT_OAUTH_OIDC_CLIENT_SECRET=... \
NUXT_DATABASE_URL=file:./data/prod-test.db node .output/server/index.mjs
curl -s localhost:3125/api/health
```

Or with Docker: `docker build -t quizzle:test . && docker run --rm -p 3124:3000 -e NUXT_APP_SECRET=... quizzle:test`

## 5. Server log

Watch for `WARN`/`ERROR` in the server log and fix deprecations early.
