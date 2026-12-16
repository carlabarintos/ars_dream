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
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * Gmail-style formatting box. Uses the browser's built-in contentEditable editing (execCommand is
 * deprecated but still supported everywhere), so no editor dependency. Uncontrolled: change `key`
 * to clear it.
 */
export function RichTextEditor({
  onChange,
  onUploadImage,
  id,
  initialHtml,
  className,
  placeholder,
}: {
  onChange: (html: string) => void
  /** Uploads an inserted image; `url` shows it in the editor, `path` is kept on the <img> as data-storage-path. */
  onUploadImage?: (file: File) => Promise<{ url: string; path: string }>
  id?: string
  /** Extra classes for the editing area, e.g. a smaller min height. */
  className?: string
  placeholder?: string
  /** Starting content, e.g. a saved signature. Only read on mount. */
  initialHtml?: string
}) {
  const editorRef = useRef<HTMLDivElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  // Where the caret was when "Insert image" was clicked, since the file picker can take focus away.
  const savedRangeRef = useRef<Range | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  // The clicked image, shown with a resize handle and size buttons. `version` re-renders after a resize.
  const [selectedImage, setSelectedImage] = useState<{ img: HTMLImageElement; version: number } | null>(null)

  // Set once, not via dangerouslySetInnerHTML: React re-applies that on every re-render, wiping what was typed.
  useEffect(() => {
    if (editorRef.current && initialHtml) editorRef.current.innerHTML = initialHtml
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on mount
  }, [])

  function emitChange() {
    if (editorRef.current) onChange(editorRef.current.innerHTML)
  }

  // Width as a % of the message, so the image keeps its proportion in the email on any screen.
  function setImageWidth(img: HTMLImageElement, percent: number) {
    img.style.width = `${Math.round(Math.min(100, Math.max(5, percent)))}%`
    img.style.height = 'auto'
    setSelectedImage({ img, version: Date.now() })
    emitChange()
  }

  function startResize(event: PointerEvent<HTMLDivElement>) {
    if (!selectedImage || !editorRef.current) return
    event.preventDefault()
    const { img } = selectedImage
    const startX = event.clientX
    const startWidth = img.getBoundingClientRect().width
    const contentWidth = editorRef.current.clientWidth - 24 // minus px-3 padding
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    const move = (moveEvent: globalThis.PointerEvent) =>
      setImageWidth(img, ((startWidth + moveEvent.clientX - startX) / contentWidth) * 100)
    const stop = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', stop)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', stop)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    setSelectedImage(null)
    if (event.key !== 'Tab') return
    const inList = !!window.getSelection()?.anchorNode?.parentElement?.closest('li')
    // Outside a list, Shift+Tab still leaves the box so keyboard users aren't trapped in it.
    if (event.shiftKey && !inList) return
    event.preventDefault()
    if (inList) format(event.shiftKey ? 'outdent' : 'indent')
    else format('insertHTML', '&nbsp;&nbsp;&nbsp;&nbsp;')
  }

  function format(command: string, value?: string) {
    document.execCommand(command, false, value)
  }

  function saveCaret() {
    const selection = window.getSelection()
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
    savedRangeRef.current = range && editorRef.current?.contains(range.commonAncestorContainer) ? range : null
  }

  async function insertImages(files: File[], range: Range | null) {
    if (!onUploadImage) return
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

  function renderImageResizer() {
    const { img } = selectedImage!
    const frame = frameRef.current!.getBoundingClientRect()
    const box = img.getBoundingClientRect()
    const style = { left: box.left - frame.left, top: box.top - frame.top, width: box.width, height: box.height }
    const size = (label: string, percent: number) => (
      <button
        type="button"
        className="hover:bg-secondary rounded px-2 py-0.5"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setImageWidth(img, percent)}
      >
        {label}
      </button>
    )
    return (
      <>
        <div className="pointer-events-none absolute ring-2 ring-primary" style={style} />
        <div
          role="slider"
          aria-label="Resize image"
          aria-valuenow={Math.round(parseFloat(img.style.width) || 100)}
          className="absolute size-3 translate-x-[-50%] translate-y-[-50%] cursor-nwse-resize touch-none rounded-sm border border-white bg-primary"
          style={{ left: style.left + style.width, top: style.top + style.height }}
          onPointerDown={startResize}
        />
        <div
          className="absolute z-10 flex gap-0.5 rounded-md border border-border bg-popover p-0.5 text-xs shadow-md"
          style={{ left: style.left, top: style.top + style.height + 6 }}
        >
          {size('Small', 25)}
          {size('Medium', 50)}
          {size('Large', 75)}
          {size('Full width', 100)}
          <button
            type="button"
            className="hover:bg-secondary rounded px-2 py-0.5 text-destructive"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              img.remove()
              setSelectedImage(null)
              emitChange()
            }}
          >
            Remove
          </button>
        </div>
      </>
    )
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
        {onUploadImage &&
          tool('Insert image', <ImageIcon />, () => {
            saveCaret()
            imageInputRef.current?.click()
          })}
        {tool('Remove formatting', <RemoveFormattingIcon />, () => format('removeFormat'))}
      </div>
      <input ref={imageInputRef} type="file" accept="image/*" multiple className="sr-only" onChange={handleImagePick} />
      <div ref={frameRef} className="relative">
        <div
          ref={editorRef}
          id={id}
          role="textbox"
          aria-multiline="true"
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          className={cn(
            'min-h-48 px-3 py-2 text-sm outline-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] [&_a]:text-primary [&_img]:my-1 [&_img]:inline-block [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6',
            className,
          )}
          onInput={(event) => onChange(event.currentTarget.innerHTML)}
          onPaste={(event) => takeImageFiles(event, event.clipboardData)}
          onDrop={(event) => takeImageFiles(event, event.dataTransfer)}
          onKeyDown={handleKeyDown}
          onClick={(event) =>
            setSelectedImage(event.target instanceof HTMLImageElement ? { img: event.target, version: Date.now() } : null)
          }
        />
        {selectedImage && frameRef.current?.contains(selectedImage.img) && renderImageResizer()}
      </div>
    </div>
  )
}
