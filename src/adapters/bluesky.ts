import type { Adapter } from './types.js'
import { visibleText, hrefKey } from './util.js'

/** Verified against live markup 2026-09-19: 49/49 feed items carried both
 *  `feedItem-` and `postText` testids. */
export const bluesky: Adapter = {
  id: 'bluesky',
  label: 'Bluesky',
  hosts: ['https://bsky.app/*'],
  matches: (url) => url.hostname === 'bsky.app',
  postNodes: (root) => [...root.querySelectorAll('[data-testid^="feedItem-"]')],
  extractText: (node) => visibleText(node, ['[data-testid="postText"]']),
  key: (node) => hrefKey(node, /\/profile\/[^/]+\/post\/[A-Za-z0-9]+/)
}
