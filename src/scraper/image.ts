import { getNetwork } from '../utilities'
import { BASE_URL, tamHoanClient } from './client'

const IMAGE_ACCEPT_HEADERS: Record<string, string> = {
  Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
}

const BLANK_GIF_MARKER = 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

function isAssetUrl(value: unknown): boolean {
  return typeof value === 'string' && (value.startsWith('novel-ext:') || value.startsWith('novel-media:'))
}

function isDataUrl(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith('data:')
}

function isHostFetchAssetUrlAvailable(): boolean {
  try {
    return typeof getNetwork().fetchAssetUrl === 'function'
  } catch {
    return false
  }
}

function isUnsupportedAssetUrlError(err: unknown): boolean {
  const message = String((err as { message?: unknown })?.message ?? err ?? '').toLowerCase()
  return (
    message.includes('not a function') ||
    message.includes('not implemented') ||
    message.includes('unsupported channel') ||
    message.includes('unknown channel') ||
    message.includes('no handler registered')
  )
}

export function isValidImageUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false
  const trimmed = url.trim()
  if (!trimmed) return false
  if (trimmed.includes(BLANK_GIF_MARKER)) return false
  if (trimmed.startsWith('javascript:') || trimmed === '#') return false
  return true
}

export function normalizeImageUrl(imageUrl: string, baseUrl = BASE_URL): string {
  const trimmed = (imageUrl || '').trim()
  if (!isValidImageUrl(trimmed)) return ''
  if (isDataUrl(trimmed) || isAssetUrl(trimmed)) {
    return trimmed
  }
  if (trimmed.startsWith('//')) {
    return normalizeImageUrl(`https:${trimmed}`, baseUrl)
  }
  // Bare tamhoan.com does not always answer HTTPS directly; route assets to truyen.tamhoan.com
  if (/^https?:\/\/tamhoan\.com\//i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\/tamhoan\.com\//i, `${BASE_URL}/`)
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    try {
      return new URL(trimmed, baseUrl).toString()
    } catch {
      return `${baseUrl.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`
    }
  }
  return trimmed
}

export function resolveUrl(urlStr: string, baseUrl = BASE_URL): string {
  return normalizeImageUrl(urlStr, baseUrl)
}

export function toProxyImageUrl(url: string, baseUrl = BASE_URL): string {
  if (!url) return ''
  const trimmed = url.trim()
  if (!isValidImageUrl(trimmed)) return ''
  if (isDataUrl(trimmed) || isAssetUrl(trimmed) || /^https?:\/\/images\.weserv\.nl\//i.test(trimmed)) {
    return trimmed
  }
  try {
    const normalized = normalizeImageUrl(trimmed, baseUrl)
    const parsed = new URL(normalized)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return trimmed
    const baseHost = new URL(baseUrl).hostname
    if (parsed.hostname === baseHost) return parsed.href
    return `https://images.weserv.nl/?url=${encodeURIComponent(`${parsed.hostname}${parsed.pathname}${parsed.search}`)}&output=webp`
  } catch {
    return trimmed
  }
}

export function extractImageSrc(imgEl: Element | null | undefined, baseUrl = BASE_URL): string {
  if (!imgEl) return ''
  const candidates = [
    imgEl.getAttribute('data-src'),
    imgEl.getAttribute('data-original'),
    imgEl.getAttribute('src'),
    imgEl.getAttribute('data-bg')
  ]
  for (const candidate of candidates) {
    if (candidate && isValidImageUrl(candidate)) {
      const normalized = normalizeImageUrl(candidate, baseUrl)
      if (normalized) return normalized
    }
  }
  return ''
}

async function tryFetchCandidate(
  url: string,
  mode: 'asset' | 'data'
): Promise<{ value: string | null; unsupportedAsset: boolean }> {
  try {
    if (mode === 'asset') {
      const assetUrl = await tamHoanClient.fetchAssetUrl(url, IMAGE_ACCEPT_HEADERS)
      if (isAssetUrl(assetUrl)) {
        return { value: assetUrl, unsupportedAsset: false }
      }
      return { value: null, unsupportedAsset: false }
    }
    const dataUrl = await tamHoanClient.fetchDataUrl(url, IMAGE_ACCEPT_HEADERS)
    if (isDataUrl(dataUrl)) {
      return { value: dataUrl, unsupportedAsset: false }
    }
    return { value: null, unsupportedAsset: false }
  } catch (err) {
    return {
      value: null,
      unsupportedAsset: mode === 'asset' && isUnsupportedAssetUrlError(err)
    }
  }
}

async function fetchImageCandidates(
  normalizedUrl: string,
  baseUrl: string,
  mode: 'asset' | 'data'
): Promise<{ value: string | null; unsupportedAsset: boolean }> {
  // 1. Try direct URL first for same-origin Tam Hoan assets
  const directRes = await tryFetchCandidate(normalizedUrl, mode)
  if (directRes.value || directRes.unsupportedAsset) return directRes

  // 2. Fallback to Weserv proxy for third-party hosts
  const proxyUrl = toProxyImageUrl(normalizedUrl, baseUrl)
  if (proxyUrl && proxyUrl !== normalizedUrl) {
    const proxyRes = await tryFetchCandidate(proxyUrl, mode)
    if (proxyRes.value || proxyRes.unsupportedAsset) return proxyRes
  }

  return { value: null, unsupportedAsset: false }
}

export async function fetchImageAsAssetUrl(imageUrl: string, baseUrl = BASE_URL): Promise<string> {
  const trimmed = (imageUrl || '').trim()
  if (!isValidImageUrl(trimmed)) return ''
  if (isDataUrl(trimmed) || isAssetUrl(trimmed)) return trimmed

  const normalizedUrl = normalizeImageUrl(trimmed, baseUrl)
  if (!normalizedUrl) return ''

  if (isHostFetchAssetUrlAvailable()) {
    const assetResult = await fetchImageCandidates(normalizedUrl, baseUrl, 'asset')
    if (assetResult.value) return assetResult.value
    if (!assetResult.unsupportedAsset) return normalizedUrl
  }

  const dataResult = await fetchImageCandidates(normalizedUrl, baseUrl, 'data')
  if (dataResult.value) return dataResult.value

  return normalizedUrl
}

export const fetchImageAsDataUrl = fetchImageAsAssetUrl

export async function proxyBookImages<T extends { book_image?: string }>(
  items: T[],
  concurrency = 8,
  baseUrl = BASE_URL
): Promise<T[]> {
  if (!Array.isArray(items) || items.length === 0) return items
  const result = items.map(item => ({ ...item }))
  let nextIndex = 0

  const worker = async () => {
    while (nextIndex < result.length) {
      const index = nextIndex
      nextIndex += 1
      if (result[index].book_image) {
        result[index].book_image = await fetchImageAsAssetUrl(result[index].book_image!, baseUrl)
      }
    }
  }

  const workerCount = Math.min(concurrency, result.length)
  await Promise.all(Array.from({ length: workerCount }, worker))
  return result
}
