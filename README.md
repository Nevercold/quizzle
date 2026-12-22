<div align="center">

<img src="public/favicon.svg" width="96" height="96" alt="">

# Quizzle

**Live quizzes for the classroom.** The teacher shows questions on the projector, the class plays along on their phones or laptops.

[![CI](https://github.com/Nevercold/learn/actions/workflows/ci.yml/badge.svg)](https://github.com/Nevercold/learn/actions/workflows/ci.yml)
[![Docker](https://github.com/Nevercold/learn/actions/workflows/docker.yml/badge.svg)](https://github.com/Nevercold/learn/actions/workflows/docker.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-violet.svg)](./LICENSE)

</div>

---

## Features

| | Status |
|---|---|
| 👩‍🏫 Teacher login via OpenID Connect (e.g. Pocket ID), admin role via group | ✅ |
| 🐳 Docker image + Caddy (automatic HTTPS) | ✅ |
| 📝 Quiz editor: single/multiple choice, true/false, ordering, estimates, code blocks, images | ✅ |
| 📦 JSON import/export, duplicating quizzes of colleagues | ✅ |
| 🤖 MCP server: AI agents can draft quizzes (reviewed by the teacher before playing) | ✅ |
| 📺 Projector view with timer, reveal, scoreboard & podium | ✅ |
| 📱 Join via PIN/QR code without an account, automatic reconnect | ✅ |
| 👥 Optional team mode (automatic or self-chosen teams) | ✅ |
| 🎉 Emoji reactions, avatars, streak bonus, sounds, confetti | ✅ |
| 📊 Results per round: which questions were hard for the class (anonymous) | ✅ |
| 🔎 Makes googling harder: no copying on phones, leaving the page is reported to the teacher | ✅ |

See [`PLAN.md`](./PLAN.md) for the full plan.

### Design goals

- **Fast on bad Wi-Fi:** lean student view, tiny WebSocket messages, everything self-hosted
- **Privacy-friendly:** no student accounts, no third-party requests, no tracking
- **Simple:** enter PIN, pick a nickname, play

> The UI is currently in German.

## Tech stack

[Nuxt 4](https://nuxt.com) · [Nuxt UI](https://ui.nuxt.com) · Nitro · SQLite ([libSQL](https://github.com/tursodatabase/libsql)) ·
[Drizzle ORM](https://orm.drizzle.team) · [nuxt-auth-utils](https://github.com/atinux/nuxt-auth-utils) · Zod

## Self-hosting (Docker)

There are two variants. Both use the same image and the same `.env`.

| Variant | When | File |
|---|---|---|
| **A: with Caddy** | You have a server and a domain, nothing else. Caddy gets a TLS certificate automatically. | `docker-compose.yml` + `Caddyfile` |
| **B: standalone** | You already run a reverse proxy (nginx, Traefik, Nginx Proxy Manager, …) that handles TLS. | `docker-compose.standalone.yml` |

### Configuration

```bash
mkdir quizzle && cd quizzle
curl -o .env https://raw.githubusercontent.com/Nevercold/learn/main/.env.example
```

Fill in `.env`:

```ini
NUXT_APP_SECRET=<openssl rand -base64 32>
NUXT_OAUTH_OIDC_OPENID_CONFIG=https://id.example.org/.well-known/openid-configuration
NUXT_OAUTH_OIDC_CLIENT_ID=<client id>
NUXT_OAUTH_OIDC_CLIENT_SECRET=<client secret>
DOMAIN=quiz.example.org   # only used by variant A
```

Teachers sign in via OpenID Connect only; there are no passwords in Quizzle. In [Pocket ID](https://pocket-id.org)
create an OIDC client with the callback URL `https://<DOMAIN>/auth/oidc` and the logout callback URL
`https://<DOMAIN>/login`:

- **Everybody who can sign in to this client becomes a teacher.** Restrict the client to the right user groups.
- Members of the group **`admin`** (claim `groups`) are Quizzle admins. The role is updated at every login.

### A: with Caddy (automatic HTTPS)

```bash
curl -O https://raw.githubusercontent.com/Nevercold/learn/main/docker-compose.yml \
     -O https://raw.githubusercontent.com/Nevercold/learn/main/Caddyfile
docker compose up -d
```

Ports 80 and 443 must be reachable. Then sign in at `https://<DOMAIN>/login`. Accounts are created at the
first login; admins see them under **Benutzer** (users).

### B: standalone behind your own reverse proxy

```bash
curl -O https://raw.githubusercontent.com/Nevercold/learn/main/docker-compose.standalone.yml
docker compose -f docker-compose.standalone.yml up -d
```

The app listens on `127.0.0.1:3000` (change with `BIND=0.0.0.0:3000` in `.env` if the proxy runs on another
host). Your proxy must:

- terminate **HTTPS** (the login cookie is `Secure`),
- forward **WebSockets** (live games use `/_ws`),
- pass `Host`, `X-Forwarded-For` and `X-Forwarded-Proto`,
- allow request bodies of at least **16 MB** (image uploads).

Example for nginx:

```nginx
location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  client_max_body_size 16m;
}
```

HTTPS is required in both variants: without it, browsers drop the `Secure` login cookie.

### Operations

**Updates:** `docker compose pull && docker compose up -d` (add `-f docker-compose.standalone.yml` for variant B).
Database migrations run automatically on startup.

**Backups:** `docker compose exec app node scripts/backup.mjs` takes a consistent snapshot of the database while
the app is running.

Sizing, reverse proxy notes, backup/restore, monitoring and troubleshooting: [`docs/deployment.md`](./docs/deployment.md).

## AI agents (MCP)

Quizzle includes an [MCP](https://modelcontextprotocol.io) server, so agents like Claude can create and edit
quizzes for you. Everything an agent creates or changes is saved as a **draft** that you review in the editor.

The MCP endpoint is `https://<DOMAIN>/mcp`. There are two ways to connect:

**OAuth (recommended):** Clients with MCP OAuth support (e.g. custom connectors in claude.ai, Claude Code) only
need the URL. You sign in to Quizzle in the browser and approve access; the connection then shows up under
**Einstellungen → API-Tokens** and can be revoked there.

```bash
claude mcp add --transport http quizzle https://<DOMAIN>/mcp
```

**API token:** for clients without OAuth. Create a token under **Einstellungen → API-Tokens** and send it as
`Authorization: Bearer <token>` header.

Then ask for a quiz, e.g. *"Erstelle ein Quiz mit 10 Fragen zu SQL JOINs"*.

Tools: `list_quizzes`, `get_quiz`, `create_quiz`, `update_quiz`, `add_questions`, `update_question`,
`delete_question`, `reorder_questions`, `duplicate_quiz`, `upload_image`, `get_session_results`. Resource
`quiz://schema` describes the format, prompt `create_quiz_for_topic` gives the agent guidelines for good questions.

<details>
<summary>OAuth details</summary>

OAuth 2.1 per the [MCP authorization spec](https://modelcontextprotocol.io/specification/latest/basic/authorization):
Protected Resource Metadata (`/.well-known/oauth-protected-resource/mcp`), Authorization Server Metadata
(`/.well-known/oauth-authorization-server`), Client ID Metadata Documents and Dynamic Client Registration
(public clients only), PKCE S256, `iss` in authorization responses, access tokens valid for 1 hour, refresh
tokens for 30 days with rotation.

</details>

## Development

Requirements: Node.js ≥ 24, pnpm 12

```bash
git clone git@github.com:Nevercold/learn.git && cd learn
pnpm install
cp .env.example .env   # set NUXT_APP_SECRET + OpenID client
pnpm dev               # http://localhost:3000

# No OpenID provider at hand? Mock one (signs in everybody, development only, see script header):
node scripts/mock-oidc.mjs
```

| Command | |
|---|---|
| `pnpm dev` | Dev server |
| `pnpm lint` / `pnpm lint:fix` | ESLint |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm build` | Production build |
| `pnpm db:generate --name <name>` | Generate a migration after a schema change |
| `node scripts/simulate-game.mjs` | Play a full game with bots against a running server (smoke/load test, see script header) |
| `node scripts/backup.mjs` | Online backup of the SQLite database |

Conventions, project structure and notes for AI agents: [`AGENTS.md`](./AGENTS.md).

## Contributing

Issues and pull requests are welcome, especially from teachers with ideas from the classroom.
Please run `pnpm lint && pnpm typecheck && pnpm test` before opening a PR.

Please report security issues privately, see [`SECURITY.md`](./SECURITY.md).

## License

[MIT](./LICENSE)
