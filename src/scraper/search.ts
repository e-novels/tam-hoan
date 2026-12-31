import { parseHTML } from 'linkedom'
import { BASE_URL, tamHoanClient } from './client'
import { extractImageSrc, proxyBookImages } from './image'

export const TAMHOAN_CATEGORIES: ScraperFilterOption[] = [
  { label: 'Huyền Huyễn', value: '1' },
  { label: 'Kỳ Huyễn', value: '2' },
  { label: 'Võ Hiệp', value: '3' },
  { label: 'Tiên Hiệp', value: '4' },
  { label: 'Võng Du', value: '5' },
  { label: 'Linh Dị', value: '6' },
  { label: 'Đô Thị', value: '7' },
  { label: 'Ngôn Tình', value: '8' },
  { label: 'Quân Sự', value: '9' },
  { label: 'Quan Trường', value: '10' },
  { label: 'Dị Năng', value: '11' },
  { label: 'Kiếm Hiệp', value: '12' },
  { label: 'Sắc Hiệp', value: '13' },
  { label: 'Lịch Sử', value: '14' },
  { label: 'Trinh Thám', value: '16' },
  { label: 'Dị Giới', value: '17' },
  { label: 'Trọng Sinh', value: '18' },
  { label: 'Hài Hước', value: '19' },
  { label: 'Điền Văn', value: '20' },
  { label: 'Cổ Đại', value: '21' },
  { label: 'Cung Đấu', value: '22' },
  { label: 'Mạt Thế', value: '23' },
  { label: 'Ngược', value: '24' },
  { label: 'Hiện Đại', value: '25' },
  { label: 'Truyện Sáng Tác', value: '26' },
  { label: 'Xuyên Không', value: '27' },
  { label: 'Giả Tưởng', value: '28' },
  { label: 'Khoa Huyễn', value: '29' },
  { label: 'Sách Tự Lực', value: '30' },
  { label: 'Đam Mỹ', value: '31' },
  { label: 'Tâm Lý Xã Hội', value: '32' },
  { label: 'Sách Việt Nam', value: '33' },
  { label: 'Văn Học Dân Gian', value: '34' },
  { label: 'Sách Nước Ngoài', value: '35' },
  { label: 'Thanh Xuân - Vườn Trường', value: '36' }
]

function formatFilterParam(value: ScraperFilterValue | undefined): string {
  if (value === undefined || value === null) return ''
  if (Array.isArray(value)) {
    return value
      .map(v => String(v).trim())
      .filter(Boolean)
      .join(',')
  }
  return String(value).trim()
}

export function parseCategoriesFromHtml(html: string): ScraperFilterOption[] {
  if (!html || !html.trim()) return TAMHOAN_CATEGORIES
  try {
    const { document } = parseHTML(html)
    const options: ScraperFilterOption[] = []
    const seenValues = new Set<string>()
    const links = Array.from(document.querySelectorAll('.FilterStory_Category a[data-id]'))

    for (const el of links) {
      const val = (el.getAttribute('data-id') || '').trim()
      const label = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (val && label && !seenValues.has(val)) {
        seenValues.add(val)
        options.push({ label, value: val })
      }
    }

    if (options.length > 0) return options
  } catch {
    // Fallback to static categories
  }
  return TAMHOAN_CATEGORIES
}

export async function getFilterOptions(
  request: ScraperFilterOptionsRequest
): Promise<ScraperFilterOptionsResponse> {
  const { fieldId, query } = request
  if (fieldId === 'category') {
    let categories = TAMHOAN_CATEGORIES
    try {
      const html = await tamHoanClient.fetchText('/loc-truyen')
      const parsed = parseCategoriesFromHtml(html)
      if (parsed.length > 0) categories = parsed
    } catch {
      // Fallback to static list when network fails
    }

    if (query && query.trim()) {
      const q = query.trim().toLowerCase()
      categories = categories.filter(c => c.label.toLowerCase().includes(q))
    }
    return { options: categories }
  }
  return { options: [] }
}

