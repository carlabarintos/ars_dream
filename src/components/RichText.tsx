import { cn } from '@/lib/utils'
import { sanitizeHtml } from '@/lib/safe-html'

/** Shows admin-written formatting (bold, italics, lists, links) safely. */
export function RichText({ html, className }: { html: string; className?: string }) {
  return (
    <span
      className={cn(
        'block [&_a]:text-primary [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
    />
  )
}
