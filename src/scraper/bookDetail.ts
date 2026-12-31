import { parseHTML } from 'linkedom'
import { logger, storage } from '../utilities'
import { BASE_URL, tamHoanClient } from './client'
import { stripHtmlText } from './html'
import { extractImageSrc, fetchImageAsAssetUrl, normalizeImageUrl } from './image'
import { TAMHOAN_CATEGORIES } from './search'

export const CHAPTERS_PER_VOLUME = 100
const STORAGE_STORY_ID_CACHE_KEY = 'tamhoan_story_ids_v1'

const storyIdCache = new Map<string, number>()

export interface MobileChapterItem {
  id: number | string
  name?: string
  chap_number?: string
  alias_number?: string
  truyen_alias?: string
}

export interface MobileChapterResponse {
  view?: string
  data?: MobileChapterItem[]
}

export interface ParsedBookMeta {
  detail: ScraperBookDetail
  storyId: number | null
  firstChapterId: number | null
}

export function parseInteger(str: string | null | undefined): number {
  if (!str) return 0
  const cleaned = String(str).replace(/[^\d]/g, '')
  const val = parseInt(cleaned, 10)
  return Number.isNaN(val) ? 0 : val
}

export function extractBookSlug(bookRef: string): string {
  let clean = String(bookRef || '').trim()
  if (!clean) return ''
  clean = clean.replace(/^https?:\/\/[^/]+/i, '')
  clean = clean.split(/[?#]/)[0]
  clean = clean.replace(/^\/+/, '').replace(/\/+$/, '')
  if (clean.startsWith('truyen/')) {
    clean = clean.slice('truyen/'.length)
  }
  // If passed a chapter ref like "tang-phong/449933", take the first segment
  const firstSegment = clean.split('/')[0]
  return firstSegment || clean
}

export function resolveBookUrl(bookRef: string): string {
  const trimmed = String(bookRef || '').trim()
  if (/^https?:\/\/[^/]+\/truyen\/[^/?#]+/i.test(trimmed)) {
    return trimmed
  }
  const slug = extractBookSlug(trimmed)
  if (!slug) {
    throw new Error('Invalid bookRef: expected a non-empty book slug or URL.')
  }
  return `${BASE_URL}/truyen/${slug}`
}

export async function saveStoryId(slug: string, storyId: number): Promise<void> {
  const cleanSlug = extractBookSlug(slug)
  if (!cleanSlug || !Number.isInteger(storyId) || storyId <= 0) return
  storyIdCache.set(cleanSlug, storyId)
  try {
    const existing = await storage.get<Record<string, number>>(STORAGE_STORY_ID_CACHE_KEY)
    const nextMap: Record<string, number> =
      existing && typeof existing === 'object' && !('arrayBuffer' in existing)
        ? { ...(existing as Record<string, number>) }
        : {}
    nextMap[cleanSlug] = storyId
    // Keep cache bounded to 300 entries
    const keys = Object.keys(nextMap)
    if (keys.length > 300) {
      delete nextMap[keys[0]]
    }
    await storage.set(STORAGE_STORY_ID_CACHE_KEY, nextMap)
  } catch {
    // Ignore storage errors if unavailable
  }
}

export async function getCachedStoryId(bookRef: string): Promise<number | null> {
  const trimmed = String(bookRef || '').trim()
  if (/^\d+$/.test(trimmed)) {
    const numeric = parseInt(trimmed, 10)
    return numeric > 0 ? numeric : null
  }
  const slug = extractBookSlug(trimmed)
  if (!slug) return null
  if (storyIdCache.has(slug)) {
    return storyIdCache.get(slug)!
  }
  try {
    const existing = await storage.get<Record<string, number>>(STORAGE_STORY_ID_CACHE_KEY)
    if (existing && typeof existing === 'object' && !('arrayBuffer' in existing)) {
      const val = (existing as Record<string, number>)[slug]
      if (typeof val === 'number' && Number.isInteger(val) && val > 0) {
        storyIdCache.set(slug, val)
        return val
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null
}

function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\u200b/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function formatChapterTitle(chapNumber?: string, name?: string): string {
  const left = cleanText(chapNumber)
  const right = cleanText(name)
  if (left && right) {
    if (left.toLowerCase().includes(right.toLowerCase())) return left
    return `${left}: ${right}`
  }
  return left || right || 'Chương'
}

export function extractChapterNumberFromTitle(title: string, fallback: number): number {
  const cleaned = cleanText(title)
  const match =
    cleaned.match(/(?:chương|chap|c)\s*(\d+)/i) ||
    cleaned.match(/\b(\d+)\b/)
  if (match && match[1]) {
    const num = parseInt(match[1], 10)
    if (!Number.isNaN(num) && num > 0) return num
  }
  return fallback > 0 ? fallback : 1
}

function extractExplicitVolumeNumber(title: string): number | null {
  const cleaned = cleanText(title)
  const match = cleaned.match(/^(?:q|quyển|quyen|tập|tap)\s*(\d+)\b/i)
  if (match && match[1]) {
    const num = parseInt(match[1], 10)
    if (!Number.isNaN(num) && num > 0) return num
  }
  return null
}

export function groupChaptersIntoVolumes(
  chapters: ScraperBookDetail['volumes'][number]['chapters'],
  bookId: number | string,
  chunkSize = CHAPTERS_PER_VOLUME
): ScraperBookDetail['volumes'] {
  if (!Array.isArray(chapters) || chapters.length === 0) {
    return [
      {
        volume_id: `${bookId}/1`,
        volume_name: 'Danh sách chương',
        volume_number: 1,
        chapters: []
      }
    ]
  }

  // Detect whether chapters use multiple explicit volume prefixes (e.g. Q1, Q2, Quyển 1, Quyển 2)
  const distinctVolumeNums = new Set<number>()
  for (const ch of chapters) {
    const volNum = extractExplicitVolumeNumber(ch.chapter_name)
    if (volNum !== null) distinctVolumeNums.add(volNum)
  }

  if (distinctVolumeNums.size >= 2) {
    const volumeBuckets = new Map<number, ScraperBookDetail['volumes'][number]['chapters']>()
    const volumeOrder: number[] = []
    let currentVolNum = Math.min(...distinctVolumeNums)

    for (const ch of chapters) {
      const explicitVol = extractExplicitVolumeNumber(ch.chapter_name)
      if (explicitVol !== null) {
        currentVolNum = explicitVol
      }
      if (!volumeBuckets.has(currentVolNum)) {
        volumeBuckets.set(currentVolNum, [])
        volumeOrder.push(currentVolNum)
      }
      volumeBuckets.get(currentVolNum)!.push(ch)
    }

    return volumeOrder.map((volNum, idx) => {
      const volChapters = volumeBuckets.get(volNum)!.map((ch, cIdx) => ({
        ...ch,
        chapter_number: ch.chapter_number > 0 ? ch.chapter_number : cIdx + 1
      }))
      const resolvedVolNum = idx + 1
      return {
        volume_id: `${bookId}/${resolvedVolNum}`,
        volume_name: `Quyển ${volNum}`,
        volume_number: resolvedVolNum,
        chapters: volChapters
      }
    })
  }

  // Single flat list: keep single volume if <= chunkSize, otherwise split into chunks of chunkSize
  if (chapters.length <= chunkSize) {
    return [
      {
        volume_id: `${bookId}/1`,
        volume_name: 'Danh sách chương',
        volume_number: 1,
        chapters: chapters.map((ch, idx) => ({
          ...ch,
          chapter_number: ch.chapter_number > 0 ? ch.chapter_number : idx + 1
        }))
      }
    ]
  }

  const volumes: ScraperBookDetail['volumes'] = []
  for (let i = 0; i < chapters.length; i += chunkSize) {
    const chunk = chapters.slice(i, i + chunkSize).map((ch, idx) => ({
      ...ch,
      chapter_number: ch.chapter_number > 0 ? ch.chapter_number : i + idx + 1
    }))
    const volNum = Math.floor(i / chunkSize) + 1
    const startLabel = `Chương ${i + 1}`
    const endLabel = `Chương ${i + chunk.length}`
    volumes.push({
      volume_id: `${bookId}/${volNum}`,
      volume_name: `Tập ${volNum} (${startLabel} - ${endLabel})`,
      volume_number: volNum,
      chapters: chunk
    })
  }
  return volumes
}

function parseBookLdJson(document: Document): {
  name?: string
  url?: string
  image?: string
  author?: string
  dateModified?: string
  datePublished?: string
  genres?: string[]
} {
  const scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
  for (const script of scripts) {
    const raw = (script.textContent || '').trim()
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      const graph = Array.isArray(parsed['@graph'])
        ? (parsed['@graph'] as Array<Record<string, unknown>>)
        : [parsed]
      const bookNode = graph.find(item => item && item['@type'] === 'Book')
      if (!bookNode) continue

      const imgNode = bookNode.image as { url?: string } | string | undefined
      const image = typeof imgNode === 'string' ? imgNode : imgNode?.url
      const authorNode = bookNode.author as { name?: string } | string | undefined
      const author = typeof authorNode === 'string' ? authorNode : authorNode?.name
      const genres = Array.isArray(bookNode.genre)
        ? bookNode.genre.map(g => cleanText(String(g))).filter(Boolean)
        : undefined

      return {
        name: typeof bookNode.name === 'string' ? cleanText(bookNode.name) : undefined,
        url: typeof bookNode.url === 'string' ? bookNode.url.trim() : undefined,
        image: typeof image === 'string' ? image.trim() : undefined,
        author: typeof author === 'string' ? cleanText(author) : undefined,
        dateModified: typeof bookNode.dateModified === 'string' ? bookNode.dateModified.trim() : undefined,
        datePublished: typeof bookNode.datePublished === 'string' ? bookNode.datePublished.trim() : undefined,
        genres
      }
    } catch {
      // Ignore invalid JSON-LD blocks
    }
  }
  return {}
}

function mapStatusText(rawStatus: string): string {
  const lower = cleanText(rawStatus).toLowerCase()
  if (lower.includes('hoàn thành') || lower.includes('full')) return 'completed'
  if (lower.includes('tạm ngưng') || lower.includes('tạm hoãn') || lower.includes('ngưng')) return 'suspended'
  return 'ongoing'
}

function resolveCategoryId(genreName: string, href: string): string | undefined {
  const normalized = genreName.toLowerCase()
  const matched = TAMHOAN_CATEGORIES.find(c => c.label.toLowerCase() === normalized)
  if (matched) return matched.value
  const slugMatch = href.match(/\/the-loai\/([^\s/?#]+)/)
  return slugMatch?.[1]
}

export function parseBookDetailHtml(html: string, bookRef: string): ParsedBookMeta {
  const { document } = parseHTML(html)
  const ldJson = parseBookLdJson(document)

  // Determine canonical slug
  const canonicalUrl =
    document.querySelector('link[rel="canonical"]')?.getAttribute('href') ||
    document.querySelector('meta[property="og:url"]')?.getAttribute('content') ||
    ldJson.url ||
    ''

  const slug =
    extractBookSlug(canonicalUrl.includes('/truyen/') ? canonicalUrl : '') ||
    extractBookSlug(bookRef)

  if (!slug) {
    throw new Error('Could not resolve book slug from Tam Hoan book detail page.')
  }

  // Extract numeric story ID (tid) for mobile chapter list and comments API
  let storyId: number | null = null
  const idSources = [
    document.querySelector('fieldset.rating[data-tid]')?.getAttribute('data-tid'),
    document.querySelector('[data-sid]')?.getAttribute('data-sid'),
    document.querySelector('#comments-tab[data-productid]')?.getAttribute('data-productid'),
    document.querySelector('#comments_product_id')?.getAttribute('value')
  ]
  for (const rawId of idSources) {
    if (rawId && /^\d+$/.test(rawId.trim())) {
      const parsed = parseInt(rawId.trim(), 10)
      if (parsed > 0) {
        storyId = parsed
        storyIdCache.set(slug, parsed)
        break
      }
    }
  }

  const infoBox = document.querySelector('.stories-infomation')

  // Book title (must select inside .stories-infomation, NOT the header logo h1 "Tầm Hoan")
  const titleEl = infoBox?.querySelector('h1')
  let bookName = cleanText(titleEl?.textContent) || ldJson.name || ''
  if (!bookName) {
    const pageTitle = cleanText(document.querySelector('title')?.textContent)
    bookName = pageTitle.split(/[–|]/)[0]?.trim() || slug
  }

  // Cover image
  const coverImgEl = infoBox?.querySelector('.book img, img')
  let bookImage = extractImageSrc(coverImgEl, BASE_URL)
  if (!bookImage && ldJson.image) {
    bookImage = normalizeImageUrl(ldJson.image, BASE_URL)
  }
  if (!bookImage) {
    const ogImg = document.querySelector('meta[property="og:image"]')?.getAttribute('content')
    if (ogImg) bookImage = normalizeImageUrl(ogImg, BASE_URL)
  }

  // Authors
  const authors: Array<{ author_id?: string; author_name: string }> = []
  const authorLinks = Array.from((infoBox || document).querySelectorAll('a[href*="/tac-gia/"]'))
  for (const a of authorLinks) {
    const name = cleanText(a.textContent || a.getAttribute('title'))
    if (!name || authors.some(item => item.author_name === name)) continue
    const href = a.getAttribute('href') || ''
    const authorSlugMatch = href.match(/\/tac-gia\/([^\s/?#]+)/)
    authors.push({
      ...(authorSlugMatch?.[1] ? { author_id: authorSlugMatch[1] } : {}),
      author_name: name
    })
  }
  if (authors.length === 0 && ldJson.author) {
    authors.push({ author_name: ldJson.author })
  }

  // Status
  const statusEl = infoBox?.querySelector('.stories-status')
  const status = mapStatusText(statusEl?.textContent || '')

  // Genres
  const bookGenre: Array<{ category_id?: string; category_name: string }> = []
  const genreLinks = Array.from((infoBox || document).querySelectorAll('a[href*="/the-loai/"]'))
  for (const g of genreLinks) {
    const name = cleanText(g.textContent)
    if (!name || bookGenre.some(item => item.category_name === name)) continue
    const href = g.getAttribute('href') || ''
    const categoryId = resolveCategoryId(name, href)
    bookGenre.push({
      ...(categoryId ? { category_id: categoryId } : {}),
      category_name: name
    })
  }

  // Description
  const introEl = document.querySelector('.stories-intro .intro-content')
  const description = introEl ? stripHtmlText(introEl.innerHTML) : ''

  // Stats: views, chapter count, followers, comments, rating
  let views = 0
  let totalIndex = 0
  if (infoBox) {
    for (const p of Array.from(infoBox.querySelectorAll('p'))) {
      const text = cleanText(p.textContent)
      if (/lượt xem:/i.test(text)) {
        views = parseInteger(text)
      } else if (/số chương:/i.test(text)) {
        totalIndex = parseInteger(text)
      }
    }
  }

  const follow = parseInteger(document.querySelector('.SubCount')?.textContent)
  const totalComment = parseInteger(document.querySelector('#comments-tab .badge')?.textContent)

  let averageRating = 0
  let ratingCount = 0
  const rateText = cleanText(infoBox?.querySelector('.rate')?.textContent)
  const rateMatch = rateText.match(/\(\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+)\s*\)/)
  if (rateMatch) {
    const scoreOutOf10 = parseFloat(rateMatch[1])
    const votes = parseInt(rateMatch[2], 10)
    if (!Number.isNaN(scoreOutOf10) && scoreOutOf10 > 0) {
      // Tam Hoan uses a 10-point scale; convert to e-novels 5-star scale
      averageRating = Math.min(5, Math.round((scoreOutOf10 / 2) * 100) / 100)
    }
    if (!Number.isNaN(votes) && votes > 0) {
      ratingCount = votes
    }
  }

  // Latest update date
  let latestUpdate: string | null = null
  if (ldJson.dateModified) {
    const parsed = Date.parse(ldJson.dateModified)
    if (!Number.isNaN(parsed)) {
      latestUpdate = new Date(parsed).toISOString()
    }
  }

  // Parse chapters visible in .dschuong as fallback and extract firstChapterId for mobile full loader
  const fallbackChapters: ScraperBookDetail['volumes'][number]['chapters'] = []
  const seenChapterIds = new Set<string>()
  let firstChapterId: number | null = null

  const chapterLinks = Array.from(document.querySelectorAll('.dschuong a[href]'))
  chapterLinks.forEach((a, idx) => {
    const href = (a.getAttribute('href') || '').trim()
    if (!href || href.startsWith('javascript:')) return

    const pathOnly = href.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].replace(/^\/+/, '')
    const idMatch = pathOnly.match(/(?:^|\/|-)(\d+)$/)
    const numericChapId = idMatch ? parseInt(idMatch[1], 10) : null
    if (numericChapId && numericChapId > 0 && firstChapterId === null) {
      firstChapterId = numericChapId
    }

    const chapterId = numericChapId ? `${slug}/${numericChapId}` : pathOnly
    if (!chapterId || seenChapterIds.has(chapterId)) return
    seenChapterIds.add(chapterId)

    const chapterName = cleanText(a.getAttribute('title') || a.textContent) || `Chương ${idx + 1}`
    const chapterNumber = idx + 1

    fallbackChapters.push({
      chapter_id: chapterId,
      chapter_name: chapterName,
      chapter_number: chapterNumber
    })
  })

  if (totalIndex === 0 && fallbackChapters.length > 0) {
    totalIndex = fallbackChapters.length
  }

  const volumes = groupChaptersIntoVolumes(fallbackChapters, slug)

  const detail: ScraperBookDetail = {
    book_id: slug,
    book_name: bookName,
    ...(bookImage ? { book_image: bookImage } : {}),
    authors,
    book_sub_name: [],
    status,
    description,
    artists: [],
    book_genre: bookGenre,
    volumes,
    follow,
    latest_update: latestUpdate,
    rating_count: ratingCount,
    total_index: totalIndex,
    views,
    total_comment: totalComment,
    average_rating: averageRating
  }

  return {
    detail,
    storyId,
    firstChapterId
  }
}

export function mapMobileChaptersToVolumes(
  items: MobileChapterItem[],
  bookSlug: string
): ScraperBookDetail['volumes'] {
  const chapters: ScraperBookDetail['volumes'][number]['chapters'] = []
  const seenIds = new Set<string>()

  items.forEach((item, idx) => {
    const rawId = item?.id !== undefined && item?.id !== null ? String(item.id).trim() : ''
    if (!rawId) return
    const itemSlug = cleanText(item.truyen_alias) || bookSlug
    const chapterId = `${itemSlug}/${rawId}`
    if (seenIds.has(chapterId)) return
    seenIds.add(chapterId)

    const chapterName = formatChapterTitle(item.chap_number, item.name)
    chapters.push({
      chapter_id: chapterId,
      chapter_name: chapterName,
      chapter_number: idx + 1
    })
  })

  return groupChaptersIntoVolumes(chapters, bookSlug)
}

export async function fetchBookDetail(bookRef: string): Promise<ScraperBookDetail> {
  const targetUrl = resolveBookUrl(bookRef)
  const html = await tamHoanClient.fetchText(targetUrl)
  const parsed = parseBookDetailHtml(html, bookRef)
  const { detail, storyId, firstChapterId } = parsed
  const bookSlug = String(detail.book_id)

  if (storyId) {
    await saveStoryId(bookSlug, storyId)
  }

  // Fetch complete chapter list via /chap/load/mobile/{storyId}/{firstChapterId}
  if (storyId && firstChapterId) {
    try {
      const mobileResp = await tamHoanClient.fetchJson<MobileChapterResponse>(
        `/chap/load/mobile/${storyId}/${firstChapterId}`,
        { Referer: targetUrl }
      )
      if (mobileResp && Array.isArray(mobileResp.data) && mobileResp.data.length > 0) {
        detail.volumes = mapMobileChaptersToVolumes(mobileResp.data, bookSlug)
        detail.total_index = mobileResp.data.length
      }
    } catch (err) {
      await logger.warn(
        `[BookDetail] Failed to fetch full chapter list via /chap/load/mobile/${storyId}/${firstChapterId}, using page 1 fallback:`,
        err
      )
    }
  }

  if (detail.book_image) {
    const fetched = await fetchImageAsAssetUrl(detail.book_image)
    if (fetched && fetched.trim().length > 0) {
      detail.book_image = fetched.trim()
    } else {
      delete detail.book_image
    }
  }

  return detail
}
