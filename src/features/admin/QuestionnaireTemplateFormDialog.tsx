import { useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ChevronRightIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { MarathonQuestion, QuestionnaireTemplate } from '@/types'

import { createQuestionnaireTemplate, updateQuestionnaireTemplate } from '@/features/questionnaire-templates/api'
import { parseQuestionsCsv, QUESTIONS_CSV_TEMPLATE } from '@/features/questionnaire-templates/parse-questions-csv'

import { downloadTextFile } from './export-import/csv'
import { cleanQuestions, QuestionCardsEditor, questionsError } from './QuestionCardsEditor'

export function QuestionnaireTemplateFormDialog({
  template,
  trigger,
}: {
  /** When provided, the dialog edits this template instead of creating a new one. */
  template?: QuestionnaireTemplate
  /** Custom trigger element; defaults to a "New Template" or "Edit" button. */
  trigger?: ReactNode
}) {
  const isEditing = template != null
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [questions, setQuestions] = useState<MarathonQuestion[]>(() => template?.questions ?? [])
  const [title, setTitle] = useState(template?.title ?? '')
  const [importErrors, setImportErrors] = useState<string[]>([])
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')

  async function importCsv(file: File | undefined) {
    if (!file) return
    const { questions: imported, errors } = parseQuestionsCsv(await file.text())
    setImportErrors(errors)
    if (errors.length > 0) return
    if (!title.trim()) setTitle(file.name.replace(/\.csv$/i, ''))
    setQuestions((list) => [...list, ...imported])
    toast.success(`Imported ${imported.length} questions. Review, then save.`)
  }

  // For reusing last year's questions, e.g. replace "2026" with "2027" in the title, labels and choices.
  function replaceAll() {
    if (!findText) return
    const swap = (text: string) => text.split(findText).join(replaceText)
    setTitle(swap)
    setQuestions((list) =>
      list.map((q) => ({
        ...q,
        label: swap(q.label),
        ...(q.labelHtml ? { labelHtml: swap(q.labelHtml) } : {}),
        ...(q.description ? { description: swap(q.description) } : {}),
        ...(q.options ? { options: q.options.map(swap) } : {}),
      })),
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const cleaned = cleanQuestions(questions)
    if (cleaned.length === 0) {
      toast.error('Add at least one question.')
      return
    }
    const questionError = questionsError(cleaned)
    if (questionError) {
      toast.error(questionError)
      return
    }

    const input = { title: title.trim(), questions: cleaned }

    setIsSubmitting(true)
    try {
      if (isEditing) {
        await updateQuestionnaireTemplate(template.id, input)
        toast.success('Template updated.')
      } else {
        await createQuestionnaireTemplate(input)
        toast.success('Template created.')
        setQuestions([])
        setTitle('')
      }
      setOpen(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant={isEditing ? 'outline' : 'default'} size={isEditing ? 'sm' : 'default'}>
            {isEditing ? 'Edit' : 'New Template'}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[95vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Questionnaire Template' : 'New Questionnaire Template'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              name="title"
              placeholder="e.g. Standard International Tour Questionnaire"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <details className="group rounded-md border border-border">
            <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <ChevronRightIcon className="text-muted-foreground size-4 shrink-0 transition-transform group-open:rotate-90" />
              Import from CSV &amp; find/replace
            </summary>
            <div className="flex flex-col gap-3 border-t border-border p-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="import-csv">Import from CSV</Label>
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="px-0"
                    onClick={() => downloadTextFile('questionnaire-template.csv', QUESTIONS_CSV_TEMPLATE, 'text/csv')}
                  >
                    Download template
                  </Button>
                </div>
                <Input
                  id="import-csv"
                  type="file"
                  accept=".csv"
                  onChange={(e) => {
                    void importCsv(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
                {importErrors.length > 0 && (
                  <ul className="text-destructive max-h-40 list-disc overflow-y-auto pl-5 text-sm">
                    {importErrors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="find-text">Find &amp; replace (e.g. a year or date)</Label>
                <div className="flex gap-2">
                  <Input id="find-text" placeholder="Find, e.g. 2026" value={findText} onChange={(e) => setFindText(e.target.value)} />
                  <Input placeholder="Replace with, e.g. 2027" value={replaceText} onChange={(e) => setReplaceText(e.target.value)} />
                  <Button type="button" variant="outline" onClick={replaceAll} disabled={!findText}>
                    Replace all
                  </Button>
                </div>
              </div>
            </div>
          </details>

          <div className="flex flex-col gap-1.5">
            <Label>Questions</Label>
            <QuestionCardsEditor title={title} questions={questions} onChange={setQuestions} />
          </div>

          <DialogFooter>
            <Button type="submit" loading={isSubmitting}>
              {isEditing ? 'Save Changes' : 'Create Template'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
