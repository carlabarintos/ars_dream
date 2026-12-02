import {
  BoldIcon,
  ImageIcon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  RemoveFormattingIcon,
  UnderlineIcon,
} from 'lucide-react'
import { useRef, type ChangeEvent, type ReactNode } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

/**
 * Gmail-style formatting box. Uses the browser's built-in contentEditable editing (execCommand is
 * deprecated but still supported everywhere), so no editor dependency. Uncontrolled: change `key`
 * to clear it.
 */
export function RichTextEditor({
  onChange,
  onUploadImage,
  id,
}: {
  onChange: (html: string) => void
  /** Uploads an inserted image; `url` shows it in the editor, `path` is kept on the <img> as data-storage-path. */
  onUploadImage: (file: File) => Promise<{ url: string; path: string }>
  id?: string
}) {
  const editorRef = useRef<HTMLDivElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  // Where the caret was when "Insert image" was clicked, since the file picker can take focus away.
  const savedRangeRef = useRef<Range | null>(null)

  function format(command: string, value?: string) {
    document.execCommand(command, false, value)
  }

  function saveCaret() {
    const selection = window.getSelection()
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
    savedRangeRef.current = range && editorRef.current?.contains(range.commonAncestorContainer) ? range : null
  }

  async function insertImages(files: File[], range: Range | null) {
    for (const file of files.filter((f) => f.type.startsWith('image/'))) {
      try {
        const { url, path } = await onUploadImage(file)
        const img = document.createElement('img')
        img.src = url
        img.alt = ''
        img.dataset.storagePath = path
        img.style.maxWidth = '100%'
        editorRef.current?.focus()
        const selection = window.getSelection()
        if (range && selection) {
          selection.removeAllRanges()
          selection.addRange(range)
        } else if (editorRef.current && selection) {
          selection.selectAllChildren(editorRef.current)
          selection.collapseToEnd()
        }
        format('insertHTML', img.outerHTML)
        range = null
      } catch (error) {
        toast.error(error instanceof Error ? error.message : `Couldn't upload ${file.name}`)
      }
    }
  }

  function handleImagePick(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    void insertImages(files, savedRangeRef.current)
  }

  // Pasted or dropped image files (e.g. screenshots) are uploaded like Gmail does, instead of the browser's default.
  function takeImageFiles(event: { preventDefault: () => void }, data: DataTransfer | null) {
    const files = [...(data?.files ?? [])].filter((file) => file.type.startsWith('image/'))
    if (files.length === 0) return
    event.preventDefault()
    saveCaret()
    void insertImages(files, savedRangeRef.current)
  }

  function addLink() {
    const url = window.prompt('Link URL', 'https://')
    if (url && url !== 'https://') format('createLink', url)
  }

  const tool = (label: string, icon: ReactNode, onClick: () => void) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-8"
      aria-label={label}
      title={label}
      // Keep the editor's text selection when the toolbar is clicked.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {icon}
    </Button>
  )

  return (
    <div className="rounded-md border border-input focus-within:ring-2 focus-within:ring-ring/50">
      <div className="flex flex-wrap gap-0.5 border-b border-border p-1">
        {tool('Bold', <BoldIcon />, () => format('bold'))}
        {tool('Italic', <ItalicIcon />, () => format('italic'))}
        {tool('Underline', <UnderlineIcon />, () => format('underline'))}
        {tool('Bulleted list', <ListIcon />, () => format('insertUnorderedList'))}
        {tool('Numbered list', <ListOrderedIcon />, () => format('insertOrderedList'))}
        {tool('Link', <LinkIcon />, addLink)}
        {tool('Insert image', <ImageIcon />, () => {
          saveCaret()
          imageInputRef.current?.click()
        })}
        {tool('Remove formatting', <RemoveFormattingIcon />, () => format('removeFormat'))}
      </div>
      <input ref={imageInputRef} type="file" accept="image/*" multiple className="sr-only" onChange={handleImagePick} />
      <div
        ref={editorRef}
        id={id}
        role="textbox"
        aria-multiline="true"
        contentEditable
        suppressContentEditableWarning
        className="min-h-48 px-3 py-2 text-sm outline-none [&_a]:text-primary [&_img]:my-1 [&_img]:inline-block [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        onPaste={(event) => takeImageFiles(event, event.clipboardData)}
        onDrop={(event) => takeImageFiles(event, event.dataTransfer)}
      />
    </div>
  )
}