export function parseSearchResultsHtml(
  html: string,
  page = 1,
  pageSize = 28
): ScraperSearchResponse {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1
  const safePageSize = Number.isInteger(pageSize) && pageSize >= 1 ? pageSize : 28

  if (!html || !html.trim()) {
    return {
      items: [],
      pagination: {
        page: safePage,
        pageSize: safePageSize,
        hasNextPage: false
      }
    }
  }

  let htmlContent = html
  let jsonStop: boolean | undefined
  let jsonNextPage: number | undefined

  const trimmed = html.trim()
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        data?: string
        nextPage?: number | string
        stop?: boolean
      }
      if (typeof parsed.data === 'string') {
        htmlContent = parsed.data
      }
      if (typeof parsed.stop === 'boolean') {
        jsonStop = parsed.stop
      }
      if (parsed.nextPage !== undefined && parsed.nextPage !== null) {
        const n = Number(parsed.nextPage)
        if (Number.isInteger(n) && n > 0) jsonNextPage = n
      }
    } catch {
      // Not JSON, treat as raw HTML
    }
  } else if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const unwrapped = JSON.parse(trimmed)
      if (typeof unwrapped === 'string') {
        htmlContent = unwrapped
      }
    } catch {
      // Keep raw string
    }
  }

  const { document } = parseHTML(`<div>${htmlContent}</div>`)
  const items: ScraperBookSummary[] = []
  const seenIds = new Set<string>()

  const cards = Array.from(
    document.querySelectorAll('.card.card-img-scale, .card.latestHover')
  )

  for (const card of cards) {
    const titleLink =
      card.querySelector('h4 a[href*="/truyen/"]') ||
      card.querySelector('a[href*="/truyen/"][title]') ||
      card.querySelector('a[href*="/truyen/"]')
    if (!titleLink) continue

    const href = titleLink.getAttribute('href') || ''
    const slugMatch = href.match(/\/truyen\/([^\s/?#]+)/)
    if (!slugMatch || !slugMatch[1]) continue

    const slug = slugMatch[1].replace(/\/+$/, '')
    if (!slug || seenIds.has(slug)) continue

    const bookName = (
      titleLink.textContent?.replace(/\s+/g, ' ').trim() ||
      titleLink.getAttribute('title')?.replace(/\s+/g, ' ').trim() ||
      ''
    )
    if (!bookName) continue

    seenIds.add(slug)

    const imgEl = card.querySelector('img')
    const bookImage = extractImageSrc(imgEl, BASE_URL)

    const authors: Array<{ author_id?: string; author_name: string }> = []
    const authorLinks = Array.from(card.querySelectorAll('a[href*="/tac-gia/"]'))
    for (const aLink of authorLinks) {
      const authorName = (
        aLink.textContent?.replace(/\s+/g, ' ').trim() ||
        aLink.getAttribute('title')?.trim() ||
        ''
      )
      if (!authorName || authors.some(a => a.author_name === authorName)) continue
      const aHref = aLink.getAttribute('href') || ''
      const aSlugMatch = aHref.match(/\/tac-gia\/([^\s/?#]+)/)
      authors.push({
        ...(aSlugMatch?.[1] ? { author_id: aSlugMatch[1] } : {}),
        author_name: authorName
      })
    }

    items.push({
      book_id: slug,
      book_name: bookName,
      ...(bookImage ? { book_image: bookImage } : {}),
      authors
    })
  }

  // Parse pagination
  let maxPage = safePage
  let hasNextPage = false
  let foundPagination = false

  const pageLinks = Array.from(document.querySelectorAll('.pagination a.page-link, ul.pagination a'))
  if (pageLinks.length > 0) {
    foundPagination = true
    for (const link of pageLinks) {
      const href = link.getAttribute('href') || ''
      const ariaLabel = (link.getAttribute('aria-label') || '').toLowerCase()
      const text = (link.textContent || '').trim()

      const pageMatch = href.match(/[?&]page=(\d+)/)
      if (pageMatch) {
        const p = parseInt(pageMatch[1], 10)
        if (!Number.isNaN(p) && p > 0) {
          if (p > maxPage) maxPage = p
          if (p > safePage) hasNextPage = true
        }
      } else if (/^\d+$/.test(text)) {
        const p = parseInt(text, 10)
        if (p > maxPage) maxPage = p
        if (p > safePage) hasNextPage = true
      }

      if (ariaLabel === 'next' && !link.closest('.page-item')?.classList.contains('disabled')) {
        if (pageMatch && parseInt(pageMatch[1], 10) > safePage) {
          hasNextPage = true
        }
      }
    }
  } else if (jsonStop !== undefined) {
    hasNextPage = !jsonStop && Boolean(jsonNextPage && jsonNextPage > safePage)
  }

  const effectivePageSize = items.length > 0 ? Math.max(items.length, safePageSize) : safePageSize
  const totalPages = foundPagination ? Math.max(1, maxPage) : (hasNextPage ? safePage + 1 : safePage)

  return {
    items,
    pagination: {
      page: safePage,
      pageSize: effectivePageSize,
      ...(foundPagination ? { totalPages } : {}),
      hasNextPage
    }
  }
}

export async function executeSearch(
  filters: Record<string, ScraperFilterValue> = {},
  page = 1,
  pageSize = 28
): Promise<ScraperSearchResponse> {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1
  const query = formatFilterParam(filters.query)
  const author = formatFilterParam(filters.author)

  let url: URL
  if (query) {
    url = new URL('/tim-kiem', BASE_URL)
    url.searchParams.set('tr', query)
    if (safePage > 1) {
      url.searchParams.set('page', String(safePage))
    }
  } else if (author) {
    url = new URL('/tim-kiem', BASE_URL)
    url.searchParams.set('tg', author)
    if (safePage > 1) {
      url.searchParams.set('page', String(safePage))
    }
  } else {
    url = new URL('/loc-truyen', BASE_URL)
    url.searchParams.set('category', formatFilterParam(filters.category))
    url.searchParams.set('count', formatFilterParam(filters.count))
    url.searchParams.set('status', formatFilterParam(filters.status))
    url.searchParams.set('order', formatFilterParam(filters.order) || 'view')
    url.searchParams.set('page', String(safePage))
  }

  const html = await tamHoanClient.fetchText(url.toString())
  const response = parseSearchResultsHtml(html, safePage, pageSize)
  response.items = await proxyBookImages(response.items, 8)
  return response
}
