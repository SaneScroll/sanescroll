import { visibleText, hrefKey } from '../kit/index.js'
import type { Site } from '../kit/index.js'
import { present } from './presenter.js'

/** Verified against live markup 2026-09-19: 49/49 feed items carried both
 *  `feedItem-` and `postText` testids. */
export const bluesky: Site = {
  id: 'bluesky',
  label: 'Bluesky',
  hosts: ['https://bsky.app/*'],
  posts: (root) => [...root.querySelectorAll('[data-testid^="feedItem-"]')],
  text: (post) => visibleText(post, ['[data-testid="postText"]']),
  key: (post) => hrefKey(post, /\/profile\/[^/]+\/post\/[A-Za-z0-9]+/),
  present
}
