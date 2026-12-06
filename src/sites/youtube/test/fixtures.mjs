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
 * The cards below follow markup read from logged-out search, a channel's
 * videos tab and a watch page (December 2026), trimmed to structure: every
 * title, channel and handle in them is made up. */

/** An eleven-character id, as YouTube's are. */
const vid = (s) => String(s).padEnd(11, 'x').slice(0, 11)

/** The lockup: a grid item's inside (upright) and a sidebar row (flat). */
const lockup = ({ id, title, channel = '', handle = '', flat = false }) => `
<yt-lockup-view-model class="ytLockupViewModelWrapper"><div class="ytLockupViewModelHost ${flat ? 'ytLockupViewModelHorizontal' : 'ytLockupViewModelVertical'} content-id-${id}">
  <a href="/watch?v=${id}&amp;pp=0gcJCagIAYcq" class="ytLockupViewModelContentImage" tabindex="-1" aria-hidden="true"><yt-thumbnail-view-model class="ytThumbnailViewModelHost ytThumbnailViewModelAspectRatio16By9"><div class="ytThumbnailViewModelImage"><img class="ytCoreImageHost" alt=""></div>
    <yt-thumbnail-bottom-overlay-view-model><yt-thumbnail-badge-view-model><badge-shape role="img" aria-label="11 minutes, 30 seconds"><div aria-hidden="true">11:30</div></badge-shape></yt-thumbnail-badge-view-model></yt-thumbnail-bottom-overlay-view-model></yt-thumbnail-view-model></a>
  <div class="ytLockupViewModelMetadata"><yt-lockup-metadata-view-model class="ytLockupMetadataViewModelHost">
    ${channel ? `<div class="ytLockupMetadataViewModelAvatar"><yt-decorated-avatar-view-model><yt-avatar-shape><div aria-label="Go to channel ${channel}" role="button" tabindex="0"><img alt=""></div></yt-avatar-shape></yt-decorated-avatar-view-model></div>` : ''}
    <div class="ytLockupMetadataViewModelTextContainer"><h3 class="ytLockupMetadataViewModelHeadingReset" title="${title}"><a href="/watch?v=${id}&amp;pp=0gcJCagIAYcq" class="ytLockupMetadataViewModelTitle" aria-label="${title} 11 minutes, 30 seconds"><span class="ytAttributedStringHost" dir="auto" role="text">${title}</span></a></h3>
      <div class="ytLockupMetadataViewModelMetadata"><yt-content-metadata-view-model>
        ${channel ? `<div class="ytContentMetadataViewModelMetadataRow" role="group">${handle ? `<a href="/@${handle}">${channel}</a>` : `<span role="text">${channel}</span>`}</div>` : ''}
        <div class="ytContentMetadataViewModelMetadataRow" role="group"><span aria-label="27 thousand views" role="text">27k</span><span aria-hidden="true"> • </span><span aria-label="1 day ago" role="text">1 day ago</span></div>
      </yt-content-metadata-view-model></div></div>
    <div class="ytLockupMetadataViewModelMenuButton"><button-view-model><button aria-label="More actions"></button></button-view-model></div>
  </yt-lockup-metadata-view-model></div>
</div></yt-lockup-view-model>`

const richItem = (inner) => `<ytd-rich-item-renderer class="ytdRichItemRendererHost">${inner}</ytd-rich-item-renderer>`

/** A Shorts card, as a shelf in search shows it and a grid item wraps it. */
const short = ({ id, title }) => `
<ytm-shorts-lockup-view-model-v2 class="shortsLockupViewModelHost"><ytm-shorts-lockup-view-model class="shortsLockupViewModelHost">
  <a href="/shorts/${id}" class="shortsLockupViewModelHostEndpoint reel-item-endpoint" tabindex="-1" aria-hidden="true"><div><yt-thumbnail-view-model class="ytThumbnailViewModelAspectRatio2By3"><div><img alt=""></div></yt-thumbnail-view-model></div></a>
  <div class="shortsLockupViewModelHostOutsideMetadata"><div><h3 class="shortsLockupViewModelHostMetadataTitle"><a href="/shorts/${id}" class="shortsLockupViewModelHostEndpoint" title="${title}"><span role="text">${title}</span></a></h3>
    <div class="shortsLockupViewModelHostOutsideMetadataSubhead" aria-hidden="true"><span role="text">9k views</span></div></div>
    <div><button aria-label="More actions"></button></div></div>
</ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2>`

