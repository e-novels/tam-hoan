import { initExtensionApi, logger } from './utilities'
import { activateScraper } from './scraper'

export { extractArticleParagraphs, stripHtmlText } from './scraper/html'
export { tamHoanClient, TamHoanClient, buildEndpointUrl } from './scraper/client'
export {
  isValidImageUrl,
  normalizeImageUrl,
  resolveUrl,
  toProxyImageUrl,
  extractImageSrc,
  fetchImageAsAssetUrl,
  fetchImageAsDataUrl,
  proxyBookImages
} from './scraper/image'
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
} from './scraper/auth'
export * from './utilities'

export async function activate(novel: NovelExtensionApi): Promise<void> {
  initExtensionApi(novel)
  await activateScraper(novel)
  await logger.info(`Activated ${novel.extension.id}`)
}

export async function deactivate(): Promise<void> {
  return
}
