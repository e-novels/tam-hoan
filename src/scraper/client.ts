import { network, storage } from '../utilities'

export const BASE_URL = 'https://truyen.tamhoan.com'
export const STORAGE_SESSION_COOKIE_KEY = 'tamhoan_session_cookie'

const DEFAULT_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
  Referer: `${BASE_URL}/`
}

export function buildEndpointUrl(pathnameOrUrl: string): string {
  const trimmed = String(pathnameOrUrl || '').trim()
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  return new URL(trimmed, BASE_URL).toString()
}

export class TamHoanClient {
  private storedCookies = ''
  private sessionLoaded = false

  public setStoredCookies(cookies: string): void {
    this.storedCookies = cookies || ''
    this.sessionLoaded = true
  }

  public getStoredCookies(): string {
    return this.storedCookies
  }

  public resetSessionState(): void {
    this.storedCookies = ''
    this.sessionLoaded = false
  }

  public async ensureSessionLoaded(): Promise<void> {
    if (this.sessionLoaded) return
    try {
      const cookies = await storage.get<string>(STORAGE_SESSION_COOKIE_KEY)
      if (typeof cookies === 'string' && cookies.trim()) {
        this.storedCookies = cookies.trim()
      }
    } catch {
      // Ignore storage errors if storage permission is unavailable
    } finally {
      this.sessionLoaded = true
    }
  }

  private async prepareRequest(pathnameOrUrl: string, customHeaders?: Record<string, string>) {
    await this.ensureSessionLoaded()
    const targetUrl = buildEndpointUrl(pathnameOrUrl)
    const headers: Record<string, string> = { ...DEFAULT_HEADERS, ...customHeaders }
    if (this.storedCookies && !headers.Cookie) {
      headers.Cookie = this.storedCookies
    }
    return { targetUrl, headers }
  }

  public async fetchText(pathnameOrUrl: string, customHeaders?: Record<string, string>): Promise<string> {
    const { targetUrl, headers } = await this.prepareRequest(pathnameOrUrl, customHeaders)
    return network.fetchText(targetUrl, { headers, credentials: 'omit' })
  }

  public async fetchJson<T = unknown>(pathnameOrUrl: string, customHeaders?: Record<string, string>): Promise<T> {
    const { targetUrl, headers } = await this.prepareRequest(pathnameOrUrl, {
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      ...customHeaders
    })
    return network.fetchJson<T>(targetUrl, { headers, credentials: 'omit' })
  }

  public async fetchDataUrl(pathnameOrUrl: string, customHeaders?: Record<string, string>): Promise<string> {
    const { targetUrl, headers } = await this.prepareRequest(pathnameOrUrl, customHeaders)
    return network.fetchDataUrl(targetUrl, { headers, credentials: 'omit' })
  }

  public async fetchAssetUrl(pathnameOrUrl: string, customHeaders?: Record<string, string>): Promise<string> {
    const { targetUrl, headers } = await this.prepareRequest(pathnameOrUrl, customHeaders)
    return network.fetchAssetUrl(targetUrl, { headers, credentials: 'omit' })
  }

  public async postForm<T = unknown>(
    pathnameOrUrl: string,
    formData: Record<string, string>,
    customHeaders?: Record<string, string>
  ): Promise<T> {
    const { targetUrl, headers } = await this.prepareRequest(pathnameOrUrl, {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      Origin: BASE_URL,
      ...customHeaders
    })
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(formData)) {
      params.set(key, value)
    }
    return network.fetchJson<T>(targetUrl, {
      method: 'POST',
      headers,
      body: params.toString(),
      credentials: 'omit'
    })
  }

  public async postFormText(
    pathnameOrUrl: string,
    formData: Record<string, string>,
    customHeaders?: Record<string, string>
  ): Promise<string> {
    const { targetUrl, headers } = await this.prepareRequest(pathnameOrUrl, {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      'X-Requested-With': 'XMLHttpRequest',
      Origin: BASE_URL,
      ...customHeaders
    })
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(formData)) {
      params.set(key, value)
    }
    return network.fetchText(targetUrl, {
      method: 'POST',
      headers,
      body: params.toString(),
      credentials: 'omit'
    })
  }
}

export const tamHoanClient = new TamHoanClient()
