import { parseHTML } from 'linkedom'
import { logger, storage } from '../utilities'
import { BASE_URL, STORAGE_SESSION_COOKIE_KEY, tamHoanClient } from './client'

export const STORAGE_USER_PROFILE_KEY = 'tamhoan_user_profile'
export const STORAGE_CREDENTIALS_KEY = 'tamhoan_credentials'

export interface TamHoanConnectionState {
  isLoggedIn: boolean
  username?: string
  userId?: string
}

export function extractCsrfToken(html: string): string {
  if (!html) return ''
  const metaUnderscore = html.match(/<meta\s+name=["']_token["']\s+content=["']([^"']+)["']/i)
  if (metaUnderscore && metaUnderscore[1]) return metaUnderscore[1]

  const metaCsrf = html.match(/<meta\s+name=["']csrf-token["']\s+content=["']([^"']+)["']/i)
  if (metaCsrf && metaCsrf[1]) return metaCsrf[1]

  const inputToken =
    html.match(/name=["']_token["']\s+value=["']([^"']+)["']/i) ||
    html.match(/value=["']([^"']+)["']\s+name=["']_token["']/i)
  if (inputToken && inputToken[1]) return inputToken[1]

  return ''
}

export function parseConnectionState(html: string): TamHoanConnectionState {
  if (!html) return { isLoggedIn: false }

  const { document } = parseHTML(html)
  const accountPanel = document.querySelector('#offcanvasAccount')
  const logoutLink = document.querySelector('a[href*="/dang-xuat"], a[href*="/logout"]')
  const usernameEl =
    accountPanel?.querySelector('.username') ||
    document.querySelector('#offcanvasAccount .username')

  const username = usernameEl?.textContent?.trim() || undefined
  const commentUserId = document.querySelector('#comments_user_id')?.getAttribute('value')?.trim() || undefined

  if (accountPanel || logoutLink || username || commentUserId) {
    return {
      isLoggedIn: true,
      ...(username ? { username } : {}),
      ...(commentUserId ? { userId: commentUserId } : {})
    }
  }

  return { isLoggedIn: false }
}

function parseSetCookieHeader(existingCookie: string, setCookieHeaders: string[]): string {
  const cookieJar: Record<string, string> = {}
  for (const part of (existingCookie || '').split(';')) {
    const idx = part.indexOf('=')
    if (idx > 0) {
      const k = part.slice(0, idx).trim()
      const v = part.slice(idx + 1).trim()
      if (k) cookieJar[k] = v
    }
  }
  for (const raw of setCookieHeaders) {
    const firstSegment = raw.split(';')[0]
    const idx = firstSegment.indexOf('=')
    if (idx > 0) {
      const k = firstSegment.slice(0, idx).trim()
      const v = firstSegment.slice(idx + 1).trim()
      if (k) cookieJar[k] = v
    }
  }
  return Object.entries(cookieJar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ')
}

function readSetCookies(headers: Headers): string[] {
  const maybeGetSetCookie = (headers as unknown as { getSetCookie?: () => string[] }).getSetCookie
  if (typeof maybeGetSetCookie === 'function') {
    const list = maybeGetSetCookie.call(headers)
    if (Array.isArray(list) && list.length > 0) return list
  }
  const single = headers.get('set-cookie')
  return single ? [single] : []
}

export async function loadStoredSession(): Promise<string | null> {
  try {
    const cookies = await storage.get<string>(STORAGE_SESSION_COOKIE_KEY)
    if (typeof cookies === 'string' && cookies.trim()) {
      tamHoanClient.setStoredCookies(cookies.trim())
      return cookies.trim()
    }
  } catch (err) {
    await logger.warn('[Auth] Failed to load stored session cookies:', err)
  }
  return null
}

export async function saveSessionCookies(cookieHeader: string): Promise<void> {
  try {
    tamHoanClient.setStoredCookies(cookieHeader)
    await storage.set(STORAGE_SESSION_COOKIE_KEY, cookieHeader)
  } catch (err) {
    await logger.warn('[Auth] Failed to save session cookies:', err)
  }
}

export async function fetchCsrfTokenAndSession(): Promise<{ csrfToken: string; cookies: string }> {
  try {
    if (typeof globalThis.fetch === 'function') {
      const res = await globalThis.fetch(`${BASE_URL}/`, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7'
        }
      })
      const html = await res.text()
      const csrfToken = extractCsrfToken(html)
      const cookies = parseSetCookieHeader(tamHoanClient.getStoredCookies(), readSetCookies(res.headers))
      if (cookies) {
        await saveSessionCookies(cookies)
      }
      if (csrfToken) {
        return { csrfToken, cookies }
      }
    }
  } catch (err) {
    await logger.warn('[Auth] Direct fetch for CSRF token failed, falling back:', err)
  }

  try {
    const html = await tamHoanClient.fetchText('/')
    return {
      csrfToken: extractCsrfToken(html),
      cookies: tamHoanClient.getStoredCookies()
    }
  } catch (err) {
    await logger.warn('[Auth] Fallback fetch for CSRF token failed:', err)
    return { csrfToken: '', cookies: '' }
  }
}

export async function checkConnection(): Promise<TamHoanConnectionState> {
  try {
    await loadStoredSession()
    const html = await tamHoanClient.fetchText('/')
    const state = parseConnectionState(html)
    if (state.isLoggedIn) {
      await storage.set(STORAGE_USER_PROFILE_KEY, state)
    } else {
      await storage.remove(STORAGE_USER_PROFILE_KEY)
    }
    return state
  } catch (err) {
    await logger.warn('[Auth] checkConnection failed:', err)
    return { isLoggedIn: false }
  }
}

export async function checkConnectionAction(): Promise<ExtensionSettingsActionResult> {
  try {
    const state = await checkConnection()
    if (state.isLoggedIn) {
      const info = state.username ? ` (${state.username})` : ''
      return {
        success: true,
        message: `Đã đăng nhập Tầm Hoan thành công!${info}`
      }
    }
    return {
      success: false,
      message: 'Chưa đăng nhập Tầm Hoan hoặc phiên đăng nhập đã hết hạn.'
    }
  } catch (err) {
    await logger.warn('[Auth] checkConnectionAction error:', err)
    return {
      success: false,
      message: `Lỗi kiểm tra đăng nhập: ${String(err)}`
    }
  }
}

export async function login(username?: string, password?: string): Promise<boolean> {
  if (!username || !password) {
    await logger.warn('[Auth] Missing username or password for login')
    return false
  }

  tamHoanClient.setStoredCookies('')
  await storage.remove(STORAGE_SESSION_COOKIE_KEY)
  await storage.remove(STORAGE_USER_PROFILE_KEY)

  try {
    const { csrfToken, cookies } = await fetchCsrfTokenAndSession()
    if (!csrfToken) {
      await logger.warn('[Auth] Unable to obtain CSRF token for login')
      return false
    }

    if (typeof globalThis.fetch === 'function') {
      const params = new URLSearchParams()
      params.set('_token', csrfToken)
      params.set('username', username)
      params.set('password', password)
      params.set('remember', 'on')

      const res = await globalThis.fetch(`${BASE_URL}/dang-nhap`, {
        method: 'POST',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Accept: 'application/json, text/javascript, */*; q=0.01',
          'X-Requested-With': 'XMLHttpRequest',
          Cookie: cookies || tamHoanClient.getStoredCookies(),
          Referer: `${BASE_URL}/`,
          Origin: BASE_URL
        },
        body: params.toString()
      })

      const mergedCookies = parseSetCookieHeader(cookies || tamHoanClient.getStoredCookies(), readSetCookies(res.headers))
      if (mergedCookies) {
        await saveSessionCookies(mergedCookies)
      }

      const payload = (await res.json().catch(() => null)) as {
        isLogged?: boolean
        user?: { username?: string; id?: number | string }
      } | null

      if (payload?.isLogged) {
        await storage.set(STORAGE_USER_PROFILE_KEY, {
          isLoggedIn: true,
          ...(payload.user?.username ? { username: payload.user.username } : { username }),
          ...(payload.user?.id !== undefined ? { userId: String(payload.user.id) } : {})
        })
        return true
      }
      return false
    }

    const payload = await tamHoanClient.postForm<{
      isLogged?: boolean
      user?: { username?: string; id?: number | string }
    }>(
      '/dang-nhap',
      {
        _token: csrfToken,
        username,
        password,
        remember: 'on'
      },
      {
        Cookie: cookies || tamHoanClient.getStoredCookies()
      }
    )

    if (payload?.isLogged) {
      await storage.set(STORAGE_USER_PROFILE_KEY, {
        isLoggedIn: true,
        ...(payload.user?.username ? { username: payload.user.username } : { username })
      })
      return true
    }
    return false
  } catch (err) {
    await logger.warn('[Auth] Login request failed:', err)
    return false
  }
}

export async function clearSession(): Promise<ExtensionSettingsActionResult> {
  try {
    if (tamHoanClient.getStoredCookies()) {
      try {
        await tamHoanClient.fetchText('/dang-xuat', { Referer: `${BASE_URL}/` })
      } catch {
        // Ignore remote logout errors
      }
    }
    tamHoanClient.setStoredCookies('')
    await storage.remove(STORAGE_SESSION_COOKIE_KEY)
    await storage.remove(STORAGE_USER_PROFILE_KEY)
    await storage.remove(STORAGE_CREDENTIALS_KEY)
    return {
      success: true,
      message: 'Đã đăng xuất và xóa phiên đăng nhập Tầm Hoan.'
    }
  } catch (err) {
    await logger.warn('[Auth] Failed to clear session:', err)
    return {
      success: false,
      message: `Lỗi khi xóa phiên đăng nhập: ${String(err)}`
    }
  }
}

export async function ensureAuthenticatedSession(): Promise<boolean> {
  try {
    const cookies = await loadStoredSession()
    if (cookies) return true

    const stored = await storage.get<{ username?: string; password?: string }>(STORAGE_CREDENTIALS_KEY)
    if (stored && typeof stored === 'object' && !('arrayBuffer' in stored)) {
      const creds = stored as { username?: string; password?: string }
      if (creds.username && creds.password) {
        return await login(creds.username, creds.password)
      }
    }
  } catch (err) {
    await logger.warn('[Auth] ensureAuthenticatedSession failed:', err)
  }
  return false
}

export async function loginAndCheckConnection(
  values: Record<string, unknown> = {}
): Promise<ExtensionSettingsActionResult> {
  let username = typeof values.username === 'string' ? values.username.trim() : ''
  let password = typeof values.password === 'string' ? values.password.trim() : ''

  if (!username || !password) {
    try {
      const stored = await storage.get<{ username?: string; password?: string }>(STORAGE_CREDENTIALS_KEY)
      if (stored && typeof stored === 'object' && !('arrayBuffer' in stored)) {
        const creds = stored as { username?: string; password?: string }
        if (!username && creds.username) username = creds.username.trim()
        if (!password && creds.password) password = creds.password.trim()
      }
    } catch {
      // Ignore storage read errors
    }
  }

  if (!username || !password) {
    return {
      success: false,
      message: 'Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu.'
    }
  }

  try {
    await storage.set(STORAGE_CREDENTIALS_KEY, { username, password })
    const loggedIn = await login(username, password)
    if (loggedIn) {
      const cachedProfile = await storage.get<TamHoanConnectionState>(STORAGE_USER_PROFILE_KEY)
      const displayName =
        cachedProfile && typeof cachedProfile === 'object' && !('arrayBuffer' in cachedProfile) && cachedProfile.username
          ? cachedProfile.username
          : username
      return {
        success: true,
        message: `Đăng nhập Tầm Hoan thành công! (${displayName})`
      }
    }

    await storage.remove(STORAGE_CREDENTIALS_KEY)
    await storage.remove(STORAGE_USER_PROFILE_KEY)
    return {
      success: false,
      message: 'Đăng nhập không thành công. Vui lòng kiểm tra lại Tên đăng nhập và Mật khẩu.'
    }
  } catch (err) {
    await logger.warn('[Auth] Error in loginAndCheckConnection:', err)
    return {
      success: false,
      message: `Lỗi kết nối Tầm Hoan: ${String(err)}`
    }
  }
}
