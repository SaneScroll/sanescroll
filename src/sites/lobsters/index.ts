import { visibleText } from '../kit/index.js'
import type { Site } from '../kit/index.js'

/**
 * Lobsters stories and comments. Reading only: with no presenter, a hidden
 * post gets the kit's strip in the page's own colours. src/sites/README.md
 * describes the steps beyond this one.
 */
export const lobsters: Site = {
  id: 'lobsters',
  label: 'Lobsters',
  hosts: ['https://lobste.rs/*'],
  // Replies sit beside a comment, not in it, so hiding one leaves its thread.
  posts: (root) => [...root.querySelectorAll('li.story[data-shortid], div.comment[data-shortid]:not([data-shortid=""])')],
  text: (post) => visibleText(post, ['.u-url', '.tags', '.comment_text']),
  // Stories and comments draw short ids from separate pools.
  key: (post) => `${post.classList.contains('story') ? 's' : 'c'}/${post.getAttribute('data-shortid')}`,
  // One more item in the header menu, before Login or the account links.
  dock: (doc) => {
    const menu = doc.querySelector('#header nav ul')
    return menu ? { parent: menu, before: menu.querySelector(':scope > .push-right') } : null
  },
  // "| filter" at the end of the byline, after the comment count or "reply".
  more: (post) => {
    const byline = post.querySelector('.byline')
    return byline ? { parent: byline, before: null } : null
  }
}
