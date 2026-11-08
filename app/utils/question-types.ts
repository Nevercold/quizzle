import type { QuestionType } from '#shared/utils/quiz'

export const QUESTION_TYPE_ICONS: Record<QuestionType, string> = {
  single: 'i-lucide-circle-dot',
  multiple: 'i-lucide-list-checks',
  truefalse: 'i-lucide-toggle-left',
  order: 'i-lucide-list-ordered',
  estimate: 'i-lucide-ruler',
}
