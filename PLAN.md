# Quizzle – Project Plan

Interactive live quiz for the classroom. Teachers create quizzes and present them on a projector, students play along on phones or laptops.

## Goals

- Simple to use; modern, clean, but playful design
- Responsive (projector, laptop, phone)
- Fast load times on poor school Wi-Fi
- Privacy-friendly: no student accounts, no third-party requests

## Tech stack

| Area | Choice |
|---|---|
| Framework | Nuxt 4 + Nuxt UI v4 |
| Backend | Nuxt server (Nitro), no separate backend |
| Realtime | WebSockets via Nitro (crossws) |
| Database | SQLite (libSQL) + Drizzle ORM |
| Live game state | in memory (single instance) |
| Auth | OpenID Connect (Pocket ID) via `nuxt-auth-utils` (sealed session cookie) |
| Images | `sharp` → WebP (1600px projector, 800px phone) |
| Code highlighting | Shiki (editor/projector only) |
| MCP | Streamable HTTP at `/mcp`, bearer tokens |
| Deployment | Docker (1 container + `/data` volume) behind Caddy (automatic HTTPS) |

## Roles

- **Admin** (`isAdmin`): member of the group `admin` at the OpenID provider. Can deactivate accounts.
  Accounts are created at the first login; the provider decides who may sign in.
- **Teacher**: all features. Sees their own quizzes by default, can optionally show all.
  Can edit only their own quizzes, others can be duplicated.
- **Student**: no account, PIN + nickname, reconnect token in `localStorage`.

## Views

- `/` – join (PIN + nickname, or QR code)
- `/play` – student view (lean, target < 100 kB JS gzipped)
- `/host/:id` – projector view (keyboard controls)
- `/quizzes` – quiz list & editor
- `/admin/users` – user management
- `/settings` – profile, API tokens

## Game flow

```
LOBBY → QUESTION → LOCKED → REVEAL → SCOREBOARD → … → PODIUM → ENDED
```

- Reveal on: timer, everyone answered, or manually
- Server is authoritative (deadline timestamps, scoring)
- Pause, skip, kick players
- Up to ~60 players per session

## Question types (all in MVP)

| Type | Input | Scoring |
|---|---|---|
| Single choice | tap a tile | correct/incorrect |
| Multiple choice | several + lock in | partial: (correct − wrong) / #correct, min. 0 |
| True/false | 2 buttons | correct/incorrect |
| Ordering | tap items in order, ↑↓ to fix | share of items in the correct position |
| Estimate | number/slider (min/max/step) | full within tolerance, then linear → 0 |

Optional per question: image, code block (SQL/JS/HTML/…).

## Scoring

- Base points × correctness share × time factor (1.0 → 0.5 linearly over the time limit)
- Streak bonus from 3 in a row (answer ≥ 50 % correct): +10 % on the question's points, +10 % per further answer,
  at most +50 %; a wrong or missing answer resets the streak

## Team mode (optional, toggled in the lobby)

- 2–8 teams, assignment automatic (balanced) or self-selected, teacher can move players
- Fun IT team names (editable), team colors
- Team score = average of its members (fair for uneven team sizes)

## Fun stuff

- Emoji reactions (rate-limited) floating up on the projector
- Join animation in the lobby, emoji avatars
- Animated answer distribution, histogram for estimates
- Scoreboard with rank changes, podium with confetti
- Sounds on the projector only (mutable)
- Answer shapes ▲ ◆ ● ■ in addition to colors (color blindness)

## Performance

- Lean student layout, self-hosted fonts and icons, no CDNs
- Small WebSocket messages, timer computed locally from deadline + clock offset
- Answers with ack + retry, automatic reconnect
- Content-hashed images with `Cache-Control: immutable`, preload the next question's image

## MCP server

- `/mcp`, authenticated with personal API tokens (hashed, expiring, revocable)
- Tools: `list_quizzes`, `get_quiz`, `create_quiz`, `update_quiz`, `add_questions`, `update_question`,
  `delete_question`, `reorder_questions`, `upload_image`, `duplicate_quiz`, `get_session_results`
- Resource `quiz://schema`, prompt `create_quiz_for_topic`
- Quizzes created via MCP are `draft` (🤖) until approved in the editor
- SSRF protection for image URLs, rate limit, max. 50 questions per call
- One shared Zod schema for editor, JSON import and MCP

## Data model

```
user           (id, name, email, oidcSubject?, picture?, isAdmin, active, createdAt)
api_token      (id, userId, name, prefix, tokenHash, lastUsedAt, expiresAt, revokedAt)
quiz           (id, authorId, title, description, tags, settings, status, createdVia, updatedAt)
question       (id, quizId, order, type, text, code?, codeLang?, imageId?, timeLimitSec, points, config, createdVia)
answer_option  (id, questionId, order, text, isCorrect)
image          (id, hash, width, height, uploadedBy)
game_session   (id, quizId, hostId, pin, teamMode, status, startedAt, endedAt)
game_result    (sessionId, summary)
```

