# AGENTS.md

Guide for AI agents (Claude Code, Codex, Cursor, …) and humans working on **Quizzle**, a live quiz for the
classroom (projector + phones). Overall plan and phases: [`PLAN.md`](./PLAN.md).

## Commands

```bash
pnpm install          # dependencies (pnpm 12, Node ≥ 24)
pnpm dev              # dev server on :3000 (needs .env, see .env.example)
pnpm lint             # ESLint incl. stylistic rules; pnpm lint:fix to auto-fix
pnpm typecheck        # vue-tsc across all Nuxt tsconfigs
pnpm test             # Vitest unit tests in test/
pnpm build            # production build to .output/
pnpm db:generate --name <name>   # generate a migration from server/db/schema.ts
```

**`pnpm lint`, `pnpm typecheck` and `pnpm test` must pass before every commit.** CI checks the same, plus that
migrations match the schema, plus a production build.

## Stack

- **Nuxt 4** (`app/` = client, `server/` = Nitro, `shared/` = both), **Nuxt UI v4** (Tailwind v4)
- **SQLite via libSQL + Drizzle ORM** (`casing: 'snake_case'`); migrations run automatically on server start
- **nuxt-auth-utils** for teacher sessions (sealed cookie, `NUXT_APP_SECRET`) and the login via **OpenID Connect**
  (Pocket ID, `NUXT_OAUTH_OIDC_*`); there is no password login
- **Zod 4** for all validation; schemas in `shared/utils/` (auto-imported on client and server)
- **MCP server** at `/mcp` (`@modelcontextprotocol/sdk`, stateless Streamable HTTP), auth via **OAuth 2.1**
  (own authorization server, see PLAN.md) or personal API tokens
- `sharp` for images, **WebSockets** via Nitro/crossws (`/_ws`) for live games, `uqr` for QR codes

## Structure

```
app/
  pages/            index (student join), play/[pin] (phone), host/[id] (projector), login,
                    quizzes/ (list + [id] editor), admin/users, settings
  composables/      useGameSocket (reconnecting WebSocket), useCountdown, useStartGame, useCodeHighlight (lazy Shiki),
                    useSounds (Web Audio, projector only)
  components/       AppLogo, AnswerShape (▲ ◆ ● ■), ApiTokens, RankBadge, quiz/*, play/* (AnswerInput, Reactions),
                    host/* (Lobby, QuestionView, EstimateChart, ResultList, Scoreboard, Podium, Reactions, Confetti)
  layouts/          default (lean: students/login), dashboard (teachers), projector (full screen)
  middleware/       auth, admin (UI convenience only!)
  plugins/          zod-locale (German validation messages), session-expired.client (401 → login)
  utils/            client helpers (auto-imported)
server/
  api/              REST endpoints, file routing: name.<method>.ts
  db/schema.ts      Drizzle schema (single source of truth for tables)
  db/migrations/    generated SQL migrations (never edit once committed)
  routes/images/    public image files (content-hashed, immutable cache)
  routes/mcp.ts     MCP endpoint (token auth, rate limits)
  routes/oauth/     OAuth token + client registration; routes/.well-known/ metadata documents
  oidc/core.ts      pure rules for the teacher login (claims → identity, admin group), unit-tested
  oauth/core.ts     pure OAuth rules (PKCE, redirect URIs, CIMD, scope, resource), unit-tested
  routes/_ws.ts     live game WebSocket
  game/             engine.ts (pure game state machine, unit-tested), registry.ts (games, sockets, timers, DB)
  mcp/              MCP server: tools/resource/prompt (server.ts), quiz://schema content (schema-guide.ts)
  utils/            db (useDb, tables), auth (requireTeacher/requireAdmin), rate-limit, oidc-users,
                    quizzes (load/save, ownership), quiz-mapper (pure row ↔ schema), images (sharp),
                    api-tokens, safe-fetch (SSRF-safe downloads), crypto (token hashing), oauth (codes, tokens)
  middleware/       00.db.ts waits for migrations
  plugins/          db (migrations), zod-locale, session-check (re-validates the session against the DB)
shared/utils/       quiz.ts = quiz/question schema (editor, API, import/export, MCP), schemas.ts (users/tokens),
                    scoring.ts (answers + points, pure), game.ts (WebSocket protocol, views), images.ts, zod-locale.ts
scripts/            generate-icons.mjs, simulate-game.mjs (bots play a full game: smoke/load test),
                    mock-oidc.mjs (fake OpenID provider for development),
                    backup.mjs (online SQLite backup, shipped in the Docker image)
docs/               deployment.md (sizing, proxy, updates, backup/restore, troubleshooting)
public/             favicon.svg (source) + generated PNG icons (node scripts/generate-icons.mjs)
shared/types/       types (e.g. session user for #auth-utils)
test/               Vitest unit tests (pure logic, no Nuxt context)
```

## Conventions

- **Language:** code, comments, docs, commits in **English**. **UI strings and user-facing error messages are
  German** (target audience: German classrooms); use proper umlauts (ä, ö, ü, ß).
- **Auth in every teacher endpoint:** first line `await requireTeacher(event)` or `requireAdmin(event)`. This also
  checks the DB state (deactivated accounts). Client middleware is convenience, not security.
- **Validation:** `readValidatedBody(event, schema.parse)` with schemas from `shared/utils/schemas.ts`. Use the same
  schema in the `UForm`.
