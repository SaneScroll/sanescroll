import type { Adapter } from './types.js'
import { visibleText } from './util.js'

/** Mastodon virtualises: off-screen articles render with `opacity: 0` and no
 *  status content at all. `data-id` is the only identity that survives that. */
export const mastodon: Adapter = {
  id: 'mastodon',
  label: 'Mastodon',
  hosts: ['https://mastodon.social/*'],
  matches: (url) => url.hostname === 'mastodon.social' || /^mastodon\./.test(url.hostname),
  postNodes: (root) => [...root.querySelectorAll('article[data-id]')],
  extractText: (node) =>
    visibleText(node, ['.status__content__text', '.status__content']),
  key: (node) => node.getAttribute('data-id')
}
