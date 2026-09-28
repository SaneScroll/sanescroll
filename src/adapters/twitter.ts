import type { Adapter } from './types.js'
import { visibleText, hrefKey } from './util.js'

/** Not captured live -- X requires a login the benchmark machine does not have.
 *  Selectors follow the long-stable testid contract; treat as unverified until
 *  someone runs it against a real session. */
export const twitter: Adapter = {
  id: 'twitter',
  label: 'X (Twitter)',
  hosts: ['https://x.com/*', 'https://twitter.com/*'],
  matches: (url) => url.hostname === 'x.com' || url.hostname === 'twitter.com',
  postNodes: (root) => [...root.querySelectorAll('article[data-testid="tweet"]')],
  extractText: (node) => visibleText(node, ['[data-testid="tweetText"]']),
  key: (node) => hrefKey(node, /\/[^/]+\/status\/\d+/),
  /** The cell is absolutely positioned and its height feeds X's own
   *  ResizeObserver, which then recomputes every later cell's translateY.
   *  Collapsing the cell itself leaves that pass with nothing to react to. */
  target: (node) => node.closest('[data-testid="cellInnerDiv"]')?.firstElementChild ?? node
}
