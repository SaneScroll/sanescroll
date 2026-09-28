import type { Adapter } from './types.js'
import { visibleText } from './util.js'

/** Reddit's web client renders posts as the `shreddit-post` custom element,
 *  which carries the fullname in `id`. Two older layouts are still served:
 *  the 2020 redesign's testid cards, and old.reddit.com's `.thing` rows, which
 *  a large share of long-time readers still use. */
export const reddit: Adapter = {
  id: 'reddit',
  label: 'Reddit',
  hosts: ['https://www.reddit.com/*', 'https://old.reddit.com/*'],
  matches: (url) => /(^|\.)reddit\.com$/.test(url.hostname),
  postNodes: (root) => {
    for (const sel of ['shreddit-post', '[data-testid="post-container"]', '.thing[data-fullname]']) {
      const found = [...root.querySelectorAll(sel)]
      if (found.length) return found
    }
    return []
  },
  extractText: (node) => {
    const title = node.getAttribute('post-title')
    const body = visibleText(node, ['[slot="text-body"]', '[data-post-click-location="text-body"]', ':scope > .entry .usertext-body'])
    const text = [title, body].filter(Boolean).join(' ').trim()
    return text || visibleText(node, ['h3', 'a.title'])
  },
  key: (node) => node.getAttribute('id') ?? node.getAttribute('data-fullname'),
  /** `shreddit-post` carries margins that collapse out through the margin-less
   *  article, so hiding it alone leaves the gap behind. The article also holds
   *  the recommendation siblings that belong to this post. */
  target: (node) => (node.classList.contains('thing') ? node : (node.closest('article') ?? node))
}
