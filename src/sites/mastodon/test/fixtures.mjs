/** Test data for this site; never shipped. See src/sites/README.md.
 *  feeds     synthetic pages, served at the real origin by the end-to-end
 *            suite; html(posts) gets { id, n, text }, text already escaped.
 *            `granted` serves one on a host the reader turned CleanScroll on for
 *  samples   hand-written posts, and what extract() must read from each
 *  routes    extra URLs that must route here, beyond each host pattern
 *  captured  where test/capture.mjs saves real markup from, and the floor
 *            test/unit holds captured.html to
 *  replica   viewport and alternate theme for test/visual/shoot.mjs: alt is
 *            CSS, altBody a body style, altClass the class on <html>
 *
 * The markup follows mastodon.social (5.0) and hachyderm.io (4.x) as read in
 * December 2026, trimmed to structure: every name, handle and word in it is
 * made up. */

/** What every instance serves around the client, and what `detect` keys on. */
const page = (feed) => `<!doctype html><html><head><title>Mastodon</title>
<script id="initial-state" type="application/json">{"meta":{"version":"x"}}</script></head>
<body><div class="notranslate app-holder" id="mastodon" data-props="{&quot;locale&quot;:&quot;en&quot;}">
<div class="item-list" role="feed">${feed}</div></div></body></html>`

const header = (handle, name) => `
<header class="_comp_status_header__root">
  <a title="@${handle}" role="presentation" tabindex="-1" class="_comp_status_header__avatar" href="/@${handle}"><span class="account__avatar"><img alt=""></span></a>
  <div class="_comp_status_header__accountWrapper">
    <p class="_comp_status_header__name"><a title="@${handle}" class="_comp_status_header__nameLink" data-main-account-link="true" href="/@${handle}"><span class="display-name"><bdi><strong class="display-name__html">${name}</strong></bdi></span></a>
      <span aria-hidden="true">•</span><a class="_comp_status_header__date" href="/@${handle}/1"><time datetime="2026-12-06T12:00:00.000Z">1m</time></a></p>
    <p class="_comp_status_header__handle"><a title="@${handle}" role="presentation" tabindex="-1" href="/@${handle}">@${handle}</a></p>
  </div>
</header>`

const footer = `<footer><div class="_comp_status__actions">
  <button type="button" class="_comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost"><span class="_comp_button__label">0</span></button><span hidden>Reply</span>
  <button type="button" class="_comp_button__base _comp_button__sm _comp_button__neutral _comp_button__ghost"><span class="_comp_button__label">0</span></button><span hidden>Boost or quote</span>
</div></footer>`

/** 5.0: the feed's article, the client's article inside it, and a body. */
const post5 = ({ id, handle = 'someone', name = 'Some One', body = '', prepend = '', cw = '', inner = '', pinned = false }) => `
<article data-id="${pinned ? 'f-' : ''}${id}">
<article data-id="${id}" data-variant="feed" class="_comp_status__root _comp_status__variantFeed focusable" tabindex="-1">
  ${prepend}${header(handle, name)}
  <div class="_comp_status__mainWrapper">
    ${cw ? `<div data-interactive-post-content="true" class="_comp_status__spoiler _comp_callout_redesign__rootLarge"><div class="_comp_callout_redesign__content"><div class="_comp_callout_redesign__textWrapper"><div>${cw}</div></div></div>
      <div class="_comp_callout_redesign__actions"><button type="button" class="_comp_button__base _comp_button__sm _comp_button__neutral _comp_button__tonal"><span class="_comp_button__label">Show post</span></button></div></div>` : ''}
    <div class="_comp_status__contentWrapper _comp_status__contentWarningBlur${cw ? ' _comp_status__contentWarningBlurActive' : ''}">
      <div class="_comp_status_content__root">${body ? `<div lang="en" class="_comp_status_content__text"><p>${body}</p></div>` : ''}${inner}</div>
    </div>
    ${footer}
  </div>
</article></article>`

const boosted5 = (handle, name) => `<div class="_comp_status_prepend__root"><svg class="icon _comp_status_prepend__reblogIcon" aria-hidden="true"></svg>
  <span class="_comp_status_prepend__contents"><a title="@${handle}" class="_comp_status_prepend__account" href="/@${handle}"><bdi><span>${name}</span></bdi></a> boosted</span></div>`

