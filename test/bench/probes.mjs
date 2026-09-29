/**
 * Candidate phrasings for the sweep. The shipped sets in src/engine/prompts.ts
 * are subsets of these, so a sweep can always reproduce today's numbers.
 *
 * Every phrase costs one embedding per post in the probe pass and nothing after
 * that, which is why the pools are wide rather than pre-pruned.
 */

import { TOPICS } from './topics.mjs'

/** `{c}` is the category text a user typed. */
export const TEMPLATE_POOL = [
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

/** The shipped eight all paraphrase "a social media post", which is why a
 *  Hacker News headline matches none of them and a YouTube reply matches one
 *  closely -- the margin then means something different per platform. The rest
 *  of the pool exists to close that gap. */
export const NEGATIVE_POOL = [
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

/** The shipped configuration, as indices into the pools above. */
export const SHIPPED = { templates: [0, 1, 2, 3, 4, 5], negatives: [0, 1, 2, 3, 4, 5, 6, 7] }

/** Probe order is the contract between probe.mjs, embed.mjs and the scorers:
 *  every template for topic 0, then for topic 1, and the negatives last. */
export const probeList = () => [
  ...TOPICS.flatMap((t) => TEMPLATE_POOL.map((p) => p.replace('{c}', t.type))),
  ...NEGATIVE_POOL
]
