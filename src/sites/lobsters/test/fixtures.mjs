/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped
 *  routes    extra URLs that must route here, beyond each host pattern
 *  captured  where test/capture.mjs saves real markup from, and the floor
 *            test/unit holds captured.html to
 *  replica   viewport and alternate theme for test/visual/shoot.mjs: alt is
 *            CSS, altBody a body style, altClass the class on <html> */
export const feeds = [{
  url: 'https://lobste.rs/',
  posts: 'li.story[data-shortid]',
  html: (posts) => `<!doctype html><html><head><title>Lobsters</title></head><body><ol class="stories list">${posts.map((p) =>
    `<li id="story_${p.id}" data-shortid="${p.id}" class="story"><div class="story_liner h-entry">
      <div class="voters"><a class="upvoter" href="/login">12</a></div>
      <div class="details">
        <h2 class="link h-cite u-repost-of"><a class="u-url" href="https://e.com/${p.id}">${p.text}</a></h2>
        <ul class="tags"><li><a class="tag tag_programming" href="/t/programming">programming</a></li></ul>
        <a class="domain" href="/domains/e.com">e.com</a>
      </div>
    </div></li>`).join('\n')}</ol></body></html>`
}]

export const captured = { url: 'https://lobste.rs/', minPosts: 20 }