## Security

- Rate limits on login, PIN join, MCP
- Cookies `httpOnly`, `secure`, `sameSite`
- Upload validation + re-encoding
- Nickname filter, kick

## Implementation notes (phase 2)

- Choice questions have 2–4 answers (one per answer shape), ordering questions 2–6 items.
- Question text is plain text; code goes into the separate code block (language picked from a fixed list).
- One optional image per question, re-encoded to WebP (1600/800px), served from `/images/<hash>-<size>.webp`
  with immutable caching. Images are public (students need them) but addressed by unguessable content hashes.
  SVG uploads are rejected.
- Teachers see their own quizzes by default; "Alle Quizze anzeigen" shows everyone's. Other teachers' quizzes open
  read-only with a "Duplizieren" action.
- JSON export (`format: "quizzle", version: 1`) contains no ids and **no images**. Imports are created with
  `createdVia: "import"`.
- Defaults for new questions: 20 seconds, 1000 points.
- Estimate questions have their own `zeroDistance` per question: full points within the tolerance, linear down to
  0 points at `zeroDistance` (decided before phase 4).

## Implementation notes (phase 3)

- Official `@modelcontextprotocol/sdk`, Streamable HTTP in **stateless** mode with JSON responses
  (`server/routes/mcp.ts`): one server instance per request, bound to the token's teacher.
- API tokens `qz_…` (SHA-256 hashed), lifetime 30/90/365 days, max. 10 active per teacher, revocable.
  Rate limits: 300 requests/min per IP, 120/min per token.
- **Every change via MCP sets the quiz to draft** (also adding questions to an existing quiz). Questions keep
  their origin (`createdVia`); questions added or replaced by an agent are marked `mcp`.
- `get_session_results` is postponed to phase 4 (there are no game sessions yet).
- `upload_image`: URL (http/https, ports 80/443, max. 3 redirects, 10 s timeout, private/internal addresses
  blocked at connect time) or base64.

## OAuth for MCP (after phase 4)

- Spec 2026-07-28. Quizzle is its own authorization server (issuer = origin). Endpoints:
  `/.well-known/oauth-protected-resource[/mcp]`, `/.well-known/oauth-authorization-server`, `/oauth/authorize`
  (consent page, teacher login), `/oauth/token`, `/oauth/register` (DCR).
- Client registration: Client ID Metadata Documents (fetched SSRF-safe, cached 10 min) and Dynamic Client
  Registration (deprecated in the spec, kept for compatibility). Public clients only (no secrets).
- PKCE S256 only, codes single-use (5 min), exact redirect URI match (loopback: any port), https or loopback
  redirects only, `iss` in responses, `resource` must be this server.
- Tokens are rows in `api_token` (`source = oauth`): access token 1 h, refresh token 30 days, rotated on every
  refresh. Shown and revocable under Einstellungen → API-Tokens. Manual API tokens keep working.
