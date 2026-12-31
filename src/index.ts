import { initExtensionApi, logger, settings } from './utilities'
import {
  activateScraper,
  checkConnectionAction,
  clearSession,
  loadStoredSession,
  loginAndCheckConnection
} from './scraper'

export * from './scraper'
export * from './utilities'

export async function activate(novel: NovelExtensionApi): Promise<void> {
  initExtensionApi(novel)
  await activateScraper(novel)
  await loadStoredSession()
  if (novel.settings && typeof novel.settings.register === 'function') {
    await settings.register({
      loginAndCheckConnection,
      checkConnectionAction,
      clearSession
    })
  }
  await logger.info(`Activated ${novel.extension.id}`)
}

export async function deactivate(): Promise<void> {
  return
}