/** An ad: a headline and a description linking to the ad server, a
 *  "Sponsored" badge and the advertiser's name. No video id anywhere. */
const ad = ({ head, body, advertiser }) => `
<ytd-ad-slot-renderer layout=""><div id="fulfilled-layout"><ytd-in-feed-ad-layout-renderer><div id="rendering-content"><square-image-layout-view-model class="ytwSquareImageLayoutViewModelHost">
  <div class="ytwSquareImageLayoutViewModelHostImage"><ad-image-view-model><div><img alt=""></div></ad-image-view-model></div>
  <div class="ytwSquareImageLayoutViewModelHostMetadataButtonContainer"><feed-ad-metadata-view-model class="ytwFeedAdMetadataViewModelHostIsClickableAdComponent"><div class="ytwFeedAdMetadataViewModelHostMetadata">
    <span class="ytAttributedStringHost ytwFeedAdMetadataViewModelHostTextsStyleCompactHeadline"><a class="ytAttributedStringLink"><a class="ytAttributedStringLink" href="https://www.googleadservices.com/pagead/aclk?sa=L&amp;ai=Cabc" rel="nofollow" target="_blank">${head}</a></a></span>
    <span class="ytAttributedStringHost ytwFeedAdMetadataViewModelHostTextsStyleCompactDescription"><a class="ytAttributedStringLink"><a class="ytAttributedStringLink" href="https://www.googleadservices.com/pagead/aclk?sa=L&amp;ai=Cabc" rel="nofollow" target="_blank">${body}</a></a></span>
    <div class="ytwFeedAdMetadataViewModelHostMetadataAdBadgeDetailsLineContainer"><ad-badge-view-model><badge-shape class="ytBadgeShapeHost ytBadgeShapeAd"><div class="ytBadgeShapeText">Sponsored</div></badge-shape></ad-badge-view-model>
      <ad-details-line-view-model><span class="ytAttributedStringHost" role="text">${advertiser}</span></ad-details-line-view-model></div></div>
    <div class="ytwFeedAdMetadataViewModelHostMenuButton"><button-view-model><button aria-label="My Ad Centre"></button></button-view-model></div></feed-ad-metadata-view-model>
  <ad-button-view-model><a href="https://www.googleadservices.com/pagead/aclk?sa=L&amp;ai=Cabc" rel="nofollow" target="_blank" aria-label="Sign up"><span role="text">Sign up</span></a></ad-button-view-model></div>
</square-image-layout-view-model></div></ytd-in-feed-ad-layout-renderer></div></ytd-ad-slot-renderer>`

