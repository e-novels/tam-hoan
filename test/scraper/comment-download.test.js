'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')

module.exports = async function runCommentDownloadTests(root) {
  console.log('  Running Tam Hoan Comment & Download Unit Tests...')
  const entryPath = path.join(root, 'dist', 'index.js')
  delete require.cache[require.resolve(entryPath)]
  const ext = require(entryPath)

  // 1. Date parser test ("HH:mm | DD/MM/YYYY" UTC+7 -> UTC ISO)
  assert.equal(ext.parseTamHoanDate('09:32 | 03/07/2024'), '2024-07-03T02:32:00.000Z')
  assert.equal(ext.parseTamHoanDate('00:25 | 14/10/2020'), '2020-10-13T17:25:00.000Z')

  // 2. Comment HTML parsing (page 1 with inline reply & loadMoreComment)
  const page1Html = `
    <div id="xunhuancmt">
      <div class="show_comment">
        <ul class="list_comment list-unstyled">
          <li id="commentId_355" class="comment_detail d-flex align-items-start mb-4">
            <img class="rounded-circle me-2" src="https://truyen.tamhoan.com/forum/styles/default/xenforo/avatars/avatar_female_s.png" />
            <div class="d-flex flex-column w-100">
              <div class="comment_content">
                <div class="mb-2">
                  <span class="comment_author"><strong><a href="https://tamhoan.com/forum/index.php?members/23748">Múi Nà</a></strong></span>
                  <span class="comment_date">09:32 | 03/07/2024</span>
                </div>
                <span class="cmt_content">Truyện hay quá ad ơi!</span>
              </div>
              <ul class="list_reply list-unstyled">
                <li class="form_reply d-none">
                  <input type="hidden" name="reply_comment_id" value="355" />
                </li>
                <li class="comment_detail d-flex align-items-start my-2 pt-2">
                  <img class="rounded-circle me-2" src="https://truyen.tamhoan.com/forum/data/avatars/s/0/804.jpg" />
                  <div class="comment_content">
                    <div class="mb-2">
                      <span class="comment_author"><strong><a href="https://tamhoan.com/forum/index.php?members/804">Zi</a></strong></span>
                      <span class="reply_date">20:47 | 04/08/2021</span>
                    </div>
                    <span class="cmt_content">Cảm ơn bạn nhiều!</span>
                  </div>
                </li>
                <li class="reply_loadmore">
                  <a class="loadMoreReply" data-productid="355" data-commentid="355" data-page="2">Xem thêm trả lời</a>
                </li>
              </ul>
            </div>
          </li>
          <li class="comment_loadmore">
            <a class="loadMoreComment" data-productid="355" data-page="2">Xem bình luận cũ hơn</a>
          </li>
        </ul>
      </div>
    </div>
  `
  const parsedPage1 = ext.parseCommentsHtml(page1Html, 1)
  assert.equal(parsedPage1.data.length, 1)
  assert.equal(parsedPage1.data[0].socket_id, 355)
  assert.equal(parsedPage1.data[0].user_id, 23748)
  assert.equal(parsedPage1.data[0].user_name, 'Múi Nà')
  assert.equal(parsedPage1.data[0].content, 'Truyện hay quá ad ơi!')
  assert.equal(parsedPage1.data[0].created_at, '2024-07-03T02:32:00.000Z')
  assert.equal(parsedPage1.data[0].replies.length, 1)
  assert.equal(parsedPage1.data[0].replies[0].user_name, 'Zi')
  assert.equal(parsedPage1.data[0].replies[0].user_id, 804)
  assert.equal(parsedPage1.data[0].replies[0].content, 'Cảm ơn bạn nhiều!')
  assert.equal(parsedPage1.data[0].total_reply, 2, '1 inline reply + loadMoreReply indicator')
  assert.equal(parsedPage1.pagination.hasNextPage, true)

  // Reply fragment parsing (uses .reply_author & .reply_date)
  const replyFragment = `
    <li class="comment_detail d-flex align-items-start my-2 pt-2">
      <img class="rounded-circle me-2" src="https://truyen.tamhoan.com/forum/data/avatars/s/0/804.jpg" />
      <div class="comment_content">
        <div class="mb-2">
          <span class="reply_author"><strong><a href="https://tamhoan.com/forum/index.php?members/804">Zi</a></strong></span>
          <span class="reply_date">20:47 | 04/08/2021</span>
        </div>
        <span class="cmt_content">Phản hồi trang 2</span>
      </div>
    </li>
  `
  const parsedReplies = ext.parseCommentsHtml(replyFragment, 2, true, 0)
  assert.equal(parsedReplies.data.length, 1)
  assert.equal(parsedReplies.data[0].user_name, 'Zi')
  assert.equal(parsedReplies.data[0].content, 'Phản hồi trang 2')
  assert.equal(parsedReplies.pagination.hasNextPage, false)

  // 3. End-to-end mocked fetchComments & fetchDownloadContent
  const progressEvents = []
  const storageMap = new Map()
  let chap2Attempts = 0

  ext.initExtensionApi({
    version: '1.0.0',
    platform: 'darwin',
    extension: { id: 'tam-hoan' },
    logger: { info: async () => {}, warn: async () => {}, error: async () => {} },
    scraper: { register: async () => {} },
    settings: { register: async () => {} },
    progress: {
      report: async data => { progressEvents.push(data) }
    },
    storage: {
      get: async k => storageMap.get(k) ?? null,
      set: async (k, v) => { storageMap.set(k, v) },
      remove: async k => { storageMap.delete(k) },
      createAssetUrl: async () => null
    },
    network: {
      fetchText: async url => {
        const u = new URL(url)
        if (u.pathname === '/truyen/nghich-thien-ngu-thu-su') {
          return `
            <div class="stories-infomation">
              <h1>Nghịch Thiên Ngự Thú Sư</h1>
              <fieldset class="rating" data-tid="355"></fieldset>
              <span class="stories-status">Đang ra</span>
            </div>
            <div class="dschuong">
              <h3><a href="/nghich-thien-ngu-thu-su/181589">Q1 - Chương 1: Khởi đầu</a></h3>
              <h3><a href="/nghich-thien-ngu-thu-su/181590">Q2 - Chương 1: Bước ngoặt</a></h3>
            </div>
          `
        }
        if (u.pathname === '/nghich-thien-ngu-thu-su/181589') {
          return `<div class="chapContent"><div class="selectChap" data-tid="355" data-cid="181589"></div><div class="content"><h2>Q1 - Chương 1: Khởi đầu</h2><p>Nội dung chương 1.</p></div></div>`
        }
        if (u.pathname === '/nghich-thien-ngu-thu-su/181590') {
          chap2Attempts += 1
          if (chap2Attempts === 1) throw new Error('Transient network error')
          return `<div class="chapContent"><div class="selectChap" data-tid="355" data-cid="181590"></div><div class="content"><h2>Q2 - Chương 1: Bước ngoặt</h2><p>Nội dung chương 2 sau khi retry.</p></div></div>`
        }
        throw new Error(`Unexpected text URL: ${url}`)
      },
      fetchJson: async url => {
        const u = new URL(url)
        if (u.pathname.startsWith('/chap/load/mobile/355/')) {
          return {
            data: [
              { id: 181589, chap_number: 'Q1 - Chương 1', name: 'Khởi đầu', truyen_alias: 'nghich-thien-ngu-thu-su' },
              { id: 181590, chap_number: 'Q2 - Chương 1', name: 'Bước ngoặt', truyen_alias: 'nghich-thien-ngu-thu-su' }
            ]
          }
        }
        if (u.pathname === '/comments/story/load-comment') {
          return { view: page1Html }
        }
        if (u.pathname === '/comments/story/load-more-comment') {
          return {
            view: `<li id="commentId_300" class="comment_detail"><div class="comment_content"><span class="comment_author"><a>ReaderP2</a></span><span class="comment_date">10:00 | 01/01/2023</span><span class="cmt_content">Trang 2 bình luận</span></div></li>`,
            page: 0
          }
        }
        if (u.pathname === '/comments/story/reply/load-more') {
          return { view: replyFragment, page: 0 }
        }
        throw new Error(`Unexpected JSON URL: ${url}`)
      },
      fetchDataUrl: async () => 'data:image/png;base64,YXZhdGFy',
      fetchAssetUrl: async () => 'novel-ext://mock/avatar.png'
    }
  })
  ext.tamHoanClient.resetSessionState()

  // Comments: page 1 (resolves storyId via book page automatically)
  const c1 = await ext.fetchComments({ bookRef: 'nghich-thien-ngu-thu-su', page: 1 })
  assert.equal(c1.data.length, 1)
  assert.equal(c1.data[0].avatar, 'novel-ext://mock/avatar.png')
  assert.equal(c1.pagination.hasNextPage, true)

  // Comments: page 2
  const c2 = await ext.fetchComments({ bookRef: 'nghich-thien-ngu-thu-su', page: 2 })
  assert.equal(c2.data.length, 1)
  assert.equal(c2.data[0].socket_id, 300)
  assert.equal(c2.data[0].content, 'Trang 2 bình luận')
  assert.equal(c2.pagination.hasNextPage, false)

  // Comments: replies via parentRef
  const rep = await ext.fetchComments({ bookRef: 'nghich-thien-ngu-thu-su', parentRef: '355', page: 1 })
  assert.equal(rep.data.length, 1)
  assert.equal(rep.data[0].content, 'Phản hồi trang 2')
  assert.equal(rep.pagination.hasNextPage, false)

  // Download full book (with retry on chapter 2)
  const dlAll = await ext.fetchDownloadContent({ book_id: 'nghich-thien-ngu-thu-su' }, { delayMs: 0 })
  assert.equal(dlAll.book_id, 'nghich-thien-ngu-thu-su')
  assert.equal(dlAll.volumes.length, 2)
  assert.equal(dlAll.volumes[0].chapters[0].content[0], 'Nội dung chương 1.')
  assert.equal(dlAll.volumes[1].chapters[0].content[0], 'Nội dung chương 2 sau khi retry.')
  assert.equal(chap2Attempts, 2, 'Should retry transient failure once')
  assert.ok(progressEvents.some(e => e.percentage === 100))

  // Download single volume by volume_id
  const dlVol2 = await ext.fetchDownloadContent(
    { book_id: 'nghich-thien-ngu-thu-su', volume_id: 'nghich-thien-ngu-thu-su/2' },
    { delayMs: 0 }
  )
  assert.equal(dlVol2.volumes.length, 1)
  assert.equal(dlVol2.volumes[0].volume_name, 'Quyển 2')

  // Reject invalid volume_id
  await assert.rejects(
    () => ext.fetchDownloadContent({ book_id: 'nghich-thien-ngu-thu-su', volume_id: '999' }, { delayMs: 0 }),
    /Không tìm thấy tập/
  )

  console.log('  [PASS] All Tam Hoan Comment & Download Unit Tests passed.')
}
