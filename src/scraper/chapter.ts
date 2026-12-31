import { parseHTML } from 'linkedom'
import { logger } from '../utilities'
import { BASE_URL, tamHoanClient } from './client'
import { extractBookSlug, extractChapterNumberFromTitle, saveStoryId } from './bookDetail'
import { extractArticleParagraphs } from './html'
import { fetchImageAsAssetUrl } from './image'

function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\u200b/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function resolveChapterUrl(chapterRef: string, bookRef?: string): string {
  const trimmed = String(chapterRef || '').trim()
  if (!trimmed) {
    throw new Error('Invalid chapterRef: expected a non-empty chapter identifier or URL.')
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  const clean = trimmed.replace(/^\/+/, '').replace(/\/+$/, '')
  if (clean.includes('/')) {
    return `${BASE_URL}/${clean}`
  }
  if (bookRef) {
    const slug = extractBookSlug(bookRef)
    if (slug) {
      return `${BASE_URL}/${slug}/${clean}`
    }
  }
  return `${BASE_URL}/${clean}`
}

function parseChapterLdJson(document: Document): {
  headline?: string
  url?: string
  datePublished?: string
  dateModified?: string
} {
  const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
  for (const script of scripts) {
    const raw = (script.textContent || '').trim()
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      if (parsed['@type'] === 'Chapter') {
        return {
          headline: typeof parsed.headline === 'string' ? cleanText(parsed.headline) : undefined,
          url: typeof parsed.url === 'string' ? parsed.url.trim() : undefined,
          datePublished: typeof parsed.datePublished === 'string' ? parsed.datePublished.trim() : undefined,
          dateModified: typeof parsed.dateModified === 'string' ? parsed.dateModified.trim() : undefined
        }
      }
    } catch {
      // Ignore invalid JSON-LD
    }
  }
  return {}
}

function parseIsoDate(raw?: string): string {
  if (raw) {
    const parsed = Date.parse(raw)
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString()
  }
  return new Date().toISOString()
}

export function parseChapterHtml(
  html: string,
  chapterRef: string,
  bookRef?: string
): { chapter: ScraperChapter; storyId: number | null } {
  const paragraphs = extractArticleParagraphs(html, '.chapContent .content')
  const { document } = parseHTML(html)
  const ldJson = parseChapterLdJson(document)

  // Chapter title
  let chapterName =
    cleanText(document.querySelector('.chapContent .content h2')?.textContent) ||
    cleanText(document.querySelector('.breadcrumb .breadcrumb-item.active')?.textContent) ||
    ''

  if (!chapterName && ldJson.headline) {
    chapterName = ldJson.headline.split('–')[0]?.trim() || ldJson.headline
  }
  if (!chapterName) {
    const pageTitle = cleanText(document.querySelector('title')?.textContent)
    chapterName = pageTitle.split(/[–|]/)[0]?.trim() || `Chương ${chapterRef}`
  }

  // Book slug
  const breadcrumbBookLink = document.querySelector('.breadcrumb a[href*="/truyen/"]')?.getAttribute('href') || ''
  let bookSlug = extractBookSlug(breadcrumbBookLink)
  if (!bookSlug && bookRef) {
    bookSlug = extractBookSlug(bookRef)
  }
  if (!bookSlug) {
    const urlPath = (ldJson.url || chapterRef).replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '')
    const segments = urlPath.split('/').filter(Boolean)
    if (segments.length >= 2) {
      bookSlug = segments[0]
    }
  }

  // Numeric story ID (tid) & chapter ID (cid)
  let storyId: number | null = null
  const tidAttr =
    document.querySelector('.selectChap[data-tid], .showChapList[data-tid]')?.getAttribute('data-tid') ||
    document.querySelector('.comments-chap[data-productid]')?.getAttribute('data-productid')
  if (tidAttr && /^\d+$/.test(tidAttr.trim())) {
    const parsedTid = parseInt(tidAttr.trim(), 10)
    if (parsedTid > 0) storyId = parsedTid
  }

  let cidStr =
    document.querySelector('.selectChap[data-cid], .showChapList[data-cid]')?.getAttribute('data-cid')?.trim() ||
    ''
  if (!cidStr) {
    const urlCandidate = ldJson.url || chapterRef
    const idMatch = urlCandidate.replace(/[?#].*$/, '').match(/(?:\/|-)(\d+)$/)
    if (idMatch && idMatch[1]) cidStr = idMatch[1]
  }

  const normalizedRef = String(chapterRef || '')
    .replace(/^https?:\/\/[^/]+/i, '')
    .split(/[?#]/)[0]
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')

  const chapterId = bookSlug && cidStr ? `${bookSlug}/${cidStr}` : (normalizedRef || cidStr || chapterRef)
  const chapterNumber = extractChapterNumberFromTitle(chapterName, 1)

  const createdAt = parseIsoDate(ldJson.datePublished)
  const updatedAt = parseIsoDate(ldJson.dateModified || ldJson.datePublished)

  const chapter: ScraperChapter = {
    chapter_id: chapterId,
    chapter_name: chapterName,
    chapter_number: chapterNumber,
    ...(bookSlug ? { book_id: bookSlug } : {}),
    content: paragraphs,
    total_index: paragraphs.length,
    status: 'ongoing',
    created_at: createdAt,
    updated_at: updatedAt
  }

  return { chapter, storyId }
}

export async function convertChapterImagesToAssetUrl(paragraphs: string[]): Promise<string[]> {
  if (!Array.isArray(paragraphs) || paragraphs.length === 0) return paragraphs

  return Promise.all(
    paragraphs.map(async paragraph => {
      if (typeof paragraph === 'string' && paragraph.startsWith('@{') && paragraph.endsWith('}')) {
        const imageUrl = paragraph.slice(2, -1).trim()
        if (
          imageUrl &&
          !imageUrl.startsWith('data:') &&
          !imageUrl.startsWith('novel-ext:') &&
          !imageUrl.startsWith('novel-media:')
        ) {
          try {
            const resolved = await fetchImageAsAssetUrl(imageUrl)
            if (resolved) return `@{${resolved}}`
          } catch (err) {
            await logger.warn(`[Chapter] Failed to convert chapter image ${imageUrl}:`, err)
          }
        }
      }
      return paragraph
    })
  )
}

export async function fetchChapter(chapterRef: string, bookRef?: string): Promise<ScraperChapter> {
  const targetUrl = resolveChapterUrl(chapterRef, bookRef)
  const html = await tamHoanClient.fetchText(targetUrl)
  const { chapter, storyId } = parseChapterHtml(html, chapterRef, bookRef)

  if (storyId && chapter.book_id) {
    await saveStoryId(String(chapter.book_id), storyId)
  }

  chapter.content = await convertChapterImagesToAssetUrl(chapter.content)
  return chapter
}
