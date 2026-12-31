import { parseHTML } from 'linkedom'
import { logger } from '../utilities'
import { BASE_URL, tamHoanClient } from './client'
import {
  extractBookSlug,
  getCachedStoryId,
  parseBookDetailHtml,
  resolveBookUrl,
  saveStoryId
} from './bookDetail'
import { stripHtmlText } from './html'
import { extractImageSrc, fetchImageAsAssetUrl, isValidImageUrl } from './image'

interface LoadCommentResponse {
  view?: string
  page?: number | string
}

function cleanText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\u200b/g, '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseTamHoanDate(dateStr: string | null | undefined): string {
  if (!dateStr) return new Date().toISOString()
  const trimmed = cleanText(dateStr)
  if (!trimmed) return new Date().toISOString()

  // Tam Hoan format: "HH:mm | DD/MM/YYYY" (Vietnam UTC+7)
  const pipeMatch = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*\|\s*(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (pipeMatch) {
    const hour = parseInt(pipeMatch[1], 10)
    const minute = parseInt(pipeMatch[2], 10)
    const second = pipeMatch[3] ? parseInt(pipeMatch[3], 10) : 0
    const day = parseInt(pipeMatch[4], 10)
    const month = parseInt(pipeMatch[5], 10) - 1
    const year = parseInt(pipeMatch[6], 10)
    const d = new Date(Date.UTC(year, month, day, hour - 7, minute, second))
    if (!Number.isNaN(d.getTime())) return d.toISOString()
  }

  // Fallback: "DD/MM/YYYY HH:mm" or "DD/MM/YYYY"
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10)
    const month = parseInt(dmyMatch[2], 10) - 1
    const year = parseInt(dmyMatch[3], 10)
    const hour = dmyMatch[4] ? parseInt(dmyMatch[4], 10) : 0
    const minute = dmyMatch[5] ? parseInt(dmyMatch[5], 10) : 0
    const second = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0
    const d = new Date(Date.UTC(year, month, day, hour - 7, minute, second))
    if (!Number.isNaN(d.getTime())) return d.toISOString()
  }

  const parsed = Date.parse(trimmed)
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString()
  return new Date().toISOString()
}

function parseSingleCommentElement(li: Element, isReply = false): ScraperComment {
  let socketId: number | undefined
  const idAttr = li.getAttribute('id') || ''
  const idMatch = idAttr.match(/commentId_(\d+)/i)
  if (idMatch && idMatch[1]) {
    socketId = parseInt(idMatch[1], 10)
  } else if (!isReply) {
    const hiddenId = li.querySelector('input[name="reply_comment_id"]')?.getAttribute('value')
    if (hiddenId && /^\d+$/.test(hiddenId.trim())) {
      socketId = parseInt(hiddenId.trim(), 10)
    }
  }

  // For parent comments, only query the direct comment_content block so we don't pick up reply elements
  const ownContentWrapper =
    Array.from(li.children).find(el => el.classList.contains('comment_content')) ||
    li.querySelector(':scope > div > .comment_content') ||
    li.querySelector('.comment_content')

  const scopeEl = ownContentWrapper || li

  const authorLink =
    scopeEl.querySelector('.comment_author a, .reply_author a') ||
    scopeEl.querySelector('.comment_author, .reply_author')

  const userName = cleanText(authorLink?.textContent) || 'Vô danh'
  let userId: number | undefined
  const authorHref = authorLink?.getAttribute('href') || ''
  const memberMatch = authorHref.match(/members\/(\d+)/i)
  if (memberMatch && memberMatch[1]) {
    userId = parseInt(memberMatch[1], 10)
  }

  const avatarImg =
    Array.from(li.children).find(el => el.tagName === 'IMG') ||
    li.querySelector('img')
  const avatar = extractImageSrc(avatarImg, BASE_URL)

  const dateEl = scopeEl.querySelector('.comment_date, .reply_date')
  const createdAt = parseTamHoanDate(dateEl?.textContent)

  const contentEl = scopeEl.querySelector('.cmt_content')
  let content = contentEl ? stripHtmlText(contentEl.innerHTML) : ''
  if (!content) {
    content = '[Bình luận]'
  }

  const replies: ScraperComment[] = []
  let hasMoreReplies = false

  if (!isReply) {
    const replyList = li.querySelector('ul.list_reply')
    if (replyList) {
      const replyItems = Array.from(replyList.children).filter(
        el =>
          el.tagName === 'LI' &&
          el.classList.contains('comment_detail') &&
          !el.classList.contains('form_reply')
      )
      for (const replyLi of replyItems) {
        replies.push(parseSingleCommentElement(replyLi, true))
      }

      const loadMoreReply = replyList.querySelector('.loadMoreReply')
      const nextReplyPage = loadMoreReply?.getAttribute('data-page')?.trim()
      if (nextReplyPage && nextReplyPage !== '0') {
        hasMoreReplies = true
      }
    }
  }

  const totalReply = replies.length + (hasMoreReplies ? 1 : 0)

  return {
    ...(socketId !== undefined ? { socket_id: socketId } : {}),
    ...(userId !== undefined ? { user_id: userId } : {}),
    user_name: userName,
    ...(avatar ? { avatar } : {}),
    content,
    created_at: createdAt,
    total_like: 0,
    total_reply: totalReply,
    is_like: false,
    ...(isReply ? {} : { replies })
  }
}

