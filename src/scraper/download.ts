import { getNovelApi, logger } from '../utilities'
import { fetchBookDetail } from './bookDetail'
import { fetchChapter } from './chapter'

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2, delayMs = 250): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastError = err
      if (attempt < retries) {
        await delay(delayMs * (attempt + 1))
      }
    }
  }
  throw lastError
}

export async function fetchDownloadContent(
  request: ScraperDownloadRequest,
  options: { delayMs?: number } = {}
): Promise<ScraperBookDetailWithContent> {
  const { book_id, volume_id } = request
  if (!book_id || String(book_id).trim() === '') {
    throw new Error('Missing book_id in download request.')
  }

  const bookIdStr = String(book_id).trim()
  const bookDetail = await fetchBookDetail(bookIdStr)

  if (!bookDetail.volumes || bookDetail.volumes.length === 0) {
    throw new Error(`Không tìm thấy danh sách tập cho truyện "${bookIdStr}".`)
  }

  let targetVolumes = bookDetail.volumes
  if (volume_id !== undefined && volume_id !== null && String(volume_id).trim() !== '') {
    const volIdStr = String(volume_id).trim()
    targetVolumes = bookDetail.volumes.filter(v => {
      if (v.volume_id !== undefined && String(v.volume_id) === volIdStr) return true
      if (v.volume_id !== undefined && String(v.volume_id).endsWith(`/${volIdStr}`)) return true
      if (String(v.volume_number) === volIdStr) return true
      return false
    })

    if (targetVolumes.length === 0) {
      throw new Error(`Không tìm thấy tập "${volIdStr}" trong truyện "${bookIdStr}".`)
    }
  }

  const totalChapters = targetVolumes.reduce((sum, vol) => sum + vol.chapters.length, 0)
  let completedChapters = 0
  const throttleMs = options.delayMs ?? 250
  const novelApi = getNovelApi()

  await logger.info(
    `[Download] Starting download for "${bookDetail.book_name}" (${bookDetail.book_id}): ${targetVolumes.length} volume(s), ${totalChapters} chapter(s).`
  )

  const downloadedVolumes: ScraperVolumeWithContent[] = []

  for (const vol of targetVolumes) {
    const downloadedChapters: ScraperChapter[] = []

    for (const chapMeta of vol.chapters) {
      if (novelApi?.progress) {
        const percentage = totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0
        try {
          await novelApi.progress.report({
            message: `Đang tải: ${chapMeta.chapter_name} (${completedChapters + 1}/${totalChapters})`,
            percentage
          })
        } catch {
          // Ignore progress reporting failures
        }
      }

      const chapterData = await withRetry(() =>
        fetchChapter(String(chapMeta.chapter_id), String(bookDetail.book_id))
      )

      downloadedChapters.push({
        ...chapMeta,
        ...chapterData,
        chapter_id: chapMeta.chapter_id ?? chapterData.chapter_id,
        chapter_name: chapMeta.chapter_name || chapterData.chapter_name,
        chapter_number: chapMeta.chapter_number || chapterData.chapter_number,
        volume_id: vol.volume_id ?? `${bookDetail.book_id}/${vol.volume_number}`,
        book_id: bookDetail.book_id
      })

      completedChapters += 1

      if (completedChapters < totalChapters && throttleMs > 0) {
        await delay(throttleMs)
      }
    }

    downloadedVolumes.push({
      volume_id: vol.volume_id ?? `${bookDetail.book_id}/${vol.volume_number}`,
      volume_name: vol.volume_name,
      volume_number: vol.volume_number,
      created_at: vol.created_at,
      updated_at: vol.updated_at,
      chapters: downloadedChapters
    })
  }

  if (novelApi?.progress) {
    try {
      await novelApi.progress.report({
        message: `Hoàn tất tải truyện: ${bookDetail.book_name}`,
        percentage: 100
      })
    } catch {
      // Ignore progress reporting failures
    }
  }

  await logger.info(`[Download] Completed download for "${bookDetail.book_name}".`)

  const { volumes: _rawVolumes, ...bookMeta } = bookDetail
  return {
    ...bookMeta,
    book_id: bookDetail.book_id || bookIdStr,
    volumes: downloadedVolumes
  }
}