/** A search result: the old renderer, which search still uses. */
const result = ({ id, title, channel, handle, snippet = '' }) => `
<ytd-video-renderer class="style-scope ytd-item-section-renderer" is-search=""><div id="dismissible">
  <ytd-thumbnail><a id="thumbnail" class="yt-simple-endpoint" aria-hidden="true" tabindex="-1" href="/watch?v=${id}&amp;pp=ygUPc2VhcmNo"><yt-image><img alt=""></yt-image></a></ytd-thumbnail>
  <div class="text-wrapper"><div id="meta"><div id="title-wrapper"><h3 class="title-and-badge">
    <a id="video-title" class="yt-simple-endpoint" title="${title}" aria-label="${title} 12 minutes, 48 seconds" href="/watch?v=${id}&amp;pp=ygUPc2VhcmNo"><yt-formatted-string>${title}</yt-formatted-string></a></h3></div>
    <ytd-video-meta-block><div id="metadata"><div id="byline-container" hidden=""><ytd-channel-name id="channel-name"><yt-formatted-string id="text" title="${channel}"><a class="yt-simple-endpoint" href="/@${handle}">${channel}</a></yt-formatted-string></ytd-channel-name></div>
      <div id="metadata-line"><span class="inline-metadata-item">344k</span><span class="inline-metadata-item">3 mo ago</span></div></div></ytd-video-meta-block></div>
    <div id="channel-info"><a id="channel-thumbnail" href="/@${handle}" aria-label="Go to channel ${channel}"><yt-img-shadow><img alt=""></yt-img-shadow></a>
      <ytd-channel-name id="channel-name"><yt-formatted-string id="text"><a class="yt-simple-endpoint" href="/@${handle}">${channel}</a></yt-formatted-string></ytd-channel-name></div>
    <yt-formatted-string id="description-text" is-empty="" hidden=""></yt-formatted-string>
    ${snippet ? `<div class="metadata-snippet-container-one-line"><a class="yt-simple-endpoint metadata-snippet-timestamp" hidden=""><yt-formatted-string class="metadata-snippet-text-navigation"><span dir="auto">${snippet}</span></yt-formatted-string></a>
      <yt-formatted-string class="metadata-snippet-text"><span dir="auto">${snippet}</span></yt-formatted-string></div>` : ''}
  </div></div>
  <div id="dismissed"></div>
</ytd-video-renderer>`

/** A comment thread: the comment, then its replies. */
const thread = ({ id, handle, text, replies = [] }) => `
<ytd-comment-thread-renderer class="style-scope ytd-item-section-renderer">
  ${comment({ id, handle, text })}
  ${replies.length ? `<div id="replies"><ytd-comment-replies-renderer><div id="expander"><div id="contents">${replies.map(comment).join('')}</div></div></ytd-comment-replies-renderer></div>` : ''}
</ytd-comment-thread-renderer>`

const comment = ({ id, handle, text }) => `
<ytd-comment-view-model id="comment"><div id="body">
  <div id="author-thumbnail"><button id="author-thumbnail-button" aria-label="@${handle}"><yt-img-shadow><img alt=""></yt-img-shadow></button></div>
  <div id="main"><div id="header"><div id="header-author"><h3><a id="author-text" href="/@${handle}"><span> @${handle} </span></a></h3>
    <span dir="auto" id="published-time-text"><a href="/watch?v=${vid('w1')}&amp;lc=${id}">2 days ago</a></span></div></div>
    <div id="comment-content"><ytd-expander><div id="content"><yt-attributed-string slot="content" id="content-text"><span dir="auto" role="text">${text}</span></yt-attributed-string></div></ytd-expander></div>
  </div>
</div></ytd-comment-view-model>`

const page = (body) => `<!doctype html><html><head><title>YouTube</title></head><body><ytd-app>${body}</ytd-app></body></html>`

export const feeds = [{
  name: 'comments',
  url: 'https://www.youtube.com/',
  posts: 'ytd-comment-thread-renderer',
  html: (posts) => `<!doctype html><html><head><title>YouTube</title></head><body><div id="comments">${posts.map((p) =>
    `<ytd-comment-thread-renderer>
      <a class="yt-simple-endpoint" href="/watch?v=abc&amp;lc=${p.id}">time</a>
      <yt-formatted-string id="content-text">${p.text}</yt-formatted-string>
    </ytd-comment-thread-renderer>`).join('\n')}</div></body></html>`
}, {
  name: 'video grid',
  url: 'https://www.youtube.com/feed/subscriptions',
  posts: 'ytd-rich-item-renderer',
  html: (posts) => page(`<ytd-rich-grid-renderer><div id="contents">${posts.map((p) =>
    richItem(lockup({ id: vid(`sift${p.id}`), title: p.text, channel: 'Some Channel', handle: 'somechannel' }))).join('\n')}</div></ytd-rich-grid-renderer>`)
}]

