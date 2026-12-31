# Scraper Fixtures (Tầm Hoan)

Scrubbed HTML and JSON payloads modeled after `https://truyen.tamhoan.com` responses for local mocked bridge tests:

- `search.html`: Filter/search page with category pills, story cards (`.card.card-img-scale`), and pagination.
- `book-detail.html`: Story detail page with JSON-LD metadata, `.stories-infomation`, stats, and `.dschuong` chapter list.
- `chapters-mobile.json`: Full chapter outline JSON from `/chap/load/mobile/{storyId}/{chapterId}`.
- `chapter.html`: Chapter reading page with breadcrumb, JSON-LD timestamps, and `.chapContent .content`.
- `comments.json`: First comment page from `/comments/story/load-comment`.
- `comments-more.json`: Paginated comment fragment from `/comments/story/load-more-comment`.
- `replies.json`: Reply thread fragment from `/comments/story/reply/load-more`.