const card5 = (href, host, title) => `<div class="_comp_status_attachments__cardMedia"><a href="${href}" class="status-card expanded" target="_blank" rel="noopener">
  <div class="status-card__image"><img alt="" class="status-card__image-image"></div>
  <div class="status-card__content" dir="auto"><span class="status-card__host"><span lang="en">${host}</span></span><strong class="status-card__title" title="${title}" lang="en">${title}</strong></div></a></div>`

const quote5 = (handle, name, body) => `<div class="_comp_card__root">
  <div class="_comp_status_quote__title _comp_card__title"><span><a class="_comp_status_quote__accountLink _comp_status_quote__accountName" title="@${handle}" href="/@${handle}"><span class="display-name"><bdi><strong class="display-name__html">${name}</strong></bdi></span></a></span></div>
  <div class="_comp_status_quote__body _comp_card__body"><p class="_comp_status_quote__reply">Continued thread</p><div lang="en"><p>${body}</p></div></div>
  <a class="_comp_card__primaryCardLink" href="/@${handle}/2"></a></div>`

const photo5 = (alt) => `<div><div class="_comp_status_attachments__galleryWrapper"><div class="_comp_status__contentWarningBlur"><div class="media-gallery media-gallery--layout-1">
  <div class="media-gallery__item standalone"><a class="media-gallery__item-thumbnail" href="https://files.example/1.png"><img alt="${alt}" lang="en"></a><span>Image description</span></div></div></div></div></div>`

/** 4.x: the feed's article around `.status__wrapper` and `.status`. */
const post4 = ({ id, handle = 'someone', name = 'Some One', body = '', prepend = '', cw = '', inner = '' }) => `
<article data-id="${id}" tabindex="-1"><div tabindex="-1"><div class="status__wrapper status__wrapper-public focusable" tabindex="0">
  ${prepend}
  <div class="status status-public" data-id="${id}">
    <div class="status__info"><a title="@${handle}" class="status__display-name" href="/@${handle}"><div class="status__avatar"><div class="account__avatar"><img alt=""></div></div>
      <span class="display-name"><bdi><strong class="display-name__html">${name}</strong></bdi> <span class="display-name__account">@${handle}</span></span></a>
      <a class="status__relative-time" href="/@${handle}/${id}"><time datetime="2026-12-06T12:00:00.000Z">Dec 6</time></a></div>
    ${cw ? `<div class="content-warning" role="presentation"><p><span>${cw}</span></p><button class="link-button">Show anyway</button></div>` : ''}
    ${body ? `<div class="status__content status__content--with-action"><div lang="en" class="status__content__text status__content__text--visible translate"><p>${body}</p></div></div>` : ''}
    ${inner}
    <div class="status__action-bar"><button type="button" aria-label="Reply" class="status__action-bar__button icon-button"></button></div>
  </div>
</div></div></article>`

const boosted4 = (handle, name) => `<div class="status__prepend"><div class="status__prepend__icon"><svg class="icon icon-retweet" aria-hidden="true"></svg></div>
  <span><a title="@${handle}" class="status__display-name muted" href="/@${handle}"><bdi><span>${name}</span></bdi></a> boosted</span></div>`

export const feeds = [{
  name: '5.0',
  url: 'https://mastodon.social/',
  posts: 'article[data-id]:not(article article)',
  html: (posts) => page(posts.map((p) => post5({ id: 117700000000000000n + BigInt(p.n), body: p.text })).join('\n'))
}, {
  // An instance outside `hosts`, found by `detect` once the reader turns it on.
  name: '4.x, another instance',
  url: 'https://fedi.example.org/',
  granted: true,
  posts: 'article[data-id]',
  html: (posts) => page(posts.map((p) => post4({ id: 113300000000000000n + BigInt(p.n), body: p.text })).join('\n'))
}]