export const samples = [{
  name: 'home grid: a video, a Short and an ad, each read once',
  html: page(`<ytd-rich-grid-renderer><div id="contents">
    ${richItem(lockup({ id: vid('kettle01'), title: 'Restoring a 1950s kettle', channel: 'Tinker Bench', handle: 'tinkerbench' }))}
    <ytd-rich-section-renderer><ytd-rich-shelf-renderer><div id="contents">${richItem(short({ id: vid('heron02'), title: 'Heron catches a fish #birds' }))}</div></ytd-rich-shelf-renderer></ytd-rich-section-renderer>
    ${richItem(ad({ head: 'Shoes that last a decade', body: 'Resoled for free, for life.', advertiser: 'Shiny Shoes Co' }))}
  </div></ytd-rich-grid-renderer>`),
  want: [
    { key: `v:${vid('kettle01')}`, text: '', kind: 'video', title: 'Restoring a 1950s kettle', author: 'Tinker Bench', handle: 'tinkerbench', isPromoted: undefined },
    { key: `v:${vid('heron02')}`, kind: 'short', title: 'Heron catches a fish #birds', author: undefined },
    { key: 'ad:Shoes that last a decade', text: 'Resoled for free, for life.', title: 'Shoes that last a decade', author: 'Shiny Shoes Co', isPromoted: true }
  ]
}, {
  name: 'search: a result with its snippet, and a Shorts shelf',
  html: page(`<ytd-section-list-renderer><ytd-item-section-renderer><div id="contents">
    ${result({ id: vid('loaf03'), title: 'Open crumb in four steps', channel: 'Crumb Club', handle: 'crumbclub', snippet: 'Cold fermentation is the step most people skip.' })}
    <grid-shelf-view-model><div class="ytGridShelfViewModelGridShelfRow">
      <div class="ytGridShelfViewModelGridShelfItem">${short({ id: vid('score04'), title: 'Scoring patterns' })}</div>
    </div></grid-shelf-view-model>
  </div></ytd-item-section-renderer></ytd-section-list-renderer>`),
  want: [
    { key: `v:${vid('loaf03')}`, text: 'Cold fermentation is the step most people skip.', kind: 'video', title: 'Open crumb in four steps', author: 'Crumb Club', handle: 'crumbclub' },
    { key: `v:${vid('score04')}`, text: '', kind: 'short', title: 'Scoring patterns' }
  ]
}, {
  name: 'watch page: a sidebar video named by its avatar, and a comment read apart from its reply',
  html: page(`<div id="secondary"><ytd-watch-next-secondary-results-renderer><div id="items"><ytd-item-section-renderer><div id="contents">
      ${lockup({ id: vid('starter05'), title: 'How to keep a starter alive', channel: 'Crumb Club', flat: true })}
    </div></ytd-item-section-renderer></div></ytd-watch-next-secondary-results-renderer></div>
    <ytd-comments id="comments"><ytd-item-section-renderer><div id="contents">
      ${thread({ id: 'UgzCommentOne', handle: 'quiet_baker', text: 'This fixed my flat loaves.', replies: [{ id: 'UgzCommentOne.reply1', handle: 'crumbclub', text: 'Glad it helped!' }] })}
    </div></ytd-item-section-renderer></ytd-comments>`),
  want: [
    { key: `v:${vid('starter05')}`, kind: 'video', title: 'How to keep a starter alive', author: 'Crumb Club', handle: undefined },
    { key: 'UgzCommentOne', text: 'This fixed my flat loaves.', kind: 'comment', handle: 'quiet_baker', title: undefined }
  ]
}]

export const replica = {
  w: 780, h: 620,
  alt: `body{background:#fff!important;color:#0f0f0f!important}
        .av{background:#e5e5e5!important}.when,.acts{color:#606060!important}
        .reply{color:#0f0f0f!important}`
}
