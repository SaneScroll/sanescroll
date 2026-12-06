/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped
 *  samples   hand-written posts, and what extract() must read from each
 *  routes    extra URLs that must route here, beyond each host pattern
 *  captured  where test/capture.mjs saves real markup from, and the floor
 *            test/unit holds captured.html to
 *  replica   viewport and alternate theme for test/visual/shoot.mjs: alt is
 *            CSS, altBody a body style, altClass the class on <html> */
export const feeds = [{
  url: 'https://www.reddit.com/',
  posts: 'shreddit-post',
  html: (posts) => `<!doctype html><html><head><title>Reddit</title></head><body><main>${posts.map((p) =>
    `<shreddit-post id="t3_${p.id}" post-title="${p.text}">
      <div slot="text-body"><p>${p.text}</p></div>
    </shreddit-post>`).join('\n')}</main></body></html>`
}, {
  // old.reddit.com: a table of .thing rows, and the only layout where the
  // post body lives outside the element the feed measures.
  url: 'https://old.reddit.com/',
  posts: '.thing[data-fullname]',
  html: (posts) => `<!doctype html><html><head><title>reddit</title></head><body><div id="siteTable">${posts.map((p) =>
    `<div class="thing link" data-fullname="t3_${p.id}">
      <p class="title"><a class="title" href="/r/all/comments/${p.id}/">${p.text}</a></p>
      <div class="expando"><div class="usertext-body"><div class="md"><p>${p.text}</p></div></div></div>
    </div>`).join('\n')}</div></body></html>`
}]

/** shreddit's light DOM, trimmed to structure from a subreddit feed: every
 *  name, title and domain here is made up. */
const shreddit = ({ id, sub = 'example', author = 'someone', title, domain, type = 'link', flair = '', body = '', ad = false }) => {
  const tag = ad ? 'shreddit-ad-post' : 'shreddit-post'
  const where = ad ? `subreddit-name="u_${author}" permalink="/user/${author}/comments/${id}/"` :
    `subreddit-prefixed-name="r/${sub}" subreddit-name="${sub}" permalink="/r/${sub}/comments/${id}/"`
  const post = `<${tag} id="t3_${id}" post-title="${title}" ${where} author="${author}" domain="${domain}" post-type="${type}"${ad ? ' promoted="" call-to-action="Learn More" placement="feed"' : ''}>
    <a slot="full-post-link" href="/r/${sub}/comments/${id}/"></a>
    <span slot="credit-bar"><a href="/r/${sub}/">r/${sub}</a> · 3 hr. ago</span>
    <a slot="title" href="/r/${sub}/comments/${id}/">${title}</a>
    ${flair ? `<shreddit-post-flair slot="post-flair" post-id="t3_${id}"><a href="/r/${sub}/?f=flair_name%3A%22${flair}%22"><span><div aria-label="Flair: ${flair}" dir="auto">${flair}</div></span></a></shreddit-post-flair>` : ''}
    ${body ? `<div slot="text-body"><div><p>${body}</p></div></div>` : ''}
  </${tag}>`
  return ad ? post : `<article>${post}</article>`
}

/** old.reddit.com's rows: the post's facts are data attributes. */
const thing = ({ id, sub = 'example', author = 'someone', title = '', domain = `self.${sub}`, flair = '', body = '', cls = 'link', extra = '', child = '' }) => `
<div class="thing ${cls}" data-fullname="${id}" data-subreddit="${sub}" data-author="${author}" data-domain="${domain}" data-type="${cls.includes('comment') ? 'comment' : 'link'}" ${extra}>
  <div class="entry">
    ${title ? `<div class="top-matter"><p class="title"><a class="title" href="/r/${sub}/comments/${id}/">${title}</a>${flair ? ` <span class="linkflairlabel" title="${flair}">${flair}</span>` : ''}</p></div>` : ''}
    ${body ? `<div class="usertext-body"><div class="md"><p>${body}</p></div></div>` : ''}
  </div>
  ${child ? `<div class="child"><div class="sitetable">${child}</div></div>` : ''}
</div>`

const page = (body) => `<!doctype html><html><head><title>Reddit</title></head><body><main>${body}</main></body></html>`

