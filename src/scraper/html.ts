import { parseHTML } from 'linkedom'
import { extractImageSrc } from './image'

function normalizeLine(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\u200b/g, '')
    .replace(/[ \t\r\n]+/g, ' ')
    .trim()
}

function wrapInlineFormatting(raw: string, marker: string): string {
  if (!raw) return ''
  const leadingSpace = /^\s/.test(raw) ? ' ' : ''
  const trailingSpace = /\s$/.test(raw) ? ' ' : ''
  const core = raw.trim()
  if (!core) return leadingSpace || trailingSpace
  return `${leadingSpace}${marker}${core}${marker}${trailingSpace}`
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === 3) {
    return node.textContent ?? ''
  }
  if (node.nodeType !== 1) return ''

  const el = node as Element
  const tag = el.tagName.toUpperCase()

  if (tag === 'BR') return '\n'
  if (tag === 'IMG' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'INS' || tag === 'IFRAME') {
    return ''
  }

  const inner = Array.from(el.childNodes).map(serializeInlineNode).join('')
  if (!inner.trim()) return inner

  if (tag === 'STRONG' || tag === 'B') return wrapInlineFormatting(inner, '**')
  if (tag === 'EM' || tag === 'I') return wrapInlineFormatting(inner, '*')
  if (tag === 'U') return wrapInlineFormatting(inner, '_')
  if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') return wrapInlineFormatting(inner, '~~')

  return inner
}

function extractImageEntries(element: Element): string[] {
  const images = Array.from(element.querySelectorAll('img'))
  const entries: string[] = []
  for (const img of images) {
    const src = extractImageSrc(img)
    if (src) {
      entries.push(`@{${src}}`)
    }
  }
  return entries
}

function extractBlockEntries(element: Element): string[] {
  const entries: string[] = []
  const images = extractImageEntries(element)
  if (images.length > 0) {
    entries.push(...images)
  }

  const serialized = serializeInlineNode(element)
  const lines = serialized
    .split(/\r?\n/)
    .map(normalizeLine)
    .filter(Boolean)

  entries.push(...lines)
  return entries
}

export function stripHtmlText(html: string): string {
  if (!html || !html.trim()) return ''
  const { document } = parseHTML(`<div>${html}</div>`)
  const container = document.querySelector('div')
  if (!container) return ''

  for (const unwanted of container.querySelectorAll('script, style, noscript, iframe')) {
    unwanted.remove()
  }

  const blocks = Array.from(container.querySelectorAll('p, li'))
  if (blocks.length > 0) {
    const parts: string[] = []
    for (const block of blocks) {
      for (const br of block.querySelectorAll('br')) {
        br.replaceWith(document.createTextNode('\n'))
      }
      const text = (block.textContent ?? '')
        .replace(/\u00a0/g, ' ')
        .split(/\r?\n/)
        .map(line => line.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
      if (text) parts.push(text)
    }
    if (parts.length > 0) {
      return parts.join('\n\n')
    }
  }

  for (const br of container.querySelectorAll('br')) {
    br.replaceWith(document.createTextNode('\n'))
  }
  return (container.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .split(/\r?\n/)
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

export function extractArticleParagraphs(
  html: string,
  contentSelector = '.chapContent .content'
): string[] {
  const { document } = parseHTML(html)
  const rawContent = document.querySelector(contentSelector)
  if (!rawContent) {
    throw new Error(`Could not find chapter content with selector "${contentSelector}".`)
  }

  const content = rawContent.cloneNode(true) as Element
  for (const unwanted of content.querySelectorAll('script, style, noscript, iframe, ins, .adsbygoogle, h1, h2')) {
    unwanted.remove()
  }

  const paragraphNodes = Array.from(content.querySelectorAll('p'))
  if (paragraphNodes.length > 0) {
    const paragraphs = paragraphNodes
      .flatMap(extractBlockEntries)
      .filter(Boolean)
    if (paragraphs.length > 0) return paragraphs
  }

  const directImages = extractImageEntries(content)
  const serialized = serializeInlineNode(content)
  const fallback = serialized
    .split(/\r?\n/)
    .map(normalizeLine)
    .filter(Boolean)

  const combined = [...directImages, ...fallback]
  if (combined.length === 0) {
    throw new Error('The chapter content did not contain readable text.')
  }
  return combined
}