- **Errors:** `throw createError({ statusCode, message: '<German text>' })`, **not** `statusMessage`.
  On the client: `errorMessage(err)` from `app/utils/errors.ts`.
- **Rate limits** for everything public or brute-forceable: `rateLimit(event, scope, limit, ms)`. Remember that a
  whole school shares one IP: limit failures (e.g. wrong PINs: `countPinMiss`), not normal use.
- **DB access:** `useDb()` + `tables.<name>` with the Drizzle query builder. Never send token hashes to the
  client (`toPublicUser`).
- **Performance (school Wi-Fi!):** student pages (`/`, later `/play`) use the lean `default` layout, no heavy
  components (no Shiki, tables, charts). No external CDNs, fonts or icon APIs. Icons only from
  `@iconify-json/lucide` (bundled locally).
- **Responsive:** every page must work at 360px. Projector views: large and high-contrast.
- **Design:** Nuxt UI components first, primary color `violet`, font Outfit. Playful but tidy.
- **Comments:** only where the *why* isn't obvious.
- **Deliberate simplifications** are marked: `// Simplification: <limit>, upgrade when <condition>`.

## Database changes

1. Edit `server/db/schema.ts`
2. `pnpm db:generate --name <short_name>`, then review the SQL (data loss? defaults for existing rows?)
3. Commit the migration. Never modify committed migrations; create a new one instead.

Details: skill `.claude/skills/db-migration`.

## Security (public repo, internet-facing deployment)

- Never commit secrets (`.env` is ignored; template in `.env.example`).
- Students have no accounts. Don't store personal data beyond nicknames.
- Store tokens (API, OAuth) only as SHA-256 hashes.
- Never render user input as HTML (`v-html` only with sanitized content).

## Gotchas

- `vue-tsc` doesn't support TypeScript 7 yet; TypeScript is pinned to 6.x.
- `$fetch` with dynamic paths to typed Nitro routes can hit "Excessive stack depth" in typecheck. Pass an explicit
  generic: `$fetch<T>(...)`.
- libsql's native binary is included in the Nitro bundle explicitly via `nitro.externals.traceInclude`
  (see `nuxt.config.ts`). Building inside Docker picks the Linux binary.
- Pages need a single root element (put modals inside `UDashboardPanel`).
- Inputs on the projector page must stop Enter/Esc (`@keydown.enter.stop`): the global shortcuts
  (`defineShortcuts`) only check the focused element, and an input that unmounts on Enter lets it through.
- Flex items inside scroll containers: `min-h-0`/`min-h-full` replace the automatic minimum size, so children get
  squeezed (cut-off alerts, overflowing QR code). Add `shrink-0` to blocks that must keep their size.
- Nitro tree-shakes top-level side effects in our own modules. Global setup (e.g. `z.config(...)`) must run from
  a plugin, see `server/plugins/zod-locale.ts` + `app/plugins/zod-locale.ts` (+ `test/setup.ts` for Vitest).
- Nuxt UI inputs accept `undefined`, not `null`. For nullable schema fields bind
  `:model-value="x ?? undefined"` + `@update:model-value`.
- `UDashboardToolbar`: content goes into `#left`/`#right`; the default slot replaces both.
- Quiz saves replace all questions; existing question/option ids are kept only if they already belonged to that
  quiz (`replaceQuestions`), and kept questions keep their `createdVia`.
- The auto-import scanner misses an `export const` that directly follows an `export const x = […] as const`
  line in the same file. If a shared export is "not found" after `nuxt prepare`, check the line before it.
- `useFetch` uses its own `$fetch` reference, not `globalThis.$fetch`; the 401 handler in
  `session-expired.client.ts` therefore only covers direct `$fetch` calls. Page loads are covered by
  `server/plugins/session-check.ts`.
- New Nitro plugins (`server/plugins/*`) need a dev-server restart.
- MCP: every write tool must go through `changeOwnQuiz`/`createQuiz(…, 'mcp')` so the quiz becomes a draft.
  Details: skill `.claude/skills/mcp-tool`.
- Two directions, don't mix them up: `oidc` = teachers log in to Quizzle, `oauth` = MCP clients log in at Quizzle.
- Name, email and `isAdmin` are overwritten from the OpenID claims at every login; don't add UI to edit them.
- OAuth: never redirect to an unverified `redirect_uri` (unknown client / unregistered URI → error page).
  OAuth access tokens are `api_token` rows, so `/mcp` has a single auth path (`requireApiTokenUser`).
  The consent page must stay non-frameable (`routeRules` in nuxt.config.ts).
- Game rules belong in `server/game/engine.ts` (pure, tested), never in the socket layer. The solution must never
  be part of a player view before the reveal (tested).
- `crossws` isn't a direct dependency; its `Peer` type is derived from `defineWebSocketHandler` (registry.ts).
- After changing the game flow, run `node scripts/simulate-game.mjs` against a dev server (see the script header).
- Changing the logo: edit `public/favicon.svg` **and** `app/components/AppLogo.vue`, then run
  `node scripts/generate-icons.mjs`.

## Status

See "Phases" in `PLAN.md`. **All phases 1–7 and OAuth for MCP are done.** New work: ask the user
for priorities; keep `PLAN.md` implementation notes up to date.
Update `PLAN.md` when a phase is completed.
