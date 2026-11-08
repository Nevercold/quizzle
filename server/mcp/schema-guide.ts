import { z } from 'zod'
import { CODE_LANGUAGES, MAX_CHOICE_OPTIONS, MAX_ORDER_ITEMS, MAX_QUESTIONS, questionSchema } from '../../shared/utils/quiz'

// Content of the MCP resource quiz://schema. Examples are validated in test/mcp.test.ts.

export const SCHEMA_GUIDE_EXAMPLES = [
  {
    type: 'single',
    text: 'Welcher SQL-Befehl liest Daten aus einer Tabelle?',
    timeLimitSec: 20,
    points: 1000,
    options: [
      { text: 'SELECT', isCorrect: true },
      { text: 'INSERT', isCorrect: false },
      { text: 'UPDATE', isCorrect: false },
      { text: 'ALTER', isCorrect: false },
    ],
  },
  {
    type: 'multiple',
    text: 'Welche Befehle gehören zur DML?',
    timeLimitSec: 30,
    points: 1000,
    options: [
      { text: 'INSERT', isCorrect: true },
      { text: 'DELETE', isCorrect: true },
      { text: 'CREATE TABLE', isCorrect: false },
      { text: 'GRANT', isCorrect: false },
    ],
  },
  {
    type: 'truefalse',
    text: 'Der Vergleich NULL = NULL ergibt TRUE.',
    timeLimitSec: 15,
    points: 500,
    correct: false,
  },
  {
    type: 'order',
    text: 'In welcher Reihenfolge stehen die Klauseln in einer SELECT-Abfrage?',
    timeLimitSec: 40,
    points: 1000,
    items: [{ text: 'SELECT' }, { text: 'FROM' }, { text: 'WHERE' }, { text: 'GROUP BY' }, { text: 'ORDER BY' }],
  },
  {
    type: 'estimate',
    text: 'Wie viele Zeilen liefert die Abfrage?',
    code: 'SELECT * FROM kunden k\nJOIN bestellungen b ON b.kunde_id = k.id;',
    codeLang: 'sql',
    timeLimitSec: 45,
    points: 1000,
    estimate: { min: 0, max: 100, step: 1, correct: 42, tolerance: 2, zeroDistance: 15 },
  },
] as const

export function quizSchemaGuide() {
  const jsonSchema = JSON.stringify(z.toJSONSchema(questionSchema, { io: 'input' }), null, 2)
  const examples = JSON.stringify(SCHEMA_GUIDE_EXAMPLES, null, 2)

  return `# Quizzle quiz format

A quiz has a \`title\`, optional \`description\`, optional \`tags\` (e.g. ["LF8", "SQL"]) and up to
${MAX_QUESTIONS} questions. Every question has:

| Field | Meaning |
|---|---|
| \`type\` | \`single\`, \`multiple\`, \`truefalse\`, \`order\` or \`estimate\` |
| \`text\` | Question text, plain text, max. 500 characters. Short and unambiguous: it is read on a projector. |
| \`code\` / \`codeLang\` | Optional code block shown below the question (\`${CODE_LANGUAGES.join('`, `')}\`). Put code here, not in \`text\`. |
| \`imageId\` | Optional image, from the tool \`upload_image\` |
| \`timeLimitSec\` | 5–240 seconds (20 for short questions, 30–60 with code or ordering) |
| \`points\` | 0–2000 base points (1000 is normal, 0 for warm-up questions) |

## Question types

- **single**: 2–${MAX_CHOICE_OPTIONS} \`options\`, exactly one with \`isCorrect: true\`.
- **multiple**: 2–${MAX_CHOICE_OPTIONS} \`options\`, at least one correct. Partial credit: (correct − wrong picks) / #correct.
- **truefalse**: \`correct: true | false\`.
- **order**: 2–${MAX_ORDER_ITEMS} \`items\` **in the correct order**; players see them shuffled.
- **estimate**: number answer. \`estimate\`: \`min\` < \`max\`, \`step\` > 0, \`correct\` within range,
  \`tolerance\` ≥ 0 (full points within ± tolerance), \`zeroDistance\` > tolerance (0 points from this distance on,
  linear in between). Example: correct 42, tolerance 2, zeroDistance 15 → answer 44 gets full points, 50 about 54 %.

Answer texts: max. 120 characters. Wrong answers should be plausible (typical misconceptions).

## Examples

\`\`\`json
${examples}
\`\`\`

## JSON schema of a question

\`\`\`json
${jsonSchema}
\`\`\`
`
}
