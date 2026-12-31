'use strict'

const assert = require('node:assert/strict')
const path = require('node:path')

module.exports = async function runCoreModulesTests(root) {
  console.log('  Running Tam Hoan Core Module Tests (client, html, image, auth)...')
  const entryPath = path.join(root, 'dist', 'index.js')
  delete require.cache[require.resolve(entryPath)]
  const ext = require(entryPath)

  // 1. URL & image normalization tests
  assert.equal(ext.buildEndpointUrl('/truyen/tang-phong'), 'https://truyen.tamhoan.com/truyen/tang-phong')
  assert.equal(ext.buildEndpointUrl('https://truyen.tamhoan.com/loc-truyen'), 'https://truyen.tamhoan.com/loc-truyen')

  assert.equal(ext.isValidImageUrl(''), false)
  assert.equal(
    ext.isValidImageUrl('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
    false
  )
  assert.equal(ext.isValidImageUrl('/storage/thumb_200x300/tang-phong.jpg'), true)

  assert.equal(
    ext.normalizeImageUrl('/storage/thumb_200x300/tang-phong.jpg'),
    'https://truyen.tamhoan.com/storage/thumb_200x300/tang-phong.jpg'
  )
  assert.equal(
    ext.normalizeImageUrl('https://tamhoan.com/forum/data/avatars/s/0/1.jpg'),
    'https://truyen.tamhoan.com/forum/data/avatars/s/0/1.jpg'
  )
  assert.equal(
    ext.normalizeImageUrl('//cdn.example.com/pic.png'),
    'https://cdn.example.com/pic.png'
  )
  assert.equal(
    ext.toProxyImageUrl('https://truyen.tamhoan.com/storage/thumb_200x300/tang-phong.jpg'),
    'https://truyen.tamhoan.com/storage/thumb_200x300/tang-phong.jpg'
  )
  assert.match(
    ext.toProxyImageUrl('https://cdn.other.org/a.jpg'),
    /^https:\/\/images\.weserv\.nl\/\?url=/
  )

  // 2. HTML paragraph extraction & inline formatting tests
  const sampleChapterHtml = `
    <div class="chapContent">
      <div class="content my-3">
        <h2 class="fs-4 text-center">Q1 - Chương 01: Ăn mày hỏi mệnh</h2>
        <p style="text-align:center"><strong>Dịch: lamlamyu17</strong></p>
        <p>&nbsp;</p>
        <p>Đoạn <em>nghiêng</em> và <u>gạch chân</u> với <s>gạch ngang</s>.</p>
        <p>Dòng một<br>Dòng hai</p>
        <p><img src="/storage/chap/illustration.jpg" alt="Minh họa"></p>
        <script>console.log('ignored')</script>
      </div>
    </div>
  `
  const paragraphs = ext.extractArticleParagraphs(sampleChapterHtml)
  assert.deepEqual(paragraphs, [
    '**Dịch: lamlamyu17**',
    'Đoạn *nghiêng* và _gạch chân_ với ~~gạch ngang~~.',
    'Dòng một',
    'Dòng hai',
    '@{https://truyen.tamhoan.com/storage/chap/illustration.jpg}'
  ])

  assert.throws(
    () => ext.extractArticleParagraphs('<div>No chapter here</div>', '.chapContent .content'),
    /Could not find chapter content/
  )
  assert.throws(
    () => ext.extractArticleParagraphs('<div class="chapContent"><div class="content"><p>   </p></div></div>'),
    /did not contain readable text/
  )

  // stripHtmlText tests
  assert.equal(ext.stripHtmlText(''), '')
  assert.equal(
    ext.stripHtmlText('<p>Đoạn 1 có <b>đậm</b><br>Dòng 2</p><p>&nbsp;</p><p>Đoạn 2</p><script>bad()</script>'),
    'Đoạn 1 có đậm\nDòng 2\n\nĐoạn 2'
  )

  // 3. Auth helpers (CSRF, connection state, login flow)
  assert.equal(
    ext.extractCsrfToken('<head><meta name="_token" content="abc123token"></head>'),
    'abc123token'
  )
  assert.equal(
    ext.extractCsrfToken('<input type="hidden" name="_token" value="formToken999">'),
    'formToken999'
  )

  assert.deepEqual(
    ext.parseConnectionState('<div><a data-bs-target="#loginModal">Đăng nhập</a></div>'),
    { isLoggedIn: false }
  )
  assert.deepEqual(
    ext.parseConnectionState('<div id="offcanvasAccount"><span class="username">ReaderVN</span><a href="/dang-xuat">Thoát</a></div>'),
    { isLoggedIn: true, username: 'ReaderVN' }
  )

  // Mocked login & session storage test
  const storageMap = new Map()
  let lastCookieSent = ''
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
      fetchText: async (url, opts) => {
        lastCookieSent = opts?.headers?.Cookie || ''
        if (url.endsWith('/dang-xuat')) return 'ok'
        if (lastCookieSent.includes('laravel_session=auth_sess')) {
          return '<div id="offcanvasAccount"><span class="username">MockMember</span></div>'
        }
        return '<meta name="_token" content="tok123"><a data-bs-target="#loginModal">Đăng nhập</a>'
      },
      fetchJson: async () => ({}),
      fetchDataUrl: async () => 'data:image/jpeg;base64,ZmFrZQ==',
      fetchAssetUrl: async () => 'novel-ext://mock/cover.jpg'
    }
  })

  ext.tamHoanClient.resetSessionState()
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, opts = {}) => {
    const urlStr = String(url)
    if (urlStr === 'https://truyen.tamhoan.com/') {
      return {
        ok: true,
        status: 200,
        text: async () => '<meta name="_token" content="tok_csrf_1">',
        headers: {
          getSetCookie: () => ['XSRF-TOKEN=xsrf1; path=/', 'laravel_session=guest1; path=/'],
          get: () => null
        }
      }
    }
    if (urlStr === 'https://truyen.tamhoan.com/dang-nhap') {
      const params = new URLSearchParams(opts.body || '')
      if (params.get('username') === 'validUser' && params.get('password') === 'secretPass') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ isLogged: true, user: { id: 42, username: 'MockMember' } }),
          headers: {
            getSetCookie: () => ['laravel_session=auth_sess; path=/'],
            get: () => null
          }
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ isLogged: false }),
        headers: { getSetCookie: () => [], get: () => null }
      }
    }
    return originalFetch(url, opts)
  }

  try {
    const failLogin = await ext.loginAndCheckConnection({ username: 'bad', password: 'wrong' })
    assert.equal(failLogin.success, false)

    const okLogin = await ext.loginAndCheckConnection({ username: 'validUser', password: 'secretPass' })
    assert.equal(okLogin.success, true)
    assert.match(okLogin.message, /MockMember/)
    assert.ok(ext.tamHoanClient.getStoredCookies().includes('laravel_session=auth_sess'))

    const checkRes = await ext.checkConnectionAction()
    assert.equal(checkRes.success, true)
    assert.match(checkRes.message, /MockMember/)

    // Image asset fetch test
    const proxied = await ext.proxyBookImages([{ book_image: '/storage/thumb_200x300/a.jpg' }])
    assert.equal(proxied[0].book_image, 'novel-ext://mock/cover.jpg')

    const clearRes = await ext.clearSession()
    assert.equal(clearRes.success, true)
    assert.equal(ext.tamHoanClient.getStoredCookies(), '')
  } finally {
    globalThis.fetch = originalFetch
  }

  console.log('  [PASS] All Tam Hoan Core Module Tests passed.')
}
