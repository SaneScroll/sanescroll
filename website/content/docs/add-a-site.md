---
title: "Add a site"
kicker: "Docs"
description: "Each site SaneScroll runs on is one folder. Here's how to add yours, from the 18 lines that make it work to a tombstone that looks native."
---

Everything else in the extension reads one list of sites: the manifest, the popup, the options page and the test suites. Adding a site means adding a folder under `src/sites/` and one line to that list. There are three steps. Only the first is required, and a site is useful once that step is done.

## 1. Read the page

Create `src/sites/<id>/index.ts`. Here is the whole of Lobsters:

```ts
import { visibleText } from '../kit/index.js'
import type { Site } from '../kit/index.js'

export const lobsters: Site = {
  id: 'lobsters',
  label: 'Lobsters',
  hosts: ['https://lobste.rs/*'],
  posts: (root) => [...root.querySelectorAll('li.story[data-shortid], div.comment[data-shortid]:not([data-shortid=""])')],
  text: (post) => visibleText(post, ['.u-url', '.tags', '.comment_text']),
  key: (post) => `${post.classList.contains('story') ? 's' : 'c'}/${post.getAttribute('data-shortid')}`
}
```

Then add it to `SITES` in `src/sites/index.ts` and rebuild. The site gets content-script access, an entry in the options page, and a hidden-post strip coloured from the page itself.

| Field | Required | What it does |
|---|---|---|
| `id` | yes | Folder name, CSS file name and settings key. A lowercase slug. |
| `label` | yes | What the popup and options page call the site. |
| `hosts` | yes | Match patterns. The build writes them into the manifest. |
| `posts(root)` | yes | Every post element under `root`. Called on each DOM change, so keep it to one or two selectors. |
| `text(post)` | yes | What the post says. Use `visibleText`, or `ownText` when a post can contain another. |
| `key(post)` | yes | An id that survives re-renders and recycled nodes: a post id or permalink, never an index. |
| `extract(post)` | no | The rest of the post as fields: author, handle, link domain, community. |
| `target(post)` | no | The element to collapse, if it isn't the post. Virtual lists usually need the element their own measuring code watches. |
| `companions(post)` | no | Sibling elements that hide with the post, like Hacker News' subtext rows. |

## 2. Draw it like the site does

Without a presenter, a filtered post folds into a neutral strip. To make it look native, add `presenter.ts` and `style.css` next to `index.ts`. The presenter draws the site's own tombstone, such as X's "This post is from an account you muted", saying what the post was filtered as. The stylesheet loads on that site's hosts only.

Follow four rules, so that nothing ever moves when a reader shows or hides a post:

1. **One box.** The bar has the same size whether its post is hidden or shown. Only colour and text change.
2. **The toggle stays put.** Show and Hide sit in the same place. Anything that appears on reveal goes before the toggle, and long labels truncate rather than wrap.
3. **Blur in flow.** Blur the post's other children with a filter. Never lay an absolute veil over them.
4. **Collapse what follows.** Keep the author in sight and hide only what comes after the bar.

Also give the bar `contain: layout style`, use explicit classes rather than `:has()`, and never read layout in a scroll or hover handler.

## 3. Join the site's controls

If posts carry a row of text links, as on Hacker News, add `more(post)` to put a "filter" link among them. If posts have their own "…" menu, export a `menu` from `presenter.ts` and register it in `src/sites/menus.ts`:

```ts
export const menu: NativeMenu = {
  trigger: '[data-testid="caret"]',              // the post's own menu button
  find: (doc) => doc.querySelector('#layers [role="menu"]'),
  model: (m) => [...m.querySelectorAll('[role="menuitem"]')].at(-1) ?? null,
  after: (m) => m.querySelector('[role="menuitem"]')
}
```

SaneScroll clones the model item into the menu as "Filter posts like this", so the site's own styles draw it. Sites with neither get a small button beside each post on hover.

## Test it

Each site folder has a `test/` folder with synthetic feeds and, ideally, real markup saved by `test/capture.mjs`. Run `npm test` for the type check and the unit and end-to-end suites, and `node test/visual/shoot.mjs` for screenshots of every presenter in light and dark.

The full contract, with comments, is in [`src/sites/types.ts`]({{< param github >}}/blob/main/src/sites/types.ts). Pull requests for new sites are welcome.
