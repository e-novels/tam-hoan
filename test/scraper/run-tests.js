'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const runScraperContractTests = require('./contract.test')
const runCoreModulesTests = require('./core-modules.test')
const runSearchBookChapterTests = require('./search-book-chapter.test')
const runCommentDownloadTests = require('./comment-download.test')

module.exports = async function runScraperTests(root, manifest) {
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

  const mockSearchHtml = `
    <div class="FilterStory_Category">
      <a data-id="1">Huyền Huyễn</a>
      <a data-id="4">Tiên Hiệp</a>
      <a data-id="28">Giả Tưởng</a>
    </div>
    <div class="filterData">
      <div class="row">
        <div class="col-6 col-sm-4 col-xl-3">
          <div class="card card-img-scale">
            <a href="https://truyen.tamhoan.com/truyen/tang-phong" title="Tàng Phong">
              <img class="card-img" src="/storage/thumb_200x300/tang-phong.jpg" alt="Tàng Phong" />
            </a>
            <div class="card-img-overlay">
              <h4><a href="https://truyen.tamhoan.com/truyen/tang-phong" title="Tàng Phong">Tàng Phong</a></h4>
              <a href="https://truyen.tamhoan.com/tac-gia/han-tung-la-thieu-nien">Hắn Từng Là Thiếu Niên</a>
            </div>
          </div>
        </div>
      </div>
      <ul class="pagination filter">
        <li class="page-item active"><a class="page-link" href="https://truyen.tamhoan.com/loc-truyen?page=1">1</a></li>
        <li class="page-item"><a class="page-link" href="https://truyen.tamhoan.com/loc-truyen?page=2">2</a></li>
        <li class="page-item"><a class="page-link" href="https://truyen.tamhoan.com/loc-truyen?page=2" aria-label="Next">Next</a></li>
      </ul>
    </div>
  `

  const mockBookDetailHtml = `
    <!doctype html>
    <html lang="vi">
      <head>
        <meta name="_token" content="mock-csrf-token" />
        <link rel="canonical" href="https://truyen.tamhoan.com/truyen/tang-phong" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Book",
                "name": "Tàng Phong",
                "url": "https://truyen.tamhoan.com/truyen/tang-phong",
                "image": { "@type": "ImageObject", "url": "https://truyen.tamhoan.com/storage/thumb_fb/tang-phong.jpg" },
                "dateModified": "2026-12-31T07:58:51+07:00"
              }
            ]
          }
        </script>
      </head>
      <body>
        <header><h1 class="fs-3">Tầm Hoan</h1></header>
        <main>
          <div class="stories-infomation">
            <div class="book"><img src="/storage/thumb_200x300/tang-phong.jpg" /></div>
            <h1 class="fs-4 fw-bold">Tàng Phong</h1>
            <div class="rate">
              <fieldset class="rating" data-tid="1450"></fieldset>
              <span>(9.2/15)</span>
            </div>
            <p><span>Tác giả:</span> <a href="https://truyen.tamhoan.com/tac-gia/han-tung-la-thieu-nien">Hắn Từng Là Thiếu Niên</a></p>
            <p><span>Lượt xem:</span> 99,169</p>
            <p><span>Số chương:</span> 2</p>
            <a href="https://truyen.tamhoan.com/the-loai/huyen-huyen">Huyền Huyễn</a>
            <a href="https://truyen.tamhoan.com/the-loai/gia-tuong">Giả Tưởng</a>
            <div class="stories-intro">
              <div class="intro-content"><p>Thái Tử giết cha, trời giáng tai họa người chết đói khắp nơi.</p></div>
            </div>
            <span class="stories-status">Đang ra</span>
          </div>
          <button data-sid="1450"><span class="SubCount">12</span></button>
          <button id="comments-tab" data-productid="1450">Bình luận <span class="badge">5</span></button>
          <div class="dschuong">
            <h3><a href="https://truyen.tamhoan.com/tang-phong/397332">Q1 - Chương 01: Ăn mày hỏi mệnh</a></h3>
            <h3><a href="https://truyen.tamhoan.com/tang-phong/449933">Q2 - Chương 169: Diện thánh (2)</a></h3>
          </div>
        </main>
      </body>
    </html>
  `

  const mockChapterHtml = `
    <!doctype html>
    <html lang="vi">
      <head>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Chapter",
            "headline": "Q2 - Chương 169: Diện thánh (2) – Tàng Phong",
            "url": "https://truyen.tamhoan.com/tang-phong/449933",
            "datePublished": "2026-12-31T17:58:11+07:00",
            "dateModified": "2026-12-31T17:58:11+07:00"
          }
        </script>
      </head>
      <body>
        <nav>
          <ol class="breadcrumb">
            <li class="breadcrumb-item"><a href="https://truyen.tamhoan.com/truyen/tang-phong">Tàng Phong</a></li>
            <li class="breadcrumb-item active">Q2 - Chương 169: Diện thánh (2)</li>
          </ol>
        </nav>
        <div class="chapContent">
          <div class="selectChap" data-tid="1450" data-cid="449933"></div>
          <div class="content">
            <h2>Q2 - Chương 169: Diện thánh (2)</h2>
            <p>"Cấm địa hoàng cung, người tự tiện vào giết chết bất luận tội."</p>
            <p>Từ Hàn nhíu nhíu mày, trầm giọng nói.</p>
          </div>
        </div>
      </body>
    </html>
  `

  const mockCommentsHtml = `
    <div id="xunhuancmt">
      <ul class="list_comment">
        <li id="commentId_501" class="comment_detail">
          <img src="https://truyen.tamhoan.com/forum/data/avatars/s/0/941.jpg" />
          <div class="comment_content">
            <span class="comment_author"><strong><a href="https://tamhoan.com/forum/index.php?members/941">Dương Tử Mặc</a></strong></span>
            <span class="comment_date">00:25 | 14/10/2020</span>
            <span class="cmt_content">Truyện dịch rất mượt!</span>
          </div>
          <ul class="list_reply">
            <li class="comment_detail">
              <img src="https://truyen.tamhoan.com/forum/data/avatars/s/0/804.jpg" />
              <div class="comment_content">
                <span class="comment_author"><strong><a href="https://tamhoan.com/forum/index.php?members/804">Zi</a></strong></span>
                <span class="reply_date">20:47 | 04/08/2021</span>
                <span class="cmt_content">Cảm ơn bạn đã ủng hộ!</span>
              </div>
            </li>
          </ul>
        </li>
      </ul>
    </div>
  `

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
            return mockSearchHtml
          }
          if (u.pathname === '/loc-truyen') {
            return mockSearchHtml
          }
          if (u.pathname.startsWith('/truyen/')) {
            return mockBookDetailHtml
          }
          if (u.pathname.includes('invalid')) {
            return '<div class="chapContent"><div class="content"><p>   </p></div></div>'
          }
          if (u.pathname.startsWith('/tang-phong/') || u.pathname.includes('301')) {
            return mockChapterHtml
          }
          throw new Error(`Unexpected fetchText URL: ${url}`)
        },
        fetchJson: async url => {
          requests.push(url)
          const u = new URL(url)
          if (u.pathname.startsWith('/chap/load/mobile/1450/')) {
            return {
              view: '',
              data: [
                { id: 397332, chap_number: 'Q1 - Chương 01', name: 'Ăn mày hỏi mệnh', truyen_alias: 'tang-phong' },
                { id: 449933, chap_number: 'Q2 - Chương 169', name: 'Diện thánh (2)', truyen_alias: 'tang-phong' }
              ]
            }
          }
          if (u.pathname === '/comments/story/load-comment') {
            return { view: mockCommentsHtml }
          }
          if (u.pathname === '/comments/story/load-more-comment') {
            return { view: '', page: 0 }
          }
          if (u.pathname === '/comments/story/reply/load-more') {
            return { view: '', page: 0 }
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

    // Filter options
    const filterOpts = await handlers.getFilterOptions({ fieldId: 'category', filters: {} })
    assert.ok(filterOpts.options.some(o => o.value === '4' && o.label === 'Tiên Hiệp'))

    // Search
    const searchRes = await handlers.search({ filters: { query: 'tàng phong' }, page: 1, pageSize: 28 })
    assert.equal(searchRes.items[0].book_id, 'tang-phong')
    assert.equal(searchRes.items[0].book_name, 'Tàng Phong')
    assert.equal(searchRes.items[0].book_image, 'novel-ext://mock-token/cover.jpg')
    assert.equal(searchRes.pagination.hasNextPage, true)

    // Book detail
    const detail = await handlers.getBookDetail({ bookRef: 'tang-phong' })
    assert.equal(detail.book_id, 'tang-phong')
    assert.equal(detail.book_name, 'Tàng Phong')
    assert.equal(detail.volumes.length, 2)
    assert.equal(detail.volumes[0].chapters[0].chapter_id, 'tang-phong/397332')

    // Chapter
    const chapter = await handlers.getChapter({ chapterRef: 'tang-phong/449933', bookRef: 'tang-phong' })
    assert.equal(chapter.chapter_id, 'tang-phong/449933')
    assert.equal(chapter.chapter_number, 169)
    assert.equal(chapter.content.length, 2)

    // Comments
    const comments = await handlers.getComments({ bookRef: 'tang-phong', page: 1 })
    assert.equal(comments.data.length, 1)
    assert.equal(comments.data[0].socket_id, 501)
    assert.equal(comments.data[0].replies.length, 1)

    // Download
    const downloaded = await handlers.download({ book_id: 'tang-phong' })
    assert.equal(downloaded.book_id, 'tang-phong')
    assert.equal(downloaded.volumes.length, 2)
    assert.equal(downloaded.volumes[1].chapters[0].content.length, 2)

    // Negative failure assertions
    await assert.rejects(
      () => handlers.search({ filters: { query: 'rate-limited' }, page: 1, pageSize: 28 }),
      /HTTP 429/
    )
    await assert.rejects(
      () => handlers.getChapter({ chapterRef: 'tang-phong/invalid' }),
      /did not contain readable text/
    )

    // Contract enforcement suite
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
