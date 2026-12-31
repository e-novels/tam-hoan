'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const runScraperContractTests = require('./contract.test')
const runCoreModulesTests = require('./core-modules.test')
const runSearchBookChapterTests = require('./search-book-chapter.test')
const runCommentDownloadTests = require('./comment-download.test')

function readFixture(root, filename) {
  return fs.readFileSync(path.join(root, 'test', 'scraper', 'fixtures', filename), 'utf8')
}

function readJsonFixture(root, filename) {
  return JSON.parse(readFixture(root, filename))
}

module.exports = async function runScraperTests(root, manifest) {
  const searchHtml = readFixture(root, 'search.html')
  const bookDetailHtml = readFixture(root, 'book-detail.html')
  const chaptersMobile = readJsonFixture(root, 'chapters-mobile.json')
  const chapterHtml = readFixture(root, 'chapter.html')
  const commentsPage1 = readJsonFixture(root, 'comments.json')
  const commentsPage2 = readJsonFixture(root, 'comments-more.json')
  const repliesPayload = readJsonFixture(root, 'replies.json')

  assert.equal(manifest.name, 'tam-hoan')
  assert.equal(manifest.icon, './public/icon.png')
  assert.ok(manifest.permissions.includes('network'))
  assert.ok(manifest.permissions.includes('reader'))
  assert.ok(manifest.permissions.includes('storage'))
  assert.ok(Array.isArray(manifest.network?.allowedHosts) && manifest.network.allowedHosts.length > 0)
  assert.equal(
    manifest.network.allowedHosts.includes(new URL(manifest.contributes.scraper.site.baseUrl).hostname),
    true
  )
  assert.deepEqual(
    manifest.contributes.scraper.capabilities.slice().sort(),
    ['download', 'getBookDetail', 'getChapter', 'getComments', 'getFilterOptions', 'search']
  )

  async function smokeBundle(filename) {
    const entryPath = path.join(root, 'dist', filename)
    assert.ok(fs.existsSync(entryPath), `${filename} must be built before testing`)
    delete require.cache[require.resolve(entryPath)]
    const extension = require(entryPath)
    const logs = []
    const requests = []
    const storageMap = new Map()
    let handlers
    let settingsHandlers

    const mockNovel = {
      version: '1.0.0',
      platform: 'darwin',
      extension: { id: manifest.name },
      logger: {
        info: async value => logs.push(value),
        warn: async () => undefined,
        error: async () => undefined
      },
      progress: {
        report: async () => undefined
      },
      network: {
        fetchText: async url => {
          requests.push(url)
          const u = new URL(url)
          if (u.pathname === '/tim-kiem') {
            if (u.searchParams.get('tr') === 'rate-limited') {
              throw new Error('Source request failed with HTTP 429.')
            }
            if (u.searchParams.get('tr') === 'forbidden') {
              throw new Error('Source request failed with HTTP 403.')
            }
            return searchHtml
          }
          if (u.pathname === '/loc-truyen') {
            return searchHtml
          }
          if (u.pathname.startsWith('/truyen/')) {
            return bookDetailHtml
          }
          if (u.pathname.includes('missing-selector')) {
            return '<html><body><div class="broken-layout">No chapter container</div></body></html>'
          }
          if (u.pathname.includes('invalid')) {
            return '<div class="chapContent"><div class="content"><p>   </p></div></div>'
          }
          if (u.pathname.startsWith('/tang-phong/') || u.pathname.includes('301')) {
            return chapterHtml
          }
          throw new Error(`Unexpected fetchText URL: ${url}`)
        },
        fetchJson: async url => {
          requests.push(url)
          const u = new URL(url)
          if (u.pathname.startsWith('/chap/load/mobile/1450/')) {
            return chaptersMobile
          }
          if (u.pathname === '/comments/story/load-comment') {
            return commentsPage1
          }
          if (u.pathname === '/comments/story/load-more-comment') {
            return commentsPage2
          }
          if (u.pathname === '/comments/story/reply/load-more') {
            return repliesPayload
          }
          throw new Error(`Unexpected fetchJson URL: ${url}`)
        },
        fetchDataUrl: async () => 'data:image/jpeg;base64,Y292ZXI=',
        fetchAssetUrl: async () => 'novel-ext://mock-token/cover.jpg'
      },
      scraper: { register: async registered => { handlers = registered } },
      settings: { register: async registered => { settingsHandlers = registered } },
      storage: {
        get: async key => storageMap.get(key) ?? null,
        set: async (key, val) => { storageMap.set(key, val) },
        remove: async key => { storageMap.delete(key) },
        createAssetUrl: async () => 'novel-ext://mock-token/asset'
      }
    }

    await extension.activate(mockNovel)

    assert.ok(logs.includes(`Activated ${manifest.name}`))
    assert.deepEqual(
      Object.keys(handlers).sort(),
      manifest.contributes.scraper.capabilities.slice().sort()
    )
    assert.deepEqual(
      Object.keys(settingsHandlers).sort(),
      ['checkConnectionAction', 'clearSession', 'loginAndCheckConnection']
    )

    // 1. Filter options
    const filterOpts = await handlers.getFilterOptions({ fieldId: 'category', filters: {} })
    assert.ok(filterOpts.options.some(o => o.value === '4' && o.label === 'Tiên Hiệp'))

    // 2. Search by keyword
    const searchRes = await handlers.search({ filters: { query: 'tàng phong' }, page: 1, pageSize: 28 })
    assert.equal(searchRes.items.length, 2)
    assert.equal(searchRes.items[0].book_id, 'tang-phong')
    assert.equal(searchRes.items[0].book_name, 'Tàng Phong')
    assert.equal(searchRes.items[0].book_image, 'novel-ext://mock-token/cover.jpg')
    assert.equal(searchRes.pagination.totalPages, 5)
    assert.equal(searchRes.pagination.hasNextPage, true)

    // 3. Search by filter (/loc-truyen)
    const filterRes = await handlers.search({
      filters: { category: ['1', '4'], count: '200', status: 'Hoàn thành', order: 'id' },
      page: 2,
      pageSize: 28
    })
    assert.equal(filterRes.items.length, 2)
    assert.ok(
      requests.some(u =>
        u.includes('/loc-truyen?category=1%2C4&count=200&status=Ho%C3%A0n+th%C3%A0nh&order=id&page=2')
      )
    )

    // 4. Book detail + mobile full chapter loader
    const detail = await handlers.getBookDetail({ bookRef: 'tang-phong' })
    assert.equal(detail.book_id, 'tang-phong')
    assert.equal(detail.book_name, 'Tàng Phong')
    assert.equal(detail.status, 'ongoing')
    assert.equal(detail.average_rating, 4.6)
    assert.equal(detail.rating_count, 15)
    assert.equal(detail.volumes.length, 2)
    assert.equal(detail.volumes[0].volume_name, 'Quyển 1')
    assert.equal(detail.volumes[0].chapters.length, 2)
    assert.equal(detail.volumes[0].chapters[0].chapter_id, 'tang-phong/397332')
    assert.equal(detail.volumes[1].volume_name, 'Quyển 2')
    assert.equal(detail.volumes[1].chapters[0].chapter_id, 'tang-phong/449933')

    // 5. Chapter
    const chapter = await handlers.getChapter({ chapterRef: 'tang-phong/449933', bookRef: 'tang-phong' })
    assert.equal(chapter.chapter_id, 'tang-phong/449933')
    assert.equal(chapter.chapter_name, 'Q2 - Chương 169: Diện thánh (2)')
    assert.equal(chapter.chapter_number, 169)
    assert.deepEqual(chapter.content, [
      '"Cấm địa hoàng cung, người tự tiện vào **giết chết bất luận tội**."',
      'Từ Hàn nhíu nhíu mày, trầm giọng nói.'
    ])

    // 6. Comments (page 1, page 2, replies)
    const comments1 = await handlers.getComments({ bookRef: 'tang-phong', page: 1 })
    assert.equal(comments1.data.length, 1)
    assert.equal(comments1.data[0].socket_id, 501)
    assert.equal(comments1.data[0].replies.length, 1)
    assert.equal(comments1.pagination.hasNextPage, true)

    const comments2 = await handlers.getComments({ bookRef: 'tang-phong', page: 2 })
    assert.equal(comments2.data.length, 1)
    assert.equal(comments2.data[0].socket_id, 499)
    assert.equal(comments2.pagination.hasNextPage, false)

    const replies = await handlers.getComments({ bookRef: 'tang-phong', parentRef: '501', page: 1 })
    assert.equal(replies.data.length, 1)
    assert.equal(replies.data[0].user_name, 'Zi')
    assert.equal(replies.data[0].content, 'Phản hồi tải thêm từ máy chủ.')
    assert.equal(replies.pagination.hasNextPage, false)

    // 7. Download (full & single volume)
    const downloaded = await handlers.download({ book_id: 'tang-phong' })
    assert.equal(downloaded.book_id, 'tang-phong')
    assert.equal(downloaded.volumes.length, 2)
    assert.equal(downloaded.volumes[0].chapters.length, 2)
    assert.equal(downloaded.volumes[1].chapters[0].content.length, 2)

    const downloadedVol2 = await handlers.download({ book_id: 'tang-phong', volume_id: 'tang-phong/2' })
    assert.equal(downloadedVol2.volumes.length, 1)
    assert.equal(downloadedVol2.volumes[0].volume_name, 'Quyển 2')

    // 8. Negative & error-handling tests (HTTP 429, 403, missing selector, empty content)
    await assert.rejects(
      () => handlers.search({ filters: { query: 'rate-limited' }, page: 1, pageSize: 28 }),
      /HTTP 429/
    )
    await assert.rejects(
      () => handlers.search({ filters: { query: 'forbidden' }, page: 1, pageSize: 28 }),
      /HTTP 403/
    )
    await assert.rejects(
      () => handlers.getChapter({ chapterRef: 'tang-phong/missing-selector' }),
      /Could not find chapter content/
    )
    await assert.rejects(
      () => handlers.getChapter({ chapterRef: 'tang-phong/invalid' }),
      /did not contain readable text/
    )

    // 9. Contract enforcement suite
    await runScraperContractTests(root, manifest, handlers)
    await extension.deactivate()
  }

  try {
    await Promise.all([smokeBundle('index.js'), smokeBundle('browser.js')])
    await runCoreModulesTests(root)
    await runSearchBookChapterTests(root)
    await runCommentDownloadTests(root)
    console.log(`[${manifest.displayName}] Scraper profile tests passed`)
  } catch (error) {
    console.error(error)
    process.exitCode = 1
  }
}
