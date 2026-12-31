export const BASE_URL = 'https://truyen.tamhoan.com'

import { ensureAuthenticatedSession } from './auth'
import { fetchBookDetail } from './bookDetail'
import { fetchChapter } from './chapter'
import { fetchComments } from './comment'
import { fetchDownloadContent } from './download'
import { executeSearch, getFilterOptions } from './search'

export { tamHoanClient, TamHoanClient, buildEndpointUrl } from './client'
export { extractArticleParagraphs, stripHtmlText } from './html'
export {
  isValidImageUrl,
  normalizeImageUrl,
  resolveUrl,
  toProxyImageUrl,
  extractImageSrc,
  fetchImageAsAssetUrl,
  fetchImageAsDataUrl,
  proxyBookImages
} from './image'
export {
  extractCsrfToken,
  parseConnectionState,
  fetchCsrfTokenAndSession,
  loadStoredSession,
  saveSessionCookies,
  checkConnection,
  checkConnectionAction,
  login,
  clearSession,
  ensureAuthenticatedSession,
  loginAndCheckConnection
} from './auth'
export {
  TAMHOAN_CATEGORIES,
  parseCategoriesFromHtml,
  getFilterOptions,
  parseSearchResultsHtml,
  executeSearch
} from './search'
export {
  CHAPTERS_PER_VOLUME,
  parseInteger,
  extractBookSlug,
  resolveBookUrl,
  saveStoryId,
  getCachedStoryId,
  formatChapterTitle,
  extractChapterNumberFromTitle,
  groupChaptersIntoVolumes,
  parseBookDetailHtml,
  mapMobileChaptersToVolumes,
  fetchBookDetail
} from './bookDetail'
export {
  resolveChapterUrl,
  parseChapterHtml,
  convertChapterImagesToAssetUrl,
  fetchChapter
} from './chapter'
export {
  parseTamHoanDate,
  parseCommentsHtml,
  proxyCommentAvatars,
  resolveStoryIdForComments,
  fetchComments
} from './comment'
export { fetchDownloadContent } from './download'

export async function activateScraper(novel: NovelExtensionApi): Promise<void> {
  await novel.scraper.register({
    async search({ filters, page, pageSize }) {
      await ensureAuthenticatedSession()
      return executeSearch(filters, page, pageSize)
    },
    async getFilterOptions(request) {
      return getFilterOptions(request)
    },
    async getBookDetail({ bookRef }) {
      await ensureAuthenticatedSession()
      return fetchBookDetail(bookRef)
    },
    async getChapter({ chapterRef, bookRef }) {
      await ensureAuthenticatedSession()
      return fetchChapter(chapterRef, bookRef)
    },
    async getComments(request) {
      await ensureAuthenticatedSession()
      return fetchComments(request)
    },
    async download(request) {
      await ensureAuthenticatedSession()
      return fetchDownloadContent(request)
    }
  })
}
