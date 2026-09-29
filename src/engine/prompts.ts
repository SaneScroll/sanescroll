/**
 * Cosine similarity has no absolute meaning: there is no universal number that
 * means "this is diet talk". Two devices make it thresholdable, both carried
 * over from the image-side open-vocabulary work.
 *
 *  1. Prompt ensembling -- average several phrasings into one prototype, so the
 *     prototype describes the category rather than one wording of it.
 *  2. A contrastive negative bank -- score against the category *and* a fixed
 *     set of generic posts. A margin is far more stable across categories than
 *     a raw similarity.
 */

export const TEMPLATES: readonly string[] = [
  '{c}',
  'a social media post about {c}',
  'this post is about {c}',
  'a post discussing {c}',
  'content related to {c}',
  '{c} discussion',
  'a comment about {c}',
  'a headline about {c}',
  'someone talking about {c}',
  '{c} news'
]

/** Deliberately bland and topic-spanning: these exist to absorb the part of the
 *  similarity that is "this is a social media post", not "this is the category".
 *  A bank of only status-update phrasings absorbs different amounts on different
 *  platforms -- a Hacker News headline matches none of them -- so the bank spans
 *  headlines, comments and chat as well. */
export const NEGATIVE_BANK: readonly string[] = [
  'a social media post',
  'a short everyday status update',
  'a photo caption',
  'a link to a news article',
  'a reply in a conversation thread',
  'an announcement',
  'a question asked to followers',
  'a joke',
  'a news headline',
  'an article title',
  'a link to a discussion',
  'a comment on a video',
  'a reply to a comment',
  'a forum comment',
  'a short comment',
  'a message in a chat',
  'an opinion',
  'a personal update',
  'a complaint',
  'a compliment',
  'a greeting',
  'a random thought',
  'a sentence of text',
  'a discussion thread',
  'a blog post',
  'a product announcement',
  'an advertisement',
  'a question',
  'small talk',
  'a story',
  'an observation',
  'a request for advice'
]

export function expand(category: string): string[] {
  const c = category.trim()
  return TEMPLATES.map((t) => t.replace('{c}', c))
}

/** "crypto, bitcoin, NFTs" names one topic by several of its parts. Averaging a
 *  prototype per part lifted macro AUC from 0.857 to 0.877 on the 63-query
 *  bench (test/bench/qeval.mjs), most on tone topics like "rage bait". */
export function topicParts(topic: string): string[] {
  return topic.split(/[,，、;]/).map((s) => s.trim()).filter(Boolean)
}

/** What the page calls the topic: the first part, since the rest only sharpen it. */
export function topicName(topic: string): string {
  return topicParts(topic)[0] ?? topic.trim()
}
/** "Elon Musk", "BTS", "Star Wars": a multi-word capitalised name or an acronym.
 *  A single capitalised word is left out because German capitalises every noun. */
export function isName(topic: string): boolean {
  const first = topicParts(topic)[0] ?? ''
  const words = first.split(/\s+/)
  return (words.length > 1 && words.every((w) => /^[\p{Lu}\d]/u.test(w))) || /^[\p{Lu}\d-]{2,}$/u.test(first)
}

const patterns = new Map<string, RegExp>()

/** Whole-word, case-insensitive mention of any part of the topic. */
export function mentions(topic: string, text: string): boolean {
  let re = patterns.get(topic)
  if (!re) {
    const terms = topicParts(topic).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${terms.join('|')})(?![\\p{L}\\p{N}])`, 'iu')
    patterns.set(topic, re)
  }
  return re.test(text)
}
