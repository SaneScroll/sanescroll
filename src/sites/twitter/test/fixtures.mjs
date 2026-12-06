/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped
 *  samples   hand-written posts, and what extract() must read from each
 *  routes    extra URLs that must route here, beyond each host pattern
 *  captured  where test/capture.mjs saves real markup from, and the floor
 *            test/unit holds captured.html to
 *  replica   viewport and alternate theme for test/visual/shoot.mjs: alt is
 *            CSS, altBody a body style, altClass the class on <html>
 *
 * X needs a login for its timeline, so nothing is captured. The new client's
 * markup below follows a logged-out public profile, trimmed to structure:
 * every name, handle and word in it is made up. */

/** The old client: everything carries a data-testid. */
const oldTweet = ({ id, handle = 'someone', name = 'Some One', body = '', context = '', ad = false, inner = '' }) => `
<div data-testid="cellInnerDiv"><div>
<article data-testid="tweet" role="article" tabindex="0">
  ${context ? `<div data-testid="socialContext"><span>${context}</span></div>` : ''}
  <div data-testid="User-Name">
    <a href="/${handle}" role="link"><div><span><span>${name}</span></span></div></a>
    <a href="/${handle}" role="link" tabindex="-1"><div><span>@${handle}</span></div></a>
    <a href="/${handle}/status/${id}" role="link"><time datetime="2026-11-25T10:00:00.000Z">Nov 25</time></a>
    ${ad ? '<div><span>Ad</span></div>' : ''}
  </div>
  ${body ? `<div data-testid="tweetText" lang="en" dir="auto"><span>${body}</span></div>` : ''}
  ${inner}
  <div role="group" aria-label="2 replies"><button data-testid="reply" aria-label="2 Replies. Reply"></button></div>
</article></div></div>`

/** The new client: Tailwind and Base UI, no test ids. */
const newPost = ({ id, handle = 'someone', name = 'Some One', body = '', context = '', ad = false, inner = '' }) => `
<li><div role="link" data-href="/${handle}/status/${id}" tabindex="0" data-navigation-stop="">
<a aria-hidden="true" href="/${handle}/status/${id}" tabindex="-1"></a>
<article>
  ${context ? `<div><span aria-hidden="false"><svg data-icon="icon-repost" viewBox="0 0 24 24"></svg></span><span>${context}</span></div>` : ''}
  <div>
    <div><div data-post-avatar="true"><div></div></div></div>
    <div>
      <div><div><div>
        <div><a href="/${handle}"><div><img alt="@${handle}" draggable="false"></div></a></div>
        <div>
          <span><a href="/${handle}"><div dir="auto"><span>${name}</span></div></a>
            <div><a aria-label="X" href="/X"><img alt="X"></a></div></span>
          <span><a href="/${handle}"><span dir="ltr">@${handle}</span></a></span>
        </div>
      </div>
      <span><a href="/${handle}/status/${id}">Nov 25</a></span>${ad ? '<span><span>Ad</span></span>' : ''}</div>
      <div><button data-slot="xds-menu-trigger" aria-label="More" type="button"></button></div></div>
      ${body ? `<div dir="auto" lang="en"><span>${body}</span></div>` : ''}
    </div>
  </div>
  ${inner}
  <div><div aria-label="2 replies, 1 repost, 9 likes" role="group">
    <div data-engagement-action="reply"><button aria-label="2 Replies. Reply" type="button"></button></div>
    <div data-engagement-action="retweet"><button aria-label="1 repost. Repost" type="button"></button></div>
    <div data-engagement-action="like"><button aria-label="9 Likes. Like" type="button"></button></div>
  </div></div>
</article></div></li>`

const quoteFrame = ({ id, handle, name, body }) => `
<div><div role="link" data-href="/${handle}/status/${id}" data-slot="embedded-tweet-frame" tabindex="0">
  <a aria-hidden="true" href="/${handle}/status/${id}" tabindex="-1"></a>
  <article><div><div><div>
    <a href="/${handle}"><div><img alt="@${handle}"></div></a>
    <span><a href="/${handle}"><div dir="auto"><span>${name}</span></div></a></span>
    <span><a href="/${handle}"><span dir="ltr">@${handle}</span></a></span>
    <span><a href="/${handle}/status/${id}">Nov 24</a></span>
  </div></div><div dir="auto" lang="en"><span>${body}</span></div></div></article>
</div></div>`

const page = (cells) => `<!doctype html><html><head><title>X</title></head><body><main><ul>${cells.join('\n')}</ul></main></body></html>`

export const feeds = [{
  name: 'testid client',
  url: 'https://x.com/',
  posts: 'article[data-testid="tweet"]',
  html: (posts) => page(posts.map((p) => oldTweet({ id: 100000 + p.n, body: p.text })))
}, {
  name: 'new client',
  url: 'https://x.com/home',
  posts: '[role="link"]:not([data-slot]) > article',
  html: (posts) => page(posts.map((p) => newPost({ id: 200000 + p.n, body: p.text })))
}]