export const samples = [{
  name: '5.0: a boost of a post from another instance, with a link card',
  html: page(post5({
    id: '117700000000000101', handle: 'tidewatch@harbour.example', name: 'Tide Watch', body: 'The east pier is open again.',
    prepend: boosted5('harbourlog', 'Harbour Log'),
    inner: card5('https://news.example.com/pier', 'Harbour News', 'Harbour reopens after storm repairs')
  })),
  want: [{
    key: '117700000000000101', text: 'The east pier is open again.', handle: 'tidewatch@harbour.example', author: 'Tide Watch',
    isRepost: true, linkTitle: 'Harbour reopens after storm repairs', linkDomain: 'news.example.com', kind: 'post',
    title: undefined, quotedText: undefined, mediaAlt: undefined
  }]
}, {
  name: '5.0: a quote, read apart from the post quoting it',
  html: page(post5({
    id: '117700000000000102', handle: 'quietbaker', name: 'Quiet Baker', body: 'This is exactly why I proof overnight.',
    inner: quote5('crumbclub@bread.example', 'Crumb Club', 'Cold fermentation makes a more open crumb.')
  })),
  want: [{
    key: '117700000000000102', text: 'This is exactly why I proof overnight.', handle: 'quietbaker', author: 'Quiet Baker',
    quotedText: 'Cold fermentation makes a more open crumb.', isRepost: undefined
  }]
}, {
  name: '5.0: a content warning, and a pinned post with a photo',
  html: page([
    post5({ id: '117700000000000103', handle: 'filmnotes@reel.example', name: 'Film Notes', cw: 'The Long Field: ending spoilers', body: 'The last shot turns the whole story around.' }),
    post5({ id: '117700000000000104', handle: 'birdcount', name: 'Bird Count', pinned: true, body: 'Our winter count starts Saturday.', inner: photo5('A heron standing in shallow water at dawn') })
  ].join('\n')),
  want: [
    { key: '117700000000000103', title: 'The Long Field: ending spoilers', text: 'The last shot turns the whole story around.', handle: 'filmnotes@reel.example' },
    { key: '117700000000000104', text: 'Our winter count starts Saturday.', mediaAlt: ['A heron standing in shallow water at dawn'], title: undefined }
  ]
}, {
  name: '5.0: a post scrolled out of view is a placeholder, read as nothing',
  html: page(`<article data-id="117700000000000105"><article class="focusable" data-id="117700000000000105" tabindex="-1">
    <span>Some One</span><span>&lt;p&gt;Raw markup the client keeps for later&lt;/p&gt;</span></article></article>`),
  want: [{ key: '117700000000000105', text: '', handle: undefined, author: undefined, title: undefined }]
}, {
  name: '4.x: a boost of a remote post, with a link card',
  html: page(post4({
    id: '113300000000000201', handle: 'tramfan@rail.example', name: 'Tram Fan', body: 'The new line opens on Monday.',
    prepend: boosted4('railnews', 'Rail News'),
    inner: `<a href="https://transit.example.net/line7" class="status-card expanded" target="_blank" rel="noopener"><div class="status-card__content" dir="auto">
      <span class="status-card__host"><span lang="en">Transit</span></span><strong class="status-card__title" title="Line 7 timetable" lang="en">Line 7 timetable</strong></div></a>`
  })),
  want: [{
    key: '113300000000000201', text: 'The new line opens on Monday.', handle: 'tramfan@rail.example', author: 'Tram Fan',
    isRepost: true, linkTitle: 'Line 7 timetable', linkDomain: 'transit.example.net', title: undefined
  }]
}, {
  name: '4.x: a content warning hides the body, and is read as the title',
  html: page(post4({ id: '113300000000000202', handle: 'quiznight', name: 'Quiz Night', cw: 'Answers to last week’s quiz' })),
  want: [{ key: '113300000000000202', title: 'Answers to last week’s quiz', text: '', handle: 'quiznight', isRepost: undefined }]
}]

// Mastodon virtualises: off-screen articles legitimately carry no text.
export const captured = { url: 'https://mastodon.social/@Mastodon', minPosts: 15, minWithText: 1 }

export const replica = {
  w: 700, h: 950,
  alt: `body{background:#f2f5f7!important;color:#17063b!important}
        #feed{background:#fff!important}article[data-id]{border-color:#c0cdd9!important}
        .av{background:#d9e1e8!important}.handle{color:#606984!important}
        .time,.acts{color:#8c8dab!important}.media{background:#e6ebf0!important}`
}
