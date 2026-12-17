import { RichText } from '@/components/RichText'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { MarathonQuestion } from '@/types'

interface QuestionFieldProps {
  question: MarathonQuestion
  value: string | undefined
  onChange: (value: string) => void
  disabled?: boolean
}

/** Scrolls a question's card into view and focuses its first input, e.g. a required item left blank. */
export function focusQuestion(id: string) {
  const card = document.querySelector<HTMLElement>(`[data-question-id="${CSS.escape(id)}"]`)
  card?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  card?.querySelector<HTMLElement>('input, textarea, button')?.focus({ preventScroll: true })
}

/** One questionnaire item as the registrant fills it in, on its own card. Also used for the admin builder's preview. */
export function QuestionField(props: QuestionFieldProps) {
  const { type, color, imageUrl, label } = props.question
  const isContent = type === 'section' || type === 'info'
  return (
    <div
      data-question-id={props.question.id}
      className={cn(
        'bg-card overflow-hidden rounded-lg border border-border p-4 shadow-xs',
        (type === 'section' || color) && 'border-t-primary border-t-4',
      )}
      // A light tint (hex + ~8% alpha) keeps the text readable in light and dark themes.
      style={color ? { borderTopColor: color, ...(isContent ? { backgroundColor: `${color}14` } : {}) } : undefined}
    >
      {imageUrl && <img src={imageUrl} alt={label} className="-mx-4 -mt-4 mb-3 block h-auto w-[calc(100%+2rem)] max-w-none" />}
      <QuestionFieldBody {...props} />
    </div>
  )
}

function QuestionFieldBody({ question, value, onChange, disabled }: QuestionFieldProps) {
  const options = question.type === 'bool' ? ['Yes', 'No'] : (question.options ?? [])
  const description = question.description && <RichText html={question.description} className="text-muted-foreground text-xs" />
  const label = question.labelHtml ? <RichText html={question.labelHtml} className="inline" /> : question.label

  if (question.type === 'section' || question.type === 'info') {
    return (
      <div className="flex flex-col gap-1">
        {question.label && <h3 className="font-semibold">{label}</h3>}
        {description}
      </div>
    )
  }

  // 'checkboxes' answers are the picked options joined by newlines, in the order the admin listed them.
  const picked = (value ?? '').split('\n').filter(Boolean)
  const togglePicked = (option: string, on: boolean) =>
    onChange(options.filter((o) => (o === option ? on : picked.includes(o))).join('\n'))

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={question.id} className="block leading-snug whitespace-pre-line">
        {label}
        {question.required && <span className="text-destructive"> *</span>}
      </Label>
      {description}
      {question.type === 'radio' || question.type === 'bool' ? (
        <div role="radiogroup" className="flex flex-col gap-2 pt-1">
          {options.map((option) => (
            <label key={option} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name={question.id}
                className="accent-primary mt-0.5 size-4"
                disabled={disabled}
                checked={value === option}
                onChange={() => onChange(option)}
              />
              {option}
            </label>
          ))}
        </div>
      ) : question.type === 'checkboxes' ? (
        <div className="flex flex-col gap-2 pt-1">
          {options.map((option) => (
            <label key={option} className="flex items-start gap-2 text-sm">
              <Checkbox
                className="mt-0.5"
                disabled={disabled}
                checked={picked.includes(option)}
                onCheckedChange={(v) => togglePicked(option, v === true)}
              />
              {option}
            </label>
          ))}
        </div>
      ) : question.type === 'dropdown' ? (
        <Select disabled={disabled} value={value ?? ''} onValueChange={onChange}>
          <SelectTrigger id={question.id} className="h-auto min-h-10 text-left whitespace-normal">
            <SelectValue placeholder="Select…" />
          </SelectTrigger>
          <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : question.type === 'paragraph' ? (
        <Textarea id={question.id} rows={3} disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input
          id={question.id}
          disabled={disabled}
          type={question.type === 'int' ? 'number' : question.type === 'date' ? 'date' : 'text'}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}
