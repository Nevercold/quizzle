---
name: mcp-tool
description: Add or change a tool, resource or prompt of the Quizzle MCP server (server/mcp/server.ts). Use whenever AI-agent access to quizzes is extended.
---

# MCP tools

The MCP server lives in `server/mcp/server.ts` and is created per request by `server/routes/mcp.ts`
(stateless, bound to the teacher of the API token). Tools run with exactly that teacher's rights.

## Adding a tool

```ts
server.registerTool('tool_name', {
  title: 'Deutscher Titel',                     // shown in clients
  description: 'English description for the model: what it does, side effects, limits.',
  inputSchema: { quizId: quizIdArg, /* zod fields, .describe() each non-obvious one */ },
  annotations: { readOnlyHint: true },         // or destructiveHint for deletions
}, tool(async ({ quizId }) => {
  // throw createError({ statusCode, message: '<German text>' }) for expected errors
  return { /* plain JSON, include editorUrl(id) when a quiz was touched */ }
}))
```

## Rules

- **Writes go through `changeOwnQuiz(...)`** (own quiz, validation, status → draft, `createdVia: 'mcp'`) or
  `createQuiz(user.id, { ...quiz, status: 'draft' }, 'mcp')`. Never write tables directly.
- Pass replaced question ids as `reassign` so they are marked as agent-created.
- Validate with the shared schemas (`questionSchema`, `quizSchema`); keep `MCP_MAX_QUESTIONS_PER_CALL`.
- Reading other teachers' quizzes is fine, changing them is not (`assertQuizOwner`).
- Fetching URLs: only via `safeFetchBuffer` (SSRF protection). Images only via `storeImage`.
- Keep `quiz://schema` (`server/mcp/schema-guide.ts`) in sync with the schema; its examples are tested.
- Errors become `isError` results automatically through `tool(...)`; Zod errors are prettified.

## Testing

1. `pnpm test` (schema-guide examples), `pnpm typecheck`
2. Dev server + token (Settings → API-Tokens, or `POST /api/me/tokens`), then JSON-RPC via curl:

```bash
curl -s -X POST localhost:3123/mcp -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' -H "authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_quizzes","arguments":{}}}'
```

3. Check: own vs. foreign quiz, invalid input (readable message), quiz is `draft` afterwards.
