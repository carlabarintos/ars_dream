import { useRef, useState, type ComponentType } from 'react'
import { toast } from 'sonner'
import {
  AlignLeftIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleDotIcon,
  CopyIcon,
  EyeIcon,
  HashIcon,
  HeadingIcon,
  ImageIcon,
  PencilIcon,
  PlusIcon,
  SeparatorHorizontalIcon,
  SquareCheckIcon,
  TextIcon,
  ToggleLeftIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { MarathonQuestion, QuestionType } from '@/types'

import { uploadMarathonBanner } from '@/features/marathons/api'
import { QuestionField } from '@/features/registrations/QuestionField'
import {
  isChoiceQuestion,
  getBannerUrl,
  isContentOnly,
  isQuestionAnswered,
  QUESTION_TYPE_LABELS,
  splitIntoPages,
} from '@/features/registrations/registration-flow'
import { htmlToText, textToHtml } from '@/lib/safe-html'

import { FileUploadButton } from './FileUploadButton'
import { RichTextEditor } from './RichTextEditor'

const TYPE_ICONS: Record<QuestionType, ComponentType<{ className?: string }>> = {
  text: TextIcon,
  paragraph: AlignLeftIcon,
  radio: CircleDotIcon,
  checkboxes: SquareCheckIcon,
  dropdown: ChevronDownIcon,
  bool: ToggleLeftIcon,
  int: HashIcon,
  date: CalendarIcon,
  section: SeparatorHorizontalIcon,
  info: HeadingIcon,
  banner: ImageIcon,
}

/** One-click options for an acknowledgement checkbox, e.g. under a block of terms. */
const CHECKBOX_PRESETS = ['Noted', 'I agree', 'I accept and understand']

export const newQuestion = (): MarathonQuestion => ({
  id: crypto.randomUUID(),
  label: '',
  type: 'radio',
  required: false,
  options: ['Option 1'],
})

/** Trims what the admin typed and drops blank questions/options, ready to save. Firestore rejects `undefined`, so absent fields are left out. */
export function cleanQuestions(questions: MarathonQuestion[]): MarathonQuestion[] {
  return questions
    .map((q) => ({ ...q, description: q.description && htmlToText(q.description) ? q.description : '' }))
    // An untitled section still breaks the page, and an untitled text block may be all description.
    .filter((q) => q.type === 'section' || q.label.trim() || (q.type === 'info' && q.description) || (q.type === 'banner' && q.imageUrl))
    .map(({ options, description, labelHtml, imageUrl, color, ...q }) => ({
      ...q,
      ...(imageUrl ? { imageUrl } : {}),
      ...(color ? { color } : {}),
      label: q.label.trim(),
      required: !isContentOnly(q.type) && q.required,
      ...(labelHtml && q.label.trim() ? { labelHtml } : {}),
      ...(description ? { description } : {}),
      ...(isChoiceQuestion(q.type)
        ? { options: [...new Set((options ?? []).map((o) => o.trim()).filter(Boolean))] }
        : {}),
    }))
}

/** The first problem that should block saving, or null. Expects cleanQuestions output. */
export function questionsError(questions: MarathonQuestion[]) {
  const empty = questions.find((q) => isChoiceQuestion(q.type) && (q.options ?? []).length === 0)
  return empty ? `"${empty.label}" needs at least one option.` : null
}

/** Google Forms-style builder: one card per question, the selected card expanded for editing, plus a live preview. */
export function QuestionCardsEditor({
  questions,
  onChange,
  heading,
  title,
}: {
  questions: MarathonQuestion[]
  onChange: (questions: MarathonQuestion[]) => void
  /** Shown as the preview's dialog title, like the marathon title in the runner's wizard. */
  heading?: string
  /** The questionnaire's name, shown under the heading in the preview. */
  title?: string
}) {
  const [activeId, setActiveId] = useState<string | null>(null)
  const [isPreview, setIsPreview] = useState(false)
  const [previewValues, setPreviewValues] = useState<Record<string, string>>({})
  const [previewPage, setPreviewPage] = useState(0)
  const previewPages = splitIntoPages(cleanQuestions(questions))
  const pageIndex = Math.min(previewPage, previewPages.length - 1)
  const pageItems = previewPages[pageIndex]

  // Same required-item check as the runner's wizard, so admins see where it would stop them.
  function previewNext(isSubmit: boolean) {
    if (pageItems.some((item) => item.required && !isQuestionAnswered(item, previewValues[item.id]))) {
      toast.error('Please complete all required items.')
      return
    }
    if (isSubmit) toast.success('Preview only: nothing was saved.')
    else setPreviewPage(pageIndex + 1)
  }

  // An image upload finishes after other edits may have landed, so patch the latest list, not the one it started from.
  const latest = useRef(questions)
  latest.current = questions
  const update = (id: string, patch: Partial<MarathonQuestion>) =>
    onChange(latest.current.map((q) => (q.id === id ? { ...q, ...patch } : q)))

  function insertAfter(index: number, question: MarathonQuestion) {
    onChange([...questions.slice(0, index + 1), question, ...questions.slice(index + 1)])
    setActiveId(question.id)
  }

  function move(index: number, by: -1 | 1) {
    const next = [...questions]
    ;[next[index], next[index + by]] = [next[index + by], next[index]]
    onChange(next)
  }

  function changeType(question: MarathonQuestion, type: QuestionType) {
    update(question.id, {
      type,
      ...(isChoiceQuestion(type) && !question.options?.length ? { options: ['Option 1'] } : {}),
    })
  }

  const activeIndex = questions.findIndex((q) => q.id === activeId)
  const banner = questions.find((q) => q.type === 'banner')

  // Kept as the list's first item, so it travels with the questionnaire (templates, named groups) like any other item.
  function setBanner(imageUrl: string | null) {
    const rest = latest.current.filter((q) => q.type !== 'banner')
    onChange(imageUrl ? [{ id: banner?.id ?? crypto.randomUUID(), label: '', type: 'banner', required: false, imageUrl }, ...rest] : rest)
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {banner?.imageUrl && <img src={banner.imageUrl} alt="" className="h-10 rounded-md border border-border object-cover" />}
        <FileUploadButton
          type="button"
          variant="outline"
          size="sm"
          accept="image/*"
          onFiles={async ([file]) => setBanner(await uploadMarathonBanner(file))}
        >
          <ImageIcon className="size-3.5" />
          {banner ? 'Replace banner' : 'Add banner'}
        </FileUploadButton>
        {banner && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setBanner(null)}>
            Remove banner
          </Button>
        )}
        <Button
          className="ml-auto"
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setIsPreview((v) => !v)
            setPreviewPage(0)
          }}
          disabled={questions.length === 0}
        >
          {isPreview ? <PencilIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
          {isPreview ? 'Back to editing' : 'Preview'}
        </Button>
      </div>

      {isPreview ? (
        <div className="bg-muted/50 flex flex-col items-center gap-2 rounded-md p-3 sm:p-6">
          <div className="bg-background flex w-full max-w-md flex-col gap-4 rounded-xl border border-border p-5 shadow-sm">
            <div className="flex flex-col gap-1.5">
              <p className="font-display text-2xl leading-none tracking-wide">{heading?.trim() || 'Marathon title'}</p>
              <p className="text-muted-foreground text-sm">{title?.trim() || 'Questionnaire'}</p>
            </div>
            {getBannerUrl(questions) && <img src={getBannerUrl(questions)} alt="" className="w-full rounded-lg border border-border" />}
            {previewPages.length > 1 && (
              <p className="text-muted-foreground text-xs">
                Page {pageIndex + 1} of {previewPages.length}
              </p>
            )}
            {pageItems.map((question) => (
              <QuestionField
                key={question.id}
                question={question}
                value={previewValues[question.id]}
                onChange={(value) => setPreviewValues((values) => ({ ...values, [question.id]: value }))}
              />
            ))}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" disabled={pageIndex === 0} onClick={() => setPreviewPage(pageIndex - 1)}>
                <ChevronLeftIcon />
                Back
              </Button>
              {pageIndex < previewPages.length - 1 ? (
                <Button type="button" onClick={() => previewNext(false)}>
                  Next
                  <ChevronRightIcon />
                </Button>
              ) : (
                <Button type="button" onClick={() => previewNext(true)}>
                  Submit Answers
                </Button>
              )}
            </div>
          </div>
          <p className="text-muted-foreground text-xs">What the runner sees. Nothing you enter here is saved.</p>
        </div>
      ) : (
        <>
          {questions.every((q) => q.type === 'banner') && (
            <p className="text-muted-foreground rounded-md border border-dashed border-border p-3 text-center text-xs">
              No questions yet.
            </p>
          )}

          {questions.map((question, index) => {
            if (question.type === 'banner') return null
            const Icon = TYPE_ICONS[question.type]
            if (isContentOnly(question.type) && question.id !== activeId) {
              const isSection = question.type === 'section'
              return (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => setActiveId(question.id)}
                  className={cn(
                    'hover:border-primary/50 flex items-center gap-3 rounded-md border border-border p-3 text-left text-sm transition-colors',
                    isSection ? 'bg-primary/10 mt-3' : 'bg-background',
                  )}
                  style={question.color ? { borderLeft: `4px solid ${question.color}` } : undefined}
                >
                  <Icon className="text-muted-foreground size-4 shrink-0" />
                  <span className="flex-1 font-semibold">
                    {question.label || (
                      <span className="text-muted-foreground italic">{isSection ? 'Untitled section' : 'Untitled text'}</span>
                    )}
                  </span>
                  <Badge variant="secondary">{isSection ? 'New page' : 'Text only'}</Badge>
                </button>
              )
            }
            if (question.id !== activeId) {
              return (
                <button
                  key={question.id}
                  type="button"
                  onClick={() => setActiveId(question.id)}
                  className="bg-background hover:border-primary/50 flex items-start gap-3 rounded-md border border-border p-3 text-left text-sm transition-colors"
                  style={question.color ? { borderLeft: `4px solid ${question.color}` } : undefined}
                >
                  <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <span className="flex-1 whitespace-pre-line">
                    {question.label || <span className="text-muted-foreground italic">Untitled question</span>}
                    {question.required && <span className="text-destructive"> *</span>}
                    {isChoiceQuestion(question.type) && (question.options ?? []).length > 0 && (
                      <span className="text-muted-foreground mt-1 block text-xs">{question.options!.join(' · ')}</span>
                    )}
                  </span>
                  <Badge variant="secondary">{QUESTION_TYPE_LABELS[question.type]}</Badge>
                </button>
              )
            }

            const options = question.options ?? []
            const setOption = (i: number, value: string) =>
              update(question.id, { options: options.map((o, j) => (j === i ? value : o)) })
            return (
              <div key={question.id} className="bg-background border-primary flex flex-col gap-3 rounded-md border border-l-4 p-4">
                <RichTextEditor
                  key={`${question.id}-label`}
                  initialHtml={question.labelHtml ?? textToHtml(question.label)}
                  onChange={(html) => update(question.id, { labelHtml: html, label: htmlToText(html) })}
                  placeholder={
                    question.type === 'section' ? 'Section title (starts a new page)' : question.type === 'info' ? 'Title' : 'Question'
                  }
                  className="bg-muted/40 min-h-10"
                />
                <RichTextEditor
                  key={`${question.id}-description`}
                  initialHtml={question.description}
                  onChange={(html) => update(question.id, { description: html })}
                  placeholder={question.type === 'info' ? 'Text' : 'Description (optional)'}
                  className={question.type === 'info' ? 'min-h-20' : 'min-h-8 text-xs'}
                />

                {!isContentOnly(question.type) && (
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground text-xs">Answer type</span>
                    <Select value={question.type} onValueChange={(value) => changeType(question, value as QuestionType)}>
                      <SelectTrigger className="h-8 w-48 [&>span]:flex [&>span]:items-center [&>span]:gap-2">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).filter((type) => !isContentOnly(type)).map((type) => {
                          const TypeIcon = TYPE_ICONS[type]
                          return (
                            <SelectItem key={type} value={type}>
                              <TypeIcon className="size-4" />
                              {QUESTION_TYPE_LABELS[type]}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {isChoiceQuestion(question.type) ? (
                  <div className="flex flex-col gap-1.5">
                    {options.map((option, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="text-muted-foreground w-5 text-center text-xs">
                          {question.type === 'radio' ? '○' : question.type === 'checkboxes' ? '☐' : `${i + 1}.`}
                        </span>
                        <Input
                          value={option}
                          onChange={(e) => setOption(i, e.target.value)}
                          // Enter adds the next option, like Google Forms.
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return
                            e.preventDefault()
                            update(question.id, { options: [...options.slice(0, i + 1), '', ...options.slice(i + 1)] })
                          }}
                          autoFocus={option === '' && i === options.length - 1}
                          className={cn('h-8', options.indexOf(option) !== i && option && 'border-destructive')}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-8"
                          onClick={() => update(question.id, { options: options.filter((_, j) => j !== i) })}
                          aria-label="Remove option"
                        >
                          <XIcon className="size-4" />
                        </Button>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        onClick={() => update(question.id, { options: [...options, ''] })}
                      >
                        Add option
                      </Button>
                      {question.type === 'checkboxes' &&
                        CHECKBOX_PRESETS.map((preset) => (
                          <Button
                            key={preset}
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8"
                            disabled={options.includes(preset)}
                            // Replaces the untouched "Option 1" a new question starts with.
                            onClick={() =>
                              update(question.id, {
                                options: [...(options.length === 1 && options[0] === 'Option 1' ? [] : options), preset],
                              })
                            }
                          >
                            <PlusIcon className="size-3.5" />
                            {preset}
                          </Button>
                        ))}
                    </div>
                  </div>
                ) : question.type === 'bool' ? (
                  <p className="text-muted-foreground text-xs">The runner picks Yes or No.</p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {question.imageUrl && (
                    <img src={question.imageUrl} alt="" className="h-12 rounded-md border border-border object-cover" />
                  )}
                  <FileUploadButton
                    type="button"
                    variant="outline"
                    size="sm"
                    accept="image/*"
                    onFiles={async ([file]) => update(question.id, { imageUrl: await uploadMarathonBanner(file) })}
                  >
                    <ImageIcon className="size-3.5" />
                    {question.imageUrl ? 'Replace image' : 'Add image'}
                  </FileUploadButton>
                  {question.imageUrl && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => update(question.id, { imageUrl: '' })}>
                      Remove image
                    </Button>
                  )}
                  <label className="text-muted-foreground ml-auto flex items-center gap-2 text-xs">
                    Colour
                    <input
                      type="color"
                      className="size-8 cursor-pointer rounded border border-border bg-transparent"
                      value={question.color || '#141a26'}
                      onChange={(e) => update(question.id, { color: e.target.value })}
                    />
                  </label>
                  {question.color && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => update(question.id, { color: '' })}>
                      Reset
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1 border-t border-border pt-2">
                  <Button type="button" variant="ghost" size="icon" disabled={index === 0 || questions[index - 1].type === 'banner'} onClick={() => move(index, -1)} aria-label="Move up">
                    <ArrowUpIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={index === questions.length - 1}
                    onClick={() => move(index, 1)}
                    aria-label="Move down"
                  >
                    <ArrowDownIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => insertAfter(index, { ...question, id: crypto.randomUUID() })}
                    aria-label="Duplicate"
                  >
                    <CopyIcon className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onChange(questions.filter((q) => q.id !== question.id))}
                    aria-label="Delete question"
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                  {!isContentOnly(question.type) && (
                    <label className="ml-2 flex items-center gap-2 border-l border-border pl-3 text-sm">
                      Required
                      <input
                        type="checkbox"
                        className="accent-primary size-4"
                        checked={question.required}
                        onChange={(e) => update(question.id, { required: e.target.checked })}
                      />
                    </label>
                  )}
                </div>
              </div>
            )
          })}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => insertAfter(activeIndex === -1 ? questions.length - 1 : activeIndex, newQuestion())}
            >
              <PlusIcon className="size-3.5" />
              Add question
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                insertAfter(activeIndex === -1 ? questions.length - 1 : activeIndex, {
                  id: crypto.randomUUID(),
                  label: '',
                  type: 'section',
                  required: false,
                })
              }
            >
              <SeparatorHorizontalIcon className="size-3.5" />
              Add section
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                insertAfter(activeIndex === -1 ? questions.length - 1 : activeIndex, {
                  id: crypto.randomUUID(),
                  label: '',
                  type: 'info',
                  required: false,
                })
              }
            >
              <HeadingIcon className="size-3.5" />
              Add text
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
