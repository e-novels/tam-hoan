'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')

module.exports = async function runSearchBookChapterTests(root) {
  console.log('  Running Tam Hoan Search, BookDetail & Chapter Unit Tests...')
  const entryPath = path.join(root, 'dist', 'index.js')
  delete require.cache[require.resolve(entryPath)]
  const ext = require(entryPath)

  // 1. Category parsing & filter options
  const filterHtml = `
    <div class="FilterStory_Category">
      <a data-id="1">Huyền Huyễn</a>
      <a data-id="4">Tiên Hiệp</a>
      <a data-id="4">Tiên Hiệp (dup)</a>
    </div>
  `
  assert.deepEqual(ext.parseCategoriesFromHtml(filterHtml), [
    { label: 'Huyền Huyễn', value: '1' },
    { label: 'Tiên Hiệp', value: '4' }
  ])
  assert.ok(ext.parseCategoriesFromHtml('').length >= 35)

  // 2. Search HTML parsing (.card-img-scale & pagination)
  const searchHtml = `
    <div class="filterData">
      <div class="row">
        <div class="col-6">
          <div class="card card-img-scale">
            <a href="https://truyen.tamhoan.com/truyen/tang-phong" title="Tàng Phong">
              <img class="card-img" src="/storage/thumb_200x300/tang-phong.jpg" />
            </a>
            <div class="card-img-overlay">
              <h4><a href="https://truyen.tamhoan.com/truyen/tang-phong" title="Tàng Phong">Tàng Phong</a></h4>
              <a href="https://truyen.tamhoan.com/tac-gia/han-tung-la-thieu-nien">Hắn Từng Là Thiếu Niên</a>
            </div>
          </div>
        </div>
        <div class="col-6">
          <div class="card card-img-scale">
            <a href="https://truyen.tamhoan.com/truyen/co-chan-nhan" title="Cổ Chân Nhân">
              <img class="card-img" src="/storage/thumb_200x300/co-chan-nhan.jpg" />
            </a>
            <div class="card-img-overlay">
              <h4><a href="https://truyen.tamhoan.com/truyen/co-chan-nhan">Cổ Chân Nhân</a></h4>
              <a href="https://truyen.tamhoan.com/tac-gia/co-chan-nhan">Cổ chân nhân</a>
            </div>
          </div>
        </div>
      </div>
      <ul class="pagination filter">
        <li class="page-item active"><a class="page-link" href="https://truyen.tamhoan.com/loc-truyen?page=1">1</a></li>
        <li class="page-item"><a class="page-link" href="https://truyen.tamhoan.com/loc-truyen?page=2">2</a></li>
        <li class="page-item"><a class="page-link" href="https://truyen.tamhoan.com/loc-truyen?page=12" aria-label="Last">Last</a></li>
      </ul>
    </div>
  `
  const parsedSearch = ext.parseSearchResultsHtml(searchHtml, 1, 28)
  assert.equal(parsedSearch.items.length, 2)
  assert.equal(parsedSearch.items[0].book_id, 'tang-phong')
  assert.equal(parsedSearch.items[0].book_name, 'Tàng Phong')
  assert.equal(parsedSearch.items[0].book_image, 'https://truyen.tamhoan.com/storage/thumb_200x300/tang-phong.jpg')
  assert.deepEqual(parsedSearch.items[0].authors, [
    { author_id: 'han-tung-la-thieu-nien', author_name: 'Hắn Từng Là Thiếu Niên' }
  ])
  assert.equal(parsedSearch.pagination.totalPages, 12)
  assert.equal(parsedSearch.pagination.hasNextPage, true)

  // AJAX JSON search layout=1 parsing
  const ajaxJson = JSON.stringify({
    data: `<div class="card latestHover">
      <img src="/storage/thumb_200x300/tru-tien.jpg" />
      <h4><a href="https://truyen.tamhoan.com/truyen/tru-tien">Tru Tiên</a></h4>
      <a href="https://truyen.tamhoan.com/tac-gia/tieu-dinh">Tiêu Đỉnh</a>
    </div>`,
    nextPage: 2,
    stop: false
  })
  const parsedAjax = ext.parseSearchResultsHtml(ajaxJson, 1, 28)
  assert.equal(parsedAjax.items.length, 1)
  assert.equal(parsedAjax.items[0].book_id, 'tru-tien')
  assert.equal(parsedAjax.pagination.hasNextPage, true)

  // Empty search
  const emptyRes = ext.parseSearchResultsHtml('<div class="filterData">Ùi, Không tìm thấy truyện nào.</div>', 1, 28)
  assert.equal(emptyRes.items.length, 0)
  assert.equal(emptyRes.pagination.hasNextPage, false)

  // 3. BookDetail parsing & volume grouping
  const bookHtml = `
    <html>
      <head>
        <link rel="canonical" href="https://truyen.tamhoan.com/truyen/co-chan-nhan" />
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "Book",
                "name": "Cổ Chân Nhân",
                "url": "https://truyen.tamhoan.com/truyen/co-chan-nhan",
                "image": { "@type": "ImageObject", "url": "https://truyen.tamhoan.com/storage/thumb_fb/co-chan-nhan.png" },
                "dateModified": "2026-12-31T11:19:07+07:00"
              }
            ]
          }
        </script>
      </head>
      <body>
        <header><h1 class="fs-3">Tầm Hoan</h1></header>
        <main>
          <div class="stories-infomation">
            <div class="book"><img src="/storage/thumb_200x300/co-chan-nhan.jpg" /></div>
            <h1 class="fs-4 fw-bold">Cổ Chân Nhân</h1>
            <div class="rate">
              <fieldset class="rating" data-tid="381"></fieldset>
              <span>(9.64/33)</span>
            </div>
            <p><span>Tác giả:</span> <a href="https://truyen.tamhoan.com/tac-gia/co-chan-nhan">Cổ chân nhân</a></p>
            <p><span>Lượt xem:</span> 40,549</p>
            <p><span>Số chương:</span> 176</p>
            <a href="https://truyen.tamhoan.com/the-loai/tien-hiep">Tiên Hiệp</a>
            <div class="stories-intro">
              <div class="intro-content"><p>Con người linh hồn vạn vật.</p><p>Cổ là tinh hoa trời đất.</p></div>
            </div>
            <span class="stories-status">Đang ra</span>
          </div>
          <button data-sid="381"><span class="SubCount">16</span></button>
          <button id="comments-tab" data-productid="381">Bình luận <span class="badge">69</span></button>
          <div class="dschuong">
            <h3><a href="https://truyen.tamhoan.com/co-chan-nhan/188604">Q1 - C1: Dù bỏ mình</a></h3>
            <h3><a href="https://truyen.tamhoan.com/co-chan-nhan/188605">Q1 - C2: Giác ngộ</a></h3>
          </div>
        </main>
      </body>
    </html>
  `
  const parsedBook = ext.parseBookDetailHtml(bookHtml, 'co-chan-nhan')
  assert.equal(parsedBook.storyId, 381)
  assert.equal(parsedBook.firstChapterId, 188604)
  assert.equal(parsedBook.detail.book_id, 'co-chan-nhan')
  assert.equal(parsedBook.detail.book_name, 'Cổ Chân Nhân')
  assert.equal(parsedBook.detail.status, 'ongoing')
  assert.equal(parsedBook.detail.views, 40549)
  assert.equal(parsedBook.detail.follow, 16)
  assert.equal(parsedBook.detail.total_comment, 69)
  assert.equal(parsedBook.detail.average_rating, 4.82)
  assert.equal(parsedBook.detail.rating_count, 33)
  assert.equal(parsedBook.detail.book_genre[0].category_id, '4')
  assert.equal(parsedBook.detail.book_genre[0].category_name, 'Tiên Hiệp')
  assert.equal(parsedBook.detail.description, 'Con người linh hồn vạn vật.\n\nCổ là tinh hoa trời đất.')
  assert.equal(parsedBook.detail.latest_update, '2026-12-31T04:19:07.000Z')

  // Volume grouping: explicit Q1 / Q2 / Q3
  const multiVols = ext.mapMobileChaptersToVolumes([
    { id: 1, chap_number: 'Q1 - Chương 01', name: 'Mở đầu', truyen_alias: 'tang-phong' },
    { id: 2, chap_number: 'Q1 - Chương 02', name: 'Tiếp', truyen_alias: 'tang-phong' },
    { id: 3, chap_number: 'Q2 - Chương 01', name: 'Quyển hai', truyen_alias: 'tang-phong' },
    { id: 4, chap_number: 'Quyển 3 - Chương 01', name: 'Quyển ba', truyen_alias: 'tang-phong' }
  ], 'tang-phong')
  assert.equal(multiVols.length, 3)
  assert.equal(multiVols[0].volume_name, 'Quyển 1')
  assert.equal(multiVols[0].chapters.length, 2)
  assert.equal(multiVols[0].chapters[0].chapter_id, 'tang-phong/1')
  assert.equal(multiVols[0].chapters[0].chapter_name, 'Q1 - Chương 01: Mở đầu')
  assert.equal(multiVols[1].volume_name, 'Quyển 2')
  assert.equal(multiVols[2].volume_name, 'Quyển 3')

  // Volume grouping: large flat list (> 100 chapters)
  const manyChaps = Array.from({ length: 245 }, (_, i) => ({
    chapter_id: `pntt/${i + 1}`,
    chapter_name: `Chương ${i + 1}`,
    chapter_number: i + 1
  }))
  const chunkedVols = ext.groupChaptersIntoVolumes(manyChaps, 'pntt', 100)
  assert.equal(chunkedVols.length, 3)
  assert.equal(chunkedVols[0].volume_name, 'Tập 1 (Chương 1 - Chương 100)')
  assert.equal(chunkedVols[0].chapters.length, 100)
  assert.equal(chunkedVols[2].volume_name, 'Tập 3 (Chương 201 - Chương 245)')
  assert.equal(chunkedVols[2].chapters.length, 45)

  // 4. Chapter URL resolution & HTML parsing
  assert.equal(ext.resolveChapterUrl('tang-phong/449933'), 'https://truyen.tamhoan.com/tang-phong/449933')
  assert.equal(ext.resolveChapterUrl('449933', 'tang-phong'), 'https://truyen.tamhoan.com/tang-phong/449933')

  const chapHtml = `
    <html>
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
        <nav><ol class="breadcrumb">
          <li class="breadcrumb-item"><a href="https://truyen.tamhoan.com/truyen/tang-phong">Tàng Phong</a></li>
          <li class="breadcrumb-item active">Q2 - Chương 169: Diện thánh (2)</li>
        </ol></nav>
        <div class="chapContent">
          <div class="selectChap" data-tid="1450" data-cid="449933"></div>
          <div class="content">
            <h2>Q2 - Chương 169: Diện thánh (2)</h2>
            <p>"Cấm địa hoàng cung."</p>
            <p>Từ Hàn nhíu mày.</p>
            <p> </p>
          </div>
        </div>
      </body>
    </html>
  `
  const parsedChap = ext.parseChapterHtml(chapHtml, 'tang-phong/449933')
  assert.equal(parsedChap.storyId, 1450)
  assert.equal(parsedChap.chapter.chapter_id, 'tang-phong/449933')
  assert.equal(parsedChap.chapter.book_id, 'tang-phong')
  assert.equal(parsedChap.chapter.chapter_name, 'Q2 - Chương 169: Diện thánh (2)')
  assert.equal(parsedChap.chapter.chapter_number, 169)
  assert.deepEqual(parsedChap.chapter.content, ['"Cấm địa hoàng cung."', 'Từ Hàn nhíu mày.'])
  assert.equal(parsedChap.chapter.created_at, '2026-12-31T10:58:11.000Z')

  // 5. Network-mocked executeSearch, fetchBookDetail (with mobile chapter loader), fetchChapter
  const requestedUrls = []
  const storageMap = new Map()
  ext.initExtensionApi({
    version: '1.0.0',
    platform: 'darwin',
    extension: { id: 'tam-hoan' },
    logger: { info: async () => {}, warn: async () => {}, error: async () => {} },
    scraper: { register: async () => {} },
    settings: { register: async () => {} },
    storage: {
      get: async k => storageMap.get(k) ?? null,
      set: async (k, v) => { storageMap.set(k, v) },
      remove: async k => { storageMap.delete(k) },
      createAssetUrl: async () => null
    },
    network: {
      fetchText: async url => {
        requestedUrls.push(url)
        const u = new URL(url)
        if (u.pathname === '/loc-truyen' || u.pathname === '/tim-kiem') return searchHtml
        if (u.pathname === '/truyen/co-chan-nhan') return bookHtml
        if (u.pathname === '/tang-phong/449933') return chapHtml
        throw new Error(`Unexpected URL: ${url}`)
      },
      fetchJson: async url => {
        requestedUrls.push(url)
        if (url.includes('/chap/load/mobile/381/188604')) {
          return {
            view: '',
            data: [
              { id: 188604, chap_number: 'Q1 - C1', name: 'Dù bỏ mình', truyen_alias: 'co-chan-nhan' },
              { id: 188605, chap_number: 'Q1 - C2', name: 'Giác ngộ', truyen_alias: 'co-chan-nhan' },
              { id: 188606, chap_number: 'Q2 - C1', name: 'Hành trình mới', truyen_alias: 'co-chan-nhan' }
            ]
          }
        }
        throw new Error(`Unexpected JSON URL: ${url}`)
      },
      fetchDataUrl: async () => 'data:image/jpeg;base64,Y292ZXI=',
      fetchAssetUrl: async () => 'novel-ext://mock/img.jpg'
    }
  })
  ext.tamHoanClient.resetSessionState()

  const s1 = await ext.executeSearch({ query: 'tàng phong' }, 2, 28)
  assert.equal(s1.items.length, 2)
  assert.equal(s1.items[0].book_image, 'novel-ext://mock/img.jpg')
  assert.ok(requestedUrls[0].includes('/tim-kiem?tr=t%C3%A0ng+phong&page=2'))

  const s2 = await ext.executeSearch({ author: 'Vong Ngữ' }, 1, 28)
  assert.equal(s2.items.length, 2)
  assert.ok(requestedUrls.some(u => u.includes('/tim-kiem?tg=Vong+Ng%E1%BB%AF')))

  const s3 = await ext.executeSearch({ category: ['1', '4'], count: '200', status: 'Hoàn thành', order: 'id' }, 1, 28)
  assert.equal(s3.items.length, 2)
  assert.ok(requestedUrls.some(u => u.includes('/loc-truyen?category=1%2C4&count=200&status=Ho%C3%A0n+th%C3%A0nh&order=id&page=1')))

  const bd = await ext.fetchBookDetail('co-chan-nhan')
  assert.equal(bd.volumes.length, 2)
  assert.equal(bd.volumes[0].volume_name, 'Quyển 1')
  assert.equal(bd.volumes[1].volume_name, 'Quyển 2')
  assert.equal(bd.total_index, 3)
  assert.equal(await ext.getCachedStoryId('co-chan-nhan'), 381)

  const ch = await ext.fetchChapter('tang-phong/449933')
  assert.equal(ch.chapter_id, 'tang-phong/449933')
  assert.equal(await ext.getCachedStoryId('tang-phong'), 1450)

  console.log('  [PASS] All Tam Hoan Search, BookDetail & Chapter Unit Tests passed.')
}
