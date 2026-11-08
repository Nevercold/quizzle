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
| 👩‍🏫 Teacher accounts with admin role and invite links (no open registration) | ✅ |
| 🐳 Docker image + Caddy (automatic HTTPS) | ✅ |
| 📝 Quiz editor: single/multiple choice, true/false, ordering, estimates, code blocks, images | ✅ |
| 📦 JSON import/export, duplicating quizzes of colleagues | ✅ |
| 🤖 MCP server: AI agents can draft quizzes (reviewed by the teacher before playing) | ✅ |
| 📺 Projector view with timer, reveal, scoreboard & podium | 🚧 |
| 📱 Join via PIN/QR code without an account, automatic reconnect | 🚧 |
| 👥 Optional team mode | 🚧 |
| 🎉 Emoji reactions, streaks, confetti | 🚧 |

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

Requirements: a server with Docker and a domain pointing to it.

```bash
mkdir quizzle && cd quizzle
curl -O https://raw.githubusercontent.com/Nevercold/learn/main/docker-compose.yml \
     -O https://raw.githubusercontent.com/Nevercold/learn/main/Caddyfile \
     -o .env https://raw.githubusercontent.com/Nevercold/learn/main/.env.example
```

Fill in `.env`:

```ini
NUXT_APP_SECRET=<openssl rand -base64 32>
NUXT_ADMIN_EMAIL=you@school.org
NUXT_ADMIN_PASSWORD=<strong initial password>
DOMAIN=quiz.your-school.org
```

```bash
docker compose up -d
```

Caddy obtains a TLS certificate automatically. Then sign in at `https://<DOMAIN>/login` and invite more teachers
under **Benutzer** (users).

> Remove `NUXT_ADMIN_PASSWORD` from `.env` after the first start. The admin is only created if the email doesn't
> exist yet.

**Updates:** `docker compose pull && docker compose up -d`. Database migrations run automatically on startup.

**Backups:** back up the `quiz-data` volume (SQLite file + uploads).

## AI agents (MCP)

Quizzle includes an [MCP](https://modelcontextprotocol.io) server, so agents like Claude can create and edit
quizzes for you. Everything an agent creates or changes is saved as a **draft** that you review in the editor.

1. In Quizzle: **Einstellungen → API-Tokens → Token erstellen**
2. Add the server to your client, e.g. Claude Code:

   ```bash
   claude mcp add --transport http quizzle https://<DOMAIN>/mcp --header "Authorization: Bearer <token>"
   ```

3. Ask for a quiz, e.g. *"Erstelle ein Quiz mit 10 Fragen zu SQL JOINs"*.

Tools: `list_quizzes`, `get_quiz`, `create_quiz`, `update_quiz`, `add_questions`, `update_question`,
`delete_question`, `reorder_questions`, `duplicate_quiz`, `upload_image`. Resource `quiz://schema` describes the
format, prompt `create_quiz_for_topic` gives the agent guidelines for good questions.

## Development

Requirements: Node.js ≥ 24, pnpm 12

```bash
git clone git@github.com:Nevercold/learn.git && cd learn
pnpm install
cp .env.example .env   # set NUXT_APP_SECRET + admin credentials
pnpm dev               # http://localhost:3000
```

| Command | |
|---|---|
| `pnpm dev` | Dev server |
| `pnpm lint` / `pnpm lint:fix` | ESLint |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm build` | Production build |
| `pnpm db:generate --name <name>` | Generate a migration after a schema change |

Conventions, project structure and notes for AI agents: [`AGENTS.md`](./AGENTS.md).

## Contributing

Issues and pull requests are welcome, especially from teachers with ideas from the classroom.
Please run `pnpm lint && pnpm typecheck && pnpm test` before opening a PR.

Please report security issues privately, see [`SECURITY.md`](./SECURITY.md).

## License

[MIT](./LICENSE)