export function parseCommentsHtml(
  html: string,
  page = 1,
  isReplyFragment = false,
  explicitNextPage?: number
): ScraperCommentsPage {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1
  if (!html || !html.trim()) {
    return {
      data: [],
      pagination: {
        page: safePage,
        pageSize: 10,
        hasNextPage: false
      }
    }
  }

  const hasListContainer = /<ul\b[^>]*class=["'][^"']*list_comment/i.test(html)
  const wrapped = hasListContainer ? `<div>${html}</div>` : `<ul class="list_comment">${html}</ul>`
  const { document } = parseHTML(wrapped)

  const listRoot = document.querySelector('ul.list_comment')
  const items = listRoot
    ? Array.from(listRoot.children).filter(
        el => el.tagName === 'LI' && el.classList.contains('comment_detail')
      )
    : Array.from(document.querySelectorAll('li.comment_detail'))

  const comments = items.map(li => parseSingleCommentElement(li, isReplyFragment))

  let hasNextPage = false
  if (explicitNextPage !== undefined) {
    hasNextPage = explicitNextPage > 0
  } else {
    const loadMoreBtn = document.querySelector(isReplyFragment ? '.loadMoreReply' : '.loadMoreComment')
    const dataPage = loadMoreBtn?.getAttribute('data-page')?.trim()
    if (dataPage && dataPage !== '0') {
      const parsed = parseInt(dataPage, 10)
      hasNextPage = !Number.isNaN(parsed) && parsed > 0
    }
  }

  return {
    data: comments,
    pagination: {
      page: safePage,
      pageSize: comments.length > 0 ? comments.length : 10,
      hasNextPage
    }
  }
}

export async function proxyCommentAvatars(
  comments: ScraperComment[],
  concurrency = 6
): Promise<ScraperComment[]> {
  if (!Array.isArray(comments) || comments.length === 0) return comments
  let nextIndex = 0

  const processComment = async (comment: ScraperComment) => {
    if (comment.avatar !== undefined) {
      const raw = (comment.avatar || '').trim()
      if (raw && isValidImageUrl(raw)) {
        const fetched = await fetchImageAsAssetUrl(raw)
        if (fetched && fetched.trim() && isValidImageUrl(fetched)) {
          comment.avatar = fetched.trim()
        } else {
          delete comment.avatar
        }
      } else {
        delete comment.avatar
      }
    }

    if (Array.isArray(comment.replies) && comment.replies.length > 0) {
      for (const reply of comment.replies) {
        await processComment(reply)
      }
    }
  }

  const worker = async () => {
    while (nextIndex < comments.length) {
      const idx = nextIndex
      nextIndex += 1
      await processComment(comments[idx])
    }
  }

  const workerCount = Math.min(concurrency, comments.length)
  await Promise.all(Array.from({ length: workerCount }, worker))
  return comments
}

export async function resolveStoryIdForComments(request: ScraperBookDetailRequest): Promise<number | null> {
  const candidates = [request.bookRef, request.targetRef].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  )

  for (const candidate of candidates) {
    const cached = await getCachedStoryId(candidate)
    if (cached) return cached
  }

  const slug = candidates.map(extractBookSlug).find(Boolean)
  if (!slug) return null

  try {
    const html = await tamHoanClient.fetchText(resolveBookUrl(slug))
    const parsed = parseBookDetailHtml(html, slug)
    if (parsed.storyId) {
      await saveStoryId(slug, parsed.storyId)
      return parsed.storyId
    }
  } catch (err) {
    await logger.warn(`[Comment] Failed to resolve storyId for "${slug}":`, err)
  }

  return null
}

export async function fetchComments(request: ScraperBookDetailRequest): Promise<ScraperCommentsPage> {
  const page = Number.isInteger(request.page) && (request.page ?? 0) >= 1 ? request.page! : 1
  const storyId = await resolveStoryIdForComments(request)

  if (!storyId) {
    return {
      data: [],
      pagination: {
        page,
        pageSize: 10,
        hasNextPage: false
      }
    }
  }

  // Reply thread pagination
  if (request.parentRef) {
    const url = new URL('/comments/story/reply/load-more', BASE_URL)
    url.searchParams.set('truyen_id', String(storyId))
    url.searchParams.set('commentid', String(request.parentRef))
    url.searchParams.set('page', String(page))

    const resp = await tamHoanClient.fetchJson<LoadCommentResponse>(url.toString())
    const nextPageNum = resp?.page !== undefined ? Number(resp.page) : 0
    const parsed = parseCommentsHtml(resp?.view || '', page, true, Number.isNaN(nextPageNum) ? 0 : nextPageNum)
    parsed.data = await proxyCommentAvatars(parsed.data)
    return parsed
  }

  // Top-level comments page 1
  if (page <= 1) {
    const url = new URL('/comments/story/load-comment', BASE_URL)
    url.searchParams.set('truyen_id', String(storyId))

    const resp = await tamHoanClient.fetchJson<LoadCommentResponse>(url.toString())
    const parsed = parseCommentsHtml(resp?.view || '', 1, false)
    parsed.data = await proxyCommentAvatars(parsed.data)
    return parsed
  }

  // Top-level comments page 2+
  const url = new URL('/comments/story/load-more-comment', BASE_URL)
  url.searchParams.set('truyen_id', String(storyId))
  url.searchParams.set('page', String(page))

  const resp = await tamHoanClient.fetchJson<LoadCommentResponse>(url.toString())
  const nextPageNum = resp?.page !== undefined ? Number(resp.page) : 0
  const parsed = parseCommentsHtml(resp?.view || '', page, false, Number.isNaN(nextPageNum) ? 0 : nextPageNum)
  parsed.data = await proxyCommentAvatars(parsed.data)
  return parsed
}
