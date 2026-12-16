import type { MarathonQuestion, QuestionType } from '@/types'

import { parseCsv, toCsv } from '@/features/admin/export-import/csv'

// Accepts the app's names and what an admin is likely to type.
const TYPE_ALIASES: Record<string, QuestionType> = {
  text: 'text',
  'short text': 'text',
  bool: 'bool',
  'yes/no': 'bool',
  int: 'int',
  number: 'int',
  dropdown: 'dropdown',
  'multiple choice': 'dropdown',
}

export const QUESTIONS_CSV_TEMPLATE = toCsv<Record<string, string>>(
  [
    { label: 'Full name as shown on passport', type: 'Short text', required: 'yes', options: '' },
    { label: 'Is this your first marathon?', type: 'Yes/No', required: 'yes', options: '' },
    { label: 'Target finish time (minutes)', type: 'Number', required: 'no', options: '' },
    { label: 'T-shirt size', type: 'Multiple choice', required: 'yes', options: 'XS;S;M;L;XL' },
  ],
  ['label', 'type', 'required', 'options'],
)

/** One question per row: label, type, required (yes/no), options (`;`-separated, Multiple choice only). Every question gets a fresh id. */
export function parseQuestionsCsv(text: string): { questions: MarathonQuestion[]; errors: string[] } {
  const parsed = parseCsv(text)
  const errors = [...parsed.errors]
  const questions: MarathonQuestion[] = []

  parsed.rows.forEach((raw, index) => {
    const cell = (name: string) => (Object.entries(raw).find(([header]) => header.trim().toLowerCase() === name)?.[1] ?? '').trim()
    const rowLabel = `Row ${index + 2}`
    const label = cell('label')
    if (!label) {
      errors.push(`${rowLabel}: missing label`)
      return
    }
    const type = TYPE_ALIASES[cell('type').toLowerCase()]
    if (!type) {
      errors.push(`${rowLabel}: type must be Short text, Yes/No, Number or Multiple choice`)
      return
    }
    const required = ['yes', 'y', 'true', '1'].includes(cell('required').toLowerCase())
    if (type !== 'dropdown') {
      questions.push({ id: crypto.randomUUID(), label, type, required })
      return
    }
    const options = cell('options').split(';').map((option) => option.trim()).filter(Boolean)
    if (options.length < 2) errors.push(`${rowLabel}: Multiple choice needs at least 2 options, separated by ;`)
    else questions.push({ id: crypto.randomUUID(), label, type, required, options })
  })

  if (errors.length === 0 && questions.length === 0) errors.push('No questions found in the file.')
  return { questions, errors }
}
