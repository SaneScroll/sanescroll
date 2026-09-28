import type { Adapter } from './types.js'
import { visibleText } from './util.js'

/** HN splits each item across two sibling rows; the title row carries the id
 *  and the subtext row below it does not, so collapse the title row only. */
export const hackernews: Adapter = {
  id: 'hackernews',
  label: 'Hacker News',
  hosts: ['https://news.ycombinator.com/*'],
  matches: (url) => url.hostname === 'news.ycombinator.com',
  postNodes: (root) => [...root.querySelectorAll('tr.athing')],
  extractText: (node) => visibleText(node, ['.titleline', '.commtext']),
  key: (node) => node.getAttribute('id'),
  /** A story occupies three rows: the title row, the subtext row under it and
   *  a spacer. Leaving the spacer behind leaves a gap where the story was. */
  companions: (node) => {
    const out: Element[] = []
    for (let el = node.nextElementSibling; el; el = el.nextElementSibling) {
      if (el.tagName !== 'TR' || el.classList.contains('athing')) break
      out.push(el)
    }
    return out
  }
}
