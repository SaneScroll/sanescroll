import { visibleText, normalise } from '../kit/index.js'
import type { Site, PostFields } from '../kit/index.js'
import { present, start } from './presenter.js'

/** HN splits each item across two sibling rows; the title row carries the id
 *  and the subtext row below it does not, so collapse the title row only. */
export const hackernews: Site = {
  id: 'hackernews',
  label: 'Hacker News',
  hosts: ['https://news.ycombinator.com/*'],
  posts: (root) => [...root.querySelectorAll('tr.athing')],
  text: (post) => visibleText(post, ['.titleline', '.commtext']),
  key: (post) => post.getAttribute('id'),
  extract,
  companions,
  present,
  start,
  // One more link in the orange bar, after "submit".
  dock: (doc) => {
    const bar = doc.querySelector('span.pagetop:has(> .hnname)') ?? doc.querySelector('span.pagetop')
    return bar ? { parent: bar, before: null } : null
  },
  more
}

/** Who posted, and the domain HN prints beside a story's title. */
function extract(post: Element): PostFields {
  const out: PostFields = { kind: post.classList.contains('comtr') ? 'comment' : 'post' }
  const domain = normalise(post.querySelector('.sitestr')?.textContent ?? '')
  if (domain) out.linkDomain = domain
  const user = [post, ...companions(post)].map((r) => r.querySelector('.hnuser')).find(Boolean)
  const handle = normalise(user?.textContent ?? '')
  if (handle) out.handle = handle
  return out
}

/** "filter" at the end of a story's subtext row ("… | 45 comments | filter"),
 *  or in a comment's header before its [–] toggle. */
function more(post: Element): { parent: Element; before: Node | null } | null {
  const navs = post.querySelector('.comhead .navs')
  if (navs) return { parent: navs, before: navs.querySelector('.togg') }
  const sub = companions(post).map((r) => r.querySelector('.subline, .subtext')).find(Boolean)
  return sub ? { parent: sub, before: null } : null
}

/** A story occupies three rows: the title row, the subtext row under it and
 *  a spacer. Leaving the spacer behind leaves a gap where the story was. */
function companions(post: Element): Element[] {
  const out: Element[] = []
  for (let el = post.nextElementSibling; el; el = el.nextElementSibling) {
    if (el.tagName !== 'TR' || el.classList.contains('athing')) break
    out.push(el)
  }
  return out
}
