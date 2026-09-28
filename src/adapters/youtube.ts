import type { Adapter } from './types.js'
import { visibleText } from './util.js'

/** Comments, not videos: the text of a comment is what a category can be
 *  judged against, whereas a video is a thumbnail plus a title. */
export const youtube: Adapter = {
  id: 'youtube',
  label: 'YouTube comments',
  hosts: ['https://www.youtube.com/*'],
  matches: (url) => /(^|\.)youtube\.com$/.test(url.hostname),
  postNodes: (root) => [...root.querySelectorAll('ytd-comment-thread-renderer')],
  extractText: (node) => visibleText(node, ['#content-text']),
  key: (node) => {
    const a = node.querySelector('a.yt-simple-endpoint[href*="lc="]')
    const href = a?.getAttribute('href') ?? ''
    const m = /lc=([^&]+)/.exec(href)
    return m?.[1] ?? null
  }
}
