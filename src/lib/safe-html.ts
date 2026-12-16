// Formatting the questionnaire editor can produce. Anything else is unwrapped to its text.
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'A', 'UL', 'OL', 'LI', 'BR', 'P', 'DIV'])
// Dropped with their contents, since their text isn't meant to be read.
const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'NOSCRIPT'])

/**
 * Rebuilds `html` from scratch keeping only ALLOWED_TAGS, no attributes except a link's http(s)/mailto
 * href, so admin-written formatting can be shown to registrants with dangerouslySetInnerHTML.
 * DOMParser documents are inert: nothing in `html` runs or loads while it's parsed.
 */
export function sanitizeHtml(html: string) {
  const source = new DOMParser().parseFromString(html, 'text/html')
  const out = document.implementation.createHTMLDocument('')
  const copy = (from: Node, to: Node) => {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        to.appendChild(out.createTextNode(node.textContent ?? ''))
      } else if (node instanceof Element) {
        const tag = node.tagName.toUpperCase()
        if (DROPPED_TAGS.has(tag)) continue
        if (!ALLOWED_TAGS.has(tag)) {
          copy(node, to)
          continue
        }
        const element = out.createElement(tag)
        if (tag === 'A') {
          const href = node.getAttribute('href')?.trim() ?? ''
          if (/^(https?:|mailto:)/i.test(href)) {
            element.setAttribute('href', href)
            element.setAttribute('target', '_blank')
            element.setAttribute('rel', 'noopener noreferrer')
          }
        }
        copy(node, element)
        to.appendChild(element)
      }
    }
  }
  copy(source.body, out.body)
  return out.body.innerHTML
}

/** Plain text of `html`, keeping line breaks from <br> and block ends. */
export function htmlToText(html: string) {
  const withBreaks = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n')
  const text = new DOMParser().parseFromString(withBreaks, 'text/html').body.textContent ?? ''
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

/** Plain text as HTML, keeping its line breaks. */
export function textToHtml(text: string) {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML.replace(/\n/g, '<br>')
}
