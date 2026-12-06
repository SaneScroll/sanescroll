/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped
 *  routes    extra URLs that must route here, beyond each host pattern
 *  captured  where test/capture.mjs saves real markup from, and the floor
 *            test/unit holds captured.html to
 *  replica   viewport and alternate theme for test/visual/shoot.mjs: alt is
 *            CSS, altBody a body style, altClass the class on <html> */
export const feeds = [{
  url: 'https://news.ycombinator.com/',
  posts: 'tr.athing',
  html: (posts) => `<!doctype html><html><head><title>Hacker News</title></head><body><table>${posts.map((p) =>
    `<tr class="athing" id="${p.id}"><td class="title"><span class="titleline"><a href="https://e.com">${p.text}</a></span></td></tr>
     <tr><td class="subtext">12 points</td></tr>`).join('\n')}</table></body></html>`
}]

export const captured = { url: 'https://news.ycombinator.com/', minPosts: 25 }

// Hacker News ships no dark theme, so there is no alternate to test.
export const replica = { w: 940, h: 300 }
