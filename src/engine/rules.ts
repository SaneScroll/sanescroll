import type { Post } from '../shared/types.js'
import { textOf } from './engine.js'

/**
 * Tier 0: categories that need no model. A reader who types `@someone`,
 * `r/wallstreetbets`, `site:example.com` or `"exact words"` means exactly
 * that, and a model asked to guess at it can only do worse. These run in
 * well under a millisecond per post, before any backend.
 *
 * Three words get a rule as well as a model: "ads" (the site's own sponsored
 * marker), "reposts" and "engagement bait" (a short list of phrasings no
 * honest post uses). The rule catches what is certain; the model, where
 * there is one, still sees the rest.
 */
export interface Rule {
  test(post: Post): boolean
  /** True if the rule is all the category means, so no backend sees it. */
  exclusive: boolean
}

type Token = (post: Post) => boolean

/** Domains a reader plausibly types bare. Anything else with a dot needs
 *  `site:`: "node.js" and "socket.io" are topics, not links. */
const BARE_DOMAIN = /^(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|org|net|co|gov|edu|news|tv|uk|de|fr|in|au|ca|jp|eu|us|me)$/i

const ADS = /^(?:ads|adverts?|advertisements?|advertising|promoted(?: posts| tweets| content)?|sponsored(?: posts| content)?)$/i
const REPOSTS = /^(?:reposts|retweets|boosts|reblogs|reshares|crossposts)$/i
const BAIT_WORDS = /^(?:engagement[ -](?:bait|farming)|reply bait|like bait|follow bait)$/i

/** Phrasings that exist to farm replies, likes or follows. Kept short and
 *  literal: a false positive here hides a post with no model to blame. */
const BAIT: readonly RegExp[] = [
  // An imperative opening a sentence: "Like if you agree", not "I like it if you".
  /(?:^|[.!?\n]\s*)(?:like|rt|retweet|repost|share|follow)\b[^.!?\n]{0,25}\bif you\b/im,
  /\b(?:comment|reply|type|drop)\s+["'“‘]?[\w!?-]{1,15}["'”’]?\s+(?:below|and i(?:'|’)?ll|for (?:the|a|my) (?:link|guide|template|dm))/i,
  /\bfollow (?:me )?for (?:more|part \d)/i,
  /\b(?:tag|send this to) (?:a friend|someone who)\b/i,
  /\bwho else\b[^?\n]{0,60}\?/i,
  /\b(?:i(?:'|’)ll|i will) (?:dm|send) (?:you|it to you)\b/i,
  /\b\d+ (?:likes|retweets|rts|reposts) and i(?:'|’)ll\b/i,
  /\b(?:bookmark|save) (?:this|it) (?:for later|now)\b/i
]

export const isBait = (text: string): boolean => BAIT.some((re) => re.test(text))

const lower = (s: string | undefined) => (s ?? '').toLowerCase()

/** A phrase as whole words, so "ape" does not catch "grape". */
function phrase(words: string): RegExp {
  const esc = words.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  return new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'iu')
}

function handle(name: string): Token {
  const want = name.toLowerCase().replace(/^@/, '')
  const local = !want.includes('@')
  return (post) => {
    const h = lower(post.handle).replace(/^@/, '')
    if (!h) return false
    // "@alice" matches alice on any Mastodon instance; "@alice@one.social"
    // matches only that one.
    return h === want || (local && h.split('@')[0] === want)
  }
}

function token(prefix: string | undefined, value: string, quoted: boolean): Token | null {
  const p = prefix?.toLowerCase()
  if (p === 'from') return handle(value)
  if (p === 'site' || p === 'domain') {
    const d = value.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')
    return (post) => {
      const link = lower(post.linkDomain).replace(/^www\./, '')
      return (!!link && (link === d || link.endsWith(`.${d}`))) || lower(textOf(post)).includes(d)
    }
  }
  if (p === 'flair') {
    const f = value.toLowerCase()
    return (post) => lower(post.flair).includes(f)
  }
  if (p === 'is') {
    const v = value.toLowerCase()
    if (v === 'ad' || v === 'promoted' || v === 'sponsored') return (post) => !!post.isPromoted
    if (v === 'repost' || v === 'retweet' || v === 'boost') return (post) => !!post.isRepost
    if (v === 'bait') return (post) => isBait(textOf(post))
    return null
  }
  if (p) return null
  if (quoted) {
    const re = phrase(value)
    return (post) => re.test(textOf(post))
  }
  if (/^@[\w.\-@]{1,80}$/.test(value)) return handle(value)
  const sub = /^\/?r\/(\w{2,32})$/i.exec(value)
  if (sub) {
    const want = sub[1]!.toLowerCase()
    return (post) => lower(post.community).replace(/^\/?r\//, '') === want
  }
  if (/^#[\p{L}\p{N}_]{1,64}$/u.test(value)) {
    const re = new RegExp(`${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu')
    return (post) => re.test(textOf(post))
  }
  if (BARE_DOMAIN.test(value)) return token('site', value, false)
  return null
}

const TOKEN = /(?:(\w+):)?(?:"([^"]+)"|“([^”]+)”|([^\s,;"“”]+))/g

/** The rule a category's text describes, or null if it needs a model. */
export function compile(text: string): Rule | null {
  const t = text.trim()
  if (!t) return null
  if (ADS.test(t)) return { test: (post) => !!post.isPromoted, exclusive: false }
  if (REPOSTS.test(t)) return { test: (post) => !!post.isRepost, exclusive: true }
  if (BAIT_WORDS.test(t)) return { test: (post) => isBait(textOf(post)), exclusive: false }
  const tokens: Token[] = []
  for (const m of t.matchAll(TOKEN)) {
    const quoted = m[2] ?? m[3]
    const tok = token(m[1], quoted ?? m[4] ?? '', quoted !== undefined)
    // One word that is not a rule makes the whole category a topic.
    if (!tok) return null
    tokens.push(tok)
  }
  if (!tokens.length) return null
  return { test: (post) => tokens.some((tok) => tok(post)), exclusive: true }
}
