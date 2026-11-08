import { describe, expect, it } from 'vitest'
import { quizSchemaGuide, SCHEMA_GUIDE_EXAMPLES } from '../server/mcp/schema-guide'
import { QUESTION_TYPES, questionSchema } from '../shared/utils/quiz'

describe('MCP schema guide', () => {
  it('only contains valid example questions', () => {
    for (const example of SCHEMA_GUIDE_EXAMPLES) {
      const result = questionSchema.safeParse(example)
      expect(result.success, `${example.type}: ${result.error?.message}`).toBe(true)
    }
  })

  it('has an example for every question type', () => {
    expect(new Set(SCHEMA_GUIDE_EXAMPLES.map(e => e.type))).toEqual(new Set(QUESTION_TYPES))
  })

  it('renders markdown including the JSON schema', () => {
    const guide = quizSchemaGuide()
    expect(guide).toContain('# Quizzle quiz format')
    expect(guide).toContain('"oneOf"')
  })
})
