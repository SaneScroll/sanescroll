/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped
 *  routes    extra URLs that must route here, beyond each host pattern
 *  captured  where test/capture.mjs saves real markup from, and the floor
 *            test/unit holds captured.html to
 *  replica   viewport and alternate theme for test/visual/shoot.mjs: alt is
 *            CSS, altBody a body style, altClass the class on <html> */
export const feeds = [{
  url: 'https://bsky.app/',
  posts: '[data-testid^="feedItem-"]',
  html: (posts) => page('Bluesky', posts.map((p) => `<div data-testid="feedItem-by-user.bsky.social">
      <a href="/profile/did:plc:abc/post/${p.id}">link</a>
      <div data-testid="postText">${p.text}</div>
    </div>`))
}]

export const captured = { url: 'https://bsky.app/profile/bsky.app', minPosts: 20 }

// Bluesky themes through the class on <html>, which style.css keys on.
export const replica = {
  w: 700, h: 950,
  altClass: 'theme--dark',
  alt: `body{background:#161e27!important;color:#f1f3f5!important}
        #feed,[data-testid^="feedItem-"]{border-color:#2e3f4f!important}
        .av{background:#2e3f4f!important}.handle,.time,.acts{color:#8a9aab!important}
        .card{background:#1e2936!important;border-color:#2e3f4f!important}`
}

const page = (title, items) =>
  `<!doctype html><html><head><title>${title}</title></head><body><main>${items.join('\n')}</main></body></html>`
