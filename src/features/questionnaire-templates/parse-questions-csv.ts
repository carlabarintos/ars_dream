import type { MarathonQuestion, QuestionType } from '@/types'

import { parseCsv, toCsv } from '@/features/admin/export-import/csv'
import { textToHtml } from '@/lib/safe-html'
import { isChoiceQuestion, isContentOnly, QUESTION_TYPE_LABELS } from '@/features/registrations/registration-flow'

// Accepts the app's names and what an admin is likely to type.
const TYPE_ALIASES: Record<string, QuestionType> = {
  text: 'text',
  'short text': 'text',
  'short answer': 'text',
  paragraph: 'paragraph',
  'long text': 'paragraph',
  bool: 'bool',
  'yes/no': 'bool',
  'yes/no checkbox': 'bool',
  int: 'int',
  number: 'int',
  date: 'date',
  radio: 'radio',
  'multiple choice': 'radio',
  checkboxes: 'checkboxes',
  dropdown: 'dropdown',
  section: 'section',
  'page break': 'section',
  info: 'info',
  'text block': 'info',
  'title & text': 'info',
  'title and description': 'info',
}

export const QUESTIONS_CSV_TEMPLATE = toCsv<Record<string, string>>(
  [
    { label: 'Full name as shown on passport', type: 'Short answer', required: 'yes', options: '', description: '' },
    { label: 'Medical conditions we should know about', type: 'Paragraph', required: 'no', options: '', description: '' },
    { label: 'I agree to the terms & conditions', type: 'Yes/No', required: 'yes', options: '', description: '' },
    { label: 'Date of birth', type: 'Date', required: 'yes', options: '', description: '' },
    { label: 'Target finish time (minutes)', type: 'Number', required: 'no', options: '', description: '' },
    { label: 'T-shirt size', type: 'Multiple choice', required: 'yes', options: 'XS;S;M;L;XL', description: 'Unisex sizing' },
    { label: 'Before you continue', type: 'Text block', required: '', options: '', description: 'Shown as text, no answer needed' },
    { label: 'Trip preferences', type: 'Section', required: '', options: '', description: 'Starts a new page' },
    { label: 'Which tours interest you?', type: 'Checkboxes', required: 'no', options: 'City tour;Food tour;Shopping', description: '' },
    { label: 'Departure airport', type: 'Dropdown', required: 'yes', options: 'Manila;Cebu;Davao;Clark', description: '' },
  ],
  ['label', 'type', 'required', 'options', 'description'],
)

/** One question per row: label, type, required (yes/no), options (`;`-separated, choice types only), optional description. Every question gets a fresh id. */
export function parseQuestionsCsv(text: string): { questions: MarathonQuestion[]; errors: string[] } {
  const parsed = parseCsv(text)
  const errors = [...parsed.errors]
  const questions: MarathonQuestion[] = []

  parsed.rows.forEach((raw, index) => {
    const cell = (name: string) => (Object.entries(raw).find(([header]) => header.trim().toLowerCase() === name)?.[1] ?? '').trim()
    const rowLabel = `Row ${index + 2}`
    const label = cell('label')
    if (!label && !isContentOnly(TYPE_ALIASES[cell('type').toLowerCase()] ?? 'text')) {
      errors.push(`${rowLabel}: missing label`)
      return
    }
    const type = TYPE_ALIASES[cell('type').toLowerCase()]
    if (!type) {
      errors.push(`${rowLabel}: type must be one of ${Object.values(QUESTION_TYPE_LABELS).join(', ')}`)
      return
    }
    const required = !isContentOnly(type) && ['yes', 'y', 'true', '1'].includes(cell('required').toLowerCase())
    const description = cell('description')
    const question = { id: crypto.randomUUID(), label, type, required, ...(description ? { description: textToHtml(description) } : {}) }
    if (!isChoiceQuestion(type)) {
      questions.push(question)
      return
    }
    const options = [...new Set(cell('options').split(';').map((option) => option.trim()).filter(Boolean))]
    if (options.length < 2) errors.push(`${rowLabel}: ${QUESTION_TYPE_LABELS[type]} needs at least 2 options, separated by ;`)
    else questions.push({ ...question, options })
  })

  if (errors.length === 0 && questions.length === 0) errors.push('No questions found in the file.')
  return { questions, errors }
}