export const samples = [{
  name: 'new client: a link card with its title over the image',
  html: page([newPost({
    id: 301, handle: 'fieldnotes', name: 'Field Notes', body: 'Our spring planting guide is out.',
    inner: `<div><div><a href="https://t.co/AbCdEf123" rel="noopener noreferrer" target="_blank">
      <div><img alt="Card image" height="630" width="1200"></div><div><div><div dir="auto">Spring planting guide</div></div></div></a>
      <a href="https://t.co/AbCdEf123" rel="noopener noreferrer" target="_blank"><div>From gardens.example.org</div></a></div></div>`
  })]),
  want: [{
    key: '/fieldnotes/status/301', text: 'Our spring planting guide is out.',
    handle: 'fieldnotes', author: 'Field Notes', linkTitle: 'Spring planting guide', linkDomain: 'gardens.example.org',
    kind: 'post', quotedText: undefined, isRepost: undefined, isPromoted: undefined, mediaAlt: undefined
  }]
}, {
  name: 'new client: a quote, read apart from the post quoting it',
  html: page([newPost({
    id: 302, handle: 'quietbaker', name: 'Quiet Baker', body: 'This is exactly why I proof overnight',
    inner: quoteFrame({ id: 290, handle: 'crumbclub', name: 'Crumb Club', body: 'Cold fermentation makes a more open crumb.' })
  })]),
  want: [{
    key: '/quietbaker/status/302', text: 'This is exactly why I proof overnight',
    handle: 'quietbaker', author: 'Quiet Baker', quotedText: 'Cold fermentation makes a more open crumb.', linkDomain: undefined
  }]
}, {
  name: 'new client: a repost of a card with domain, title and description',
  html: page([newPost({
    id: 303, handle: 'tidewatch', name: 'Tide Watch', body: 'Worth a read.', context: 'Harbour Log reposted',
    inner: `<div><a href="https://t.co/ZyXwVu987" rel="noopener noreferrer" target="_blank"><div><div><img alt="Card image"></div></div>
      <div><div>news.example.com</div><div>Harbour reopens after storm repairs</div><div>The east pier is open again after three weeks of work.</div></div></a></div>`
  })]),
  want: [{
    key: '/tidewatch/status/303', handle: 'tidewatch', isRepost: true,
    linkDomain: 'news.example.com', linkTitle: 'Harbour reopens after storm repairs'
  }]
}, {
  name: 'new client: an ad, and a photo with only alt text',
  html: page([
    newPost({ id: 304, handle: 'shinyshoes', name: 'Shiny Shoes', body: 'New season, new soles.', ad: true }),
    newPost({ id: 305, handle: 'birdcount', name: 'Bird Count', inner: '<div><a href="/birdcount/status/305/photo/1"><img alt="A heron standing in shallow water at dawn"></a></div>' })
  ]),
  want: [
    { key: '/shinyshoes/status/304', handle: 'shinyshoes', isPromoted: true },
    { key: '/birdcount/status/305', text: '', handle: 'birdcount', mediaAlt: ['A heron standing in shallow water at dawn'] }
  ]
}, {
  name: 'testid client: a retweet quoting a post, with a small card',
  html: page([oldTweet({
    id: 401, handle: 'tramfan', name: 'Tram Fan', body: 'Finally 🎉', context: 'Rail Diary reposted',
    inner: `<div role="link" tabindex="0"><div data-testid="User-Name"><span>Line Seven</span><span>@linesevenbot</span></div>
      <div data-testid="tweetText" lang="en"><span>The new tram line opens on Monday.</span></div></div>
      <div data-testid="card.wrapper"><a href="https://t.co/Tram123" role="link"><div data-testid="card.layoutSmall.detail">
      <div><span>transit.example.net</span></div><div><span>Line 7 timetable</span></div></div></a></div>`
  })]),
  want: [{
    key: '/tramfan/status/401', text: 'Finally 🎉', handle: 'tramfan', author: 'Tram Fan', isRepost: true,
    quotedText: 'The new tram line opens on Monday.', linkDomain: 'transit.example.net', linkTitle: 'Line 7 timetable'
  }]
}, {
  name: 'testid client: an ad',
  html: page([oldTweet({ id: 402, handle: 'brightbank', name: 'Bright Bank', body: 'Open an account in minutes.', ad: true })]),
  want: [{ key: '/brightbank/status/402', handle: 'brightbank', isPromoted: true, isRepost: undefined }]
}]

// X themes through body's inline style, which the CleanScroll CSS keys on.
export const replica = {
  w: 700, h: 1000,
  altBody: 'background-color: rgb(255, 255, 255);',
  alt: `body{background:#fff!important;color:#0f1419!important}
        [data-testid="cellInnerDiv"]>div{border-color:#eff3f4!important}
        #feed{border-color:#eff3f4!important}.av{background:#cfd9de!important}
        .name{color:#0f1419!important}.handle,.dot,.time,.acts{color:#536471!important}
        .media{background:#f7f9f9!important;border-color:#eff3f4!important}`,
  // Dim, the theme that exists only in body's inline style.
  dim: {
    body: 'background-color: rgb(21, 32, 43);',
    css: `body{background:rgb(21,32,43)!important;color:#f7f9f9!important}
          [data-testid="cellInnerDiv"]>div,#feed{border-color:rgb(56,68,77)!important}
          .av{background:rgb(56,68,77)!important}.name{color:#f7f9f9!important}
          .handle,.dot,.time,.acts{color:rgb(139,152,165)!important}`
  }
}