export const samples = [{
  name: 'shreddit: a link post with flair, a self post, an image post and an ad',
  html: page([
    shreddit({ id: 'aa01', sub: 'energy', author: 'sunnyside_ops', title: 'Solar farm on an old landfill starts feeding the grid', domain: 'news.example.com', flair: 'Solar' }),
    shreddit({ id: 'aa02', sub: 'AskBaking', author: 'quiet_baker', title: 'Why did my loaf collapse?', domain: 'self.AskBaking', type: 'text', body: 'It rose well, then sank in the oven.' }),
    shreddit({ id: 'aa03', sub: 'birding', author: 'heron_watch', title: 'Heron at dawn', domain: 'i.redd.it', type: 'image' }),
    shreddit({ id: 'aa04', author: 'ShinyShoesCo', title: 'New season, new soles.', domain: 'shoes.example.com', type: 'image', ad: true })
  ].join('\n')),
  want: [
    { key: 't3_aa01', text: '', kind: 'post', title: 'Solar farm on an old landfill starts feeding the grid', community: 'energy', flair: 'Solar', handle: 'sunnyside_ops', linkDomain: 'news.example.com', isPromoted: undefined },
    { key: 't3_aa02', text: 'It rose well, then sank in the oven.', title: 'Why did my loaf collapse?', community: 'AskBaking', flair: undefined, linkDomain: undefined },
    { key: 't3_aa03', text: '', title: 'Heron at dawn', community: 'birding', linkDomain: undefined },
    { key: 't3_aa04', title: 'New season, new soles.', community: undefined, handle: 'ShinyShoesCo', linkDomain: 'shoes.example.com', isPromoted: true }
  ]
}, {
  name: 'old reddit: a link with flair, a self post and a promoted link',
  html: page(`<div id="siteTable">${[
    thing({ id: 't3_bb01', sub: 'CityCycling', author: 'pedal_pusher', title: 'New protected lanes on Elm Street', domain: 'bikes.example.org', flair: 'Infrastructure' }),
    thing({ id: 't3_bb02', sub: 'CityCycling', author: 'gear_head', title: 'Best lock for a cargo bike?', body: 'Mine is too heavy to carry.' }),
    thing({ id: 't3_bb03', sub: 'u_BrightBank', author: 'BrightBank', title: 'Open an account in minutes.', domain: 'bank.example.com', cls: 'link promoted', extra: 'data-promoted="true"' })
  ].join('')}</div>`),
  want: [
    { key: 't3_bb01', text: '', kind: 'post', title: 'New protected lanes on Elm Street', community: 'CityCycling', flair: 'Infrastructure', handle: 'pedal_pusher', linkDomain: 'bikes.example.org', isPromoted: undefined },
    { key: 't3_bb02', text: 'Mine is too heavy to carry.', title: 'Best lock for a cargo bike?', linkDomain: undefined, flair: undefined },
    { key: 't3_bb03', community: undefined, handle: 'BrightBank', linkDomain: 'bank.example.com', isPromoted: true }
  ]
}, {
  name: 'old reddit: a comment, read apart from its reply',
  html: page(`<div class="commentarea"><div class="sitetable nestedlisting">${thing({
    id: 't1_cc01', sub: 'CityCycling', author: 'pedal_pusher', cls: 'comment', body: 'The lanes are great until the bridge.',
    child: thing({ id: 't1_cc02', sub: 'CityCycling', author: '[deleted]', cls: 'comment', body: 'The bridge is next year.' })
  })}</div></div>`),
  want: [
    { key: 't1_cc01', text: 'The lanes are great until the bridge.', kind: 'comment', title: undefined, handle: 'pedal_pusher', community: 'CityCycling', linkDomain: undefined },
    { key: 't1_cc02', text: 'The bridge is next year.', kind: 'comment', handle: undefined }
  ]
}]

export const replica = {
  w: 860, h: 1050,
  alt: `body{background:#0e1113!important;color:#f2f4f5!important}
        article+article{border-color:#1f2c33!important}.sub{background:#1f2c33!important}
        .subname{color:#f2f4f5!important}.meta{color:#8ba2ad!important}
        .txt{color:#c8d1d6!important}.thumb{background:#16202a!important;border-color:#1f2c33!important}
        .pill{background:#1a282d!important;color:#f2f4f5!important}`
}