- One scope `mcp` (= all MCP tools with the teacher's rights).
- Not implemented: token revocation endpoint (RFC 7009; revoke in the UI instead), CORS for browser-based clients.

## Implementation notes (phase 4)

- Pure, unit-tested state machine `server/game/engine.ts`; `server/game/registry.ts` owns PINs, sockets, timers and
  persistence. WebSocket route `/_ws`, protocol in `shared/utils/game.ts` (full view snapshots per phase).
- Teachers authenticate on the socket with a per-game host token (from `GET /api/sessions/:id`), players with a
  player token stored in `localStorage` (automatic rejoin after reloads / Wi-Fi drops).
- Only quizzes with status "ready" and at least one question can be played; any teacher may play any quiz.
- Answers arriving up to 500 ms after the deadline still count (latency); points are booked at the reveal.
- Players can join late (until the podium). Max. 60 players, unique nicknames (case-insensitive).
- Stored per game: anonymous per-question statistics only (no nicknames). Games live in memory; a server restart
  ends running games. Finished games are removed after 30 min, abandoned ones after 3 h.
- Login rate limit is per IP and generous (teachers share the school's IP); PIN checks / joins have generous per-IP limits.
- Streak bonus moved to phase 6 (bonus amount still to be decided).
- `scripts/simulate-game.mjs` plays a full game with bots (smoke/load test).
- Projector layout overflows on small windows (long code + many items) → phase 5.

## Implementation notes (phase 5)

- Projector fits the screen (`h-dvh`, fluid `clamp()` font sizes); long content scrolls inside the main area.
- Code blocks: Shiki (`shiki/core` + JavaScript regex engine, github-dark), lazy-loaded on the projector only;
  phones show plain monospace. Ligatures are disabled for code (`=>` must stay `=>`).
- Estimate reveal: histogram (20 bins), the part of each bar within the tolerance band is green (same rule as scoring).
- Scoreboard animates from the previous order to the new one (FLIP) and shows ↑/↓ and points gained; no position
  changes after question 1 (everybody was tied before).
- Podium as 2–1–3 steps; the next question's image is preloaded during the scoreboard.
- Reveal: button "Wer hatte es richtig?" shows players grouped by right / partly / wrong / no answer. Hidden by
  default (nobody is exposed unless the teacher chooses to); the data is in the host view only, never sent to players.
- Phone: tap the question image to open it full screen (1600 px variant).
- Answer colours darkened for white-text contrast on projectors.

## Implementation notes (phase 6)

- Team mode is switched on in the lobby (2–8 teams). Automatic: dealt round-robin; self-chosen: players pick on
  the phone, whoever hasn't picked is balanced into the smallest teams at the start. Late joiners always go to the
  smallest team. The teacher can rename teams and move players (lobby only). Team score = average of the members,
  empty teams are left out. Scoreboard/podium show teams in team mode (+ best three players on the podium).
- Emoji avatars are assigned randomly (unique while possible). Reactions: 6 fixed emojis, max. 1 per second per
  player (server-enforced), anonymous on the projector, not offered on the phone during a question. They float
  behind the content, so they never cover questions or rankings.
- Sounds are synthesized with the Web Audio API (no audio files), projector only, mute toggle stored per browser.
- Confetti on the podium: own small canvas animation (no dependency), skipped with `prefers-reduced-motion`.
- Against googling (can't be prevented, only made harder): copying/selecting question text is blocked on the
  phone during questions, and leaving the page (app/tab switch, also screen lock) before answering is reported.
  The teacher sees the names only after clicking a small button in the reveal, because the projector is public.
  Not detected: second devices, photos of the projector.

## Implementation notes (phase 7)

- Results: "Auswertung" in the quiz editor shows the teacher's own finished rounds of that quiz (anonymous stored
  statistics: average correctness, fully correct, answer distribution, the weakest questions below 70 %).
  Rounds of other teachers stay private, even for shared quizzes. API: `GET /api/quizzes/:id/sessions`.
- Load test (production build, laptop): 4 parallel games × 60 bots → no errors, peak ~190 MB RSS, ~15 % CPU,
  max ack latency < 70 ms. One game × 60 bots: max ack latency 8 ms.
- Found by the load test: the per-IP join limit (200/min) blocked a fourth class behind the same IP. Now only
  wrong PINs count (200 per 10 min and IP, then joining is blocked for that IP); successful joins/rejoins only
  have a coarse flood limit. Same for the PIN check `GET /api/play/:pin`.
- Deployment docs in `docs/deployment.md`; `scripts/backup.mjs` (in the image) makes consistent online backups
  via `node:sqlite`.

## Teacher login via OpenID Connect (after phase 7)

- Replaces email/password login, invite links and the admin seed completely. One route `/auth/oidc` for start and
  callback (state, PKCE, nonce from `nuxt-auth-utils`), pure claim rules in `server/oidc/core.ts`.
- Identity is the `sub` claim (`user.oidcSubject`). Name, email, picture and admin role (group `admin` in the claim
  `groups`) are overwritten at every login, so they can't be edited in Quizzle.
- Accounts from the password era are linked once by email, only if `email_verified` is true. Sessions of accounts
  that aren't linked yet are invalid; their API tokens keep working.
- Logout also ends the provider session (RP-initiated logout). The ID token needed for that is kept in the
  encrypted session cookie (`secure`, never sent to the client). Provider unreachable → local logout only.
- Profile pictures (claim `picture`) are loaded by the teacher's browser directly from the provider, initials as
  fallback. Teacher pages only, never on student or projector pages.
- Not implemented: role sync between logins, back-channel logout.

## Phases

1. ✅ **Foundation** – Nuxt 4, Nuxt UI, Drizzle/SQLite, Docker + Caddy, login, user management, CI
2. ✅ **Quiz editor** – all question types, code, images, JSON import/export, Zod schema
3. ✅ **MCP server** – API tokens, tools, draft status
4. ✅ **Live core** – WebSocket, lobby, PIN/QR, game flow, scoring, reconnect (+ MCP tool `get_session_results`)
5. ✅ **UIs** – projector and phone views, reveal, scoreboard, podium
6. ✅ **Team mode & fun stuff**
7. ✅ **Polish** – analytics, load test (~60 bots), deployment docs
