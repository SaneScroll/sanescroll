/** Synthetic feeds in each platform's real markup shape. Post text is what
 *  varies; the DOM is what the adapters were verified against. */
const CRYPTO = [
  'Just aped into a new memecoin, this one is going to 100x for sure. NFA but wagmi 🚀',
  'Bitcoin breaking resistance again. Diamond hands only. Have fun staying poor.',
  'My altcoin portfolio is up 400% this month. DeFi yields are insane right now.'
]
const NEUTRAL = [
  'Made sourdough for the first time this weekend and it actually rose properly.',
  'The new season of that documentary series is genuinely excellent, highly recommend.',
  'Spent the morning fixing a leaking tap. Plumbing is harder than it looks.',
  'Our cat has decided the laundry basket is hers now. No negotiation possible.',
  'Rain all week here. The garden is loving it, I am not.'
]

export const POSTS = [
  ...CRYPTO.map((t, i) => ({ text: t, crypto: true, id: `c${i}` })),
  ...NEUTRAL.map((t, i) => ({ text: t, crypto: false, id: `n${i}` }))
]

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function blueskyFeed() {
  const items = POSTS.map(
    (p) => `<div data-testid="feedItem-by-user.bsky.social">
      <a href="/profile/did:plc:abc/post/${p.id}">link</a>
      <div data-testid="postText">${esc(p.text)}</div>
    </div>`
  ).join('\n')
  return `<!doctype html><html><head><title>Bluesky</title></head><body><main>${items}</main></body></html>`
}

export function mastodonFeed() {
  const items = POSTS.map(
    (p) => `<article data-id="${p.id}" tabindex="-1">
      <div class="status"><div class="status__content">
        <div class="status__content__text translate">${esc(p.text)}</div>
      </div></div>
    </article>`
  ).join('\n')
  return `<!doctype html><html><head><title>Mastodon</title></head><body><div class="item-list">${items}</div></body></html>`
}

export function hnFeed() {
  const rows = POSTS.map(
    (p) => `<tr class="athing" id="${p.id}"><td class="title"><span class="titleline"><a href="https://e.com">${esc(p.text)}</a></span></td></tr>
            <tr><td class="subtext">12 points</td></tr>`
  ).join('\n')
  return `<!doctype html><html><head><title>Hacker News</title></head><body><table>${rows}</table></body></html>`
}

export function redditFeed() {
  const items = POSTS.map(
    (p) => `<shreddit-post id="t3_${p.id}" post-title="${esc(p.text)}">
      <div slot="text-body"><p>${esc(p.text)}</p></div>
    </shreddit-post>`
  ).join('\n')
  return `<!doctype html><html><head><title>Reddit</title></head><body><main>${items}</main></body></html>`
}

/** old.reddit.com: a table of `.thing` rows, and the only layout where the
 *  post body lives outside the element the feed measures. */
export function oldRedditFeed() {
  const items = POSTS.map(
    (p) => `<div class="thing link" data-fullname="t3_${p.id}">
      <p class="title"><a class="title" href="/r/all/comments/${p.id}/">${esc(p.text)}</a></p>
      <div class="expando"><div class="usertext-body"><div class="md"><p>${esc(p.text)}</p></div></div></div>
    </div>`
  ).join('\n')
  return `<!doctype html><html><head><title>reddit</title></head><body><div id="siteTable">${items}</div></body></html>`
}

export function youtubeFeed() {
  const items = POSTS.map(
    (p) => `<ytd-comment-thread-renderer>
      <a class="yt-simple-endpoint" href="/watch?v=abc&amp;lc=${p.id}">time</a>
      <yt-formatted-string id="content-text">${esc(p.text)}</yt-formatted-string>
    </ytd-comment-thread-renderer>`
  ).join('\n')
  return `<!doctype html><html><head><title>YouTube</title></head><body><div id="comments">${items}</div></body></html>`
}

export function twitterFeed() {
  const items = POSTS.map(
    (p) => `<article data-testid="tweet">
      <a href="/someone/status/10000${p.id.replace(/\D/g, '')}${p.crypto ? '1' : '2'}">link</a>
      <div data-testid="tweetText">${esc(p.text)}</div>
    </article>`
  ).join('\n')
  return `<!doctype html><html><head><title>X</title></head><body><main>${items}</main></body></html>`
}

export const FEEDS = {
  'https://bsky.app/': blueskyFeed,
  'https://mastodon.social/': mastodonFeed,
  'https://news.ycombinator.com/': hnFeed,
  'https://www.reddit.com/': redditFeed,
  'https://old.reddit.com/': oldRedditFeed,
  'https://www.youtube.com/': youtubeFeed,
  'https://x.com/': twitterFeed
}
